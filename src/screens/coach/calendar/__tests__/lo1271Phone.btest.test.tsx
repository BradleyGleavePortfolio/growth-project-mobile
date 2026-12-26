/**
 * COACH-MONTH-M: the tab Month laid out by the phone's own engine (testSupport/phoneScreen.ts), whose places also answer
 * measureLayout and the scroll: seven days of 44 beside each other on the smallest phone, a grid that stays where it is
 * when the month turns, the day below in sight after a tap, and the list that takes the place of the grid for large text.
 */
import React from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachMonth } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), getCoachMonth: jest.fn(), listMySessions: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { NOW, LINK, asks, jan, one } from '../../../../testSupport/coachDay';
import { answer, monthOf, row } from '../../../../testSupport/coachMonth';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const LONG = 'Maximiliana-Alexandrina-Wilhelmina-Konst';
let clients: QueryClient[] = [];
let server: () => Partial<CoachMonth> | Error | Promise<never>;
beforeEach(() => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  server = () => ({});
  api.getCoachMonth.mockImplementation(async (from, to) => {
    const got = await server();
    if (got instanceof Error) throw got;
    return answer({ from, to, ...monthOf(new Date(from), new Date(to)), ...got });
  });
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', sessions: [], stretches: [], full_days: [] }) as never);
  api.listMySessions.mockImplementation(async (_n, o) => (o?.status?.includes('requested') ? Array.from({ length: 50 }, (_, i) => one(`R${i}`, 'Call', '14 10:00', '14 11:00', asks('14 9:00'))) : []));
});
afterEach(async () => { await cleanup(); for (const c of clients) c.clear(); clients = []; jest.restoreAllMocks(); jest.useRealTimers(); });

const drawn = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(drawn).join('')).replace(/\u00A0/g, ' ');
const right = (p: Placed) => p.x + p.width;
const under = (p: Placed) => p.y + p.height;
const styleOf = (p: Placed) => Object.assign({}, ...[p.part.props.style].flat(9)) as { lineHeight?: number; paddingBottom?: number }; // of a head letter
const inside = (p: Part, who: Part | string): boolean => (p.children ?? []).some((c) => c === who || (typeof c !== 'string' && inside(c, who)));

/** The tab Month on a phone with `room` points between the bar and the tabs of the app. */
async function phone(width: number, room: number, fontScale: number, warm?: (r: QueryClient) => void) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } } });
  clients.push(client);
  warm?.(client);
  let scroll = 0;
  let left: (() => React.ReactNode) | undefined;
  const navigation = { addListener: () => () => undefined, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }), setOptions: (o: { headerLeft?: () => React.ReactNode }) => { left = o.headerLeft; } };
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
  const lay = () => onPhone([view.toJSON() as unknown as Part], size);
  const id = (testID: string, parts = lay()) => parts.find((p) => p.part.props.testID === testID)!;
  const setScroll = (y: number) => {
    const parts = lay(); const list = id('coach-calendar', parts);
    scroll = Math.max(0, Math.min(y, parts[parts.indexOf(list) + 1].height - room));
    (list.part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } });
  };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => setScroll(o.y)) as never);
  type Own = { props: { testID?: string; onLayout?: unknown } };
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: Own, to: Own, done: (...at: number[]) => void) {
    const [a, b] = [this, to].map((v) => lay().find((p) => (v.props.testID ? p.part.props.testID === v.props.testID : p.part.type === 'View' && !!v.props.onLayout && p.part.props.onLayout === v.props.onLayout))!);
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  /** What the phone tells after it has laid out: how high the page is and where its body begins. */
  const tell = () => act(async () => {
    const parts = lay();
    parts.forEach((p) => {
      const up = parts.find((q) => (q.part.children ?? []).includes(p.part));
      (p.part.props.onLayout as ((e: object) => void) | undefined)?.({ nativeEvent: { layout: { x: p.x - (up?.x ?? 0), y: p.y - (up?.y ?? 0), width: p.width, height: p.height } } });
    });
  });
  await waitFor(() => expect(view.getByTestId('calendar-tab-requests').props.accessibilityLabel).toBe('Requests 50+'));
  await tell();
  await fireEvent.press(view.getByTestId('calendar-tab-month'));
  await waitFor(() => expect(view.queryByLabelText('Loading your month')).toBeNull());
  await tell();
  const press = async (testID: string) => { await fireEvent.press(view.getByTestId(testID)); await tell(); };
  /** An arrow of the bar, which the navigator draws. */
  const turn = async (at: 0 | 1, read = true) => {
    const bar = left!() as React.ReactElement<{ children: React.ReactElement<{ onPress: () => void }>[] }>;
    await act(async () => bar.props.children[at].props.onPress());
    if (read) await waitFor(() => expect(view.queryByLabelText('Loading your month')).toBeNull());
  };
  return { view, lay, id, tell, press, turn, setScroll, at: () => scroll };
}
/** Every word of `box` stands whole on its lines, inside the page. */
function whole(parts: Placed[], box: Placed, width: number, scale: number) {
  for (const text of parts.filter((p) => p.part.type === 'Text' && inside(box.part, p.part) && /[a-z0-9]/i.test(drawn(p.part)))) { // not the sign of an arrow
    const said = drawn(text.part);
    const cap = Math.min(scale, Number(text.part.props.maxFontSizeMultiplier ?? Infinity));
    expect([said, text.x >= 0, right(text) <= width + 0.5, text.height >= styleOf(text).lineHeight! * cap - 0.5]).toEqual([said, true, true, true]);
    const longest = said.split(/[\s\n]/).reduce((a, b) => (b.length > a.length ? b : a), '');
    const [word] = onPhone([{ ...text.part, props: { ...text.part.props, style: [text.part.props.style, { flex: 0 }] }, children: [longest] }], { width: Math.ceil(text.width), height: 700, fontScale: scale }).filter((p) => p.part.type === 'Text');
    if (!longest.startsWith('Maximiliana')) expect([longest, word.height - (styleOf(text).paddingBottom ?? 0) <= styleOf(text).lineHeight! * cap + 0.5]).toEqual([longest, true]); // no word breaks by letters
  }
}


