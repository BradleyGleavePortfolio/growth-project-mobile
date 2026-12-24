import { useId } from 'react';
/**
 * useCalendar — S-SCHED client Calendar and coach scheduling-settings hooks.
 *
 * Builds on useScheduling.ts (same query-key namespace) so the existing
 * mutations' invalidations keep these lists fresh:
 *   ['scheduling', 'myCoaches']
 *   ['scheduling', 'openSlots', coachId, sessionTypeId, durationMinutes, from]
 *   ['scheduling', 'sessions', 'me', { limit }]
 *   ['scheduling', 'sessions', 'me', 'past']
 *   ['scheduling', 'sessions', 'me', 'ended', statuses]   (coach inbox, U-04-3)
 *   ['scheduling', 'sessionTypes', coachId]            (bookable, active only)
 *   ['scheduling', 'sessionTypes', coachId, 'all']     (owning coach, with archived)
 *   ['scheduling', 'overrides']
 *   ['scheduling', 'bookingOptions']                  (signed-in coach, S-AVAIL-122)
 */
import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  schedulingApi,
  type SchedulingSessionStatus,
  type AvailabilityOverride,
  type BookableCoach,
  type BookingOptions,
  type BookingOptionsView,
  type CoachingSession,
  type CreateAvailabilityOverrideInput,
  type OpenSlotsPayload,
  type SessionType,
  schedulingErrorStatus,
} from '../api/schedulingApi';

const THIRTY_S_MS = 30 * 1000;
const FIVE_MIN_MS = 5 * 60 * 1000;
/** The backend caps an open-slots range at 14 days. */
export const OPEN_SLOTS_RANGE_DAYS = 14;

export function useMyCoaches(enabled = true) {
  return useQuery<BookableCoach[]>({
    queryKey: ['scheduling', 'myCoaches'],
    queryFn: () => schedulingApi.listMyCoaches(),
    enabled,
    staleTime: FIVE_MIN_MS,
  });
}

/** The existing open-slots response is authoritative for the coach's zone. */
export function useSchedulingTimezone(coachId: string | undefined) {
  return useQuery<string>({
    queryKey: ['scheduling', 'timezone', coachId],
    queryFn: async () => {
      const from = new Date();
      const result = await schedulingApi.getOpenSlots(coachId as string, {
        from: from.toISOString(),
        to: new Date(from.getTime() + 24 * 60 * 60 * 1000).toISOString(),
        durationMinutes: 60,
      });
      // Validate before using a server configuration value in Intl.
      new Intl.DateTimeFormat('en-US', { timeZone: result.timezone }).format(from);
      return result.timezone;
    },
    enabled: !!coachId,
    staleTime: FIVE_MIN_MS,
  });
}

const bookableTypes = (coachId: string | undefined) => ({
  queryKey: ['scheduling', 'sessionTypes', coachId],
  queryFn: () => schedulingApi.listSessionTypes(coachId as string),
  enabled: !!coachId,
  staleTime: FIVE_MIN_MS,
});

/** Active appointment types a client may book (the server hides archived ones). */
export function useBookableTypes(coachId: string | undefined) {
  return useQuery<SessionType[]>(bookableTypes(coachId));
}

/** One answer from every coach's list: while one is missing or failed, nobody knows what is on offer. */
const everyList = (lists: UseQueryResult<SessionType[]>[]) => ({
  data: lists.every((q) => q.data) ? lists.flatMap((q) => q.data ?? []) : undefined,
  error: lists.find((q) => q.isError)?.error ?? null,
  isError: lists.some((q) => q.isError),
  isLoading: lists.some((q) => q.isLoading),
  isFetching: lists.some((q) => q.isFetching),
  /** When the oldest of the lists was read. */
  readAt: Math.min(...lists.map((q) => q.dataUpdatedAt)),
  /** Joins a read that still runs. */
  refetch: () => Promise.all(lists.map((q) => q.refetch({ cancelRefetch: false }))),
});

/**
 * useBookableTypes for each coach named, from the same saved lists (a client may have a head coach and a sub-coach).
 * Read again at each opening: a coach opens the first types while the client waits for them.
 */
export function useBookableTypesOf(coachIds: readonly string[]) {
  return useQueries({ queries: coachIds.map((id) => ({ ...bookableTypes(id), refetchOnMount: 'always' as const })), combine: everyList });
}

