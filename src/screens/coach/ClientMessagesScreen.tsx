import React, { useState, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Keyboard,
  Alert,
  useWindowDimensions,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { coachApi } from '../../services/api';
import type { CurrentUser } from '../../hooks/useCurrentUser';
import { usePersonOnPage } from '../../hooks/usePersonOnPage';
import { subscribeToMessages } from '../../services/realtime';

import type { ClientsStackParamList } from '../../navigation/CoachNavigator';
import { useBackToHome } from '../../navigation/backToHome';
import { useChatFoot } from '../../navigation/chatTabBar';
import { chatWasRead, useUnsentReply } from '../../navigation/coachInbox';
import { useTheme } from '../../theme/ThemeProvider';
import { gold, layout, radius, schemeCardOutline, type SemanticTokens } from '../../theme/tokens';
import { useScreenInsets } from '../../ui';
import { errorMessage } from '../../types/common';
import { useBlockedUsersStore, filterOutBlocked } from '../../store/blockedUsersStore';
import { useChatClosureHeard } from '../../store/closedClientsStore';
import { useBlockedUsersHydration } from '../../hooks/useBlockedUsersHydration';
import { messagesModerationApi, ReportReason } from '../../api/messagesApi';
import type { BubbleMessage } from '../../components/messaging/MessageBubble';
import ChatBar from '../../components/messaging/ChatBar';
import { StyleBBubble, StyleBDayMark, StyleBLoading, arrowB, boxB, boxHeightB, boxHintB, dayB } from '../../components/messaging/StyleBThread';
import MessageActionSheet from '../../components/messaging/MessageActionSheet';
import ReplyComposer, { ReplyTarget } from '../../components/messaging/ReplyComposer';
import { useConversationClosed, useCoachingRow, useClosedBy, closedSideOfHeader, ConversationClosedLine, type ClosedBy } from '../../components/messaging/ConversationClosed';
import { closedByHeader } from '../../components/messaging/closedRefusal';
import ReportMessageSheet from '../../components/messaging/ReportMessageSheet';
import { track } from '../../lib/analytics';
import { answersInOrder } from '../../utils/answersInOrder';
import { MuteBell, PinnedBar, ThreadV2Menus, jumpToMessage } from '../../components/messaging/ThreadV2Parts';
import {
  bubbleV2Fields,
  newClientMessageId,
  readThreadV2Fields,
  resolveSenderRole,
  type ThreadV2Fields,
} from '../../components/messaging/threadV2';
import { useThreadV2 } from '../../hooks/useThreadV2';
import { messagingV2Api, toMessagingError, type ThreadMessage, type ThreadScope } from '../../api/messagingV2Api';
import { StyleCThumb } from '../../ui/layout/StyleCPage';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { useNewestInView } from '../../ui/layout/keepInView';
import { useReadOnScreen } from '../../hooks/useReadOnScreen';
import { useToday } from '../../hooks/useToday';
import { THREAD_PAGE, mergeById, newestFrom, olderAfter, withAnswer, withNewestPage } from '../../components/messaging/threadPage';
import { initialsOf } from './inboxStyleB';

interface Message {
  id: string;
  sender_role: 'coach' | 'client';
  sender_id?: string;
  body: string;
  created_at: string;
  read_at?: string | null;
  parent_message_id?: string | null;
  /** messaging v2 (flag ON); absent on legacy rows. */
  v2?: ThreadV2Fields;
}

// Realtime drives most refreshes; this is just a backstop. Was 15s.
const FALLBACK_POLL_MS = 60000;
// A message is in this list once the server has it: none waits here and none can be sent again from here.
const NO_RETRY = () => undefined;

/** One page per client: another client starts from nothing, and a late answer for the last one has nowhere to go. */
export default function ClientMessagesScreen() {
  const route = useRoute<RouteProp<ClientsStackParamList, 'ClientMessages'>>();
  const { clientId } = route.params;
  useBackToHome({ navigation: useNavigation(), route });
  const { person, start } = usePersonOnPage();
  return <CoachThread key={`${start}/${clientId}`} currentUser={person} />;
}

function CoachThread({ currentUser }: { currentUser: CurrentUser | null }) {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  // The Screen wrapper's inset top (insets.top + 12) on the bar, so its green
  // runs up behind the clock on both platforms (B13 B28).
  const insets = useScreenInsets();
  const headerTop = { paddingTop: insets.top + layout.statusBarGap };
  const route = useRoute<RouteProp<ClientsStackParamList, 'ClientMessages'>>();
  const navigation = useNavigation<NativeStackNavigationProp<ClientsStackParamList>>();
  const { clientId, clientName, initialDraft } = route.params;
  const phone = useWindowDimensions();
  useToday(); // drawn again when the day turns, with no signal too
  const foot = useChatFoot({ navigation, route }, insets.bottom); // the bottom bar is away in this chat

  const [messages, setMessages] = useState<Message[]>([]);
  const onPage = useRef(messages);
  onPage.current = messages;
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);
  // A reply typed and not sent stays with this client's chat on the device (COACH-CHAT-KEEP, CHAT-DISCARD).
  const [inputText, setInputText, sendKey] = useUnsentReply(clientId, initialDraft);
  // BLOCK-ALL-M: a block either way closes the chat; a refused send keeps its text in this client's unsent reply.
  // FX-872: nothing to type until the server answered: this client's inbox row (v2; `closed` is the only way the coach
  // learns the client blocked them) and the first thread read. A refused send stays closed for the session.
  const [answered, setAnswered] = useState(false);
  const [threadClosed, setThreadClosed] = useState(false); // the last thread read carried x-conversation-closed
  const [threadSide, setThreadSide] = useState<ClosedBy>(null); // BLOCK-TELL #169-5: that header's side
  const coachingRow = useCoachingRow('coach', clientId);
  const { closed, open, close } = useConversationClosed(
    clientId,
    [],
    answered && coachingRow.settled,
    threadClosed || coachingRow.row?.closed,
  );
  useChatClosureHeard(currentUser?.id, clientId, answered && coachingRow.settled, closed); // LS-952R3 B3: Roman's drafts too
  // BLOCK-TELL #169-5: `by` picks the line for my side (BAM-2a when I blocked them, BAM-2b when they blocked me).
  const by = useClosedBy(clientId, closed, { pair: true, mine: coachingRow.row?.blocked_by_me, side: threadSide });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const flatListRef = useRef<FlatList<Message>>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // iMessage-grade action state.
  const [actionTarget, setActionTarget] = useState<Message | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<Message | null>(null);
  const [muteMenu, setMuteMenu] = useState(false);
  // v2 idempotent send: a failed send keeps its device key with its text, kept
  // with this client's chat on the device (Sol B1, m#841), so tapping Send
  // again, even after the chat closed and opened again, replays it and can
  // never post a duplicate.

  const blockStore = useBlockedUsersStore();
  const blockedIds = useMemo(() => blockStore.blocked.map((b) => b.id), [blockStore.blocked]);

  // Hydrate the block store: local MMKV first (instant paint) then layer
  // GET /users/blocks on top so blocks made on another device or after a
  // cache wipe still filter the DM list before the user opens Settings.
  // `serverHydrationComplete` gates the message list render — until the
  // server block list arrives, a sender blocked on another device could
  // otherwise flash through. Fails open on API failure.
  const { serverHydrationComplete } = useBlockedUsersHydration(currentUser?.id);

  const scope: ThreadScope = useMemo(() => ({ role: 'coach', clientId }), [clientId]);

  // v2: read up to the newest client message in the page just fetched, so a
  // message that lands after the fetch is never marked read unseen.
  const { onNewest, arrived, inFront } = useReadOnScreen(async (upTo) => {
    if (!thread.enabled) await coachApi.markClientThreadRead(clientId);
    else if (upTo) await messagingV2Api.markReadUpTo(scope, upTo);
    else return;
    chatWasRead(); // after the answer: asked before it, the Messages tab kept its number for half a minute
  });
  const reads = useRef(answersInOrder()).current; // a late answer never takes the place of a newer one (PHONE-FINDS-3-M)
  /**
   * Reads the newest page into the chat (threadPage: what was there and joins it stays). The one way in for every read of
   * it, so what it brings is marked by the one rule.
   */
  const readNewest = useCallback(async (): Promise<void> => {
    const asked = onPage.current;
    const turn = reads.ask();
    const res = await coachApi.getClientMessages(clientId, { limit: THREAD_PAGE }).catch((err: unknown) => {
      if (reads.late(turn)) return null;
      throw err;
    });
    if (!res || !reads.take(turn)) return;
    setThreadClosed(closedByHeader(res)); // same batch as `answered`: never a render with a box first; closed until a read answers without the header
    setThreadSide(closedSideOfHeader(res));
    setAnswered(true); // FR-872 (Sol B2): only a read that came back answers; a failed first read leaves no box
    const list: Message[] = normalizeList(res.data, clientId);
    const there = onPage.current;
    setMessages((prev) => withNewestPage(prev, list, asked));
    setHasMoreOlder((before) => olderAfter(before, there, list));
    arrived(newestFrom(list, 'client'));
  }, [clientId, arrived, reads]);

  const loadInitial = useCallback(async (): Promise<void> => {
    try {
      await readNewest();
      setError('');
    } catch (err) {
      console.error('ClientMessagesScreen: load failed', err);
      setError('Could not load messages. Pull to retry.');
    } finally {
      setLoading(false);
    }
  }, [readNewest]);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const oldest = messages[0];
      const res = await coachApi.getClientMessages(clientId, {
        before: oldest.created_at,
        limit: THREAD_PAGE,
      });
      const page: Message[] = normalizeList(res.data, clientId);
      if (!onPage.current.some((m) => m.id === oldest.id)) return; // the page began anew meanwhile: these no longer join it
      if (page.length === 0) {
        setHasMoreOlder(false);
      } else {
        setMessages((prev) => mergeById(page, prev));
        setHasMoreOlder(page.length >= THREAD_PAGE);
      }
    } catch (err) {
      console.error('ClientMessagesScreen: loadOlder failed', err);
    } finally {
      setLoadingOlder(false);
    }
  }, [clientId, loadingOlder, hasMoreOlder, messages]);

  const loadSinceNewest = useCallback(async (): Promise<void> => {
    try {
      await readNewest();
    } catch {
      /* silent — poll retries next tick */
    }
  }, [readNewest]);

  const onThreadChanged = useCallback((answer: ThreadMessage) => {
    setMessages((prev) => withAnswer(prev, normalizeMessage(answer, clientId)));
    void loadSinceNewest();
  }, [loadSinceNewest, clientId]);
  const thread = useThreadV2(scope, onThreadChanged);

  const { toNewest, keepPlace } = useNewestInView(flatListRef, messages.length >= THREAD_PAGE, onNewest);

  useFocusEffect(
    useCallback(() => {
      const away = inFront();
      void loadInitial();

      // Every ping for this chat reaches the coach's own topic, the coach's
      // own server-side sends included (MSGRT). A client message that is on
      // screen is read (AUDIT-03-125 U1).
      const refetchAndRead = () => {
        void loadSinceNewest();
      };
      const unsubSelf = currentUser?.id
        ? subscribeToMessages(
            currentUser.id,
            refetchAndRead,
            thread.enabled
              ? () => {
                  refetchAndRead();
                  void thread.refresh();
                }
              : undefined,
          )
        : () => {};

      pollRef.current = setInterval(refetchAndRead, FALLBACK_POLL_MS);
      return () => {
        away();
        unsubSelf();
        if (pollRef.current) clearInterval(pollRef.current);
        pollRef.current = null;
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadInitial, loadSinceNewest, inFront, clientId, currentUser?.id, thread.enabled]),
  );

  const handleSend = async () => {
    const text = inputText.trim();
    if (!text || sending) return;
    setSending(true);
    Keyboard.dismiss();
    if (thread.enabled) {
      const key = sendKey.keyFor(text) ?? newClientMessageId();
      try {
        const row = await messagingV2Api.sendMessage(scope, { body: text, clientMessageId: key, replyToId: replyTarget?.id ?? null });
        setInputText(''); // also drops the failed send's key
        setReplyTarget(null);
        setMessages((prev) => mergeById(prev, [normalizeMessage(row, clientId)]));
        toNewest();
      } catch (err) {
        const e = toMessagingError(err);
        if (e.kind === 'contract') {
          // 2xx with a shape this build does not read: the server took the
          // message, so never offer a resend; refetch the thread instead.
          setInputText('');
          setReplyTarget(null);
          toNewest();
          void loadSinceNewest();
        } else {
          if (e.kind === 'network' || e.status >= 500 || e.status === 429) sendKey.keepFailed(text, key);
          if (!close(err)) thread.report('Message not sent', err);
        }
      } finally {
        setSending(false);
      }
      return;
    }
    try {
      const res = await coachApi.sendClientMessage(clientId, text);
      const created: Message = normalizeMessage(res.data, clientId);
      if (replyTarget) {
        // The legacy coach send endpoint doesn't carry parent_message_id yet,
        // so the parent is captured locally on the message until the backend
        // adds the field (same Apple-1.2 backend ticket).
        created.parent_message_id = replyTarget.id;
      }
      setInputText('');
      setReplyTarget(null);
      setMessages((prev) => mergeById(prev, [created]));
      toNewest();
    } catch (err) {
      if (!close(err)) Alert.alert('Failed to send', errorMessage(err, 'Message could not be sent.'));
    } finally {
      setSending(false);
    }
  };

  const handleLongPress = useCallback((m: BubbleMessage) => {
    const found = messages.find((x) => x.id === m.id);
    setActionTarget(found ?? null);
  }, [messages]);

  const handleReply = useCallback(() => {
    if (!actionTarget) return;
    setReplyTarget({
      id: actionTarget.id,
      body: actionTarget.body,
      authorLabel: actionTarget.sender_role === 'coach' ? 'You' : clientName,
    });
    setActionTarget(null);
  }, [actionTarget, clientName]);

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
      track('dm_message_reported', { reason: payload.reason, surface: 'coach' });
      setReportTarget(null);
      Alert.alert(
        'Reported',
        'The safety team reviews reports within 24 hours. Thank you for keeping the community safe.',
      );
    },
    [reportTarget],
  );

  const visibleMessages = useMemo(
    () => filterOutBlocked(messages, blockedIds),
    [messages, blockedIds],
  );

  const parentLookup = new Map<string, Message>();
  visibleMessages.forEach((m) => parentLookup.set(m.id, m));

  // Block the message list render until messages have loaded AND the initial
  // server block-list hydration has resolved. Without the second gate, a
  // sender blocked on another device could appear briefly between the
  // messages payload landing and GET /users/blocks resolving.
  // The bar is there from the first moment, and stays the same one when they come.
  const waiting = loading || !serverHydrationComplete;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      keyboardVerticalOffset={keyboardOffset}
    >
      <ChatBar
        style={[styles.chatHeader, headerTop]}
        testID="coach-thread-header"
        personId={clientId}
        name={clientName}
        letters={initialsOf(clientName)}
        line="Client · Tap for details"
        onBack={() => navigation.goBack()}
        onOpen={() => {
          navigation.navigate('ContactView', {
            contactId: clientId,
            displayName: clientName,
            role: 'client',
          });
        }}
        openLabel={`View ${clientName} contact details`}
        sign={thread.enabled && !waiting ? <MuteBell muted={thread.muted} onPress={() => setMuteMenu(true)} color={sc.textOnAccent} /> : null}
      />

      {waiting ? <View style={styles.loading}><StyleBLoading /></View> : <>
      {thread.enabled && !closed ? (
        <PinnedBar pins={thread.pins} onOpen={(id) => jumpToMessage(flatListRef.current, visibleMessages, id)} />
      ) : null}

      {error ? (
        <View style={styles.errorBanner}>
          <TouchableOpacity style={styles.errorCard} onPress={loadInitial} accessibilityRole="button" testID="coach-thread-error">
            <Text style={styles.errorText}>{error}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <FlatList
        ref={flatListRef}
        {...keepPlace}
        data={closed ? [] : visibleMessages /* FX-872: a closed chat shows no message text */}
        keyExtractor={(item) => item.id}
        style={boxB.talk}
        contentContainerStyle={[styles.chatList, visibleMessages.length === 0 && styles.chatListEmpty]}
        testID="coach-thread-list"
        showsVerticalScrollIndicator={false}
        onScrollToIndexFailed={({ averageItemLength, index }) =>
          flatListRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: true })
        }
        ListHeaderComponent={
          hasMoreOlder && visibleMessages.length > 0 ? (
            <TouchableOpacity
              onPress={loadOlder}
              disabled={loadingOlder}
              accessibilityRole="button"
              accessibilityLabel="Load older messages"
              style={styles.loadOlder}
            >
              {loadingOlder ? (
                <ActivityIndicator size="small" color={sc.accent} />
              ) : (
                <Text style={styles.loadOlderText}>Load older</Text>
              )}
            </TouchableOpacity>
          ) : null
        }
        ListEmptyComponent={
          !open ? null : <View style={styles.chatEmpty}>
            <StyleCThumb icon="chatbubble-ellipses-outline" size={96} />
            <Text style={styles.chatEmptyText}>
              Start a conversation with {clientName.split(' ')[0]}
            </Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const isCoach = item.sender_role === 'coach';
          const showDateSep =
            index === 0 ||
            new Date(item.created_at).toDateString() !==
              new Date(visibleMessages[index - 1].created_at).toDateString();

          const parent =
            item.parent_message_id ? parentLookup.get(item.parent_message_id) : null;

          const bubbleMsg: BubbleMessage = {
            id: item.id,
            body: item.body,
            created_at: item.created_at,
            read_at: item.read_at,
            ...bubbleV2Fields(item.v2, clientId, parent),
          };

          return (
            <View>
              {showDateSep && <StyleBDayMark label={dayB(item.created_at)} />}
              <StyleBBubble
                message={bubbleMsg}
                draftContext={isCoach ? {
                  coach: currentUser?.firstName || currentUser?.name?.split(' ')[0] || 'Your coach',
                  client: clientName.split(' ')[0],
                  isSender: !!currentUser?.id && item.sender_id === currentUser.id,
                } : undefined}
                isMe={isCoach}
                state="sent"
                groupEnd // every message keeps its time
                animateIn={false}
                reduceMotion
                onLongPress={handleLongPress}
                onRetry={NO_RETRY}
              />
            </View>
          );
        }}
      />

      {closed ? <ConversationClosedLine by={by} name={clientName} style={{ paddingBottom: foot > 0 ? 12 + foot : 36 }} testID="client-messages-closed" /> : !open ? null : <>
      <ReplyComposer target={replyTarget} onCancel={() => setReplyTarget(null)} />

      <View style={[boxB.bar, foot > 0 && { paddingBottom: 8 + foot }]}>
        <TextInput
          style={[boxB.field, boxHeightB(phone)]}
          placeholder={replyTarget ? 'Reply…' : 'Type a message...'}
          placeholderTextColor={boxHintB}
          value={inputText}
          onChangeText={setInputText}
          multiline
          maxLength={2000}
          accessibilityLabel="Message text"
        />
        <TouchableOpacity
          style={[boxB.send, (!inputText.trim() || sending) && boxB.sendOff]}
          onPress={handleSend}
          disabled={!inputText.trim() || sending}
          accessibilityRole="button"
          accessibilityLabel="Send message"
        >
          <Ionicons {...arrowB(!!inputText.trim() && !sending)} />
        </TouchableOpacity>
      </View>
      </>}

      {thread.enabled ? (
        <ThreadV2Menus
          thread={open ? thread : { ...thread, editing: null } /* FR-872 (Sol B5): no edit sheet once closed */}
          target={open ? actionTarget : null}
          isMine={!!currentUser?.id && actionTarget?.sender_id === currentUser.id}
          onClose={() => setActionTarget(null)}
          onReply={handleReply}
          onCopy={() => void handleCopy()}
          onReport={handleOpenReport}
          muteOpen={muteMenu}
          onMuteClose={() => setMuteMenu(false)}
        />
      ) : null}
      {!thread.enabled || !open ? ( // closed or not yet open: Copy and Report only (no reply, edit or pin)
        <MessageActionSheet
          visible={!!actionTarget}
          messagePreview={actionTarget?.body}
          onReply={handleReply}
          onCopy={handleCopy}
          onReport={handleOpenReport}
          onClose={() => setActionTarget(null)}
          canReport={!!actionTarget && actionTarget.sender_role !== 'coach'}
          canReply={false}
        />
      ) : null}

      <ReportMessageSheet
        visible={!!reportTarget}
        messagePreview={reportTarget?.body ?? ''}
        onSubmit={handleSubmitReport}
        onClose={() => setReportTarget(null)}
      />
      </>}
    </KeyboardAvoidingView>
  );
}

