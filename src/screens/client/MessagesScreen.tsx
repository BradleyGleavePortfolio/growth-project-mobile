import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Keyboard,
  Alert,
  useWindowDimensions,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { HomeStackParamList } from '../../navigation/ClientNavigator';
import { messagesApi } from '../../services/api';
import { useCurrentUser, type CurrentUser } from '../../hooks/useCurrentUser';
import { usePersonOnPage } from '../../hooks/usePersonOnPage';
import { useFeatureFlags } from '../../hooks/useFeatureFlags';
import CoachCodeSheet from '../../components/coachless/CoachCodeSheet';
import { subscribeToMessages } from '../../services/realtime';
import { cacheStorage } from '../../storage/mmkv';
import { useChatDraft } from '../../lib/chatDrafts';
import { useThreadColors, type ThreadColors } from '../../components/messaging/thread/useThreadColors';
import { typography, radius, layout, forestPop as fp } from '../../theme/tokens';
import { Headline, Screen, ScreenTopBar, useScreenInsets } from '../../ui';
import NoCoachCard from '../../components/coachless/NoCoachCard';
import { errorStatus, errorCode } from '../../types/common';
import { useBlockedUsersStore, filterOutBlocked } from '../../store/blockedUsersStore';
import { readBlockList, useBlockedUsersHydration } from '../../hooks/useBlockedUsersHydration';
import { messagesModerationApi, ReportReason } from '../../api/messagesApi';
import MessageBubble, { BubbleMessage } from '../../components/messaging/MessageBubble';
import MessageActionSheet from '../../components/messaging/MessageActionSheet';
import ReplyComposer, { ReplyTarget } from '../../components/messaging/ReplyComposer';
import { useConversationClosed, useCoachingRow, useClosedBy, closedSideOfHeader, ConversationClosedLine, type ClosedBy } from '../../components/messaging/ConversationClosed';
import { closedByHeader, closedRefusals } from '../../components/messaging/closedRefusal';
import ReportMessageSheet from '../../components/messaging/ReportMessageSheet';
import CompetencePill from '../../components/roman/CompetencePill';
import { featureFlags } from '../../config/featureFlags';
import { track } from '../../lib/analytics';
import { MuteBell, PinnedBar, ThreadV2Menus, jumpToMessage } from '../../components/messaging/ThreadV2Parts';
import {
  bubbleV2Fields,
  newClientMessageId,
  readThreadV2Fields,
  resolveSenderRole,
  type ThreadV2Fields,
} from '../../components/messaging/threadV2';
import { onMessageTap } from '../../services/pushTapRouter';
import { useThreadV2 } from '../../hooks/useThreadV2';
import { messagingV2Api, toMessagingError, type ThreadMessage, type ThreadScope } from '../../api/messagingV2Api';
import { useNetworkStatus, isEffectivelyOnline } from '../../hooks/useNetworkStatus';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useNextWindow } from '../../hooks/useNextWindow';
import { HapticService } from '../../ui/haptics/haptics.service';
import { usePhotoGone } from '../../components/messaging/ChatPhotos';
import { ChatPhotoPlus, ChatPhotoTray, useChatPhotoTray } from '../../components/messaging/ChatPhotoAdd';
import { StyleBBubble, StyleBDayMark, StyleBFirstCard, StyleBHeader, StyleBLoading, StyleBQueued, arrowB, awayLine, awaySaid, boxB, boxHeightB, boxHintB, dayB } from '../../components/messaging/StyleBThread';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { useChatFoot } from '../../navigation/chatTabBar';
import { useNewestInView } from '../../ui/layout/keepInView';
import { useReadOnScreen } from '../../hooks/useReadOnScreen';
import { sessionGeneration } from '../../services/sessionFence';
import { useToday } from '../../hooks/useToday';
import { THREAD_PAGE, forNextStart, mergeById, newestFrom, olderAfter, withAnswer, withNewestPage } from '../../components/messaging/threadPage';
import { useMessageOutbox, useOwnPhotos } from '../../hooks/useMessageOutbox';
import { coachIs, drainOutbox, isTransient, outboxOn, readMyCoach, readOutbox, refusal, removeFromOutbox, sendingKey, sendPhotosViaOutbox, sendViaOutbox, settleOutbox, takeBackRefused, type OutboxEvent } from '../../services/messageOutbox';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import { answersInOrder } from '../../utils/answersInOrder';
import { YOUR_COACH } from '../../utils/userName';

interface Message {
  id: string;
  sender_role: 'coach' | 'client';
  sender_id?: string;
  body: string;
  created_at: string;
  read_at?: string | null;
  pending?: boolean;
  parent_message_id?: string | null;
  /** messaging v2 (flag ON); absent on legacy rows. */
  v2?: ThreadV2Fields;
  /** A row from the outbox (services/messageOutbox: Style B sends, or a SHARE-B card), not on the server yet. */
  outbox?: 'sending' | 'waiting' | 'failed' | 'away';
  /** Under one that is `away` (UNSENT-STAYS). */
  away?: string;
}

const CLIENT_SCOPE: ThreadScope = { role: 'client' };

// Realtime now drives most refreshes. Keep a 60s safety poll as a backstop in
// case the WebSocket is dropped (background → foreground transitions, mobile
// data dead zones). Without realtime this used to be 15s.
const FALLBACK_POLL_MS = 60000;
// Per-user cache key — see Hunt #2 P0-1 (cross-account thread leak).
export const CACHE_KEY_PREFIX = 'messages_thread_client_';
export function cacheKeyFor(userId: string): string {
  return `${CACHE_KEY_PREFIX}${userId}`;
}
const keepForNextStart = (uid: string, rows: Message[]) => void cacheStorage.set(cacheKeyFor(uid), JSON.stringify(forNextStart(rows)));
/** Under the band "You are offline": in place of an empty page while the phone has no message to show. */
const NO_SIGNAL = 'Your messages show when you reconnect.';

/**
 * BACK-TO-ORIGIN-M: every tab can hold this chat, so it can be open more than once. The open ones, the one last on screen
 * at the end: only that one answers for a message that did not go, so it is said once.
 */
let openChats: object[] = [];
/** A tap on a new message leads to Home's chat; the chat of another tab hears it as it goes, and leaves it to that one here. */
let tapToShow = false;

type Coach = { id: string; name: string };
const NOBODY: Coach = { id: '', name: '' };

/**
 * BLOCK-MY-COACH-M: who the coach is, for the name at the top, which leads to the page with Block. Asked once when the chat
 * opens and anew for another coach; after a read that failed or found none, when the chat comes back to the front or the signal
 * does. Null until the first answer, and nothing the client reads or writes waits for it. The name is '' for a coach without one.
 */
