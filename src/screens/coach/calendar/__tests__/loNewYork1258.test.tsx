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


import { weekOf } from '../../../../testSupport/coachDay';
const end = (p: Placed) => p.y + p.height;
/** What stands in sight once the page is as short as it is now: a phone never shows more than the end of the page. */
async function sight(p: Awaited<ReturnType<typeof mount>>, room: number, name = 'jordan') {
  await p.tell();
  const parts = p.lay();
  const list = parts.findIndex((q) => q.part.props.testID === 'coach-calendar');
  const at = Math.max(0, Math.min(p.at(), parts[list + 1].height - room));
  const r = p.id(`calendar-row-${name}`);
  return { at: Math.round(at), top: Math.round(r.y - at), end: Math.round(end(r) - at), room, inSight: r.y - at >= -0.5 && end(r) - at <= room + 0.5 };
}
const FULL = () => [...weekOf(jan('11')).sessions, ...weekOf(jan('18')).sessions].map((s) => ({ ...s, reschedulable: s.status === 'scheduled', session_type: s.id === 'jordan' ? KIND : s.session_type })) as CoachingSession[];

describe('LO what the coach reads after a move', () => {
  it.each<[string, Partial<CoachingSession>, number, string]>([
    ['within today', {}, 13, '16:00'],
    ['from Friday to today', { start_at: iso('15 13:00'), end_at: iso('15 14:00') }, 13, '16:00'],
    ['from today to Thursday', {}, 14, '10:00'],
  ])('LO-A %s: the row at its new place says that it was moved', async (_n, over, day, time) => {
    held = held.map((s) => (s.id === 'jordan' ? { ...s, ...over } : s));
    const p = await mount();
    await p.move();
    await p.choose(day, time);
    await p.send();
    expect(p.row()).toContain('Moved by you from');
  });
  it('LO-A2 within today on Day', async () => {
    const p = await mount();
    await p.press('calendar-tab-day');
    await p.move();
    await p.choose(13, '16:00');
    await p.send();
    expect(p.row()).toContain('Moved');
  });

  const ROOMS = [[375, 543, 1], [375, 543, 1.3], [390, 659, 1], [320, 444, 1.3]] as const;
  const TO = [[13, '16:00'], [14, '10:00'], [15, '17:00'], [16, '9:00'], [19, '10:00']] as const;
  it.each(ROOMS.flatMap((r) => TO.map((t) => [...r, ...t] as const)))('LO-B Week, %i wide, room %i, text %d: moved to Jan %i %s, the row that tells it is in sight', async (width, room, scale, day, time) => {
    held = FULL();
    open = ['13 14:00', '13 16:00', '14 10:00', '15 17:00', '16 9:00', '16 10:00', '19 8:00', '19 9:00', '19 10:00'];
    const p = await mount(width, room, scale);
    await p.tell();
    await p.press('calendar-row-jordan');
    await p.tell();
    await p.press('coach-move-session-jordan');
    await p.tell();
    await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
    await p.choose(day, time);
    await p.tell();
    await p.send();
    const s = await sight(p, room);
    expect({ ...s, says: p.row() }).toEqual({ ...s, inSight: true, says: p.row() });
  });
  it.each(ROOMS.flatMap((r) => ([[13, '16:00'], [14, '10:00'], [19, '10:00']] as const).map((t) => [...r, ...t] as const)))('LO-C Day, %i wide, room %i, text %d: moved to Jan %i %s, the answer is in sight', async (width, room, scale, day, time) => {
    held = FULL();
    open = ['13 14:00', '13 16:00', '14 10:00', '19 10:00'];
    const p = await mount(width, room, scale);
    await p.press('calendar-tab-day');
    await p.tell();
    await p.press('calendar-row-jordan');
    await p.tell();
    await p.press('coach-move-session-jordan');
    await p.tell();
    await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
    await p.choose(day, time);
    await p.tell();
    await p.send();
    const s = await sight(p, room);
    const under = p.there('calendar-day-answer') ? p.id('calendar-day-answer') : null;
    const card = under ? [Math.round(under.y - s.at), Math.round(end(under) - s.at)] : null;
    expect({ ...s, card, ok: card ? card[1] <= room && card[0] >= 0 : s.inSight, says: p.row() }).toEqual({ ...s, card, ok: true, says: p.row() });
  });
});

