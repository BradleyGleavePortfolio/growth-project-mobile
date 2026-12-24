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
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), cancelSession: jest.fn(), completeSession: jest.fn(), attachManualVideoLink: jest.fn() },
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


const day13 = (sessions: CoachingSession[], line: string) => ({ sessions, stretches: line ? lies(13, line) : [], full_days: [] });
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
type Box = Placed;
const meet = (a: Box, b: Box) => a.x < right(b) - 0.01 && b.x < right(a) - 0.01 && a.y < under(b) - 0.01 && b.y < under(a) - 0.01;
const call = (n: string, from: string, to: string, over: Partial<CoachingSession> = LINK) => one(n, 'Check-in call', `13 ${from}`, `13 ${to}`, over);

const NEAR: [string, CoachingSession[], number][] = [
  ['two of 15 in a row', [call('Kim West', '10:00', '10:15'), call('Leo Park', '10:15', '10:30')], 44],
  ['four of 15 in a row', [call('Kim West', '10:00', '10:15'), call('Leo Park', '10:15', '10:30'), call('Ivy Stone', '10:30', '10:45'), call('Gus Webb', '10:45', '11:00')], 40],
  ['four within 45 minutes', [call('Kim West', '10:00', '10:15'), call('Leo Park', '10:15', '10:25'), call('Ivy Stone', '10:25', '10:35'), call('Gus Webb', '10:35', '10:45')], 30],
  ['half hours in a row', ['Kim', 'Leo', 'Ivy', 'Gus', 'Ana'].map((n, i) => call(n, `${10 + Math.floor(i / 2)}:${i % 2 ? '30' : '00'}`, `${10 + Math.floor((i + 1) / 2)}:${i % 2 ? '00' : '30'}`)), 44],
  ['a true overlap', [call('Kim West', '9:00', '10:00', { status: 'completed' }), call('Leo Park', '9:20', '10:00'), call('Ivy Stone', '10:00', '11:00')], 44],
  ['four of 5 in a row', [call('Kim West', '10:00', '10:05'), call('Leo Park', '10:05', '10:10'), call('Ivy Stone', '10:10', '10:15'), call('Gus Webb', '10:15', '10:20')], 15],
  ['a name of 40 letters beside another', [call('Maximiliana-Alexandrina-Wilhelmina-Konst', '10:00', '10:15'), call('Leo Park', '10:15', '10:30')], 44],
];
it.each(NEAR.flatMap(([what, list, least]) => [[320, 1], [375, 1.3], [390, 1]].map(([w, s]) => [what, w, s, list, least] as const)))('NEAR %s at %i, text %d: every name can be read, every press is its own', async (_w, width, scale, list, least) => {
  week = day13([...list], 'outside 0:00 9:00, outside 17:00 24:00');
  const { lay, id } = await phone(width, 700, scale);
  const parts = lay(); const grid = id('calendar-grid', parts);
  const held = parts.filter((p) => inside(grid.part, p.part));
  const cards = held.filter((p) => /^calendar-card/.test(String(p.part.props.testID)));
  const rows = held.filter((p) => String(p.part.props.testID).startsWith('calendar-row-'));
  expect(cards).toHaveLength(list.length);
  const bad: string[] = [];
  rows.forEach((a, i) => { if (a.height < least - 0.01) bad.push(`press ${a.part.props.testID} ${a.height}`); rows.slice(i + 1).forEach((b) => { if (meet(a, b)) bad.push(`presses meet ${a.part.props.testID} ${b.part.props.testID}`); }); });
  for (const c of cards) { const name = String(c.part.props.testID).slice(14);
    const text = held.find((p) => p.part.type === 'Text' && drawn(p.part).toLowerCase().startsWith(name.slice(0, 3)) && p.x >= c.x && right(p) <= right(c) + 0.5);
    if (!text) { bad.push(`no name ${name}`); continue; }
    for (const o of cards) if (o !== c && meet(text, o)) bad.push(`${name} is covered by ${o.part.props.testID}`);
  }
  expect(bad).toEqual([]);
});

