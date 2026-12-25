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
let listeners: Record<string, (() => void)[]> = {};
beforeEach(() => {
  jest.useFakeTimers({ now: NOW }); listeners = {};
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
  const navigation = { addListener: (e: string, f: () => void) => { (listeners[e] ??= []).push(f); return () => undefined; }, setOptions: (o: { headerLeft?: () => React.ReactNode }) => { bar = o.headerLeft; }, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }) };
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
const LS = (name: string, what: unknown) => process.stdout.write(`\nLS>> ${name}: ${JSON.stringify(what)}\n`);
const later = async (...events: string[]) => { for (const e of events) { await act(async () => { (listeners[e] ?? []).forEach((f) => f()); }); await wait(100); } };
type P = Awaited<ReturnType<typeof mount>>;
const end = (p: Placed) => p.y + p.height;
/** The words that stand in the window of the page. */
const sight = (p: P, room: number) => {
  const all = p.lay();
  const list = all.findIndex((q) => q.part.props.testID === 'coach-calendar');
  const top = Math.min(p.at(), Math.max(0, all[list + 1].height - room)); // a page that has become shorter stops at its end
  return { top, words: all.filter((q) => q.part.type === 'Text' && drawn(q.part) && q.y >= top - 0.5 && end(q) <= top + room + 0.5).map((q) => drawn(q.part)) };
};
/** The coach slides the page as little as it takes to see the whole button. */
const reach = (p: P, room: number) => {
  const button = p.id('coach-move-send-jordan');
  const y = Math.max(p.at(), end(button) + 16 - room);
  if (y !== p.at()) (ScrollView.prototype.scrollTo as unknown as (o: { y: number }) => void)({ y });
};
const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eve', 'Flo', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kim', 'Leo', 'Max', 'Nia', 'Omar', 'Pat', 'Quin', 'Ruth', 'Sol', 'Tara', 'Uma', 'Vic', 'Wes', 'Xan'];
const busy = () => {
  let n = 0;
  return [13, 14, 15, 16].flatMap((d) => [10, 11, 14, 15, 16, 17].map((h) => ({ ...one(`${names[n++]} Reed`, 'Check-in call', `${d} ${h}:00`, `${d} ${h}:30`, { reschedulable: true }) })));
};
const SIZES = [[375, 543, 1], [375, 543, 1.3], [390, 659, 1]] as const;

describe('LS A: after a move that was taken, what stands in sight', () => {
  const run = async (name: string, tab: 'week' | 'day', from: string, day: number, time: string, [width, room, scale]: readonly [number, number, number]) => {
    const [d, h] = from.split(' ');
    held = [...busy(), session({ start_at: iso(from), end_at: iso(`${d} ${Number(h.split(':')[0]) + 1}:00`) })];
    open = ['13 13:30', '13 18:30', '14 12:30', '15 12:30', '16 12:30', '19 10:00', '19 11:00', '19 12:00', '19 13:00'];
    const p = await mount(width, room, scale);
    if (tab === 'day') await p.press('calendar-tab-day');
    await p.tell();
    await p.press('calendar-row-jordan');
    await p.tell();
    await p.press('coach-move-session-jordan');
    await p.tell();
    await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
    await p.choose(day, time);
    await fireEvent(p.view.getByTestId('time-choice'), 'touchEnd');
    await p.tell();
    reach(p, room);
    await p.tell();
    const before = sight(p, room);
    await p.send();
    await p.tell(); await wait(500); await p.tell();
    const after = sight(p, room);
    const row = p.id('calendar-row-jordan');
    const inSight = !!row && end(row) > after.top + 20 && row.y < after.top + room - 20;
    LS(name, { width, room, scale, bodies: bodies().length, row: p.row(), top: after.top, rowY: row?.y, rowEnd: row && end(row), inSight, movedWords: after.words.filter((w) => /Moved/.test(w)), jordan: after.words.filter((w) => /Jordan/.test(w)), first: after.words.slice(0, 6), before: before.words.slice(0, 3) });
    return { inSight, moved: after.words.some((w) => /Moved/.test(w)) };
  };
  it.each(SIZES)('A1 Week, today to Friday, %i by %i at %d', async (...size) => { await run('A1 week today->fri', 'week', '13 13:00', 15, '12:30', size); expect(1).toBe(1); });
  it.each(SIZES)('A2 Week, today to next week, %i by %i at %d', async (...size) => { await run('A2 week today->next week', 'week', '13 13:00', 19, '10:00', size); });
  it.each(SIZES)('A3 Week, Friday to next week, %i by %i at %d', async (...size) => { await run('A3 week fri->next week', 'week', '15 13:00', 19, '10:00', size); });
  it.each(SIZES)('A4 Week, Saturday to Thursday, %i by %i at %d', async (...size) => { await run('A4 week sat->thu', 'week', '16 13:00', 14, '12:30', size); });
  it.each(SIZES)('A5 Week, today to later today, %i by %i at %d', async (...size) => { await run('A5 week today->today', 'week', '13 13:00', 13, '18:30', size); });
  it.each(SIZES)('A6 Day, today to later today, %i by %i at %d', async (...size) => { await run('A6 day today->today', 'day', '13 13:00', 13, '18:30', size); });
  it.each(SIZES)('A7 Day, today to next week, %i by %i at %d', async (...size) => { await run('A7 day today->next week', 'day', '13 13:00', 19, '10:00', size); });
});

