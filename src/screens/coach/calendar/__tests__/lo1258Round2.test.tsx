/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * Review LO of growth-project-mobile#1258, round 2: attacks on fix round 1. Its phone and server are those of:
 * COACH-SESSION-MOVE-M: a coach moves a session in its open row, on the real Calendar page. Only the server and the phone's own
 * picker are stand-ins. The number at the head of each case is the point of the order it holds; the last cases are laid out by the
 * phone's own engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, Dimensions, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession, RescheduleSessionInput } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) =>
  require('react').createElement(require('react-native').View, { ...props, style: [props.style, { width: 310, height: props.display === 'inline' ? 380 : 216 }] }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), getOpenSlots: jest.fn(), getSession: jest.fn(), rescheduleSession: jest.fn(), cancelSession: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { jan, NOW, one } from '../../../../testSupport/coachDay';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const KIND = { id: 'kind-60', name: 'Strength session', duration_minutes: 60, auto_approve: true, is_welcome: false, archived: false };
const iso = (at: string) => jan(at).toISOString();
const session = (over: Partial<CoachingSession> = {}) => one('Jordan Fox', 'Strength session', '13 13:00', '13 14:00', { reschedulable: true, session_type: KIND, ...over });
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
  const heardBy: Record<string, (() => void)[]> = {};
  const navigation = { addListener: (what: string, f: () => void) => { (heardBy[what] ??= []).push(f); return () => { heardBy[what] = heardBy[what].filter((g) => g !== f); }; }, setOptions: (o: { headerLeft?: () => React.ReactNode }) => { bar = o.headerLeft; }, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }) };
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
    nav: (what: 'blur' | 'focus') => act(async () => { (heardBy[what] ?? []).forEach((f) => f()); await jest.advanceTimersByTimeAsync(500); }),
    /** The coach's own finger slides the page. */
    slide: (y: number) => act(async () => {
      (lay().find((p) => p.part.props.testID === 'coach-calendar')!.part.props.onScrollBeginDrag as () => void)();
      (ScrollView.prototype.scrollTo as unknown as (o: { y: number }) => void)({ y });
    }),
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

const mine: string[] = [];
const say = (line: string) => { mine.push(`LO2 ${line}`); };
afterAll(() => { process.stdout.write(`\n${mine.join('\n')}\n`); });
const DAY: Record<number, string> = { 13: 'Wed', 14: 'Thu', 15: 'Fri', 16: 'Sat', 19: 'Tue' };
const LONG = 'Wilhelmina-Alexandrina Featherstonehaugh';
/** Wednesday to Saturday, so many sessions a day besides Jordan's. */
const busy = (many: number, name = 'Ana Reed') => [13, 14, 15, 16].flatMap((d) => [10, 11, 14, 15, 16, 17].slice(0, many)
  .map((h) => one(name, 'Check-in call', `${d} ${h}:00`, `${d} ${h}:30`, { id: `ana-${d}-${h}`, reschedulable: true })));
type P = Awaited<ReturnType<typeof mount>>;
const texts = (p: P) => p.lay().filter((q) => q.part.type === 'Text');
const answers = (p: P) => texts(p).filter((q) => /^Moved to /.test(drawn(q.part)));
const words = (p: P) => answers(p).map((q) => drawn(q.part));
/** The upper and lower edge of what the phone shows; a page that got shorter shows its end. */
const glass = (p: P, room: number): [number, number] => {
  const parts = p.lay();
  const top = Math.min(p.at(), Math.max(0, parts[parts.findIndex((q) => q.part.props.testID === 'coach-calendar') + 1].height - room));
  return [top, top + room];
};
const within_ = (q: Placed, [top, low]: [number, number]) => q.y >= top - 0.5 && q.y + q.height <= low + 0.5;
const start = async (p: P) => {
  await p.tell();
  await p.press('calendar-row-jordan'); await p.tell();
  await p.press('coach-move-session-jordan'); await p.tell();
  await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
};
const pickAt = async (p: P, day: number, time: string) => { await p.choose(day, time); await fireEvent(p.view.getByTestId('time-choice'), 'touchEnd'); await p.tell(); };
const toButton = async (p: P, room: number) => {
  const button = p.id('coach-move-send-jordan');
  if (button.y + button.height + 16 > p.at() + room) await p.slide(button.y + button.height + 16 - room);
};
const sent = async (p: P) => { await p.send(); await p.tell(); await wait(500); await p.tell(); };

