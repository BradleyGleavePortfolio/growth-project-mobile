/**
 * Review of COACH-MONTH-M, LO lens, round 2: where a press in the month leads, and where the list opens at large text, on the phone's own
 * layout engine. As on a phone a part tells its layout only when it first stands or its own frame changes, and the page hears of a scroll
 * only after all that was laid out has been told.
 */
import React from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), getCoachMonth: jest.fn(), listMySessions: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { LINK, NOW, jan } from '../../../../testSupport/coachDay';
import { answer, row } from '../../../../testSupport/coachMonth';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
type Row = ReturnType<typeof row>;
let clients: QueryClient[] = [];
let all: Row[]; // what the server holds
let gate: Promise<void> | null;
let monthGate: Promise<void> | null;
let failing: boolean;
let monthFails: boolean;
const refused = Object.assign(new Error('HTTP 500'), { isAxiosError: true, response: { status: 500, data: {} } });
/** Six sessions a day, five days a week, from December to February. */
const busy = (now: Date) => {
  const out: Row[] = [];
  for (let d = new Date(2026, 10, 30); d < new Date(2027, 2, 1); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (d.getDay() % 6 === 0) continue;
    [7, 9, 11, 14, 16, 18].forEach((h, n) => {
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h);
      out.push(row(`s-${d.getMonth() + 1}-${d.getDate()}-${n}`, start, 45, { client_name: `Client${n} Foo`, client_id: `c${n}`, status: +start + 45 * 60_000 > +now ? 'scheduled' : n === 5 ? 'no_show' : 'completed' }));
    });
  }
  return out;
};
const full = (s: Row) => ({ ...s, ...LINK, title: s.name, session_type: { name: s.name }, coach_id: 'coach-1' });
const within = (from: string, to: string) => all.filter((s) => s.status !== 'canceled' && s.start_at >= from && s.start_at < to).sort((a, b) => a.start_at.localeCompare(b.start_at));
const world = (now: Date) => {
  jest.useFakeTimers({ now, advanceTimers: true });
  [all, gate, monthGate, failing, monthFails] = [busy(now), null, null, false, false];
  api.getCoachMonth.mockImplementation(async (from, to) => { if (monthGate) await monthGate; if (monthFails) throw refused; return answer({ from, to, sessions: within(from, to) }); });
  api.getCoachCalendar.mockImplementation(async (from, to) => { if (gate) await gate; if (failing) throw refused; return { from, to, timezone: 'UTC', stretches: [], full_days: [], sessions: within(from, to).map(full) } as never; });
  api.listMySessions.mockImplementation(async () => []);
};
beforeEach(() => world(NOW));
afterEach(async () => { await cleanup(); for (const c of clients) c.clear(); clients = []; jest.restoreAllMocks(); jest.useRealTimers(); });

