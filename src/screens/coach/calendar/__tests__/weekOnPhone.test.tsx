/**
 * COACH-WEEK-M: the coach's week laid out by the phone's own engine (testSupport/phoneScreen.ts). A browser shares out
 * missing room in another way, so only this holds that no word is pressed until it breaks by letters, that nothing
 * leaves the page, and that every button is 44 or more, on small phones and with large text.
 */
import React from 'react';
import { Dimensions, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { useCurrentUser } from '../../../../hooks/useCurrentUser';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const NOW = new Date(2026, 9, 14, 9, 41); // Wednesday
const LONG = 'Maximiliana-Alexandrina-Wilhelmina-Konst';
const one = (id: string, name: string | null, kind: string, day: number, hour: number, over: Partial<CoachingSession> = {}) => ({
  id, client_id: id, coach_id: 'coach-1', status: 'scheduled', title: kind, client_name: name, video_url: null, meeting_link_status: 'pending',
  start_at: new Date(2026, 9, day, hour).toISOString(), end_at: new Date(2026, 9, day, hour, 30).toISOString(), ...over,
}) as CoachingSession;
const ask = { status: 'requested' as const, request_expires_at: new Date(2026, 9, 15, 12).toISOString() };
const moved = { moved_by_role: 'client' as const, moved_from_start_at: new Date(2026, 8, 30, 10).toISOString() };
/** Every kind of row, at the widest times, with a short name, a long one and none. */
const WEEK = [
  one('done', 'Ana Reyes', 'Check-in call', 12, 9, { status: 'completed', client_id: 'mark' }), one('missed', 'Leo Park', 'Check-in call', 13, 9, { status: 'no_show' }),
  one('mark', 'Ana Reyes', 'Check-in call', 14, 0), one('long', `${LONG} Berg`, 'A long talk about the plan for the next twelve weeks', 14, 10),
  one('late', null, 'Strength session', 14, 12), one('ask', 'Nina Ortiz', 'Check-in call', 14, 22, ask),
  one('thu', 'Ruth Hall', 'Welcome call', 15, 10, moved), one('fri', `${LONG} Hall`, 'Form review', 16, 12, { ...ask, ...moved }), one('sun', 'Jo Li', 'Form review', 18, 10),
];
const sixty = Array.from({ length: 50 }, (_, i) => one(`r${i}`, 'Ben Ford', 'Form review', 20, 10, ask));
const clients: QueryClient[] = [];
let left: (() => React.ReactNode) | undefined;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-1', role: 'coach', name: 'Sam Doe' });
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, sessions: WEEK, stretches: [], full_days: [] }) as never);
  api.listMySessions.mockImplementation(async (_n, opts) => (opts?.status?.includes('requested') ? sixty : []));
});
afterEach(async () => { await cleanup(); for (const client of clients.splice(0)) client.clear(); jest.useRealTimers(); });

const drawnWords = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(drawnWords).join('')).replace(/\u00A0/g, ' ');
/** Where two facts have no room side by side, the second stands under the first and the dot goes: here they read as one. */
const words = (p: Part | string) => drawnWords(p).replace(/\n/g, ' \u00B7 ');
const right = (p: Placed) => p.x + p.width;
const under = (p: Placed) => p.y + p.height;
const lineOf = (p: Placed, scale: number) => {
  const cap = (p.part.props.maxFontSizeMultiplier as number | undefined) ?? Infinity;
  return Math.max(...([p.part.props.style].flat(9) as { lineHeight?: number }[]).map((s) => s?.lineHeight ?? 0)) * Math.min(scale, cap);
};
async function page(width: number, fontScale: number, name = 'Sam Doe') {
  (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-1', role: 'coach', name });
  const size = { width, height: 844, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  const navigation = { addListener: () => () => undefined, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }), setOptions: (o: { headerLeft?: () => React.ReactNode }) => { left = o.headerLeft; } };
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('calendar-row-mark')).toBeTruthy());
  await waitFor(() => expect(view.getByTestId('calendar-waiting')).toBeTruthy());
  const all = () => onPhone([view.toJSON() as unknown as Part], size);
  const text = (line: string, parts = all()) => { const found = parts.find((p) => p.part.type === 'Text' && words(p.part) === line); if (!found) throw new Error(`Not on the page: ${line}`); return found; };
  const id = (testID: string, parts = all()) => parts.find((p) => p.part.props.testID === testID)!;
  return { view, all, text, id, size };
}

const SIZES = [320, 360, 375, 390].flatMap((width) => [1, 1.3, 2, 3.1].map((scale) => [width, scale] as const));