describe('LS B: no answer, and the week knows it later', () => {
  const lose = async (from: string, day: number, time: string) => {
    const [d, h] = from.split(' ');
    held = [session({ start_at: iso(from), end_at: iso(`${d} ${Number(h.split(':')[0]) + 1}:00`) }), one('Leo Park', 'Check-in call', '14 9:00', '14 9:30', { reschedulable: true })];
    open = ['13 14:00', '14 10:00', '14 11:00', '15 10:00', '15 11:00', '19 10:00'];
    api.rescheduleSession.mockImplementationOnce(async (id, { start_at, end_at }) => { take(id, { start_at, end_at }); throw offline(); });
    api.getSession.mockRejectedValue(offline());
    const p = await mount();
    await p.move();
    await p.choose(day, time);
    await p.send();
    return p;
  };
  const state = (p: P) => ({ row: p.row(), words: p.texts().filter((w) => !/^\d|^(Today|Tomorrow|\w{3} \d+)$/.test(w)), refused: p.view.queryByTestId('calendar-refused')?.props.children, button: p.there('coach-move-send-jordan') ? [p.go().accessibilityLabel, p.go().accessibilityState] : null });
  it('B1 a session of today moved to tomorrow', async () => {
    const p = await lose('13 13:00', 14, '10:00');
    LS('B1 at once', state(p));
    api.getSession.mockImplementation(async (id) => held.find((s) => s.id === id)!);
    await wait(61_000);
    LS('B1 after the week was read', state(p));
    await p.press('calendar-row-jordan');
    LS('B1 row closed', state(p));
    await p.press('calendar-row-jordan');
    LS('B1 row opened again', state(p));
  });
  it('B2 a session of tomorrow moved to Friday', async () => {
    const p = await lose('14 13:00', 15, '10:00');
    api.getSession.mockImplementation(async (id) => held.find((s) => s.id === id)!);
    await wait(61_000);
    LS('B2 after the week was read', state(p));
    await p.send();
    LS('B2 Try again', { ...state(p), bodies: bodies().length, said: said.mock.calls.flat() });
  });
  it('B3 to another week', async () => {
    const p = await lose('13 13:00', 19, '10:00');
    api.getSession.mockImplementation(async (id) => held.find((s) => s.id === id)!);
    await wait(61_000);
    LS('B3 after the week was read', state(p));
    await p.send();
    LS('B3 Try again', { ...state(p), bodies: bodies().length });
  });
  it('B4 the coach looks at another tab of the app and comes back', async () => {
    const p = await lose('13 13:00', 14, '10:00');
    api.getCoachCalendar.mockRejectedValue(offline());
    await later('blur', 'focus');
    await wait(5_000);
    LS('B4 back, still no connection', state(p));
  });
  it('B5 Keep it, while it is not known', async () => {
    const p = await lose('13 13:00', 14, '10:00');
    await p.press('coach-move-keep-jordan');
    LS('B5 kept', { ...state(p), bodies: bodies().length });
    await wait(61_000);
    LS('B5 after the week was read', state(p));
  });
});

describe('LS C: presses while the answer is on its way', () => {
  it('C1 another time is tapped, then the first was just taken', async () => {
    let no: (e: Error) => void = () => undefined;
    api.rescheduleSession.mockImplementation(() => new Promise((_ok, fail) => { no = fail; }));
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    await p.send();
    await p.press(`time-${iso('19 11:00')}`);
    LS('C1 on its way', [p.foot(), p.go().accessibilityLabel, p.go().accessibilityState]);
    await act(async () => no(refused(409, 'SLOT_TAKEN')));
    await wait();
    LS('C1 refused', p.foot());
  });
  it('C2 another time is tapped, then no answer, and it cannot be read; then it can', async () => {
    let no: (e: Error) => void = () => undefined;
    api.rescheduleSession.mockImplementationOnce((id, { start_at, end_at }) => new Promise((_ok, fail) => { take(id, { start_at, end_at }); no = fail; }));
    api.getSession.mockRejectedValueOnce(offline());
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    await p.send();
    await p.press(`time-${iso('19 11:00')}`);
    await act(async () => no(offline()));
    await wait();
    LS('C2 unsure', p.foot());
    await p.send();
    LS('C2 Try again', { foot: p.there('move-foot') ? p.foot() : null, row: p.row(), bodies: bodies().length });
  });
  it('C3 another time is tapped, then no answer and it was not moved', async () => {
    let no: (e: Error) => void = () => undefined;
    api.rescheduleSession.mockImplementationOnce(() => new Promise((_ok, fail) => { no = fail; }));
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    await p.send();
    await p.press(`time-${iso('19 11:00')}`);
    await act(async () => no(offline()));
    await wait();
    LS('C3 not moved', p.foot());
    await p.send();
    LS('C3 again', bodies());
  });
});