function normalizeList(raw: unknown, clientId: string): Message[] {
  const wrapper = (raw && typeof raw === 'object' && !Array.isArray(raw))
    ? (raw as { messages?: unknown[] })
    : null;
  const arr: unknown[] = Array.isArray(raw) ? raw : (wrapper?.messages ?? []);
  return arr
    .map((r) => normalizeMessage(r, clientId))
    .filter((m: Message) => !!m.id)
    .sort(byCreatedAtAsc);
}

export function normalizeMessage(raw: unknown, clientId: string): Message {
  const r = (raw && typeof raw === 'object') ? (raw as Record<string, unknown>) : {};
  return {
    id: String(r.id ?? ''),
    // The thread routes carry sender_id, not sender_role: anything not sent
    // by the client is the coach side (head coach or a teammate).
    sender_role: resolveSenderRole(r, clientId, 'client'),
    sender_id: typeof r.sender_id === 'string' ? r.sender_id : undefined,
    body: String(r.body ?? ''),
    created_at: typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
    read_at: (r.read_at as string | null | undefined) ?? null,
    parent_message_id: typeof r.parent_message_id === 'string' ? r.parent_message_id : null,
    v2: readThreadV2Fields(r),
  };
}

function byCreatedAtAsc(a: Message, b: Message): number {
  return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
}

const makeStyles = (sc: SemanticTokens) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: sc.bgPrimary },
  chatHeader: { paddingHorizontal: layout.gutter, paddingBottom: 12 },
  loading: { flex: 1, paddingHorizontal: layout.gutter - 16, paddingTop: 8 }, // StyleBLoading has 16 of its own
  errorBanner: { paddingHorizontal: layout.gutter, paddingTop: 16, paddingBottom: 8 },
  errorCard: {
    minHeight: layout.touchMin,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: sc.bgSurface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    ...schemeCardOutline,
    borderLeftWidth: 3,
    borderLeftColor: gold[500],
  },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: sc.textPrimary },
  chatList: { paddingHorizontal: layout.gutter, paddingVertical: 16, paddingBottom: 8 },
  chatListEmpty: { flexGrow: 1 },
  loadOlder: { minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  loadOlderText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 18, color: sc.accent },
  chatEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 },
  chatEmptyText: { fontFamily: 'CormorantGaramond_400Regular', fontSize: 26, lineHeight: 32, color: sc.textPrimary, textAlign: 'center' },
  });
