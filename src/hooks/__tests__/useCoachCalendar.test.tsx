/** COACH-WEEK-M: the read of one week of the coach's calendar: its days, its second tries and what the phone keeps. */
import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));

import api from '../../services/api';
import { calendarUnavailable, useCoachCalendar, useMarkInWeeks } from '../useCoachCalendar';

const get = api.get as jest.Mock;
const refusal = (status: number) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: {} } });
const MONDAY = new Date(2026, 9, 26); // a week over the end of October
const range = { from: MONDAY.toISOString(), to: new Date(2026, 10, 2).toISOString() };
const key = ['scheduling', 'sessions', 'me', 'calendar', range.from, range.to];
const week = (status = 'scheduled') => ({ ...range, sessions: [{ id: 'a', status }, { id: 'b', status: 'scheduled' }], stretches: [], full_days: [] });

let qc: QueryClient;
const read = (on = true) => renderHook(({ reads }: { reads: boolean }) => ({ week: useCoachCalendar(MONDAY, reads), mark: useMarkInWeeks() }), {
  initialProps: { reads: on },
  wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
});
beforeEach(() => { get.mockReset(); qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } }); });
afterEach(() => qc.clear());

it('asks for Monday to the next Monday of the phone and keeps the answer beside the other session lists', async () => {
  get.mockResolvedValue({ data: week() });
  const { result } = await read();
  await waitFor(() => expect(result.current.week.data?.sessions).toHaveLength(2));
  expect(get.mock.calls).toEqual([['/scheduling/coach/calendar', { params: range }]]);
  expect(qc.getQueryData(key)).toEqual(week());
  // What every answer, link, cancel and outcome of useScheduling.ts clears reads the week again.
  await qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
  expect(get).toHaveBeenCalledTimes(2);
});

it.each([[404, 1], [403, 1], [500, 3]])('after a %i it is asked %i time(s)', async (status, times) => {
  get.mockRejectedValue(refusal(status));
  const { result } = await read();
  await waitFor(() => expect(result.current.week.isError).toBe(true));
  expect(get).toHaveBeenCalledTimes(times);
  expect(calendarUnavailable(result.current.week.error)).toBe(status !== 500);
});

it('an answer that is no calendar is a failed read, never an empty week', async () => {
  get.mockResolvedValue({ data: '<html>Sign in to this network</html>' });
  const { result } = await read();
  await waitFor(() => expect(result.current.week.isError).toBe(true));
  expect(result.current.week.data).toBeUndefined();
});

it('switched off it reads nothing, and the phone keeps nothing about the read it refused', async () => {
  get.mockRejectedValue(refusal(404));
  const { result, rerender } = await read();
  await waitFor(() => expect(result.current.week.isError).toBe(true));
  await rerender({ reads: false });
  expect(qc.getQueryCache().find({ queryKey: key })?.meta).toEqual({ persist: false });
  await qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
  expect(get).toHaveBeenCalledTimes(1);
});

it('an outcome is written into the week in hand, and only into its own session', async () => {
  get.mockResolvedValue({ data: week() });
  const { result } = await read();
  await waitFor(() => expect(result.current.week.data).toBeDefined());
  result.current.mark('a', 'completed');
  expect(qc.getQueryData(key)).toEqual(week('completed'));
  // Another week in hand is not touched: it stays as old as it is, and is read again.
  const other = ['scheduling', 'sessions', 'me', 'calendar', 'x', 'y'];
  qc.setQueryData(other, { ...week(), sessions: [] }, { updatedAt: 5 });
  result.current.mark('a', 'no_show');
  expect(qc.getQueryState(other)?.dataUpdatedAt).toBe(5);
});