async function phone(width: number, room: number, fontScale: number) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } } });
  clients.push(client);
  let native = 0;
  const events: number[] = [];
  let left: (() => React.ReactNode) | undefined;
  const navigation = { addListener: () => () => undefined, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }), setOptions: (o: { headerLeft?: () => React.ReactNode }) => { left = o.headerLeft; } };
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
  const lay = () => onPhone([view.toJSON() as unknown as Part], size);
  const id = (testID: string, parts = lay()) => parts.find((p) => p.part.props.testID === testID)!;
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => {
    const parts = lay(); const list = id('coach-calendar', parts);
    native = Math.max(0, Math.min(o.y, parts[parts.indexOf(list) + 1].height - room));
    events.push(native);
  }) as never);
  type Own = { props: { testID?: string; onLayout?: unknown } };
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: Own, to: Own, done: (...at: number[]) => void) {
    const [a, b] = [this, to].map((v) => lay().find((p) => (v.props.testID ? p.part.props.testID === v.props.testID : p.part.type === 'View' && !!v.props.onLayout && p.part.props.onLayout === v.props.onLayout))!);
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  const heardScroll = () => { while (events.length) { const y = events.shift()!; (id('coach-calendar').part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y } } }); } };
  let told = new Map<string, string>();
  const tell = () => act(async () => {
    heardScroll();
    const parts = lay();
    const next = new Map<string, string>();
    const keys = new Map<Part, string>();
    const due: [(e: object) => void, object][] = [];
    parts.forEach((p) => {
      const up = parts.find((q) => (q.part.children ?? []).includes(p.part));
      const key = String(p.part.props.testID ?? (up ? `${keys.get(up.part)}/${(up.part.children ?? []).indexOf(p.part)}` : 'root'));
      keys.set(p.part, key);
      if (!p.part.props.onLayout) return;
      const layout = { x: p.x - (up?.x ?? 0), y: p.y - (up?.y ?? 0), width: p.width, height: p.height };
      next.set(key, JSON.stringify(layout));
      if (told.get(key) !== next.get(key)) due.push([p.part.props.onLayout as (e: object) => void, { nativeEvent: { layout } }]);
    });
    told = next;
    due.forEach(([on, e]) => on(e));
    heardScroll();
  });
  const settle = async () => { await tell(); await act(async () => { await jest.advanceTimersByTimeAsync(700); }); await tell(); await tell(); };
  await settle();
  const press = async (testID: string) => { await fireEvent.press(view.getByTestId(testID)); await settle(); };
  const turn = async (at: 0 | 1 | 2) => {
    const bar = left!() as React.ReactElement<{ children: React.ReactElement<{ onPress: () => void }>[] }>;
    await act(async () => bar.props.children[at].props.onPress());
    await settle();
  };
  /** Whole in sight: under what is pinned, over the lower edge. */
  const seen = (testID: string) => { const parts = lay(); const one = id(testID, parts); if (!one) return 'not there'; const top = id('calendar-pinned', parts)?.height ?? 0; const y = Math.round(one.y - native); return y >= top && y + one.height <= room + 0.5 ? 'in sight' : `at ${y} of ${room}, ${Math.round(one.height)} high`; };
  const buttons = (s: string) => view.queryAllByRole('button').map((b) => String(b.props.testID)).filter((t) => t.endsWith(`-${s}`));
  const click = (testID: string) => (view.getByTestId(testID).props.onClick as (e: object) => void)({ target: 1, currentTarget: 1, stopPropagation: () => undefined });
  const said = (s: string) => String(view.getByTestId(`calendar-row-${s}`).props.accessibilityLabel);
  return { view, lay, id, press, turn, settle, seen, buttons, click, said, drag: async (y: number) => { await act(async () => { native = y; events.push(y); heardScroll(); }); }, at: () => native };
}
type Phone = Awaited<ReturnType<typeof phone>>;
const month = (p: Phone) => p.press('calendar-tab-month');
const link = (p: Phone, s: string) => p.view.queryAllByTestId(`coach-call-link-${s}`).map((t) => t.props.value);
const held = () => { let open: () => void = () => undefined; const until = new Promise<void>((ok) => { open = ok; }); return { until, open: () => act(async () => { open(); await jest.advanceTimersByTimeAsync(10); }) }; };
const OPEN = (s: string) => [`calendar-row-${s}`, `coach-save-link-${s}`, `coach-cancel-session-${s}`];
/** Next week looked at, then this week again: it is in hand from now on. */
const looked = async (p: Phone) => { await p.press('calendar-tab-week'); await p.turn(1); await p.turn(2); };