describe('LO2 1: whole on the glass, once, a long name, six others a day', () => {
  it.each(([[320, 444, 1.3], [320, 444, 2], [375, 543, 1], [375, 543, 2], [390, 659, 2]] as const).flatMap((size) => ([[13, 16], [16, 14], [15, 13], [13, 13]] as const)
    .flatMap((days) => (['the very end', 'the very top'] as const).map((from) => [...size, ...days, from] as [number, number, number, number, number, string]))))(
    '%i by %i, text at %d, from Jan %i to Jan %i, the page slid to %s before', async (width, room, scale, from, to, slid) => {
      held = [...busy(6), session({ client_name: LONG, start_at: iso(`${from} 13:00`), end_at: iso(`${from} 14:00`) })];
      open = ['13 17:30', '14 12:30', '16 18:00'];
      const p = await mount(width, room, scale);
      await start(p);
      await pickAt(p, to, to === 13 ? '17:30' : to === 14 ? '12:30' : '18:00');
      await p.slide(slid === 'the very end' ? 99_999 : 0);
      await sent(p);
      const eye = glass(p, room);
      const [row, told] = [p.id('calendar-row-jordan'), answers(p)];
      const tall = told[0].y + told[0].height - row.y;
      say(`1 ${width} ${scale} ${from}>${to} ${slid}: row ${Math.round(row.height)}, row and words ${Math.round(tall)} of ${room}; row ${within_(row, eye)}, words ${within_(told[0], eye)}`);
      expect([words(p).length, within_(told[0], eye), within_(row, eye), told[0].y >= row.y + row.height - 0.5, p.row().includes(`Moved by you from ${DAY[from]}`), p.row().includes('Moved to')]).toEqual([1, true, true, true, true, false]);
    });
});

describe('LO2 1: the page is left still', () => {
  it('the new place is in sight already, the page at its very top: it does not move', async () => {
    held = [session(), one('Leo Park', 'Check-in call', '14 9:00', '14 9:30')];
    open = ['13 14:00', '14 10:00'];
    const p = await mount();
    await start(p);
    await pickAt(p, 13, '14:00');
    await p.slide(0);
    const before = p.moves();
    await sent(p);
    expect([words(p), p.at(), p.moves() - before]).toEqual([['Moved to Wed, Jan 13, 2:00 PM.'], 0, 0]);
  });

  it('the coach slides away afterwards: no later read, no new line in the row, no answer about another session pulls the page back', async () => {
    held = [...busy(6), session()];
    open = ['14 12:30', '16 18:00'];
    const p = await mount(375, 543);
    await start(p); await pickAt(p, 16, '18:00'); await toButton(p, 543); await sent(p);
    const there = p.at();
    await wait(61_000); await p.tell();
    expect([p.at(), words(p)]).toEqual([there, ['Moved to Sat, Jan 16, 6:00 PM.']]);
    await p.slide(0);
    const before = p.moves();
    held = held.map((s) => (s.id === 'jordan' ? { ...s, video_url: 'https://meet.example.com/a', meeting_link_status: 'ready' } : s));
    await wait(61_000); await p.tell();
    held = held.filter((s) => s.id !== 'ana-14-10');
    await wait(61_000); await p.tell();
    expect([p.at(), p.moves() - before, words(p)]).toEqual([0, 0, ['Moved to Sat, Jan 16, 6:00 PM.']]);
  });
});

