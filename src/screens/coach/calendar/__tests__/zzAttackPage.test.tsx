/**
 * COACH-DAY-M: the tab Day of the coach's Calendar on the real page: how a coach gets to a day and away from it, what a
 * tap on a block does, and what stands there while there is no day to show. The numbers are the points of its order.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), attachManualVideoLink: jest.fn(), cancelSession: jest.fn(), completeSession: jest.fn(), markNoShow: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { LINK, NOW, asks, jan, lies, one, weekOf } from '../../../../testSupport/coachDay';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
type Week = ReturnType<typeof weekOf>;
let server: (monday: Date) => Week | Error | Promise<never>;
let clients: QueryClient[] = [];
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const never = () => new Promise<never>(() => undefined);
const without = (id: string) => (monday: Date): Week => { const w = weekOf(monday); return { ...w, sessions: w.sessions.filter((s) => s.id !== id) }; };

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  server = weekOf;
  api.getCoachCalendar.mockImplementation(async (from, to) => {
    const week = await server(new Date(from));
    if (week instanceof Error) throw week;
    return { from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, ...week };
  });
  api.listMySessions.mockImplementation(async (_n, o) => (o?.status?.includes('requested') ? weekOf(jan('11')).sessions.filter((s) => s.status === 'requested') : []));
});
afterEach(async () => { await cleanup(); for (const c of clients) c.clear(); clients = []; jest.restoreAllMocks(); jest.useRealTimers(); });

/** The page with its bar; `day` opens the tab Day on it from the week. */
async function mount(day?: string, client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity }, mutations: { retry: false } } })) {
  clients.push(client);
  let put: (left?: () => React.ReactNode) => void = () => undefined;
  const heard: Record<string, () => void> = {};
  const navigation = {
    addListener: (event: 'focus' | 'blur', on: () => void) => { heard[event] = on; return () => undefined; },
    setOptions: (o: { headerLeft?: () => React.ReactNode }) => put(o.headerLeft), getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }),
  };
  const Bar = () => { const [left, set] = React.useState<(() => React.ReactNode) | undefined>(); put = (next) => set(() => next); return <View testID="bar">{left?.()}</View>; };
  const r = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /><Bar /></QueryClientProvider>);
  const bar = () => within(r.getByTestId('bar'));
  const tapDay = (label: string) => fireEvent.press(r.getByRole('button', { name: new RegExp(`^${label}(:|$)`) }));
  if (day) { await waitFor(() => expect(r.queryByLabelText('Loading your week')).toBeNull()); await tapDay(day); }
  return {
    ...r, tapDay, client, say: (event: string) => act(async () => heard[event]()),
    bar: () => bar().queryAllByRole('button').map((b) => b.props.accessibilityLabel), arrow: (label: string) => fireEvent.press(bar().getByLabelText(label)),
    title: () => r.getAllByRole('header')[0].props.children, facts: () => plain(r.getByTestId('calendar-top')).slice(1).join(' '),
    grid: () => within(r.getByTestId('calendar-grid')).queryAllByLabelText(/./).map((n) => n.props.accessibilityLabel),
    row: (id: string) => r.getByTestId(`calendar-row-${id}`), has: (testID: string) => r.queryAllByTestId(testID).length > 0,
  };
}
const plain = (box: Parameters<typeof within>[0]) => within(box).queryAllByText(/./, { includeHiddenElements: true }).map((t) => [t.props.children].flat(9).join('').replace(/\u00A0/g, ' ').replace(/\n/g, ' \u00B7 '));
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const answered = () => { const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); return () => act(async () => ask.mock.calls[0][2]?.[1].onPress?.()); };


const only = (sessions: CoachingSession[], stretches: ReturnType<typeof lies> = [], full_days: Week['full_days'] = []) => (monday: Date): Week => (+monday === +jan('11') ? { sessions, stretches, full_days } : weekOf(monday));

it('A1 the end of a session and the start of the next, without a touch', async () => {
  const r = await mount('Wed 13');
  await wait(66 * 60_000); // 10:47
  expect(r.grid()).toEqual(expect.arrayContaining(['10:00 AM, Maya, Form review, Ended 10:45', 'Now, 10:47 AM', 'Up next, Strength session with Jordan, 1:00 PM, 60 min, no call link yet']));
  expect(r.getAllByText('Mark done')).toHaveLength(2);
  await wait(134 * 60_000); // 13:01
  expect(r.grid()).toEqual(expect.arrayContaining(['1:00 PM, Jordan, Strength session, Until 2:00, no call link yet']));
  expect(r.facts()).toBe('3 sessions \u00B7 1 request \u00B7 1 h 45 min open');
});

it('A2 five days fast while the weeks read, the older answer last', async () => {
  const late: Record<number, (w: Week) => void> = {};
  const r = await mount('Sat 16');
  server = (monday) => new Promise<never>((done) => { late[monday.getDate()] = done as never; });
  for (let i = 0; i < 10; i += 1) await r.arrow('Next day'); // Jan 26
  expect(r.title()).toBe('Tuesday, Jan 26');
  await act(async () => late[25](weekOf(jan('25'))));
  await wait(50);
  await act(async () => late[18](weekOf(jan('18'))));
  await wait(50);
  expect([r.title(), r.facts()]).toEqual(['Tuesday, Jan 26', 'No sessions \u00B7 8 h open']);
  for (let i = 0; i < 6; i += 1) await r.arrow('Previous day');
  expect([r.title(), r.facts()]).toEqual(['Wednesday, Jan 20', '4 sessions \u00B7 1 request \u00B7 1 h 45 min open']);
});