describe.each([[390, 659, 1], [375, 543, 1.3]] as const)('at %i with room %i, text at %d', (width, room, scale) => {
  it('R1 pressed while the week is still being read: nothing to press on it, then it stands in sight with its link; a done and a missed one too', async () => {
    const p = await phone(width, room, scale);
    for (const [day, s, open] of [['1-22', 's-1-22-4', true], ['1-7', 's-1-7-4', false], ['1-8', 's-1-8-5', false]] as const) {
      await month(p); await p.press(`calendar-date-${day}`);
      const wait = held(); gate = wait.until;
      await p.press(`calendar-month-row-${s}`);
      expect([p.view.queryAllByLabelText('Loading your week').length, p.buttons(s)]).toEqual([1, []]);
      gate = null; await wait.open(); await p.settle();
      expect([s, p.seen(`calendar-row-${s}`), p.buttons(s), link(p, s)]).toEqual([s, 'in sight', open ? expect.arrayContaining(OPEN(s)) : [], open ? [LINK.video_url] : []]);
    }
  });

  it('R2 pressed while the read of its week fails: the card and nothing to press on it; after Try again it stands in sight', async () => {
    const p = await phone(width, room, scale);
    await month(p); await p.press('calendar-date-1-22');
    failing = true;
    await p.press('calendar-month-row-s-1-22-4');
    expect([p.view.queryAllByTestId('calendar-failed').length, p.buttons('s-1-22-4')]).toEqual([1, []]);
    failing = false;
    await fireEvent.press(p.view.getByText('Try again')); await p.settle();
    expect([p.seen('calendar-row-s-1-22-4'), link(p, 's-1-22-4')]).toEqual(['in sight', [LINK.video_url]]);
  });

  it('R3 a week in hand that does not hold it, and the read behind it fails: its row stands with nothing to press, then its link comes', async () => {
    const p = await phone(width, room, scale);
    all = all.filter((s) => s.id !== 's-1-22-4'); await looked(p); all = busy(NOW);
    await month(p); await p.press('calendar-date-1-22');
    failing = true;
    await p.press('calendar-month-row-s-1-22-4');
    expect([p.seen('calendar-row-s-1-22-4'), p.buttons('s-1-22-4'), p.said('s-1-22-4'), p.view.queryAllByTestId('calendar-stale').length]).toEqual(['in sight', [], expect.not.stringContaining('No longer'), 1]);
    failing = false;
    await fireEvent.press(p.view.getByText(/try again/i)); await p.settle();
    expect([p.seen('calendar-row-s-1-22-4'), link(p, 's-1-22-4')]).toEqual(['in sight', [LINK.video_url]]);
  });

  it('R4 pressed twice at once, and two rows at once: one row stands open, the last one pressed, in sight', async () => {
    const p = await phone(width, room, scale);
    await month(p); await p.press('calendar-date-1-22');
    await act(async () => { p.click('calendar-month-row-s-1-22-4'); p.click('calendar-month-row-s-1-22-4'); }); await p.settle();
    expect([p.seen('calendar-row-s-1-22-4'), link(p, 's-1-22-4')]).toEqual(['in sight', [LINK.video_url]]);
    await month(p);
    await act(async () => { p.click('calendar-month-row-s-1-22-1'); p.click('calendar-month-row-s-1-22-5'); }); await p.settle();
    expect([p.seen('calendar-row-s-1-22-5'), link(p, 's-1-22-5'), link(p, 's-1-22-1'), p.view.queryAllByTestId('calendar-open').length]).toEqual(['in sight', [LINK.video_url], [], 1]);
  });

  it.each([['cancelled a minute ago', true, null], ['cancelled, its week never looked at', false, null], ['moved to another week', true, 29], ['moved, its week never looked at', false, 29]] as const)('R5 one that was %s: it says so in sight and offers nothing; then another one is pressed', async (_n, look, to) => {
    const p = await phone(width, room, scale);
    if (look) await looked(p);
    await month(p); await p.press('calendar-date-1-22');
    all = all.flatMap((s) => (s.id !== 's-1-22-4' ? [s] : to ? [{ ...s, start_at: jan(`${to} 17:00`).toISOString(), end_at: jan(`${to} 17:45`).toISOString() }] : []));
    await p.press('calendar-month-row-s-1-22-4');
    expect([p.seen('calendar-row-s-1-22-4'), p.buttons('s-1-22-4'), link(p, 's-1-22-4'), p.said('s-1-22-4')]).toEqual(['in sight', [], [], expect.stringContaining('No longer at this time.')]);
    await month(p);
    expect(p.view.getByTestId('calendar-date-1-22').props.accessibilityState.selected).toBe(true);
    await p.press('calendar-month-row-s-1-22-5');
    expect([p.seen('calendar-row-s-1-22-5'), link(p, 's-1-22-5'), p.view.queryAllByTestId('calendar-row-s-1-22-4').length]).toEqual(['in sight', [LINK.video_url], 0]);
  });

  it('R6 one of last month, then one of next month, then one of this week that is over, first and last of its day, then one later this week', async () => {
    const p = await phone(width, room, scale);
    await month(p); await p.turn(0); await p.press('calendar-date-12-18'); await p.press('calendar-month-row-s-12-18-5');
    expect([p.seen('calendar-row-s-12-18-5'), p.buttons('s-12-18-5')]).toEqual(['in sight', []]);
    await month(p); await p.turn(1); await p.turn(1); await p.press('calendar-date-2-12'); await p.press('calendar-month-row-s-2-12-5');
    expect([p.seen('calendar-row-s-2-12-5'), link(p, 's-2-12-5')]).toEqual(['in sight', [LINK.video_url]]);
    await month(p); await p.turn(2); 
    for (const [day, s] of [['1-11', 's-1-11-5'], ['1-11', 's-1-11-0'], ['1-12', 's-1-12-3']]) {
      await p.press(`calendar-date-${day}`); await p.press(`calendar-month-row-${s}`);
      expect([s, p.view.getByTestId('calendar-tab-day').props.accessibilityState.selected, p.seen(`calendar-row-${s}`), p.buttons(s)]).toEqual([s, true, 'in sight', []]);
      await month(p);
    }
    await p.press('calendar-date-1-15'); await p.press('calendar-month-row-s-1-15-5');
    expect([p.seen('calendar-row-s-1-15-5'), link(p, 's-1-15-5')]).toEqual(['in sight', [LINK.video_url]]);
    await p.drag(0); await p.settle();
    expect(p.at()).toBe(0); // from then on the page is the coach's
  });

  it('R7 the week in hand is older than the month: moved from Monday to Friday of the same week since; it is in sight where it stands now', async () => {
    const p = await phone(width, room, scale);
    const zoe = row('zoe', jan('18 17:15'), 30, { client_name: 'Zoe Ray', client_id: 'z' });
    const rest = all; all = [...rest, zoe]; await looked(p);
    all = [...rest, { ...zoe, start_at: jan('22 17:15').toISOString(), end_at: jan('22 17:45').toISOString() }];
    await month(p); await p.press('calendar-date-1-22'); await p.press('calendar-month-row-zoe');
    expect([p.seen('calendar-row-zoe'), link(p, 'zoe')]).toEqual(['in sight', [LINK.video_url]]);
  });

  it.each([1, 3, 6])('R8 the week in hand is older than the month: %i more were booked before it since; it is still in sight', async (many) => {
    const p = await phone(width, room, scale);
    const rest = all; await looked(p);
    all = [...rest, ...Array.from({ length: many }, (_, i) => row(`new-${i}`, jan(`${18 + (i % 4)} 12:${i}0`), 30, { client_name: `New${i} Foo`, client_id: `n${i}` }))];
    await month(p); await p.press('calendar-date-1-22'); await p.press('calendar-month-row-s-1-22-4');
    expect([p.seen('calendar-row-s-1-22-4'), link(p, 's-1-22-4')]).toEqual(['in sight', [LINK.video_url]]);
  });
});

