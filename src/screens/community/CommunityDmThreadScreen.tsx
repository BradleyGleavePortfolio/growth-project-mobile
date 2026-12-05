/**
 * CommunityDmThreadScreen — a single 1:1 DM conversation (product plan §2.10).
 * Messages render newest-first in an inverted list with mine/theirs bubbles and
 * a "sending" treatment for optimistic messages. Sending is optimistic with
 * rollback (useSendDm). The wire posture holds: realtime carries only pings, so
 * the authoritative messages always come from REST.
 *
 * Empty conversation → Roman-voiced empty state with a primary action.
 * Standardized on semanticColors / tokens.ts.
 *
 * DM-PARITY-DM-M (owner 203-D67, #ALM-E56: "DM's should be as close to spaces as possible ... make it exactly like its
 * already made in other spaces"): the conversation is the shared 1:1 chat body (space-chat/one-to-one/OneToOneChat.tsx,
 * place 'dm'): the space chat's rows (a name, a tile and a time on every row, the Coach mark on her coach's rows), its
 * day lines, its box (the draft `dm:<workspace>:<person>` kept, 4000 at most), its persisted outbox (Sending…, Waiting to
 * send, Not sent with Try again and Delete) under the `dm:` transport with an Idempotency-Key per row (useDmChat), Copy
 * and the hold sheet with Report and Block through SafetyMenu. Names, tiles and the Coach mark come from this screen:
 * the DM read carries no sender fields. Reply, the New messages line, photos and voice notes stay off until their rows.
 * Kept as it was: the gate (useConversationClosed, useClosedBy and BLOCK-TELL's line), the header's Report and Block on
 * the other person's newest message, a refused send closing the thread (close(err), now told by the transport) or saying
 * why (describeCommunityFailure), the fixed load words, "Say hello" and the former coach's page.
 *
 * COMMUNITY-DM-FORMER-REACH-M (owner ALM-P1, ALM-D5; 203-D12, 203-D51): with her one former coach (GET /community/me
 * former_coach_dms[0]) the thread reads that coach's community, not hers, and is Style 3's Style C page (FormerCoach.tsx):
 * the masthead, the conversation on the sheet, the three dots' sheet, and the closed page. No new route param: the
 * community comes from /me. `inGate` is the locked Community page's way in (no coach: JoinCoachState.tsx).
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  View,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Text,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../../theme/useTheme';
import { forestPop as fp, typography } from '../../theme/tokens';
import HapticPressable from '../../components/HapticPressable';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useCommunityMe, useMyCoachName } from '../../hooks/useCommunity';
import { useDmChat, useNavFocused } from '../../hooks/useDmChat';
import { CommunityEmptyState, ThreadHeader } from '../../components/community';
import SafetyMenu from '../../components/community/SafetyMenu';
import OneToOneChat, { type OneToOneList } from '../../components/community/space-chat/one-to-one/OneToOneChat';
import type { SpaceMessage } from '../../components/community/space-chat/spaceChatApi';
import { ForestStatusBar } from '../../components/StatusBarBand';
import { describeCommunityFailure } from '../../api/communityErrors';
import { useConversationClosed, useServerAnswered, useClosedBy, ConversationClosedLine } from '../../components/messaging/ConversationClosed';
import { FormerCoachClosed, FormerCoachMasthead, FormerCoachPaper, FormerCoachSheet, useFormerThread } from '../../components/community/FormerCoach';
import type { CommunityNav, CommunityRoute } from './communityNavTypes';
import { NO_NAME, initialsOf } from './coach-dm/coachDm';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';

const DM_MAX = 4000; // mirror backend SendDmDto (body 1..4000)
/** The DM read is one page, newest first (the server's 30), as before: no older page to load. */
const ONE_PAGE: OneToOneList = { hasNextPage: false, isFetchingNextPage: false, pageCount: 1, fetchNextPage: () => undefined };

