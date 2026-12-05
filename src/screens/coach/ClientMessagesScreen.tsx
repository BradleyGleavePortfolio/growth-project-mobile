import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Keyboard,
  Alert,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { coachApi } from '../../services/api';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { subscribeToMessages } from '../../services/realtime';

import type { ClientsStackParamList } from '../../navigation/CoachNavigator';
import { useUnsentReply } from '../../navigation/coachInbox';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import { layout, radius } from '../../theme/tokens';
import { useScreenInsets } from '../../ui';
import { errorMessage } from '../../types/common';
import { useBlockedUsersStore, filterOutBlocked } from '../../store/blockedUsersStore';
import { useChatClosureHeard } from '../../store/closedClientsStore';
import { useBlockedUsersHydration } from '../../hooks/useBlockedUsersHydration';
import { messagesModerationApi, ReportReason } from '../../api/messagesApi';
import MessageBubble, { BubbleMessage } from '../../components/messaging/MessageBubble';
import MessageActionSheet from '../../components/messaging/MessageActionSheet';
import ReplyComposer, { ReplyTarget } from '../../components/messaging/ReplyComposer';
import { useConversationClosed, useCoachingRow, useClosedBy, closedSideOfHeader, ConversationClosedLine, type ClosedBy } from '../../components/messaging/ConversationClosed';
import { closedByHeader } from '../../components/messaging/closedRefusal';
import ReportMessageSheet from '../../components/messaging/ReportMessageSheet';
import { track } from '../../lib/analytics';
import { MuteBell, PinnedBar, ThreadV2Menus, jumpToMessage } from '../../components/messaging/ThreadV2Parts';
import {
  bubbleV2Fields,
  newClientMessageId,
  readThreadV2Fields,
  resolveSenderRole,
  type ThreadV2Fields,
} from '../../components/messaging/threadV2';
import { useThreadV2 } from '../../hooks/useThreadV2';
import { messagingV2Api, toMessagingError, type ThreadScope } from '../../api/messagingV2Api';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import { useFeatureFlags } from '../../hooks/useFeatureFlags';
import { isEffectivelyOnline, useNetworkStatus } from '../../hooks/useNetworkStatus';
import { MESSAGE_BODY_MAX } from '../../api/messagingV2Api';
import { ccCoachChatKey, ccSafetyTransport, registerCcChatTransport } from '../../api/ccChatTransport';
import type { OneToOneList } from '../../components/community/space-chat/one-to-one/OneToOneChat';
import type { SpaceMessage } from '../../components/community/space-chat/spaceChatApi';
import { setSpaceOutboxOnline, spaceOutbox, startSpaceOutbox, useSpaceOutbox } from '../../components/community/space-chat/spaceChatOutbox';
import { replyQuoteText } from '../../components/messaging/threadV2';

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

