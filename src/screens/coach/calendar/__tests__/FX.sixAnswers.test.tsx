/**
 * LO round 2 on growth-project-mobile#1177. The real Calendar page, laid out by the phone's own engine; its layout events,
 * measureLayout and scroll are fed from that layout. A coach with six requests, a coming and an ended session answers one
 * after another. What moves on the screen is written out as lines that begin with MOVE.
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

jest.mock('../../CoachBookingInboxScreen', () => jest.requireActual('../../CoachBookingInboxScreen.FX'));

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
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), advanceTimers: true });
  jest.clearAllMocks(); heard = {}; delay = 150;
  api.listMySessions.mockImplementation(async (_n, o) => (o?.scope === 'past' ? [ENDED] : server.filter((r) => o?.status?.includes(r.status))));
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
  return { view, button, press, under, tell, setScroll, cards, line, said, pass, room, end, scrolled, at: () => scroll };
}
type Phone = Awaited<ReturnType<typeof phone>>;
const sent = () => [...api.approveSession.mock.calls, ...api.declineSession.mock.calls].map(([id]) => id);

// The room between the bar and the tabs, in points.
const SIZES = [['390 by 844', 390, 659], ['430 by 932', 430, 735], ['375 by 667', 375, 543], ['360 by 640', 360, 500]] as const;
const PLACES = ['top'] as const;
/** Scrolls as a coach would: so far that the button is on the screen, or that it stands in the middle, or from the end of the page back up. */
const bringUp = async (p: Phone, label: string, place: 'top' | 'middle' | 'end') => {
  const b = p.button(label)!;
  if (place === 'middle') { await act(async () => p.setScroll(b.y + b.height / 2 - p.room / 2)); return; }
  if (place === 'end') await act(async () => p.setScroll(1e6));
  if (b.y + b.height - p.at() > p.room) await act(async () => p.setScroll(b.y + b.height - p.room + 8));
  if (b.y - p.at() < 0) await act(async () => p.setScroll(b.y - 8));
};

describe.each(SIZES)('%s', (name, width, room) => {
  describe.each([1, 1.3, 2])('text times %s', (scale) => {
    it.each(PLACES.flatMap((place) => [[place, 'Confirm'], [place, 'Decline']] as const))('from the %s of the page, %s, six one after another, each tapped twice', async (place, what) => {
      server = [...six(), COMING];
      const p = await phone(width, room, scale);
      const moves: string[] = [];
      const order = [0, 1, 2, 3, 4, 5];
      for (const n of order) {
        const label = `${what} ${NAMES[n]}'s request`;
        await bringUp(p, label, place);
        const b = p.button(label)!; const x = b.x + b.width / 2; const y = b.y + b.height / 2 - p.at();
        const [before, line, was] = [p.cards(), p.line(), p.at()];
        expect(p.under(x, y)?.part.props.accessibilityLabel).toBe(label);
        await p.press(p.under(x, y)!.part); await p.pass(200); await p.tell();
        const second = p.under(x, y);
        if (second) await p.press(second.part);
        await p.pass(600); await p.tell();
        const after = p.cards();
        const off = after.map((c, i) => Math.round((c.screen - before[i].screen) * 10) / 10);
        const high = after.map((c, i) => Math.round((c.high - before[i].high) * 10) / 10);
        if (off.some((d) => Math.abs(d) > 1) || second) moves.push(`FXMOVE ${name} x${scale} ${place} ${what} ${NAMES[n]}: cards off ${JSON.stringify(off)} heights ${JSON.stringify(high)} scroll ${Math.round(was)} to ${Math.round(p.at())} of ${Math.round(p.end())}; ${line} to ${p.line()}; under the thumb ${String(second?.part.props.accessibilityLabel ?? 'no button')}`);
      }
      // eslint-disable-next-line no-console
      console.log(moves.length ? moves.join('\n') : `FXSTILL ${name} x${scale} ${place} ${what}`);
      expect(sent().sort()).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'r5']);
    });
  });
});

