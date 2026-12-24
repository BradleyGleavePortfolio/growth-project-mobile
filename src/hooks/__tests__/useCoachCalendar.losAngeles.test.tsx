/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * COACH-WEEK-M: a phone in Los Angeles asks for its whole week when the clocks change in it: 169 hours, then 167.
 */
import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));

import api from '../../services/api';
import { useCoachCalendar } from '../useCoachCalendar';

const get = api.get as jest.Mock;

it.each([
  [new Date(2026, 9, 26), { from: '2026-10-26T07:00:00.000Z', to: '2026-11-02T08:00:00.000Z' }],
  [new Date(2026, 2, 2), { from: '2026-03-02T08:00:00.000Z', to: '2026-03-09T07:00:00.000Z' }],
])('the week of %s', async (monday, range) => {
  get.mockReset().mockResolvedValue({ data: { ...range, sessions: [], stretches: [], full_days: [] } });
  const qc = new QueryClient();
  const { result, unmount } = await renderHook(() => useCoachCalendar(monday, true), { wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(get.mock.calls).toEqual([['/scheduling/coach/calendar', { params: range }]]);
  await unmount(); // before clear: here the timers are the machine's own, and one left over holds the run open
  qc.clear();
});
