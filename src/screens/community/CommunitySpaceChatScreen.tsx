/**
 * SC-M1 (agent 168, owner #167-3 / #167-5 / #167-6 op 1), FX-871 (agent 169): the space chat. One Slack / iMessage-style
 * stream per space, newest at the bottom, for members and the coach. Registered only behind `communitySpaceChat` (off by
 * default); with the flag off SpaceTree and the coach space list open today's screens.
 *   - Header (mockup VOICE-B 05b): the space list on the left (members: the space drawer; the coach: the coach's space
 *     list), `# name` and the member count, and the info button: the coach's opens the space's page (members, invites,
 *     removals); a member's opens a read-only sheet with the space's name, member count, purpose and people
 *     (SpaceInfoSheet: FR-871R6 Opus B1, FR-871R7 Sol B871-1). STRIP-945-M (203-D59 op 1): while in front it owns the app's top strip
 *     (StatusBarBand) in the bar's own deep, light clock and icons, as the DM threads do, and gives it back when it is not.
 *     CHAT-LOOK-M (the owner's goal pictures, 12-27; #ALM-E202): the list button stands alone at the left for a member too.
 *     The way out is the list's first row, Home (CLIENT-COMMUNITY-HOME-M), Android's Back and the iPhone's swipe; the Back
 *     of COMMUNITY-C-M is gone with it. Before the name stands the space's own sign (SpaceSign).
 *   - Rows: SpaceChatRow (GOAL 9), a short chat from the top down, day lines (Style B's day format), voice rows when communityVoiceNotes is on, photo rows with their caption.
 *   - Composer: SpaceChatComposer (pill field, slots for SC-M4's "+" and SC-M2's mic), shown only once the server let
 *     this person in on this visit (useServerAnswered: a page restored from the saved cache at a cold start does not
 *     count, FR-871R6 Opus B3), so a banned member never gets a box to type in (owner 10-22 ban ruling).
 *   - Announcements (a coach-posting space): members get no composer, only "Only Sam posts here." (CoachOnlyBand); the
 *     coach posts as usual. A member who chooses Reply on the coach's post gets the field until the reply is sent or cancelled.
 *     SPACE-REPLIES-OFF-CHAT-M (203-D71 op 1): "Who can post" (posting_policy) decides, for every kind of space, as the
 *     server's assertCanPost does: an Announcements space set to All members gives members the composer. A server that
 *     sends no posting_policy keeps the kind's rule.
 *   - SPACE-REPLIES-OFF-CHAT-M (b#1275 CONTRACT 7360258456 item 3): while the space's Replies in threads is off
 *     (replies_enabled false; absent reads as on) there is no Reply anywhere here, for the coach too, and a read that
 *     turns it off ends reply mode; replies already there stay readable. A reply refused with 403
 *     community.space.replies_off is Not sent with its one line (no Try again) and the space list is read again.
 *   - SC-M3 (agent 184, owner #167-5 TEXT-REPLIES): press and hold a row for SpaceMessageSheet (Reply, Copy, Report, Block).
 *     Reply puts ReplyComposer above the field (no mic while it is set) and the text goes with parent_message_id; a
 *     reply draws its quote (SpaceReplyQuote), which scrolls to the message when it is loaded here. REPORT-ANY-M: Report
 *     and Block run SafetyMenu's own flow once the sheet has gone. CHAT-LOOK-M: a message has no •••, so the hold opens on
 *     every live row and Delete and the coach's Remove for everyone are in it too, and all of them on the row for a screen
 *     reader.
 *     FR-909: reply mode and the sheet follow the message (useSpaceChat): a removal, a delete, a block or a closed space
 *     ends reply mode and closes the sheet, Copy reads the message as it is when it runs, and a member's reply refused
 *     for its words in Announcements keeps the field until it is back in it (LO-909 B2).
 *   - No access (the server answers a read or a send with 404 or 403: not a member, or banned): no space content and no
 *     composer. SPACE-STATES-M (owner #203-E54, "closed and empty chat spaces - style 2" = 203-D27 op 2, the Slot band;
 *     GOAL ctx#538 frames s2_S1 / s2_S2b): the Studio closed bar of coach messages (ConversationClosedLine `studio`,
 *     m#962) where the composer was, saying "This conversation is closed" (BAM-1, owner #169-5) and nothing about why,
 *     with Back to spaces under it (members: the space drawer; the coach: the coach's space list) and one quiet line in
 *     the body, "Messages in this space are hidden.". The keyboard goes down with the composer; the bar is said once.
 *   - Empty (s2_S3 / S4 / S5): a "This is the start of {space}." row at the top of the stream with the space's purpose and
 *     member count, for everyone in the space; a coach-only space draws its slot line in the d2 band, sage (CHAT-LOOK-M);
 *     the coach gets one suggestion that fills the box ("Welcome to {space}."),
 *     never sends it.
 *   - "New messages" line and pill from SC-BE2's read cursor; both hidden while the server has no read route. The page
 *     opens there (or at the message asked for), loading older pages until that row is loaded (FR-871 Sol B1), once the
 *     cursor has answered. Read marks and the pill follow what is on screen (FlatList viewability), not a scroll
 *     distance: the newest row seen is marked, only while the page is in front and after it has opened in place. A row
 *     counts as seen when most of it is on screen, or when it fills most of the screen (a message taller than the
 *     screen; FR-871R5, m#871 Sol B2). Opening in place tries the row again until the rows around it have measured
 *     (FR-871R5, m#871 Opus B1 / Sol B1).
 *   - A row the coach removed (b#1165: deleted with removed_by) keeps its place as one quiet line (REMOVED-BY-M2, owner
 *     #174-4); an author's own delete still vanishes. Only live rows count for the read mark, the New messages line and
 *     the pill: the server counts unread without deleted rows and will not take one as the read mark.
 *   - Offline: no line about it; a voice note waiting on the phone says so in its card (owner 10-20 12:25, FR-871R5).
 *   - COMMUNITY-MENTIONS-M (#ALM-E88), only with communitySpaceMentions on: the box gets the space's name ("@" lists who
 *     can read it), a pick's places go to the outbox with the text, and each row draws the tags it names (the server's,
 *     or a row still on the phone's own) for this viewer. Off: the box, the send and the rows are as before.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Alert, FlatList, Keyboard, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
  type ViewToken,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { StackActions, useIsFocused, useNavigation, useRoute, type NavigationProp, type ParamListBase, type RouteProp } from '@react-navigation/native';
import { useStatusBarBandWhile } from '../../components/StatusBarBand';
import { SpaceListButton } from '../../components/community/SpaceDrawer';
import SpaceChatComposer from '../../components/community/space-chat/SpaceChatComposer';
import SpaceChatMic from '../../components/community/space-chat/SpaceChatMic';
import SpaceChatSkeleton from '../../components/community/space-chat/SpaceChatSkeleton';
import SpaceInfoSheet from '../../components/community/space-chat/SpaceInfoSheet';
import SpaceMessageSheet from '../../components/community/space-chat/SpaceMessageSheet';
import PinnedLine, { useWayToPinned } from '../../components/community/space-chat/PinnedLine';
import SafetyMenu, { type SafetyMenuHandle } from '../../components/community/SafetyMenu';
import { canBlockInSpace } from '../../components/community/space-chat/spaceBlock';
import { markVoiceNoteReported, useReportedVoiceNotes } from '../../components/community/VoiceReportedFold';
import { formatDuration } from '../../components/community/voiceFormat';
import { firstLine, photoLine, quoteOf, quoteOfTarget, voiceLine } from '../../components/community/space-chat/SpaceReplyQuote';
import type { SpaceReplyTarget } from '../../components/community/space-chat/spaceChatOutbox';
import * as Clipboard from 'expo-clipboard';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useSpaceVoiceOutbox } from '../../components/community/space-chat/useSpaceVoiceOutbox';
import type { VoiceOutboxItem } from '../../hooks/useVoiceOutbox';
import SpaceChatRow, { DayLine, MenuGlyph, NewMessagesLine, SMALL_GREY, spaceDay } from '../../components/community/space-chat/SpaceChatRow';
import SpaceSign from '../../components/community/space-chat/SpaceSign';
import { isCoachRemoved, spaceRemovedLine } from '../../components/community/space-chat/removed/SpaceRemovedPlaceholder';
import { useSpaceChat, type PendingRow } from '../../components/community/space-chat/useSpaceChat';
import { sentAsRead, tagName } from '../../components/community/space-chat/mentions';
import SpaceChatPlus from '../../components/community/space-chat/SpaceChatPlus';
import { discardSpacePhoto, retrySpacePhoto, useSpacePhotos, type SpacePhotoRow } from '../../components/community/space-chat/spaceChatPhotos';
import { type SpaceMessage } from '../../components/community/space-chat/spaceChatApi';
import { CLOSED_LINE, ConversationClosedLine, useServerAnswered } from '../../components/messaging/ConversationClosed';
import { describeCommunityFailure } from '../../api/communityErrors';
import { CommunityApiError } from '../../api/apiCall';
import { memberName } from '../../api/memberName';
import { membersCount } from '../../components/community/space-chat/spaceMembers';
import { firstNameOrNull } from '../../utils/userName';
import { useCommunityCohorts, useCommunityMe } from '../../hooks/useCommunity';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { isEffectivelyOnline, useNetworkStatus } from '../../hooks/useNetworkStatus';
import { featureFlags } from '../../config/featureFlags';
import { FullNameAsk } from '../../components/community/FullNameChoice';
import { SpaceBell } from '../../components/community/space-chat/SpaceBellMenu';
import { SpaceToast, showLeftToast } from '../../components/community/space-chat/SpaceToast';
import { FoldLine, FollowLink, LeftLine, MutedMark } from '../../components/community/space-chat/SpaceStreamLines';
import { canLeave, isLeft, isReply, weaveStream, type StreamExtra } from '../../components/community/space-chat/leaveMute';
import { failureLine, useSpaceLeaveMute, type SpaceFailure } from '../../components/community/space-chat/useSpaceLeaveMute';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import { colors, forestPop as fp, radius, spacing, typography, voiceShades } from '../../theme/tokens';
import { fitSpaceName } from '../../components/community/space-chat/fitSpaceName';

type Params = { CommunitySpaceChat: { cohortId: string; messageId?: string } };
type Item =
  | { type: 'msg'; key: string; m: SpaceMessage }
  | { type: 'local'; key: string; r: PendingRow }
  | { type: 'voice'; key: string; v: VoiceOutboxItem; at: string }
  | { type: 'photo'; key: string; p: SpacePhotoRow }
  | { type: 'day'; key: string; label: string }
  | { type: 'new'; key: string };
/** A scroll to a row on its way: the message it lights, how far the list was drawn, how often it got no nearer or failed. */
type Jump = { index: number; id?: string; near: number; still: number; failed: number };
/** LEAVE-MUTE-M: the stream as drawn, with the leave and thread lines (leaveMute.ts weaveStream). */
type Row = Item | StreamExtra;

