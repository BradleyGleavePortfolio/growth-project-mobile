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
import { LINK, NOW, asks, jan, one } from '../../../../testSupport/coachDay';
import { drawn as answersDrawn } from '../../../../testSupport/answers';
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
async function phone(width: number, room: number, fontScale: number) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } } });
  clients.push(client);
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
  /** The phone tells where a row stands once it is drawn, so what the press asked for is drawn first: the played clock brings the answer in steps of 20 ms, now before `tell`, now after it. */
  const press = async (testID: string) => { await fireEvent.press(view.getByTestId(testID)); await answersDrawn(client); await tell(); };
  /** An arrow of the bar, which the navigator draws. */
  const turn = async (at: 0 | 1 | 2, read = true) => {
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

const GRID = [320, 375, 390].flatMap((width) => [1, 1.12, 1.3].map((scale) => [width, scale] as const));
it.each(GRID)('4, 6, 10: %i wide, text at %d: seven days beside each other, each 44 by 44 or more inside the page, every number, pill and word whole', async (width, scale) => {
  server = () => ({ sessions: Array.from({ length: 40 }, (_, i) => row(`many-${i}`, jan(`14 ${6 + Math.floor(i / 4)}:${(i % 4) * 15}`), 15, { client_name: `${LONG} Berg` })) });
  const { view, lay, id } = await phone(width, 700, scale);
  const parts = lay();
  const days = parts.filter((p) => /^calendar-date-[\d-]+$/.test(String(p.part.props.testID)));
  expect(days).toHaveLength(35);
  days.forEach((d, i) => {
    expect([d.part.props.testID, d.width >= 43.99, d.height >= 44, d.x >= 0, right(d) <= width + 0.01]).toEqual([d.part.props.testID, true, true, true, true]);
    if (i % 7) expect([d.y, d.x >= right(days[i - 1]) - 0.01]).toEqual([days[i - 1].y, true]);
    else if (i) expect(d.y).toBeGreaterThanOrEqual(under(days[i - 1]) - 0.01);
    for (const p of parts.filter((q) => inside(d.part, q.part) && ['Text', 'View'].includes(q.part.type))) expect([d.part.props.testID, p.x >= d.x - 0.5, right(p) <= right(d) + 0.5, under(p) <= under(d) + 0.5]).toEqual([d.part.props.testID, true, true, true]);
  });
  whole(parts, id('calendar-month', parts), width, scale);
  whole(parts, id('calendar-marks', parts), width, scale);
  const tabs = ['Day', 'Week', 'Month', 'Requests 50+'].map((w) => parts.find((p) => p.part.type === 'Text' && drawn(p.part) === w)!);
  expect([new Set(tabs.map((p) => p.y)).size, right(tabs[3]) <= width - 24 + 0.5]).toEqual([1, true]);
  await fireEvent.press(view.getByTestId('calendar-date-1-14'));
  const after = lay();
  whole(after, id('calendar-month-day', after), width, scale);
  for (const b of after.filter((p) => /^calendar-month-row-/.test(String(p.part.props.testID)))) expect(b.height).toBeGreaterThanOrEqual(44);
});

it.each(GRID)('12: %i wide, text at %d: a turn keeps the grid where it is, with four, five or six weeks, with a year in the title, and while the month is read', async (width, scale) => {
  const { view, lay, id, turn } = await phone(width, 700, scale);
  const places = () => { const parts = lay(); const days = parts.filter((p) => /^calendar-date-[\d-]+$/.test(String(p.part.props.testID))); return { first: [days[0].x, days[0].y], pitch: days[7].y - days[0].y, rows: days.length / 7, marks: id('calendar-marks', parts).y }; };
  const january = places();
  server = () => new Promise<never>(() => undefined);
  await turn(0);
  await turn(0, false); // November 2026 is still being read
  expect([!!view.queryByLabelText('Loading your month'), places()]).toEqual([true, { ...january, rows: 6, marks: expect.closeTo(january.marks + january.pitch, 1) }]);
  server = () => ({});
  for (let i = 0; i < 2; i += 1) await turn(1);
  for (const rows of [4, 5, 5, 6, 5, 5, 6, 5, 5, 5, 5, 6]) { // February 2027 to January 2028
    await turn(1);
    const month = places();
    expect([month.first, month.pitch, month.rows]).toEqual([january.first, january.pitch, rows]);
    expect(month.marks).toBeCloseTo(january.marks + (rows - 5) * january.pitch, 1);
  }
});

const LARGE = [320, 375, 390].flatMap((width) => [1.36, 2, 3.1].map((scale) => [width, scale] as const));
it.each(LARGE)('10: %i wide, text at %d: a list in place of the grid, a row for each day that holds something, which opens under itself and closes again', async (width, scale) => {
  const { view, lay, id, press, at } = await phone(width, 700, scale);
  const rows = () => lay().filter((p) => /^calendar-date-[\d-]+$/.test(String(p.part.props.testID)));
  expect([!!id('calendar-month'), !!id('calendar-marks'), rows().length]).toEqual([false, false, 26]); // 24 days with sessions, the two off
  const open = () => rows().filter((p) => (p.part.props.accessibilityState as { expanded: boolean }).expanded).map((p) => String(p.part.props.testID).slice(14));
  expect(open()).toEqual(['1-13']);
  await press('calendar-date-1-14');
  expect(open()).toEqual(['1-14']);
  const parts = lay();
  const list = id('calendar-month-list', parts);
  const said = parts.filter((p) => p.part.type === 'Text' && inside(list.part, p.part)).map((p) => drawn(p.part).replace(/\n/g, ' \u00B7 '));
  expect(said).toEqual(expect.arrayContaining(['Wed 13 \u00B7 3 sessions, 1 request', 'Thu 14 \u00B7 6 sessions', 'Fri 22 \u00B7 Day off', 'Ben \u00B7 Strength session']));
  expect(id('calendar-date-1-14', parts).part.props.accessibilityLabel).toBe('Thursday, January 14, 6 sessions');
  whole(parts, list, width, scale);
  for (const b of rows()) expect([b.height >= 44, b.x >= 0, right(b) <= width]).toEqual([true, true, true]);
  const head = id('calendar-date-1-14', parts);
  expect([head.y - at() >= 0, id('calendar-month-day', parts).y >= under(head) - 0.5]).toEqual([true, true]);
  expect(view.getAllByRole('header')).toHaveLength(1); // the row says the day already
  await press('calendar-date-1-14');
  expect(open()).toEqual([]);
});

// Between the bar and the tabs of the app: 375 by 667 (no notch: 64 and 60), and 390 by 844 (91 and 94).
const ROOMS = [[375, 543, 1], [375, 543, 1.3], [390, 659, 1], [320, 444, 1.3]] as const;
it.each(ROOMS)('5: at %i with room %i, text at %d: after a tap the head of the day below and its first row are in sight; a page on which they are does not move', async (width, room, scale) => {
  const { lay, id, press, setScroll, at } = await phone(width, room, scale);
  const seen = () => { const parts = lay(); const head = id('calendar-month-day', parts); const first = parts.find((p) => /^calendar-month-row-/.test(String(p.part.props.testID)))!; return [head.y - at() >= 0, under(first) - at() <= room]; };
  await press('calendar-date-1-14');
  expect(seen()).toEqual([true, true]);
  const stood = at();
  if (id('calendar-date-1-12').y >= stood) { await press('calendar-date-1-12'); expect([seen(), at()]).toEqual([[true, true], stood]); }
  setScroll(0);
  await press('calendar-date-12-30'); // the month turns, and its day is brought into sight as well
  expect(seen()).toEqual([true, true]);
});

it.each(ROOMS)('11: at %i with room %i, text at %d: the card of a failed read stands whole in sight with its Try again', async (width, room, scale) => {
  server = () => Object.assign(new Error('HTTP 500'), { isAxiosError: true, response: { status: 500, data: {} } });
  const { view, id, tell, at } = await phone(width, room, scale);
  await waitFor(() => expect(view.getByTestId('calendar-failed')).toBeTruthy());
  await tell();
  const card = id('calendar-failed');
  expect([card.y - at() >= 0, under(card) - at() <= room]).toEqual([true, true]);
});

/** `row` as the week has it. */
const full = (s: ReturnType<typeof row>) => ({ ...s, ...LINK, title: s.name, session_type: { name: s.name }, coach_id: 'coach-1' });
it.each([[390, 659, 1, 'completed'], [375, 543, 1, 'no_show'], [375, 543, 1, 'scheduled'], [375, 543, 2, 'completed'], [320, 444, 1.3, 'scheduled']] as const)(
  '7: at %i with room %i, text at %d: the last session of a day of this week that is over (%s) stands in sight on the tab Day', async (width, room, scale, status) => {
    const monday = [7, 9, 11, 13, 15, 17, 19].map((hour) => row(`m-${hour}`, jan(`11 ${hour}:00`), 45, { status }));
    server = () => ({ sessions: monday });
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', stretches: [], full_days: [], sessions: new Date(from) <= jan('11') && new Date(to) > jan('11') ? monday.map(full) : [] }) as never);
    const { id, press, tell, setScroll, at } = await phone(width, room, scale);
    await press('calendar-date-1-11');
    await press('calendar-month-row-m-19');
    await tell();
    const [block, under1, answers] = ['calendar-row-m-19', 'calendar-pinned', 'calendar-day-answer'].map((one) => id(one));
    expect([block.y - at() >= under1.height, under(answers ?? block) - at() <= room + 0.5, !!answers]).toEqual([true, true, status === 'scheduled']);
    if (answers) return;
    setScroll(0);
    await tell();
    expect(at()).toBe(0); // once: from then on the page is the coach's
  });

it.each([['pressed another row', 'calendar-row-d-22-13'], ['went to the week after it and back', null]])('7: a week that comes late does not take a coach along who %s meanwhile', async (_name, other) => {
  const days = [18, 19, 20, 21, 22].flatMap((day) => [8, 10, 13].map((hour) => row(`d-${day}-${hour}`, jan(`${day} ${hour}:00`), 45)));
  const [held, late] = [days.filter((s) => s.id !== 'd-22-10').map(full), days.map(full)];
  server = () => ({ sessions: days });
  let reads = 0;
  let come: () => void = () => undefined;
  api.getCoachCalendar.mockImplementation((from, to) => {
    const week = (sessions: object[]) => ({ from, to, timezone: 'UTC', stretches: [], full_days: [], sessions }) as never;
    if (+new Date(from) !== +jan('18')) return Promise.resolve(week([]));
    reads += 1;
    return other && reads === 1 ? Promise.resolve(week(held)) : new Promise((ok) => { come = () => ok(week(late)); });
  });
  const { view, id, press, turn, setScroll, at } = await phone(375, 543, 1);
  if (other) { await press('calendar-tab-week'); await turn(1, false); await turn(2, false); await press('calendar-tab-month'); }
  await press('calendar-date-1-22');
  await press('calendar-month-row-d-22-10');
  if (other) await press(other);
  else { await turn(1, false); await turn(0, false); }
  await act(async () => { come(); await jest.advanceTimersByTimeAsync(10); });
  await waitFor(() => expect(view.queryAllByTestId('calendar-row-d-22-10')).toHaveLength(1));
  setScroll(0);
  expect(id('calendar-row-d-22-10').y > 543).toBe(true); // it would have to be brought
  await act(async () => (id('calendar-row-d-22-10-whole').part.props.onLayout as () => void)());
  expect(at()).toBe(0);
});

it.each([[390, 659, 2], [375, 543, 1.36], [320, 444, 3.1]] as const)('7: at %i with room %i, text at %d: the row of a session to come is in sight over all that it opens', async (width, room, scale) => {
  const days = [18, 19, 20, 21, 22].flatMap((day) => [8, 10, 13].map((hour) => row(`d-${day}-${hour}`, jan(`${day} ${hour}:00`), 45)));
  server = () => ({ sessions: days });
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', stretches: [], full_days: [], sessions: +new Date(from) === +jan('18') ? days.map(full) : [] }) as never);
  const { view, id, press, at } = await phone(width, room, scale);
  await press('calendar-date-1-22');
  await press('calendar-month-row-d-22-10'); // the phone tells it once: later only what grew
  const line = id('calendar-row-d-22-10');
  expect([view.queryAllByTestId('coach-call-link-d-22-10').length, line.y - at() >= 0, line.y - at() + Math.min(line.height, 100) <= room]).toEqual([1, true, true]);
});

it.each([[390, 659, 2], [375, 543, 1.36], [320, 444, 3.1]] as const)('10: at %i with room %i, text at %d: the row of today is in sight on opening, after "Today", and opens again when it was closed by hand', async (width, room, scale) => {
  const { id, tell, press, turn, setScroll, at } = await phone(width, room, scale);
  const today = () => { const head = id('calendar-date-1-13'); return [(head.part.props.accessibilityState as { expanded: boolean }).expanded, head.y - at() >= 0, under(head) - at() <= room + 0.5]; };
  expect(today()).toEqual([true, true, true]);
  setScroll(0);
  await tell();
  expect(at()).toBe(0); // once: from then on the page is the coach's
  await turn(1);
  await tell();
  await turn(2);
  await tell();
  expect(today()).toEqual([true, true, true]);
  await press('calendar-date-1-13');
  expect(today()[0]).toBe(false);
  await turn(1);
  await tell();
  await turn(2);
  await tell();
  expect(today()).toEqual([true, true, true]);
});

it('10: at 100 percent the tab opens at its top, and stays there after "Today"', async () => {
  const { tell, turn, at } = await phone(375, 543, 1);
  expect(at()).toBe(0);
  await turn(1);
  await turn(2);
  await tell();
  expect(at()).toBe(0);
});