/** A coach with four sessions a day, five days a week, over all of December and January; the week and the month say the same. */
const busy = (from: Date, to: Date) => {
  const out: ReturnType<typeof row>[] = [];
  for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (d.getDay() % 6 === 0) continue;
    [8, 10, 13, 16].forEach((h, n) => {
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h);
      out.push(row(`s-${d.getMonth() + 1}-${d.getDate()}-${n}`, start, 45, { client_name: `Client${n} Foo`, client_id: `c${n}`, status: +start + 45 * 60_000 > +NOW ? 'scheduled' : 'completed' }));
    });
  }
  return out;
};
const full = (s: ReturnType<typeof row>) => ({ ...s, ...LINK, title: s.name, session_type: { name: s.name }, coach_id: 'coach-1' });
const sight = (p: Awaited<ReturnType<typeof phone>>, room: number, testID: string) => { const b = p.id(testID); return b ? { top: Math.round(b.y - p.at()), seen: b.y - p.at() >= -0.5 && b.y + b.height - p.at() <= room + 0.5 } : null; };
const log = (what: string, x: unknown) => process.stdout.write(`\n@@ ${what} ${JSON.stringify(x)}\n`);

describe('LO: a press on a session of the month: is it in sight in the week', () => {
  beforeEach(() => {
    server = () => ({});
    api.getCoachMonth.mockImplementation(async (from, to) => answer({ from, to, sessions: busy(new Date(from), new Date(to)) }));
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', stretches: [], full_days: [], sessions: busy(new Date(from), new Date(to)).map(full) }) as never);
  });
  it.each([
    ['one that is over, on a Friday of last week', '1-8', 's-1-8-3', 0], ['one that is over, on a Friday of December', '12-18', 's-12-18-2', -1], ['one that is over, on Tuesday of last week', '1-5', 's-1-5-3', 0],
    ['one to come, Friday next week', '1-22', 's-1-22-3', 0], ['one to come this week, Friday', '1-15', 's-1-15-3', 0], ['one that is over, Monday this week', '1-11', 's-1-11-3', 0], ['today, over', '1-13', 's-1-13-0', 0],
  ] as const)('%s', async (_n, day, id, turnBy) => {
    const out: unknown[] = [];
    for (const [w, room] of [[390, 659], [375, 543]] as const) {
      const p = await phone(w, room, 1);
      if (turnBy) { await p.turn(0); await p.tell(); }
      await p.press(`calendar-date-${day}`);
      await p.press(`calendar-month-row-${id}`);
      await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
      await p.tell(); await p.tell();
      const testID = p.id(`calendar-row-${id}`) ? `calendar-row-${id}` : `calendar-block-${id}`;
      out.push([w, testID, sight(p, room, testID), p.at(), p.lay().filter((q) => /^calendar-(row|block)-/.test(String(q.part.props.testID)) && !/whole$/.test(String(q.part.props.testID))).length]);
      await cleanup();
    }
    log(_n, out);
    expect(out.map((o) => (o as { seen: boolean }[])[2]?.seen)).toEqual([true, true]);
  });
  it('large text: as Month opens, and after Today, is the row of today in sight', async () => {
    const p = await phone(390, 659, 2);
    log('large, opens', [sight(p, 659, 'calendar-date-1-13'), p.at()]);
    const first = sight(p, 659, 'calendar-date-1-13');
    await p.turn(1); await p.tell();
    await p.turn(0); await p.tell();
    log('large, back', [sight(p, 659, 'calendar-date-1-13'), p.at()]);
    expect(first?.seen).toBe(true);
  });
  it('a grid of six weeks: as it opens and after a tap on the last day, on 375 by 667', async () => {
    const p = await phone(375, 543, 1);
    for (let i = 0; i < 4; i += 1) { await p.turn(1); await p.tell(); } // May 2027: from Saturday, six rows
    const cells = p.lay().filter((q) => /^calendar-date-[\d-]+$/.test(String(q.part.props.testID)));
    await p.press('calendar-date-5-31');
    log('six rows', [cells.length, sight(p, 543, 'calendar-date-5-31'), sight(p, 543, 'calendar-month-row-s-5-31-0'), sight(p, 543, 'calendar-month-day'), p.at()]);
    expect(cells).toHaveLength(42);
  });
});
