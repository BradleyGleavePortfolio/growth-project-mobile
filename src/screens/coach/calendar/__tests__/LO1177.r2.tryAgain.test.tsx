/**
 * LO round 2 on growth-project-mobile#1177. What still moves on the Calendar tab, on the real page laid out by the phone's own
 * engine: after a "Refresh sessions" that failed, at the last open request, at the first look after an app start, and an
 * answer without a name. Two cases at the end are green: they hold what no case held.
 */
import React from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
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
const NAMES = ['Nina', 'Elena', 'Ben', 'Maya', 'Owen', 'Priya'];
const row = (n: number, over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: `r${n}`, coach_id: 'coach-1', client_id: `client-${n}`, session_type_id: 'st-1', status: 'requested', start_at: on(15 + n, 15), end_at: on(15 + n, 15, 30),
  title: 'Check-in call', coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null,
  calendar_provider: 'stub', calendar_event_id: null, approved_at: null, ended_at: null, end_reason: null,
  created_at: on(13, 14, 30), updated_at: on(13, 14, 30), request_expires_at: n === 0 ? on(14, 14, 30) : on(15, 9 + n), client_name: `${NAMES[n]} Lane`, ...over,
});
const six = () => [row(0), row(1, { title: 'Form review', moved_by_role: 'client', moved_from_start_at: on(15, 14), last_moved_at: on(13, 9) }), row(2, { title: 'Strength session' }), row(3), row(4), row(5)];
const COMING = row(0, { id: 's1', client_id: 'client-9', client_name: 'Jordan Lane', status: 'scheduled', start_at: on(14, 18), end_at: on(14, 18, 30) });
const ENDED = row(0, { id: 'e1', client_id: 'client-8', client_name: 'Tess Lane', status: 'scheduled', start_at: on(12, 18), end_at: on(12, 18, 30) });

let server: CoachingSession[] = [];
let heard: Record<string, () => void> = {};
const navigation = { addListener: (event: string, run: () => void) => { heard[event] = run; return () => { delete heard[event]; }; } };
const clients: QueryClient[] = [];
let delay = 150;
let listDelay = 0;
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), advanceTimers: true });
  jest.clearAllMocks(); heard = {}; delay = 150; listDelay = 0;
  api.listMySessions.mockImplementation(async (_n, o) => { if (listDelay) await new Promise((ok) => setTimeout(ok, listDelay)); return o?.scope === 'past' ? [ENDED] : server.filter((r) => o?.status?.includes(r.status)); });
  const answer = (status: CoachingSession['status']) => async (id: string) => {
    const was = server.find((r) => r.id === id)!;
    server = server.flatMap((r) => (r.id === id ? (status === 'scheduled' ? [{ ...r, status }] : []) : [r]));
    await new Promise((ok) => setTimeout(ok, delay));
    return { ...was, status };
  };
  api.approveSession.mockImplementation(answer('scheduled'));
  api.declineSession.mockImplementation(answer('declined'));
});
afterEach(async () => { await cleanup(); for (const c of clients.splice(0)) c.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

type Inst = { props: Record<string, unknown> };
const holds = (p: Part | string, id: string): boolean => typeof p !== 'string' && (p.props.testID === id || (p.children ?? []).some((c) => holds(c, id)));
const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const whoIn = (p: Part | string): string | undefined => {
  if (typeof p === 'string') return undefined;
  const id = String(p.props.testID ?? ''); if (id.startsWith('coach-who-')) return id;
  for (const c of p.children ?? []) { const got = whoIn(c); if (got) return got; }
  return undefined;
};

async function phone(width: number, room: number, fontScale: number) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  // eslint-disable-next-line prefer-const -- the helpers above the render read it
  let view: Awaited<ReturnType<typeof render>>;
  let scroll = 0;
  const seen = new Map<unknown, string>();
  const tree = () => view.toJSON() as unknown as Part;
  let root: Part;
  const lay = () => { root = tree(); return onPhone([root], size); };
  const parentOf = (p: Part) => { let up: Part | null = null; const walk = (q: Part | string) => { if (typeof q === 'string') return; for (const c of q.children ?? []) { if (c === p) up = q; walk(c); } }; walk(root); return up as Part | null; };
  const content = (placed: Placed[]) => { const s = placed.find((p) => p.part.props.testID === 'coach-calendar')!; return placed[placed.indexOf(s) + 1].height; };
  const find = (inst: Inst, placed: Placed[]) => {
    const same = placed.filter((p) => p.part.type === 'View' && p.part.props.style === inst.props.style && p.part.props.onLayout === inst.props.onLayout);
    return same.length === 1 ? same[0] : undefined;
  };
  let lastFoot: string | null = null; // the client whose answer is measured: the inner part of an answer has a style that all answers share
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: unknown, to: unknown, done: (x: number, y: number, w: number, h: number) => void) {
    const placed = lay();
    const inst = this as Inst;
    const same = placed.filter((p) => p.part.type === 'View' && p.part.props.style === inst.props.style && p.part.props.onLayout === inst.props.onLayout);
    const a = same.length === 1 ? same[0] : same.filter((p) => holds(p.part, 'coach-request-message') && whoOfCard(p, placed) === lastFoot).pop();
    const b = find(to as Inst, placed);
    if (!a || !b) throw new Error(`a part that is measured is not in the layout (${same.length} alike)`);
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  const cardOf = (id: string, placed = lay()) => placed.filter((p) => p.part.props.onLayout && p.part.props.testID === undefined && (p.part.children ?? []).length === 1 && holds(p.part, `coach-who-${id}`)).pop();
  const whoOfCard = (p: Placed, placed: Placed[]) => { for (let n = 0; n < 6; n++) { const c = cardOf(`r${n}`, placed); if (c && p.y >= c.y && p.y + p.height <= c.y + c.height + 0.5) return `r${n}`; } return null; };
  const setScroll = (y: number) => { const placed = lay(); scroll = Math.max(0, Math.min(y, content(placed) - room)); (placed.find((p) => p.part.props.testID === 'coach-calendar')!.part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } }); };
  const scrolled: number[] = [];
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => { scrolled.push(Math.round(o.y)); setScroll(o.y); }) as never);
  const tell = () => act(async () => {
    const placed = lay();
    if (scroll > Math.max(0, content(placed) - room)) setScroll(scroll); // a page that got shorter: the phone goes back to its end
    for (const p of placed) {
      const hear = p.part.props.onLayout as ((e: object) => void) | undefined; if (!hear) continue;
      const up = placed.find((q) => q.part === parentOf(p.part)); const layout = { x: p.x - (up?.x ?? 0), y: p.y - (up?.y ?? 0), width: p.width, height: p.height };
      const key = String(p.part.props.testID ?? ((p.part.children ?? []).length === 1 ? whoIn(p.part) : undefined) ?? 'body');
      if (seen.get(key) === JSON.stringify(layout)) continue;
      seen.set(key, JSON.stringify(layout)); hear({ nativeEvent: { layout } });
    }
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('coach-request-r0')).toBeTruthy());
  await tell();
  const button = (label: string) => lay().find((p) => p.part.props.accessibilityLabel === label && p.part.props.accessibilityRole === 'button');
  const press = (p: Part) => { const l = String(p.props.accessibilityLabel); const m = /^(?:Confirm|Decline) (\w+)/.exec(l); if (m) lastFoot = `r${NAMES.indexOf(m[1].replace(/'s$/, ''))}`; return fireEvent.press(view.getByLabelText(l)); };
  const under = (x: number, y: number) => lay().filter((p) => p.part.props.accessibilityRole === 'button' && x >= p.x && x <= p.x + p.width && y + scroll >= p.y && y + scroll <= p.y + p.height).pop();
  const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  /** Every request's card: where it stands on the page, on the screen, how high it is. */
  const cards = () => { const placed = lay(); return [0, 1, 2, 3, 4, 5].flatMap((n) => { const c = cardOf(`r${n}`, placed); return c ? [{ n, page: c.y, screen: c.y - scroll, high: c.height }] : []; }); };
  const line = () => { const p = lay().find((q) => q.part.props.testID === 'coach-requests-line'); return p ? `${words(p.part).replace(/\n/g, ' / ')} (${Math.round(p.height)} high)` : 'no line'; };
  const said = (id: string) => { const c = cardOf(id); return c ? words(c.part) : null; };
  const end = () => content(lay()) - room;
  return { view, lay, button, press, under, tell, setScroll, cards, line, said, pass, room, end, scrolled, at: () => scroll };
}
type Phone = Awaited<ReturnType<typeof phone>>;
const sent = () => [...api.approveSession.mock.calls, ...api.declineSession.mock.calls].map(([id]) => id);