describe('LO what a finger and VoiceOver meet', () => {
  it.each([[320, 1], [320, 1.3], [320, 2], [375, 1], [375, 1.3], [390, 1], [390, 2]])('LO-D %i wide, text at %d: every press area in the moving is 44 or more both ways', async (width, scale) => {
    const p = await mount(width, 700, scale);
    await p.move();
    await p.choose(19, '10:00');
    const box = p.id('coach-move-jordan');
    const small = p.lay().filter((q) => ['button', 'radio', 'tab'].includes(q.part.props.accessibilityRole as string) && q.y >= box.y && end(q) <= end(box) + 0.5 && (q.width < 43.99 || q.height < 43.99));
    expect(small.map((q) => [q.part.props.accessibilityLabel, Math.round(q.width), Math.round(q.height)])).toEqual([]);
  });
  it('LO-E the order VoiceOver goes', async () => {
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    const out: string[] = [];
    const walk = (n: Part | string) => {
      if (typeof n === 'string') return;
      const q = n.props;
      if (q.accessibilityElementsHidden || q['aria-hidden']) return;
      const own = q.accessible !== false && (q.accessibilityLabel || n.type === 'Text');
      if (own && q.accessibilityRole !== 'radiogroup') { out.push(`${q.accessibilityRole ?? 'text'}: ${plain(String(q.accessibilityLabel ?? drawn(n)))}${q.accessibilityState ? ` ${JSON.stringify(q.accessibilityState)}` : ''}`); return; }
      (n.children ?? []).forEach((c) => walk(c as Part));
    };
    const find = (n: Part): Part | null => (typeof n === 'string' ? null : n.props.testID === 'coach-move-jordan' ? n : (n.children ?? []).map((c) => find(c as Part)).find(Boolean) ?? null);
    walk(find(p.view.toJSON() as unknown as Part)!);
    expect(out).toEqual(['LO-E prints the list']);
  });
});

describe('LO attacks', () => {
  it('LO-F the answer comes while another tab of the app stands, and the row says it when the coach is back', async () => {
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    await p.send();
    expect(p.row()).toContain('Moved to Tue, Jan 19, 10:00 AM.');
    await wait(130_000);
    expect(p.row()).toContain('Moved to Tue, Jan 19, 10:00 AM.');
  });
  it('LO-G moved twice: the second says from the first new time, and sends it', async () => {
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
    expect(p.row()).toContain('Moved by you from Thu');
  });
  it('LO-H the client moves it back while the coach still looks at "Moved to": what does the old row say', async () => {
    const p = await mount();
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    take('jordan', { start_at: iso('21 9:00'), end_at: iso('21 10:00') }, 'client');
    await wait(61_000);
    expect(p.there('calendar-row-jordan') ? p.row() : 'no row').toBe('no row');
  });
  it('LO-I the client cancels it after the coach moved it in the week', async () => {
    const p = await mount();
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    held = held.filter((s) => s.id !== 'jordan');
    await wait(61_000);
    expect(p.there('calendar-row-jordan') ? p.row() : 'no row').toBe('no row');
  });
  it('LO-J a week that is read late does not put the old time back', async () => {
    const p = await mount();
    await p.move();
    await p.choose(14, '10:00');
    const old = held;
    let late: () => void = () => undefined;
    api.getCoachCalendar.mockImplementationOnce((from, to) => new Promise((ok) => { late = () => ok({ from, to, timezone: 'UTC', generated_at: '', stretches: [], full_days: [], sessions: old.filter((s) => s.start_at >= from && s.start_at < to) } as never); }));
    await wait(61_000); // this read hangs
    await p.send();
    await act(async () => late());
    await wait(100);
    expect(p.row()).toContain('Thu 14, 10:00 AM');
  });
});
