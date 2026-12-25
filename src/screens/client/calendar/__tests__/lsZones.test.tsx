/**
 * COACH-SESSION-MOVE-M, point 5 (sheet 42, p8.png): a client whose coach moved a session reads on its page who moved it,
 * when it was, and what to do when the new time does not suit.
 */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { cleanup, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockZone = { at: 'America/New_York' };
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  resolveClientTimezone: () => mockZone.at,
  schedulingApi: { listMyCoaches: jest.fn(), getSession: jest.fn(), cancelSession: jest.fn() },
}));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }) }));

import { schedulingApi } from '../../../../api/schedulingApi';
import { colors } from '../../../../theme/tokens';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import CalendarSessionScreen from '../CalendarSessionScreen';

jest.setTimeout(120_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
// Wednesday, January 13, 9:41 AM in Los Angeles; the client's phone stands in New York.
const NOW = new Date('2027-01-13T17:41:00.000Z');
const session = (over: object = {}) => ({
  id: 'sess-1', coach_id: 'coach-1', client_id: 'c', session_type_id: 'st-1', status: 'scheduled', title: 'Strength session',
  start_at: '2027-01-19T18:00:00.000Z', end_at: '2027-01-19T19:00:00.000Z', client_recap_md: null, video_url: null, cancellable: true, reschedulable: true,
  coach_name: 'Sam', moved_by_role: 'coach', moved_from_start_at: '2027-01-13T21:00:00.000Z', ...over,
});
const clients: QueryClient[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  jest.clearAllMocks();
  api.listMyCoaches.mockResolvedValue([{ coach_id: 'coach-1', name: 'Sam', timezone: 'America/Los_Angeles' }] as never);
});
afterEach(async () => { await cleanup(); clients.splice(0).forEach((c) => c.clear()); jest.useRealTimers(); });

async function open(over: object = {}) {
  api.getSession.mockResolvedValue(session(over) as never);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(qc);
  const Page = CalendarSessionScreen as unknown as React.ComponentType<Record<string, unknown>>;
  const r = await render(
    <QueryClientProvider client={qc}><Page navigation={{ setOptions: jest.fn(), navigate: jest.fn(), popTo: jest.fn() }} route={{ key: 'k', name: 'n', params: { sessionId: 'sess-1' } }} /></QueryClientProvider>,
  );
  await waitFor(() => r.getByTestId('calendar-session-status'));
  await waitFor(() => expect(api.listMyCoaches).toHaveBeenCalled());
  return r;
}
type Page = Awaited<ReturnType<typeof open>>;
const plain = (words: unknown) => String(words).replace(/\u202F/g, ' ');
/** Every line of the box, in order; null: there is no box. */
const box = (r: Page) => {
  const b = r.queryByTestId('calendar-moved');
  return b && within(b).getAllByText(/./).map((n) => plain(n.props.children));
};

const LS = (name: string, what: unknown) => process.stdout.write(`\nLS>> ${name}: ${JSON.stringify(what)}\n`);
it.each([
  ['America/Phoenix', '2027-03-13T17:00:00.000Z', '2027-03-15T16:00:00.000Z', 'It was Saturday, March 13 at 10:00 AM.'],
  ['America/New_York', '2027-03-13T15:00:00.000Z', '2027-03-15T14:00:00.000Z', 'It was Saturday, March 13 at 10:00 AM.'],
  ['America/New_York', '2027-11-07T06:30:00.000Z', '2027-11-08T15:00:00.000Z', 'It was Sunday, November 7 at 1:30 AM.'],
  ['Australia/Sydney', '2027-04-03T16:30:00.000Z', '2027-04-06T00:00:00.000Z', 'It was Sunday, April 4 at 2:30 AM.'],
  ['Australia/Sydney', '2027-01-19T14:00:00.000Z', '2027-01-20T14:00:00.000Z', 'It was Wednesday, January 20 at 1:00 AM.'],
])('LS client zones: %s, from %s', async (zone, from, start, line) => {
  mockZone.at = zone;
  const r = await open({ moved_from_start_at: from, start_at: start, end_at: new Date(Date.parse(start) + 3_600_000).toISOString() });
  LS(`client ${zone}`, [box(r), plain(r.getByTestId('calendar-time-hero').props.children)]);
  await waitFor(() => expect(box(r)?.[1]).toBe(line));
});
it('LS the client taps Reschedule while the box says so, and the start passes the notice while the page stands open: the line follows the server alone', async () => {
  const r = await open({ change_locked_at: '2027-01-13T17:42:00.000Z' });
  await waitFor(() => expect(box(r)).not.toBeNull());
  const before = box(r)?.[2];
  api.getSession.mockResolvedValue(session({ change_locked_at: '2027-01-13T17:42:00.000Z', cancellable: false, reschedulable: false }) as never);
  await jest.advanceTimersByTimeAsync(130_000);
  LS('client locked', [before, box(r)?.[2], !!r.queryByTestId('calendar-reschedule')]);
});