const SIZES = [['390 by 844', 390, 659], ['430 by 932', 430, 735], ['375 by 667', 375, 543], ['360 by 640', 360, 500]] as const;
describe.each(SIZES)('%s', (name, width, room) => {
  it.each([1, 1.15, 1.3, 1.5, 2])('text times %s: "Try again" tapped over and over until it works: no client is answered', async (scale) => {
    server = [0, 1, 2, 3, 4, 5].map((n) => row(n));
    const p = await phone(width, room, scale);
    const list = api.listMySessions.getMockImplementation()!;
    api.listMySessions.mockRejectedValue(new Error('Network Error'));
    await fireEvent.press(p.view.getByText('Refresh sessions')); await p.pass(200); await p.tell();
    const b = p.button('Try again') ?? p.lay().filter((q) => q.part.props.accessibilityRole === 'button' && words(q.part) === 'Try again').pop()!;
    if (b.y + b.height > room) await act(async () => p.setScroll(b.y + b.height - room + 8));
    const y = b.y + b.height / 2 - p.at();
    const xs = [b.x + 12, b.x + b.width / 2, b.x + b.width - 12];
    api.listMySessions.mockImplementation(list); listDelay = 100;
    await fireEvent.press(p.view.getByText('Try again')); await p.pass(400); await p.tell();
    const met = xs.map((x) => String(p.under(x, y)?.part.props.accessibilityLabel ?? 'no button'));
    console.log('NOTE TRY', name, scale, JSON.stringify([Math.round(b.x), Math.round(b.y - 0), Math.round(b.width), Math.round(b.height)]), Math.round(y), JSON.stringify(met), JSON.stringify(p.cards().slice(0, 2).map((c) => [Math.round(c.screen), Math.round(c.high)]))); // eslint-disable-line no-console
    expect(met.join()).not.toMatch(/Confirm|Decline/);
  });
});
