/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * LS round 1 on growth-project-mobile#1258: the answer to a move that was taken has to be seen without a scroll. The page and its
 * stand-ins are those of moveInRow.test.tsx; the page is laid out by the phone's own engine (testSupport/phoneScreen.ts).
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

jest.mock('../WeekPage', () => jest.requireActual('../WeekPageLs'));
import { schedulingApi } from '../../../../api/schedulingApi';
import { jan, NOW, one } from '../../../../testSupport/coachDay';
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
/** Wednesday to Saturday, `a` sessions a day besides Jordan's. */
const week = (a: number) => {
  let n = 0;
  return [13, 14, 15, 16].flatMap((d) => [10, 11, 14, 15, 16, 17].slice(0, a).map((h) => one(`${names[n++]} Reed`, 'Check-in call', `${d} ${h}:00`, `${d} ${h}:30`, { reschedulable: true })));
};
const moveIt = async (a: number, from: string, day: number, width: number, room: number, scale: number) => {
  held = [...week(a), session({ start_at: iso(`${from} 13:00`), end_at: iso(`${from} 14:00`) })];
  open = ['14 12:30', '15 12:30', '16 12:30', '19 10:00'];
  const p = await mount(width, room, scale);
  await p.tell();
  await p.press('calendar-row-jordan'); await p.tell();
  await p.press('coach-move-session-jordan'); await p.tell();
  await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
  await p.choose(day, '12:30');
  await fireEvent(p.view.getByTestId('time-choice'), 'touchEnd'); await p.tell();
  reach(p, room); await p.tell();
  await p.send(); await p.tell(); await wait(500); await p.tell();
  expect(bodies()).toHaveLength(1);
  expect(p.row()).toContain('Moved by you from');
  return sight(p, room).words.filter((w) => /Moved (by you from|to)/.test(w));
};

it.each([
  ['today to Friday', '13', 15, 375, 543, 1], ['today to Friday', '13', 15, 375, 543, 1.3], ['today to Friday', '13', 15, 390, 659, 1],
  ['Saturday back to Thursday', '16', 14, 375, 543, 1], ['Saturday back to Thursday', '16', 14, 375, 543, 1.3], ['Saturday back to Thursday', '16', 14, 390, 659, 1],
] as const)('LS a session moved within the week says so without a scroll: %s, %s to %i, %i by %i, text at %d', async (_name, from, day, width, room, scale) => {
  expect(await moveIt(6, from, day, width, room, scale)).not.toEqual([]);
});
