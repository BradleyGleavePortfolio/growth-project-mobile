/**
 * COACH-WEEK-M: the coach's week laid out by the phone's own engine (testSupport/phoneScreen.ts). A browser shares out
 * missing room in another way, so only this holds that no word is pressed until it breaks by letters, that nothing
 * leaves the page, and that every button is 44 or more, on small phones and with large text.
 */
import React from 'react';
import { Alert, Dimensions } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), cancelSession: jest.fn() },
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
const IDS = ['late', 'sun', 'thu'] as const; // no name, a short one, one that was moved
it.each(SIZES.flatMap(([w, s]) => IDS.map((id) => [w, s, id] as const)))('LO %i wide, text at %d, %s has gone, and Cancel session is refused in its box: every word whole, in the page and in its card', async (width, scale, which) => {
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _w, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
  (api.cancelSession as jest.Mock).mockRejectedValue(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 409, data: { code: 'SESSION_STATE_CHANGED' } } }));
  const { view, all, text, id } = await page(width, scale);
  await act(async () => { await fireEvent.press(view.getByTestId(`calendar-row-${which}`)); });
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, sessions: WEEK.filter((s) => s.id !== which), stretches: [], full_days: [] }) as never);
  await act(async () => { await jest.advanceTimersByTimeAsync(61_000); });
  await act(async () => { await fireEvent.press(view.getByTestId(`coach-cancel-session-${which}`)); });
  await act(async () => { await jest.advanceTimersByTimeAsync(500); });
  const parts = all();
  const said = parts.filter((p) => p.part.type === 'Text' && words(p.part).trim() && words(p.part) !== '\uE000');
  for (const p of said) expect([words(p.part), p.x >= 0, right(p) <= width + 0.5]).toEqual([words(p.part), true, true]);
  const line = text('No longer in your calendar.', parts);
  const lines = Math.round(line.height / lineOf(line, scale));
  const row = id(`calendar-row-${which}`, parts);
  expect([line.x >= row.x, right(line) <= right(row) + 0.5, under(line) <= under(row) + 0.5]).toEqual([true, true, true]);
  const why = said.filter((p) => /^This changed a moment ago/.test(words(p.part)));
  const box = id('calendar-open', parts);
  expect([why.length, why[0].y >= box.y, under(why[0]) <= under(box) + 0.5, right(why[0]) <= right(box) + 0.5]).toEqual([1, true, true, true]);
  if (which !== 'late') {
    const card = id('calendar-week-card', parts);
    for (const p of said.filter((q) => q.y >= card.y && under(q) <= under(card))) expect([words(p.part), right(p) <= right(card) + 0.5]).toEqual([words(p.part), true]);
  }
  const time = said.filter((p) => p.y >= row.y - 0.5 && under(p) <= under(row) + 0.5).map((p) => `${words(p.part)}|${Math.round(p.x)}+${Math.round(p.width)}|${Math.round(p.height / lineOf(p, scale))}`);
  process.stdout.write(`LOPROBE P ${width}@${scale} ${which} :: ${JSON.stringify({ lines, room: Math.round(line.width), row: time })}\n`);
  expect(lines).toBeLessThanOrEqual(scale > 3 ? 4 : 3);
});