const soft = (got: unknown) => { const run = (f: () => void) => { try { f(); } catch (e) { process.stdout.write('DBGSOFT ' + expect.getState().currentTestName + ' ' + JSON.stringify(got) + '\n'); } }; const e = expect(got) as any; return { toEqual: (w: unknown) => run(() => e.toEqual(w)), toBeGreaterThanOrEqual: (w: unknown) => run(() => e.toBeGreaterThanOrEqual(w)), toBeLessThanOrEqual: (w: unknown) => run(() => e.toBeLessThanOrEqual(w)), toBe: (w: unknown) => run(() => e.toBe(w)), toBeTruthy: () => run(() => e.toBeTruthy()), toBeNull: () => run(() => e.toBeNull()), toHaveLength: (w: number) => run(() => e.toHaveLength(w)) }; };
it.each(SIZES)('%i wide, text at %d: every word stands whole inside the page, no time or day turns, each button is 44 or more', async (width, scale) => {
  const { view, all, text, id } = await page(width, scale);
  await act(async () => { await fireEvent.press(view.getByTestId('calendar-row-late')); });
  const parts = all();
  const said = parts.filter((p) => p.part.type === 'Text' && words(p.part).trim() && words(p.part) !== '\uE000');
  for (const p of said) {
    soft([words(p.part), p.x >= 0, right(p) <= width + 0.5]).toEqual([words(p.part), true, true]);
    // No line turns at a dot: it is one line, or every dot is gone.
    soft([words(p.part), /\n[^]*\u00B7|\u00B7[^]*\n/.test(drawnWords(p.part))]).toEqual([words(p.part), false]);
    if (drawnWords(p.part).includes('\u00B7') && !drawnWords(p.part).includes('\n')) soft([words(p.part), Math.round(p.height / lineOf(p, scale))]).toEqual([words(p.part), 1]);
    // A time, a day, a word of the tabs, of the bar's numbers: one line each.
    if (/^(\d+:\d\d [AP]M|[A-Z][a-z]{2} \d+|Week|Requests 50\+|Mark done|Done|to come|\d+)$/.test(words(p.part))) {
      // At the largest text no phone has room for "Requests 50+" side by side: "50+" stands under it, and no word breaks.
      soft([words(p.part), Math.round(p.height / lineOf(p, scale))]).toEqual([words(p.part), scale > 3 && /^Requests/.test(words(p.part)) ? 2 : 1]);
    }
  }
  // What stands in a card stays in it: the day and the hour go one under the other where both have no room.
  const card = id('calendar-week-card', parts);
  for (const p of said.filter((q) => q.y >= card.y && under(q) <= under(card))) soft([words(p.part), right(p) <= right(card) - 16 + 0.5]).toEqual([words(p.part), true]);
  // No word is squeezed: what stands beside a time keeps the room its longest plain word needs.
  for (const line of ['Your client \u00B7 Strength session', 'Nina asks for a check-in call', 'Jo \u00B7 Form review']) {
    const p = text(line, parts);
    soft([line, p.height / lineOf(p, scale) <= Math.ceil(line.length / 9)]).toEqual([line, true]);
  }
  for (const b of parts.filter((p) => ['button', 'tab'].includes(p.part.props.accessibilityRole as string))) {
    const slop = (b.part.props.hitSlop as { top?: number; bottom?: number } | undefined) ?? {};
    soft([b.part.props.accessibilityLabel, b.height + (slop.top ?? 0) + (slop.bottom ?? 0) >= 44, right(b) <= width]).toEqual([b.part.props.accessibilityLabel, true, true]);
  }
  // Mark done is the row's neighbour, on the row's own ground, and no second button covers it.
  const row = id('calendar-row-mark', parts);
  const done = id('coach-complete-mark', parts);
  soft([done.y >= row.y, under(done) <= under(row) + 0.5, right(done) <= right(row) + 0.5]).toEqual([true, true, true]);
});