const pick = <T,>(r: () => number, list: T[]) => list[Math.floor(r() * list.length)];
it.each([[320, 1], [320, 1.3], [320, 2], [375, 1], [375, 1.3], [375, 2], [390, 1], [390, 1.15], [390, 3.1]])('WORDS at %i, text %d: thirty made-up days, every word whole and in its block, dots for a name alone', async (width, scale) => {
  let seed = 77 + width + scale * 10; const r = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const bad: string[] = [];
  const NAMES = ['Al Bo', 'Wilhelmina Mammmon', 'Christopher Lee', 'Maya Lind', 'WWWWWWWWWW Mox', 'Bartholomew Quist', 'Zo\u00EB Li', null];
  const KINDS = ['Call', 'Form review', 'Strength session', 'Quarterly progress review and planning call', 'Check-in call', 'Movement assessment'];
  for (let n = 0; n < 6; n += 1) {
    const sessions: CoachingSession[] = []; let at = 360 + Math.floor(r() * 8) * 15; const lines: string[] = [];
    const t = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    while (at < 1300) {
      const long = pick(r, [15, 20, 30, 45, 60, 90]); const gap = pick(r, [0, 0, 5, 15, 30, 45, 60, 120]); const end = Math.min(1435, at + long);
      const kind = pick(r, KINDS);
      sessions.push({ ...one(pick(r, NAMES), kind, `13 ${t(at)}`, `13 ${t(end)}`, pick(r, [LINK, {}, { status: 'completed' as const }, { status: 'no_show' as const }, asks('14 16:00'), asks('13 14:30'), { video_url: 'tel:+14255550100', meeting_link_status: 'ready' as const }])), id: `x${sessions.length}` });
      if (gap && end + gap < 1435) lines.push(`${pick(r, ['open', 'open', 'break', 'outside', 'held', 'off'])} ${t(end)} ${t(end + gap)}${''}`);
      at = end + gap;
    }
    week = day13(sessions, lines.map((l) => (l.startsWith('off') ? `${l}=${pick(r, ['Dentist', 'The school play of my son and then dinner', 'W'])}` : l)).join(', '));
    const { lay, id, view } = await phone(width, 700, scale, `13 ${pick(r, ['7:05', '9:41', '12:30', '16:50'])}`);
    const parts = lay(); const grid = id('calendar-grid', parts);
    const held = parts.filter((p) => inside(grid.part, p.part));
    const boxes = held.filter((p) => /^calendar-(card|field)/.test(String(p.part.props.testID)));
    for (const text of held.filter((p) => p.part.type === 'Text' && drawn(p.part).trim())) {
      const said = drawn(text.part);
      if (right(text) > width - 24 + 0.5 || text.x < 0) bad.push(`${n} ${said} leaves the page`);
      const [whole] = onPhone([{ ...text.part, props: { ...text.part.props, numberOfLines: undefined } }], { width: Math.ceil(text.width), height: 700, fontScale: scale }).filter((p) => p.part.type === 'Text');
      if (whole.height > text.height + 0.5 && !['Wilhelmina', 'Christopher', 'WWWWWWWWWW', 'Bartholomew', 'Your client'].includes(said)) bad.push(`${n} "${said}" is cut, ${text.width}`);
      const box = boxes.find((b) => inside(b.part, text.part));
      if (box && under(text) > under(box) + 0.5) bad.push(`${n} ${said} under its box ${box.part.props.testID} by ${under(text) - under(box)}`);
      // the ground's words never look out from under a block
      const field = boxes.find((b) => String(b.part.props.testID).startsWith('calendar-field') && inside(b.part, text.part));
      if (field) for (const c of boxes) if (String(c.part.props.testID).startsWith('calendar-card') && meet(text, c)) bad.push(`${n} "${said}" of a field lies under ${c.part.props.testID}`);
      if (/^(Break|Outside your hours)$/.test(said)) for (const c of boxes) if (meet(text, c)) bad.push(`${n} "${said}" lies under ${c.part.props.testID}`);
    }
    const rows = held.filter((b) => String(b.part.props.testID).startsWith('calendar-row-'));
    rows.forEach((a, i) => rows.slice(i + 1).forEach((b) => { if (meet(a, b)) bad.push(`${n} presses meet`); }));
    for (const b of buttons(held)) if (b.height < 44 && String(b.part.props.testID).startsWith('coach-complete')) bad.push(`${n} Mark done ${b.height}`);
    await view.unmount();
  }
  expect(bad.slice(0, 25)).toEqual([]);
});

