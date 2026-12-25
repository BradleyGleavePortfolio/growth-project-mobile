/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * COACH-SESSION-MOVE-M: a coach moves a session in its open row, on the real Calendar page. Only the server and the phone's own
 * picker are stand-ins. The number at the head of each case is the point of the order it holds; the last cases are laid out by the
 * phone's own engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, Dimensions, ScrollView, StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession, RescheduleSessionInput } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) =>
  require('react').createElement(require('react-native').View, { ...props, style: [props.style, { width: 310, height: props.display === 'inline' ? 380 : 216 }] }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), getOpenSlots: jest.fn(), getSession: jest.fn(), rescheduleSession: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { calendarErrorMessage } from '../../../../calendar/schedulingErrors';
import { asks, jan, NOW, one } from '../../../../testSupport/coachDay';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const KIND = { id: 'kind-60', name: 'Strength session', duration_minutes: 60, auto_approve: true, is_welcome: false, archived: false };
const iso = (at: string) => jan(at).toISOString();
const session = (over: Partial<CoachingSession> = {}) => one('Jordan Fox', 'Strength session', '13 13:00', '13 14:00', { reschedulable: true, session_type: KIND, ...over });
const refused = (status: number, code?: string) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: { code } } });
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
/** What the server holds. */
let held: CoachingSession[];
let open: string[];
const take = (id: string, input: Partial<RescheduleSessionInput>, by: 'coach' | 'client' = 'coach') => {
  held = held.map((s) => (s.id === id ? { ...s, ...input, moved_from_start_at: s.start_at, moved_by_role: by } : s));
  return held.find((s) => s.id === id)!;
};
let clients: QueryClient[] = [];
let said: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers({ now: NOW }); // Wednesday, January 13, 9:41 AM
  held = [session(), one('Leo Park', 'Check-in call', '14 9:00', '14 9:30', { reschedulable: true })];
  open = [...[13, 14, 15, 16].map((h) => `13 ${h}:00`), '14 10:00', '14 11:00', ...Array.from({ length: 12 }, (_, i) => `19 ${8 + Math.floor(i / 2)}:${i % 2 ? 30 : '00'}`)];
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: '', stretches: [], full_days: [], sessions: held.filter((s) => s.start_at >= from && s.start_at < to) }) as never);
  api.listMySessions.mockImplementation(async (_n, o) => (o?.scope === 'past' ? [] : held.filter((s) => o?.status?.includes(s.status))));
  api.getOpenSlots.mockImplementation(async () => ({ coach_id: 'coach-1', timezone: 'UTC', generated_at: '', slots: open.map((at) => ({ start_at: iso(at), end_at: iso(at) })) }));
  api.getSession.mockImplementation(async (id) => held.find((s) => s.id === id)!);
  api.rescheduleSession.mockImplementation(async (id, { start_at, end_at }) => take(id, { start_at, end_at }));
  api.getAvailability.mockResolvedValue([]);
  api.listSessionTypes.mockResolvedValue([]);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); clients.forEach((c) => c.clear()); clients = []; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const plain = (words: string) => words.replace(/\u00A0/g, ' ');
const drawn = (p: Part | string): string => (typeof p === 'string' ? plain(p) : (p.children ?? []).map(drawn).join(''));
const hidden = { includeHiddenElements: true };

/** The page on a phone with `room` points between the bar and the tabs of the app. */
async function mount(width = 390, room = 659, fontScale = 1) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  let bar: (() => React.ReactNode) | undefined;
  const navigation = { addListener: () => () => undefined, setOptions: (o: { headerLeft?: () => React.ReactNode }) => { bar = o.headerLeft; }, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }) };
  let [scroll, moves] = [0, 0];
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
  const lay = () => onPhone([view.toJSON() as unknown as Part], size);
  const id = (testID: string) => lay().find((p) => p.part.props.testID === testID)!;
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y?: number }) => {
    if (o.y === undefined) return; // the row of days
    const parts = lay();
    const list = parts.findIndex((p) => p.part.props.testID === 'coach-calendar');
    [scroll, moves] = [Math.max(0, Math.min(o.y, parts[list + 1].height - room)), moves + 1];
    (parts[list].part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } });
  }) as never);
  type Inst = { props: Record<string, unknown> };
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: Inst, to: Inst, done: (...at: number[]) => void) {
    const [a, b] = [this, to].map(({ props }) => lay().find((p) => p.part.type === 'View' && (props.testID ? p.part.props.testID === props.testID : p.part.props.onLayout === props.onLayout))!);
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  const heard = new Map<string, string>();
  /** What the phone tells after it has laid out, each part whose place has changed. */
  const tell = () => act(async () => {
    const seen = new Set<string>();
    lay().forEach((p, i, all) => {
      const up = all.find((q) => (q.part.children ?? []).includes(p.part));
      const key = String(p.part.props.testID ?? `in ${up?.part.props.testID ?? ''} ${up?.part.children?.indexOf(p.part)}`);
      if (!p.part.props.onLayout) return;
      seen.add(key);
      const layout = { x: p.x - (up?.x ?? 0), y: p.y - (up?.y ?? 0), width: p.width, height: p.height };
      if (heard.get(key) !== JSON.stringify(layout)) { heard.set(key, JSON.stringify(layout)); (p.part.props.onLayout as (e: object) => void)({ nativeEvent: { layout } }); }
    });
    for (const key of heard.keys()) if (!seen.has(key)) heard.delete(key);
  });
  await wait();
  const press = async (testID: string) => { await fireEvent.press(view.getByTestId(testID)); await wait(500); };
  const box = () => view.queryByTestId('calendar-open') ?? view.queryByTestId('coach-agenda-jordan');
  const go = () => view.getByTestId('coach-move-send-jordan').props;
  return {
    view, lay, id, tell, press, box, go, at: () => scroll, moves: () => moves,
    texts: () => { const all = box(); return all ? within(all).queryAllByText(/./, hidden).map((n) => plain([n.props.children].flat(9).join(''))) : []; },
    labels: () => within(box()!).getAllByRole('button').map((n) => n.props.accessibilityLabel),
    move: async () => { await press('calendar-row-jordan'); await press('coach-move-session-jordan'); },
    /** A day and a time of the list. */
    choose: async (day: number, time: string) => { await press(`time-day-2027-01-${day}`); await press(`time-${iso(`${day} ${time}`)}`); },
    /** A moment by the phone's own calendar and wheels. */
    wheels: async (to: string | Date) => {
      await press('time-other');
      for (let i = 0; i < 2; i++) { await act(async () => view.getByTestId('time-wheels').props.onValueChange({}, typeof to === 'string' ? jan(to) : to)); await press('time-wheels-done'); }
    },
    send: async () => { await fireEvent.press(view.getByTestId('coach-move-send-jordan')); await wait(500); },
    foot: () => within(view.getByTestId('move-foot')).queryAllByText(/./, hidden).map((n) => plain(String(n.props.children))),
    row: (name = 'jordan') => plain(view.getByTestId(`calendar-row-${name}`).props.accessibilityLabel),
    /** Whether it stands there: never the element itself, which no failing case could print. */
    there: (testID: string) => !!view.queryByTestId(testID), opened: () => !!box(),
    /** The arrows of the bar: 0 a week back, 1 a week on. */
    turn: (arrow: 0 | 1) => act(async () => { (bar?.() as { props: { children: { props: { onPress: () => void } }[] } }).props.children[arrow].props.onPress(); await jest.advanceTimersByTimeAsync(0); }),
  };
}
const bodies = () => api.rescheduleSession.mock.calls.map(([, input]) => input);
const TUE = { start_at: iso('19 10:00'), end_at: iso('19 11:00'), expected_start_at: iso('13 13:00') };