it.each([...SIZES, ...SIZES, ...SIZES, ...SIZES, ...SIZES])('%i wide, text at %d: the ring stands beside the words or under them, and its number fits in it', async (width, scale) => {
  for (const name of ['Sam Doe', 'Bartholomew Berg', `${LONG} Berg`]) {
    const { all, text, id, view } = await page(width, scale, name);
    const parts = all();
    const title = text(`${name.split(' ')[0]}\u2019s week`, parts);
    const ring = id('calendar-ring', parts);
    expect([ring.width, ring.height]).toEqual([94, 94]);
    expect(right(ring)).toBeLessThanOrEqual(width - 24 + 0.5);
    if (ring.y < under(title)) expect(ring.x).toBeGreaterThanOrEqual(right(title)); // beside
    // "Bartholomew's" and "week" are a line each at most: the ring never presses a name until it breaks by letters.
    if (!name.startsWith(LONG)) expect([name, Math.round(title.height / lineOf(title, scale)) <= 2]).toEqual([name, true]);
    const sub = text('Oct 12 to 18 \u00B7 7 sessions', parts);
    expect([name, Math.round(sub.height / lineOf(sub, scale)) <= 2]).toEqual([name, true]);
    const small = text('to come', parts);
    const big = parts.find((p) => p.part.type === 'Text' && p.x >= ring.x && right(p) <= right(ring) && p.y >= ring.y && under(p) <= small.y + 0.5 && /^\d+$/.test(words(p.part)))!;
    // Inside the band: 94 less two times its 9. No letter of either stands below its line, 3 above the box's end.
    if (!big) { process.stdout.write('DBGRING ' + JSON.stringify({ name, width, scale, ring: [ring.x, ring.y], small: [small.x, small.y, small.width, small.height], t: parts.filter((p) => p.part.type === 'Text' && /^\d+$/.test(words(p.part))).map((p) => [words(p.part), p.x, p.y, p.width, p.height]) }) + '\n'); }
    const middle = [ring.x + 47, ring.y + 47];
    for (const p of [big, small]) for (const [x, y] of [p.x, right(p)].flatMap((side) => [[side, p.y + 3], [side, under(p) - 3]])) {
      expect([name, words(p.part), Math.hypot(x - middle[0], y - middle[1]) <= 37.6]).toEqual([name, words(p.part), true]);
    }
    await view.unmount();
  }
});

it.each(SIZES.flatMap(([width, scale]) => (['long', 'thu'] as const).map((which) => [width, scale, which] as const)))(
  '%i wide, text at %d: the open row of %s says whole, inside the page, that its session has left the calendar', async (width, scale, which) => {
    const { view, all, text, id } = await page(width, scale);
    await act(async () => { await fireEvent.press(view.getByTestId(`calendar-row-${which}`)); });
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, sessions: WEEK.filter((s) => s.id !== which), stretches: [], full_days: [] }) as never);
    await act(async () => { await jest.advanceTimersByTimeAsync(61_000); });
    const parts = all();
    const line = text('No longer in your calendar.', parts);
    const row = id(`calendar-row-${which}`, parts);
    const field = id(`coach-call-link-${which}`, parts);
    expect([line.x >= row.x, right(line) <= right(row) + 0.5, line.y >= row.y, under(line) <= under(row) + 0.5]).toEqual([true, true, true, true]);
    expect(Math.round(line.height / lineOf(line, scale))).toBeLessThanOrEqual(3); // no word breaks by its letters
    expect([field.y >= under(row), right(field) <= width]).toEqual([true, true]);
  });

it.each([[390, 1], [375, 1]])('at %i wide and normal text a row of the drawing takes the lines of the drawing', async (width, scale) => {
  const { text } = await page(width, scale);
  for (const line of ['Ana \u00B7 Check-in call', 'Ruth \u00B7 Welcome call', 'Nina asks for a check-in call', 'Oct 12 to 18 \u00B7 7 sessions']) {
    const p = text(line);
    expect([line, Math.round(p.height / lineOf(p, scale))]).toEqual([line, 1]);
  }
});

it.each([[320, 1], [320, 1.3], [320, 2], [390, 1.3]])('at %i wide, text at %d, the arrows and "This week" leave the bell and the gear their place in the bar', async (width, scale) => {
  const { view } = await page(width, scale);
  const next = (left?.() as React.ReactElement<{ children: React.ReactNode[] }>).props.children[1] as React.ReactElement<{ onPress: () => void }>;
  await act(async () => next.props.onPress());
  await waitFor(() => expect(view.queryByTestId('calendar-row-mark')).toBeNull());
  const bar = await render(<View style={{ flexDirection: 'row' }}>{left?.()}</View>);
  const placed = onPhone([bar.toJSON() as unknown as Part], { width, height: 56, fontScale: scale });
  const back = placed.find((p) => p.part.props.accessibilityLabel === 'This week')!;
  expect(back.height).toBeGreaterThanOrEqual(44);
  expect(right(back)).toBeLessThanOrEqual(width - 16 - 2 * 44 - 16);
});