describe('the rest', () => {
  const log = (...a: unknown[]) => console.log('NOTE', ...a.map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))); // eslint-disable-line no-console

  it('leaves after three answers: open requests only, the line counts them', async () => {
    server = [...six(), COMING];
    const p = await phone(390, 659, 1);
    for (const n of [0, 1, 2]) { await bringUp(p, `Confirm ${NAMES[n]}'s request`, 'top'); await p.press(p.button(`Confirm ${NAMES[n]}'s request`)!.part); await p.pass(400); await p.tell(); }
    expect(p.line()).toMatch(/^3 waiting/);
    await act(async () => heard.blur()); await p.tell();
    expect(p.cards().map((c) => c.n)).toEqual([3, 4, 5]);
    await act(async () => heard.focus()); await p.pass(200); await p.tell();
    expect(p.cards().map((c) => c.n)).toEqual([3, 4, 5]);
    expect(p.line()).toMatch(/^3 waiting/);
  });

  it('leaves while Confirm is under way: what stands there on the next visit', async () => {
    server = [...six(), COMING]; delay = 2000;
    const p = await phone(390, 659, 1);
    await p.press(p.button("Confirm Nina's request")!.part); await p.pass(200);
    await act(async () => heard.blur()); await p.pass(3000); await p.tell();
    await act(async () => heard.focus()); await p.pass(500); await p.tell();
    log('next visit after Confirm under way:', p.said('r0'), p.line(), p.cards().map((c) => c.n));
  });

  it('a slow Confirm over the 30 second read: what the card says meanwhile', async () => {
    server = [...six(), COMING]; delay = 4000;
    const p = await phone(390, 659, 1);
    await p.pass(28_000); await p.tell();
    await p.press(p.button("Confirm Nina's request")!.part);
    for (const ms of [1000, 1500, 1000, 1500]) { await p.pass(ms); await p.tell(); log('slow Confirm:', p.said('r0'), p.line()); }
  });

  it('two refusals whose requests are gone: is it plain whose they are', async () => {
    server = [...six(), COMING];
    api.approveSession.mockImplementation(async (id) => { server = server.filter((r) => r.id !== id); throw Object.assign(new Error('x'), { response: { status: 409, data: { code: 'SESSION_STATE_CHANGED' } } }); });
    const p = await phone(390, 659, 1);
    for (const n of [0, 1]) { await bringUp(p, `Confirm ${NAMES[n]}'s request`, 'top'); await p.press(p.button(`Confirm ${NAMES[n]}'s request`)!.part); await p.pass(400); await p.tell(); log('refused and gone:', p.said(`r${n}`), p.cards()); }
  });

  it('a failed "Refresh sessions", then the connection is back and a request is answered: how far the list moves', async () => {
    server = [...six(), COMING];
    const p = await phone(390, 659, 1);
    const list = api.listMySessions.getMockImplementation()!;
    api.listMySessions.mockRejectedValue(new Error('Network Error'));
    await fireEvent.press(p.view.getByText('Refresh sessions')); await p.pass(200); await p.tell();
    api.listMySessions.mockImplementation(list);
    await bringUp(p, "Confirm Nina's request", 'top');
    const b = p.button("Confirm Nina's request")!; const [x, y] = [b.x + b.width / 2, b.y + b.height / 2 - p.at()];
    const before = p.cards(); await p.press(b.part); await p.pass(400); await p.tell();
    log('after a failed refresh:', before.map((c) => c.screen), p.cards().map((c) => c.screen), String(p.under(x, y)?.part.props.accessibilityLabel));
  });

  it('a refused request with a new time, answered after that: its answer keeps the place', async () => {
    server = [...six(), COMING];
    api.approveSession.mockImplementationOnce(async () => { server = server.map((r) => (r.id === 'r0' ? { ...r, start_at: on(28, 9), end_at: on(28, 9, 30), updated_at: on(14, 9, 40) } : r)); throw Object.assign(new Error('x'), { response: { status: 409, data: { code: 'SESSION_MOVED' } } }); });
    const p = await phone(390, 659, 1);
    await p.press(p.button("Confirm Nina's request")!.part); await p.pass(400); await p.tell();
    expect(p.cards().map((c) => c.screen).every((s, i, all) => i === 0 || s > all[i - 1])).toBe(true);
    await bringUp(p, "Confirm Nina's request", 'top');
    await p.press(p.button("Confirm Nina's request")!.part); await p.pass(400); await p.tell();
    expect(p.said('r0')).toContain("in Nina's.");
    expect(p.cards().map((c) => c.screen).every((s, i, all) => i === 0 || s > all[i - 1])).toBe(true);
  });

  it('scrolls on to the fourth card while the first answer is under way: the page stays, and the next answer is in sight', async () => {
    server = [...six(), COMING]; delay = 1500;
    const p = await phone(375, 543, 1.3);
    await bringUp(p, "Confirm Nina's request", 'top');
    await p.press(p.button("Confirm Nina's request")!.part); await p.pass(100);
    await fireEvent(p.view.getByTestId('coach-calendar'), 'scrollBeginDrag');
    const b = p.button("Decline Maya's request")!; await act(async () => p.setScroll(b.y + b.height - p.room + 8));
    const at = p.at(); p.scrolled.length = 0;
    await p.pass(1600); await p.tell();
    expect([p.at(), p.scrolled]).toEqual([at, []]);
    expect(p.said('r0')).toContain('Confirmed.');
    const c = p.cards().find((k) => k.n === 3)!;
    await p.press(p.button("Decline Maya's request")!.part); await p.pass(1700); await p.tell();
    const d = p.cards().find((k) => k.n === 3)!;
    log('fourth card, answered after a drag:', c.screen, d.screen, p.scrolled, p.said('r3') ?? '');
  });
});