/** Every appointment type of the signed-in coach, archived ones included. */
export function useCoachAppointmentTypes(coachId: string | undefined) {
  return useQuery<SessionType[]>({
    queryKey: ['scheduling', 'sessionTypes', coachId, 'all'],
    queryFn: () => schedulingApi.listSessionTypes(coachId as string, { includeArchived: true }),
    enabled: !!coachId,
    staleTime: THIRTY_S_MS,
  });
}

/**
 * Open slots for one appointment type over the next 14 days (from now). The
 * server sizes them to the type and honours type-scoped hours. The `from`
 * key is rounded to the minute so re-renders do not refetch.
 */
export function useOpenSlots(
  coachId: string | undefined,
  type: Pick<SessionType, 'id' | 'duration_minutes'> | null | undefined,
  fromIso: string,
) {
  const sessionTypeId = type?.id;
  const durationMinutes = type?.duration_minutes;
  return useQuery<OpenSlotsPayload>({
    queryKey: ['scheduling', 'openSlots', coachId, sessionTypeId, durationMinutes, fromIso],
    queryFn: () => {
      const from = new Date(fromIso);
      const to = new Date(from.getTime() + OPEN_SLOTS_RANGE_DAYS * 24 * 60 * 60 * 1000);
      return schedulingApi.getOpenSlots(coachId as string, {
        from: from.toISOString(),
        to: to.toISOString(),
        durationMinutes: durationMinutes as number,
        sessionTypeId,
      });
    },
    enabled: !!coachId && !!durationMinutes,
    staleTime: THIRTY_S_MS,
    refetchOnMount: 'always',
    refetchInterval: THIRTY_S_MS,
  });
}

export function useMySessions(limit = 50, enabled = true) {
  return useQuery<CoachingSession[]>({
    queryKey: ['scheduling', 'sessions', 'me', { limit }],
    queryFn: () => schedulingApi.listMySessions(limit),
    enabled,
    staleTime: THIRTY_S_MS,
    refetchOnMount: 'always',
    refetchInterval: THIRTY_S_MS,
  });
}

export const PAST_SESSIONS_PAGE = 20;

/** Keyset cursor: the last row's start time and id (ties break on id). */
export interface SessionCursor {
  start_at: string;
  id: string;
}

function lastCursor(page: CoachingSession[], size: number): SessionCursor | undefined {
  if (page.length < size) return undefined;
  const last = page[page.length - 1];
  return last ? { start_at: last.start_at, id: last.id } : undefined;
}

/**
 * Ended sessions, newest first. Pages on (start_at, id) so sessions that
 * share a start time are neither skipped nor repeated (S-SCHED-3, B-634-4).
 */
export function usePastSessions(enabled = true) {
  return useInfiniteQuery<CoachingSession[], Error, InfiniteData<CoachingSession[]>, readonly unknown[], SessionCursor | null>({
    queryKey: ['scheduling', 'sessions', 'me', 'past'],
    queryFn: ({ pageParam }) =>
      schedulingApi.listMySessions(PAST_SESSIONS_PAGE, {
        scope: 'past',
        before: pageParam?.start_at,
        beforeId: pageParam?.id,
      }),
    initialPageParam: null,
    getNextPageParam: (last) => lastCursor(last, PAST_SESSIONS_PAGE),
    enabled,
    staleTime: FIVE_MIN_MS,
  });
}

export const COACH_INBOX_PAGE = 50;

/**
 * Upcoming sessions in the given statuses, soonest first, filtered and paged
 * by the server (S-SCHED-3 C-325-3): the coach inbox asks for requests, the
 * agenda for confirmed sessions, so neither is cut off by a fixed list size.
 */
export function useUpcomingSessionsByStatus(
  statuses: readonly SchedulingSessionStatus[],
  enabled = true,
) {
  return useInfiniteQuery<CoachingSession[], Error, InfiniteData<CoachingSession[]>, readonly unknown[], SessionCursor | null>({
    queryKey: ['scheduling', 'sessions', 'me', 'upcoming', statuses.join(',')],
    queryFn: ({ pageParam }) =>
      schedulingApi.listMySessions(COACH_INBOX_PAGE, {
        status: statuses,
        after: pageParam?.start_at,
        afterId: pageParam?.id,
      }),
    initialPageParam: null,
    getNextPageParam: (last) => lastCursor(last, COACH_INBOX_PAGE),
    enabled,
    staleTime: THIRTY_S_MS,
    refetchOnMount: 'always',
    refetchInterval: THIRTY_S_MS,
  });
}