function useCoachOnPage(noCoach: boolean): [Coach | null, (coach: Coach) => void] {
  const saved = useCurrentUser();
  const whose = saved ? `${saved.id} ${saved.coach_id ?? ''}` : '';
  const online = isEffectivelyOnline(useNetworkStatus());
  const [coach, setCoach] = useState<Coach | null>(null);
  const [of, setOf] = useState('');
  if (whose && whose !== of) {
    setOf(whose);
    if (coach?.id !== saved?.coach_id) setCoach(null); // an earlier coach goes in this very draw
  }
  const known = useRef(''); // whose coach was read: a read that worked is not repeated
  const asked = useRef(0); // only the newest read counts
  useEffect(() => { asked.current += 1; known.current = ''; }, [whose]); // one still out is about an earlier coach, and so is the one that was read
  useEffect(() => {
    if (!noCoach) return;
    known.current = '';
    asked.current += 1;
    setCoach(NOBODY);
  }, [noCoach]);
  useFocusEffect(useCallback(() => {
    if (!whose || known.current === whose) return;
    const turn = ++asked.current;
    void (async () => {
      let found = NOBODY;
      try {
        found = { name: '', ...(await readMyCoach()) };
      } catch {
        /* the header stays off */
      }
      if (turn !== asked.current) return; // late: another coach, or none, since it was asked
      if (found.id) known.current = whose;
      setCoach((was) => (found.id || !was ? found : was));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- online: asked again when the signal is back
  }, [whose, online]));
  return [coach, setCoach];
}

/** One page per person: another account starts from nothing, and a late answer for the last one has nowhere to go. */
export default function MessagesScreen() {
  const { person, start } = usePersonOnPage();
  return <ClientThread key={start} currentUser={person} />;
}

/** The Style B field grows to five lines of 22, as large as the phone's text, then scrolls; its padding and line stand around them. */

function ClientThread({ currentUser }: { currentUser: CurrentUser | null }) {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const colors = useThreadColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // The Screen wrapper's inset top (insets.top + 12), applied to the thread
  // headers so the surface band runs up under the status bar on both platforms.
  const insets = useScreenInsets();
  const headerTop = { paddingTop: insets.top + layout.statusBarGap };
  const textOnPrimaryDim = colors.textMuted;
  const textOnPrimaryFaint = colors.textMuted;
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  const route = useRoute<RouteProp<HomeStackParamList, 'Messages'>>();
  const { flags } = useFeatureFlags();
  // C3B-THREAD: Style B thread (MOCK-C3 slice 1). Off: main's thread, unchanged.
  const styleB = featureFlags.c3StyleB;
  const online = isEffectivelyOnline(useNetworkStatus());
  const reduceMotion = useReducedMotion();
  const phone = useWindowDimensions();
  useToday(); // drawn again when the day turns, with no signal too: "Today" over a message is never yesterday's
  const foot = useChatFoot({ navigation, route }, insets.bottom);
  const [messages, setMessages] = useState<Message[]>([]);
  const onPage = useRef(messages);
  onPage.current = messages;
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState<boolean>(true);
  // CHAT-DISCARD (owner 10-21): half-typed text stays with this chat on the device (src/lib/chatDrafts.ts).
  const [inputText, setInputText] = useChatDraft('client:coach');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [noCoach, setNoCoach] = useState(false);
  // "Join a coach" always brings the sheet for the code: a new one for each tap, so one that an iPhone refused comes with
  // the next tap. A tap while the last sheet still leaves waits for its word; without that word the next tap does not wait.
  const { open: openCodeSheet, close: closeCodeSheet, ...codeSheet } = useNextWindow<null>();
  const codeSheetLeft = useRef(0);
  const joinACoach = () => {
    const leaves = codeSheet.there && !codeSheet.visible && performance.now() - codeSheetLeft.current < 1000;
    if (leaves) closeCodeSheet(() => openCodeSheet(null));
    else openCodeSheet(null);
  };
  useEffect(() => {
    if (!route.params?.openCoachCode) return;
    openCodeSheet(null);
    navigation.setParams({ openCoachCode: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openCodeSheet never changes
  }, [route.params, navigation]); // the params, not the word in them: each "Join a coach" brings new ones
  const [coach, setCoach] = useCoachOnPage(noCoach);
  const { id: coachId, name: coachName } = coach ?? NOBODY;
  // UNSENT-STAYS: what waits for an earlier coach is marked as soon as the chat knows the new one, not only at the next send.
  const uidOnPage = currentUser?.id;
  useEffect(() => {
    if (outboxOn() && uidOnPage && coachId) void coachIs(uidOnPage, { id: coachId, ...(coachName ? { name: coachName } : {}) });
  }, [uidOnPage, coachId, coachName]);
  // BLOCK-ALL-M: a block either way closes the chat; a refused send keeps its text in the draft (or the outbox).
  // FX-872: nothing to type until the server answered: the inbox row (v2, it carries `closed`) and the first read.
  // BLOCK-MY-COACH-M-2: `said` is what the newest read of the chat answered: closed (x-conversation-closed) and by whom
  // (#169-5), and its place among the refused sends. That read alone says open: the inbox row can be from an earlier visit.
  // No `closed`: nothing is known since `at`, the end of my own block.
  const [said, setSaid] = useState<{ at: number; closed?: boolean; side: ClosedBy } | null>(null);
  const coachingRow = useCoachingRow('client', coachId);
  const { closed, open, close: refused } = useConversationClosed(
    coachId,
    [],
    said?.closed !== undefined && coachingRow.settled,
    said?.closed || coachingRow.row?.closed || undefined,
    said?.closed === false ? said.at : 0,
  );
  // BLOCK-TELL #169-5: `by` picks the line for my side (BAM-2a when I blocked them, BAM-2b when they blocked me).
  const by = useClosedBy(coachId, closed, { pair: true, mine: coachingRow.row?.blocked_by_me, side: said?.side });
  // ED.6 — timestamp of the coach's most-recent review of THIS thread, feeding
  // the CompetencePill at the top of the conversation. Null hides the pill
  // (no review yet, or the backend FEATURE_ROMAN_COACH_REVIEWED_AT flag is OFF).
  // Only fetched when the mobile flag is on, so the network call never fires in
  // the default-OFF state.
  const [coachReviewedAt, setCoachReviewedAt] = useState<string | null>(null);
  // CHAT-PHOTO-M: up to three photos for the next message.
  const tray = useChatPhotoTray(currentUser?.id, 'client:coach', closed || noCoach);
  const flatListRef = useRef<FlatList<Message>>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const me = useRef({ onScreen: false }).current;
  useEffect(() => () => { openChats = openChats.filter((chat) => chat !== me); }, [me]);

  // iMessage-grade action state.
  const [actionTarget, setActionTarget] = useState<Message | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  // BACK-TO-ORIGIN-M-2: this chat can stand open in two tabs with one text. Sent or emptied in the one on screen, the reply
  // begun in the other one is over too.
  const hadText = useRef(inputText);
  useEffect(() => {
    if (hadText.current && !inputText && !me.onScreen) setReplyTarget(null);
    hadText.current = inputText;
  }, [inputText, me]);
  const [reportTarget, setReportTarget] = useState<Message | null>(null);
  const [muteMenu, setMuteMenu] = useState(false);

  const blockStore = useBlockedUsersStore();
  const blockedIds = useMemo(() => blockStore.blocked.map((b) => b.id), [blockStore.blocked]);

  // Hydrate the block store: local MMKV first (instant paint) then layer
  // GET /users/blocks on top so blocks made on another device or after a
  // cache wipe still filter the DM list before the user opens Settings.
  // `serverHydrationComplete` gates the message list render — until the
  // server block list arrives, a sender blocked on another device could
  // otherwise flash through. Fails open on API failure.
  const { serverHydrationComplete } = useBlockedUsersHydration(currentUser?.id);

  // WALK-MENDS-M: the phone's store answers later, never at once (storage/mmkv: getString has no answer in any build), so the
  // read of the chat waits for it. Only an open chat is kept: one that is closed or has no coach leaves nothing.
  const kept = useRef<Promise<void>>(Promise.resolve());
  const [keptOpen, setKeptOpen] = useState(false);
  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid) return undefined;
    let here = true;
    kept.current = Promise.resolve().then(() => cacheStorage.getStringAsync(cacheKeyFor(uid))).then((cached) => {
      const rows = cached ? (JSON.parse(cached) as Message[]) : [];
      if (!here || !Array.isArray(rows) || rows.length === 0 || onPage.current.length > 0) return;
      onPage.current = rows; // on the page before the next read asks: a row the server no longer has goes
      setMessages(rows);
      setHasMoreOlder(rows.length >= THREAD_PAGE); // a short chat is all of it: no Load older that goes when the server answers
      setKeptOpen(true);
    }).catch(() => undefined); // nothing that can be read: the server brings the chat
    return () => { here = false; };
  }, [currentUser?.id]);
  // With no signal nobody can be asked: a chat that was open when it was last read stays open, and what is written waits in the
  // outbox. With one the server answers first, as ever (FX-872).
  useEffect(() => {
    if (keptOpen && !online) setSaid((was) => was ?? { at: 0, closed: false, side: null });
  }, [keptOpen, online]);

  // A block made or lifted on another phone: the read of the chat says so and this phone's own list does not yet, so the
  // page behind the name would offer the wrong one of Block and Unblock, and a lifted block would go on closing the chat.
  useEffect(() => {
    if (said?.closed === undefined || !coachId || !serverHydrationComplete) return;
    if (useBlockedUsersStore.getState().isBlocked(coachId) === (said.side === 'me')) return;
    readBlockList().catch(() => undefined); // the chat stays closed either way
  }, [said, coachId, serverHydrationComplete]);

  // ED.6 — refresh the thread coach-review timestamp. Gated by the mobile flag
  // so no request is made while the feature is OFF; fails open (leaves the pill
  // hidden) so a marker fetch error never degrades the thread.
  const loadCoachReview = useCallback(async () => {
    if (!featureFlags.romanCompetencePill) return;
    try {
      const res = await messagesApi.coachReview();
      setCoachReviewedAt(res.data?.coachReviewedAt ?? null);
    } catch {
      setCoachReviewedAt(null);
    }
  }, []);

  // v2: read up to the newest coach message actually loaded, so a message
  // that lands after this fetch is never marked read unseen.
  const { onNewest, arrived, inFront } = useReadOnScreen(async (upTo) => {
    if (!thread.enabled) await messagesApi.markRead();
    else if (upTo) await messagingV2Api.markReadUpTo(CLIENT_SCOPE, upTo);
  });
  const reads = useRef(answersInOrder()).current; // a late answer never takes the place of a newer one
  /** Reads the newest page. The one way in for every read of it, so what it brings is marked by the one rule. */
  const load = useCallback(async (): Promise<void> => {
    if (!currentUser?.id) return; // whose messages are whose is not known yet: all would stand on the coach's side (PHONE-FINDS-3-M)
    await kept.current;
    const session = sessionGeneration();
    const asked = onPage.current;
    const at = closedRefusals.next();
    const turn = reads.ask();
    try {
      const res = await messagesApi.list({ limit: THREAD_PAGE });
      if (!reads.take(turn)) return;
      // FR-872 (Sol B2): only a read that came back answers; a failed first read leaves no box. The newest one asked for counts.
      const now = { at, closed: closedByHeader(res), side: closedSideOfHeader(res) };
      setSaid((was) => (was && was.at > at ? was : now));
      const list = normalizeList(res.data, currentUser?.id);
      if (outboxOn() && currentUser?.id) settleOutbox(currentUser.id, list.map((m) => m.v2?.client_message_id));
      const there = onPage.current;
      setMessages((prev) => mergeById(withNewestPage(prev, list, asked), reconcilePending(prev, list)));
      setHasMoreOlder((before) => olderAfter(before, there, list));
      setError('');
      setNoCoach(false);
      void loadCoachReview();
      const uid = currentUser?.id;
      if (uid && session === sessionGeneration()) { // the sign-out has wiped the phone and this page is still there: nothing is kept again
        setMessages((current) => {
          keepForNextStart(uid, current);
          return current;
        });
      }
      arrived(newestFrom(list, 'coach'));
    } catch (err) {
      if (reads.late(turn)) return; // what is on the page is newer
      const code = errorCode(err);
      if (errorStatus(err) === 409 || code === 'NO_COACH_ASSIGNED') {
        reads.take(turn);
        setNoCoach(true);
        setMessages([]);
        if (currentUser?.id) keepForNextStart(currentUser.id, []);
      } else {
        console.error('client MessagesScreen: load failed', err);
        setError('Messages could not be loaded. Tap to try again.');
      }
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id, loadCoachReview, arrived, reads]);

  /** A refused send closes the chat at once, and the chat is read again: the server says who closed it, or that it is open. */
  const close = (err: unknown): boolean => {
    const shut = refused(err);
    if (shut) void load();
    return shut;
  };
  // My block was lifted, here (perhaps after Back) or on another phone: in this very draw nothing counts any more that the
  // chat heard or asked for before, but that the coach blocks too; it opens when the server says so to a read asked for after.
  const mine = blockedIds.includes(coachId);
  const [drawnMine, setDrawnMine] = useState(mine);
  if (drawnMine !== mine) {
    setDrawnMine(mine);
    const at = closedRefusals.next();
    if (!mine) setSaid((was) => (was?.closed && was.side !== 'me' ? { ...was, at } : { at, side: null }));
  }
  // Then the chat is read again. A list that was emptied because its person left lifts nothing.
  const wasMine = useRef(mine);
  useEffect(() => {
    const lifted = wasMine.current && !mine;
    wasMine.current = mine;
    if (!lifted || useBlockedUsersStore.getState().userId !== currentUser?.id) return;
    void load();
  }, [mine, load, currentUser?.id]);

  const onThreadChanged = useCallback((answer: ThreadMessage) => {
    setMessages((prev) => withAnswer(prev, normalizeMessage(answer, currentUser?.id)));
    void load();
  }, [load, currentUser?.id]);
  const thread = useThreadV2(noCoach ? null : CLIENT_SCOPE, onThreadChanged);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const oldest = messages[0];
      const res = await messagesApi.list({ before: oldest.created_at, limit: THREAD_PAGE });
      const page = normalizeList(res.data, currentUser?.id);
      if (!onPage.current.some((m) => m.id === oldest.id)) return; // the page began anew meanwhile: these no longer join it
      if (page.length === 0) {
        setHasMoreOlder(false);
      } else {
        setMessages((prev) => mergeById(page, prev));
        setHasMoreOlder(page.length >= THREAD_PAGE);
      }
    } catch (err) {
      console.error('client MessagesScreen: loadOlder failed', err);
    } finally {
      setLoadingOlder(false);
    }
  }, [loadingOlder, hasMoreOlder, messages, currentUser?.id]);

  const photoGone = usePhotoGone(onPage, setMessages, async (before) =>
    normalizeList((await messagesApi.list({ before, limit: 1 })).data, currentUser?.id));

  const { toNewest, showNewest, keepPlace } = useNewestInView(flatListRef, messages.length >= THREAD_PAGE, onNewest);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      const away = inFront();
      me.onScreen = true;
      openChats = [...openChats.filter((chat) => chat !== me), me];
      // A tap heard while the chat is in front reads it again; one that brought it here is read by the opening below.
      let opened = false;
      const untapped = onMessageTap(() => {
        if (!navigation.isFocused()) {
          tapToShow = true;
          return;
        }
        showNewest();
        if (opened) void load();
      });
      opened = true;
      if (tapToShow) showNewest();
      tapToShow = false;
      void load();

      const unsubscribe = currentUser?.id
        ? subscribeToMessages(
            currentUser.id,
            () => {
              void load();
            },
            thread.enabled
              ? () => {
                  void load();
                  void thread.refresh();
                }
              : undefined,
          )
        : () => {};

      pollRef.current = setInterval(() => {
        void load();
      }, FALLBACK_POLL_MS);

      return () => {
        me.onScreen = false;
        away();
        untapped();
        unsubscribe();
        if (pollRef.current) clearInterval(pollRef.current);
        pollRef.current = null;
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, inFront, showNewest, currentUser?.id, thread.enabled]),
  );

  const canSend = !sending && !tray.making && (!!inputText.trim() || tray.photos.length > 0);
  const handleSend = async () => {
    const text = inputText.trim();
    if (!canSend) return;
    const photos = tray.take();
    if (tray.photos.length && !photos.length) return; // the second of two fast taps: the first one took them
    setSending(true);
    Keyboard.dismiss();
    const reply = replyTarget;
    if (styleB && currentUser?.id) {
      // C3B-THREAD-R1: every Style B send goes through the outbox, in order, with its own key.
      void HapticService.softImpact();
      setInputText('');
      setReplyTarget(null);
      setSending(false);
      toNewest();
      const to = coachId ? { id: coachId, ...(coachName ? { name: coachName } : {}) } : undefined; // the coach this page names
      if (photos.length) void sendPhotosViaOutbox(currentUser.id, { body: text, photos, replyToId: reply?.id ?? null, to });
      else void sendViaOutbox(currentUser.id, text, reply?.id ?? null, to);
      return;
    }
    if (thread.enabled) {
      await sendV2(text, newClientMessageId(), reply?.id ?? null);
      setSending(false);
      return;
    }
    try {
      let created: Message;
      if (reply) {
        // Reply path — pass parent_message_id so backend can record the thread
        // once the field is wired through. Until then we keep the parent
        // reference locally so the bubble renders the quoted preview.
        const res = await messagesModerationApi.sendReply({
          body: text,
          parent_message_id: reply.id,
        });
        created = {
          id: res.id,
          sender_role: res.sender_role,
          sender_id: res.sender_id,
          body: res.body,
          created_at: res.created_at,
          read_at: null,
          parent_message_id: res.parent_message_id ?? reply.id,
        };
      } else {
        const res = await messagesApi.send(text);
        created = normalizeMessage(res.data, currentUser?.id);
      }
      setInputText('');
      setReplyTarget(null);
      const uid = currentUser?.id;
      setMessages((prev) => {
        const next = mergeById(prev, [created]);
        if (uid) keepForNextStart(uid, next);
        return next;
      });
      toNewest();
    } catch (err) {
      const code = errorCode(err);
      if (errorStatus(err) === 409 || code === 'NO_COACH_ASSIGNED') {
        setNoCoach(true);
      } else if (!close(err)) {
        const pendingMsg: Message = {
          id: `pending_${Date.now()}`,
          sender_role: 'client',
          body: text,
          created_at: new Date().toISOString(),
          read_at: null,
          pending: true,
          parent_message_id: reply?.id ?? null,
        };
        const uid = currentUser?.id;
        setMessages((prev) => {
          const next = [...prev, pendingMsg];
          if (uid) keepForNextStart(uid, next);
          return next;
        });
        setInputText('');
        setReplyTarget(null);
        toNewest();
      }
    } finally {
      setSending(false);
    }
  };

  // v2 idempotent send: the device key is kept on a failed (pending) bubble,
  // so "Send again" replays the same key and can never post a duplicate.
  const sendV2 = async (text: string, key: string, replyToId: string | null, pendingId?: string) => {
    const uid = currentUser?.id;
    const persist = (next: Message[]) => {
      if (uid) keepForNextStart(uid, next);
      return next;
    };
    try {
      const row = await messagingV2Api.sendMessage(CLIENT_SCOPE, { body: text, clientMessageId: key, replyToId });
      const created = normalizeMessage(row, uid);
      setInputText((t) => (pendingId ? t : ''));
      if (!pendingId) setReplyTarget(null);
      setMessages((prev) => persist(mergeById(prev.filter((m) => m.id !== pendingId), [created])));
      toNewest();
    } catch (err) {
      const e = toMessagingError(err);
      if (e.code === 'NO_COACH_ASSIGNED') {
        setNoCoach(true);
      } else if (e.kind === 'contract') {
        // 2xx with a shape this build does not read: the server took the
        // message, so never offer a resend; refetch the thread instead.
        if (pendingId) setMessages((prev) => persist(prev.filter((m) => m.id !== pendingId)));
        else {
          setInputText('');
          setReplyTarget(null);
          toNewest();
        }
        void load();
      } else if (e.kind === 'network' || e.status >= 500 || e.status === 429) {
        if (pendingId) {
          Alert.alert('Message not sent', e.userMessage);
          return;
        }
        const pendingMsg = normalizeMessage({ id: `pending_${key}`, sender_id: uid, sender_role: 'client', body: text, client_message_id: key }, uid);
        setMessages((prev) => persist([...prev, { ...pendingMsg, pending: true, parent_message_id: replyToId }]));
        toNewest();
        setInputText('');
        setReplyTarget(null);
      } else if (!close(err)) {
        // Refused for a reason the user can act on (quote gone, ...):
        // keep the typed text so nothing is lost.
        thread.report('Message not sent', err);
      }
    }
  };

  // The outbox (services/messageOutbox; Style B: every send, SHARE-B: a card in either style): rows not on the server yet
  // sit under the thread. The first that failed holds the ones after it; offline they wait for the signal, which the
  // app-level drain sends thread open or not.
  /** One that was refused for good leaves the line: its words go back to the box, its photos go with their files. */
  const takeBack = (uid: string, key: string): boolean => {
    const back = takeBackRefused(uid, key);
    if (back) setInputText((t) => (t && back.body ? `${t}\n${back.body}` : t || back.body)); // a card has no text to put back
    if (back?.photos) Alert.alert('Message not sent', "This photo can't be sent. Choose another one.");
    return !!back;
  };
  const onOutbox = (ev: OutboxEvent) => {
    const answers = openChats[openChats.length - 1] === me;
    if (ev.type !== 'sent' && !answers) return;
    if (ev.type === 'taken') void load();
    else if (ev.type === 'sent') {
      const uid = currentUser?.id;
      const created = normalizeMessage(ev.row, uid);
      setMessages((prev) => {
        const next = mergeById(prev, [created]);
        if (uid && answers) keepForNextStart(uid, next);
        return next;
      }); // its row was on the page already: the reader stays
    } else if (ev.error.code === 'NO_COACH_ASSIGNED') setNoCoach(true);
    else if (close(ev.error)) return; // the message waits in the outbox, on this phone
    else if (!isTransient(ev.error)) {
      const uid = currentUser?.id;
      const refusedPhotos = uid && ev.error.code?.startsWith('messaging.photo.') && refusal(ev.error) === 'permanent' && readOutbox(uid).filter((i) => i.refused && i.photos).pop();
      if (refusedPhotos) takeBack(uid, refusedPhotos.key);
      else thread.report('Message not sent', ev.error);
    } else if (online) {
      void HapticService.error(); // once per failure while online
      if (ev.manual) Alert.alert('Message not sent', ev.error.userMessage);
    }
  };
  const outboxItems = useMessageOutbox(outboxOn() ? currentUser?.id : null, onOutbox);
  // A tap sends from the head again; on a message the server can never accept, it takes the text back to the composer.
  const retryOutbox = (key?: string | null) => {
    const uid = currentUser?.id;
    if (uid && !(key && takeBack(uid, key))) void drainOutbox(uid, true);
  };
  const withOwn = useOwnPhotos(currentUser?.id, outboxItems, messages);
  const shown = useMemo(() => {
    let held = false;
    const rows = outboxItems.map((i): Message => {
      const n = i.photos?.length ?? 0;
      const goes = n > 0 && sendingKey(currentUser?.id ?? '') === i.key; // also one that failed and goes again
      const state = i.away ? 'away' : goes ? 'sending' : i.failed ? 'failed' : online && !held ? 'sending' : 'waiting';
      held ||= !!i.failed && !i.refused;
      const card = i.photos ? { card_type: 'photo', snapshot: { photos: i.photos.map(({ width, height }) => ({ url: null, width, height })), words: !!i.body } }
        : i.card && { card_type: 'share', snapshot: i.card }; // SHARE-B: a waiting Send to {coach}
      const body = i.body || (n > 1 ? `${n} photos` : n ? 'Photo' : ''); // as the server names photos without words
      const row = normalizeMessage({ id: `pending_${i.key}`, sender_id: currentUser?.id, body, client_message_id: i.key, created_at: i.createdAt, card }, currentUser?.id);
      return { ...row, pending: true, parent_message_id: i.replyToId, outbox: state, away: i.away ? awayLine(i.to?.name, !!i.body) : undefined };
    });
    // One for an earlier coach stands at its time; what still goes stands under all of them.
    const apart = rows.filter((m) => m.outbox === 'away');
    const there = apart.length ? mergeById(messages, apart) : messages;
    return (rows.length ? [...there, ...rows.filter((m) => m.outbox !== 'away')] : messages).map(withOwn);
  }, [messages, outboxItems, online, withOwn, currentUser?.id]);

  // Offline is the calm state the mockup draws: no load error while offline, and one reload when the signal returns.
  const wasOnline = useRef(online);
  useEffect(() => {
    if (styleB && online && !wasOnline.current && me.onScreen) void load(); // else it reads when it is opened again
    wasOnline.current = online;
  }, [styleB, online, load, me]);

  // ─── Long-press action handlers ────────────────────────────────────────────
  const shortMenu = !thread.enabled || !open; // closed or not yet open: Copy and Report only (no reply, edit or pin)
  const handleLongPress = useCallback((m: BubbleMessage) => {
    const found = shown.find((x) => x.id === m.id);
    // An own photo without words has nothing to copy or report: no empty menu.
    const nothing = shortMenu && found?.outbox !== 'away' && found?.sender_role === 'client' && found.v2?.photos?.words === false;
    setActionTarget(nothing ? null : found ?? null);
  }, [shown, shortMenu]);

  // CHECKIN-BUTTON-M: today's form, over the chat, in the tab the chat stands in. A check-in of a package says which message asks.
  const openCheckIn = useCallback((m: BubbleMessage) => {
    navigation.navigate('Habits', { initialTab: 'checkin', ...(m.checkIn?.ref ? { ask: m.id } : {}) });
  }, [navigation]);

  const handleReply = useCallback(() => {
    if (!actionTarget) return;
    setReplyTarget({
      id: actionTarget.id,
      body: actionTarget.body,
      authorLabel:
        actionTarget.sender_role === 'coach'
          ? coachName || 'Your Coach'
          : 'You',
    });
    setActionTarget(null);
  }, [actionTarget, coachName]);

  const handleCopy = useCallback(async () => {
    if (!actionTarget) return;
    try {
      await Clipboard.setStringAsync(actionTarget.body);
    } catch {
      /* non-fatal */
    }
    setActionTarget(null);
  }, [actionTarget]);

  const handleOpenReport = useCallback(() => {
    if (!actionTarget) return;
    setReportTarget(actionTarget);
    setActionTarget(null);
  }, [actionTarget]);

  const handleSubmitReport = useCallback(
    async (payload: { reason: ReportReason; details?: string }) => {
      if (!reportTarget) return;
      await messagesModerationApi.report(reportTarget.id, payload);
      track('dm_message_reported', { reason: payload.reason });
      setReportTarget(null);
      Alert.alert(
        'Reported',
        'Your report has been submitted.',
      );
    },
    [reportTarget],
  );

  const openContactView = useCallback(() => {
    if (!coachId) return;
    navigation.navigate('ContactView', {
      contactId: coachId,
      displayName: coachName || 'Your Coach',
      role: 'coach',
    });
  }, [navigation, coachId, coachName]);

  // Defence-in-depth filter — strip blocked senders before render.
  const visibleMessages = useMemo(
    () => filterOutBlocked(shown, blockedIds),
    [shown, blockedIds],
  );

  // Style B: "Read {time}" sits under the newest read client message; a read
  // that lands while the thread is open gets one success haptic.
  const lastReadId = useMemo(
    () => [...visibleMessages].reverse().find((m) => m.sender_role === 'client' && !m.pending && m.read_at)?.id ?? null,
    [visibleMessages],
  );
  const seenRead = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!styleB || loading) return;
    if (seenRead.current !== undefined && lastReadId && lastReadId !== seenRead.current) void HapticService.success();
    seenRead.current = lastReadId;
  }, [styleB, loading, lastReadId]);
  // Messages newer than the first paint slide in; history does not.
  const paintedUpTo = useRef<number | null>(null);
  const bHeader = (withBell: boolean) => (
    <StyleBHeader
      coachId={coachId}
      name={coachName || 'Your Coach'}
      known={!!coachName}
      contactLabel={coachId ? `View ${coachName || 'coach'} contact details` : coachName || 'Your Coach'}
      canOpenContact={!!coachId}
      onBack={() => navigation.goBack()}
      onContact={openContactView}
      right={withBell && thread.enabled ? <MuteBell muted={thread.muted} onPress={() => setMuteMenu(true)} color={fp.onDeep} /> : undefined}
      topStyle={{ paddingTop: insets.top + 2 }}
    />
  );

  // Keep the sheet mounted while the thread reloads so its welcome and next
  // step remain visible after the existing sheet connects the account.
  const coachCodeSheet = codeSheet.there ? (
    <CoachCodeSheet
      key={`coach-code-sheet-${codeSheet.opening}`}
      visible={codeSheet.visible}
      onClose={() => {
        codeSheetLeft.current = performance.now();
        closeCodeSheet();
      }}
      onGone={codeSheet.onGone}
      onAttached={(result) => {
        setCoach({ id: result.coach.id, name: result.coach.name });
        void load();
      }}
      onChoosePlan={() => navigation.getParent()?.navigate('MoreTab', { screen: 'ClientPackages', initial: false })}
      onMessageCoach={() => void load()}
    />
  ) : null;

  // Render skeleton while messages are loading OR while we are still waiting
  // on the initial server block-list hydration. The latter is critical: if we
  // rendered cached messages before GET /users/blocks resolved, a user blocked
  // on another device could briefly appear before being filtered out.
  if ((loading && visibleMessages.length === 0) || !serverHydrationComplete) {
    if (styleB) {
      return (
        <>
          <View style={styles.container}>
            {bHeader(false)}
            <StyleBLoading />
          </View>
          {coachCodeSheet}
        </>
      );
    }
    return (
      <>
      <View style={styles.container}>
        <View style={[styles.chatHeader, headerTop]}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.chatHeaderName}>Messages</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={styles.skeletonContainer}>
          <View style={[styles.skeletonRow, { alignItems: 'flex-start' }]}>
            <View style={[styles.skeletonBubble, { width: '70%' }]} />
          </View>
          <View style={[styles.skeletonRow, { alignItems: 'flex-end' }]}>
            <View style={[styles.skeletonBubble, { width: '55%' }]} />
          </View>
          <View style={[styles.skeletonRow, { alignItems: 'flex-start' }]}>
            <View style={[styles.skeletonBubble, { width: '70%' }]} />
          </View>
        </View>
      </View>
      {coachCodeSheet}
      </>
    );
  }

  if (noCoach) {
    return (
      <>
      {/* MESSAGES-NO-COACH-C-M: MOCK-C3 B_coachless, its page and green coach card. */}
      <Screen edges={foot > 0 ? ['top', 'bottom'] : ['top']} header={<ScreenTopBar onBack={() => navigation.goBack()} backLabel="Go back" />} testID="messages-no-coach">
        <Headline level="h1" style={styles.noCoachTitle}>Messages</Headline>
        {/* Owner 2026-10-01 13:28: a client without a coach is a complete
            state. This screen says what is missing and offers a working
            next step instead of a sign-up-time instruction. Owner
            2026-10-09 00:0x: the next step reads "Join a coach". */}
        <NoCoachCard
          testID="messages-no-coach-card"
          body={flags.coachless_home ? undefined : 'You are not connected to a coach yet, so there is no one to message here. Contact support for help finding a coach.'}
          join={flags.coachless_home ? { label: 'Join a coach', onPress: joinACoach, testID: 'messages-no-coach-code' } : null}
          support={{
            label: 'Contact support',
            onPress: () => navigation.getParent()?.navigate('MoreTab', { screen: 'SupportInbox', initial: false }),
            testID: 'messages-no-coach-support',
          }}
        />
      </Screen>
      {coachCodeSheet}
      </>
    );
  }

  const apart = actionTarget?.outbox === 'away'; // its menu is Copy and Delete, whatever the chat allows
  const lastClientMsgIdx = (() => {
    for (let i = visibleMessages.length - 1; i >= 0; i--) {
      if (visibleMessages[i].sender_role === 'client' && visibleMessages[i].outbox !== 'away') return i;
    }
    return -1;
  })();

  const parentLookup = new Map<string, Message>();
  visibleMessages.forEach((m) => parentLookup.set(m.id, m));
  if (styleB && paintedUpTo.current === null) {
    const newest = visibleMessages[visibleMessages.length - 1];
    paintedUpTo.current = newest ? new Date(newest.created_at).getTime() : Date.now();
  }

  return (
    <>
    <KeyboardAvoidingView
      style={styles.container}
      keyboardVerticalOffset={keyboardOffset}
    >
      {styleB ? bHeader(true) : <View style={[styles.chatHeader, headerTop]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={openContactView}
          disabled={!coachId}
          accessibilityRole={coachId ? 'button' : undefined}
          accessibilityState={{ disabled: !coachId }}
          accessibilityLabel={coachId ? `View ${coachName || 'coach'} contact details` : coachName || 'Your Coach'}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={styles.chatHeaderCenter}
        >
          <Text style={[styles.chatHeaderName, styles.chatHeaderFit]} numberOfLines={1}>{coachName || 'Your Coach'}</Text>
          {coachId ? <Ionicons name="chevron-forward" size={16} color={colors.textMuted} /> : null}
        </TouchableOpacity>
        {thread.enabled ? <MuteBell muted={thread.muted} onPress={() => setMuteMenu(true)} /> : <View style={{ width: 24 }} />}
      </View>}

      {thread.enabled && !closed ? (
        <PinnedBar pins={thread.pins} onOpen={(id) => jumpToMessage(flatListRef.current, visibleMessages, id)} />
      ) : null}

      {error && (online || !styleB) ? (
        <TouchableOpacity style={styles.errorBanner} onPress={load} accessibilityRole="button" accessibilityLabel="Retry loading messages">
          <Text style={styles.errorBannerText}>{error}</Text>
        </TouchableOpacity>
      ) : error && !closed && visibleMessages.length === 0 ? (
        <View style={styles.errorBanner}><Text style={styles.errorBannerText}>{NO_SIGNAL}</Text></View>
      ) : null}

      {/* ED.6 — coach-is-watching micro-signal at the top of the thread. Gated
          by the mobile flag; the pill itself renders nothing when
          coachReviewedAt is null, so it stays hidden until a coach has actually
          reviewed the thread (and the backend flag has stamped a timestamp). */}
      {featureFlags.romanCompetencePill && !noCoach ? (
        <CompetencePill
          reviewedAt={coachReviewedAt}
          surface="thread"
          placement="top"
          testID="thread-competence-pill"
        />
      ) : null}

      <FlatList
        ref={flatListRef}
        {...keepPlace}
        data={closed ? [] : visibleMessages /* FX-872: a closed chat shows no message text */}
        keyExtractor={(item) => (styleB && item.v2?.client_message_id) || item.id}
        style={styleB && boxB.talk}
        contentContainerStyle={[styles.chatList, styleB && styles.bChatList]}
        showsVerticalScrollIndicator={false}
        onScrollToIndexFailed={({ averageItemLength, index }) =>
          flatListRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: true })
        }
        ListFooterComponent={styleB && !online ? <StyleBQueued count={visibleMessages.filter((m) => m.outbox === 'waiting').length} /> : undefined}
        ListHeaderComponent={
          hasMoreOlder && visibleMessages.length > 0 && (online || !styleB) ? (
            <TouchableOpacity
              onPress={loadOlder}
              disabled={loadingOlder}
              accessibilityRole="button"
              accessibilityLabel="Load older messages"
              style={{ minHeight: 44, paddingVertical: 12, alignItems: 'center' }}
            >
              {loadingOlder ? (
                <View style={styles.loadingOlderDot} />
              ) : (
                <Text style={{ ...typography.bodySmall, color: colors.primaryText, fontSize: 13 }}>
                  Load older
                </Text>
              )}
            </TouchableOpacity>
          ) : null
        }
        ListEmptyComponent={
          !open || (styleB && !coach) ? null : !error && styleB && coachName ? <StyleBFirstCard coachId={coachId} coachName={coachName} /> : !error ? <View style={styles.chatEmpty}>
            <Ionicons name="chatbubbles-outline" size={40} color={colors.textMuted} />
            <Text style={styles.chatEmptyText}>Start a conversation with your coach</Text>
          </View> : null
        }
        renderItem={({ item, index }) => {
          const isMe = item.sender_role === 'client';
          const next = visibleMessages[index + 1];
          const showTimestamp = !next || next.sender_role !== item.sender_role ||
            new Date(next.created_at).toDateString() !== new Date(item.created_at).toDateString() ||
            new Date(next.created_at).getTime() - new Date(item.created_at).getTime() > 5 * 60 * 1000;
          const showDateSep =
            index === 0 ||
            new Date(item.created_at).toDateString() !==
              new Date(visibleMessages[index - 1].created_at).toDateString();

          let receiptNode: React.ReactNode = null;
          if (isMe) {
            if (item.outbox === 'waiting' || item.outbox === 'sending') {
              // SHARE-B, Style B off: a card from the outbox; offline it waits and the app-level drain sends it.
              receiptNode = item.outbox === 'sending' ? null : (
                <View style={styles.receiptRow}>
                  <Ionicons name="time-outline" size={10} color={textOnPrimaryFaint} />
                  <Text style={styles.receiptTextPending}>Waiting to send</Text>
                </View>
              );
            } else if (item.outbox === 'away') {
              receiptNode = (
                <TouchableOpacity onPress={() => setActionTarget(item)} accessibilityRole="button" accessibilityLabel={awaySaid(item.away)} style={[styles.receiptRow, styles.receiptRetry]}>
                  <Ionicons name="alert-circle-outline" size={11} color={textOnPrimaryDim} />
                  <Text style={styles.receiptText}>{item.away}</Text>
                </TouchableOpacity>
              );
            } else if (item.outbox === 'failed') {
              // SHARE-B, Style B off: a card that failed online. The tap replays its key through the outbox, with or
              // without server v2 (the long-press Send again needs v2's menu).
              receiptNode = (
                <TouchableOpacity
                  onPress={() => retryOutbox(item.v2?.client_message_id)}
                  accessibilityRole="button"
                  accessibilityLabel="Not sent. Tap to send again"
                  style={[styles.receiptRow, styles.receiptRetry]}
                >
                  <Ionicons name="alert-circle-outline" size={11} color={textOnPrimaryDim} />
                  <Text style={styles.receiptText}>Not sent. Tap to send again</Text>
                </TouchableOpacity>
              );
            } else if (item.pending && item.v2?.client_message_id) {
              // v2: a pending bubble is a send that failed; it waits for the
              // user (long press, Send again with the same key).
              receiptNode = (
                <View style={styles.receiptRow}>
                  <Ionicons name="alert-circle-outline" size={11} color={textOnPrimaryDim} />
                  <Text style={styles.receiptText}>Not sent. Long press to send again</Text>
                </View>
              );
            } else if (item.pending) {
              receiptNode = (
                <View style={styles.receiptRow}>
                  <Ionicons name="time-outline" size={10} color={textOnPrimaryFaint} />
                  <Text style={styles.receiptTextPending}>Not sent</Text>
                </View>
              );
            } else if (item.read_at) {
              receiptNode = (
                <View style={styles.receiptRow}>
                  <Ionicons name="checkmark-done" size={12} color={textOnPrimaryDim} />
                  <Text style={styles.receiptText}>Read</Text>
                </View>
              );
            } else if (index === lastClientMsgIdx) {
              receiptNode = (
                <View style={styles.receiptRow}>
                  <Ionicons name="checkmark" size={12} color={textOnPrimaryFaint} />
                  <Text style={styles.receiptTextPending}>Sent</Text>
                </View>
              );
            }
          }

          const parent =
            item.parent_message_id ? parentLookup.get(item.parent_message_id) : null;

          const bubbleMsg: BubbleMessage = {
            id: item.id,
            body: item.body,
            created_at: item.created_at,
            pending: item.pending,
            read_at: item.read_at,
            ...bubbleV2Fields(item.v2, currentUser?.id, parent),
          };
          const draftContext = item.sender_role === 'coach' ? {
            coach: coachName.trim().split(/\s+/)[0] || YOUR_COACH,
            client: currentUser?.firstName || currentUser?.name?.split(' ')[0] || '',
            isSender: false,
          } : undefined;

          if (styleB) {
            return (
              <View>
                {showDateSep ? <StyleBDayMark label={dayB(item.created_at)} /> : null}
                <StyleBBubble
                  message={bubbleMsg}
                  isMe={isMe}
                  state={item.outbox && (item.outbox !== 'sending' || item.v2?.photos) ? item.outbox : 'sent'}
                  groupEnd={showTimestamp}
                  readAt={item.id === lastReadId ? item.read_at : null}
                  showSent={index === lastClientMsgIdx && !item.pending && !item.read_at}
                  animateIn={new Date(item.created_at).getTime() > (paintedUpTo.current ?? Infinity)}
                  reduceMotion={reduceMotion}
                  onLongPress={handleLongPress}
                  onRetry={() => retryOutbox(item.v2?.client_message_id)}
                  away={item.away}
                  draftContext={draftContext}
                  onPhotoGone={photoGone}
                  onCheckIn={openCheckIn}
                />
              </View>
            );
          }

          return (
            <View>
              {showDateSep && (
                <View style={styles.dateSep}>
                  <View style={styles.dateLine} />
                  <Text style={styles.dateSepText}>
                    {new Date(item.created_at).toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </Text>
                  <View style={styles.dateLine} />
                </View>
              )}
              <MessageBubble
                message={bubbleMsg}
                draftContext={draftContext}
                isMe={isMe}
                receipt={receiptNode}
                showTimestamp={showTimestamp}
                onLongPress={handleLongPress}
                onCheckIn={openCheckIn}
              />
            </View>
          );
        }}
      />

      {closed ? <ConversationClosedLine by={by} name={coachName} style={{ paddingBottom: foot > 0 ? 12 + foot : 36 }} testID="messages-closed" /> : !open ? null : <>
      <ReplyComposer target={replyTarget} onCancel={() => setReplyTarget(null)} />
      <ChatPhotoTray tray={tray} />

      <View style={[styleB ? boxB.bar : styles.inputBar, foot > 0 && { paddingBottom: 8 + foot }]}>
        {styleB && thread.enabled ? <ChatPhotoPlus tray={tray} /> : null}
        <TextInput
          style={styleB ? [boxB.field, boxHeightB(phone)] : styles.chatInput}
          placeholder={replyTarget ? 'Reply…' : 'Type a message...'}
          placeholderTextColor={styleB ? boxHintB : colors.textMuted}
          value={inputText}
          onChangeText={setInputText}
          multiline
          maxLength={2000}
          accessibilityLabel="Message text"
        />
        <TouchableOpacity
          style={[styleB ? boxB.send : styles.sendBtn, !canSend && (styleB ? boxB.sendOff : styles.sendBtnDisabled)]}
          onPress={handleSend}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: !canSend, busy: sending }}
        >
          {styleB ? <Ionicons {...arrowB(canSend)} /> : (
            <Ionicons name="send-outline" size={20} color={canSend ? colors.textOnPrimary : colors.textOnDisabled} />
          )}
        </TouchableOpacity>
      </View>
      </>}

      {thread.enabled || apart ? (
        <ThreadV2Menus
          thread={open ? thread : { ...thread, editing: null } /* FR-872 (Sol B5): no edit sheet once closed */}
          target={open || apart ? actionTarget : null}
          isMine={actionTarget?.sender_role === 'client'}
          onClose={() => setActionTarget(null)}
          onReply={handleReply}
          onCopy={() => void handleCopy()}
          onReport={handleOpenReport}
          onRetry={(m) => {
            const key = m.v2?.client_message_id;
            if (styleB || actionTarget?.outbox) retryOutbox(key); // SHARE-B: an outbox card replays through the outbox
            else if (key) void sendV2(m.body, key, actionTarget?.parent_message_id ?? null, m.id);
          }}
          stays={apart}
          onRemove={apart || (actionTarget?.v2?.photos && (actionTarget.outbox === 'failed' || actionTarget.outbox === 'waiting')) ? (m) => {
            const [uid, key] = [currentUser?.id, m.v2?.client_message_id];
            if (uid && key) removeFromOutbox(uid, key);
          } : undefined}
          muteOpen={muteMenu}
          onMuteClose={() => setMuteMenu(false)}
        />
      ) : null}
      {shortMenu && !apart ? (
        <MessageActionSheet
          visible={!!actionTarget}
          messagePreview={actionTarget?.body}
          onReply={handleReply}
          onCopy={handleCopy}
          onReport={handleOpenReport}
          onClose={() => setActionTarget(null)}
          canReport={!!actionTarget && actionTarget.sender_role !== 'client'}
          canReply={false}
          canCopy={actionTarget?.v2?.photos?.words !== false}
        />
      ) : null}

      <ReportMessageSheet
        visible={!!reportTarget}
        messagePreview={reportTarget?.body ?? ''}
        onSubmit={handleSubmitReport}
        onClose={() => setReportTarget(null)}
      />
    </KeyboardAvoidingView>
    {coachCodeSheet}
    </>
  );
}

