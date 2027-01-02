/**
 * FR-871R7 (agent 180; m#871 Sol B871-1 / Opus B1): a member's Space info, from the (i) in the space chat header: what
 * the space is for and who is in it. The purpose is the space's description as its coach wrote it (SC-PURPOSE-BE,
 * backend#1178); none, no line. The people come from GET community/cohorts/:id/members (spaceMembers.ts), laid out after
 * mockup C6CHAT-S-V2 c07: Coach, Team (only when the space has one), then "{n} members" with the viewer first ("You"), each
 * on the space chat's tiles (SpaceChatRow COACH_TILE and tileFor).
 * CHAT-LOOK-M (c07, s05_big): the viewer's own coach reads "Your coach" and has a "Message {coach}" button, which opens that
 * chat once the sheet has gone; only for a client, and only while that chat is open (useCoachChatClosed). From 50 people on
 * the coach and the team are asked for at once (the server lists by id), a field searches every page, and the first five
 * members stand over "Show all {n}".
 * People are asked for only once the server let the viewer in on this visit (`people: 'open'`), so a page drawn from the
 * saved cache never lists them for someone who lost the space ('wait' shows the loading rows, or the connection line when
 * offline; 'closed' shows none). 'failed' (FR-897, m#897 LO-897 B1): the chat's own read failed without a refusal, so
 * the people cannot be asked for yet; the could-not-load line, and Try again reloads the chat (`onRetry`).
 * Loading and could-not-load come from src/ui (QuietLoading, QuietError with Try again).
 * No coach controls here: the coach's space page has them. Look: the page's white, radius.sheet top corners, a grab, 44 pt
 * targets, small grey text in graphite (owner #168-13).
 * W897-CLOSE (agent 185, owner "#181-W2 - option 1"): a visible Close leads the header, where C6CHAT-S-V2 puts it (c07's
 * Back, the X of v1/k07/p3, in forest): the community sheets' X (ChallengeProgressSheet) under the word the sheet already
 * speaks, "Close" (C6-S-137). It closes as the scrim and Android Back do (onClose) and is the first thing VoiceOver reads,
 * the sheet staying modal for it, so a screen reader user always has a way out.
 * FR-912 (agent 185; m#912 LS-912 B1/B2, LO-912 B1/N3): the X stays level with the name's first line at every text size
 * (the line grows with the system text size, the 44 pt Close does not, so the name's top inset shrinks by half the growth,
 * and past 183% the Close drops instead); the scrim keeps the sighted tap but is hidden from VoiceOver and TalkBack, so
 * the sheet speaks one Close.
 * FR-912R2 (agent 186; m#912 LO-912R2 B1): the inset follows the name's first line as the phone draws it (onTextLayout),
 * not 24 x fontScale: from Android 14 large text grows non-linearly (at 130% a 24 pt line is drawn 26.4 pt, not 31.2), so
 * the formula stays only as the first frame's guess, before the first layout.
 */
import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  AccessibilityInfo, ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
  type NativeSyntheticEvent, type TextLayoutEventData,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MonogramBadge from '../coach/MonogramBadge';
import { QuietOverline } from '../../../ui';
import { QuietError, QuietLoading, loadFailureMessage } from '../../../ui/states/QuietStates';
import HapticPressable from '../../HapticPressable';
import SearchBar from '../SearchBar';
import { CommunityApiError } from '../../../api/apiCall';
import { brand, colors, forestPop as fp, neutral, radius, spacing, typography, withAlpha } from '../../../theme/tokens';
import { COACH_TILE, HashGlyph, SMALL_GREY, tileFor } from './SpaceChatRow';
import { matchIn, membersCount, useSpaceMembers, useSpaceStaff, type SpaceMember } from './spaceMembers';
import { useCoachChatClosed } from '../../../hooks/useCoachChatClosed';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import { messageCoachLabel, nameOrNull } from '../../../utils/userName';
import { MEMBER } from '../../../api/memberName';

export type SpacePeopleAccess = 'wait' | 'open' | 'closed' | 'failed';

