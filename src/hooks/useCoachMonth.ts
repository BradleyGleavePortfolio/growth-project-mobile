/**
 * COACH-MONTH-M: one month of the signed-in coach's calendar (GET /scheduling/coach/calendar/month), in the whole weeks
 * its grid shows. Its key lies under the one of the week, so all that has the week read again does it for the month too,
 * and an outcome is written into both. The months beside the shown one are read ahead: a turn does not wait.
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { schedulingApi } from '../api/schedulingApi';
import { FURTHEST, gridOf, monthAt, monthsFrom } from '../screens/coach/calendar/calendarMonth';
import { dayAt } from '../screens/coach/calendar/calendarWeek';
import { KEY, calendarUnavailable } from './useCoachCalendar';

function monthRead(first: Date) {
  const grid = gridOf(first);
  const [from, to] = [grid[0], dayAt(grid[grid.length - 1], 1)].map((d) => d.toISOString());
  return {
    queryKey: [...KEY, 'month', from, to],
    queryFn: () => schedulingApi.getCoachMonth(from, to),
    staleTime: 30_000,
    // On the phone stay the months the tab reads when it opens, not every one that was turned to.
    meta: { persist: Math.abs(monthsFrom(new Date(), first)) < 2 },
  };
}

/** `on`: the tab stands and is in view. While it is not, nothing is asked; what changed meanwhile is read when it stands again. */
export function useCoachMonth(first: Date, on: boolean) {
  const qc = useQueryClient();
  const [gone, setGone] = useState(false);
  const [failed, setFailed] = useState<{ month: number; error: unknown } | null>(null);
  const month = +first;
  const { data, error, isError, isFetching, refetch, dataUpdatedAt } = useQuery({
    ...monthRead(first), enabled: on && !gone, refetchInterval: 60_000,
    retry: (failures, err) => !calendarUnavailable(err) && failures < 2,
  });
  // What a read said before the tab stood, or before the app was closed, counts for nothing: the tab reads again when it stands.
  if (on && !gone && calendarUnavailable(error)) setGone(true); // for as long as the page lives
  // As in useShownWeek: a read that starts again without a month in hand forgets why the last one failed.
  if (on && isError && !data && failed?.error !== error) setFailed({ month, error });
  const there = !!data;
  useEffect(() => {
    if (!on || !there) return;
    for (const next of [-1, 1].map((by) => monthAt(new Date(month), by))) {
      if (Math.abs(monthsFrom(new Date(), next)) <= FURTHEST) void qc.prefetchQuery(monthRead(next));
    }
  }, [on, there, month, qc]);
  return { gone, data, error, isError, isFetching, refetch, readAt: dataUpdatedAt, failure: !data && failed?.month === month ? failed.error : null };
}
