/**
 * COACH-COMMUNITY-ACTIVITY-M: the Activity feed's queries (communityActivityApi, COMMUNITY-ACTIVITY-BE).
 * - One infinite query per filter, never saved to the phone (meta persist false), so a restart or another account
 *   never shows rows from before a block, a ban or a sign-out; it reads again when the phone comes back online.
 * - Mark all as read clears every dot and the count in every cached filter at once, puts them back if the server
 *   refuses, and reads again either way.
 */
import { useEffect, useRef } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { communityActivityApi, type ActivityFilter, type ActivityPage } from '../api/communityActivityApi';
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

export function useActivityFeed(filter: ActivityFilter) {
  const q = useInfiniteQuery({
    queryKey: activityKeys.feed(filter),
    queryFn: ({ pageParam }) => communityActivityApi.listActivity({ filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: ActivityPage) => last.next_cursor ?? undefined,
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