function TodayClientMessagesScreen() {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // The Screen wrapper's inset top (insets.top + 12) on the thread header, so its
  // surface band runs up under the status bar on both platforms (B13 B28).
  const insets = useScreenInsets();
  const headerTop = { paddingTop: insets.top + layout.statusBarGap };
  const route = useRoute<RouteProp<ClientsStackParamList, 'ClientMessages'>>();
  const navigation = useNavigation<NativeStackNavigationProp<ClientsStackParamList>>();
  const { clientId, clientName, initialDraft } = route.params;
  const currentUser = useCurrentUser();

  const [messages, setMessages] = useState<Message[]>([]);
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

  const PAGE_LIMIT = 100;

  const loadInitial = useCallback(async (): Promise<Message[]> => {
    try {
      const res = await coachApi.getClientMessages(clientId, { limit: PAGE_LIMIT });
      setThreadClosed(closedByHeader(res)); // same batch as `answered`: never a render with a box first
      setThreadSide(closedSideOfHeader(res));
      setAnswered(true); // FR-872 (Sol B2): only a read that came back answers; a failed first read leaves no box
      const list: Message[] = normalizeList(res.data, clientId);
      setMessages(list);
      setHasMoreOlder(list.length >= PAGE_LIMIT);
      setError('');
      return list;
    } catch (err) {
      console.error('ClientMessagesScreen: load failed', err);
      setError('Could not load messages. Pull to retry.');
      return [];
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  const scope: ThreadScope = useMemo(() => ({ role: 'coach', clientId }), [clientId]);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const oldest = messages[0];
      const res = await coachApi.getClientMessages(clientId, {
        before: oldest.created_at,
        limit: PAGE_LIMIT,
      });
      const page: Message[] = normalizeList(res.data, clientId);
      if (page.length === 0) {
        setHasMoreOlder(false);
      } else {
        setMessages((prev) => mergeById(page, prev));
        setHasMoreOlder(page.length >= PAGE_LIMIT);
      }
    } catch (err) {
      console.error('ClientMessagesScreen: loadOlder failed', err);
    } finally {
      setLoadingOlder(false);
    }
  }, [clientId, loadingOlder, hasMoreOlder, messages]);

  const loadSinceNewest = useCallback(async (): Promise<Message[]> => {
    try {
      const res = await coachApi.getClientMessages(clientId, { limit: 100 });
      setThreadClosed(closedByHeader(res)); // closed until a read answers without the header
      setThreadSide(closedSideOfHeader(res));
      setAnswered(true);
      const list: Message[] = normalizeList(res.data, clientId);
      setMessages((prev) => mergeById(prev, list));
      return list;
    } catch {
      /* silent — poll retries next tick */
      return [];
    }
  }, [clientId]);

  const onThreadChanged = useCallback(() => {
    void loadSinceNewest();
  }, [loadSinceNewest]);
  const thread = useThreadV2(scope, onThreadChanged);

  // v2: read up to the newest client message in the page just fetched, so a
  // message that lands after the fetch is never marked read unseen.
  const markRead = useCallback(async (list?: Message[]) => {
    try {
      if (thread.enabled) {
        const lastIncoming = [...(list ?? [])].reverse().find((m) => m.sender_role === 'client');
        if (!lastIncoming) return;
        await messagingV2Api.markReadUpTo(scope, lastIncoming.id);
      } else {
        await coachApi.markClientThreadRead(clientId);
      }
    } catch {
      /* no-op */
    }
  }, [clientId, scope, thread.enabled]);

  useFocusEffect(
    useCallback(() => {
      loadInitial().then(markRead);

      // Every ping for this chat reaches the coach's own topic, the coach's
      // own server-side sends included (MSGRT). A client message is on
      // screen, so it is read (AUDIT-03-125 U1).
      const refetchAndRead = () => {
        void loadSinceNewest().then(markRead);
      };
      const unsubSelf = currentUser?.id
        ? subscribeToMessages(
            currentUser.id,
            refetchAndRead,
            thread.enabled
              ? () => {
                  void loadSinceNewest();
                  void thread.refresh();
                }
              : undefined,
          )
        : () => {};

      pollRef.current = setInterval(refetchAndRead, FALLBACK_POLL_MS);
      return () => {
        unsubSelf();
        if (pollRef.current) clearInterval(pollRef.current);
        pollRef.current = null;
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadInitial, loadSinceNewest, markRead, clientId, currentUser?.id, thread.enabled]),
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
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 50);
      } catch (err) {
        const e = toMessagingError(err);
        if (e.kind === 'contract') {
          // 2xx with a shape this build does not read: the server took the
          // message, so never offer a resend; refetch the thread instead.
          setInputText('');
          setReplyTarget(null);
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
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 50);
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
  if (loading || !serverHydrationComplete) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={keyboardOffset}
    >
      <View style={[styles.chatHeader, headerTop]} testID="coach-thread-header">
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            navigation.navigate('ContactView', {
              contactId: clientId,
              displayName: clientName,
              role: 'client',
            });
          }}
          accessibilityRole="button"
          accessibilityLabel={`View ${clientName} contact details`}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={styles.chatHeaderInfo}
        >
          <View style={styles.chatAvatar}>
            <Text style={styles.chatAvatarText}>
              {clientName.split(' ').map((n) => n[0]).join('')}
            </Text>
          </View>
          <View>
            <Text style={styles.chatHeaderName}>{clientName}</Text>
            <Text style={styles.chatHeaderStatus}>Client · Tap for details</Text>
          </View>
        </TouchableOpacity>
        {thread.enabled ? <MuteBell muted={thread.muted} onPress={() => setMuteMenu(true)} /> : <View style={{ width: 24 }} />}
      </View>

      {thread.enabled && !closed ? (
        <PinnedBar pins={thread.pins} onOpen={(id) => jumpToMessage(flatListRef.current, visibleMessages, id)} />
      ) : null}

      {error ? (
        <TouchableOpacity style={styles.errorBanner} onPress={loadInitial}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </TouchableOpacity>
      ) : null}

      <FlatList
        ref={flatListRef}
        data={closed ? [] : visibleMessages /* FX-872: a closed chat shows no message text */}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.chatList}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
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
              style={{ paddingVertical: 12, alignItems: 'center' }}
            >
              {loadingOlder ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>
                  Load older
                </Text>
              )}
            </TouchableOpacity>
          ) : null
        }
        ListEmptyComponent={
          !open ? null : <View style={styles.chatEmpty}>
            <Ionicons name="chatbubbles-outline" size={40} color={colors.textMuted} />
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
              {showDateSep && (
                <View style={styles.dateSep}>
                  <Text style={styles.dateSepText}>
                    {new Date(item.created_at).toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </Text>
                </View>
              )}
              <MessageBubble
                message={bubbleMsg}
                draftContext={isCoach ? {
                  coach: currentUser?.firstName || currentUser?.name?.split(' ')[0] || 'Your coach',
                  client: clientName.split(' ')[0],
                  isSender: !!currentUser?.id && item.sender_id === currentUser.id,
                } : undefined}
                isMe={isCoach}
                onLongPress={handleLongPress}
              />
            </View>
          );
        }}
      />

      {closed ? <ConversationClosedLine by={by} name={clientName} style={styles.closedBar} testID="client-messages-closed" /> : !open ? null : <>
      <ReplyComposer target={replyTarget} onCancel={() => setReplyTarget(null)} />

      <View style={styles.inputBar}>
        <TextInput
          style={styles.chatInput}
          placeholder={replyTarget ? 'Reply…' : 'Type a message...'}
          placeholderTextColor={colors.textMuted}
          value={inputText}
          onChangeText={setInputText}
          multiline
          maxLength={2000}
          accessibilityLabel="Message text"
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!inputText.trim() || sending) && styles.sendBtnDisabled]}
          onPress={handleSend}
          disabled={!inputText.trim() || sending}
          hitSlop={4} // 40 pt button, 48 pt touch target (Sol, m#841: owner's 44 pt floor)
          accessibilityRole="button"
          accessibilityLabel="Send message"
        >
          <Ionicons
            name="send"
            size={20}
            color={inputText.trim() && !sending ? colors.textOnPrimary : colors.textMuted}
          />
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