describe('LO2 1: a session that was moved before, in the card of the week', () => {
  it.each([[false, 14, 16], [true, 14, 16], [false, 16, 14], [true, 16, 14]] as const)('the page is told its places between the answer and the week: %s, from Jan %i to Jan %i', async (between, from, to) => {
    held = [...busy(6), session({ start_at: iso(`${from} 13:00`), end_at: iso(`${from} 14:00`), moved_from_start_at: iso('12 9:00'), moved_by_role: 'client' })];
    open = ['14 12:30', '16 18:00'];
    let done: () => void = () => undefined;
    api.rescheduleSession.mockImplementation((id, { start_at, end_at }) => new Promise((ok) => { done = () => ok(take(id, { start_at, end_at })); }));
    const p = await mount(375, 543);
    await start(p); await pickAt(p, to, to === 14 ? '12:30' : '18:00'); await toButton(p, 543);
    await p.send();
    await act(async () => done());
    if (between) await p.tell();
    await wait(500); await p.tell(); await wait(500); await p.tell();
    const eye = glass(p, 543);
    say(`before ${between} ${from}>${to}: words ${words(p).length}, in sight ${answers(p).map((q) => within_(q, eye))}, row ${within_(p.id('calendar-row-jordan'), eye)}`);
    if (!between) expect([words(p).length, within_(answers(p)[0], eye), within_(p.id('calendar-row-jordan'), eye)]).toEqual([1, true, true]);
  });
});

describe('LO2 2: today, whoever moved it', () => {
  it.each<[string, Partial<CoachingSession>, string | null]>([
    ['the client', { moved_from_start_at: iso('15 9:00'), moved_by_role: 'client' }, 'Moved by Jordan from Fri'], ['the coach', { moved_from_start_at: iso('15 9:00'), moved_by_role: 'coach' }, 'Moved by you from Fri'],
    ['nobody', {}, null], ['nobody, as the server says it', { moved_from_start_at: null, moved_by_role: null } as Partial<CoachingSession>, null],
  ])('moved by %s: the same on Week and on Day, drawn and read out', async (_name, over, line) => {
    held = [session(over)];
    const p = await mount();
    const seen: unknown[] = [];
    for (const tab of ['calendar-tab-week', 'calendar-tab-day']) {
      await p.press(tab);
      seen.push([p.row().match(/Moved by [^,]*/i)?.[0] ?? null, texts(p).map((q) => drawn(q.part)).filter((w) => /moved by/i.test(w) && !w.includes('sessions')).map((w) => w.match(/moved by [\w]+ from \w+/i)![0].toLowerCase())]);
    }
    expect(seen).toEqual([[line, line ? [line.toLowerCase()] : []], [line, line ? [line.toLowerCase()] : []]]);
  });
});

describe('LO2 3: the old answer', () => {
  const thu = async (p: P) => { await p.move(); await p.choose(14, '10:00'); await p.send(); };
  const THU = 'Moved to Thu, Jan 14, 10:00 AM.';
  it.each<[string, (p: P) => Promise<unknown>]>([
    ['a week on and back', async (p) => { await p.turn(1); await wait(500); await p.turn(0); await wait(500); }], ['Day and back', async (p) => { await p.press('calendar-tab-day'); await p.press('calendar-tab-week'); }],
    ['Requests and back', async (p) => { await p.press('calendar-tab-requests'); await p.press('calendar-tab-week'); }], ['another tab of the app and back', async (p) => { await p.nav('blur'); await p.nav('focus'); }],
  ])('%s: gone, and the row says by itself that it was moved', async (_name, go) => {
    const p = await mount();
    await thu(p);
    expect(words(p)).toEqual([THU]);
    await go(p);
    expect([words(p), p.row()]).toEqual([[], expect.stringContaining('Moved by you from Wed')]);
    await wait(61_000);
    expect(words(p)).toEqual([]);
  });

  it('a second session is moved: only its answer stands; the first one never comes back', async () => {
    const p = await mount();
    await thu(p);
    await p.press('calendar-row-leo'); await p.press('coach-move-session-leo'); await p.choose(14, '11:00');
    expect(words(p)).toEqual([]);
    await fireEvent.press(p.view.getByTestId('coach-move-send-leo')); await wait(500);
    expect(words(p)).toEqual(['Moved to Thu, Jan 14, 11:00 AM.']);
    take('jordan', { start_at: iso('15 11:00'), end_at: iso('15 12:00') }, 'client');
    await wait(61_000);
    expect([words(p), p.row(), p.row('leo')]).toEqual([['Moved to Thu, Jan 14, 11:00 AM.'], expect.stringContaining('Moved by Jordan from Thu'), expect.stringContaining('Moved by you from Thu')]);
    take('jordan', { start_at: iso('14 10:00'), end_at: iso('14 11:00') }, 'client'); take('leo', { start_at: iso('16 9:00'), end_at: iso('16 9:30') }, 'client');
    await wait(61_000);
    expect(words(p)).toEqual([]);
  });

  it('moved back to its first time: once, and true', async () => {
    const p = await mount();
    await thu(p);
    await p.move(); await p.choose(13, '13:00'); await p.send(); await wait(61_000);
    expect([words(p), p.row()]).toEqual([['Moved to Wed, Jan 13, 1:00 PM.'], expect.stringContaining('1:00 PM, Moved by you from Thu')]);
  });

  it('the server writes the same moment in another way, then cannot be read, then has it cancelled', async () => {
    const p = await mount();
    await thu(p);
    held = held.map((s) => (s.id === 'jordan' ? { ...s, start_at: s.start_at.replace('.000Z', '+00:00') } : s));
    await wait(61_000);
    expect(words(p)).toEqual([THU]);
    for (let i = 0; i < 3; i++) api.getCoachCalendar.mockRejectedValueOnce(offline());
    await wait(61_000);
    expect(words(p)).toEqual([THU]);
    held = held.map((s) => (s.id === 'jordan' ? { ...s, status: 'canceled' } : s));
    await wait(61_000);
    expect(words(p)).toEqual([]);
  });

  it('the client asks for another time after it: the old answer is gone', async () => {
    const p = await mount();
    await thu(p);
    held = held.map((s) => (s.id === 'jordan' ? { ...s, status: 'requested', start_at: iso('15 11:00'), end_at: iso('15 12:00'), moved_from_start_at: s.start_at, moved_by_role: 'client' } : s));
    await wait(61_000);
    expect(words(p)).toEqual([]);
  });

  it('it begins and ends while the page stands: what is said stays true', async () => {
    const p = await mount();
    await p.move(); await p.choose(13, '14:00'); await p.send();
    jest.setSystemTime(jan('13 14:20')); await wait(61_000);
    say(`begun: ${JSON.stringify([words(p), p.row()])}`);
    jest.setSystemTime(jan('13 15:20')); await wait(61_000);
    say(`over: ${JSON.stringify([words(p), p.row()])}`);
    expect(words(p).length).toBeLessThanOrEqual(1);
  });
});

