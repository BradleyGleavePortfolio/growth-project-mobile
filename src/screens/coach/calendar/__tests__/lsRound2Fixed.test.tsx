/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * COACH-SESSION-MOVE-M: a coach moves a session in its open row, on the real Calendar page. Only the server and the phone's own
 * picker are stand-ins. The number at the head of each case is the point of the order it holds; the last cases are laid out by the
 * phone's own engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, Alert, Dimensions, ScrollView, StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession, RescheduleSessionInput } from '../../../../api/schedulingApi';

jest.mock('../WeekPage', () => jest.requireActual('../WeekPageFixed'));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) =>
  require('react').createElement(require('react-native').View, { ...props, style: [props.style, { width: 310, height: props.display === 'inline' ? 380 : 216 }] }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), getOpenSlots: jest.fn(), getSession: jest.fn(), rescheduleSession: jest.fn(), cancelSession: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { jan, LINK, NOW, one, weekOf } from '../../../../testSupport/coachDay';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';
import { cardStyles } from '../RequestCard';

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
let listeners: Record<string, (() => void)[]> = {};
let animate = false;
beforeEach(() => {
  jest.useFakeTimers({ now: NOW }); // Wednesday, January 13, 9:41 AM
  listeners = {}; animate = false;
  held = [session(), one('Leo Park', 'Check-in call', '14 9:00', '14 9:30', { reschedulable: true })];
  open = [...[13, 14, 15, 16].map((h) => `13 ${h}:00`), '14 10:00', '14 11:00', ...Array.from({ length: 12 }, (_, i) => `19 ${8 + Math.floor(i / 2)}:${i % 2 ? 30 : '00'}`)];
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: '', stretches: weekOf(new Date(from)).stretches, full_days: [], sessions: held.filter((s) => s.start_at >= from && s.start_at < to) }) as never);
  api.listMySessions.mockImplementation(async (_n, o) => (o?.scope === 'past' ? [] : held.filter((s) => o?.status?.includes(s.status))));
  api.getOpenSlots.mockImplementation(async () => ({ coach_id: 'coach-1', timezone: 'UTC', generated_at: '', slots: open.map((at) => ({ start_at: iso(at), end_at: iso(at) })) }));
  api.getSession.mockImplementation(async (id) => held.find((s) => s.id === id)!);
  api.rescheduleSession.mockImplementation(async (id, { start_at, end_at }) => take(id, { start_at, end_at }));
  api.getAvailability.mockResolvedValue([]);
  api.listSessionTypes.mockResolvedValue([]);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(async () => !animate);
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
  const navigation = { addListener: (e: string, f: () => void) => { (listeners[e] ??= []).push(f); return () => undefined; }, setOptions: (o: { headerLeft?: () => React.ReactNode }) => { bar = o.headerLeft; }, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }) };
  let [scroll, moves] = [0, 0];
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
  const lay = () => onPhone([view.toJSON() as unknown as Part], size);
  const id = (testID: string) => lay().find((p) => p.part.props.testID === testID)!;
  let aim: number | null = null; // where an animated scroll is on its way to
  const put = (to: number) => {
    const parts = lay();
    const list = parts.findIndex((p) => p.part.props.testID === 'coach-calendar');
    scroll = Math.max(0, Math.min(to, parts[list + 1].height - room));
    (parts[list].part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } });
  };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y?: number; animated?: boolean }) => {
    if (o.y === undefined) return; // the row of days
    moves += 1;
    if (o.animated) aim = o.y; else { aim = null; put(o.y); }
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
    put, arrive: () => { if (aim !== null) put(aim); aim = null; }, room,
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


type P = Awaited<ReturnType<typeof mount>>;
const DAY = ['Wed', 'Thu', 'Fri', 'Sat'];
const others = (many: number) => [13, 14, 15, 16].flatMap((d) => [10, 11, 14, 15, 16, 17].slice(0, many).map((h) => one('Ana Reed', 'Check-in call', `${d} ${h}:00`, `${d} ${h}:30`, { id: `ana-${d}-${h}`, reschedulable: true })));
const texts = (p: P) => p.lay().filter((q) => q.part.type === 'Text');
const told = (p: P) => [...texts(p).map((q) => drawn(q.part)).filter((w) => /^Moved to /.test(w)), ...(p.there('calendar-row-jordan') ? [p.row()] : [])].flatMap((w) => w.match(/Moved to [^.]*\./) ?? []);
/** What the glass shows of the words and of the row. */
const glass = (p: P) => {
  const parts = p.lay();
  const top = Math.min(p.at(), Math.max(0, parts[parts.findIndex((q) => q.part.props.testID === 'coach-calendar') + 1].height - p.room));
  const seen = (q: Placed) => q.y >= top - 0.5 && q.y + q.height <= top + p.room + 0.5;
  const row = p.id('calendar-row-jordan');
  return { words: texts(p).filter((q) => /^Moved to /.test(drawn(q.part))).map((q) => [drawn(q.part), seen(q)]), row: seen(row), off: [Math.round(row.y - top), Math.round(row.y + row.height - top)] };
};
const WAS = { ...LINK, moved_by_role: 'client' as const, moved_from_start_at: iso('11 9:00') };
interface Go { from: number; to: number; many: number; size: [number, number, number]; over?: Partial<CoachingSession>; between?: boolean; at?: 'high' | 'low'; drag?: boolean }
async function goes({ from, to, many, size, over = {}, between = false, at = 'low', drag = false }: Go) {
  held = [...others(many), session({ start_at: iso(`${from} 13:00`), end_at: iso(`${from} 14:00`), ...over })];
  open = ['13 12:30', '14 12:30', '15 12:30', '16 12:30', '13 18:00', '16 18:00'];
  let done: () => void = () => undefined;
  api.rescheduleSession.mockImplementation((id, { start_at, end_at }) => new Promise((ok) => { done = () => ok(take(id, { start_at, end_at })); }));
  const p = await mount(...size);
  const lie = async () => { await p.tell(); await act(async () => p.arrive()); await p.tell(); };
  await lie();
  await p.press('calendar-row-jordan'); await lie();
  await p.press('coach-move-session-jordan'); await lie();
  await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
  await p.choose(to, to === from ? '18:00' : '12:30');
  await fireEvent(p.view.getByTestId('time-choice'), 'touchEnd'); await lie();
  const button = p.id('coach-move-send-jordan');
  await act(async () => p.put(at === 'high' ? button.y - 4 : Math.max(p.at(), button.y + button.height + 16 - p.room)));
  await p.send(); await lie();
  if (drag) await act(async () => { (p.id('coach-calendar').part.props.onScrollBeginDrag as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: 0 } } }); p.put(0); });
  const before = p.moves();
  await act(async () => done()); // the answer: the page draws, the week in hand comes a moment later
  if (between) await p.tell();
  await wait(500); await p.tell(); await act(async () => p.arrive()); await p.tell();
  expect(bodies()).toHaveLength(1);
  return { p, moved: p.moves() - before, ...glass(p) };
}
const words = (to: number, from: number) => [[`Moved to ${DAY[to - 13]}, Jan ${to}, ${to === from ? '6:00' : '12:30'} PM.`, true]];
const LONG = { client_name: 'Maximiliana-Konstantina Featherstonehaugh', title: 'A long talk about the plan for the next twelve weeks', session_type: { ...KIND, name: 'A long talk about the plan for the next twelve weeks' } };

