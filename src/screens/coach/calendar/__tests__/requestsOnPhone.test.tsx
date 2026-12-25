/**
 * COACH-REQUESTS-M: the requests on the real Calendar page, laid out by the phone's own engine (testSupport/phoneScreen.ts):
 * the big line stands on one line, no line starts or ends in the dot, and the two buttons are equally wide, whole in their
 * card, and one under the other when their words do not fit side by side.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
// COACH-WEEK-M: a server without the coach's week, so the page is the lists.
jest.mock('../../../../hooks/useCoachCalendar', () => ({ calendarUnavailable: () => true, useCoachCalendar: () => ({ error: new Error('404') }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { listMySessions: jest.fn(), approveSession: jest.fn(), declineSession: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { COACH_CODE_MESSAGES } from '../../../../calendar/schedulingErrors';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const on = (month: number, day: number, h: number, m = 0) => new Date(2026, month - 1, day, h, m).toISOString();
const row = (over: Partial<CoachingSession> & { id: string }): CoachingSession => ({
  coach_id: 'coach-1', client_id: `client-${over.id}`, session_type_id: 'st-1', status: 'requested', start_at: on(5, 14, 15, 30), end_at: on(5, 14, 16),
  title: 'Check-in call', coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null,
  calendar_provider: 'stub', calendar_event_id: null, approved_at: null, ended_at: null, end_reason: null,
  created_at: on(5, 13, 14, 30), updated_at: on(5, 13, 14, 30), request_expires_at: on(5, 14, 14, 30), client_name: 'Nina Ortiz', ...over,
});
/** May 20 at 10 is the widest day and hour there is in the big letters; the names are a short, a long and none. */
const ROWS = [
  row({ id: 'r1' }),
  row({ id: 'r2', client_name: 'Maximiliana-Alexandrina-Wilhelmina-Konst Berg', title: 'Form review', start_at: on(5, 18, 10), end_at: on(5, 18, 10, 30), moved_by_role: 'client', moved_from_start_at: on(5, 20, 10, 30), last_moved_at: on(5, 13, 10, 30), request_expires_at: on(5, 20, 10) }),
  row({ id: 'r3', client_name: null, title: 'A long talk about the plan for the next twelve weeks of work', start_at: on(5, 20, 10), end_at: on(5, 20, 12) }),
];
const clients: QueryClient[] = [];

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 4, 14, 9, 41), advanceTimers: true });
  api.listMySessions.mockImplementation(async (_n, opts) => (opts?.status?.includes('requested') ? ROWS : []));
});
afterEach(async () => {
  await cleanup();
  for (const client of clients.splice(0)) client.clear();
  jest.useRealTimers();
});

const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const ends = (p: Placed) => p.y + p.height;
/** The page as it stands on that phone; `within` gives the parts of one card, itself first. */
async function page(width: number, fontScale: number) {
  const size = { width, height: 844, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('coach-request-r3')).toBeTruthy());
  const all = () => onPhone([view.toJSON() as unknown as Part], size);
  const within = (id: string) => {
    const placed = all();
    const from = placed.findIndex((p) => p.part.props.testID === id);
    const count = (p: Part | string): number => (typeof p === 'string' || p.type === 'Text' ? Number(typeof p !== 'string') : 1 + (p.children ?? []).reduce<number>((n, c) => n + count(c), 0));
    return placed.slice(from, from + count(placed[from].part));
  };
  return { view, all, within };
}
const texts = (parts: Placed[]) => parts.filter((p) => p.part.type === 'Text');

it.each([390, 375])('at %i wide and normal text the day and the hour stand on one line, whatever the day', async (width) => {
  const { within } = await page(width, 1);
  for (const [id, line] of [['r1', 'Today \u00B7 3:30 PM'], ['r2', 'Mon May 18 \u00B7 10:00 AM'], ['r3', 'Wed May 20 \u00B7 10:00 AM']]) {
    const when = texts(within(`coach-request-${id}`)).find((p) => words(p.part).replace(/\u00A0/g, ' ') === line);
    expect(when?.height).toBe(30);
  }
});

