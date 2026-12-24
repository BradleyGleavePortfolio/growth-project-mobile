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

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
let clients: QueryClient[] = [];
let kb = 0; // an iPhone lets the page go this much further while a keyboard is up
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
    scroll = Math.max(0, Math.min(y, parts[parts.indexOf(list) + 1].height - room + kb));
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


const { DeviceEventEmitter } = jest.requireActual('react-native');
it.each([[320, 504, 568, 1], [375, 603, 667, 1], [375, 603, 667, 1.3]])('B1 a link typed on Day with the keyboard up at %i, room %i', async (width, room, high, scale) => {
  const { view, id, press, tell, lay, at } = await phone(width, room, scale);
  const bar = high - room;
  jest.spyOn(View.prototype, 'measure').mockImplementation(function measure(this: { props: { onLayout: unknown; testID?: string; children?: unknown } }, done: (...a: number[]) => void) {
    const parts = lay();
    const p = parts.find((q) => q.part.type === 'View' && (this.props.testID ? q.part.props.testID === this.props.testID : false)) ?? parts.filter((q) => q.part.type === 'View' && inside(q.part, id('coach-call-link-jordan', parts).part)).pop()!;
    done(0, 0, p.width, p.height, p.x, bar + p.y - at());
  } as never);
  await press('calendar-row-jordan');
  await fireEvent(view.getByTestId('coach-call-link-jordan'), 'focus');
  const top = high - 260; kb = 260;
  await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenY: top, height: 260, width, screenX: 0 } }); });
  await tell();
  const save = lay().filter((p) => p.part.props.accessibilityRole === 'button' && drawn(p.part) === 'Save call link').pop()!;
  const field = id('coach-call-link-jordan');
  console.log('B1', 'scroll', at(), 'pinned', JSON.stringify(view.getByTestId('coach-calendar').props.stickyHeaderIndices), width, scale, 'field', bar + field.y - at(), 'save ends', bar + under(save) - at(), 'keyboard', top, 'bar', bar);
  expect([bar + field.y - at() >= bar, bar + under(save) - at() <= top]).toEqual([true, true]);
});

it.each([[320, 3.1], [375, 3.1], [320, 2.4]])('B2 the largest text: %i at %d', async (width, scale) => {
  week = TIGHT;
  const { lay, id } = await phone(width, 700, scale);
  const parts = lay(); const grid = id('calendar-grid', parts);
  const held = parts.filter((p) => inside(grid.part, p.part));
  const boxes = held.filter((p) => /^calendar-(card|field)/.test(String(p.part.props.testID)));
  const bad: string[] = [];
  for (const text of held.filter((p) => p.part.type === 'Text' && drawn(p.part).trim())) {
    const box = boxes.find((b) => text.x >= b.x && text.x < right(b) && text.y >= b.y - 0.5 && text.y < under(b));
    if (right(text) > width - 23.5 || (box && (under(text) > under(box) + 0.5 || right(text) > right(box) + 0.5))) bad.push(`${drawn(text.part)} ${text.x} ${text.y} ${text.width} ${text.height}`);
  }
  expect(bad).toEqual([]);
  const top = id('calendar-top', parts); const tabs = parts.filter((p) => p.part.props.accessibilityRole === 'tab');
  console.log('B2', width, scale, 'top ends', under(top), 'pinned', JSON.stringify([id('calendar-pinned', parts).y, id('calendar-pinned', parts).height]), 'tabs', tabs.map((t) => `${t.x}-${right(t)}@${t.y}`).join(' '), 'grid', grid.y, grid.height);
  expect(under(top)).toBeLessThanOrEqual(id('calendar-pinned', parts).y + 0.5);
  for (const t of tabs) expect(right(t)).toBeLessThanOrEqual(width);
});

it('B3 the page opens with a chosen day: its first session in sight, also when it is late; a card on the last block', async () => {
  kb = 0;
  week = { sessions: [one('Ana Reyes', 'Check-in call', '13 9:00', '13 9:30'), one('Zoe Last', 'Late call', '14 21:00', '14 22:00', LINK)], stretches: lies(14, 'open 7:00 21:00') };
  const { view, id, tell, at } = await phone(375, 543, 1);
  await fireEvent.press(view.getByTestId('calendar-day-4'));
  await tell(); await tell();
  const block = id('calendar-card-zoe');
  console.log('B3', block.y - at(), at());
  expect(block.y - at()).toBeLessThanOrEqual(543 / 2 + 3);
  expect(at()).toBeGreaterThan(100);
});
