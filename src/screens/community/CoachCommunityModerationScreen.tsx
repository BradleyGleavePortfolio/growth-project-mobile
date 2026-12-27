/**
 * CoachCommunityModerationScreen: Community reports, the coach's queue of reported content (v1-6; Apple App Review 1.2).
 * Reads `GET /community/moderation/flagged`, decides with `PATCH /community/moderation/items/:id`.
 *
 * COACH-REPORTS-M (C6CHAT-S-V2 k06, S2_k06_reports; bars, letters and cards by the goal sheets, #ALM-E202): the page draws
 * its own white bar on every door (Messages, Clients and the Community stack hand it the forest one; it hides that and
 * paints the strip behind the clock itself). Under it Apple's promise, "Each report is reviewed within 24 hours.", with
 * reports and with none. Oldest first. A report stands closed: the reason, the space and how long there is ("Review
 * within 5h"; past the 24 hours in red); its words are held back. Open report shows, inside the card, who wrote it, how
 * long ago it was reported (the server does not say when it was written), the words (a post opens its page with "View
 * post"), the photo (FlaggedPhoto) or the voice note, and then the four decisions; one report is open at a time, so a
 * closed one has no player. An opened report stays in view, and a second quick tap presses nothing in it:
 *   Hide    removes the content for everyone
 *   Warn    notifies the author; they keep access
 *   Ban     removes the author from the community and hides the content
 *   Dismiss closes the report with no action (a real server decision)
 * Every decision asks first (hard gate §2.3) and is optimistic with rollback (useModerateFlagged): a report that comes
 * back is open again. The link of a photo or a recording lasts 15 minutes: one older than ten is replaced first when its
 * report is opened (the queue is read again, once), and pull to refresh brings new ones too.
 *
 * A wait, CoachErrorState (never a false "all clear") and Roman's own empty page (copy and face from the server's voice
 * policy) stay three different pages under the same bar. A CompletionToast says what the server did.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  Platform,
  RefreshControl,
  Alert,
  useWindowDimensions,
  type HostInstance,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, forestPop as fp, layout, neutral } from '../../theme/tokens';
import HapticPressable from '../../components/HapticPressable';
import { useStatusBarBand } from '../../components/StatusBarBand';
import { StyleCSecondTap } from '../../ui/layout/StyleCYouParts';
import {
  CoachRomanEmptyState,
  CoachErrorState,
  ConfirmModal,
  relativeAge,
} from '../../components/community/coach';
import CompletionToast, {
  useCompletionToast,
} from '../../components/community/CompletionToast';
import {
  useCoachFlagged,
  useModerateFlagged,
  useCoachEmptyStatePayload,
} from '../../hooks/useCoachCommunity';
import type {
  CoachFlaggedItem,
  CoachModerationAction,
  CoachModerationOutcome,
} from '../../api/coachCommunityApi';
import VoiceNotePlayer from '../../components/community/VoiceNotePlayer';
import FlaggedPhoto, { readFlaggedPhoto } from '../../components/community/coach/FlaggedPhoto';
import { COMMUNITY_REPORT_REASONS } from '../../api/communitySafetyApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import type { CoachCommunityNav } from './coachCommunityNavTypes';

/**
 * The reviewer-facing label for a stored report reason code ("self_harm" ->
 * "Self-harm or suicide"), the same labels the member picked from. An unknown
 * code is shown as stored.
 */
export function reportReasonLabel(reason: string): string {
  return COMMUNITY_REPORT_REASONS.find((r) => r.code === reason)?.label ?? reason;
}

/** Reviewer-facing noun for each reported content type. */
export const TARGET_NOUN: Record<CoachFlaggedItem['target_type'], string> = {
  post: 'post',
  message: 'message',
  voice_note: 'voice note',
  win: 'win',
};

/**
 * The noun for one item: a message that carries a photo (`image` key, kept or
 * removed) reads "photo", so the confirmation names it.
 */
export function flaggedNoun(item: CoachFlaggedItem): string {
  return readFlaggedPhoto(item).kind === 'none' ? TARGET_NOUN[item.target_type] : 'photo';
}

/**
 * The 24-hour commitment, per report: "Review within 5h" while there is time,
 * "Past 24 hours, review now" once overdue. Empty when the server did not send
 * a respond-by time (older backend).
 */
