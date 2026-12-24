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

const card = (r: Awaited<ReturnType<typeof mount>>) => r.queryAllByTestId('calendar-open').length;

// LO round 2 attack, never merged.
const jordanAt = (start: string, end: string, more: Partial<CoachingSession> = {}) => (monday: Date): Week => ({ ...weekOf(monday), sessions: weekOf(monday).sessions.map((s) => (s.id === 'jordan' ? { ...s, start_at: jan(start).toISOString(), end_at: jan(end).toISOString(), ...more } : s)) });
const box = 'coach-call-link-jordan';
const gone = 'No longer at this time.';
type R = Awaited<ReturnType<typeof mount>>;
const seenGone = (r: R) => r.queryAllByText(gone, { includeHiddenElements: true }).length;

describe('moved by somebody else while its link is typed', () => {
  it('A1 Day: the box is the same box before and after (the keyboard stays), what was typed stays, more can be typed, Save goes out for that session and is told in the card', async () => {
    api.attachManualVideoLink.mockResolvedValue({ id: 'jordan' } as CoachingSession);
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId(box), 'https://meet.exa');
    const before = r.getByTestId(box);
    await wait(61_000);
    expect(r.getByTestId(box) === before).toBe(true); // a minute alone keeps it
    server = jordanAt('15 13:00', '15 14:00');
    await wait(61_000);
    expect(seenGone(r)).toBeGreaterThan(0);
    expect(r.getByTestId(box) === before).toBe(true);
    await fireEvent.changeText(r.getByTestId(box), 'https://meet.example.com/jordan');
    await fireEvent.press(r.getByTestId('coach-save-link-jordan'));
    await wait(100);
    expect(api.attachManualVideoLink.mock.calls.map(([id, input]) => [id, input])).toEqual([['jordan', { video_url: 'https://meet.example.com/jordan' }]]);
    expect(r.queryAllByText(/^Call link saved\./, { includeHiddenElements: true })).toHaveLength(1);
    expect(r.row('jordan').props.accessibilityLabel).toBe(`1:00 PM, Jordan, Strength session, ${gone}`);
  });

  it('A2 Day: Save is refused in the card of one that was moved: the refusal is read once, and "No longer" stays', async () => {
    api.attachManualVideoLink.mockRejectedValue(offline);
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId(box), 'https://meet.example.com/jordan');
    server = jordanAt('15 13:00', '15 14:00');
    await wait(61_000);
    await fireEvent.press(r.getByTestId('coach-save-link-jordan'));
    await wait(100);
    const words = say.mock.calls[0]?.[0] as string;
    expect([say.mock.calls.length, r.queryAllByText(words, { includeHiddenElements: true }).length, seenGone(r) > 0, r.getByTestId(box).props.value]).toEqual([1, 1, true, 'https://meet.example.com/jordan']);
  });

  it('A3 Week: the row moves to Friday, stays open as the same session with its half typed link, and nothing says that it has gone', async () => {
    const r = await mount();
    await waitFor(() => expect(r.has('calendar-row-jordan')).toBe(true));
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId(box), 'https://meet.exa');
    server = jordanAt('15 13:00', '15 14:00');
    await wait(61_000);
    expect([seenGone(r), r.getAllByTestId('calendar-row-jordan').length, r.getByTestId(box).props.value]).toEqual([0, 1, 'https://meet.exa']);
    expect(r.row('jordan').props.accessibilityLabel).toMatch(/^Fri 15, 1:00 PM, Jordan/);
  });

  it('A4 Day, cancelled elsewhere: as before', async () => {
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId(box), 'https://meet.exa');
    server = without('jordan');
    await wait(61_000);
    expect([r.row('jordan').props.accessibilityLabel, r.facts(), r.getByTestId(box).props.value]).toEqual([`1:00 PM, Jordan, Strength session, ${gone}`, '2 sessions \u00B7 1 request \u00B7 2 h 45 min open', 'https://meet.exa']);
  });

  it('A5 on a day that is not today: moved within that day it goes to its new hour and is not gone; moved to today it has gone from there', async () => {
    server = (monday) => ({ ...weekOf(monday), sessions: weekOf(monday).sessions.map((s) => (s.id === 'jordan' ? { ...s, start_at: jan('15 13:00').toISOString(), end_at: jan('15 14:00').toISOString() } : s)) });
    const r = await mount('Fri 15');
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId(box), 'https://meet.exa');
    server = jordanAt('15 15:00', '15 16:00');
    await wait(61_000);
    expect([seenGone(r), r.row('jordan').props.accessibilityLabel, r.getByTestId(box).props.value]).toEqual([0, '3:00 PM, Jordan, Strength session, 60 min, no call link yet', 'https://meet.exa']);
    server = jordanAt('13 13:00', '13 14:00');
    await wait(61_000);
    expect([seenGone(r) > 0, r.has('calendar-row-jordan'), r.has(box) && r.getByTestId(box).props.value]).toEqual([true, true, 'https://meet.exa']);
  });

  it('A6 there and back: moved to Friday, and then back to that day at another hour: it stands there again, open, and nothing says that it has gone', async () => {
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId(box), 'https://meet.exa');
    server = jordanAt('15 13:00', '15 14:00');
    await wait(61_000);
    server = jordanAt('13 16:15', '13 17:00');
    await wait(61_000);
    expect([seenGone(r), r.row('jordan').props.accessibilityLabel, r.getByTestId(box).props.value]).toEqual([0, '4:15 PM, Jordan, Strength session, 45 min, no call link yet', 'https://meet.exa']);
  });

  it('A7 the next session of today is moved to Friday while it stands open: the one after it is next, and the facts count without it', async () => {
    const mayaAt = (monday: Date): Week => ({ ...weekOf(monday), sessions: weekOf(monday).sessions.map((s) => (s.id === 'maya' ? { ...s, start_at: jan('15 13:00').toISOString(), end_at: jan('15 13:45').toISOString() } : s)) });
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('maya'));
    server = mayaAt;
    await wait(61_000);
    expect([r.row('maya').props.accessibilityLabel, r.facts()]).toEqual([`10:00 AM, Maya, Form review, ${gone}`, '2 sessions \u00B7 1 request \u00B7 2 h 45 min open']);
    expect(r.grid()).toContain('Up next, Strength session with Jordan, 1:00 PM, 60 min, no call link yet');
  });

  it('A8 cancelled from the card of one that was moved: the server is told which start was meant, so the moved one is not cancelled unseen', async () => {
    api.cancelSession.mockRejectedValue(Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { code: 'SESSION_MOVED' } } }));
    const go = answered();
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('jordan'));
    server = jordanAt('15 13:00', '15 14:00');
    await wait(61_000);
    await fireEvent.press(r.getByTestId('coach-cancel-session-jordan'));
    await go();
    await wait(100);
    expect(api.cancelSession.mock.calls[0]).toEqual(['jordan', { expected_start_at: jan('13 13:00').toISOString() }]);
  });
});