describe('A the answer on the glass, the layout told after the week in hand', () => {
  const cases = ([[375, 543, 1], [375, 543, 1.3], [375, 543, 2], [390, 659, 1], [390, 659, 2], [320, 444, 1], [320, 444, 1.3], [320, 444, 2]] as [number, number, number][])
    .flatMap((size) => ([[13, 16], [16, 14], [13, 13]] as const).flatMap(([from, to]) => (['high', 'low'] as const).map((at) => ({ size, from, to, at }))));
  it.each(cases)('A1 $size $from to $to, button $at, long names, six a day', async ({ size, from, to, at }) => {
    const { words: w, row, off } = await goes({ size, from, to, at, many: 6, over: LONG });
    expect({ w, row, off }).toEqual({ w: words(to, from), row: true, off });
  });
  it.each(cases.filter((c) => c.size[2] !== 1.3 && c.at === 'low'))('A2 $size $from to $to: moved by the client before', async ({ size, from, to }) => {
    const { words: w, row, off } = await goes({ size, from, to, many: 6, over: WAS });
    expect({ w, row, off }).toEqual({ w: words(to, from), row: true, off });
  });
});

describe('B the phone tells the layout before the week in hand has the new time', () => {
  const cases = [false, true].flatMap((slow) => ([[375, 543, 1], [375, 543, 1.3], [390, 659, 1]] as [number, number, number][])
    .flatMap((size) => ([[13, 14], [13, 16], [14, 16], [16, 14], [13, 13]] as const).flatMap(([from, to]) => ([['new', {}], ['moved before', WAS]] as const).map(([name, over]) => ({ slow, size, from, to, name, over })))));
  it.each(cases)('B $name, animated $slow, $size, $from to $to', async ({ slow, size, from, to, over }) => {
    animate = slow;
    const { words: w, row, off } = await goes({ size, from, to, many: 5, over, between: true });
    expect({ w, row, off }).toEqual({ w: words(to, from), row: true, off });
  });
});

