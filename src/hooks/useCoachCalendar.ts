/**
 * COACH-WEEK-M: one week of the signed-in coach's calendar (GET /scheduling/coach/calendar), Monday to Monday of the
 * phone's clock. The key begins as every list of sessions does, so each answer, link, cancel and outcome of
 * useScheduling.ts reads the week again by itself. In a file of its own: tests replace useCalendar.ts whole.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { schedulingApi, schedulingErrorStatus, type CoachCalendar, type CoachingSession, type SchedulingSessionStatus } from '../api/schedulingApi';

const KEY = ['scheduling', 'sessions', 'me', 'calendar'] as const;

/** A server without the route (404) or an account that is not a coach (403): this page is not for them. */
export function calendarUnavailable(err: unknown): boolean {
  const status = schedulingErrorStatus(err);
  return status === 404 || status === 403;
}

/** `on` false: nothing is read, and nothing about the read is kept on the phone. */
export function useCoachCalendar(monday: Date, on: boolean) {
  const from = monday.toISOString();
  const to = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7).toISOString();
  return useQuery<CoachCalendar>({
    queryKey: [...KEY, from, to],
    queryFn: () => schedulingApi.getCoachCalendar(from, to),
    enabled: on,
    staleTime: 30_000,
    refetchOnMount: 'always',
    refetchInterval: 60_000,
    retry: (failures, err) => !calendarUnavailable(err) && failures < 2,
    meta: { persist: on },
  });
}

/** Writes the outcome the server just took into the week in hand that holds the session: row, ring and numbers follow at once. */
export function useMarkInWeeks() {
  const qc = useQueryClient();
  return (id: string, status: SchedulingSessionStatus) => qc.setQueriesData<CoachCalendar>({ queryKey: KEY },
    (week) => (week?.sessions.some((s) => s.id === id) ? { ...week, sessions: week.sessions.map((s) => (s.id === id ? { ...s, status } : s)) } : undefined));
}

/** The same for a session the coach has moved: it leaves the week in hand it stood in and stands in the one that holds its new start. */
export function useMoveInWeeks() {
  const qc = useQueryClient();
  return (moved: CoachingSession) => moved.id === 'nobody' && qc.setQueriesData<CoachCalendar>({ queryKey: KEY }, (week) => {
    if (!week) return undefined;
    const rest = week.sessions.filter((s) => s.id !== moved.id);
    const start = Date.parse(moved.start_at);
    if (start >= Date.parse(week.from) && start < Date.parse(week.to)) return { ...week, sessions: [...rest, moved] };
    return rest.length < week.sessions.length ? { ...week, sessions: rest } : undefined;
  });
}