describe('LO2 6: Day, a move to another hour of the same day', () => {
  it.each(([[375, 543, 1], [375, 543, 1.3], [390, 659, 1]] as const).flatMap((size) => ([['10:00', '13:00'], ['10:00', '15:00'], ['10:00', '16:30'], ['10:00', '18:00'], ['10:00', '20:00'], ['17:00', '10:30']] as const)
    .map((hours) => [...size, ...hours] as [number, number, number, string, string])))('%i by %i, text at %d, from %s to %s', async (width, room, scale, from, to) => {
      const [h, m] = to.split(':').map(Number);
      held = [session({ start_at: iso(`13 ${from}`), end_at: new Date(+jan(`13 ${from}`) + 3_600_000).toISOString() }), ...[11, 12, 14].map((n) => one('Ana Reed', 'Check-in call', `13 ${n}:00`, `13 ${n}:30`, { id: `ana-${n}` }))];
      open = [`13 ${to}`, '14 10:00'];
      const p = await mount(width, room, scale);
      await p.press('calendar-tab-day'); await p.tell();
      await start(p); await pickAt(p, 13, to); await toButton(p, room); await sent(p);
      const [top, low] = glass(p, room);
      const eye: [number, number] = [top + p.id('calendar-pinned').height, low];
      const card = p.id('calendar-card-jordan');
      const moved = texts(p).filter((q) => /moved by you/i.test(drawn(q.part)));
      say(`Day ${width} ${scale} ${from}>${to} (${h}:${m}): block ${Math.round(card.y)}-${Math.round(card.y + card.height)}, glass ${Math.round(eye[0])}-${Math.round(eye[1])}: ${within_(card, eye) ? 'whole' : card.y < eye[1] && card.y + card.height > eye[0] ? 'in part' : 'OUT'}; its words ${moved.map((q) => within_(q, eye))}; sees ${JSON.stringify(texts(p).filter((q) => within_(q, eye)).map((q) => drawn(q.part)).slice(0, 14))}`);
      expect(said.mock.calls.flat().filter((w) => /^Moved to/.test(String(w)))).toHaveLength(1);
    });
});