export function reviewDueLabel(
  item: Pick<CoachFlaggedItem, 'respond_by' | 'overdue'>,
  nowMs: number = Date.now(),
): string {
  if (!item.respond_by) return '';
  const due = Date.parse(item.respond_by);
  if (Number.isNaN(due)) return '';
  if (item.overdue || due <= nowMs) return 'Past 24 hours, review now';
  const minutes = Math.max(1, Math.ceil((due - nowMs) / 60_000));
  if (minutes < 60) return `Review within ${minutes}m`;
  return `Review within ${Math.ceil(minutes / 60)}h`;
}

interface PendingDecision {
  item: CoachFlaggedItem;
  action: CoachModerationAction;
}

/** The four decisions in the drawn order; the two that take something away tick as a warning. */
const DECISIONS: ReadonlyArray<{
  action: CoachModerationAction;
  label: string;
  destructive: boolean;
}> = [
  { action: 'hide', label: 'Hide this content', destructive: true },
  { action: 'warn', label: 'Warn this member', destructive: false },
  { action: 'ban', label: 'Ban this member', destructive: true },
  { action: 'dismiss', label: 'Dismiss this report', destructive: false },
];

const TITLE = 'Community reports';
/** Apple 1.2: the published promise. It stays on the page. */
const PROMISE = 'Oldest first. Each report is reviewed within 24 hours.';

/** Oldest report first, whatever order the answer has; a time nobody can read stands on top, never out of sight below. */
function oldestFirst(items: readonly CoachFlaggedItem[]): CoachFlaggedItem[] {
  const at = (item: CoachFlaggedItem) => Date.parse(item.created_at) || 0;
  return [...items].sort((a, b) => at(a) - at(b));
}

/**
 * Confirmation copy after a decision, from what the backend actually did
 * (B-314-6). A stored notice is the member's record (they read it in
 * Community safety); a push is only ever attempted on top, so the copy never
 * says a warning was "sent" or "delivered".
 */
export function moderationDoneCopy(
  action: CoachModerationAction,
  outcome: CoachModerationOutcome | undefined,
): string {
  const stored = outcome?.memberNotice?.stored === true;
  switch (action) {
    case 'dismiss':
      return 'Report dismissed.';
    case 'hide':
      return stored
        ? 'Hidden. The member can read why in Community safety in the app.'
        : 'Hidden. The member was not given a notice, so tell them directly if they need to know why.';
    case 'warn':
      return stored
        ? 'Warning saved. The member reads it in Community safety in the app.'
        : 'The report is closed, but the warning was not saved for the member. Message them directly with the warning.';
    case 'ban':
      return stored
        ? 'Member removed. They can read why in Community safety in the app.'
        : 'Member removed. They were not given a notice, so tell them directly if they need to know why.';
  }
}

function confirmCopy(d: PendingDecision): {
  title: string;
  body: string;
  confirm: string;
} {
  const what = `this ${flaggedNoun(d.item)} from ${d.item.author_name}`;
  switch (d.action) {
    case 'hide':
      return {
        title: 'Hide this content',
        body: `Hide ${what}? It is removed for everyone.`,
        confirm: 'Hide',
      };
    case 'warn':
      return {
        title: 'Warn this member',
        body: `Warn ${d.item.author_name} about ${what}? They keep their access, and the warning is saved for them to read in Community safety.`,
        confirm: 'Warn',
      };
    case 'ban':
      return {
        title: 'Ban this member',
        body: `Remove ${d.item.author_name} from this community space and hide ${what}? They lose access to every space in your community.`,
        confirm: 'Ban',
      };
    default:
      return {
        title: 'Dismiss this report',
        body: `Close the report on ${what} without taking action?`,
        confirm: 'Dismiss',
      };
  }
}
/** `created_at` is the time of the report, not of what was written: said so, for it stands beside the writer's name. */
function reportedAgo(iso: string): string {
  const age = relativeAge(iso);
  return age === 'now' ? 'Reported just now' : `Reported ${age} ago`;
}

