/**
 * COACH-DAY-M: the tab Day of the coach's Calendar on the real page: how a coach gets to a day and away from it, what a
 * tap on a block does, and what stands there while there is no day to show. The numbers are the points of its order.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, StyleSheet, View } from 'react-native';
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
import { NOW, jan, one, weekOf } from '../../../../testSupport/coachDay';
import { answerOf } from '../../../../testSupport/attackFuzz';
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


const moved = Object.assign(new Error('moved'), { isAxiosError: true, response: { status: 409, data: { code: 'SESSION_MOVED', message: 'x' } } });
const jordanOn = (day: string) => (monday: Date): Week => ({ ...weekOf(monday), sessions: weekOf(monday).sessions.map((s) => (s.id === 'jordan' ? { ...s, start_at: jan(`${day} 13:00`).toISOString(), end_at: jan(`${day} 14:00`).toISOString() } : s)) });
const whole = (r: Awaited<ReturnType<typeof mount>>) => plain(r.getByTestId('coach-calendar')).join(' / ');

it('A1 a half typed link stands open; the client moves the session to another day of the week: the page says so', async () => {
  const r = await mount('Wed 13');
  await fireEvent.press(r.row('jordan'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.exa');
  server = jordanOn('15');
  await wait(61_000);
  expect(whole(r)).toMatch(/No longer at this time\./);
});
it('A1b the same, moved to another week: it says so (control)', async () => {
  const r = await mount('Wed 13');
  await fireEvent.press(r.row('jordan'));
  server = jordanOn('20');
  await wait(61_000);
  expect(whole(r)).toMatch(/No longer at this time\./);
});
it('A2 Cancel session is refused because the client moved it to Friday; the next read comes: the refusal or "No longer" stands somewhere', async () => {
  api.cancelSession.mockRejectedValue(moved);
  const go = answered();
  const r = await mount('Wed 13');
  await fireEvent.press(r.row('jordan'));
  await fireEvent.press(r.getByTestId('coach-cancel-session-jordan'));
  await go();
  await wait(10);
  const first = plain(r.getByTestId('calendar-day-answer')).join(' / ');
  server = jordanOn('15');
  await wait(61_000);
  expect([first, r.has('calendar-day-answer')]).toEqual([expect.stringMatching(/moved/), true]);
});
it('A3 Friday off until 1 PM after a whole Thursday off: no day off, not all day', async () => {
  const nine = [1, 2, 3, 4, 5].map((day_of_week) => ({ day_of_week, start_minute: 540, end_minute: 1020 }));
  server = (monday) => answerOf(monday, 'UTC', nine, [{ date: '2027-01-14', kind: 'holiday', start_minute: null, end_minute: null, note: 'Trip' }, { date: '2027-01-15', kind: 'block', start_minute: 0, end_minute: 780, note: 'Trip' }], []) as never;
  const r = await mount('Fri 15');
  expect([r.facts(), whole(r)]).toEqual(['No sessions \u00B7 4 h open', 'the page']);
});
it('A4 five days fast while weeks read, the older answer last: the day that stands has its own facts', async () => {
  const wait4: Record<string, () => void> = {};
  const r = await mount('Sun 17');
  server = (monday) => new Promise((ok) => { wait4[monday.getDate()] = () => ok(weekOf(monday) as never); }) as never;
  for (let i = 0; i < 9; i += 1) await r.arrow('Next day'); // Tue 26, over the 18th
  await wait(10);
  await act(async () => wait4['25']());
  await wait(10);
  const before = [r.title(), r.facts()];
  await act(async () => wait4['18']());
  await wait(10);
  expect([before, r.title(), r.facts(), Object.keys(wait4)]).toEqual([['Tuesday, Jan 26', 'No sessions \u00B7 8 h open'], 'Tuesday, Jan 26', 'No sessions \u00B7 8 h open', ['18', '25']]);
});
it('A5 Sunday midnight on the tab Day with a card open: Monday stands, of the new week', async () => {
  server = (monday) => (+monday === +jan('11') ? { ...weekOf(monday), sessions: [one('Zoe Last', 'Late call', '17 22:00', '17 23:00')] } : weekOf(monday));
  const r = await mount();
  await act(async () => jest.setSystemTime(jan('17 21:00')));
  await wait(30_000);
  await fireEvent.press(r.getByTestId('calendar-tab-day'));
  await fireEvent.press(r.row('zoe'));
  await act(async () => jest.setSystemTime(jan('18 0:01')));
  await wait(30_000);
  await wait(30_000);
  expect([r.title(), r.facts(), r.has('calendar-day-answer'), r.bar()]).toEqual(['Monday, Jan 18', 'No sessions \u00B7 8 h open', false, ['Previous day', 'Next day']]);
});
it('A6 cancelled, and its time is open again: the block says so, the field has no word, and after the next tap the field is whole', async () => {
  api.cancelSession.mockResolvedValue({ id: 'jordan' } as CoachingSession);
  const go = answered();
  const r = await mount('Wed 13');
  await fireEvent.press(r.row('jordan'));
  await fireEvent.press(r.getByTestId('coach-cancel-session-jordan'));
  server = (monday) => { const w = weekOf(monday); return { ...w, sessions: w.sessions.filter((s) => s.id !== 'jordan'), stretches: [...w.stretches, { kind: 'open', start_at: jan('13 13:00').toISOString(), end_at: jan('13 14:00').toISOString(), note: null }] as never }; };
  await go();
  await wait(100);
  const during = [r.facts(), r.grid().filter((l) => /1:00 PM/.test(l)), plain(r.getByTestId('calendar-grid')).filter((t) => /1:00/.test(t))];
  await fireEvent.press(r.row('maya'));
  await fireEvent.press(r.row('maya'));
  expect([during, r.facts(), r.grid().filter((l) => /1:00 PM/.test(l))]).toEqual([['2 sessions \u00B7 1 request \u00B7 3 h 45 min open', ['x'], ['y']], '2 sessions \u00B7 1 request \u00B7 3 h 45 min open', ['Open, 1:00 PM to 2:00 PM']]);
});
it('A7 every block opens its own card, side by side too', async () => {
  server = (monday) => ({ ...weekOf(monday), sessions: ['13:00', '13:05', '13:10', '13:15'].map((t, i) => one(['Al', 'Bo', 'Cy', 'Di'][i], 'Call', `13 ${t}`, `13 13:${String(5 * i + 5).padStart(2, '0')}`)) });
  const r = await mount('Wed 13');
  for (const id of ['al', 'bo', 'cy', 'di']) { await fireEvent.press(r.row(id)); expect([id, r.has(`coach-call-link-${id}`), r.queryAllByTestId('calendar-open').length]).toEqual([id, true, 1]); }
});
it('A8 a request that closes while the page stands: it goes, its time is called neither open nor full', async () => {
  const r = await mount('Wed 13');
  await act(async () => jest.setSystemTime(jan('13 14:31')));
  await wait(30_000);
  expect([r.facts(), r.has('calendar-row-nina')]).toEqual(['3 sessions \u00B7 1 h 29 min open', false]);
});
it('A9 the day of yesterday with a call still under way over midnight, and the same call today: one forest block each, the card opens on both', async () => {
  server = (monday) => ({ ...weekOf(monday), sessions: [one('Ana Reyes', 'Late call', '13 23:30', '14 0:30')] });
  const r = await mount();
  await act(async () => jest.setSystemTime(jan('14 0:10')));
  await wait(30_000);
  await r.tapDay('Wed 13');
  const wed = [r.title(), r.facts(), r.grid()];
  await fireEvent.press(r.row('ana'));
  const card = r.has('coach-call-link-ana');
  await act(async () => jest.setSystemTime(jan('14 0:31')));
  await wait(30_000);
  expect([wed, card, r.grid(), r.has('coach-call-link-ana')]).toEqual(['w', true, 'g', true]);
});
