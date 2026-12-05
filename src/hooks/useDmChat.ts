/**
 * DM-PARITY-DM-M (owner 203-D67, #ALM-E56: "DM's should be as close to spaces as possible ... make it exactly like its
 * already made in other spaces"): one community DM thread on the space chat's own data path, as useSpaceChat.ts runs a
 * space. Its texts go through the space chat's persisted outbox (spaceChatOutbox.ts) under the `dm:` transport
 * (one-to-one/chatTransports.ts), registered here once for every DM thread: kept on the phone per signed-in user, sent
 * one at a time, oldest first, each with its own Idempotency-Key reused on every retry and Try again (it replaces
 * useSendDm's optimistic insert, useCommunity.ts:272-315, which kept nothing). The thread's read is useDmMessages, as
 * before (communityKeys.dmMessages, so the DM list, the push, the ping and a block refresh it as they did); it is read
 * again every 10 s while the thread is in front and when the community ping refreshes community/me (useSpaceChat.ts:44,
 * :79-85); realtime is off in production, so this is how a new message arrives on an open thread.
 * A send refused with 403 / 404 is told to the open thread through the transport's onRefused (its status, code and
 * message), where the screen closes the thread (useConversationClosed's close) or says why (describeCommunityFailure).
 * Any other refusal the row's Not sent does not explain (not offline, not its words, not its sign-in) is said too, as the
 * thread's send said it before. Nothing is told to a thread that is not on screen.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { communityKeys, useCommunityMe, useDmMessages } from './useCommunity';
import { isEffectivelyOnline, useNetworkStatus } from './useNetworkStatus';
import { dmChatApi } from '../api/dmChatApi';
import { describeCommunityFailure } from '../api/communityErrors';
import { CONTENT_REJECTED_CODE, communityErrorCode } from '../api/communitySafetyApi';
import { bindingIsCurrent, isAccountChangedError } from '../services/accountBinding';
import { isNoAccess } from '../components/community/space-chat/spaceChatApi';
import { chatKey, registerChatTransport, type ChatRefusal, type ChatTransport } from '../components/community/space-chat/one-to-one/chatTransports';
import { setSpaceOutboxOnline, spaceOutbox, startSpaceOutbox, useSpaceOutbox } from '../components/community/space-chat/spaceChatOutbox';

/** How often an open thread in front is read again (the space chat's refetchInterval, useSpaceChat.ts:44). */
export const DM_POLL_MS = 10_000;

/** The outbox key of one DM thread: `dm:<workspace id>:<the other person's id>` (ids hold no colon). */
export const dmChatKey = (workspaceId: string, recipientId: string): string => chatKey('dm', `${workspaceId}:${recipientId}`);

type Heard = { kind: 'refused'; refusal: ChatRefusal } | { kind: 'failed'; err: unknown } | { kind: 'sent' };
const ears = new Set<(key: string, heard: Heard) => void>();
const tell = (key: string, heard: Heard) => ears.forEach((fn) => fn(key, heard));

/** The `dm:` transport: the thread's send, and what the outbox hears back, told to the thread if it is open. */
export const dmTransport: ChatTransport = {
  send(chatId, body, idempotencyKey, _parent, by) {
    const at = chatId.indexOf(':');
    return dmChatApi.send(chatId.slice(0, at), chatId.slice(at + 1), body, idempotencyKey, by).then((m) => ({ id: m.id }), (err: unknown) => {
      const said = (err as { kind?: string })?.kind === 'network' || communityErrorCode(err) === CONTENT_REJECTED_CODE || isNoAccess(err)
        || !bindingIsCurrent(by.binding) || isAccountChangedError((err as { cause?: unknown })?.cause);
      if (!said) tell(chatKey('dm', chatId), { kind: 'failed', err });
      throw err;
    });
  },
  onRefused(key, refusal) { tell(key, { kind: 'refused', refusal }); },
  reread(key) { tell(key, { kind: 'sent' }); },
};
registerChatTransport('dm', dmTransport);

/** A refusal as the closed gate and the failure words read it (the server's status, code and message). */
export const refusalError = (r: ChatRefusal): unknown => ({ status: r.status, response: { status: r.status, data: { code: r.code, message: r.message } } });

type Nav = { isFocused?: () => boolean; addListener?: (e: 'focus' | 'blur', fn: () => void) => (() => void) | undefined };
/** In front: the navigator's own focus where it has one (the thread reads every 10 s only then). */
export function useNavFocused(nav: Nav): boolean {
  const [focused, setFocused] = useState(() => nav.isFocused?.() ?? true);
  const { addListener } = nav;
  useEffect(() => {
    if (!addListener) return undefined;
    const on = addListener('focus', () => setFocused(true));
    const off = addListener('blur', () => setFocused(false));
    return () => { on?.(); off?.(); };
  }, [addListener]);
  return focused;
}

export function useDmChat(workspaceId: string, recipientId: string, userId: string | null, focused: boolean, onRefused: (err: unknown) => void) {
  const qc = useQueryClient();
  const key = useMemo(() => communityKeys.dmMessages(workspaceId || '∅', recipientId || '∅'), [workspaceId, recipientId]);
  const messages = useDmMessages(workspaceId, recipientId);
  // Read again every 10 s while the thread is in front (never behind another screen).
  useEffect(() => {
    if (!focused || !workspaceId || !recipientId) return undefined;
    const every = setInterval(() => { void qc.invalidateQueries({ queryKey: key }); }, DM_POLL_MS);
    return () => clearInterval(every);
  }, [focused, workspaceId, recipientId, qc, key]);
  // The community ping (realtime, or community/me read again on its 60 s floor) reads the thread again.
  const me = useCommunityMe();
  const lastPing = useRef(me.dataUpdatedAt);
  useEffect(() => {
    if (me.dataUpdatedAt === lastPing.current) return;
    lastPing.current = me.dataUpdatedAt;
    void qc.invalidateQueries({ queryKey: key });
  }, [me.dataUpdatedAt, qc, key]);

  const chat = dmChatKey(workspaceId, recipientId);
  const isOnline = isEffectivelyOnline(useNetworkStatus());
  useEffect(() => startSpaceOutbox(userId), [userId]);
  useEffect(() => setSpaceOutboxOnline(isOnline), [isOnline]);
  const texts = useSpaceOutbox(chat);
  // A sent row leaves the outbox once the thread's read carries it.
  const data = messages.data;
  useEffect(() => { if (data) spaceOutbox.settle(new Set(data.map((m) => m.id))); }, [data]);
  const refused = useRef(onRefused);
  refused.current = onRefused;
  useEffect(() => {
    const hear = (k: string, heard: Heard) => {
      if (k !== chat) return;
      if (heard.kind === 'sent') void qc.invalidateQueries({ queryKey: key });
      else if (heard.kind === 'refused') refused.current(refusalError(heard.refusal));
      else {
        const failure = describeCommunityFailure(heard.err, 'send_message');
        Alert.alert(failure.title, failure.message);
      }
    };
    ears.add(hear);
    return () => { ears.delete(hear); };
  }, [chat, qc, key]);
  const send = useCallback((body: string) => spaceOutbox.add(chat, body), [chat]);
  return { messages, texts, send, chatKey: chat };
}