function mergeById(existing: Message[], incoming: Message[]): Message[] {
  const map = new Map<string, Message>();
  existing.forEach((m) => map.set(m.id, m));
  incoming.forEach((m) => map.set(m.id, m));
  return Array.from(map.values()).sort(byCreatedAtAsc);
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
  errorBanner: { backgroundColor: colors.error + '22', paddingVertical: 8, paddingHorizontal: layout.gutter },
  errorBannerText: { color: colors.error, fontSize: 13, textAlign: 'center' },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.gutter,
    paddingBottom: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  chatHeaderInfo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chatAvatar: {
    width: 36,
    height: 36,
    borderRadius: radius.chip,
    backgroundColor: colors.primaryDark,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chatAvatarText: { color: colors.textOnPrimary, fontSize: 13, fontWeight: '500' },
  chatHeaderName: { fontSize: 16, fontWeight: '500', color: colors.textPrimary },
  chatHeaderStatus: { fontSize: 12, color: colors.textSecondary },
  chatList: { paddingHorizontal: layout.gutter, paddingVertical: 16, paddingBottom: 8 },
  chatEmpty: { alignItems: 'center', paddingTop: 60, gap: 12 },
  chatEmptyText: { fontSize: 14, color: colors.textMuted },
  dateSep: { alignItems: 'center', marginVertical: 16 },
  dateSepText: { fontSize: 12, color: colors.textMuted, backgroundColor: colors.background, paddingHorizontal: 12 },
  closedBar: { paddingBottom: 36 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: layout.gutter,
    paddingVertical: 12,
    paddingBottom: 36,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 10,
  },
  chatInput: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radius.input,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.textPrimary,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.chip,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: { backgroundColor: colors.surface },
  });