/** A signed link lives 15 minutes from the read that brought it. */
const LINK_GOOD_MS = 10 * 60_000;
/** The link an opened report shows its photo or plays its voice note from. */
function linkOf(item: CoachFlaggedItem): string | null {
  const photo = readFlaggedPhoto(item);
  if (photo.kind === 'photo') return photo.image.url;
  return item.target_type === 'voice_note' && !item.removed ? (item.media?.url ?? null) : null;
}
/** The end the server wrote on a photo's link is less than five minutes off, or past. */
function endsSoon(item: CoachFlaggedItem): boolean {
  const photo = readFlaggedPhoto(item);
  return photo.kind === 'photo' && Date.parse(photo.image.expires_at ?? '') - Date.now() < 5 * 60_000;
}
/** An old link while the queue is read again for a new one, or after that read failed. */
type OldLink = 'waits' | 'failed' | null;

/** GOAL 13: 52 high on the page colour; the title in the middle on an iPhone, at the left on Android. */
function ReportsBar({ onBack }: { onBack: () => void }): React.ReactElement {
  const android = Platform.OS === 'android';
  return (
    <View style={s.bar}>
      <HapticPressable
        intent="light"
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={s.barButton}
        testID="coach-community-moderation-back"
      >
        <Ionicons name={android ? 'arrow-back' : 'chevron-back'} size={24} color={fp.forest} />
      </HapticPressable>
      <Text style={[s.barTitle, android && s.barTitleLeft]} accessibilityRole="header">
        {TITLE}
      </Text>
      {android ? null : <View style={s.barButton} />}
    </View>
  );
}

/** One report: closed, why, where and how long there is; open, also what was written and the four decisions. */
function ReportCard({ item, first, open, box, openId, oldLink, onToggle, onOpenPost, onDecide, onPlaybackError }: {
  item: CoachFlaggedItem;
  /** The oldest one has the dark button. */
  first: boolean;
  open: boolean;
  box?: React.Ref<View>;
  /** The report that is open, this one or another. */
  openId: string | null;
  oldLink: OldLink;
  onToggle: () => void;
  onOpenPost: () => void;
  onDecide: (action: CoachModerationAction) => void;
  onPlaybackError: () => void;
}): React.ReactElement {
  const { fontScale } = useWindowDimensions();
  const due = reviewDueLabel(item);
  const dark = first && !open;
  const reason = reportReasonLabel(item.reason);
  return (
    <View ref={box} style={s.card} testID={`coach-community-flagged-row-${item.id}`}>
      <View style={s.head}>
        {/* The room the longest word of a reason needs: with less beside it, the tag goes under the reason. */}
        <Text style={[s.reason, { flexBasis: LONGEST_WORD * fontScale }]}>
          {`Reported for: ${reason}`}
        </Text>
        {due ? (
          <View style={s.tag}>
            <Text
              style={[s.tagText, due.startsWith('Past') && s.tagLate]}
              testID={`coach-community-flagged-due-${item.id}`}
            >
              {due}
            </Text>
          </View>
        ) : null}
      </View>
      {item.cohort_name ? <Text style={s.small}>{`Reported in ${item.cohort_name}`}</Text> : null}
      {open ? (
        <ReportedContent item={item} oldLink={oldLink} onOpenPost={onOpenPost} onPlaybackError={onPlaybackError} />
      ) : (
        <View style={s.box}>
          <Text style={s.held}>Held from the preview. Open it to review.</Text>
        </View>
      )}
      <HapticPressable
        intent="light"
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={open ? 'Show less' : `Open report, ${reason}`}
        accessibilityState={{ expanded: open }}
        style={[s.open, dark ? s.openDark : s.openLine]}
        testID={`coach-community-flagged-open-${item.id}`}
      >
        <Text style={[s.openText, { color: dark ? fp.onDeep : fp.forest }]}>
          {open ? 'Show less' : 'Open report'}
        </Text>
      </HapticPressable>
      {open ? (
        <View style={s.choices}>
          {DECISIONS.map((d) => (
            <HapticPressable
              key={d.action}
              intent={d.destructive ? 'warning' : 'light'}
              onPress={() => onDecide(d.action)}
              accessibilityRole="button"
              accessibilityLabel={`${d.label}, ${item.author_name}`}
              style={s.choice}
              testID={`coach-community-flagged-${d.action}-${item.id}`}
            >
              <Text style={[s.choiceText, { color: d.action === 'ban' ? fp.error : fp.forest }]}>
                {d.label}
              </Text>
            </HapticPressable>
          ))}
        </View>
      ) : null}
      {/* A second quick tap: over every report, for opening one can move the others under the finger. */}
      {openId ? <StyleCSecondTap key={openId} /> : null}
    </View>
  );
}