// The kinds this page draws (LS-938R2 B2: a photo too); a coach's removal draws in place whatever the kind.
const kindDrawn = (m: Pick<SpaceMessage, 'kind'>) => (m.kind === 'voice' ? featureFlags.communityVoiceNotes : m.kind === 'text' || m.kind === 'image');
const live = (m: SpaceMessage) =>
  kindDrawn(m) && !m.deleted && (m.kind === 'voice' ? !!m.voice_note : m.kind === 'image' || !!m.body);
const drawable = (m: SpaceMessage) => live(m) || (kindDrawn(m) && isCoachRemoved(m));
/** An item's time, for placing "{name} left" lines (a day line's is in its key; New messages has none). */
const itemTime = (i: Item): string | null =>
  (i.type === 'msg' ? i.m.created_at : i.type === 'local' ? i.r.createdAt : i.type === 'voice' ? i.at : i.type === 'day' ? i.key.slice(4) : null);

export default function CommunitySpaceChatScreen(): React.ReactElement {
  const { cohortId, messageId } = useRoute<RouteProp<Params, 'CommunitySpaceChat'>>().params;
  // FIX-945R4 (LS-945 B1): a push or a link into the chat already on screen keeps its stack key and changes only these
  // params. Another space is a new mount of everything below, as a fresh open: its own place, read marks, pill, sheets,
  // box, mic and stream. A new message asked for in the same space opens again at that row (the visit, below).
  return <SpaceChat key={cohortId} cohortId={cohortId} messageId={messageId} />;
}

