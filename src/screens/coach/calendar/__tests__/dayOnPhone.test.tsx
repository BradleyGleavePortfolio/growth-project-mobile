/**
 * COACH-DAY-M: the tab Day laid out by the phone's own engine (testSupport/phoneScreen.ts), whose places also answer
 * onLayout, measureLayout and the scroll. The grid is drawn with absolute places, so nothing in it pushes anything: only
 * this holds that no word leaves its block, that no two press areas lie on each other, and that an answer is in sight.
 */
import React from 'react';
import { Alert, Dimensions, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), cancelSession: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { LINK, asks, jan, lies, one, weekOf } from '../../../../testSupport/coachDay';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';
import { CalendarTabs } from '../CalendarTop';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
let clients: QueryClient[] = [];
let week: Partial<ReturnType<typeof weekOf>> = {};
/** A day with every kind of block at its narrowest: three calls in a row, a name of 40 letters, short time off with a long note. */
const TIGHT = {
  sessions: [
    one('Kim West', 'Check-in call', '13 7:00', '13 7:15', { status: 'completed' }), one('Leo Park', 'Check-in call', '13 7:15', '13 7:30'), one('Ivy Stone', 'Check-in call', '13 7:30', '13 7:45', { status: 'no_show' }),
    one('Ana Reyes', 'Check-in call', '13 8:30', '13 9:00'), one('Maximiliana-Alexandrina-Wilhelmina-Konst', 'A long talk about the plan', '13 10:00', '13 10:30', LINK),
    one('Tara Bell', 'Strength session', '13 12:00', '13 13:00', asks('14 16:00')), one('Gus Webb', 'Form review', '13 23:40', '13 23:59'),
  ],
  stretches: lies(13, 'break 9:00 10:00, open 11:00 11:30, off 11:30 12:00=The school play of my son, open 13:00 14:00, outside 14:00 15:00, open 15:00 23:40'),
};
/** A day whose words begin a quarter before an hour, where its line would run through them; and two who ask and have long names. */
const ON_THE_HOUR = {
  sessions: [
    one('Maya Lind', 'Form review', '13 10:00', '13 10:45', LINK), one('Christopher Reed', 'Strength session', '13 18:00', '13 19:00', asks('14 16:00')), one('Wilhelmina Hart', 'Check-in call', '13 20:00', '13 20:30', asks('14 16:00')),
    ...['Ana Reyes', 'Gus Webb', 'Ivy Stone'].map((name, i) => one(name, 'Check-in call', `13 ${21 + i}:00`, `13 ${21 + i}:30`)),
  ],
  stretches: lies(13, 'open 9:00 10:00, break 10:45 11:15, open 11:15 12:45, outside 12:45 14:45, off 14:45 16:45=Dentist, open 16:45 18:00'),
};
/** Sessions that were moved: an hour, three quarters, half an hour, two side by side, and the next one within the hour. */
const FROM = { moved_by_role: 'coach' as const, moved_from_start_at: jan('6 9:00').toISOString() };
const MOVED = {
  sessions: [
    one('Maya Lind', 'Form review', '13 10:00', '13 10:45', { ...LINK, ...FROM }), one('Jordan Fox', 'Strength session', '13 18:00', '13 19:00', FROM), one('Wilhelmina Hart', 'Check-in call', '13 20:00', '13 20:30', FROM),
    one('Ana Reyes', 'Check-in call', '13 21:00', '13 22:00', FROM), one('Gus Webb', 'Check-in call', '13 21:15', '13 22:15', { ...FROM, moved_by_role: 'client' }), one('Ivy Stone', 'Check-in call', '13 23:00', '13 23:45', FROM),
  ],
  stretches: ON_THE_HOUR.stretches,
};
const DAYS = { 'the drawing': {}, 'a tight day': TIGHT, 'words at the hours': ON_THE_HOUR, 'moved ones': MOVED };
beforeEach(() => {
  week = {};
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', ...weekOf(new Date(from)), ...week }) as never);
  api.listMySessions.mockImplementation(async (_n, o) => (o?.status?.includes('requested') ? Array.from({ length: 50 }, (_, i) => one(`R${i}`, 'Call', '14 10:00', '14 11:00', asks('14 9:00'))) : []));
});
afterEach(async () => { await cleanup(); for (const c of clients) c.clear(); clients = []; jest.restoreAllMocks(); jest.useRealTimers(); });

