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
const DAYS_ = { 'the drawing': {}, 'a tight day': TIGHT, 'words at the hours': ON_THE_HOUR };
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


void DAYS_;
const NOTE = 'Doctor and then the school play of my son';
/** Every kind of ground, each beginning `at` minutes past an hour, twice in another order. */
const DAY_OF = (at: number, turn: boolean) => {
  const t = (h: number) => `${h}:${String(at).padStart(2, '0')}`;
  const kinds = ['break', `off=${NOTE}`, 'outside', 'open', 'off=Dentist', 'break', 'open', 'off'];
  const list = turn ? [...kinds].reverse() : kinds;
  let h = 8;
  const pieces = list.map((k) => { const [kind, note] = k.split('='); const long = kind === 'open' ? 1 : 2; const from = t(h); h += long; return `${kind} ${from} ${t(h)}${note ? `=${note}` : ''}`; });
  return { sessions: [one('Maya Lind', 'Form review', '13 8:00', `13 8:${at}`, LINK), one('Ana Reyes', 'Check-in call', `13 ${h}:${at}`, `13 ${h + 1}:${at}`)], stretches: lies(13, pieces.join(', ')) };
};
const NOWS = { early: '13 7:00', inside: '13 10:20' } as const;
it.each([320, 375, 390].flatMap((w) => [1, 1.3, 2].flatMap((s) => [35, 45, 52, 57].map((at) => [w, s, at] as const))))(
  'LS2-7: %i wide, text at %d, every kind of ground %i minutes past the hour: no line runs through a word', async (width, scale, at) => {
    const now = NOWS[at === 52 ? 'inside' : 'early'];
    week = DAY_OF(at, at % 2 === 0);
    const { lay, id } = await phone(width, 700, scale, now);
    const parts = lay();
    const grid = id('calendar-grid', parts);
    const held = parts.filter((p) => inside(grid.part, p.part));
    const boxes = held.filter((p) => /^calendar-(card|field)/.test(String(p.part.props.testID)));
    expect(boxes.length).toBeGreaterThan(3);
    for (const text of held.filter((p) => p.part.type === 'Text' && drawn(p.part).trim())) {
      const said = drawn(text.part);
      const cap = Math.min(scale, Number(text.part.props.maxFontSizeMultiplier ?? Infinity));
      const lines = Math.round(text.height / (styleOf(text).lineHeight! * cap));
      expect([said, lines <= Number(text.part.props.numberOfLines ?? 1), text.x >= 0, right(text) <= width - 24 + 0.5]).toEqual([said, true, true, true]);
      // Only a name of 40 letters may end in dots; every other word has the room it needs.
      const [whole] = onPhone([{ ...text.part, props: { ...text.part.props, numberOfLines: undefined } }], { width: Math.ceil(text.width), height: 700, fontScale: scale }).filter((p) => p.part.type === 'Text');
      expect([said, whole.height <= text.height + 0.5 || said.startsWith('Christopher') || said.startsWith('Maximiliana')]).toEqual([said, true]);
      const box = boxes.find((b) => text.x >= b.x && right(text) <= right(b) + 0.5 && text.y >= b.y - 0.5 && text.y < under(b));
      if (box) expect([said, under(text) <= under(box) + 0.5]).toEqual([said, true]);
    }
    // The lines of the hours lie over the fields and under the blocks.
    const lines = held.filter((p) => p.part.type === 'View' && !p.part.props.testID && (styleOf(p) as { height?: number }).height === 1);
    expect(lines.length).toBeGreaterThan(1);
    const fields = held.filter((p) => /^calendar-field/.test(String(p.part.props.testID)));
    const ground = held.filter((p) => p.part.type === 'Text' && ((grid.part.children ?? []).includes(p.part) || fields.some((f) => inside(f.part, p.part))));
    expect(ground.length).toBeGreaterThan(1);
    for (const text of ground) for (const line of lines) expect([drawn(text.part), under(line) <= text.y || line.y >= under(text)]).toEqual([drawn(text.part), true]);
    const presses = buttons(held);
    for (const b of presses) expect([b.part.props.accessibilityLabel, b.height >= 44]).toEqual([b.part.props.accessibilityLabel, true]);
    const rows = presses.filter((b) => String(b.part.props.testID).startsWith('calendar-row-'));
    rows.forEach((a, i) => rows.slice(i + 1).forEach((b) => expect(right(a) <= b.x || right(b) <= a.x || under(a) <= b.y + 0.01 || under(b) <= a.y + 0.01).toBe(true)));
    const texts = ground.map((g) => drawn(g.part));
    expect([texts.filter((x) => x === 'Break').length > 0, texts.some((x) => x.startsWith('Outside')), texts.some((x) => x.startsWith('Time off'))]).toEqual([true, true, true]);
  });
void [act, Alert];
