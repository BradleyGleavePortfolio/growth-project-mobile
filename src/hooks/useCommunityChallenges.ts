/**
 * The challenges this person can see in one community, a page at a time (GET /community/workspaces/:id/challenges).
 * One read for two places: the list (CommunityChallengesScreen) and whether Community Home has a tab for it.
 * CHALLENGES-TAB-M: with it the person's own progress in each (useMyChallenges), and the two things done with a challenge
 * away from its own page, joining it and logging (useChallengeWrites).
 */
import { useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueries, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import {
  CHALLENGES_PAGE_LIMIT,
  communityChallengesApi,
  type CommunityChallenge,
  type CommunityChallengeDetail,
  type CommunityChallengeListPage,
  type CommunityChallengeParticipation,
} from '../api/communityChallengesApi';
import { describeCommunityFailure } from '../api/communityErrors';
import { featureFlags } from '../config/featureFlags';

const LISTS = ['community', 'challenges'] as const;
/** The read of one challenge, the same as its own page's (CommunityChallengeDetailScreen). */
const one = (id: string) => ['community', 'challenge', id] as const;

/** `on` false: nothing is asked; true again, a list that is no longer fresh is. */
export function useCommunityChallenges(workspaceId: string | null, on = true) {
  return useInfiniteQuery({
    // The page limit is part of the key so a different page size is a distinct
    // cache entry; the cursor is threaded through pageParam under one key.
    queryKey: [...LISTS, workspaceId ?? '∅', CHALLENGES_PAGE_LIMIT],
    queryFn: ({ pageParam }) => {
      // Enabled only when workspaceId is non-null, so this guard is unreachable
      // at runtime; it narrows `string | null` -> `string` without a cast.
      if (!workspaceId) throw new Error('workspaceId is required');
      return communityChallengesApi.listChallenges(workspaceId, {
        limit: CHALLENGES_PAGE_LIMIT,
        ...(pageParam ? { cursor: pageParam } : {}),
      });
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: on && !!workspaceId && featureFlags.communityChallenges,
  });
}

/** A challenge with the person's own progress; `mine` null: not joined; undefined: not known, so nothing is said of it. */
export interface MyChallenge { challenge: CommunityChallenge; mine: CommunityChallengeParticipation | null | undefined }
/** So many challenges are asked for by themselves at most. */
const ASK_AT_MOST = 5;

/** The list says each one's progress; an older server does not, and then the first five are asked. `asking`: on their way;
 *  `askAgain`: once more, with the list. `allOrNone`: with more than five nobody is asked, so no card says less than another. */
export function useMyChallenges(list: readonly CommunityChallenge[], allOrNone = false): { rows: MyChallenge[]; asking: boolean; askAgain: () => Promise<unknown> } {
  const unsaid = list.filter((c) => c.my_participation === undefined);
  const unknown = allOrNone && unsaid.length > ASK_AT_MOST ? [] : unsaid.slice(0, ASK_AT_MOST);
  const asked = useQueries({
    queries: unknown.map((c) => ({ queryKey: one(c.id), queryFn: () => communityChallengesApi.getChallenge(c.id) })),
  });
  const rows = list.map((challenge): MyChallenge => ({
    challenge,
    mine: challenge.my_participation === undefined ? asked[unknown.indexOf(challenge)]?.data?.participation : challenge.my_participation,
  }));
  return { rows, asking: asked.some((q) => q.isLoading), askAgain: () => Promise.all(asked.map((q) => q.refetch({ cancelRefetch: false }))) };
}

/** Joining and logging. The server's answer shows at once in both reads, which are then asked again. */
export function useChallengeWrites() {
  const qc = useQueryClient();
  const [problem, setProblem] = useState<{ id: string; words: string } | null>(null);
  const keep = (mine: CommunityChallengeParticipation, id: string) => {
    qc.setQueryData<CommunityChallengeDetail>(one(id), (was) => was && { ...was, participation: mine });
    qc.setQueriesData<InfiniteData<CommunityChallengeListPage>>({ queryKey: LISTS }, (was) => was && {
      ...was,
      pages: was.pages.map((p) => ({ ...p, challenges: p.challenges.map((c) => (c.id === id ? { ...c, my_participation: mine } : c)) })),
    });
  };
  const readAgain = (id: string) => [one(id), LISTS].forEach((queryKey) => void qc.invalidateQueries({ queryKey }));
  const joining = useRef(false); // two taps in one draw are one join
  const join = useMutation({
    mutationFn: (id: string) => communityChallengesApi.join(id),
    onMutate: () => setProblem(null),
    onSuccess: keep,
    onError: (err, id) => setProblem({ id, words: describeCommunityFailure(err, 'challenge_action').message }),
    onSettled: (_mine, _err, id) => { joining.current = false; readAgain(id); },
  });
  const log = useMutation({
    mutationFn: ({ id, value, correct }: { id: string; value: number; correct?: true }) => (
      correct ? communityChallengesApi.updateProgress(id, value, correct) : communityChallengesApi.updateProgress(id, value)),
    onSuccess: (mine, { id }) => keep(mine, id),
    onSettled: (_mine, _err, { id }) => readAgain(id),
  });
  return {
    join: (id: string) => {
      if (joining.current) return;
      joining.current = true;
      join.mutate(id);
    },
    joining: join.isPending,
    /** Of which challenge the last join did not go through, and why. A log that fails is told by its sheet: `log` rejects. */
    problem,
    forget: () => setProblem(null),
    log: async (id: string, value: number, correct?: true) => ({ completed: (await log.mutateAsync({ id, value, correct })).completed }),
    logging: log.isPending,
  };
}
