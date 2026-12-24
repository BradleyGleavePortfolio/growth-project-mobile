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


const say = async (r: Awaited<ReturnType<typeof mount>>) => ({ title: r.title(), facts: r.facts(), card: r.has('calendar-day-answer') ? plain(r.getByTestId('calendar-day-answer')) : null, blocks: r.queryAllByTestId(/^calendar-row-/).map((b) => b.props.accessibilityLabel) });
const out = (id: string) => (monday: Date): Week => ({ ...weekOf(monday), sessions: weekOf(monday).sessions.filter((s) => s.id !== id) });
it('A1b control: moved to another week, so not in the answer: it says so', async () => {
  const r = await mount('Wed 13');
  await fireEvent.press(r.row('jordan'));
  server = out('jordan');
  await wait(61_000);
  expect(whole(r)).toMatch(/No longer at this time\./);
});
it('A1c on Week the same move to Friday keeps the row open', async () => {
  const r = await mount();
  await waitFor(() => expect(r.has('calendar-row-jordan')).toBe(true));
  await fireEvent.press(r.row('jordan'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.exa');
  server = jordanOn('15');
  await wait(61_000);
  expect([r.has('coach-call-link-jordan'), r.row('jordan').props.accessibilityLabel]).toEqual([true, 'x']);
});
it('B1 a link is taken while its box is open; then opened again, and the block has the words of the link', async () => {
  const set = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  api.attachManualVideoLink.mockResolvedValue({ id: 'jordan' } as CoachingSession);
  const r = await mount('Wed 13');
  await fireEvent.press(r.row('jordan'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.example.com/j');
  server = (monday) => ({ ...weekOf(monday), sessions: weekOf(monday).sessions.map((s) => (s.id === 'jordan' ? { ...s, video_url: 'https://meet.example.com/j', meeting_link_status: 'ready' as const } : s)) });
  await fireEvent.press(r.getByTestId('coach-save-link-jordan'));
  await wait(100);
  const a = await say(r);
  await fireEvent.press(r.row('jordan'));
  await fireEvent.press(r.row('jordan'));
  expect([a, r.getByTestId('coach-call-link-jordan').props.value, set.mock.calls.length]).toEqual(['a', 'https://meet.example.com/j', 0]);
});
it('B2 the session ends while its card stands open: Mark done stands on the block, the link box stays', async () => {
  const r = await mount('Wed 13');
  await fireEvent.press(r.row('maya'));
  await act(async () => jest.setSystemTime(jan('13 10:46')));
  await wait(30_000);
  expect([await say(r), r.has('coach-complete-maya'), r.has('coach-call-link-maya')]).toEqual(['s', true, true]);
});
it('B3 Mark missed from the card: the block says Missed, the card goes, no forest is lost', async () => {
  api.markNoShow.mockResolvedValue({ id: 'ana' } as CoachingSession);
  const go = answered();
  const r = await mount('Wed 13');
  await fireEvent.press(r.row('ana'));
  await fireEvent.press(r.getByTestId('coach-no-show-ana'));
  server = (monday) => ({ ...weekOf(monday), sessions: weekOf(monday).sessions.map((s) => (s.id === 'ana' ? { ...s, status: 'no_show' as const } : s)) });
  await go();
  await wait(100);
  expect(await say(r)).toEqual('s');
});
it('B4 unknown kinds, no lists, dates that cannot be read, a session that ends before it starts: a day stands', async () => {
  server = (monday) => ({ sessions: [one('Al', 'Call', '13 11:00', '13 10:00'), { ...one('Bo', 'Call', '13 12:00', '13 13:00'), start_at: 'x' }, { ...one('Cy', 'Call', '13 13:00', '13 14:00'), status: 'dreaming' as never }],
    stretches: [{ kind: 'dreaming', start_at: jan('13 9:00').toISOString(), end_at: jan('13 10:00').toISOString(), note: null }, { kind: 'open', start_at: 'x', end_at: 'y', note: null }] as never, full_days: undefined as never, ...(+monday ? {} : {}) });
  const r = await mount('Wed 13');
  expect(await say(r)).toEqual('s');
});
it('B5 a day off taken back while the page stands; hours changed behind the gear, back in view', async () => {
  const r = await mount('Fri 15');
  const a = await say(r);
  server = (monday) => ({ ...weekOf(monday), sessions: [], stretches: [{ kind: 'time_off', start_at: jan('15').toISOString(), end_at: jan('16').toISOString(), note: null }] as never });
  await r.say('blur');
  await r.say('focus');
  await wait(50);
  expect([a, await say(r), whole(r)]).toEqual('s');
});
it('B6 twenty days on, then Today; the edge of the weeks both ways', async () => {
  const r = await mount('Wed 13');
  for (let i = 0; i < 380; i += 1) await r.arrow('Previous day');
  await wait(50);
  const back = r.title();
  await r.arrow('Today');
  await wait(50);
  expect([back, r.title(), r.facts(), r.bar()]).toEqual(['?', 'Wednesday, Jan 13', '3 sessions \u00B7 1 request \u00B7 2 h 45 min open', ['Previous day', 'Next day']]);
});
it('B7 the note on time off is in no log line and no report', async () => {
  const lines = (['log', 'warn', 'error', 'info', 'debug'] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => undefined));
  const { captureError } = jest.requireMock('../../../../services/sentry');
  server = (monday) => ({ ...weekOf(monday), stretches: [{ kind: 'time_off', start_at: jan('13 11:00').toISOString(), end_at: jan('13 12:00').toISOString(), note: 'SECRETNOTE' }] as never });
  const r = await mount('Wed 13');
  const seen = whole(r).includes('SECRETNOTE');
  server = () => offline;
  await wait(61_000);
  server = () => Object.assign(new Error('500'), { isAxiosError: true, response: { status: 500, data: {} } });
  await wait(61_000);
  expect([seen, JSON.stringify(lines.map((l) => l.mock.calls)).includes('SECRETNOTE'), JSON.stringify(captureError.mock.calls).includes('SECRETNOTE')]).toEqual([true, false, false]);
});
it('B8 404 and 403 give the lists of before, 500 the failure, on the tab Day', async () => {
  const r = await mount('Wed 13');
  server = () => Object.assign(new Error('500'), { isAxiosError: true, response: { status: 500, data: {} } });
  await wait(130_000);
  const five = [r.has('calendar-stale'), r.has('calendar-grid')];
  server = () => Object.assign(new Error('403'), { isAxiosError: true, response: { status: 403, data: {} } });
  await wait(61_000);
  expect([five, r.queryAllByRole('tab').length, r.has('calendar-grid')]).toEqual([[true, true], 0, false]);
});
