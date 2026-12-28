/**
 * COACH-COMMUNITY-ACTIVITY-M: the Activity feed's queries (communityActivityApi, COMMUNITY-ACTIVITY-BE).
 * - One infinite query per filter, never saved to the phone (meta persist false), so a restart or another account
 *   never shows rows from before a block, a ban or a sign-out; it reads again when the phone comes back online.
 * - Mark all as read clears every dot and the count in every cached filter at once, puts them back if the server
 *   refuses, and reads again either way.
 * - One rule for the coach's Home and the client's (useReadAgain; FIX-CCAM-1, LS-B1, ruling 7361380502; mobile#1308
 *   round 1): the Activity is read again, the rows and the number beside the tab, when the community's own count has moved,
 *   up or down, when its page is back in front, and when the app is; one read for each cause, none while another page is in
 *   front, no timer. So a mention counts while the page stands open, and a space read in its chat loses its dots and its
 *   count with no pull. The space chat's read mark reads it again too when it settles (useSpaceChat markRead), for a Back
 *   pressed while that mark is still on its way.
 */
import { useEffect, useRef } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { communityActivityApi, type ActivityFilter, type ActivityPage } from '../api/communityActivityApi';
import { useReadAgain } from '../screens/community/coachHomeList';
import { useCommunityMe } from './useCommunity';
import { isEffectivelyOnline, useNetworkStatus } from './useNetworkStatus';

export const activityKeys = {
  all: ['community', 'activity'] as const,
  feed: (filter: ActivityFilter) => [...activityKeys.all, filter] as const,
};

/** React Native has no browser online event: read once more when the phone comes back online (useCoachCommunity's rule). */
function useRefetchOnReconnect(refetch: (o: { cancelRefetch: boolean }) => unknown): void {
  const online = isEffectivelyOnline(useNetworkStatus());
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) void refetch({ cancelRefetch: false });
    wasOnline.current = online;
  }, [online, refetch]);
}

/** The hooks of one page each hear of the same cause in the same moment: the first asks for all of them. */
const asked = new WeakSet<QueryClient>();

/**
 * Reads every Activity query again for one cause. A read already on its way was asked before the cause, and the end of the
 * list, reached meanwhile, stops a read for the next page alone: after either the list is read once more (LS C1).
 */
function readAgain(qc: QueryClient): void {
  if (asked.has(qc)) return;
  asked.add(qc);
  void Promise.resolve().then(() => asked.delete(qc));
  void qc.invalidateQueries({ queryKey: activityKeys.all, refetchType: 'none' });
  qc.getQueryCache().findAll({ queryKey: activityKeys.all, type: 'active' }).forEach(async (q) => {
    const read = () => qc.refetchQueries({ queryKey: q.queryKey, exact: true, type: 'active' }, { cancelRefetch: false });
    const older = q.state.fetchStatus !== 'idle';
    await read();
    if (older || q.state.fetchMeta?.fetchMore) await read();
  });
}

/** Reads the Activity again by the rule above. The count is the one each Home asks for: only listened to here. */
function useActivityReadAgain(): void {
  const qc = useQueryClient();
  const again = () => readAgain(qc);
  useReadAgain(useCommunityMe(false).data?.unread?.cohort_messages, again, again);
}

export function useActivityFeed(filter: ActivityFilter) {
  useActivityReadAgain();
  const q = useInfiniteQuery({
    queryKey: activityKeys.feed(filter),
    queryFn: ({ pageParam }) => communityActivityApi.listActivity({ filter, before: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: ActivityPage) => last.next_before ?? undefined,
    staleTime: 30_000,
    meta: { persist: false },
  });
  useRefetchOnReconnect(q.refetch);
  return q;
}

export function useMarkActivityRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => communityActivityApi.markAllRead(),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: activityKeys.all });
      const before = qc.getQueriesData<InfiniteData<ActivityPage>>({ queryKey: activityKeys.all });
      qc.setQueriesData<InfiniteData<ActivityPage>>({ queryKey: activityKeys.all }, (old) => old && {
        ...old,
        pages: old.pages.map((p) => ({ ...p, unread_count: 0, items: p.items.map((i) => (i.unread ? { ...i, unread: false } : i)) })),
      });
      return { before };
    },
    onError: (_err, _vars, ctx) => {
      for (const [key, data] of ctx?.before ?? []) qc.setQueryData(key, data);
    },
    // The re-read is not returned: react-query waits for a promise returned here before it ends the mark, so a slow or
    // hanging re-read would hold the error tick and keep Mark all as read pending.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: activityKeys.all });
    },
  });
}