function SpaceChat({ cohortId, messageId }: Params['CommunitySpaceChat']): React.ReactElement {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  // The coach's stack has the space's member page; the member stack has the space drawer.
  const coachStack = !!navigation.getState?.()?.routeNames?.includes('CoachCommunityCohortDetail');
  // A removed row's author gets a link to Community safety where that page is on the stack (the member side).
  const safetyRoute = !!navigation.getState?.()?.routeNames?.includes('CommunitySafety');
  const client = useCurrentUser();
  const isOnline = isEffectivelyOnline(useNetworkStatus());
  const focused = useIsFocused();
  // STRIP-945-M: the strip behind the clock is the bar's deep while this is in front (not a sheet over it: a Modal keeps
  // focus); blur, unmount or another space (a new mount, by key) gives it back.
  useStatusBarBandWhile(fp.deep, focused);
  const cohorts = useCommunityCohorts();
  const cohort = cohorts.data?.cohorts.find((c) => c.id === cohortId);
  const chat = useSpaceChat(cohortId, client?.id ?? null, isOnline, focused);
  const isCoachViewer = cohort?.my_role === 'coach' || cohort?.my_role === 'owner';
  // SPACE-REPLIES-OFF-CHAT-M (203-D71 op 1): who may post follows "Who can post" for every kind; none sent: the kind's rule.
  const policy = (cohort as { posting_policy?: unknown } | undefined)?.posting_policy;
  const coachOnly = policy === 'coach' || (policy !== 'all' && cohort?.kind === 'announcement');
  // FIX-1076-1 (OR-1210-10): the space's visibility, read as posting_policy is; a tag shows the name its members see.
  const visibility = (cohort as { visibility?: unknown } | undefined)?.visibility;
  // b#1275: the space's Replies in threads; absent (an older server) reads as on.
  const repliesOn = (cohort as { replies_enabled?: unknown } | undefined)?.replies_enabled !== false;
  // LEAVE-MUTE-M (b#1168): a space she left stays readable (the server still lets her read it) with no box and no bell.
  const left = isLeft(cohort);
  // Only once the server has let this person in on this visit (no 404 / 403): never while loading, never on a page
  // restored from the saved cache at a cold start (online until the read answers, or offline), FR-871R6 Opus B3.
  const answered = useServerAnswered(chat.list);
  const admitted = !!cohort && answered && !chat.noAccess;
  const canPost = admitted && !left && (isCoachViewer || !coachOnly);
  const lm = useSpaceLeaveMute(cohortId, client?.id ?? null, { admitted, left, memberCount: cohort?.member_count });
  // SC-M2: voice notes into this space (m#848's outbox, sent with this space's id) while communityVoiceNotes is on.
  const voiceOn = featureFlags.communityVoiceNotes && !!cohort?.workspace_id && !!client?.id;
  const voice = useSpaceVoiceOutbox(voiceOn ? cohort?.workspace_id ?? null : null, client?.id ?? null, cohortId);
  // SC-M4: her photos into this space (iPhone), in memory only, until the server list carries them.
  const photos = useSpacePhotos(cohortId, client?.id ?? null, isOnline, chat.messages, chat.noAccess);

  // NAME-LEFTOVERS-M, NAMES-OPT-IN: a row still on the phone reads the name the server's row will carry: the coach's in
  // full in a space for all clients, a client's only when they agreed to show it (full_name_choice), else the first word;
  // then "Member" for an address or no name (memberName). A server that sends no visibility: the whole name, as before.
  const fullNameOn = useCommunityMe().data?.full_name_choice?.on === true;
  const myName = useMemo(() => {
    const saved = client?.name ?? [client?.firstName, client?.lastName].filter(Boolean).join(' ');
    return chat.messages.find((m) => m.sender_user_id === client?.id)?.sender?.name
      ?? memberName(visibility === undefined ? saved : tagName(saved, isCoachViewer || fullNameOn ? visibility : undefined));
  }, [chat.messages, client, visibility, isCoachViewer, fullNameOn]);

  // Oldest -> newest with day lines and the New messages line, then reversed for the inverted list.
  const items = useMemo(() => {
    const rows: Array<{ at: string; item: Item; mine: boolean }> = [
      ...chat.messages.filter(drawable).map((m) => ({ at: m.created_at, item: { type: 'msg', key: m.id, m } as Item, mine: m.sender_user_id === client?.id })),
      ...chat.pending.filter((r) => r.state !== 'sent' || !chat.messages.some((m) => m.id === r.serverId))
        .map((r) => ({ at: r.createdAt, item: { type: 'local', key: r.localId, r } as Item, mine: true })),
      ...voice.rows.map(({ v, at }) => ({ at, item: { type: 'voice', key: v.id, v, at } as Item, mine: true })),
      ...photos.rows.filter((p) => p.state !== 'sent' || !chat.messages.some((m) => m.id === p.serverId))
        .map((p) => ({ at: p.createdAt, item: { type: 'photo', key: p.id, p } as Item, mine: true })),
    ].sort((a, b) => a.at.localeCompare(b.at));
    const lastRead = chat.readCursor?.last_read_at ?? null;
    const out: Item[] = [];
    let day = '';
    let newDrawn = false;
    for (const row of rows) {
      const d = spaceDay(row.at);
      if (d !== day) { day = d; out.push({ type: 'day', key: `day-${row.at}`, label: d }); }
      if (lastRead && !newDrawn && !row.mine && row.item.type === 'msg' && live(row.item.m) && row.at > lastRead) {
        newDrawn = true;
        out.push({ type: 'new', key: 'new-line' });
      }
      out.push(row.item);
    }
    return out.reverse();
  }, [chat.messages, chat.pending, chat.readCursor, client?.id, voice.rows, photos.rows]);

  // LEAVE-MUTE-M: the stream as drawn: "{name} left" between messages (in the loaded range, R9), the Muted mark, a left
  // thread's later replies folded (R8) unless opened here. Every place and scroll below reads this list.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const oldestAt = chat.messages.length ? chat.messages[chat.messages.length - 1].created_at : null;
  const whole = chat.list.isSuccess && !chat.list.hasNextPage;
  const stream: Row[] = useMemo(() => weaveStream<Item>({
    items, timeOf: itemTime, messageOf: (i) => (i.type === 'msg' ? i.m : null), lefts: lm.lefts, threads: left ? [] : lm.threads,
    opened, oldestAt, whole,
  }), [items, lm.lefts, lm.threads, left, opened, oldestAt, whole]);
  // Open at the message asked for, else at the New messages line, once per visit after the read cursor has answered.
  // Older pages load first until that row is loaded (the asked-for row, or the oldest unread one) or there are none.
  const listRef = useRef<FlatList<Row>>(null);
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const [placed, setPlaced] = useState(false);
  const [seenRows, setSeenRows] = useState<ReadonlySet<string>>(() => new Set());
  const [seenTall, setSeenTall] = useState<ReadonlySet<string>>(() => new Set());
  const seen = useMemo(() => new Set([...seenRows, ...seenTall]), [seenRows, seenTall]);
  const viewPairs = useRef([setSeenRows, setSeenTall].map((set, i) => ({
    viewabilityConfig: VIEWABLE[i],
    onViewableItemsChanged: ({ viewableItems }: { viewableItems: ViewToken[] }) => set(new Set(viewableItems.map((v) => v.key))),
  }))).current;
  // The row to open at, tried again (a few frames at most) while the rows around it have not measured yet; SC-M3: the
  // row a quote scrolls to, while that scroll is on its way. FIX-945R4 (LS-945 B1): both are this visit's, the link the
  // page opened at; a new message asked for here starts the visit over, and a timer of the last one moves nothing.
  const visit = useRef({ messageId, tries: 0, jumping: null as Jump | null });
  const placedRef = useRef(false);
  placedRef.current = placed;
  const toRow = useCallback((index: number) => listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }), []);
  // The row whose sheet is open is `held`; this is the one a quote or the pinned line just went to, lit for a moment.
  const [lit, setLit] = useState<{ id: string } | null>(null);
  const onPlaceFailed = useCallback((info: { index: number; averageItemLength: number; highestMeasuredFrameIndex: number }) => {
    const v = visit.current;
    listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
    // SC-M3, CHAT-PIN-M: a message far off screen: again once the guess has brought more rows in, for as long as the list gets
    // nearer (it knows a place only once the rows before it are drawn), and lit when it is there.
    const j = v.jumping;
    if (j && j.index === info.index) {
      j.failed += 1;
      j.still = info.highestMeasuredFrameIndex > j.near ? 0 : j.still + 1;
      j.near = Math.max(j.near, info.highestMeasuredFrameIndex);
      if (j.still > 5) { v.jumping = null; return; }
      setTimeout(() => {
        if (visit.current !== v || v.jumping !== j) return;
        const { failed } = j;
        listRef.current?.scrollToIndex({ index: j.index, viewPosition: 0.5, animated: true });
        if (j.failed !== failed) return;
        v.jumping = null;
        if (j.id) setLit({ id: j.id });
      }, 100);
      return;
    }
    if (v.tries >= 5) return;
    v.tries += 1;
    setTimeout(() => { if (visit.current === v && !placedRef.current) toRow(info.index); }, 50);
  }, [toRow]);
  useEffect(() => {
    if (target !== undefined || !chat.readSettled || stream.length === 0) return;
    const lastRead = chat.readCursor?.last_read_at;
    const oldest = chat.messages[chat.messages.length - 1];
    const short = messageId ? !stream.some((i) => i.key === messageId) : !!lastRead && !!oldest && oldest.created_at > lastRead;
    // At most 10 pages (300 rows): past that the line sits above the oldest row loaded (C, edge, deferred to 10k clients).
    if (short && chat.list.hasNextPage && (chat.list.data?.pages.length ?? 0) < 10) {
      if (!chat.list.isFetchingNextPage) void chat.list.fetchNextPage();
      return;
    }
    const index = stream.findIndex((i) => (messageId ? i.key === messageId : i.type === 'new'));
    const v = visit.current;
    setTarget(index > 0 ? stream[index].key : null);
    // FIX-945R5 (LS-945R5 B1): else at the newest rows, where a fresh open starts (the newest message asked for, one not
    // held here, nothing unread), so a visit started over in the list on screen ends there too.
    requestAnimationFrame(() => {
      if (visit.current !== v) return;
      if (index > 0) toRow(index);
      else listRef.current?.scrollToOffset({ offset: 0, animated: false });
    });
  }, [stream, messageId, target, chat.readSettled, chat.readCursor, chat.messages, chat.list, toRow]);
  // In place once the row it opened at is on screen (or the person scrolls); only then do read marks count.
  useEffect(() => { if (!placed && (target === null || (!!target && seen.has(target)))) setPlaced(true); }, [placed, target, seen]);

  // The pill: someone else posts while the row that was newest is off screen; it goes once the newest row is seen.
  // FIX-945R4 (LS-945 B3, LO-945 C1): a closed space has none and nothing lights it; open again, it starts as on a fresh open.
  const [pill, setPill] = useState(false);
  const newest = chat.messages.find(live);
  const prevNewest = useRef<{ id: string; at: string } | undefined>(undefined);
  useEffect(() => {
    if (chat.noAccess) { prevNewest.current = undefined; setPill(false); return; }
    if (!newest || newest.id === prevNewest.current?.id) return;
    const prev = prevNewest.current;
    prevNewest.current = { id: newest.id, at: newest.created_at };
    // Only a newer row: a removal that leaves an older row newest is not a new message.
    if (prev !== undefined && newest.created_at > prev.at && !seen.has(prev.id) && newest.sender_user_id !== client?.id) setPill(true);
  }, [newest, seen, client?.id, chat.noAccess]);
  useEffect(() => { if (newest && seen.has(newest.id)) setPill(false); }, [newest, seen]);
  // Read up to the newest row actually on screen; a failed mark is tried again with the next one seen. None while the
  // space is closed (FIX-945R4, LS-945 B3).
  const newestSeen = placed && focused && !chat.noAccess ? chat.messages.find((m) => live(m) && seen.has(m.id)) : undefined;
  const marked = useRef('');
  useEffect(() => {
    if (!newestSeen || newestSeen.created_at <= (marked.current || chat.readCursor?.last_read_at || '')) return;
    const before = marked.current;
    marked.current = newestSeen.created_at;
    void chat.markRead(newestSeen.id).then((ok) => { if (!ok && marked.current === newestSeen.created_at) marked.current = before; });
  }, [newestSeen, chat]);

  // SC-M3: the row whose sheet is open and the message a reply answers (reply mode; both kept by useSpaceChat, FR-909),
  // the row a quote just scrolled to.
  const { reply, setReply, held, setHeld } = chat;
  // SPACE-REPLIES-OFF-CHAT-M: a read that turns replies off ends reply mode (and the composer cannot set it, below).
  useEffect(() => { if (!repliesOn && reply) setReply(null); }, [repliesOn, reply, setReply]);
  useEffect(() => {
    if (!lit) return undefined;
    const t = setTimeout(() => setLit(null), 1500);
    return () => clearTimeout(t);
  }, [lit]);
  // FIX-945R4 (LS-945 B1): a new message asked for in this space opens the page again at it, as a fresh open: the place,
  // its retries, a quote's scroll on its way and the row it lit start over. What the space holds (its rows on screen,
  // read marks, pill, sheets, reply) stays: it is the same space.
  useEffect(() => {
    if (visit.current.messageId === messageId) return;
    visit.current = { messageId, tries: 0, jumping: null };
    setTarget(undefined);
    setPlaced(false);
    setLit(null);
  }, [messageId]);
  // What Reply answers: the row, or on a reply the first message of its thread (the server keeps one level, as a Slack
  // thread does). None where the server would refuse it: a message gone, a space this person is not let into, and in a
  // space only the coach posts in, a member's own top-level row (members answer the coach's posts there), and any row
  // while the space's replies are off (SPACE-REPLIES-OFF-CHAT-M: the row's action and the sheet's Reply both read this).
  // FR-909: with who wrote it and when, so a block or a removal ends reply mode.
  const replyTo = useCallback((m: SpaceMessage): SpaceReplyTarget | null => {
    if (!admitted || left || !repliesOn || m.deleted) return null;
    if (m.parent || m.parent_message_id) {
      const root = m.parent ? chat.messages.find((x) => x.id === m.parent?.id) : undefined;
      const q = quoteOf(m.parent ?? null, root?.title);
      return m.parent && q && !q.gone
        ? { id: m.parent.id, authorLabel: q.name, body: q.text, authorId: root?.sender_user_id, at: root?.created_at } : null;
    }
    if (coachOnly && !isCoachViewer && !m.sender?.is_coach) return null;
    const body = m.kind === 'voice' ? voiceLine(m.voice_note?.duration_ms ?? 0)
      : m.title ?? (m.kind === 'image' ? photoLine(m.body) : firstLine(m.body));
    return { id: m.id, authorLabel: m.sender?.name ?? '', body, authorId: m.sender_user_id, at: m.created_at };
  }, [admitted, left, repliesOn, coachOnly, isCoachViewer, chat.messages]);
  const { readable, react } = chat;
  // CHAT-REACTIONS-M: whoever is in the space may react, also where only the coach posts; nobody while the server sends no
  // reactions, for a tap would be gone at the next opening.
  const mayReact = useCallback((m: SpaceMessage) => admitted && !left && !!m.reactions, [admitted, left]);
  // CHAT-LOOK-M: what the held row's sheet and a screen reader's actions on the row offer, each run by SafetyMenu's own flow
  // (the one below): Report until it is done, Block where this person may be blocked, Delete on one's own message, and
  // the coach's Remove for everyone on another person's.
  const reportedIds = useReportedVoiceNotes();
  const [safety, setSafety] = useState<{ id: string; to: SafetyWay; n: number } | null>(null);
  const waysOf = useCallback((m: SpaceMessage) => {
    const to = (way: SafetyWay) => () => setSafety((was) => ({ id: m.id, to: way, n: (was?.n ?? 0) + 1 }));
    if (m.sender_user_id === client?.id) return { onDelete: to('delete') };
    const reported = reportedIds.has(reportIdOf(m));
    return {
      reported,
      onReport: reported ? undefined : to('reasons'),
      onBlock: canBlockInSpace(client, m) ? to('block') : undefined,
      onRemove: isCoachViewer ? to('remove') : undefined,
    };
  }, [client, isCoachViewer, reportedIds]);
  const copyOf = useCallback((m: SpaceMessage) => (m.kind === 'text' && m.body && !m.deleted ? () => {
    const now = readable(m.id);
    if (now?.body) void Clipboard.setStringAsync(now.title ? `${now.title}\n${now.body}` : now.body).then(() => HapticService.success(), () => undefined);
  } : undefined), [readable]);
  const loaded = useMemo(() => new Set(stream.map((i) => i.key)), [stream]);
  const goTo = useCallback((index: number, id?: string) => {
    if (index < 0) return;
    visit.current.jumping = { index, id, near: -1, still: 0, failed: 0 };
    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
    if (id) setLit({ id });
  }, []);
  const jump = useCallback((id: string) => goTo(stream.findIndex((i) => i.key === id), id), [stream, goTo]);
  // CHAT-PIN-M: the notice on top of the space, of a kind this page draws; a tap is this page's own way to a message. It is
  // the person's choice of place, so an opening still on its way ends there, as their scroll ends it.
  const pin = chat.pin && kindDrawn(chat.pin) ? chat.pin : null;
  const toOldest = useCallback(() => goTo(stream.length - 1), [stream, goTo]);
  const way = useWayToPinned({ list: chat.list, jump, onFar: toOldest });
  const endWay = way.stop;
  useEffect(() => endWay, [messageId, chat.noAccess, endWay]);
  const goToPinned = (id: string) => {
    visit.current = { ...visit.current, tries: 0, jumping: null };
    setTarget((t) => t ?? null);
    setPlaced(true);
    void way.go(id);
  };
  // The coach's Pin to the top and Unpin, on a first message (the server refuses a reply); none while the server sends no pin.
  const [pinFailure, setPinFailure] = useState<SpaceFailure | null>(null);
  const { setPin } = chat;
  const mayPin = isCoachViewer && admitted && !left && chat.pin !== undefined;
  const pinId = pin?.message_id;
  const pinOf = useCallback((m: SpaceMessage) => {
    const ask = (to: string | null) => {
      setPinFailure(null);
      setPin(to).catch((err: unknown) => setPinFailure({ message: failureLine(err), retry: () => ask(to) }));
    };
    const pinned = m.id === pinId;
    return { pinned, onPin: mayPin && !isReply(m) ? () => ask(pinned ? null : m.id) : undefined };
  }, [mayPin, pinId, setPin]);

  const renderItem = useCallback(({ item }: { item: Row }) => {
    if (item.type === 'day') return <DayLine label={item.label} />;
    if (item.type === 'new') return <NewMessagesLine />;
    if (item.type === 'left') return <LeftLine name={item.name} testID={`space-${item.key}`} />;
    if (item.type === 'mark') return <MutedMark testID={`space-muted-${item.threadId}`} />;
    if (item.type === 'fold') {
      const id = item.threadId;
      return <FoldLine count={item.count} open={item.open} testID={`space-fold-${id}`}
        onPress={() => setOpened((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />;
    }
    if (item.type === 'follow') {
      const id = item.threadId;
      return <FollowLink busy={lm.busy === `thread-${id}`} testID={`space-follow-${id}`}
        onPress={() => lm.thread(id, 'left', false, () => setOpened((o) => { const n = new Set(o); n.delete(id); return n; }))} />;
    }
    if (item.type === 'local') {
      const r = item.r;
      return (
        <SpaceChatRow
          id={r.localId} name={myName} isCoach={isCoachViewer} createdAt={r.createdAt} body={r.body}
          authorId={client?.id ?? ''} state={r.state} onRetry={() => chat.retry(r)} onDiscard={() => chat.removeLocal(r.localId)}
          viewerUserId={client?.id} offline={!isOnline} rejected={r.reason === 'rejected'} repliesOff={r.reason === 'replies_off'}
          quote={r.reply ? quoteOfTarget(r.reply) : null}
          mentions={featureFlags.communitySpaceMentions ? sentAsRead(r.mentions, r.body) : undefined}
        />
      );
    }
    if (item.type === 'photo') {
      const p = item.p;
      return (
        <SpaceChatRow
          id={p.id} name={myName} isCoach={isCoachViewer} createdAt={p.createdAt} body={null} image={{ url: p.uri, width: p.width, height: p.height }}
          authorId={client?.id ?? ''} state={p.state} onRetry={() => retrySpacePhoto(p.id)} onDiscard={() => discardSpacePhoto(p.id)}
          viewerUserId={client?.id} offline={!isOnline}
        />
      );
    }
    if (item.type === 'voice') {
      const v = item.v;
      return (
        <SpaceChatRow
          id={v.id} name={myName} isCoach={isCoachViewer} createdAt={item.at} body={null}
          voice={{ id: v.id, duration_ms: v.input.durationMs, waveform_peaks: v.peaks }} localUri={v.input.uri}
          authorId={client?.id ?? ''} state={v.status} progress={v.progress} onRetry={() => voice.retry(v.id)} onDiscard={() => voice.discard(v.id)}
          viewerUserId={client?.id} offline={!isOnline}
        />
      );
    }
    const m = item.m;
    // CHAT-LOOK-M: every live row holds (its Delete, Report or Remove is there), as FIX-SROC-1 asked for a thread's first one.
    const answer = replyTo(m);
    const copy = copyOf(m);
    const ways = waysOf(m);
    const canReact = mayReact(m);
    // A hold opens where its sheet has something to offer (a voice note folded for its reporter offers only the ways).
    const offers = Object.values(ways).some(Boolean)
      || (!(m.voice_note && reportedIds.has(m.voice_note.id)) && (canReact || !!answer || !!copy || (admitted && !left && !isReply(m))));
    const parentId = m.parent && !m.parent.gone && loaded.has(m.parent.id) ? m.parent.id : null;
    const parentTitle = parentId ? chat.messages.find((x) => x.id === parentId)?.title : undefined;
    return (
      <SpaceChatRow
        id={m.id} name={m.sender?.name ?? ''} avatarUrl={m.sender?.avatar_url} isCoach={!!m.sender?.is_coach}
        createdAt={m.created_at} title={m.title} body={m.body} voice={m.voice_note} authorId={m.sender_user_id}
        image={m.kind === 'image' ? m.image ?? null : undefined}
        viewerUserId={client?.id} offline={!isOnline} {...ways} {...pinOf(m)}
        removed={spaceRemovedLine(m, client?.id)} onSafety={safetyRoute ? () => navigation.navigate('CommunitySafety') : undefined}
        quote={quoteOf(m.parent ?? null, parentTitle)} onQuote={parentId ? () => jump(parentId) : undefined}
        onHold={offers ? () => { Keyboard.dismiss(); setHeld(m.id); } : undefined}
        onReply={answer ? () => setReply(answer) : undefined} onCopy={copy} held={held?.id === m.id || lit?.id === m.id}
        mentions={featureFlags.communitySpaceMentions ? m.mentions : undefined}
        reactions={m.reactions} onReaction={canReact ? (sign) => { void HapticService.selection(); react(m.id, sign); } : undefined}
      />
    );
  }, [chat, client, isCoachViewer, isOnline, myName, voice, navigation, safetyRoute, replyTo, copyOf, loaded, jump, held, lit, setHeld, setReply, lm, waysOf, pinOf, mayReact, react, reportedIds, admitted, left]);

  const loading = chat.list.isLoading || cohorts.isLoading;
  // Offline with nothing kept: say so at once rather than spin through the retries.
  const offlineEmpty = !isOnline && !chat.list.data;
  const offlineError = new CommunityApiError('network', 0, 'offline', { isAxiosError: true });
  // The space's name and posting rules come from the cohort list: without them there is no header and no composer.
  const metaFailed = cohorts.isError && !cohort;
  const failure = chat.noAccess ? null
    : metaFailed ? describeCommunityFailure(isOnline ? cohorts.error : offlineError, 'load_space')
      : (chat.list.isError || offlineEmpty) && items.length === 0
        ? describeCommunityFailure(isOnline ? chat.list.error : offlineError, 'load_space') : null;
  const reload = () => {
    if (cohorts.isError) void cohorts.refetch();
    void chat.list.refetch();
  };
  const members = cohort ? membersCount(cohort.member_count) : '';
  const sign = (color: string, size?: number) => <SpaceSign kind={cohort?.kind} visibility={visibility} color={color} size={size} />;
  const [info, setInfo] = useState(false);
  // NAMES-OPT-IN: a client's first visit to a space for all of the coach's clients asks once about the full name, never
  // over another sheet or while they type.
  const asksName = admitted && !left && !isCoachViewer && !coachStack && visibility === 'clients' && focused;
  const [nameAsked, setNameAsked] = useState(false);
  const heldNow = held && live(held) ? held : undefined;
  // A voice note folded for its reporter has nothing to answer: its sheet keeps Block and Remove for everyone.
  const heldFolded = !!heldNow?.voice_note && reportedIds.has(heldNow.voice_note.id);
  const heldReply = heldNow && !heldFolded ? replyTo(heldNow) : null;
  // REPORT-ANY-M (#200-S4, c04), CHAT-LOOK-M: gone() clears held before a row's action, so the message is kept here
  // (`safety`) from the tap until another is chosen or it leaves (a block, a removal, a closed space), and one SafetyMenu
  // with no ••• runs its flow (SafetyMenu's ways in).
  const safetyMenu = useRef<SafetyMenuHandle>(null);
  const safetyFound = safety ? chat.messages.find((m) => m.id === safety.id) : undefined;
  const safetyNow = safetyFound && live(safetyFound) && !chat.noAccess ? safetyFound : undefined;
  useEffect(() => {
    if (safety?.to === 'reasons') safetyMenu.current?.open('reasons');
    else if (safety) safetyMenu.current?.[safety.to]();
  }, [safety]);
  // LO-909 B2: a member's reply refused for its words keeps the field (Announcements) until it is back in it.
  const refusedReply = chat.pending.some((r) => r.state === 'failed' && r.reason === 'rejected' && !!r.reply && !r.reply.gone);
  // SPACE-REPLIES-OFF-CHAT-M: a reply refused because the space takes no replies now: the space list is read again when
  // such a row appears, so Reply goes.
  const repliesRefused = chat.pending.filter((r) => r.state === 'failed' && r.reason === 'replies_off').map((r) => r.localId).join();
  const rereadSpaces = cohorts.refetch;
  useEffect(() => { if (repliesRefused) void rereadSpaces(); }, [repliesRefused, rereadSpaces]);
  // FR-871R6 (m#879 Opus B1 / Sol B879-1): the member's tab bar steps aside here (ClientNavigator), so the dock and its
  // lines keep clear of the home indicator / Android navigation bar themselves, in their own colour; with the keyboard
  // up the dock sits on the keyboard (no double gap). The coach's tab bar steps aside too (CoachNavigator, FIN-871R6 m#879 B2).
  const insets = useSafeAreaInsets();
  const [keyboardUp, setKeyboardUp] = useState(() => Keyboard.isVisible());
  const keyboardOffset = useScreenAreaKeyboardOffset();
  useEffect(() => {
    // iPhone says it before the keyboard moves ("will") and after ("did"). Both are heard: a space opened while the keyboard
    // of the page before is going has missed the first (LS-1106 C2). Android only says the second.
    const subs = [
      ...(['keyboardWillShow', 'keyboardDidShow'] as const).map((name) => Keyboard.addListener(name, () => setKeyboardUp(true))),
      ...(['keyboardWillHide', 'keyboardDidHide'] as const).map((name) => Keyboard.addListener(name, () => setKeyboardUp(false))),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, []);
  const dockInset = keyboardUp ? 0 : insets.bottom;
  // SPACE-STATES-M (research section 3): the keyboard goes down with the composer, and the closed bar is said once.
  useEffect(() => {
    if (!chat.noAccess) return;
    Keyboard.dismiss();
    AccessibilityInfo.announceForAccessibility?.(CLOSED_LINE);
  }, [chat.noAccess]);
  const backToSpaces = coachStack ? (
    <TouchableOpacity onPress={() => navigation.dispatch(StackActions.popTo('CoachCommunityHome'))} accessibilityRole="button" accessibilityLabel={BACK_TO_SPACES} style={s.backLink} testID="space-chat-back">
      <Text style={s.backLabel}>{BACK_TO_SPACES}</Text>
    </TouchableOpacity>
  ) : <SpaceListButton label={BACK_TO_SPACES} testID="space-chat-back" />;
  // LEAVE-MUTE-M (D2a, D2c; Style 1): Leave space asks first with the system's own confirm (LM-10, LM-11, c_L4); nothing
  // moves before the server answers (R3); then she lands on Home with "You left {space}." and Undo (the owner's default).
  const confirmLeave = () => {
    if (!cohort) return;
    const name = cohort.name;
    Alert.alert(leaveTitle(name), LEAVE_BODY, [
      { text: 'Cancel', style: 'cancel' },
      { text: LEAVE_SPACE, style: 'destructive', onPress: () => lm.leave(() => {
        showLeftToast(cohortId, name);
        if (coachStack) navigation.dispatch(StackActions.popTo('CoachCommunityHome'));
        else navigation.navigate('CommunityTab');
      }) },
    ]);
  };
  // A thread action's toast ("Thread muted." with Undo, s1_L9); a failure's comes from the hook (s1_L11).
  const [notice, setNotice] = useState<{ text: string; undo: () => void } | null>(null);
  const hideNotice = useCallback(() => setNotice(null), []);
  const barRef = useRef<View>(null);
  const { width, fontScale } = useWindowDimensions();
  const fit = fitSpaceName(cohort?.name ?? '', width, fontScale);
  // D2b (the owner's default: rows on a thread's first message): Mute or Unmute thread, Leave or Follow thread, with the
  // first message's id; none on a reply, a removed row, or in a left or closed space.
  const threadRows = (m: SpaceMessage | undefined) => {
    if (!m || !admitted || left || isReply(m) || m.deleted) return {};
    const state = lm.stateOf(m.id) ?? null;
    return {
      thread: state,
      onMuteThread: () => (state === 'muted' ? lm.thread(m.id, 'muted', false)
        : lm.thread(m.id, 'muted', true, () => setNotice({ text: THREAD_MUTED, undo: () => lm.thread(m.id, 'muted', false) }))),
      onLeaveThread: () => lm.thread(m.id, 'left', state !== 'left'),
    };
  };
  const failed = lm.failure ?? (chat.noAccess ? null : pinFailure ?? way.failure);
  // Said once, as the closed bar is.
  useEffect(() => { if (left && admitted) AccessibilityInfo.announceForAccessibility?.(LEFT_LINE); }, [left, admitted]);

  return (
    <SafeAreaView style={s.safe} edges={['top']} testID="space-chat-screen">
      <View style={s.header} ref={barRef}>
        <View style={s.icon}>
          {coachStack ? (
            <TouchableOpacity onPress={() => navigation.dispatch(StackActions.popTo('CoachCommunityHome'))} accessibilityRole="button" accessibilityLabel="Open space list" style={s.icon} testID="space-chat-spaces">
              <MenuGlyph color={fp.onDeep} />
            </TouchableOpacity>
          ) : <SpaceListButton icon={<MenuGlyph color={fp.onDeep} />} />}
        </View>
        <View style={s.titles} accessible accessibilityRole="header">
          <View style={s.titleRow}>
            {cohort && fit.hash ? sign(fp.onDeepMuted) : null}
            <Text style={[s.title, { fontSize: fit.size, lineHeight: (fit.size * 24) / 19 }]} numberOfLines={2}>{cohort ? cohort.name : ' '}</Text>
          </View>
          {/* COMMUNITY-C-M: a name made smaller to fit takes this line down with it, so the count is never the larger one. */}
          {cohort ? <Text style={[s.sub, fit.size < 13 ? { fontSize: fit.size, lineHeight: (fit.size * 18) / 13 } : null]}>{members}</Text> : null}
        </View>
        <View style={s.actions}>
        {cohort && admitted && !left ? (
          <SpaceBell bar={barRef} notify={lm.notify} busy={lm.busy === 'bell' || lm.busy === 'leave'} canLeave={canLeave(cohort)} onAction={lm.bell} onLeave={confirmLeave} />
        ) : null}
        <View style={s.icon}>
          {cohort ? (
            <TouchableOpacity
              onPress={() => {
                if (coachStack) { navigation.navigate('CoachCommunityCohortDetail', { cohortId, cohortName: cohort.name }); return; }
                Keyboard.dismiss(); // FR-897 (LO-897 C1): the sheet never opens under the keyboard
                setInfo(true);
              }}
              accessibilityRole="button" accessibilityLabel="Space info" style={s.icon} testID="space-chat-info"
            >
              <Ionicons name="information-circle-outline" size={24} color={fp.onDeep} />
            </TouchableOpacity>
          ) : null}
        </View>
        </View>
      </View>
      <KeyboardAvoidingView style={s.flex} keyboardVerticalOffset={keyboardOffset}>
      {/* What rises with the keyboard: the New messages pill floats over this view's bottom, not over the keyboard's. */}
      <View style={s.flex}>
        {pin && !failure ? <PinnedLine pin={pin} busy={way.busy} onPress={() => goToPinned(pin.message_id)} /> : null}
        {chat.noAccess ? (
          <View style={s.note} testID="space-chat-closed-note">
            <View style={s.noteDisc}><Ionicons name="chatbox-outline" size={26} color={fp.n700} /></View>
            <Text style={s.noteText}>{HIDDEN_LINE}</Text>
          </View>
        ) : failure ? (
          <View style={s.center} testID="space-chat-error">
            <Ionicons name={isOnline ? 'alert-circle-outline' : 'cloud-offline-outline'} size={28} color={SMALL_GREY} />
            <Text style={s.muted}>{failure.message}</Text>
            <TouchableOpacity onPress={reload} accessibilityRole="button" accessibilityLabel="Try again" style={s.retry} testID="space-chat-reload">
              <Text style={s.retryLabel}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : loading && items.length === 0 ? (
          <SpaceChatSkeleton testID="space-chat-loading" />
        ) : items.length === 0 ? (
          // FIX-945R4 (LS-945 B2, LO-945 C4): the start row scrolls, in the stream's own inset (GOAL .stream 8 pt), so a
          // long purpose and the count can always be reached; the box, the chip and the band stay outside it.
          <ScrollView style={s.flex} contentContainerStyle={s.stream} keyboardShouldPersistTaps="handled" testID="space-chat-empty">
            {cohort ? (
              <View style={s.start} accessible testID="space-chat-start">
                <View style={s.startTile}>{sign(fp.onDeep, 24)}</View>
                <Text style={s.startTitle}>{startLine(cohort.name)}</Text>
                {cohort.description?.trim() ? <Text style={s.startPurpose}>{cohort.description.trim()}</Text> : null}
                <Text style={s.startCount}>{members}</Text>
              </View>
            ) : null}
          </ScrollView>
        ) : (
          // s.flex: what is left over is the messages', so they give way first when the keyboard and the "@" list are up.
          <FlatList
            ref={listRef}
            style={s.flex}
            inverted
            data={stream}
            keyExtractor={(i) => i.key}
            renderItem={renderItem}
            viewabilityConfigCallbackPairs={viewPairs}
            onScrollBeginDrag={() => { setPlaced(true); way.stop(); visit.current.jumping = null; }}
            keyboardShouldPersistTaps="handled"
            onEndReached={() => { if (chat.list.hasNextPage && !chat.list.isFetchingNextPage) void chat.list.fetchNextPage(); }}
            onEndReachedThreshold={0.4}
            onScrollToIndexFailed={onPlaceFailed}
            contentContainerStyle={[s.stream, s.fromTop]}
            testID="space-chat-list"
          />
        )}
        {pill && chat.readCursor && !chat.noAccess ? (
          <TouchableOpacity
            onPress={() => { listRef.current?.scrollToOffset({ offset: 0, animated: true }); setPill(false); }}
            accessibilityRole="button" accessibilityLabel="New messages" style={s.pill} testID="space-chat-pill"
          >
            <Ionicons name="arrow-down" size={16} color={fp.onDeep} />
            <Text style={s.pillText}>New messages</Text>
          </TouchableOpacity>
        ) : null}
        {failed ? <SpaceToast stack text={failed.message} action="Try again" onAction={failed.retry} onTimeout={() => { lm.clearFailure(); setPinFailure(null); way.clearFailure(); }} />
          : notice ? <SpaceToast text={notice.text} action="Undo" onAction={() => { setNotice(null); notice.undo(); }} onTimeout={hideNotice} />
            : null}
        {chat.noAccess ? (
          <View style={[s.closedDock, dockInset ? { paddingBottom: spacing.sm + dockInset } : null]}>
            <ConversationClosedLine studio testID="space-chat-no-access" style={s.closedLine} />
            {backToSpaces}
          </View>
        ) : left && admitted ? (
          // LEAVE-MUTE-M (s1_L6): where the box was, the closed bar's sibling: the leave glyph and LM-14, Join again (LM-15).
          <View style={[s.closedDock, dockInset ? { paddingBottom: spacing.sm + dockInset } : null]} testID="space-chat-left">
            <View style={s.leftLine} accessible accessibilityRole="text" accessibilityLabel={LEFT_LINE}>
              <Ionicons name="exit-outline" size={22} color={colors.charcoal} />
              <Text style={s.leftText}>{LEFT_LINE}</Text>
            </View>
            <TouchableOpacity
              onPress={lm.busy ? undefined : lm.join} disabled={!!lm.busy} accessibilityRole="button" accessibilityLabel={JOIN_AGAIN}
              accessibilityState={{ busy: lm.busy === 'join', disabled: !!lm.busy }} style={s.backLink} testID="space-chat-join"
            >
              {lm.busy === 'join' ? <ActivityIndicator color={fp.forest} /> : <Text style={s.backLabel}>{JOIN_AGAIN}</Text>}
            </TouchableOpacity>
          </View>
        ) : canPost || (admitted && (reply || refusedReply)) ? (
          // SC-M3: a member answering the coach in a space only the coach posts in gets the field while the reply is set.
          // No mic in reply mode: a voice reply is SC-M3 part 2 (after BPF-1-M).
          <SpaceChatComposer
            cohortId={cohortId}
            onSend={(body, places) => { chat.send(body, reply ?? undefined, places); setReply(null); }}
            mentionSpace={featureFlags.communitySpaceMentions && cohort ? { spaceName: cohort.name, visibility } : undefined}
            bottomInset={dockInset}
            reply={reply}
            onReply={repliesOn ? setReply : undefined}
            suggestion={isCoachViewer && cohort && items.length === 0 && !reply ? welcomeLine(cohort.name) : undefined}
            trailing={voiceOn && !reply ? <SpaceChatMic cohortName={cohort?.name ?? ''} userId={client?.id ?? ''} coach={isCoachViewer} onSend={voice.send} /> : undefined}
            leading={Platform.OS === 'ios' && canPost ? (reply ? <View /> : <SpaceChatPlus onPick={photos.pick} />) : undefined}
          />
        ) : admitted ? (
          // A space open to all can be another coach's: there the client's own is named once a message of theirs is read here.
          <CoachOnlyBand inset={dockInset} more={repliesOn && chat.messages.some(mayReact) ? REACT_OR_REPLY : ''} coachId={visibility !== 'public' || chat.messages.some((m) => m.sender?.is_coach && m.sender_user_id === client?.coach_id) ? client?.coach_id : null} />
        ) : null}
      </View>
      </KeyboardAvoidingView>
      {asksName && !nameAsked && !info && !held && !keyboardUp ? <FullNameAsk onDone={() => setNameAsked(true)} /> : null}
      {info && cohort && !coachStack ? (
        <SpaceInfoSheet cohortId={cohortId} name={cohort.name} members={members} count={cohort.member_count} sign={sign(SMALL_GREY)} description={cohort.description} viewerId={client?.id}
          coachId={isCoachViewer ? null : client?.coach_id} onMessageCoach={!isCoachViewer && client?.coach_id ? () => navigation.navigate('Messages') : undefined}
          people={chat.noAccess ? 'closed' : admitted ? 'open' : chat.list.isError ? 'failed' : 'wait'}
          error={chat.list.error} onRetry={reload} retrying={chat.list.isFetching} offline={!isOnline} onClose={() => setInfo(false)} />
      ) : null}
      {heldNow ? (
        <SpaceMessageSheet onClose={() => setHeld(null)} onCopy={copyOf(heldNow)}
          onReply={heldReply ? () => setReply(heldReply) : undefined} {...waysOf(heldNow)}
          {...(heldFolded ? {} : pinOf(heldNow))} reactions={heldNow.reactions} onReact={!heldFolded && mayReact(heldNow) ? (sign) => react(heldNow.id, sign) : undefined}
          blockName={heldNow.sender?.name?.trim() || 'this member'} noun={heldNow.voice_note ? 'voice note' : 'message'}
          {...(heldFolded ? {} : threadRows(heldNow))} />
      ) : null}
      {safety && safetyNow ? (
        <SafetyMenu
          key={`${safetyNow.id}-${safety.n}`} ref={safetyMenu} trigger={false}
          targetType="message" targetId={safetyNow.id} authorUserId={safetyNow.sender_user_id} authorName={safetyNow.sender?.name ?? ''}
          viewerUserId={client?.id} viewerCoachId={client?.coach_id} blockable={canBlockInSpace(client, safetyNow)}
          contentNoun={safetyNow.voice_note ? 'voice note' : 'message'}
          context={{ name: safetyNow.sender?.name ?? '', detail: safetyNow.voice_note ? `voice note · ${formatDuration(safetyNow.voice_note.duration_ms)}`
            : safetyNow.kind === 'image' ? photoLine(safetyNow.body) : (safetyNow.body ?? '') }}
          reported={reportedIds.has(reportIdOf(safetyNow))} onReported={() => markVoiceNoteReported(reportIdOf(safetyNow))}
          onRemove={isCoachViewer ? () => chat.removeForEveryone(safetyNow.id, safetyNow.voice_note?.id) : undefined}
          onDelete={safetyNow.sender_user_id === client?.id ? () => chat.remove(safetyNow.id, safetyNow.voice_note?.id) : undefined}
          onBlocked={chat.dropAuthor} testID={`space-chat-report-${safetyNow.id}`}
        />
      ) : null}
    </SafeAreaView>
  );
}

// SPACE-STATES-M words (SPACE-STATES-W2, W9, W10, W11; approved, operator #203-E15); FIN871R6-W1 reused.
const BACK_TO_SPACES = 'Back to spaces';
const HIDDEN_LINE = 'Messages in this space are hidden.';
const COACH_ONLY_LINE = 'Only your coach posts here.';
const onlyPostsHere = (coach: string) => `Only ${coach} posts here.`;
// CHAT-REACTIONS-M (d2_announce): what a client can do there, once the server sends reactions and while replies are on.
const REACT_OR_REPLY = ' React, or reply in a thread.';
type BandProps = { coachId: string | null | undefined; inset: number; more: string };
const startLine = (space: string) => `This is the start of ${space}.`;
const welcomeLine = (space: string) => `Welcome to ${space}.`;
// LEAVE-MUTE-M words: LM-09, LM-10, LM-11, LM-14, LM-15, LM-07 (owner 10-25 21:21, "approve all wording").
const LEAVE_SPACE = 'Leave space';
const leaveTitle = (space: string) => `Leave ${space}?`;
const LEAVE_BODY = "You'll stop getting its messages and notifications. You can join again from Spaces you left.";
const LEFT_LINE = 'You left this space.';
const JOIN_AGAIN = 'Join again';
const THREAD_MUTED = 'Thread muted.';

type SafetyWay = 'reasons' | 'block' | 'delete' | 'remove';
/** What a report is kept under: a voice note's own id, else the message's. */
const reportIdOf = (m: SpaceMessage) => (m.voice_note ? m.voice_note.id : m.id);

/**
 * CHAT-LOOK-M (drawing d2_announce): where a client cannot post, in sage under one sage line. It names the client's own
 * coach from Community Home's read when the phone has it (nothing is asked for here), and only while that coach's chat is
 * open: a coach this client blocked, or who blocked them, is named nowhere (FR-880R2).
 */
function CoachOnlyBand({ coachId, inset, more }: BandProps): React.ReactElement {
  const read = useQueryClient().getQueryData<unknown>(['community', 'home', 'coach-name', coachId]);
  const first = coachId && typeof read === 'string' ? firstNameOrNull(read) : null;
  return first ? <NamedBand coachId={coachId} first={first} inset={inset} more={more} /> : <Band line={COACH_ONLY_LINE + more} inset={inset} />;
}
function NamedBand({ coachId, first, inset, more }: BandProps & { first: string }): React.ReactElement {
  const chat = useCoachChatClosed(coachId);
  return <Band line={(chat.known && !chat.closed ? onlyPostsHere(first) : COACH_ONLY_LINE) + more} inset={inset} />;
}
const Band = ({ line, inset }: { line: string; inset: number }): React.ReactElement => (
  <View style={[s.band, inset ? { paddingBottom: BAND_FOOT + inset } : null]} testID="space-chat-hint" accessible accessibilityRole="text" accessibilityLabel={line}>
    <SpaceSign kind="announcement" size={20} color={fp.forest} />
    <Text style={s.bandText}>{line}</Text>
  </View>
);
const BAND_FOOT = 14;

/** Seen: most of the row is on screen, or the row fills most of the screen (one taller than the screen). */
const VIEWABLE = [{ itemVisiblePercentThreshold: 60 }, { viewAreaCoveragePercentThreshold: 60 }];
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: fp.deep },
  flex: { flex: 1, backgroundColor: colors.bone },
  // GOAL 9 .chead (CHAT-LOOK-M): 2 6 10 padding, 2 pt gaps; an 18 pt muted sign, 6 pt, a 19 pt semibold name (80 pt from the
  // edge, in every state), a 13 pt count under the sign.
  header: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 6, paddingTop: 2, paddingBottom: 10, backgroundColor: fp.deep },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titles: { flex: 1, minWidth: 0, paddingHorizontal: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 19, lineHeight: 24, color: fp.onDeep, flexShrink: 1 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: fp.onDeepMuted },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  muted: { ...typography.body, color: SMALL_GREY, textAlign: 'center' },
  retry: { minHeight: 44, paddingHorizontal: spacing.lg, justifyContent: 'center', borderRadius: radius.button, borderWidth: 1, borderColor: fp.deep },
  retryLabel: { ...typography.bodyMd, color: fp.deep },
  stream: { paddingVertical: spacing.sm },
  // The list is upside down, so its end is the top: a few messages stand under the bar, as the goal pictures draw them.
  fromTop: { flexGrow: 1, justifyContent: 'flex-end' },
  pill: {
    position: 'absolute', alignSelf: 'center', bottom: 88, flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.chip, backgroundColor: fp.deep,
  },
  pillText: { ...typography.bodyMd, color: fp.onDeep },
  // SPACE-STATES-M, GOAL s2 (ctx#538 src/build.py .s2note, .s2bar, .tlink, .s2intro, .s2band).
  note: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing['2xl'], backgroundColor: colors.bone },
  noteDisc: { width: 56, height: 56, borderRadius: 28, borderWidth: 1.5, borderColor: fp.sageLine, alignItems: 'center', justifyContent: 'center' },
  noteText: { ...typography.body, fontSize: 15, lineHeight: 22, color: SMALL_GREY, textAlign: 'center' },
  closedDock: { alignItems: 'center', paddingTop: 14, paddingBottom: spacing.sm, paddingHorizontal: 20, backgroundColor: colors.bone, borderTopWidth: 1, borderTopColor: fp.sageLine },
  closedLine: { borderTopWidth: 0, backgroundColor: colors.bone, minHeight: 36, paddingVertical: 0, paddingHorizontal: 0, alignSelf: 'stretch' },
  backLink: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  backLabel: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15, lineHeight: 20, color: fp.forest, textDecorationLine: 'underline' },
  start: { paddingTop: 20, paddingHorizontal: spacing.lg, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: voiceShades.hairline },
  startTile: { width: 48, height: 48, borderRadius: radius.button, backgroundColor: fp.deep, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  startTitle: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 17, lineHeight: 22, color: fp.ink },
  startPurpose: { ...typography.bodySmall, lineHeight: 21, color: colors.charcoal, marginTop: spacing.xs },
  startCount: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: fp.n700, marginTop: 6 },
  // d2_announce .ro: sage under a 1 pt sage line, 12 16 14 padding, a 20 pt loudspeaker, 10 pt, 14 pt words.
  band: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: BAND_FOOT,
    borderTopWidth: 1, borderTopColor: fp.sageLine, backgroundColor: fp.sage,
  },
  bandText: { ...typography.bodySmall, fontSize: 14, lineHeight: 20, color: fp.ink, flexShrink: 1 },
  // LEAVE-MUTE-M (s1_L6): the left line, as the closed bar's (.cline: 15 / 22 charcoal, a 22 pt glyph, 8 pt gap, 36 pt).
  leftLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 36, alignSelf: 'stretch' },
  leftText: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: colors.charcoal, textAlign: 'center', flexShrink: 1 },
});