export interface SpaceInfoSheetProps {
  cohortId: string;
  name: string;
  /** "{n} members" (C6-S-10), as the header has it, and that number. */
  members: string;
  count?: number;
  /** What stands before the name in the chat's bar (SpaceSign); the hash when not given. */
  sign?: React.ReactNode;
  /** CHAT-LOOK-M: the viewer's own coach, and the way to that chat, run once the sheet has gone (absent on a coach's side). */
  coachId?: string | null;
  onMessageCoach?: () => void;
  /** What the space is for; null or absent draws no purpose line. */
  description?: string | null;
  viewerId?: string | null;
  people: SpacePeopleAccess;
  /** 'failed': the chat read's error, and the page's reload with whether it is under way. */
  error?: unknown;
  onRetry?: () => void;
  retrying?: boolean;
  offline: boolean;
  onClose: () => void;
}

/** The connection sentence of loadFailureMessage, for a sheet opened offline before any answer came back. */
const NO_CONNECTION = { isAxiosError: true };
const shown = (err: unknown, offline: boolean) => (offline || (err instanceof CommunityApiError && err.kind === 'network') ? NO_CONNECTION : err);

export default function SpaceInfoSheet(p: SpaceInfoSheetProps): React.ReactElement {
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const purpose = p.description?.trim();
  // The name's first line as drawn (Android 14+ scales text non-linearly); until the first layout, the linear guess.
  const [drawnLine, setDrawnLine] = React.useState<number | null>(null);
  const onTitleLayout = (e: NativeSyntheticEvent<TextLayoutEventData>) => {
    const h = e.nativeEvent.lines[0]?.height;
    if (h && h > 0) setDrawnLine((was) => (was != null && Math.abs(was - h) < 0.5 ? was : h));
  };
  // The gap from the 44 pt Close's centre down to the centre of the name's first line; negative once that line passes 44 pt.
  const level = CLOSE / 2 - (drawnLine ?? TITLE_LINE * (fontScale || 1)) / 2;
  // As SpaceMessageSheet: on an iPhone the chat opens from onDismiss, so its page never comes up under a closing sheet.
  const [open, setOpen] = React.useState(true);
  const leaving = React.useRef(false);
  const gone = () => {
    if (!leaving.current) return;
    leaving.current = false;
    p.onClose();
    p.onMessageCoach?.();
  };
  const messageCoach = () => {
    leaving.current = true;
    if (Platform.OS === 'ios') setOpen(false);
    else gone();
  };
  // A search narrows the list: a big space's sheet keeps its height, so the field stays under the finger. With the
  // keyboard up the sheet ends on it, and never reaches the phone's clock.
  const big = (p.count ?? 0) >= BIG;
  const people: PeopleProps = {
    cohortId: p.cohortId, name: p.name, count: p.count, viewerId: p.viewerId, offline: p.offline, coachId: p.coachId,
    onMessageCoach: p.onMessageCoach ? messageCoach : undefined,
  };
  return (
    <Modal transparent visible={open} animationType="slide" statusBarTranslucent onRequestClose={p.onClose} onDismiss={gone} testID="space-info-modal">
      <KeyboardAvoidingView style={[s.scrim, { paddingTop: Math.round(height * 0.08) }]}>
        {/* A tap outside closes it; not an accessibility element (one Close for VoiceOver and TalkBack: the header's). */}
        <Pressable style={StyleSheet.absoluteFill} onPress={p.onClose} accessible={false} importantForAccessibility="no" testID="space-info-scrim" />
        <View style={[s.sheet, { maxHeight: height * 0.85 }, big ? { height: height * 0.85 } : null]} accessibilityViewIsModal onAccessibilityEscape={p.onClose} testID="space-info-sheet">
          <View style={s.grab} />
          <View style={s.head}>
            <HapticPressable intent="light" onPress={p.onClose} accessibilityRole="button" accessibilityLabel="Close" testID="space-info-close"
              style={({ pressed }) => [s.close, level < 0 ? { marginTop: -level } : null, pressed ? s.pressed : null]}>
              <Ionicons name="close" size={22} color={fp.forest} />
            </HapticPressable>
            <View style={[s.headText, { paddingTop: Math.max(0, level) }]}>
              <View style={s.titleRow} accessible accessibilityRole="header">
                {p.sign ?? <HashGlyph color={SMALL_GREY} />}
                <Text style={s.title} numberOfLines={2} onTextLayout={onTitleLayout}>{p.name}</Text>
              </View>
              <Text style={s.sub}>{p.members}</Text>
            </View>
          </View>
          <ScrollView style={s.scroll} contentContainerStyle={[s.body, { paddingBottom: insets.bottom + spacing.xl }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" testID="space-info-scroll">
            {purpose ? <Text style={s.purpose} testID="space-info-purpose">{purpose}</Text> : null}
            {p.people === 'failed' ? (
              <QuietError message={loadFailureMessage(shown(p.error, p.offline), 'People')} onRetry={p.onRetry} retrying={p.retrying}
                layout="inline" testID="space-info-people-failed" />
            ) : p.people === 'wait' && p.offline ? (
              // Offline on the saved page: the connection line, no button; the chat's own read lets the people in once back.
              <QuietError message={loadFailureMessage(NO_CONNECTION, 'People')} layout="inline" testID="space-info-people-offline" />
            ) : p.people === 'wait' ? <QuietLoading label="Loading people" rows={3} testID="space-info-people-loading" /> : null}
            {p.people !== 'open' ? null : big ? <BigPeople {...people} /> : <People {...people} />}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface PeopleProps {
  cohortId: string;
  name: string;
  count?: number;
  viewerId?: string | null;
  offline: boolean;
  coachId?: string | null;
  onMessageCoach?: () => void;
  /** A big space's coach and team, read by role (BigPeople): the people, 'wait', or 'failed'. */
  staff?: SpaceMember[] | 'wait' | 'failed';
  onStaff?: () => void;
}

function BigPeople(p: PeopleProps): React.ReactElement {
  const more = !!useSpaceMembers(p.cohortId, true).hasNextPage; // one page holds everyone: nobody else to ask for
  const staff = useSpaceStaff(p.cohortId, more);
  return (
    <People {...p} staff={staff.data ?? (!more ? [] : staff.isLoading ? 'wait' : 'failed')} onStaff={() => void staff.refetch()} />
  );
}

function People({ cohortId, name, count = 0, viewerId, offline, coachId, onMessageCoach, staff, onStaff }: PeopleProps): React.ReactElement | null {
  const q = useSpaceMembers(cohortId, true);
  const big = !!staff;
  const [typed, setTyped] = React.useState('');
  const [all, setAll] = React.useState(false);
  const query = typed.trim();
  // A page can repeat someone if the space changed between two pages: each person shows once.
  const people = React.useMemo(() => {
    const seen = new Set<string>();
    return [...(Array.isArray(staff) ? staff : []), ...(q.data?.pages ?? []).flatMap((pg) => pg.members)]
      .filter((m) => (seen.has(m.user_id) ? false : (seen.add(m.user_id), true)));
  }, [staff, q.data]);
  // Searching or showing everyone reads page after page to the end, one at a time; a page that fails stops it (Try again).
  const readOn = big && (!!query || all) && !!q.hasNextPage && !q.isFetching && !q.isError;
  React.useEffect(() => { if (readOn) void q.fetchNextPage(); }, [readOn, q]);
  const found = query ? people.filter((m) => matchIn(m.display_name, query)) : people;
  const none = !!query && !found.length && !q.hasNextPage;
  React.useEffect(() => { if (query && !q.hasNextPage) AccessibilityInfo.announceForAccessibility?.(found.length === 1 ? '1 person' : `${found.length} people`); },
    [query, q.hasNextPage, found.length]);

  if (!q.data || staff === 'wait') {
    if (!q.data && q.error) {
      // 403 / 404: the server no longer lets this viewer read the space (the page says so); the sheet lists no one.
      if (q.error instanceof CommunityApiError && (q.error.kind === 'forbidden' || q.error.status === 404)) return null;
      return (
        <QuietError message={loadFailureMessage(shown(q.error, offline), 'People')} onRetry={() => void q.refetch()} retrying={q.isFetching}
          layout="inline" testID="space-info-people-error" />
      );
    }
    return <QuietLoading label="Loading people" rows={3} testID="space-info-people-loading" />;
  }
  const coach = found.filter((m) => m.role === 'coach');
  const team = found.filter((m) => m.role === 'co_coach');
  const rest = found.filter((m) => m.role !== 'coach' && m.role !== 'co_coach');
  const members = [...rest.filter((m) => m.user_id === viewerId), ...rest.filter((m) => m.user_id !== viewerId)];
  const folded = big && !all && !query;
  // Every page in: the names there are (a person this viewer blocked is left out of them, not of the space's number). Before
  // that the space's number without the coach and the team, once both are known.
  const total = !q.hasNextPage ? rest.length : Array.isArray(staff) ? Math.max(rest.length, count - coach.length - team.length) : null;
  const drawn = folded ? members.slice(0, FIRST) : members;
  const alone = !q.hasNextPage && !people.some((m) => m.user_id !== viewerId);
  const row = (m: SpaceMember) => <Person key={m.user_id} m={m} you={m.user_id === viewerId} yours={!!coachId && m.user_id === coachId} onMessage={onMessageCoach} />;
  // With people still to come, whichever read failed says so: the next page, all of them read again, or the coach and team.
  const failed = !!q.hasNextPage && (q.isError || (folded && staff === 'failed'));
  return (
    <View testID="space-info-people">
      {big ? (
        <SearchBar value={typed} onChangeText={setTyped} placeholder={`Search ${count.toLocaleString('en-US')} members`} accessibilityLabel={`Search ${count.toLocaleString('en-US')} members`}
          icon={{ size: 20, color: fp.n700 }} maxLength={80} style={s.search} inputStyle={s.searchField} testID="space-info-search-bar" inputTestID="space-info-search" />
      ) : null}
      {query ? (
        <View style={s.found}>
          {[...coach, ...team, ...members].map(row)}
          {none ? <Text style={s.none} accessibilityLiveRegion="polite" testID="space-info-none">{`No one called "${query}" can read ${name}.`}</Text> : null}
        </View>
      ) : (
        <>
          <Group label="Coach" people={coach} row={row} />
          <Group label="Team" people={team} row={row} />
          <Group label={total === null ? 'Members' : membersCount(total)} people={drawn} row={row} />
        </>
      )}
      {alone && !query ? <Text style={s.alone} testID="space-info-alone">No one else is here yet.</Text> : null}
      {failed ? (
        <QuietError message={loadFailureMessage(shown(q.error, offline), 'People')} onRetry={() => { if (staff === 'failed') onStaff?.(); if (q.isError) void q.fetchNextPage(); }} retrying={q.isFetchingNextPage}
          layout="inline" testID="space-info-more-error" />
      ) : big && (query || all) ? (q.hasNextPage ? <ActivityIndicator style={s.reading} color={fp.deep} testID="space-info-reading" /> : null)
        : q.hasNextPage || members.length > drawn.length ? (
          <HapticPressable intent="light" onPress={() => (big ? setAll(true) : void q.fetchNextPage())} disabled={q.isFetchingNextPage} accessibilityRole="button"
            accessibilityLabel={big && total !== null ? `Show all ${total.toLocaleString('en-US')}` : 'Show more people'}
            accessibilityState={{ disabled: q.isFetchingNextPage, busy: q.isFetchingNextPage }}
            testID="space-info-more" style={({ pressed }) => [s.outline, s.more, pressed ? s.pressed : null]}>
            {q.isFetchingNextPage ? <ActivityIndicator color={fp.deep} />
              : <Text style={s.outlineText}>{big && total !== null ? `Show all ${total.toLocaleString('en-US')}` : 'Show more'}</Text>}
          </HapticPressable>
        ) : null}
    </View>
  );
}

function Group({ label, people, row }: { label: string; people: SpaceMember[]; row: (m: SpaceMember) => React.ReactElement }): React.ReactElement | null {
  if (people.length === 0) return null;
  return (
    <View style={s.group}>
      <QuietOverline style={s.overline} accessibilityRole="header">{label}</QuietOverline>
      {people.map(row)}
    </View>
  );
}

function Person({ m, you, yours, onMessage }: { m: SpaceMember; you: boolean; yours: boolean; onMessage?: () => void }): React.ReactElement {
  const coach = m.role === 'coach';
  const name = nameOrNull(m.display_name) ? m.display_name : MEMBER;
  const tile = coach ? COACH_TILE : tileFor(m.user_id);
  const line = you ? 'You' : yours ? 'Your coach' : null;
  return (
    <View style={s.person}>
      <View style={s.personMain} accessible accessibilityLabel={line ? `${name}, ${line.toLowerCase()}` : name} testID={`space-info-person-${m.user_id}`}>
        <MonogramBadge personId={coach ? m.user_id : undefined} avatarUrl={m.avatar_url} name={name} tile={s.avatar}>
          <View style={[s.avatar, { backgroundColor: tile.bg }, tile.edge ? { borderWidth: 1, borderColor: tile.edge } : null]}>
            <Text style={[coach ? s.coachInitial : s.initial, { color: tile.fg }]}>{name.trim().charAt(0).toUpperCase()}</Text>
          </View>
        </MonogramBadge>
        <View style={s.who}>
          <Text style={s.name} numberOfLines={2}>{name}</Text>
          {line ? <Text style={s.you}>{line}</Text> : null}
        </View>
      </View>
      {yours && !you && onMessage ? <MessageCoach coachId={m.user_id} name={name} onPress={onMessage} /> : null}
    </View>
  );
}

/** c07: "Message Sam", only once this client's chat with the coach is known to be open (either person's block closes it). */
function MessageCoach({ coachId, name, onPress }: { coachId: string; name: string; onPress: () => void }): React.ReactElement | null {
  const chat = useCoachChatClosed(coachId);
  if (!chat.known || chat.closed) return null;
  const label = messageCoachLabel(name);
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID="space-info-message-coach"
      style={({ pressed }) => [s.outline, pressed ? s.pressed : null]}>
      <Text style={s.outlineText}>{label}</Text>
    </HapticPressable>
  );
}

/** s05_big: from this many people on, the search field and "Show all {n}" under the first five members. */
const BIG = 50;
const FIRST = 5;
/** The Close's square and the name's line height at 100% (s.close, s.title). */
const CLOSE = 44;
const TITLE_LINE = 24;

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.4) },
  sheet: { flexShrink: 1, backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 8, gap: 2 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 10, backgroundColor: fp.sageLine },
  // The Close leads the header (C6CHAT-S-V2): a 44 pt square, its X on the content edge; the name's first line is centred
  // level with the X by the top inset worked out from the drawn line (`level`: 10 pt at 100%; at 130%, 6.4 pt on iOS and
  // 8.8 pt on Android 14+).
  head: { flexDirection: 'row', alignItems: 'flex-start' },
  close: { width: CLOSE, height: CLOSE, alignItems: 'flex-start', justifyContent: 'center' },
  headText: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 19, lineHeight: TITLE_LINE, color: fp.ink, flexShrink: 1 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: SMALL_GREY },
  scroll: { flexGrow: 0, marginTop: spacing.md },
  body: { gap: spacing.md },
  purpose: { ...typography.body, fontSize: 15, lineHeight: 22, color: fp.ink },
  group: { gap: 2 },
  overline: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 12, lineHeight: 16, letterSpacing: 1.1, color: brand[500], marginTop: spacing.lg, marginBottom: spacing.xs },
  // The space chat's avatar (SpaceChatRow: 40 pt, 12 pt corners) beside a 44 pt row.
  // Large text: a button that no longer fits beside the name stands under it.
  person: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: spacing.md, minHeight: 52, paddingVertical: 6 },
  personMain: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexGrow: 1, flexShrink: 1, flexBasis: 150 },
  avatar: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  coachInitial: { fontFamily: 'CormorantGaramond_600SemiBold', fontSize: 23, lineHeight: 28 },
  who: { flex: 1, minWidth: 0 },
  name: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15, lineHeight: 20, color: fp.ink },
  you: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: fp.brand400 },
  alone: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: SMALL_GREY, marginTop: spacing.xs },
  // c07 / s05_big .btn.s: 44 tall, radius 12, a 1.5 pt forest edge, forest words.
  outline: {
    minHeight: 44, borderRadius: radius.button, borderWidth: 1.5, borderColor: fp.forest, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14,
  },
  outlineText: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15, lineHeight: 20, color: fp.forest, textAlign: 'center' },
  more: { marginTop: spacing.sm },
  // s05_big: a white field, a sage line, the glass (the app's own SearchBar); as tall empty as with its Clear button in it.
  search: { gap: 10, minHeight: Platform.OS === 'ios' ? 46 : 50, paddingVertical: 0, paddingLeft: 14, paddingRight: 0, borderRadius: radius.button, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  searchField: { minWidth: 0, minHeight: 44, paddingRight: 14, fontFamily: 'Inter_400Regular', color: fp.ink },
  found: { paddingTop: spacing.sm },
  none: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.ink, paddingVertical: spacing.sm },
  reading: { paddingVertical: spacing.md },
  pressed: { opacity: 0.7 },
});