describe('C still when nothing moved', () => {
  it('C1 the coach has slid away while it was on its way: the page does not follow', async () => {
    const { p, moved } = await goes({ size: [375, 543, 1], from: 13, to: 16, many: 5, drag: true });
    expect([moved, p.at()]).toEqual([0, 0]);
  });
  it.each([13, 14])('C2 read again twice after the answer: the page stays where the coach put it (from %i)', async (from) => {
    const { p } = await goes({ size: [375, 543, 1], from, to: 16, many: 5 });
    await act(async () => p.put(0));
    const n = p.moves();
    await wait(61_000); await p.tell(); await wait(61_000); await p.tell();
    expect([p.moves() - n, p.at(), told(p)]).toEqual([0, 0, ['Moved to Sat, Jan 16, 12:30 PM.']]);
  });
  it('C3 refused: only the button and its words come', async () => {
    held = [...others(5), session()]; open = ['14 12:30'];
    api.rescheduleSession.mockRejectedValue(refused(409, 'SLOT_TAKEN'));
    const p = await mount(375, 543, 1);
    await p.tell(); await p.press('calendar-row-jordan'); await p.tell(); await p.press('coach-move-session-jordan'); await p.tell();
    await p.choose(14, '12:30'); await p.tell();
    const b = p.id('coach-move-send-jordan'); await act(async () => p.put(b.y + b.height + 16 - 543));
    await p.send(); await p.tell();
    const [after, top] = [p.id('coach-move-send-jordan'), p.at()];
    expect([told(p), p.foot().slice(0, 1), after.y >= top && after.y + after.height <= top + 543]).toEqual([[], ['12:30 PM was just taken. Pick a different time.'], true]);
  });
});

describe('D who moved it, on Week and Day', () => {
  it.each(['calendar-tab-week', 'calendar-tab-day'] as const)('D1 %s', async (tab) => {
    held = [session({ start_at: iso('13 16:00'), end_at: iso('13 17:00'), moved_by_role: 'client', moved_from_start_at: iso('15 9:00') }), one('Leo Park', 'Check-in call', '13 14:00', '13 15:00'),
      one('Mia Berg', 'Check-in call', '13 11:00', '13 12:00', { moved_by_role: 'coach', moved_from_start_at: iso('13 9:50') })];
    const p = await mount();
    await p.press(tab);
    const all = texts(p).map((q) => drawn(q.part)).join(' | ');
    expect([p.row(), p.row('leo'), p.row('mia')]).toEqual([expect.stringContaining('Moved by Jordan from Fri'), expect.not.stringContaining('Moved'), expect.stringContaining('Moved by you from Wed')]);
    expect(all).toMatch(/[Mm]oved by Jordan from Fri/); expect(all).toMatch(/[Mm]oved by you from Wed/); expect(all.match(/[Mm]oved by/g)).toHaveLength(2);
  });
});