function normalizeList(raw: unknown, selfId?: string): Message[] {
  const wrapper = (raw && typeof raw === 'object' && !Array.isArray(raw))
    ? (raw as { messages?: unknown[] })
    : null;
  const arr: unknown[] = Array.isArray(raw) ? raw : (wrapper?.messages ?? []);
  return arr
    .map((r) => normalizeMessage(r, selfId))
    .filter((m: Message) => !!m.id)
    .sort((a: Message, b: Message) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}

export function normalizeMessage(raw: unknown, selfId?: string): Message {
  const r = (raw && typeof raw === 'object') ? (raw as Record<string, unknown>) : {};
  return {
    id: String(r.id ?? ''),
    // The thread routes carry sender_id, not sender_role: the side comes from
    // sender_id against the signed-in client.
    sender_role: resolveSenderRole(r, selfId, 'client'),
    sender_id: typeof r.sender_id === 'string' ? r.sender_id : undefined,
    body: String(r.body ?? ''),
    created_at: typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
    read_at: (r.read_at as string | null | undefined) ?? null,
    parent_message_id: typeof r.parent_message_id === 'string' ? r.parent_message_id : null,
    v2: readThreadV2Fields(r),
  };
}

export function reconcilePending(prev: Message[], serverList: Message[]): Message[] {
  const oldestServerTs = serverList.length > 0
    ? new Date(serverList[0].created_at).getTime()
    : null;
  return prev.filter((m) => {
    if (!m.pending) return false;
    const key = m.v2?.client_message_id; // v2 unsent row: leaves only when the server returns this key
    if (key) return !serverList.some((s) => s.v2?.client_message_id === key);
    if (serverList.some((s) => s.body === m.body)) return false;
    if (oldestServerTs !== null) {
      const pendingTs = new Date(m.created_at).getTime();
      if (Number.isFinite(pendingTs) && pendingTs < oldestServerTs) {
        return false;
      }
    }
    return true;
  });
}

const makeStyles = (colors: ThreadColors) => {
  const textOnPrimaryDim = colors.textMuted;
  const textOnPrimaryFaint = colors.textMuted;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  noCoachTitle: { marginTop: 8, marginBottom: 16 },
  errorBanner: { minHeight: 44, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingVertical: 8, paddingHorizontal: 16 },
  errorBannerText: { ...typography.bodySmall, color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  chatHeaderCenter: {
    flexShrink: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chatHeaderName: { ...typography.h2, color: colors.textPrimary },
  chatHeaderFit: { flexShrink: 1 },
  skeletonContainer: { flex: 1, padding: 16 },
  skeletonRow: { marginBottom: 12 },
  skeletonBubble: {
    height: 44,
    borderRadius: radius.card,
    backgroundColor: colors.border,
    opacity: 0.5,
  },
  loadingOlderDot: {
    width: 8,
    height: 8,
    borderRadius: radius.chip,
    backgroundColor: colors.primary,
    opacity: 0.5,
  },
  chatList: { padding: 16, paddingBottom: 8 },
  chatEmpty: { alignItems: 'center', paddingTop: 60, gap: 12 },
  chatEmptyText: { ...typography.bodySmall, color: colors.textMuted },
  dateSep: { flexDirection: 'row', alignItems: 'center', marginVertical: 24 },
  dateLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  dateSepText: { ...typography.eyebrow, color: colors.textMuted, paddingHorizontal: 12 },
  receiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-end',
    marginTop: 2,
  },
  receiptText: {
    ...typography.bodySmall, fontSize: 13,
    color: textOnPrimaryDim,
  },
  receiptRetry: { minHeight: layout.touchMin, marginTop: 0 },
  receiptTextPending: {
    ...typography.bodySmall, fontSize: 13,
    color: textOnPrimaryFaint,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 12,
    paddingBottom: 36,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    gap: 10,
  },
  chatInput: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radius.input,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...typography.body,
    color: colors.textPrimary,
    maxHeight: 100,
    minHeight: 44,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.chip,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: { backgroundColor: colors.disabledBg },
  // Style B (C3B-THREAD); its box is boxB in StyleBThread.tsx, the coach's too.
  bChatList: { flexGrow: 1, paddingHorizontal: 16 },
  });
};