/**
 * Ended sessions in the given statuses, newest first (U-04-3): the coach inbox
 * asks for ended sessions still marked confirmed, so the coach can record
 * whether each one happened. Pages on (start_at, id) like usePastSessions.
 */
export function useEndedSessionsByStatus(
  statuses: readonly SchedulingSessionStatus[],
  enabled = true,
) {
  return useInfiniteQuery<CoachingSession[], Error, InfiniteData<CoachingSession[]>, readonly unknown[], SessionCursor | null>({
    queryKey: ['scheduling', 'sessions', 'me', 'ended', statuses.join(',')],
    queryFn: ({ pageParam }) =>
      schedulingApi.listMySessions(PAST_SESSIONS_PAGE, {
        scope: 'past',
        status: statuses,
        before: pageParam?.start_at,
        beforeId: pageParam?.id,
      }),
    initialPageParam: null,
    getNextPageParam: (last) => lastCursor(last, PAST_SESSIONS_PAGE),
    enabled,
    staleTime: THIRTY_S_MS,
    refetchOnMount: 'always',
    refetchInterval: THIRTY_S_MS,
  });
}

export function useMyAvailabilityOverrides(fromDate: string, toDate: string) {
  return useQuery<AvailabilityOverride[]>({
    queryKey: ['scheduling', 'overrides', fromDate, toDate],
    queryFn: () => schedulingApi.listMyAvailabilityOverrides({ from: fromDate, to: toDate }),
    enabled: !!fromDate && !!toDate,
    staleTime: THIRTY_S_MS,
  });
}

export function useCreateAvailabilityOverride() {
  const qc = useQueryClient();
  return useMutation<AvailabilityOverride, Error, CreateAvailabilityOverrideInput>({
    mutationFn: (input) => schedulingApi.createAvailabilityOverride(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'overrides'] });
      qc.invalidateQueries({ queryKey: ['scheduling', 'openSlots'] });
    },
  });
}

export function useDeleteAvailabilityOverride() {
  const qc = useQueryClient();
  return useMutation<void, Error, { id: string }>({
    mutationFn: ({ id }) => schedulingApi.deleteAvailabilityOverride(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'overrides'] });
      qc.invalidateQueries({ queryKey: ['scheduling', 'openSlots'] });
    },
  });
}

/**
 * True when the booking options endpoint is not offered to this account: a
 * backend without the route (bare 404, feature not deployed) or a non-coach
 * (403). The Settings entry is hidden in both cases.
 */
export function bookingOptionsUnavailable(err: unknown): boolean {
  const status = schedulingErrorStatus(err);
  return status === 404 || status === 403;
}

/** The signed-in coach's booking options (S-AVAIL-122). */
export function useBookingOptions(enabled = true) {
  return useQuery<BookingOptionsView>({
    queryKey: ['scheduling', 'bookingOptions'],
    queryFn: () => schedulingApi.getMyBookingOptions(),
    enabled,
    staleTime: FIVE_MIN_MS,
    retry: (count, err) => !bookingOptionsUnavailable(err) && count < 2,
  });
}

export function useUpdateBookingOptions() {
  const qc = useQueryClient();
  const own = useId();
  return useMutation<BookingOptionsView, Error, Partial<BookingOptions>>({
    mutationFn: (input) => schedulingApi.updateMyBookingOptions(input),
    // One save after the other: two answers that cross would leave the older numbers on the page.
    scope: { id: `bookingOptions${own}` },
    onSuccess: (saved) => {
      // A read that the server took before the save (Your hours asks again on the way back) would bring the old numbers back.
      void qc.cancelQueries({ queryKey: ['scheduling', 'bookingOptions'] });
      qc.setQueryData(['scheduling', 'bookingOptions'], saved);
      qc.invalidateQueries({ queryKey: ['scheduling', 'openSlots'] });
    },
  });
}
