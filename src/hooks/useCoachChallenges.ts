/**
 * useCoachChallenges (COACH-CHALLENGE-START-M): a coach's own challenges, over coachChallengesApi. After a start, a change or
 * an end, also a failed one (the server may have taken it), the client's list, the chats with their cards and the coach's
 * own reads are asked again when they are next looked at.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { coachChallengesApi, type ChallengeFields, type StartFields } from '../api/coachChallengesApi';
import type { CoachCohort } from '../api/coachCommunityApi';
import { communityChallengesApi } from '../api/communityChallengesApi';
import { featureFlags } from '../config/featureFlags';
import { coachCommunityKeys, useRefetchOnReconnect } from './useCoachCommunity';

export const coachChallengeKeys = {
  all: [...coachCommunityKeys.all, 'challenges'] as const,
  one: (id: string) => [...coachChallengeKeys.all, id] as const,
};

/** One challenge, read anew on every opening: a form never fills itself from yesterday's answer. */
export function useCoachChallenge(id: string | undefined) {
  const q = useQuery({
    queryKey: coachChallengeKeys.one(id ?? '∅'),
    queryFn: () => coachChallengesApi.read(id as string),
    enabled: id !== undefined,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  useRefetchOnReconnect(q.refetch, id !== undefined && q.isError);
  return q;
}

/** The server's switch for challenges is off. Known only from a refused write, and only until the app is opened anew. */
const SWITCHED_OFF = ['challenges-switched-off'] as const;

/**
 * Where the coach can start a challenge, and see those that stand: null while the app's switch is off, without a space of a
 * kind that has a chat, and on a server from before CHALLENGE-LIFE-BE, which cannot end one or count who joined. No answer
 * says that by name; the spaces' `notify_mode` came with the same release (CHALLENGE-LIST-BE), so it stands for it.
 * Null too once the server refused a start because its own switch is off: no read says that before (SWITCHED_OFF).
 */
export function useChallengesPlace(spaces: readonly CoachCohort[] | undefined): string | null {
  const off = useQuery({ queryKey: SWITCHED_OFF, queryFn: () => false, enabled: false, staleTime: Infinity, gcTime: Infinity, meta: { persist: false } }).data;
  const space = featureFlags.communityChallenges && !off ? spaces?.find((c) => c.kind !== 'section' && typeof c.workspace_id === 'string' && 'notify_mode' in c) : undefined;
  return space ? String(space.workspace_id) : null;
}

/** Those that run or are still to start, and those that are over, for the Home's third tab. Nothing is asked without a place. */
export function useCoachChallengeList(workspaceId: string | null) {
  const read = (status: 'active' | 'completed') => ({
    queryKey: [...coachChallengeKeys.all, 'list', workspaceId ?? '∅', status] as const,
    queryFn: () => coachChallengesApi.list(workspaceId as string, status),
    enabled: workspaceId !== null,
  });
  const active = useQuery(read('active'));
  const over = useQuery(read('completed'));
  return {
    challenges: [...(active.data ?? []), ...(over.data ?? [])],
    /** Nothing is asked without a place: `refetch` would ask all the same. */
    readAgain: () => (workspaceId === null ? Promise.resolve([]) : Promise.all([active.refetch(), over.refetch()])),
  };
}

/** The board as the community's coach reads it: those who agreed to be shown, the best first, 50 at a time. */
export function useCoachChallengeBoard(id: string, on: boolean) {
  return useInfiniteQuery({
    queryKey: [...coachChallengeKeys.one(id), 'board'],
    queryFn: ({ pageParam }) => communityChallengesApi.getLeaderboard(id, { limit: 50, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: on,
    staleTime: 0, // read anew on every opening, as the challenge above it: the two never say different numbers
    refetchOnMount: 'always',
    meta: { persist: false }, // names of other people: never in the phone's store (queryClient.ts)
  });
}

function useReadChallengesAgain() {
  const qc = useQueryClient();
  return () => {
    for (const queryKey of [coachChallengeKeys.all, ['community', 'challenges'], ['community', 'space-chat']]) void qc.invalidateQueries({ queryKey });
  };
}

export function useStartChallenge() {
  const qc = useQueryClient();
  return useMutation({
    /** `again`: this very challenge was sent before and no answer came, so the phone looks whether it stands. Answers its id. */
    mutationFn: async ({ workspaceId, body, key, again }: { workspaceId: string; body: StartFields; key: string; again: boolean }) =>
      (again ? await coachChallengesApi.standing(workspaceId, body) : null) ?? coachChallengesApi.start(workspaceId, body, key),
    onError: (err) => {
      if ((err as { response?: { data?: { error?: unknown } } }).response?.data?.error === 'community.disabled') qc.setQueryData(SWITCHED_OFF, true);
    },
    onSettled: useReadChallengesAgain(),
  });
}

export function useChangeChallenge(id: string) {
  return useMutation({ mutationFn: (body: Partial<ChallengeFields>) => coachChallengesApi.change(id, body), onSettled: useReadChallengesAgain() });
}

export function useEndChallenge(id: string) {
  const onSettled = useReadChallengesAgain();
  return {
    end: useMutation({ mutationFn: () => coachChallengesApi.end(id), onSettled }),
    remove: useMutation({ mutationFn: () => coachChallengesApi.remove(id), onSettled }),
  };
}
