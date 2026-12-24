/**
 * COACH-REQUESTS-M: one answer after another on the real Calendar page, laid out by the phone's own engine; its layout
 * events, measureLayout and scroll are fed from that layout. Every answer stands where its card stood until the page is
 * left, so a double tap answers one client, and a card that a read takes away does not bring the next client's button
 * under the thumb.
 */
import React from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
// COACH-WEEK-M: a server without the coach's week, so the page is the lists.
jest.mock('../../../../hooks/useCoachCalendar', () => ({ calendarUnavailable: () => true, useCoachCalendar: () => ({ error: new Error('404') }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { listMySessions: jest.fn(), approveSession: jest.fn(), declineSession: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const on = (day: number, h: number, m = 0) => new Date(2026, 9, day, h, m).toISOString();
const NAMES = ['Nina', 'Elena', 'Ben', 'Maya', 'Owen', 'Priya', 'Jordan', 'Tess'];
const row = (n: number, over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: `r${n}`, coach_id: 'coach-1', client_id: `client-${n}`, session_type_id: 'st-1', status: 'requested', start_at: on(15 + n, 15), end_at: on(15 + n, 15, 30),
  title: 'Check-in call', coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null,
  calendar_provider: 'stub', calendar_event_id: null, approved_at: null, ended_at: null, end_reason: null,
  created_at: on(13, 14, 30), updated_at: on(13, 14, 30), request_expires_at: on(15, 9 + n), client_name: `${NAMES[n]} Lane`, ...over,
});
let server: CoachingSession[] = [];
const clients: QueryClient[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), advanceTimers: true });
  jest.clearAllMocks();
  api.listMySessions.mockImplementation(async (_n, o) => server.filter((r) => o?.status?.includes(r.status) && !o.scope));
  const answer = (status: CoachingSession['status']) => async (id: string) => { server = server.filter((r) => r.id !== id); await new Promise((ok) => setTimeout(ok, 150)); return { ...row(0), id, status }; };
  api.approveSession.mockImplementation(answer('scheduled'));
  api.declineSession.mockImplementation(answer('declined'));
});
afterEach(async () => { await cleanup(); for (const c of clients.splice(0)) c.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

type Inst = { props: Record<string, unknown> };
const holds = (p: Part | string, id: string): boolean => typeof p !== 'string' && (p.props.testID === id || (p.children ?? []).some((c) => holds(c, id)));

/** The page on a phone whose list of requests has `room` points between the bar and the tabs. */
async function phone(width: number, room: number, fontScale: number) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  // eslint-disable-next-line prefer-const -- the helpers above the render read it
  let view: Awaited<ReturnType<typeof render>>;
  let scroll = 0;
  const seen = new Map<unknown, string>();
  const tree = () => view.toJSON() as unknown as Part;
  let root: Part; // the tree of the last layout: its parts are the ones placed
  const lay = () => { root = tree(); return onPhone([root], size); };
  const parentOf = (p: Part) => { let up: Part | null = null; const walk = (q: Part | string) => { if (typeof q === 'string') return; for (const c of q.children ?? []) { if (c === p) up = q; walk(c); } }; walk(root); return up as Part | null; };
  const content = (placed: Placed[]) => { const s = placed.find((p) => p.part.props.testID === 'coach-calendar')!; const i = placed.indexOf(s); return placed[i + 1].height; };
  const find = (inst: Inst, placed: Placed[]) => {
    const same = placed.filter((p) => p.part.type === 'View' && p.part.props.style === inst.props.style && p.part.props.onLayout === inst.props.onLayout);
    return same.length === 1 ? same[0] : same.filter((p) => holds(p.part, 'coach-request-message')).pop();
  };
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: unknown, to: unknown, done: (x: number, y: number, w: number, h: number) => void) {
    const placed = lay(); const [a, b] = [find(this as Inst, placed), find(to as Inst, placed)];
    if (!a || !b) throw new Error('a part that is measured is not in the layout');
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  const setScroll = (y: number) => { const placed = lay(); scroll = Math.max(0, Math.min(y, content(placed) - room)); (placed.find((p) => p.part.props.testID === 'coach-calendar')!.part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } }); };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => setScroll(o.y)) as never);
  /** What the phone tells after it has laid out: every part that listens and whose place changed. */
  const tell = () => act(async () => {
    const placed = lay();
    for (const p of placed) {
      const heard = p.part.props.onLayout as ((e: object) => void) | undefined; if (!heard) continue;
      const up = placed.find((q) => q.part === parentOf(p.part)); const layout = { x: p.x - (up?.x ?? 0), y: p.y - (up?.y ?? 0), width: p.width, height: p.height };
      const key = String(p.part.props.testID ?? (p.part.children?.[0] as Part | undefined)?.props?.testID ?? 'body');
      if (seen.get(key) === JSON.stringify(layout)) continue;
      seen.set(key, JSON.stringify(layout)); heard({ nativeEvent: { layout } });
    }
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('coach-request-r0')).toBeTruthy());
  await tell();
  const button = (label: string) => lay().find((p) => p.part.props.accessibilityLabel === label && p.part.props.accessibilityRole === 'button');
  const press = (p: Part) => fireEvent.press(view.getByLabelText(String(p.props.accessibilityLabel)));
  /** The button under a point of the screen, if any. */
  const under = (x: number, y: number) => lay().filter((p) => p.part.props.accessibilityRole === 'button' && x >= p.x && x <= p.x + p.width && y + scroll >= p.y && y + scroll <= p.y + p.height).pop();
  const cardTop = (id: string) => { const p = lay().find((q) => q.part.props.testID === `coach-request-${id}`)!; return p.y - scroll; };
  const answerCard = () => { const m = lay().filter((p) => holds(p.part, 'coach-request-message') && Number((Object.assign({}, ...[p.part.props.style].flat(9)) as { minHeight?: number }).minHeight) > 0).pop()!; return { top: m.y - scroll, end: m.y + m.height - scroll }; };
  const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  return { button, press, under, tell, setScroll, cardTop, answerCard, pass, room, at: () => scroll };
}

