/**
 * NAMES-OPT-IN (the owner, 12-30: "if they opt in + agree to show their name"): a client's one yes or no to showing the
 * full name to their coach's other clients. The answer is the server's (GET /community/me full_name_choice), so it is the
 * same on every phone; null while there is nothing to choose, or the server is older. A save belongs to the app and not to
 * the page it began on: it goes on when that page closes, two go one after the other, and every page sees it.
 */
import { useCallback, useRef } from 'react';
import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { communityApi, type CommunityMeResponse, type FullNameChoice } from '../api/communityApi';
import { communityKeys, useCommunityMe } from './useCommunity';

/** The save waits this long at most, and so does the one look at the server after a save that failed. */
export const FULL_NAME_WAIT_MS = 10_000;
const SAVES = ['community', 'full-name-save'] as const; // written out: nothing of useCommunity is read while this file loads
type Answer = { show: boolean; mark: string };

export interface FullNameChoiceState {
  choice: FullNameChoice | null;
  /** When the server said so, and how to ask it again. */
  readAt: number;
  reread: () => Promise<unknown>;
  /** Where the switch stands: at once, before the server has answered. */
  on: boolean;
  /** A save is on its way, from this page or another. */
  saving: boolean;
  /** The last save did not reach the server, and something else stands there. */
  failed: boolean;
  /** True once the server has the answer. A second save from the same page while one is on its way does nothing. */
  save: (show: boolean) => Promise<boolean>;
}

export function useFullNameChoice(): FullNameChoiceState {
  const qc = useQueryClient();
  const me = useCommunityMe();
  const choice = me.data?.full_name_choice ?? null;
  const mark = choice?.mark;
  const busy = useRef(false);

  // A read that left before the server had the answer would put the old one back.
  const dropReads = () => qc.cancelQueries({ queryKey: communityKeys.me() });
  const { mutateAsync } = useMutation({
    mutationKey: SAVES,
    scope: { id: SAVES.join() },
    networkMode: 'always',
    mutationFn: async ({ show, mark: of }: Answer): Promise<FullNameChoice> => {
      try {
        return await communityApi.setFullName(show, of, FULL_NAME_WAIT_MS);
      } catch (failure) {
        // The save may have arrived and only its answer been lost: the server says what stands.
        await dropReads();
        const now = (await qc.fetchQuery({
          queryKey: communityKeys.me(), queryFn: () => communityApi.getMe(FULL_NAME_WAIT_MS), staleTime: 0, retry: false, networkMode: 'always',
        })).full_name_choice;
        if (now?.asked && now.on === show && now.mark === of) return now;
        throw failure;
      }
    },
    onSuccess: async (saved) => {
      await dropReads();
      qc.setQueryData<CommunityMeResponse>(communityKeys.me(), (old) => (old ? { ...old, full_name_choice: saved } : old));
      // The names on the pages already read (member lists, messages, posts) are read again.
      void qc.invalidateQueries({ queryKey: communityKeys.all, predicate: (q) => q.queryKey[1] !== 'me' });
    },
  });
  const saves = useMutationState({
    filters: { mutationKey: SAVES },
    select: (m) => ({ status: m.state.status, show: (m.state.variables as Answer | undefined)?.show }),
  });
  const last = saves[saves.length - 1];
  const saving = saves.some((s) => s.status === 'pending');

  const save = useCallback(async (show: boolean): Promise<boolean> => {
    if (busy.current || !mark) return false;
    busy.current = true;
    const taken = await mutateAsync({ show, mark }).then(() => true, () => false);
    busy.current = false;
    return taken;
  }, [mark, mutateAsync]);

  const stands = choice?.on ?? false;
  return {
    choice, readAt: me.dataUpdatedAt, reread: me.refetch, on: (saving ? last?.show : undefined) ?? stands, saving,
    failed: last?.status === 'error' && last.show !== stands, save,
  };
}