// ─── DM-PARITY-CC-COACH-M ────────────────────────────────────────────────────────────────────────────────────────────
/**
 * DM-PARITY-CC-COACH-M (owner 203-D67, #ALM-E56: "DM's should be as close to spaces as possible ... make it exactly like
 * its already made in other spaces"): the coach's coaching chat on the shared 1:1 body (space-chat/one-to-one, place
 * 'coach'), only while messaging_core_v2 is on and the rollback switch messaging_space_rows_off (DM-PARITY-CC-SWITCH-BE,
 * b#1279) is read as off. The switch on, v2 off (or refused by the server), or a flag map that does not carry the switch:
 * today's screen above, unchanged.
 */
export default function ClientMessagesScreen(): React.ReactElement {
  const { flags } = useFeatureFlags();
  const [v2Refused, setV2Refused] = useState(false);
  const onV2Off = useCallback(() => setV2Refused(true), []);
  const spaceRows = flags.messaging_core_v2 === true && flags.messaging_space_rows_off === false && !v2Refused;
  return spaceRows ? <CoachSpaceRows onV2Off={onV2Off} /> : <TodayClientMessagesScreen />;
}

type OneToOneChatModule = typeof import('../../components/community/space-chat/one-to-one/OneToOneChat');
/** The shared body, loaded only when the space rows draw: it brings the space chat's modules, which today's screen never loads. */
const loadOneToOneChat = (): OneToOneChatModule['default'] =>
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  (require('../../components/community/space-chat/one-to-one/OneToOneChat') as OneToOneChatModule).default;

/** A space's poll while the chat is in front (useSpaceChat.ts); realtime still refreshes at once. */
const SPACE_ROWS_POLL_MS = 10000;
const CC_PAGE_LIMIT = 100;

/** The thread's rows as the shared body draws them: names, tiles and the Coach mark from the screen (the rows carry ids only). */
function toSpaceMessage(m: Message, clientId: string, clientName: string, me: string, myName: string): SpaceMessage {
  const author = m.sender_id && m.sender_role !== 'coach' ? m.sender_id : clientId;
  const nameOf = (id: string | null | undefined) => (id === clientId ? clientName : id && id === me ? myName : '');
  const q = m.v2?.reply_to;
  return {
    id: m.id,
    cohort_id: clientId,
    sender_user_id: author,
    body: m.body || null,
    kind: 'text',
    created_at: m.created_at,
    deleted: !!m.v2?.deleted,
    parent_message_id: m.parent_message_id ?? q?.id ?? null,
    sender: { id: author, name: m.sender_role === 'client' ? clientName : nameOf(author), avatar_url: null, is_coach: m.sender_role === 'coach' },
    // The quote as the server sends it; a message deleted or out of reach is the space's "Message removed".
    parent: q
      ? q.kind === 'deleted' || q.kind === 'unavailable'
        ? { id: q.id, gone: true }
        : { id: q.id, gone: false, kind: q.has_image ? 'image' : 'text', sender_name: nameOf(q.sender_id), snippet: q.kind === 'voice' ? replyQuoteText(q) : q.preview }
      : null,
  };
}

/** The read line the space draws its New messages line from: the newest client message the coach has read (read_at). */
function coachReadCursor(list: Message[]): { last_read_at: string | null } {
  const theirs = list.filter((m) => m.sender_role === 'client' && !m.v2?.deleted);
  const read = theirs.filter((m) => !!m.read_at).map((m) => m.created_at).sort();
  if (read.length) return { last_read_at: read[read.length - 1] };
  // Nothing of theirs read yet: the line goes above their first message on the page.
  return { last_read_at: theirs.length ? new Date(new Date(theirs[0].created_at).getTime() - 1).toISOString() : null };
}

