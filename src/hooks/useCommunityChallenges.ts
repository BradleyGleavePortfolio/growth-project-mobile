/**
 * The challenges this person can see in one community, a page at a time (GET /community/workspaces/:id/challenges).
 * One read for two places: the list (CommunityChallengesScreen) and whether Community Home has a tab for it.
 */
import { useInfiniteQuery } from '@tanstack/react-query';
import { CHALLENGES_PAGE_LIMIT, communityChallengesApi } from '../api/communityChallengesApi';
import { featureFlags } from '../config/featureFlags';

/** `on` false: nothing is asked; true again, a list that is no longer fresh is. */
export function useCommunityChallenges(workspaceId: string | null, on = true) {
  return useInfiniteQuery({
    // The page limit is part of the key so a different page size is a distinct
    // cache entry; the cursor is threaded through pageParam under one key.
    queryKey: ['community', 'challenges', workspaceId ?? '∅', CHALLENGES_PAGE_LIMIT],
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