const drawn = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(drawn).join('')).replace(/\u00A0/g, ' ');
const right = (p: Placed) => p.x + p.width;
const under = (p: Placed) => p.y + p.height;
const styleOf = (p: Placed) => Object.assign({}, ...[p.part.props.style].flat(9)) as { lineHeight?: number };
const inside = (p: Part, one: Part | string): boolean => (p.children ?? []).some((c) => c === one || (typeof c !== 'string' && inside(c, one)));
const buttons = (parts: Placed[]) => parts.filter((p) => ['button', 'tab'].includes(p.part.props.accessibilityRole as string));

/** The tab Day on a phone with `room` points between the bar and the tabs of the app. */
async function phone(width: number, room: number, fontScale: number, now = '13 9:41') {
  jest.useFakeTimers({ now: jan(now), advanceTimers: true });
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  let scroll = 0;
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
  const lay = () => onPhone([view.toJSON() as unknown as Part], size);
  const id = (testID: string, parts = lay()) => parts.find((p) => p.part.props.testID === testID)!;
  const setScroll = (y: number) => {
    const parts = lay(); const list = id('coach-calendar', parts);
    scroll = Math.max(0, Math.min(y, parts[parts.indexOf(list) + 1].height - room));
    (list.part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } });
  };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => setScroll(o.y)) as never);
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: { props: { onLayout: unknown } }, to: { props: { onLayout: unknown } }, done: (...at: number[]) => void) {
    const [a, b] = [this, to].map((v) => lay().find((p) => p.part.type === 'View' && p.part.props.onLayout === v.props.onLayout)!);
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  /** What the phone tells after it has laid out, the outer parts first. */
  const heard = new Map<string, string>();
  const tell = () => act(async () => {
    const parts = lay();
    for (const key of heard.keys()) if (!parts.some((p) => key === String(p.part.props.testID ?? 'body'))) heard.delete(key); // gone: it says so again when it is back
    parts.forEach((p) => {
      const hear = p.part.props.onLayout as ((e: object) => void) | undefined;
      if (!hear) return;
      const up = parts.filter((q) => (q.part.children ?? []).includes(p.part))[0];
      const layout = { x: p.x - (up?.x ?? 0), y: p.y - (up?.y ?? 0), width: p.width, height: p.height };
      const key = String(p.part.props.testID ?? 'body');
      if (heard.get(key) !== JSON.stringify(layout)) { heard.set(key, JSON.stringify(layout)); hear({ nativeEvent: { layout } }); }
    });
  });
  await waitFor(() => expect(view.getByTestId('calendar-tab-requests').props.accessibilityLabel).toBe('Requests 50+'));
  await tell();
  await fireEvent.press(view.getByTestId('calendar-tab-day'));
  await waitFor(() => expect(view.getByTestId('calendar-grid')).toBeTruthy());
  await tell();
  const press = async (testID: string) => { await fireEvent.press(view.getByTestId(testID)); await tell(); };
  return { view, lay, id, tell, press, setScroll, at: () => scroll };
}

const SIZES = [320, 375, 390].flatMap((width) => [1, 1.3, 2, 3.1].map((scale) => [width, scale] as const));

it.each(SIZES)('1, 3: %i wide, text at %d: the tabs in one row with all their words, the seven days inside the page, each 44 by 44 or more, on Day and on Week', async (width, scale) => {
  const { view, lay } = await phone(width, 700, scale);
  // No name of a day in the title breaks inside the word.
  const title = lay().find((p) => p.part.props.accessibilityRole === 'header')!.part;
  const high = (words: string) => onPhone([{ ...title, children: [words] }], { width: width - 48, height: 700, fontScale: scale }).find((p) => p.part.type === 'Text')!.height;
  for (const name of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) expect([name, high(`${name},`)]).toEqual([name, high('A')]);
  for (const tab of ['calendar-tab-day', 'calendar-tab-week']) {
    await fireEvent.press(view.getByTestId(tab));
    const parts = lay();
    const all = buttons(parts).filter((p) => p.part.props.accessibilityRole === 'tab' || /^calendar-day-\d$/.test(String(p.part.props.testID)));
    expect(all).toHaveLength(11);
    for (const b of all) expect([b.part.props.accessibilityLabel, b.width >= 43.99, b.height >= 44, b.x >= 0, right(b) <= width]).toEqual([b.part.props.accessibilityLabel, true, true, true, true]);
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect([a.part.props.accessibilityLabel, b.part.props.accessibilityLabel, a.y !== b.y || right(a) <= b.x + 0.01]).toEqual([a.part.props.accessibilityLabel, b.part.props.accessibilityLabel, true])));
    const words = ['Day', 'Week', 'Month', 'Requests 50+'].map((w) => parts.find((p) => p.part.type === 'Text' && drawn(p.part) === w)!);
    expect([new Set(words.map((p) => p.y)).size, words[0].x, right(words[3]) <= width - 24 + 0.5]).toEqual([1, 24, true]);
  }
});