function CoachSpaceRows({ onV2Off }: { onV2Off: () => void }): React.ReactElement {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useScreenInsets();
  const headerTop = { paddingTop: insets.top + layout.statusBarGap };
  const route = useRoute<RouteProp<ClientsStackParamList, 'ClientMessages'>>();
  const navigation = useNavigation<NativeStackNavigationProp<ClientsStackParamList>>();
  const { clientId, clientName, initialDraft } = route.params;
  const currentUser = useCurrentUser();
  const me = currentUser?.id ?? '';
  const myName = currentUser?.name || currentUser?.firstName || '';
  // The coach's kept reply (and a passed draft) under the box's own key: the space box reads the same draft (coach:<id>).
  useUnsentReply(clientId, initialDraft);
  const key = ccCoachChatKey(clientId);
  const scope: ThreadScope = useMemo(() => ({ role: 'coach', clientId }), [clientId]);

  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [pageCount, setPageCount] = useState(1);
  const [answered, setAnswered] = useState(false);
  const [threadClosed, setThreadClosed] = useState(false);
  const coachingRow = useCoachingRow('coach', clientId);
  const { closed, open, close } = useConversationClosed(clientId, [], answered && coachingRow.settled, threadClosed || coachingRow.row?.closed);
  useChatClosureHeard(currentUser?.id, clientId, answered && coachingRow.settled, closed);
  const [muteMenu, setMuteMenu] = useState(false);
  const [openAt, setOpenAt] = useState<string | undefined>(undefined);
  const blockStore = useBlockedUsersStore();
  const blockedIds = useMemo(() => blockStore.blocked.map((b) => b.id), [blockStore.blocked]);
  const { serverHydrationComplete } = useBlockedUsersHydration(currentUser?.id);

  const firstRead = useRef(true);
  const loadNewest = useCallback(async (): Promise<Message[]> => {
    try {
      const res = await coachApi.getClientMessages(clientId, { limit: CC_PAGE_LIMIT });
      setThreadClosed(closedByHeader(res));
      setAnswered(true);
      const list = normalizeList(res.data, clientId);
      setMessages((prev) => mergeById(prev, list));
      if (firstRead.current) {
        firstRead.current = false;
        setHasMoreOlder(list.length >= CC_PAGE_LIMIT);
      }
      setFailure(null);
      return list;
    } catch (err) {
      setFailure(toMessagingError(err).userMessage);
      return [];
    } finally {
      setLoading(false);
    }
  }, [clientId]);
  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const res = await coachApi.getClientMessages(clientId, { before: messages[0].created_at, limit: CC_PAGE_LIMIT });
      const page = normalizeList(res.data, clientId);
      setMessages((prev) => mergeById(page, prev));
      setHasMoreOlder(page.length >= CC_PAGE_LIMIT);
      setPageCount((n) => n + 1);
    } catch {
      /* the next scroll tries again */
    } finally {
      setLoadingOlder(false);
    }
  }, [clientId, loadingOlder, hasMoreOlder, messages]);

  const onThreadChanged = useCallback(() => {
    void loadNewest();
  }, [loadNewest]);
  const thread = useThreadV2(scope, onThreadChanged);
  // A server that refuses v2 (503 messaging.feature_disabled) gets today's screen.
  useEffect(() => {
    if (!thread.enabled) onV2Off();
  }, [thread.enabled, onV2Off]);

  // Read marks as today: up to the newest client message in the page just read, so the cross-pillar count clears.
  const markRead = useCallback(async (list: Message[]) => {
    const lastIncoming = [...list].reverse().find((m) => m.sender_role === 'client');
    if (!lastIncoming) return;
    try {
      await messagingV2Api.markReadUpTo(scope, lastIncoming.id);
    } catch {
      /* no-op */
    }
  }, [scope]);

  // The New messages line is drawn from the read line as it stood when the chat opened (marks on open move it).
  const [readCursor, setReadCursor] = useState<{ last_read_at: string | null } | null>(null);
  const refresh = thread.refresh;
  useFocusEffect(
    useCallback(() => {
      setReadCursor(null);
      void loadNewest().then((list) => {
        setReadCursor(coachReadCursor(list));
        return markRead(list);
      });
      const refetchAndRead = () => {
        void loadNewest().then(markRead);
      };
      const unsub = me
        ? subscribeToMessages(me, refetchAndRead, () => {
            void loadNewest();
            void refresh();
          })
        : () => {};
      const poll = setInterval(refetchAndRead, SPACE_ROWS_POLL_MS);
      return () => {
        unsub();
        clearInterval(poll);
      };
    }, [loadNewest, markRead, me, refresh]),
  );

  // The space outbox under this chat's cc: key: written offline it waits, Not sent keeps Try again (the same key).
  useEffect(() => registerCcChatTransport(), []);
  useEffect(() => startSpaceOutbox(me || null), [me]);
  const isOnline = isEffectivelyOnline(useNetworkStatus());
  useEffect(() => setSpaceOutboxOnline(isOnline), [isOnline]);
  useEffect(() => spaceOutbox.onSent((k) => {
    if (k === key) void loadNewest();
  }), [key, loadNewest]);
  // A send refused with 403 / 404: the client blocked me (or the chat is gone): closed at once, then read again.
  useEffect(() => spaceOutbox.onRefused((k, why) => {
    if (k !== key) return;
    close({ status: why.status, code: why.code, userMessage: why.message });
    void loadNewest();
  }), [key, close, loadNewest]);
  const texts = useSpaceOutbox(key);
  // A sent row leaves once the list carries it (by its id, or by its key when the answer had no id this build reads).
  useEffect(() => spaceOutbox.settle(new Set(messages.flatMap((m) => [m.id, m.v2?.client_message_id ?? '']).filter(Boolean))), [messages]);
  const onSend = useCallback((body: string, reply?: Parameters<typeof spaceOutbox.add>[2]) => spaceOutbox.add(key, body, reply), [key]);

  const onDelete = useCallback(async (m: SpaceMessage) => {
    try {
      const row = await messagingV2Api.deleteMessage(scope, m.id);
      setMessages((prev) => mergeById(prev, [normalizeMessage(row, clientId)]));
      void refresh();
    } catch (err) {
      thread.report('Message not deleted', err);
    }
  }, [scope, clientId, refresh, thread]);

  // The space's dock: the bottom safe area while the keyboard is down (the keyboard view below takes it when up).
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const up = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardUp(true));
    const down = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardUp(false));
    return () => {
      up.remove();
      down.remove();
    };
  }, []);

  const shown = useMemo(() => {
    if (closed || !serverHydrationComplete) return []; // FX-872: a closed chat shows no message text
    return filterOutBlocked(messages, blockedIds).slice().reverse().map((m) => toSpaceMessage(m, clientId, clientName, me, myName));
  }, [closed, serverHydrationComplete, messages, blockedIds, clientId, clientName, me, myName]);
  const list: OneToOneList = { hasNextPage: hasMoreOlder, isFetchingNextPage: loadingOlder, pageCount, fetchNextPage: loadOlder };
  const OneToOneChat = loadOneToOneChat();

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={keyboardOffset}
    >
      <View style={[styles.chatHeader, headerTop]} testID="coach-thread-header">
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => navigation.navigate('ContactView', { contactId: clientId, displayName: clientName, role: 'client' })}
          accessibilityRole="button"
          accessibilityLabel={`View ${clientName} contact details`}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={styles.chatHeaderInfo}
        >
          <View style={styles.chatAvatar}>
            <Text style={styles.chatAvatarText}>{clientName.split(' ').map((n) => n[0]).join('')}</Text>
          </View>
          <View>
            <Text style={styles.chatHeaderName}>{clientName}</Text>
            <Text style={styles.chatHeaderStatus}>Client · Tap for details</Text>
          </View>
        </TouchableOpacity>
        <MuteBell muted={thread.muted} onPress={() => setMuteMenu(true)} />
      </View>
      {!closed ? <PinnedBar pins={thread.pins} onOpen={setOpenAt} /> : null}
      <OneToOneChat
        chatKey={key}
        messages={shown}
        pending={{ texts }}
        viewer={{ id: me, name: myName, isCoach: true, coachId: null }}
        openAt={openAt}
        onSend={onSend}
        transport={ccSafetyTransport}
        place="coach"
        list={list}
        readCursor={readCursor}
        readSettled={readCursor !== null || !!failure}
        closed={closed}
        canPost={open}
        onDelete={onDelete}
        refreshAfterBlock={async () => { await loadNewest(); }}
        draftKey={`coach:${clientId}`}
        maxLength={MESSAGE_BODY_MAX}
        bottomInset={keyboardUp ? 0 : insets.bottom}
        loading={loading || !serverHydrationComplete}
        failure={failure ? { message: failure, onRetry: () => void loadNewest().then(markRead) } : null}
        empty={open ? (
          <View style={styles.chatEmpty}>
            <Ionicons name="chatbubbles-outline" size={40} color={colors.textMuted} />
            <Text style={styles.chatEmptyText}>Start a conversation with {clientName.split(' ')[0]}</Text>
          </View>
        ) : null}
      />
      <ThreadV2Menus
        thread={{ ...thread, editing: null }}
        target={null}
        isMine={false}
        onClose={() => undefined}
        onReply={() => undefined}
        onCopy={() => undefined}
        onReport={() => undefined}
        muteOpen={muteMenu}
        onMuteClose={() => setMuteMenu(false)}
      />
    </KeyboardAvoidingView>
  );
}
