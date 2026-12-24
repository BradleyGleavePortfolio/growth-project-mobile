/**
 * FR-880R2 (owner 10-23 "Dissapear"; Sol B2): is the client's coaching chat closed? One answer for every client place
 * that lists the coach or opens the chat: the Messages list with messaging_core_v2 off, Community Home and the drawer
 * (SpaceTree), and Home's "Message {coach}".
 *
 * Closed when I blocked my coach (the block cache, at once), a send this session was refused as closed, or the thread
 * read answers with `x-conversation-closed` (b#1141 CONTRACT 6370968268: either person blocks, any messaging version).
 * No answer yet counts as open, and a failed read keeps the last answer. Block and unblock read it again (blockSync).
 * A read that says open ends a refusal from before it was asked for, never a later one (BLOCK-MY-COACH-M-2).
 *
 * FR-880R3 (Sol B1, agent 174): the gate loads the block list saved on this phone itself (useBlockedUsersHydration,
 * local only), so a cold Home or Community never shows a coach I blocked when the thread read fails. `known` waits
 * for that saved list as well as the read.
 */
import { useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore, blockListOwner } from '../store/blockedUsersStore';
import { messagesModerationApi } from '../api/messagesApi';
import { useBlockedUsersHydration } from './useBlockedUsersHydration';
import { useCurrentUser } from './useCurrentUser';
import { readUserCacheSync } from '../lib/userCache';
import { closedByHeader, closedRefusals } from '../components/messaging/closedRefusal';

export const COACH_CHAT_KEY = ['messaging', 'coach-chat-closed'] as const;

/** The client's own coaching thread read (GET /messages, one message): true when the server says it is closed. */
export async function readCoachChatClosed(): Promise<boolean> {
  return closedByHeader(await api.get('/messages?limit=1'));
}

export function useCoachChatClosed(coachId: string | null | undefined): { closed: boolean; known: boolean } {
  const currentUser = useCurrentUser();
  const uid = (readUserCacheSync() ?? currentUser)?.id; // the saved user at once, as RomanCrisisActions reads it
  useBlockedUsersHydration(coachId ? uid : null, { fetchServer: false }); // the saved list; the server list is the DM screens' job
  const saved = useBlockedUsersStore((s) => !uid || (s.hydrated && s.userId === uid));
  const mine = useBlockedUsersStore((s) => !!coachId && s.blocked.some((b) => b.id === coachId));
  const refused = useSyncExternalStore(closedRefusals.subscribe, () => closedRefusals.has(coachId));
  const q = useQuery({
    queryKey: [...COACH_CHAT_KEY, coachId ?? ''],
    enabled: !!coachId,
    staleTime: 0,
    refetchInterval: 30_000,
    retry: false, // a failed read settles at once and keeps the last answer; the next 30 s read tries again
    meta: { persist: false }, // never an answer saved to the phone on an earlier visit
    queryFn: async () => {
      const at = closedRefusals.next();
      const closed = await readCoachChatClosed();
      if (!closed) closedRefusals.clear(coachId, at);
      // LO CURE F1: the server says open and my own list still has the coach (lifted on another phone): read the list again
      const mineNow = () => useBlockedUsersStore.getState().blocked.find((b) => b.id === coachId);
      const before = mineNow();
      if (!closed && before) {
        const owner = blockListOwner();
        messagesModerationApi.listBlocked()
          .then(({ blocked }) => (mineNow() === before ? useBlockedUsersStore.getState().addFromServer(blocked, { replace: true, owner }) : undefined))
          .catch(() => undefined);
      }
      return closed;
    },
  }, queryClient); // the app's one client (also outside a provider), so blockSync reads it again on block and unblock
  if (!coachId) return { closed: false, known: true };
  return { closed: mine || refused || q.data === true, known: mine || refused || (saved && (q.data !== undefined || q.isError)) };
}