// The room between the bar and the tabs, in points, text at 100 percent: measured on the drawn page at 390 by 844 (bar 91,
// tabs 94); the other two from the same tabs and a bar of 103 (their status area is 59 high).
const SIZES = [['390 by 844', 390, 659], ['393 by 852', 393, 655], ['430 by 932', 430, 735]] as const;
const THREE = {
  'three plain requests': () => [0, 1, 2].map((n) => row(n)),
  'the three of the drawing, the second a move': () => [row(0), row(1, { moved_by_role: 'client', moved_from_start_at: on(15, 14), last_moved_at: on(13, 9) }), row(2)],
};
const CASES = SIZES.flatMap(([name, width, room]) => Object.entries(THREE).map(([kind, rows]) => [name, kind, width, room, rows] as const));
const sent = () => [...api.approveSession.mock.calls, ...api.declineSession.mock.calls].map(([id]) => id);

describe.each(CASES)('%s, %s, the page at its top', (_name, _kind, width, room, rows) => {
  /** Taps the middle of the button twice, 200 ms apart; the server answers after 150 ms. Returns where the card and the answer stood. */
  const doubleTap = async (p: Awaited<ReturnType<typeof phone>>, what: string, n: number) => {
    const b = p.button(`${what} ${NAMES[n]}'s request`)!;
    expect(b.y + b.height - p.at()).toBeLessThanOrEqual(room); // the button is on the screen: no scroll before the tap
    const [x, y, card] = [b.x + b.width / 2, b.y + b.height / 2 - p.at(), p.cardTop(`r${n}`)];
    await p.press(p.under(x, y)!.part); await p.pass(200); await p.tell();
    const second = p.under(x, y);
    const answer = p.answerCard().top;
    if (second) await p.press(second.part);
    await p.pass(600); await p.tell();
    return { card: Math.round(card), answer: Math.round(answer) };
  };

  it.each(['Confirm', 'Decline'])('%s on the first card, tapped twice: the answer stands where the card stood, one client is answered', async (what) => {
    server = rows();
    const p = await phone(width, room, 1);
    const at = await doubleTap(p, what, 0);
    expect(sent()).toEqual(['r0']);
    expect(at.answer).toBe(at.card);
  });

  it.each(['Confirm', 'Decline'])('%s on the second card after the first: its answer stands where its card stood', async (what) => {
    server = rows();
    const p = await phone(width, room, 1);
    await doubleTap(p, what, 0);
    const at = await doubleTap(p, what, 1);
    expect(at.answer).toBe(at.card);
  });

  it.each(['Confirm', 'Decline'])('%s on the second card after the first, tapped twice: the third client is not answered', async (what) => {
    server = rows();
    const p = await phone(width, room, 1);
    await doubleTap(p, what, 0);
    await doubleTap(p, what, 1);
    expect(sent()).toEqual(['r0', 'r1']);
  });
});

it.each(['Confirm', 'Decline'])('375 by 667 at 130 percent, scrolled to each button: %s, both answers stand where their cards stood', async (what) => {
  server = NAMES.map((_, n) => row(n));
  const room = 543;
  const p = await phone(375, room, 1.3);
  for (const n of [0, 1]) {
    const b = p.button(`${what} ${NAMES[n]}'s request`)!;
    await act(async () => p.setScroll(b.y + b.height - room + 8));
    const card = p.cardTop(`r${n}`);
    await p.press(b.part); await p.pass(400); await p.tell();
    expect(Math.abs(p.answerCard().top - card)).toBeLessThanOrEqual(1);
  }
  expect(sent()).toEqual(['r0', 'r1']);
});

it.each(SIZES)('%s: the first client takes the request back, the thumb is over the second card: the same button stays under it', async (_name, width, room) => {
  server = [0, 1, 2].map((n) => row(n));
  const p = await phone(width, room, 1);
  const b = p.button("Confirm Elena's request")!;
  const [x, y, top] = [b.x + b.width / 2, b.y + b.height / 2, p.cardTop('r1')];
  server = server.slice(1);
  await p.pass(31_000); await p.tell(); // the page's own read every 30 seconds
  expect(p.button("Confirm Nina's request")).toBeUndefined();
  expect([Math.round(p.cardTop('r1')), p.under(x, y)?.part.props.accessibilityLabel]).toEqual([Math.round(top), "Confirm Elena's request"]);
});