export default function CommunityDmThreadScreen({ inGate }: {
  /** The locked page's thread (no coach, no stack): who, and Back to the page. */
  inGate?: { recipientId: string; onBack: () => void };
} = {}): React.ReactElement {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const { semanticColors } = useTheme();
  const navigation = useNavigation<CommunityNav>();
  const route = useRoute<CommunityRoute<'CommunityDmThread'>>();
  const recipientId = inGate?.recipientId ?? route.params?.recipientId ?? '';
  const goBack = inGate ? inGate.onBack : () => navigation.goBack();
  const client = useCurrentUser();
  // COACH-DM-CLIENT-M: a given name wins; my own coach (client.coach_id) is named as the app knows them (useMyCoachName,
  // as the composer), "Coach" until then; anyone else, a former coach included, is NO_NAME, never "Coach".
  const given = route.params?.participantLabel;
  const myCoach = !!recipientId && recipientId === client?.coach_id;
  const coach = useMyCoachName(given === undefined && myCoach ? client?.coach_id : null);
  const participantLabel = given ?? (myCoach ? coach.name ?? 'Coach' : NO_NAME);
  // REFINE-985 (C6CHAT-S-V2 c08's bar): my own coach, once the phone knows the name, gets "Your coach" (SpaceTree.tsx:68)
  // under it and their initial in c08's tile; while the name is unknown, and for anyone else, no line and no tile.
  const coachLine = given === undefined && myCoach && coach.name ? coach.name : null;
  // REFINE-985R3 TILE-1: one letter, as c08 draws (the name's first character, whatever its script).
  const coachLetter = coachLine ? Array.from(initialsOf(coachLine) ?? '')[0] ?? null : null;
  const me = useCommunityMe();
  const { former, gone } = useFormerThread(me.data, client?.coach_id, recipientId);
  const workspaceId = former?.workspaceId ?? me.data?.workspace_id ?? '';
  // Her coach now, for the former page's closed state (the list's read: usually in memory already).
  const myCoachNow = useMyCoachName(former ? client?.coach_id : null);
  const [about, setAbout] = useState(false);

  // DM-PARITY-DM-M: a send refused with 403 / 404 (the transport's onRefused) closes the thread, or says why; its code
  // also says who closed it (BLOCK-TELL), as the read refusal's does.
  const [sendRefusal, setSendRefusal] = useState<{ id: string; error: unknown } | null>(null);
  const onRefused = (err: unknown) => {
    setSendRefusal({ id: recipientId, error: err });
    if (!close(err)) {
      const failure = describeCommunityFailure(err, 'send_message');
      Alert.alert(failure.title, failure.message);
    }
  };
  const focused = useNavFocused(navigation as Parameters<typeof useNavFocused>[0]);
  const dm = useDmChat(workspaceId, recipientId, client?.id ?? null, focused, (err) => onRefused(err));
  const messages = dm.messages;
  // REFINE-985R3 (P-B; LS-985R2 N5): a refused read holds no saved answer, so its re-read (a ping, the return to the
  // front) starts with no error for a moment and the closed line would blink to "Loading messages…". This person's
  // refusal is held until that re-read answers.
  const [refusal, setRefusal] = useState<{ id: string; error: unknown } | null>(null);
  if (messages.error && (refusal?.id !== recipientId || refusal.error !== messages.error)) setRefusal({ id: recipientId, error: messages.error });
  const readError = messages.error ?? (messages.isFetching && messages.data === undefined && refusal?.id === recipientId ? refusal.error : null);
  // BLOCK-ALL-M: a block either way (or a ban) closes the DM: no composer, and the read refusal is not an empty thread.
  // FX-872: open only once the DM read came back. Signed in with no community membership (left, removed) is closed too.
  const noAccess = !former && me.isSuccess && !me.data?.workspace_id;
  const { closed, open, close } = useConversationClosed(
    recipientId,
    [readError],
    useServerAnswered(messages) && workspaceId.length > 0,
    noAccess || gone ? true : undefined,
  );
  // FIX-DMFR-M-1 C3: /me (read again on its 60 s floor) stopped listing her old coach: closed, and the thread is read
  // once more so a block's refusal says who closed it.
  const refetchMessages = messages.refetch;
  useEffect(() => {
    if (gone) void refetchMessages();
  }, [gone, refetchMessages]);
  // BLOCK-TELL #169-5: the read refusal's code (blocked_by_you / blocked_by_them) says who closed it.
  const by = useClosedBy(recipientId, closed, { errors: [readError, sendRefusal?.id === recipientId ? sendRefusal.error : null] });
  // FR-877R2 (LO C2): BAM-2b names them only by a name this screen was given, or, for my own coach, the bar's name
  // (COACH-DM-CLIENT-M). A member reached with no name (a link) gets BAM-1, never NO_NAME or "Coach" as their name.
  const shownName = given ?? (myCoach ? participantLabel : null);

  // FR-880R2 (Sol B1, LO-872R4 C2): the DM read waits for /community/me (it is off until the space is known), so a slow,
  // failed or offline me read is this screen's read too: the same two lines, and Try again reads me again.
  const meFailed = !me.data && me.isError;
  const reading = messages.isLoading || (!me.data && !me.isError);
  const failed = meFailed || (messages.isError && !open);
  const data = useMemo(() => messages.data ?? [], [messages.data]);
  // REFINE-985R3 EMPTY-1 (LO-985R2 C3 = LS-985R2 C2): empty is a read that answered with no messages (the coach
  // thread's rule). A re-read that fails keeps the saved answer, so a conversation stays a conversation and "Say hello"
  // is drawn only over a thread with none; a read that never answered is the failed page (`failed`, above).
  const isEmpty = !messages.isLoading && data.length === 0;
  // Header-level Report / Block acts on the latest message from the other
  // person (a report needs concrete content to review).
  const latestFromOther = data.find((m) => m.sender_user_id === recipientId && !m.deleted);
  const coachId = client?.coach_id ?? null;
  const openMyCoach = coachId && !inGate ? () => navigation.replace('CommunityDmThread', { recipientId: coachId }) : undefined;
  // Style 3 (S3_thread): the conversation and the box sit on the page's sheet, under the masthead.
  const Body = former ? FormerCoachPaper : React.Fragment;

  // DM-PARITY-DM-M: the thread as the shared body reads it. The DM read has no sender fields: her rows carry her name,
  // the other person's carry the name this screen shows (the former page: the server's name, or none), and only her own
  // coach's rows carry the Coach mark (so the menus never offer Block on her coach, and her former coach keeps Block).
  const myName = client?.name ?? client?.firstName ?? '';
  const otherName = former ? former.name ?? '' : given ?? (myCoach ? coach.name ?? 'Coach' : '');
  const rows = useMemo((): SpaceMessage[] => data.map((m) => ({
    id: m.id, cohort_id: dm.chatKey, sender_user_id: m.sender_user_id, body: m.body, kind: 'text', created_at: m.created_at,
    deleted: m.deleted,
    sender: { id: m.sender_user_id, name: m.sender_user_id === client?.id ? myName : otherName, avatar_url: null, is_coach: !!coachId && m.sender_user_id === coachId },
  })), [data, dm.chatKey, client?.id, myName, otherName, coachId]);
  // Closed, a text still on the phone cannot go: it stays where it was as Not sent (never vanishing), with its Try again
  // and Delete; no message from the server is drawn.
  const notSent = useMemo(() => dm.texts.map((r) => (r.state === 'waiting' ? { ...r, state: 'failed' as const } : r)), [dm.texts]);
  const viewer = { id: client?.id ?? '', name: myName, isCoach: false, coachId };
  const chat = (closedNow: boolean) => (
    <OneToOneChat
      chatKey={dm.chatKey}
      messages={closedNow ? [] : rows}
      pending={{ texts: closedNow ? notSent : dm.texts }}
      viewer={viewer}
      onSend={(body) => dm.send(body)}
      place="dm"
      list={ONE_PAGE}
      canPost={!closedNow && open}
      canReply={false}
      focused={focused}
      onBlocked={goBack}
      draftKey={recipientId && workspaceId ? `dm:${workspaceId}:${recipientId}` : undefined}
      maxLength={DM_MAX}
      empty={!closedNow && isEmpty && open ? (
        <View style={styles.center}>
          <CommunityEmptyState
            stem="dmThreadEmpty"
            firstName={client?.firstName ?? client?.name ?? null}
            title="Say hello"
            voiceB
            testID="community-dmthread-empty"
          />
        </View>
      ) : null}
    />
  );

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: fp.deep }]}
      edges={['top']}
      testID="community-dmthread-screen"
    >
      {/* FR-880R4 (Opus B2): the app's status band above takes the same deep forest, light icons, while this DM is in front. */}
      <ForestStatusBar />
      <KeyboardAvoidingView
        keyboardVerticalOffset={keyboardOffset}
        style={[styles.flex, { backgroundColor: former ? fp.deep : semanticColors.bgPrimary }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {former ? <FormerCoachMasthead name={former.name} onBack={goBack} onAbout={closed ? undefined : () => setAbout(true)} /> : null}
        {/* FR-880R3 (Sol B2, #172-10): Voice B Studio frame 05b's deep-forest bar, open or closed; a 1:1 DM has no
            member count. REFINE-985: 05b's type and spacing (voiceB); Report / Block bare and light on the bar, as 05b's
            info button (no chip). */}
        {former ? null : <ThreadHeader
          tone="deep"
          voiceB
          title={participantLabel}
          subtitle={coachLine ? 'Your coach' : undefined}
          initials={coachLetter}
          onBack={() => navigation.goBack()}
          trailing={latestFromOther ? (
            <SafetyMenu
              targetType="message"
              targetId={latestFromOther.id}
              authorUserId={recipientId}
              authorName={participantLabel}
              viewerUserId={client?.id}
              viewerCoachId={client?.coach_id}
              onBlocked={goBack}
              triggerColor={fp.onDeep}
              triggerSize={22}
              testID="community-dmthread-safety"
            />
          ) : null}
          testID="community-dmthread-header"
        />}

        <Body>
        {closed ? (former
          ? <FormerCoachClosed by={by} name={former.name} coachName={myCoachNow.name} onCoach={openMyCoach} />
          : dm.texts.length > 0 ? chat(true) : <View style={styles.flex} /> /* closed: no message text, no "Say hello" */
        ) : reading || failed ? ( /* FR-872 (Opus C2): never blank, never stuck */
          <View style={styles.center} accessibilityState={{ busy: reading }} testID="community-dmthread-state">
            <Text style={[typography.bodySmall, styles.stateText, { color: semanticColors.textMuted }]}>
              {reading ? 'Loading messages…' : 'Messages did not load. Check your connection, then try again.'}
            </Text>
            {failed ? <HapticPressable onPress={() => void (meFailed ? me.refetch() : messages.refetch())} accessibilityRole="button"
              accessibilityLabel="Try again" testID="community-dmthread-retry" style={styles.retry}>
              <Text style={[typography.bodySmall, styles.stateText, { color: semanticColors.accentText }]}>Try again</Text>
            </HapticPressable> : null}
          </View>
        ) : chat(false)}

        {closed && !former && coach.settled ? ( // the line waits for my coach's name, as the box's does, so it never changes
          <ConversationClosedLine by={by} name={shownName} testID="community-dmthread-closed" />
        ) : null}
        </Body>
      </KeyboardAvoidingView>
      {former ? (
        <FormerCoachSheet visible={about} name={former.name} coachId={former.coachId} reportMessageId={latestFromOther?.id ?? null}
          onClose={() => setAbout(false)} onBlocked={goBack} />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
  stateText: { textAlign: 'center', paddingHorizontal: 24 },
  retry: { minHeight: 44, justifyContent: 'center' },
});
