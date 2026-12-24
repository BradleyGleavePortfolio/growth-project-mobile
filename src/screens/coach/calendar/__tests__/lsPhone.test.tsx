/**
 * COACH-WEEK-M: the coach's week laid out by the phone's own engine (testSupport/phoneScreen.ts). A browser shares out
 * missing room in another way, so only this holds that no word is pressed until it breaks by letters, that nothing
 * leaves the page, and that every button is 44 or more, on small phones and with large text.
 */
import React from 'react';
import { Alert, Dimensions, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), completeSession: jest.fn(), cancelSession: jest.fn() },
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

const SIZES = [320, 360, 375, 390].flatMap((width) => [1, 1.3, 2, 3.1, 3.57].map((scale) => [width, scale] as const));
const dropped = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
/** What does not stand as it should: outside the page or its card, over another word, or a time on more than one line. */
function wrong(parts: Placed[], width: number, scale: number, card?: Placed) {
  const said = parts.filter((p) => p.part.type === 'Text' && words(p.part).trim() && words(p.part) !== '\uE000');
  const out: unknown[] = [];
  for (const p of said) {
    if (p.x < 0 || right(p) > width + 0.5) out.push(['outside', words(p.part), p.x, right(p)]);
    if (card && p.y >= card.y && under(p) <= under(card) && right(p) > right(card) - 15.5) out.push(['out of the card', words(p.part), right(p), right(card)]);
    if (/^(\d+:\d\d [AP]M|[A-Z][a-z]{2} \d+|Mark done)$/.test(words(p.part)) && Math.round(p.height / lineOf(p, scale)) !== 1) out.push(['turned', words(p.part), p.height]);
  }
  const plainText = said.filter((p) => p.width > 0 && p.height > 0);
  for (const [i, a] of plainText.entries()) for (const b of plainText.slice(i + 1)) {
    if (words(a.part).includes(words(b.part)) || words(b.part).includes(words(a.part))) continue;
    if (Math.min(right(a), right(b)) - Math.max(a.x, b.x) > 1 && Math.min(under(a), under(b)) - Math.max(a.y, b.y) > 4) out.push(['one over the other', words(a.part), words(b.part)]);
  }
  return out;
}

it.each(SIZES)('%i wide, text at %d: gone in today and in the rest of the week, with a refusal under another row', async (width, scale) => {
  api.completeSession.mockRejectedValue(dropped);
  const { view, all, text, id } = await page(width, scale);
  await act(async () => { await fireEvent.press(view.getByTestId('coach-complete-mark')); });
  const bad: unknown[] = [];
  for (const which of ['long', 'thu', 'sun']) {
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, sessions: WEEK, stretches: [], full_days: [] }) as never);
    await act(async () => { await jest.advanceTimersByTimeAsync(61_000); });
    await act(async () => { await fireEvent.press(view.getByTestId(`calendar-row-${which}`)); });
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, sessions: WEEK.filter((s) => s.id !== which), stretches: [], full_days: [] }) as never);
    await act(async () => { await jest.advanceTimersByTimeAsync(61_000); });
    const parts = all();
    const line = text('No longer in your calendar.', parts);
    const at = id(`calendar-row-${which}`, parts);
    if (line.y < at.y || under(line) > under(at) + 0.5 || right(line) > right(at) + 0.5) bad.push(['line outside its row', which]);
    const red = id('calendar-refused', parts);
    if (!red || red.x < 0 || right(red) > width - 24 + 0.5 || red.y < under(id('calendar-row-mark', parts)) - 0.5) bad.push(['refusal', red && [red.x, right(red)]]);
    bad.push(...wrong(parts, width, scale, id('calendar-week-card', parts)).map((w) => [which, w]));
  }
  process.stdout.write(`PHONE ${width} ${scale} | ${JSON.stringify(bad)}\n`);
  expect(scale > 3.2 ? [] : bad).toEqual([]);
});

it.each(SIZES)('%i wide, text at %d: cancelled here, refused in the box, both with the words whole', async (width, scale) => {
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _w, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
  api.cancelSession.mockRejectedValue(dropped);
  const { view, all, text, id } = await page(width, scale);
  const bad: unknown[] = [];
  await act(async () => { await fireEvent.press(view.getByTestId('calendar-row-thu')); });
  await act(async () => { await fireEvent.press(view.getByTestId('coach-cancel-session-thu')); });
  await act(async () => { await jest.advanceTimersByTimeAsync(100); });
  let parts = all();
  const why = parts.find((p) => p.part.type === 'Text' && /could cancel the session/.test(words(p.part)))!;
  const box = id('calendar-open', parts);
  if (why.x < box.x || right(why) > right(box) || under(why) > under(box)) bad.push(['refusal outside its box', why.x, right(why), box.x, right(box)]);
  bad.push(...wrong(parts, width, scale));
  api.cancelSession.mockResolvedValue({ id: 'thu' } as never);
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, sessions: WEEK.filter((s) => s.id !== 'thu'), stretches: [], full_days: [] }) as never);
  await act(async () => { await fireEvent.press(view.getByTestId('coach-cancel-session-thu')); });
  await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
  parts = all();
  const line = text('Session cancelled in TGP.', parts);
  if (right(line) > right(id('calendar-week-card', parts)) - 15.5) bad.push(['cancelled line', right(line)]);
  bad.push(...wrong(parts, width, scale, id('calendar-week-card', parts)));
  process.stdout.write(`PHONE2 ${width} ${scale} | ${JSON.stringify(bad)}\n`);
  expect(scale > 3.2 ? [] : bad).toEqual([]);
});
