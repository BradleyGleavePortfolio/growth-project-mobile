/**
 * Review of #1179, round 1 (LS lens): a client cancels or moves a session while its row stands open on the coach's week.
 * The page may keep the row for a half typed link. It may not go on saying that the session takes place.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../api/schedulingApi';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(async () => []) },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import CoachBookingInboxScreen from '../CoachBookingInboxScreen';

const getCoachCalendar = schedulingApi.getCoachCalendar as jest.Mock;
const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute);
const one = (id: string, name: string, kind: string, start: Date, minutes: number) => ({
  id, client_id: `client-${id}`, coach_id: 'coach-1', status: 'scheduled', title: kind, session_type: { name: kind }, client_name: name,
  start_at: start.toISOString(), end_at: new Date(+start + minutes * 60_000).toISOString(), video_url: 'https://meet.example.com/a', meeting_link_status: 'ready',
}) as CoachingSession;
const maya = one('maya', 'Maya Lind', 'Form review', at(14, 10), 30);
const omar = one('omar', 'Omar Said', 'Strength session', at(14, 13), 60);
const ruth = one('ruth', 'Ruth Hall', 'Welcome call', at(15, 11), 30);
const gus = one('gus', 'Gus Tate', 'Form review', at(19, 14), 30);

/** What the server holds: a cancelled session is not in its answer. */
let held: CoachingSession[] = [];
let client: QueryClient;
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
type Rendered = Awaited<ReturnType<typeof render>>;
const spoken = (r: Rendered, part: string) => within(r.getByTestId(part)).queryAllByLabelText(/./).map((n) => String(n.props.accessibilityLabel));
const opened = async () => {
  const r = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
  await waitFor(() => expect(r.queryByTestId('calendar-row-omar')).toBeTruthy());
  return r;
};

beforeEach(() => {
  jest.useFakeTimers({ now: at(14, 9, 41) }); // Wednesday
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  held = [maya, omar, ruth, gus];
  getCoachCalendar.mockImplementation(async (from: string, to: string) => ({
    from, to, sessions: held.filter((s) => s.start_at < to && s.end_at > from), stretches: [], full_days: [] }));
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); });

it('the client cancels the next session while its row stands open: it is no longer "Up next" and no longer counted', async () => {
  const r = await opened();
  await fireEvent.press(r.getByTestId('calendar-row-maya'));
  held = [omar, ruth, gus];
  await wait(61_000); // the page has read the week again
  const today = spoken(r, 'calendar-today');
  expect(today.filter((l) => /Maya/.test(l) && /Up next|in \d+ minute|call link ready/i.test(l))).toEqual([]);
  expect(today.some((l) => /^Up next.*Omar/.test(l))).toBe(true);
  expect(r.queryByText('2 sessions')).toBeNull();
});

it('and once its time has come the page does not count minutes below zero', async () => {
  const r = await opened();
  await fireEvent.press(r.getByTestId('calendar-row-maya'));
  held = [omar, ruth, gus];
  await wait(26 * 60_000); // 10:07
  expect(spoken(r, 'calendar-today').filter((l) => /-\d+ minute/.test(l))).toEqual([]);
});

it('the client moves a session of tomorrow away while its row stands open: the row does not read as before', async () => {
  const r = await opened();
  const before = spoken(r, 'calendar-week-card').find((l) => /Ruth/.test(l));
  await fireEvent.press(r.getByTestId('calendar-row-ruth'));
  held = [maya, omar, gus];
  await wait(61_000);
  expect(before).toBeTruthy();
  expect(spoken(r, 'calendar-week-card')).not.toContain(before);
});

it('a row opened while its session was under way does not stand under way in the next week', async () => {
  const r = await opened();
  await wait(25 * 60_000); // 10:06
  await fireEvent.press(r.getByTestId('calendar-row-maya'));
  await act(async () => jest.setSystemTime(at(19, 8))); // Monday, the app was left open
  await wait(61_000);
  expect(spoken(r, 'calendar-today').filter((l) => /Maya/.test(l))).toEqual([]);
  expect(r.queryByText('2 sessions')).toBeNull();
});
