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
import { LINK, NOW, jan, one, weekOf } from '../../../../testSupport/coachDay';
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


const GONE = 'No longer at this time.';
const cards = (r: Awaited<ReturnType<typeof mount>>) => r.queryAllByTestId('calendar-open').length;
const typed = (r: Awaited<ReturnType<typeof mount>>, id = 'jordan') => r.queryByTestId(`coach-call-link-${id}`)?.props.value ?? null;
const said = (r: Awaited<ReturnType<typeof mount>>, id = 'jordan') => (r.has(`calendar-row-${id}`) ? r.row(id).props.accessibilityLabel : null);
const jordan = (start: string, end: string, more: object = {}) => (monday: Date): Week => { const w = weekOf(jan('11')); const mine = { ...w.sessions.find((s) => s.id === 'jordan')!, start_at: jan(start).toISOString(), end_at: jan(end).toISOString(), ...more } as CoachingSession;
  const here = weekOf(monday); return { ...here, sessions: [...here.sessions.filter((s) => s.id !== 'jordan'), ...(+new Date(mine.start_at) >= +monday && +new Date(mine.start_at) < +monday + 7 * 86_400_000 ? [mine] : [])] }; };
const open = async (day?: string) => {
  const r = await mount(day);
  await waitFor(() => expect(r.has('calendar-row-jordan')).toBe(true));
  await fireEvent.press(r.row('jordan'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.exa');
  return r;
};

it('LS2-1 Day: to another day of the week, to another week, back to its hour, to another hour, then cancelled: the card and the typed link stay all the way', async () => {
  const r = await open('Wed 13');
  const steps: [string, (m: Date) => Week, string][] = [
    ['Fri', jordan('15 13:00', '15 14:00'), GONE], ['Mon', jordan('11 13:00', '11 14:00'), GONE], ['next week', jordan('20 13:00', '20 14:00'), GONE], ['back', weekOf, '60 min'],
    ['Thu', jordan('14 13:00', '14 14:00'), GONE], ['another hour', jordan('13 16:15', '13 17:00'), '45 min'], ['cancelled', without('jordan'), GONE], ['back again', weekOf, '60 min']];
  for (const [what, answer, words] of steps) {
    server = answer;
    await wait(61_000);
    expect([what, said(r)?.includes(words), said(r)?.includes(GONE), cards(r), typed(r), r.queryAllByTestId('calendar-row-jordan').length]).toEqual([what, true, words === GONE, 1, 'https://meet.exa', 1]);
    // It is not counted while it is gone.
    expect([what, r.facts().startsWith(words === GONE ? '2 sessions' : '3 sessions')]).toEqual([what, true]);
  }
});

it('LS2-2 Week: to another day the row moves and stays open with its link; to another week it says so; back it is as before', async () => {
  const r = await open();
  server = jordan('15 13:00', '15 14:00');
  await wait(61_000);
  expect([said(r)?.includes(GONE), cards(r), typed(r), r.queryAllByTestId('calendar-row-jordan').length]).toEqual([false, 1, 'https://meet.exa', 1]);
  expect(r.queryAllByText(GONE, { includeHiddenElements: true })).toHaveLength(0);
  server = jordan('20 13:00', '20 14:00');
  await wait(61_000);
  expect([said(r)?.includes(GONE), cards(r), typed(r)]).toEqual([true, 1, 'https://meet.exa']);
  server = weekOf;
  await wait(61_000);
  expect([said(r)?.includes(GONE), cards(r), typed(r)]).toEqual([false, 1, 'https://meet.exa']);
});

it('LS2-3 Day, moved: the page of its new day shows it once and closed, the old day no longer has it, and Week has it once', async () => {
  const r = await open('Wed 13');
  server = jordan('14 13:00', '14 14:00');
  await wait(61_000);
  await r.arrow('Next day');
  expect([said(r)?.includes(GONE), cards(r), r.queryAllByTestId('calendar-row-jordan').length]).toEqual([false, 0, 1]);
  await r.arrow('Previous day');
  expect([r.has('calendar-row-jordan'), cards(r), r.facts().startsWith('2 sessions')]).toEqual([false, 0, true]);
  await fireEvent.press(r.getByTestId('calendar-tab-week'));
  expect([r.queryAllByTestId('calendar-row-jordan').length, r.queryAllByText(GONE, { includeHiddenElements: true }).length]).toEqual([1, 0]);
});

it('LS2-4 Day, moved: a cancel and a saved link from the card that says so still answer in their place', async () => {
  api.attachManualVideoLink.mockResolvedValue({ id: 'jordan' } as CoachingSession);
  api.cancelSession.mockResolvedValue({ id: 'jordan' } as CoachingSession);
  const go = answered();
  const r = await open('Wed 13');
  server = jordan('15 13:00', '15 14:00');
  await wait(61_000);
  await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.example.com/jordan');
  await fireEvent.press(r.getByTestId('coach-save-link-jordan'));
  await wait(100);
  expect([api.attachManualVideoLink.mock.calls.length, said(r)?.includes(GONE), cards(r)]).toEqual([1, true, 1]);
  await fireEvent.press(r.getByTestId('coach-cancel-session-jordan'));
  server = without('jordan');
  await go();
  await wait(100);
  expect([said(r), cards(r)]).toEqual(['1:00 PM, Jordan, Strength session, Session cancelled in TGP.', 0]);
});

it('LS2-5 Day: tomorrow\u2019s session with its card open comes to today: tomorrow says so, today counts it and names it next', async () => {
  server = jordan('14 17:00', '14 17:30');
  const r = await open('Thu 14');
  server = jordan('13 9:50', '13 9:58');
  await wait(61_000);
  expect([said(r)?.includes(GONE), cards(r), typed(r)]).toEqual([true, 1, 'https://meet.exa']);
  await r.tapDay('Wed 13');
  expect([said(r), cards(r)]).toEqual([expect.stringMatching(/^Up next, Strength session with Jordan, 9:50 AM/), 0]);
});

it('LS2-6 Day: out of view and back, a read that fails, and a minute: the moved one keeps its words and its link', async () => {
  const r = await open('Wed 13');
  server = jordan('15 13:00', '15 14:00');
  await wait(61_000);
  await r.say('blur');
  await wait(1000);
  await r.say('focus');
  await wait(1000);
  expect([said(r)?.includes(GONE), cards(r), typed(r)]).toEqual([true, 1, 'https://meet.exa']);
  server = () => offline;
  await wait(61_000);
  expect([said(r)?.includes(GONE), cards(r), typed(r)]).toEqual([true, 1, 'https://meet.exa']);
});
void [LINK, StyleSheet, plain, DeviceEventEmitter, AccessibilityInfo, never];