/** What an open report shows: who, when it was reported, the words, and the photo or the voice note. */
function ReportedContent({ item, oldLink, onOpenPost, onPlaybackError }: {
  item: CoachFlaggedItem;
  oldLink: OldLink;
  onOpenPost: () => void;
  onPlaybackError: () => void;
}): React.ReactElement {
  const isPost = item.target_type === 'post';
  const voice = item.target_type === 'voice_note' && !item.removed ? item.media : null;
  const voiceUrl = oldLink === 'failed' ? null : (voice?.url ?? null);
  const photo = readFlaggedPhoto(item);
  // A captionless photo has content "": draw the photo, not an empty line.
  const showContent = !(photo.kind === 'photo' && item.content.trim() === '');
  return (
    <View style={[s.box, s.opened]}>
      {/* Announced as it appears. Not the player below: its running time would be spoken over the recording. */}
      <View style={s.said} accessibilityLiveRegion="polite">
        <View style={s.byline}>
          <Text style={s.author}>{item.author_name}</Text>
          <Text style={s.small}>{reportedAgo(item.created_at)}</Text>
        </View>
        {showContent ? (
          <HapticPressable
            intent="light"
            onPress={isPost ? onOpenPost : undefined}
            disabled={!isPost}
            accessibilityRole={isPost ? 'button' : 'text'}
            accessibilityLabel={isPost ? `${item.content}. View post` : undefined}
            accessibilityHint={isPost ? 'Opens the full post and thread' : undefined}
            style={isPost ? s.post : undefined}
            testID={`coach-community-flagged-content-${item.id}`}
          >
            <Text style={s.content}>{item.content}</Text>
            {isPost ? <Text style={s.viewPost}>View post</Text> : null}
          </HapticPressable>
        ) : null}
      </View>
      {photo.kind === 'photo' ? (
        <FlaggedPhoto
          image={oldLink === 'failed' ? { ...photo.image, url: null } : photo.image}
          waits={oldLink === 'waits'}
          authorName={item.author_name}
          testID={`coach-community-flagged-photo-${item.id}`}
        />
      ) : null}
      {voice ? (
        <View style={s.player} testID={`coach-community-flagged-voice-${item.id}`}>
          <VoiceNotePlayer
            url={voiceUrl}
            disabled={oldLink === 'waits'}
            durationMs={voice.duration_ms}
            onPlaybackError={onPlaybackError}
            testID={`coach-community-flagged-player-${item.id}`}
          />
          <Text style={s.small}>
            {voiceUrl
              ? 'Listen before you decide. If it stops playing, pull down to refresh the queue.'
              : 'This recording cannot be played right now. Pull down to refresh the queue, then try again.'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export default function CoachCommunityModerationScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const insets = useSafeAreaInsets();
  const flagged = useCoachFlagged();
  const moderate = useModerateFlagged();
  const emptyState = useCoachEmptyStatePayload(
    'coach_community_moderation_empty',
  );
  const completion = useCompletionToast();

  const [pending, setPending] = useState<PendingDecision | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [oldUrl, setOldUrl] = useState<string | null>(null);
  const [pulled, setPulled] = useState(false);
  const list = useRef<FlatList<CoachFlaggedItem>>(null);
  const opened = useRef<View>(null);

  // Every door gives this page the phone's forest bar and a green strip behind the clock; it draws its own white top.
  // The title stays for the back word an iPhone writes on a page opened over this one.
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false, title: TITLE });
  }, [navigation]);
  useStatusBarBand(fp.surface);

  const items = useMemo(() => oldestFirst(flagged.data ?? []), [flagged.data]);
  // Stable (react-query): a failed voice player fetches fresh signed links.
  const refetchFlagged = flagged.refetch;
  // When each link came, by this phone's own clock. Not the age of the data: a decision that is rolled back is new data
  // with the old links in it.
  const cameAt = useRef(new Map<string, number>());
  useEffect(() => {
    for (const link of items.map(linkOf)) if (link && !cameAt.current.has(link)) cameAt.current.set(link, flagged.dataUpdatedAt);
  }, [items, flagged.dataUpdatedAt]);
  const onToggle = (item: CoachFlaggedItem) => {
    if (openId === item.id) return setOpenId(null);
    setOpenId(item.id);
    const link = linkOf(item);
    const old = Date.now() - (cameAt.current.get(link ?? '') ?? Date.now()) > LINK_GOOD_MS || endsSoon(item);
    if (!link || !old) return undefined;
    setOldUrl(link);
    return void refetchFlagged({ cancelRefetch: false });
  };
  // Until that read brings a new link the old one is not used. If it fails the report stays, with the words that say what
  // to do; the page that did not load stands for every other read, a pull too.
  const oldLink: OldLink = !oldUrl || !items.some((item) => linkOf(item) === oldUrl) ? null : flagged.isFetching ? 'waits' : flagged.isError ? 'failed' : null;

  // Opening a report closes the one that was open. If that stood over it, this one is lifted: it never goes under the bar.
  // A phone answers at once and before it paints (as in ui/layout/useInSight), so nobody sees a step.
  useLayoutEffect(() => {
    // React Native 0.85 has getInnerViewRef on every ScrollView, but not in its types.
    const area = list.current?.getNativeScrollRef() as unknown as (HostInstance & { getInnerViewRef?: () => HostInstance | null }) | null | undefined;
    const [room, content, card] = [area, area?.getInnerViewRef?.(), opened.current].map((part) => part?.getBoundingClientRect?.());
    if (room && content && card && card.top < room.top) list.current?.scrollToOffset({ offset: Math.max(0, card.top - content.top - GAP), animated: false });
  }, [openId]);

  const isEmpty = !flagged.isLoading && !flagged.isError && items.length === 0;
  // Described once per error (an unexpected one is reported to Sentry once).
  const queueFailure = useMemo(
    () => (flagged.isError ? describeCommunityFailure(flagged.error, 'load_queue') : null),
    [flagged.isError, flagged.error],
  );

  const onConfirm = useCallback(() => {
    if (!pending) return;
    const { action } = pending;
    moderate.mutate(pending, {
      onSuccess: (outcome) => completion.show(moderationDoneCopy(action, outcome)),
      // The hook rolls the optimistic removal back; say what happened.
      onError: (err: unknown) => {
        const failure = describeCommunityFailure(err, 'moderate');
        Alert.alert(failure.title, failure.message);
      },
      // Never the question asked since.
      onSettled: () => setPending((asked) => (asked === pending ? null : asked)),
    });
  }, [pending, moderate, completion]);

  // A second quick tap goes no further back: the page is already leaving.
  const onBack = () => {
    if (navigation.isFocused()) navigation.goBack();
  };
  const promise = <Text style={s.promise}>{PROMISE}</Text>;

  return (
    <View style={[s.page, { paddingTop: insets.top }]} testID="coach-community-moderation-screen">
      <ReportsBar onBack={onBack} />
      {flagged.isLoading ? (
        <View style={s.center}>
          <ActivityIndicator color={fp.forest} testID="coach-community-moderation-loading" />
        </View>
      ) : flagged.isError && oldLink === null ? (
        <CoachErrorState
          message={queueFailure?.message ?? ''}
          onRetry={() => flagged.refetch()}
          retrying={flagged.isRefetching}
          testID="coach-community-moderation-error"
        />
      ) : isEmpty ? (
        <>
          {promise}
          <CoachRomanEmptyState
            result={emptyState}
            testID="coach-community-moderation-empty"
          />
        </>
      ) : (
        <FlatList
          ref={list}
          data={items}
          extraData={openId}
          keyExtractor={(i) => i.id}
          ListHeaderComponent={promise}
          renderItem={({ item, index }) => (
            <ReportCard
              item={item}
              first={index === 0}
              open={openId === item.id}
              box={openId === item.id ? opened : undefined}
              openId={openId}
              oldLink={oldUrl === linkOf(item) ? oldLink : null}
              onToggle={() => onToggle(item)}
              onOpenPost={() => navigation.navigate('CoachCommunityPostDetail', { postId: item.target_id, flagged: true })}
              onDecide={(action) => setPending({ item, action })}
              onPlaybackError={() => void refetchFlagged()}
            />
          )}
          contentContainerStyle={s.listContent}
          refreshControl={
            <RefreshControl
              refreshing={flagged.isRefetching && (pulled || oldLink === null)}
              onRefresh={() => {
                setPulled(true);
                void flagged.refetch().finally(() => {
                  setPulled(false);
                  setOldUrl(null);
                });
              }}
              tintColor={fp.forest}
            />
          }
        />
      )}

      {/* Decision confirmation (hard gate, no one-tap moderation). The testID
          keeps the historical `hide-confirm` name the suites target. */}
      <ConfirmModal
        visible={pending != null}
        title={pending ? confirmCopy(pending).title : ''}
        body={pending ? confirmCopy(pending).body : undefined}
        confirmLabel={pending ? confirmCopy(pending).confirm : 'Confirm'}
        variant={pending && (pending.action === 'hide' || pending.action === 'ban') ? 'destructive' : 'constructive'}
        busy={moderate.isPending}
        onConfirm={onConfirm}
        onCancel={() => setPending(null)}
        testID="coach-community-moderation-hide-confirm"
      />

      <CompletionToast state={completion.toast} />
    </View>
  );
}