it('at 360 wide an hour of one figure stands beside its day too', async () => {
  api.listMySessions.mockImplementation(async (_n, opts) => (opts?.status?.includes('requested') ? [row({ id: 'r3', start_at: on(5, 20, 9), end_at: on(5, 20, 10) })] : []));
  const { within } = await page(360, 1);
  expect(texts(within('coach-request-r3')).find((p) => words(p.part).startsWith('Wed May 20'))?.height).toBe(30);
});

const SIZES = [320, 360, 375, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [width, scale] as const));

it.each(SIZES)('%i wide, text at %d: no line starts or ends in the dot; the buttons are whole, 44 or more, and equally wide', async (width, scale) => {
  const { all, within } = await page(width, scale);
  const one = (style: Placed) => { const s = [style.part.props.style].flat(9) as { lineHeight?: number }[]; return Math.max(...s.map((x) => x?.lineHeight ?? 0)) * scale; };
  for (const p of texts(all())) if (words(p.part).includes('\u00B7')) expect([words(p.part), Math.round(p.height / one(p))]).toEqual([words(p.part), 1]);
  for (const r of ROWS) {
    const parts = within(`coach-request-${r.id}`);
    const [card] = parts;
    const [decline, confirm] = parts.filter((p) => p.part.props.accessibilityRole === 'button');
    expect(decline.width).toBeCloseTo(confirm.width, 0);
    expect(decline.height).toBeCloseTo(confirm.height, 0);
    for (const b of [decline, confirm]) {
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(card.x);
      expect(b.x + b.width).toBeLessThanOrEqual(card.x + card.width);
      const label = texts(parts).find((t) => t.y >= b.y && ends(t) <= ends(b) && t.x >= b.x && t.x + t.width <= b.x + b.width)!;
      expect(Math.round(label.height)).toBeLessThanOrEqual(Math.ceil(22 * Math.min(scale, 1.6))); // one line
    }
    // Side by side, or Confirm under Decline over the whole card; never beside it and lower.
    if (confirm.y > decline.y) expect([confirm.x, confirm.y >= ends(decline)]).toEqual([decline.x, true]);
    else expect(confirm.x).toBeGreaterThanOrEqual(decline.x + decline.width);
    for (const t of texts(parts)) expect(t.x + t.width).toBeLessThanOrEqual(card.x + card.width);
  }
});

it.each([[390, 1, 'side by side'], [320, 1, 'side by side'], [320, 2, 'one under the other']] as const)('at %i wide and text at %d the two buttons of a plain request stand %s', async (width, scale, how) => {
  const { within } = await page(width, scale);
  const [decline, confirm] = within('coach-request-r1').filter((p) => p.part.props.accessibilityRole === 'button');
  expect(confirm.y > decline.y ? 'one under the other' : 'side by side').toBe(how);
});

it.each([[375, 667, 1], [375, 667, 1.3], [360, 640, 1], [360, 640, 1.3]])('at %i by %i, text at %d, the reason of a refusal and both buttons fit on the screen together', async (width, height, scale) => {
  api.approveSession.mockRejectedValue({ response: { status: 409, data: { code: 'SESSION_MOVED', message: 'server text' } } });
  const { view, within } = await page(width, scale);
  await act(async () => { await fireEvent.press(view.getAllByLabelText('Confirm this request')[0]); });
  await waitFor(() => expect(view.getByText(COACH_CODE_MESSAGES.SESSION_MOVED)).toBeTruthy());
  const parts = within('coach-request-r3');
  const said = parts.find((p) => p.part.props.testID === 'coach-request-message')!;
  const buttons = parts.filter((p) => p.part.props.accessibilityRole === 'button');
  expect(buttons[0].y).toBeGreaterThanOrEqual(ends(said));
  // Bar and clock over the page, the tabs under it, and the 24 pt the page keeps at both sides of an answer.
  expect(Math.max(...buttons.map(ends)) - said.y).toBeLessThanOrEqual(height - 44 - 47 - 83 - 48);
});