describe('LS D: the same refusal twice, the page slid away meanwhile', () => {
  it('D1', async () => {
    api.rescheduleSession.mockRejectedValue(offline());
    const p = await mount(375, 543, 1);
    await p.tell();
    await p.press('calendar-row-jordan'); await p.tell();
    await p.press('coach-move-session-jordan'); await p.tell();
    await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
    await p.choose(14, '10:00'); await p.tell();
    reach(p, 543);
    await p.send(); await p.tell();
    LS('D1 first', { at: p.at(), words: p.id('move-said').y, foot: p.foot().slice(0, 2) });
    let no: (e: Error) => void = () => undefined;
    api.rescheduleSession.mockImplementation(() => new Promise((_ok, fail) => { no = fail; }));
    await p.send();
    (ScrollView.prototype.scrollTo as unknown as (o: { y: number }) => void)({ y: 0 });
    await act(async () => no(refused(503, 'CALENDAR_BUSY')));
    await wait(); await p.tell();
    LS('D1 second', { at: p.at(), room: 543, words: p.id('move-said').y, foot: p.foot().slice(0, 2) });
  });
});

describe('LS E: the wrong session', () => {
  it('E1 the client moves it to the very time the coach picks; the client moves it and back; the answer SESSION_MOVED and it cannot be read', async () => {
    api.rescheduleSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
    api.getSession.mockRejectedValueOnce(offline());
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    take('jordan', { start_at: iso('14 11:00'), end_at: iso('14 12:00') }, 'client');
    api.getCoachCalendar.mockRejectedValue(offline());
    await p.send();
    LS('E1 cannot be read', [p.texts()[0], p.foot()]);
    await p.choose(19, '10:00');
    api.rescheduleSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
    await p.send();
    LS('E1 again', [p.texts()[0], p.foot(), bodies().map((b) => b.expected_start_at)]);
  });
  it('E2 the client cancels it between look and press', async () => {
    api.rescheduleSession.mockRejectedValueOnce(refused(409, 'SESSION_NOT_ACTIVE'));
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    held = held.filter((s) => s.id !== 'jordan');
    await p.send();
    LS('E2 cancelled', [p.row(), p.texts().filter((w) => !/^\d/.test(w))]);
  });
  it('E3 the client asks for another time, the coach on Day moves the request all the same', async () => {
    api.rescheduleSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
    const p = await mount();
    await p.press('calendar-tab-day');
    await p.move();
    await p.choose(19, '10:00');
    take('jordan', { start_at: iso('14 11:00'), end_at: iso('14 12:00') }, 'client');
    held = held.map((s) => (s.id === 'jordan' ? { ...s, status: 'requested' as const } : s));
    await p.send();
    LS('E3 asked', [p.row(), p.texts()[0], p.foot(), p.there('coach-move-send-jordan')]);
    await p.choose(19, '10:00');
    LS('E3 chosen', p.foot());
    await p.send();
    LS('E3 sent', [bodies(), p.row()]);
  });
});

describe('LS F: the night the hour comes twice', () => {
  it('F1 Nov 7 2027, 1:30 AM EDT and EST', async () => {
    jest.setSystemTime(new Date('2027-11-05T14:00:00Z'));
    held = [session({ start_at: '2027-11-07T05:30:00.000Z', end_at: '2027-11-07T06:30:00.000Z' })];
    api.getOpenSlots.mockImplementation(async () => ({ coach_id: 'coach-1', timezone: 'UTC', generated_at: '', slots: ['2027-11-07T05:30:00.000Z', '2027-11-07T06:30:00.000Z', '2027-11-08T15:00:00.000Z'].map((at) => ({ start_at: at, end_at: at })) }));
    const p = await mount(320, 444, 2);
    await p.move();
    LS('F1', p.texts());
    await p.press('time-2027-11-07T06:30:00.000Z');
    LS('F1 chosen', [p.foot(), p.go().accessibilityLabel]);
    await p.send();
    LS('F1 sent', [bodies(), p.row(), said.mock.calls.flat()]);
  });
});