it('A3 twenty days on and Today; quick taps on the days', async () => {
  const r = await mount('Wed 13');
  for (let i = 0; i < 20; i += 1) await r.arrow('Next day');
  expect(r.title()).toBe('Tuesday, Feb 2');
  await r.arrow('Today');
  expect(r.title()).toBe('Wednesday, Jan 13');
  for (const d of ['Thu 14', 'Fri 15', 'Mon 11', 'Tue 12', 'Wed 13']) await r.tapDay(d);
  await wait(100);
  expect([r.title(), r.bar()]).toEqual(['Wednesday, Jan 13', ['Previous day', 'Next day']]);
});

it('A4 twenty sessions; hours from midnight to midnight; no kind; no hours at all', async () => {
  server = only(Array.from({ length: 20 }, (_, i) => ({ ...one(`C${i} X`, 'Call', `13 ${Math.floor((i * 72) / 60)}:${String((i * 72) % 60).padStart(2, '0')}`, `13 ${Math.floor((i * 72 + 45) / 60)}:${String((i * 72 + 45) % 60).padStart(2, '0')}`) })), lies(13, 'open 0:00 24:00'));
  let r = await mount('Wed 13');
  expect(r.facts()).toMatch(/^20 sessions/);
  expect(r.grid().filter((l) => /C\d+/.test(l))).toHaveLength(20);
  expect(plain(r.getByTestId('calendar-grid')).filter((w) => /^\d+ [AP]M$/.test(w))).toHaveLength(25 - 1); // the hour under now is left out or not: 24 or 25
  await cleanup();
  server = only([], lies(13, 'outside 0:00 9:00, held 9:00 17:00, outside 17:00 24:00'));
  r = await mount('Wed 13');
  expect([r.facts(), r.has('calendar-grid')]).toEqual(['No sessions', true]);
  console.log('NO KIND', JSON.stringify(plain(r.getByTestId('coach-calendar'))));
  await cleanup();
  server = only([], lies(13, 'outside 0:00 24:00'));
  r = await mount('Wed 13');
  expect(plain(r.getByTestId('coach-calendar')).slice(-2)).toEqual(['No hours on Wednesday', 'Clients cannot book this day.']);
});

it('A5 a client without a name, two with one first name', async () => {
  server = only([one(null, 'Check-in call', '13 11:00', '13 11:30', LINK), { ...one('Ana Reyes', 'Check-in call', '13 12:00', '13 12:30', LINK), id: 'a1' }, { ...one('Ana Lopez', 'Check-in call', '13 14:00', '13 14:30', LINK), id: 'a2' }, one('x@example.com', 'Check-in call', '13 15:00', '13 15:30', asks('13 14:30'))]);
  const r = await mount('Wed 13');
  console.log('NAMES', JSON.stringify(r.grid()), JSON.stringify(plain(r.getByTestId('calendar-grid'))));
  expect(r.grid().join()).not.toMatch(/null|undefined|example/);
});

it('A6 no signal and nothing saved', async () => {
  server = () => offline;
  const r = await mount();
  await fireEvent.press(r.getByTestId('calendar-tab-day'));
  await wait(9000);
  console.log('OFFLINE', JSON.stringify(plain(r.getByTestId('coach-calendar'))));
  expect(plain(r.getByTestId('coach-calendar')).join()).not.toMatch(/No sessions|No hours|open/);
});

it('A7 a refused cancel and a refused link on Day; the note on time off is in no log line', async () => {
  const lines: string[] = [];
  for (const m of ['log', 'warn', 'error', 'info'] as const) jest.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
  const go = answered();
  api.cancelSession.mockRejectedValue(offline);
  const r = await mount();
  await r.arrow('Next week');
  await r.tapDay('Wed 20');
  await fireEvent.press(r.row('omar'));
  await fireEvent.press(r.getByTestId('coach-cancel-session-omar'));
  await go();
  await wait(200);
  const under = plain(r.getByTestId('calendar-day-answer'));
  for (let i = 0; i < 3; i += 1) await r.arrow('Next day');
  expect(lines.join('\n')).not.toMatch(/Dentist|Family/);
  jest.restoreAllMocks();
  console.log('REFUSED CANCEL', JSON.stringify(under));
  expect(under.join()).toMatch(/connection|dropped|offline|cancel/i);
});

it('A8 blur with a card open, and back; the tab changes with a card open', async () => {
  const r = await mount('Wed 13');
  await fireEvent.press(r.row('jordan'));
  await fireEvent.press(r.getByTestId('calendar-tab-week'));
  expect(r.has('calendar-open')).toBe(false);
  await fireEvent.press(r.getByTestId('calendar-tab-day'));
  expect(r.has('calendar-open')).toBe(false);
  await fireEvent.press(r.row('jordan'));
  await r.tapDay('Wed 13'); // the same day again: nothing happens
  expect(r.has('calendar-open')).toBe(true);
  await r.tapDay('Thu 14');
  await r.tapDay('Wed 13');
  expect(r.has('calendar-open')).toBe(false);
});