it.each([1, 1.3, 2])('1: with a fourth tab too the row stands at 320 wide, text at %d', async (fontScale) => {
  const size = { width: 320, height: 700, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const four: [string, string][] = [['a', 'Day'], ['b', 'Week'], ['c', 'Month'], ['d', 'Requests 50+']];
  const view = await render(<View style={{ paddingHorizontal: 24 }}><CalendarTabs value="a" onChange={() => undefined} tabs={four} /></View>);
  const tabs = buttons(onPhone([view.toJSON() as unknown as Part], size));
  expect([tabs.length, new Set(tabs.map((t) => t.y)).size, right(tabs[3]) <= 296.5]).toEqual([4, 1, true]);
});

it.each(SIZES.flatMap(([w, s]) => (Object.keys(DAYS) as (keyof typeof DAYS)[]).map((which) => [w, s, which] as const)))(
  '6, 7, 8: %i wide, text at %d, %s: every word stands whole on its lines inside its block, no line of an hour runs through one, and no two press areas lie on each other', async (width, scale, which) => {
    week = DAYS[which];
    const { lay, id } = await phone(width, 700, scale);
    const parts = lay();
    const grid = id('calendar-grid', parts);
    const held = parts.filter((p) => inside(grid.part, p.part));
    const boxes = held.filter((p) => /^calendar-(card|field)/.test(String(p.part.props.testID)));
    expect(boxes.length).toBeGreaterThan(6);
    for (const text of held.filter((p) => p.part.type === 'Text' && drawn(p.part).trim())) {
      const said = drawn(text.part);
      const cap = Math.min(scale, Number(text.part.props.maxFontSizeMultiplier ?? Infinity));
      const lines = Math.round(text.height / (styleOf(text).lineHeight! * cap));
      expect([said, lines <= Number(text.part.props.numberOfLines ?? 1), text.x >= 0, right(text) <= width - 24 + 0.5]).toEqual([said, true, true, true]);
      // Only a name of 40 letters may end in dots; every other word has the room it needs.
      const [whole] = onPhone([{ ...text.part, props: { ...text.part.props, numberOfLines: undefined } }], { width: Math.ceil(text.width), height: 700, fontScale: scale }).filter((p) => p.part.type === 'Text');
      expect([said, whole.height <= text.height + 0.5 || said.startsWith('Maximiliana')]).toEqual([said, true]);
      const box = boxes.find((b) => text.x >= b.x && right(text) <= right(b) + 0.5 && text.y >= b.y - 0.5 && text.y < under(b));
      if (box) expect([said, under(text) <= under(box) + 0.5]).toEqual([said, true]);
    }
    // The lines of the hours lie over the fields and under the blocks.
    const lines = held.filter((p) => p.part.type === 'View' && !p.part.props.testID && (styleOf(p) as { height?: number }).height === 1);
    expect(lines.length).toBeGreaterThan(4);
    const fields = held.filter((p) => /^calendar-field/.test(String(p.part.props.testID)));
    const ground = held.filter((p) => p.part.type === 'Text' && ((grid.part.children ?? []).includes(p.part) || fields.some((f) => inside(f.part, p.part))));
    expect(ground.length).toBeGreaterThan(1);
    for (const text of ground) for (const line of lines) expect([drawn(text.part), under(line) <= text.y || line.y >= under(text)]).toEqual([drawn(text.part), true]);
    const presses = buttons(held);
    for (const b of presses) expect([b.part.props.accessibilityLabel, b.height >= 44]).toEqual([b.part.props.accessibilityLabel, true]);
    const rows = presses.filter((b) => String(b.part.props.testID).startsWith('calendar-row-'));
    rows.forEach((a, i) => rows.slice(i + 1).forEach((b) => expect(right(a) <= b.x || right(b) <= a.x || under(a) <= b.y + 0.01 || under(b) <= a.y + 0.01).toBe(true)));
    expect(under(grid)).toBeGreaterThanOrEqual(Math.max(...held.map(under)) - 0.5); // nothing hangs out of the grid
  });

// Between the bar and the tabs of the app: 375 by 667 (no notch: 64 and 60), and 390 by 844 (91 and 94).
const ROOMS = [[375, 543, 1], [375, 543, 1.3], [390, 659, 1]] as const;
it.each(ROOMS)('10: at %i with room %i, text at %d, the page opens with now no lower than its middle, once, and not at a tick', async (width, room, scale) => {
  for (const now of ['13 9:41', '13 13:24', '13 16:50']) {
    const { view, id, tell, at, setScroll, lay } = await phone(width, room, scale, now);
    const line = id('calendar-now');
    const end = lay()[lay().indexOf(id('coach-calendar')) + 1].height - room;
    expect([now, line.y + line.height / 2 - at() <= room / 2 + 0.5 || at() >= end - 0.5]).toEqual([now, true]);
    if (now === '13 9:41') expect(at()).toBeLessThan(line.y);
    setScroll(10);
    week = { sessions: [...weekOf(jan('11')).sessions, one('Eli Early', 'Call', '13 6:00', '13 7:00')] }; // every place moves with the new answer
    await act(async () => { await jest.advanceTimersByTimeAsync(61_000); });
    await tell();
    expect([!!id('calendar-row-eli'), at()]).toEqual([true, 10]);
    week = {};
    await view.unmount();
  }
});

it('10: another day opens with its first session no lower than the middle', async () => {
  week = { sessions: [one('Ana Reyes', 'Check-in call', '13 9:00', '13 9:30'), one('Zoe Last', 'Late call', '14 20:00', '14 21:00', LINK)], stretches: lies(14, 'open 7:00 20:00, open 21:00 24:00') };
  const { view, id, tell, at } = await phone(375, 543, 1);
  await fireEvent.press(view.getByTestId('calendar-day-4'));
  await tell();
  expect(id('calendar-card-zoe').y - at()).toBeCloseTo(543 / 2 + 1.5, 0);
});

it.each(ROOMS)('4, 11: at %i with room %i, text at %d, the card of every block and the answer to a cancel stand in sight under the days, which stay', async (width, room, scale) => {
  const go = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  api.cancelSession.mockResolvedValue({ id: 'jordan' } as CoachingSession);
  week = { ...weekOf(jan('11')), sessions: [...weekOf(jan('11')).sessions, one('Zoe Last', 'Late call', '13 16:30', '13 17:00', LINK)] };
  const { view, id, press, tell, setScroll, at } = await phone(width, room, scale);
  const pin = id('calendar-pinned').height;
  expect(pin).toBeLessThan(room / 2);
  const seen = (testID: string) => { const p = id(testID); return [p.y - at() >= pin, under(p) - at() <= room || p.y - at() <= pin + 24.5]; };
  for (const s of ['ana', 'maya', 'jordan', 'zoe']) {
    for (const from of [0, 5000]) {
      setScroll(from);
      await press(`calendar-row-${s}`);
      expect([s, from, ...seen('calendar-day-answer')]).toEqual([s, from, true, true]);
      expect(id('calendar-day-answer').y).toBeGreaterThanOrEqual(under(id(`calendar-card-${s}`)));
      await press(`calendar-row-${s}`);
    }
  }
  await press('calendar-row-jordan');
  await press('coach-cancel-session-jordan');
  await act(async () => go.mock.calls[0][2]?.[1].onPress?.());
  await waitFor(() => expect(view.getByText('Session cancelled in TGP.', { includeHiddenElements: true })).toBeTruthy());
  await tell();
  expect(seen('calendar-day-answer')).toEqual([true, true]);
});