const show = (what: unknown) => expect(what).toEqual('PRINTED');
it('LO-G moved twice: the second goes by the first new time', async () => {
  const p = await mount();
  await p.move();
  await p.choose(14, '10:00');
  await p.send();
  await p.move();
  expect(p.texts()[0]).toBe('Now Thu, 10:00 AM');
  await p.choose(19, '10:00');
  await p.send();
  expect(bodies()[1]).toEqual({ ...TUE, expected_start_at: iso('14 10:00') });
  expect(p.row()).toContain('Moved to Tue, Jan 19, 10:00 AM.');
  await p.turn(1);
  await wait(200);
  expect(p.row()).toContain('Moved by you from Thu');
});
it('LO-K the client cancels between the look and the press', async () => {
  api.rescheduleSession.mockRejectedValue(refused(409, 'SESSION_NOT_ACTIVE'));
  const p = await mount();
  await p.move();
  await p.choose(14, '10:00');
  held = held.filter((s) => s.id !== 'jordan');
  await p.send();
  await wait(200);
  show([p.row(), p.texts(), p.labels(), p.go()?.accessibilityState]);
});
it('LO-L on Week the client asks for another time: what stands then', async () => {
  api.rescheduleSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
  const p = await mount();
  await p.move();
  await p.choose(19, '10:00');
  take('jordan', { start_at: iso('14 11:00'), end_at: iso('14 12:00') }, 'client');
  held = held.map((s) => (s.id === 'jordan' ? { ...s, ...asks('14 9:00') } : s));
  await p.send();
  await wait(200);
  show([p.row(), p.texts(), p.labels()]);
});
it('LO-M no answer, not readable, taken by the server; the coach presses Keep it at 1:00 PM; then the phone is back', async () => {
  api.rescheduleSession.mockImplementationOnce(async (id, { start_at, end_at }) => { take(id, { start_at, end_at }); throw offline(); });
  api.getSession.mockRejectedValue(offline());
  const back = api.getCoachCalendar.getMockImplementation()!;
  const p = await mount();
  await p.move();
  await p.choose(19, '10:00');
  api.getCoachCalendar.mockRejectedValue(offline());
  await p.send();
  const unsure = p.foot();
  await p.press('coach-move-keep-jordan');
  const kept = [p.row(), p.texts(), p.there('calendar-refused')];
  api.getCoachCalendar.mockImplementation(back);
  await wait(61_000);
  await wait(3_000);
  show([unsure, kept, p.row(), p.opened() ? p.labels() : 'closed']);
});
it('LO-N the older list right after the answer: the time on the card and the words', async () => {
  api.getCoachCalendar.mockRejectedValue(refused(404));
  const p = await mount();
  await p.press('coach-move-session-jordan');
  await p.choose(14, '10:00');
  api.listMySessions.mockImplementation(() => new Promise(() => undefined));
  await p.send();
  show([p.texts()]);
});
it('LO-P a link that is being saved: the door waits; the move of a session with a half typed link keeps the box', async () => {
  const p = await mount();
  await p.press('calendar-row-jordan');
  expect(p.labels()).toContain('Move Strength session');
  await p.press('coach-move-session-jordan');
  await p.press('time-other');
  await p.press('calendar-tab-day');
  await p.press('calendar-tab-week');
  expect(p.opened()).toBe(false);
});