describe.each([[390, 659, 2], [375, 543, 1.36], [375, 543, 2], [320, 444, 3.1]] as const)('late in the month, at %i with room %i, text at %d', (width, room, scale) => {
  const today = (p: Phone) => [p.view.getByTestId('calendar-date-1-28').props.accessibilityState.expanded, p.seen('calendar-date-1-28')];
  beforeEach(() => { jest.useRealTimers(); world(jan('28 9:41')); });
  it('L1 the row of today is in sight on opening, after another tab, after "Today" from another month and another day, and opens again', async () => {
    const p = await phone(width, room, scale);
    await month(p);
    const seen = [today(p)];
    await p.press('calendar-tab-week'); await month(p); seen.push(today(p));
    await p.turn(1); await p.turn(2); seen.push(today(p));
    await p.press('calendar-date-1-5'); await p.turn(2); seen.push(today(p));
    await p.press('calendar-date-1-28'); expect(today(p)[0]).toBe(false);
    await p.turn(0); await p.turn(2); seen.push(today(p));
    expect(seen).toEqual(Array(5).fill([true, 'in sight']));
    await p.drag(0); await p.settle();
    expect(p.at()).toBe(0);
  });
  it('L2 a month that comes late, and one that failed first', async () => {
    const p = await phone(width, room, scale);
    const wait = held(); monthGate = wait.until;
    await month(p); await p.settle();
    monthGate = null; await wait.open(); await p.settle();
    expect(today(p)).toEqual([true, 'in sight']);
    await cleanup(); clients.forEach((c) => c.clear());
    const q = await phone(width, room, scale);
    monthFails = true; await month(q);
    expect(q.view.queryAllByTestId('calendar-failed')).toHaveLength(1);
    monthFails = false; await fireEvent.press(q.view.getByText('Try again')); await q.settle();
    expect(today(q)).toEqual([true, 'in sight']);
  });
});

it.each([[390, 659, 1], [375, 543, 1], [375, 543, 1.3]] as const)('L3 late in the month, at %i with room %i, text at %d: the grid opens at its top and stays there after "Today"', async (width, room, scale) => {
  jest.useRealTimers(); world(jan('28 9:41'));
  const p = await phone(width, room, scale);
  await month(p); const seen = [p.at()];
  await p.turn(1); await p.turn(2); seen.push(p.at());
  await p.press('calendar-date-1-5'); await p.drag(0); await p.turn(2); seen.push(p.at());
  expect(seen).toEqual([0, 0, 0]);
});