/** Between two cards, and over a card that stands at the top. */
const GAP = 8;
/** "misinformation", the longest word of a reason, in the reason's letters at 100 percent. */
const LONGEST_WORD = 126;
const REGULAR = 'Inter_400Regular';
const SEMIBOLD = 'Inter_600SemiBold';

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: fp.surface },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  bar: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2, paddingBottom: 6, paddingHorizontal: 8 },
  barButton: { width: layout.touchMin, minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: SEMIBOLD, fontSize: 17, lineHeight: 21, color: fp.ink },
  barTitleLeft: { textAlign: 'left', paddingLeft: 4 },
  promise: { fontFamily: REGULAR, fontSize: 13, lineHeight: 19, color: fp.n700, paddingHorizontal: 16, paddingBottom: 12 },
  listContent: { paddingBottom: 24 },
  card: { marginHorizontal: 16, marginBottom: GAP, padding: 15, gap: 8, borderRadius: 16, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  reason: { flexGrow: 1, flexShrink: 1, fontFamily: SEMIBOLD, fontSize: 16, lineHeight: 22, color: fp.ink },
  tag: { minHeight: 22, justifyContent: 'center', borderRadius: 11, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: fp.sage },
  tagText: { fontFamily: SEMIBOLD, fontSize: 11.5, lineHeight: 16, color: fp.forest },
  tagLate: { color: fp.error },
  small: { fontFamily: REGULAR, fontSize: 13, lineHeight: 19, color: fp.n700 },
  box: { borderRadius: 16, backgroundColor: fp.sage, paddingHorizontal: 12, paddingVertical: 9 },
  held: { fontFamily: REGULAR, fontSize: 14, lineHeight: 19, color: colors.charcoal },
  opened: { gap: 4, paddingVertical: 10 },
  said: { gap: 4 },
  byline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  author: { flexGrow: 1, flexShrink: 1, fontFamily: SEMIBOLD, fontSize: 15, lineHeight: 20, color: fp.ink },
  content: { fontFamily: REGULAR, fontSize: 15, lineHeight: 22, color: fp.ink },
  post: { minHeight: layout.touchMin },
  viewPost: { fontFamily: SEMIBOLD, fontSize: 13.5, lineHeight: 18, color: fp.forest, marginTop: 4 },
  player: { gap: 8, marginTop: 4 },
  open: { minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 9 },
  openDark: { backgroundColor: fp.forest },
  openLine: { backgroundColor: fp.surface, borderWidth: 1.5, borderColor: fp.forest, paddingVertical: 7.5 },
  openText: { fontFamily: SEMIBOLD, fontSize: 16, lineHeight: 21, textAlign: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: layout.touchMin, justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0], paddingHorizontal: 11, paddingVertical: 8 },
  choiceText: { fontFamily: SEMIBOLD, fontSize: 13.5, lineHeight: 19 },
});