describe('E the old answer', () => {
  const once = async (tab = 'calendar-tab-week') => { const p = await mount(); await p.press(tab); await p.move(); await p.choose(14, '10:00'); await p.send(); expect(new Set(told(p))).toEqual(new Set(['Moved to Thu, Jan 14, 10:00 AM.'])); return p; };
  it('E1 a second session is moved: only its own answer', async () => {
    const p = await once();
    await p.press('calendar-row-leo'); expect(told(p)).toEqual([]);
    await p.press('coach-move-session-leo'); await p.press('time-day-2027-01-14'); await p.press(`time-${iso('14 11:00')}`); await p.press('coach-move-send-leo'); await wait(500);
    expect([told(p), p.row('leo')]).toEqual([['Moved to Thu, Jan 14, 11:00 AM.'], expect.stringContaining('Moved by you from Thu')]);
    await wait(61_000); expect(told(p)).toEqual(['Moved to Thu, Jan 14, 11:00 AM.']);
  });
  it('E2 back to the first time', async () => {
    const p = await once();
    await p.press('calendar-row-jordan'); await p.press('coach-move-session-jordan'); await p.press('time-day-2027-01-13'); await p.press(`time-${iso('13 13:00')}`); await p.send();
    expect([told(p), p.row(), bodies()[1].expected_start_at]).toEqual([['Moved to Wed, Jan 13, 1:00 PM.'], expect.stringContaining('1:00 PM, Moved by you from Thu'), iso('14 10:00')]);
    await wait(61_000); expect(told(p)).toEqual(['Moved to Wed, Jan 13, 1:00 PM.']);
  });
  it.each(['calendar-tab-week', 'calendar-tab-day'])('E3 %s: the week on and back, or another tab and back', async (tab) => {
    const p = await once(tab);
    if (tab === 'calendar-tab-week') { await p.turn(1); await wait(500); await p.turn(0); } else { await p.press('calendar-tab-week'); await p.press(tab); }
    await wait(500); await wait(61_000); expect(told(p)).toEqual([]);
  });
  it.each(['calendar-tab-week', 'calendar-tab-day'])('E4 %s: out of view and back', async (tab) => {
    const p = await once(tab);
    await act(async () => { listeners.blur.forEach((f) => f()); }); await wait(500);
    take('jordan', { start_at: iso('15 11:00'), end_at: iso('15 12:00') }, 'client');
    await act(async () => { listeners.focus.forEach((f) => f()); });
    expect(told(p)).toEqual([]); await wait(500); expect(told(p)).toEqual([]);
  });
  it('E5 the next reads fail: it stays, and it is true', async () => {
    const p = await once();
    api.getCoachCalendar.mockRejectedValue(offline()); await wait(61_000);
    expect(told(p)).toEqual(['Moved to Thu, Jan 14, 10:00 AM.']);
  });
  it('E6 on Day: the client brings it back to this day', async () => {
    const p = await once('calendar-tab-day');
    take('jordan', { start_at: iso('13 16:00'), end_at: iso('13 17:00') }, 'client'); await wait(61_000);
    expect([told(p), p.row()]).toEqual([[], expect.stringContaining('Moved by Jordan from Thu')]);
  });
  it('E7 cancelled by the coach here, then nothing of the move is left', async () => {
    const p = await once();
    held = held.map((s) => (s.id === 'jordan' ? { ...s, status: 'canceled' as const } : s));
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: '', stretches: [], full_days: [], sessions: held.filter((s) => s.status !== 'canceled' && s.start_at >= from && s.start_at < to) }) as never);
    await wait(61_000);
    expect([told(p), p.there('calendar-row-jordan')]).toEqual([[], false]);
  });
});

describe('PRINT', () => {
  it('P1 moved to another week, then moved again there by the client', async () => {
    const p = await mount(); await p.move(); await p.choose(19, '10:00'); await p.send();
    take('jordan', { start_at: iso('20 9:00'), end_at: iso('20 10:00') }, 'client'); await wait(61_000);
    expect({ told: told(p), row: p.row() }).toEqual('PRINT');
  });
  it('P2 Day, from 10:00 AM to 4:30 PM', async () => {
    const out: unknown[] = [];
    for (const size of [[375, 543, 1], [375, 543, 1.3], [390, 659, 1], [390, 659, 1.3]] as [number, number, number][]) {
      held = [session({ start_at: iso('13 10:00'), end_at: iso('13 11:00') }), one('Leo Park', 'Check-in call', '13 14:30', '13 15:00', LINK)]; open = ['13 16:30'];
      const p = await mount(...size);
      await p.tell(); await p.press('calendar-tab-day'); await p.tell(); await p.press('calendar-row-jordan'); await p.tell(); await p.press('coach-move-session-jordan'); await p.tell();
      await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
      await p.press(`time-${iso('13 16:30')}`); await fireEvent(p.view.getByTestId('time-choice'), 'touchEnd'); await p.tell();
      const b = p.id('coach-move-send-jordan'); await act(async () => p.put(Math.max(p.at(), b.y + b.height + 16 - size[1])));
      await p.send(); await p.tell(); await wait(500); await p.tell();
      const top = p.at();
      const pinned = p.id('calendar-pinned');
      out.push({ size, off: glass(p).off, pinned: Math.round(pinned.height), seen: texts(p).filter((q) => q.y >= top + pinned.height && q.y + q.height <= top + size[1]).map((q) => drawn(q.part)).join(' | '), said: said.mock.calls.at(-1)?.[0] });
      await cleanup();
    }
    expect(out).toEqual('PRINT');
  });
});
