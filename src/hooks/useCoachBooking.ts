/**
 * COACH-BOOK-M: a coach books a client. The look (what stands on the dates) and the press (books them). In a file of its
 * own: tests replace useCalendar.ts whole.
 */
import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { schedulingApi, schedulingErrorCode, schedulingErrorStatus, type BookedSessions, type BookingDates, type BookingDatesQuery, type BookSessionsInput } from '../api/schedulingApi';
import { bookingOutcomeUncertain } from '../calendar/schedulingErrors';

const AFTER_TAP_MS = 300;
type Asked = BookingDatesQuery & { round: number };
const same = (a: Asked | null, b: Asked | null) => JSON.stringify(a) === JSON.stringify(b);

/** A server without the route: 404 and no word of its own about why. */
export const bookingUnavailable = (err: unknown) => schedulingErrorStatus(err) === 404 && !schedulingErrorCode(err);

/**
 * What stands on the dates of `query`: asked once, 300 ms after the last change of it. `round`: the same choice, asked anew.
 * `dates` is the last answer there is, `fresh` says that it is the answer to this very choice. A failed read stays `failed`
 * while it is tried again.
 */
export function useBookingDates(query: BookingDatesQuery | null, round: number) {
  const wish: Asked | null = query && { ...query, round };
  const [asked, ask] = useState<Asked | null>(null);
  const settled = same(wish, asked);
  useEffect(() => {
    if (settled) return undefined;
    const timer = setTimeout(() => ask(wish), AFTER_TAP_MS);
    return () => clearTimeout(timer);
  }, [JSON.stringify(wish), settled]); // eslint-disable-line react-hooks/exhaustive-deps

  const read = useQuery<BookingDates & { of: string }>({
    queryKey: ['scheduling', 'bookingDates', asked],
    queryFn: async () => {
      const { round: _round, ...params } = asked as Asked;
      return { ...(await schedulingApi.getBookingDates(params)), of: params.client_id };
    },
    enabled: !!asked,
    retry: false,
    staleTime: Infinity,
    gcTime: 0, // a time chosen again is asked again
    refetchOnReconnect: false,
    placeholderData: keepPreviousData,
    meta: { persist: false }, // it names other clients
  });
  const answered = read.isSuccess && !read.isPlaceholderData;
  return {
    dates: read.data?.dates,
    /** The zone of the client the last answer was about. */
    zoneOf: (clientId?: string) => (read.data && read.data.of === clientId ? read.data.client_time_zone : null),
    fresh: !!wish && settled && answered,
    failed: !!wish && settled && read.errorUpdateCount > 0 && !answered,
    error: read.error,
    trying: read.isFetching,
    again: () => void read.refetch(),
  };
}

/** Books every start of the list, or none. Every list that shows a session, and the open times, are read again, also when nobody knows whether it was booked. */
export function useBookSessions() {
  const qc = useQueryClient();
  return useMutation<BookedSessions, Error, BookSessionsInput>({
    mutationFn: (input) => schedulingApi.bookSessions(input),
    onSettled: (_booked, err, { id }) => {
      const stale = [['openSlots'], ...(err && !bookingOutcomeUncertain(err) ? [] : [['sessions', 'me'], ['myCoaches'], ['sessions', id]])];
      for (const list of stale) void qc.invalidateQueries({ queryKey: ['scheduling', ...list] });
      if (schedulingErrorCode(err) === 'SESSION_TYPE_UNAVAILABLE') void qc.invalidateQueries({ queryKey: ['scheduling', 'sessionTypes'] });
    },
  });
}