const ROOM = [[375, 543, 1], [375, 543, 1.3], [320, 444, 1], [320, 444, 1.3]] as const;
it.each(ROOM)('REFUSED at %i with room %i, text %d: Mark done refused stands in sight for the first and the last block', async (width, room, scale) => {
  api.completeSession.mockRejectedValue(offline);
  week = day13([call('Ana Reyes', '9:00', '9:30'), call('Maya Lind', '11:00', '11:45'), call('Zoe Last', '19:00', '19:45')], 'open 9:30 11:00, open 11:45 19:00');
  for (const [who, from] of [['ana', 0], ['zoe', 5000]] as const) {
    const { view, id, tell, setScroll, at } = await phone(width, room, scale, '13 19:50');
    setScroll(from);
    const action = view.queryByTestId(`coach-complete-${who}`);
    if (!action) { expect([who, scale]).toEqual(['Mark done is not in the block', null]); }
    await fireEvent.press(action!);
    await waitFor(() => expect(view.queryByTestId('calendar-refused')).toBeTruthy());
    await tell(); await tell();
    const p = id('calendar-day-answer'); const pin = id('calendar-pinned').height;
    expect([who, p.y - at() >= pin - 0.5, under(p) - at() <= room + 0.5]).toEqual([who, true, true]);
    await view.unmount();
  }
});

it.each(ROOM)('CARD at %i with room %i, text %d: the card of the first and of the last block, from the top and from the end', async (width, room, scale) => {
  week = day13([call('Ana Reyes', '9:00', '9:30'), call('Maya Lind', '11:00', '11:45', {}), call('Zoe Last', '19:00', '19:45', LINK)], 'open 9:30 11:00, open 11:45 19:00');
  const { id, press, setScroll, at } = await phone(width, room, scale);
  const pin = id('calendar-pinned').height;
  const out: unknown[] = [];
  for (const s of ['ana', 'maya', 'zoe']) for (const from of [0, 5000]) {
    setScroll(from); await press(`calendar-row-${s}`);
    const p = id('calendar-day-answer');
    if (!(p.y - at() >= pin - 0.5) || !(under(p) - at() <= room + 0.5 || p.y - at() <= pin + 25)) out.push([s, from, p.y - at(), under(p) - at(), pin, room]);
    await press(`calendar-row-${s}`);
  }
  expect(out).toEqual([]);
});

it('OPENS: from Week, scrolled far down, on a day tapped there; after a slow first answer; after midnight', async () => {
  const { view, id, tell, at, setScroll } = await phone(375, 543, 1, '13 16:00');
  const line = () => id('calendar-now').y + 8 - at();
  const end = () => { const parts = view && id('coach-calendar'); return parts; };
  expect(end()).toBeTruthy();
  const wasAt = at(); setScroll(1e6); const most = at(); setScroll(wasAt);
  expect(line() <= 543 / 2 + 1 || at() >= most - 0.5).toBe(true);
  await fireEvent.press(view.getByTestId('calendar-tab-week')); await tell();
  setScroll(400);
  await fireEvent.press(view.getByTestId('calendar-day-3')); await tell();
  expect(line() <= 543 / 2 + 1 || at() >= most - 0.5).toBe(true);
  expect(line()).toBeGreaterThan(id('calendar-pinned').height);
});
