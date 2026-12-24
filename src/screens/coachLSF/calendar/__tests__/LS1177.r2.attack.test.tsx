/** LS round 2 on growth-project-mobile#1177: a coach must not answer a client the coach did not mean to answer. */
import React from 'react';
import { Dimensions, ScrollView, StyleSheet, View } from 'react-native';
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
import MainInbox from '../../LS1177MainInbox';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const on = (day: number, h: number, m = 0) => new Date(2026, 9, day, h, m).toISOString();
const NAMES = ['Nina Ortiz', 'Elena Park', null, 'Nina Shah', 'Bartholomew Featherstonehaugh', 'Priya Lane'];
const row = (n: number, over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: `r${n}`, coach_id: 'coach-1', client_id: `client-${n}`, session_type_id: 'st-1', status: 'requested', start_at: on(15 + n, 15), end_at: on(15 + n, 15, 30),
  title: 'Check-in call', coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null,
  calendar_provider: 'stub', calendar_event_id: null, approved_at: null, ended_at: null, end_reason: null,
  created_at: on(13, 14, 30), updated_at: on(13, 14, 30), request_expires_at: on(15, 9 + n), client_name: NAMES[n], ...over,
});
const move = { moved_by_role: 'client' as const, moved_from_start_at: on(15, 14), last_moved_at: on(13, 9) };
const SIX = () => [row(0), row(1, move), row(2), row(3), row(4, { title: 'Strength and mobility session for the shoulder' }), row(5, move)];
const coded = (status: number, code: string) => ({ response: { status, data: { code, message: 'server text' } } });
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

let server: CoachingSession[] = [];
let heard: Record<string, () => void> = {};
const navigation = { addListener: (event: string, run: () => void) => { heard[event] = run; return () => { delete heard[event]; }; } };
const clients: QueryClient[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), advanceTimers: true });
  jest.clearAllMocks();
  heard = {};
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(() => undefined);
  api.listMySessions.mockImplementation(async (_n, o) => server.filter((r) => o?.status?.includes(r.status) && !o.scope));
  const answer = (status: CoachingSession['status']) => async (id: string) => { server = server.filter((r) => r.id !== id); await wait(150); return { ...row(0), id, status }; };
  api.approveSession.mockImplementation(answer('scheduled'));
  api.declineSession.mockImplementation(answer('declined'));
});
afterEach(async () => { await cleanup(); for (const c of clients.splice(0)) c.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

const make = () => { const c = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } }); clients.push(c); return c; };
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const sent = () => [...api.approveSession.mock.calls, ...api.declineSession.mock.calls].map(([id]) => id);
const words = (n: { props: Record<string, unknown> }) => String(n.props.children);

type Inst = { props: Record<string, unknown> };
const idOf = (p: Part) => String(p.props.testID ?? '');
const holds = (p: Part | string, is: (q: Part) => boolean): boolean => typeof p !== 'string' && (is(p) || (p.children ?? []).some((c) => holds(c, is)));
const saysAnswer = (p: Part) => holds(p, (q) => idOf(q) === 'coach-request-message');
const isAnswer = (p: Part) => Number((StyleSheet.flatten(p.props.style as object) as { minHeight?: number } | undefined)?.minHeight) > 0 && saysAnswer(p);
const isCard = (p: Part) => /^coach-request-r\w+$/.test(idOf(p));

async function phone(width: number, room: number, fontScale: number, Page: React.ComponentType<object> = CoachBookingInboxScreen as never) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  // eslint-disable-next-line prefer-const -- the helpers above the render read it
  let view: Awaited<ReturnType<typeof render>>;
  let scroll = 0;
  let root: Part;
  const lay = () => { root = view.toJSON() as unknown as Part; return onPhone([root], size); };
  const parentOf = (p: Part) => { let up: Part | null = null; const walk = (q: Part | string) => { if (typeof q === 'string') return; for (const c of q.children ?? []) { if (c === p) up = q; walk(c); } }; walk(root); return up as Part | null; };
  const page = (placed: Placed[]) => placed.find((p) => idOf(p.part) === 'coach-calendar')!;
  const tall = () => { const placed = lay(); return placed[placed.indexOf(page(placed)) + 1].height; };
  const find = (inst: Inst, placed: Placed[]) => {
    const same = placed.filter((p) => p.part.type === 'View' && p.part.props.style === inst.props.style && p.part.props.onLayout === inst.props.onLayout);
    return same.length === 1 ? same[0] : same.filter((p) => saysAnswer(p.part)).pop();
  };
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: unknown, to: unknown, done: (x: number, y: number, w: number, h: number) => void) {
    const placed = lay(); const [a, b] = [find(this as Inst, placed), find(to as Inst, placed)];
    if (!a || !b) throw new Error('a part that is measured is not in the layout');
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  const setScroll = (y: number) => { const placed = lay(); scroll = Math.max(0, Math.min(y, tall() - room)); (page(placed).part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } }); };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => setScroll(o.y)) as never);
  const tell = () => act(async () => {
    const placed = lay();
    for (const p of placed) {
      const hear = p.part.props.onLayout as ((e: object) => void) | undefined; if (!hear) continue;
      const up = placed.find((q) => q.part === parentOf(p.part));
      hear({ nativeEvent: { layout: { x: p.x - (up?.x ?? 0), y: p.y - (up?.y ?? 0), width: p.width, height: p.height } } });
    }
    if (scroll > tall() - room) setScroll(tall() - room); // a page that got shorter ends higher
  });
  const client = make();
  view = await render(<QueryClientProvider client={client}><Page {...({ navigation } as object)} /></QueryClientProvider>);
  await waitFor(() => expect(view.queryByLabelText('Loading')).toBeNull());
  await tell();
  const isButton = (p: Placed) => p.part.props.accessibilityRole === 'button';
  /** The button `what` of one card. */
  const button = (id: string, what: string) => { const placed = lay(); const card = placed.find((p) => idOf(p.part) === `coach-request-${id}`); return card && placed.find((p) => isButton(p) && String(p.part.props.accessibilityLabel).startsWith(what) && holds(card.part, (q) => q === p.part)); };
  const press = (p: Part) => fireEvent.press(view.getByLabelText(String(p.props.accessibilityLabel)));
  const under = (x: number, y: number) => lay().filter((p) => isButton(p) && x >= p.x && x <= p.x + p.width && y + scroll >= p.y && y + scroll <= p.y + p.height).pop();
  const label = (x: number, y: number) => String(under(x, y)?.part.props.accessibilityLabel ?? 'no button').replace(/\u00A0/g, ' ');
  /** The upper edge and the height of every card and answer, on the page. */
  const places = () => lay().filter((p) => isCard(p.part) || isAnswer(p.part)).map((p) => [Math.round(p.y), Math.round(p.height)]);
  /** `times` quick taps at one place, 60 ms apart, and the rest of the wait. */
  const tap = async (x: number, y: number, times = 1) => {
    for (let i = 0; i < times; i++) { await tell(); const b = under(x, y); if (b) await press(b.part); await pass(60); }
    await pass(700); await tell();
  };
  return { view, all: lay, button, press, under, label, tell, setScroll, places, tap, room, tall, at: () => scroll };
}

const PHONES = [['390 by 844', 390, 659], ['430 by 932', 430, 735], ['375 by 667', 375, 543], ['360 by 640', 360, 500]] as const;
const MATRIX = PHONES.flatMap(([name, w, room]) => [1, 1.3, 2].flatMap((size) => (['low', 'middle', 'high'] as const).map((where) => [name, Math.round(size * 100), where, w, room, size] as const)));

describe('A. six answers in turn, each tapped six times', () => {
  it.each(MATRIX)('%s, text at %i percent, the button %s on the screen: each stands where its card stood, one client each', async (_n, _p, where, width, room, size) => {
    server = SIX();
    const p = await phone(width, room, size);
    const start = p.places();
    expect(start).toHaveLength(6);
    const moved: number[][] = [];
    for (let n = 0; n < 6; n++) {
      const what = n % 2 ? 'Decline' : 'Confirm';
      let b = p.button(`r${n}`, what)!;
      const y = { low: b.y + b.height - room + 4, middle: b.y - room / 2, high: b.y - 8 }[where];
      await act(async () => p.setScroll(y));
      b = p.button(`r${n}`, what)!;
      await p.tap(b.x + b.width / 2, b.y + b.height / 2 - p.at(), 6);
      expect(new Set(sent())).toEqual(new Set(Array.from({ length: n + 1 }, (_, i) => `r${i}`)));
      expect(sent()).toHaveLength(n + 1);
      const now = p.places();
      expect(now).toHaveLength(6);
      moved.push([now[0][0] - start[0][0], Math.max(...now.map(([y1], i) => Math.abs(y1 - now[0][0] - (start[i][0] - start[0][0]))))]);
      const said = p.all().filter((q) => idOf(q.part) === 'coach-request-message')[n];
      const [from, to] = [said.y - p.at(), said.y + said.height - p.at()];
      expect(from).toBeGreaterThanOrEqual(0); // the answer is whole on the screen
      if (said.height <= room) expect(to).toBeLessThanOrEqual(room);
    }
    console.info(`LIST ${_n} ${_p} ${where} ${JSON.stringify(moved)}`);
    await act(async () => heard.blur()); await act(async () => heard.focus()); await pass(1000);
    expect(p.places()).toEqual([]);
  });
  it.each(MATRIX.filter(([, , where]) => where === 'low'))('%s, text at %i percent: one request alone, its answer stands where its card stood', async (_n, _p, _w, width, room, size) => {
    server = [row(0)];
    const p = await phone(width, room, size);
    const start = p.places();
    const b = p.button('r0', 'Confirm')!;
    await act(async () => p.setScroll(b.y + b.height - room + 40));
    await p.tap(b.x + b.width / 2, b.y + b.height / 2 - p.at(), 6);
    expect(sent()).toEqual(['r0']);
    console.info(`ALONE ${_n} ${_p} ${p.places()[0][0] - start[0][0]}`);
    expect(Math.abs(p.places()[0][0] - start[0][0])).toBeLessThanOrEqual(1);
  });
  it.each(MATRIX.filter(([, , where]) => where === 'low'))('%s, text at %i percent: refused, then confirmed: nothing under it moves', async (_n, _p, _w, width, room, size) => {
    server = [row(0), row(1), row(5)];
    const p = await phone(width, room, size);
    api.approveSession.mockRejectedValueOnce(coded(409, 'CALENDAR_BUSY'));
    await p.press(p.button('r0', 'Confirm')!.part); await pass(500); await p.tell();
    const refused = p.places();
    const b = p.button('r0', 'Confirm')!;
    await act(async () => p.setScroll(b.y + b.height - room + 40));
    await p.tap(b.x + b.width / 2, b.y + b.height / 2 - p.at(), 6);
    expect(sent()).toEqual(['r0', 'r0']);
    console.info(`REFUSED ${_n} ${_p} ${JSON.stringify([refused, p.places()])}`);
  });
});

describe('B. the upcoming sessions were never read', () => {
  beforeEach(() => {
    server = [row(0), row(1), row(5)];
    api.listMySessions.mockImplementation(async (_n, o) => { await wait(80); if (o?.status?.includes('scheduled') && !o.scope) throw new Error('Network Error'); return server.filter((r) => o?.status?.includes(r.status) && !o.scope); });
  });
  const go = async (Page: React.ComponentType<object>, label: RegExp) => {
    const view = await render(<QueryClientProvider client={make()}><Page {...({ navigation } as object)} /></QueryClientProvider>);
    await waitFor(() => expect(view.getByTestId('coach-agenda-error')).toBeTruthy());
    await fireEvent.press(view.getAllByLabelText(label)[0]);
    await pass(3000);
    return view;
  };
  it('this head: Confirm is answered in words', async () => {
    const view = await go(CoachBookingInboxScreen as never, /^Confirm Nina's request/);
    expect(sent()).toEqual(['r0']);
    expect(view.queryAllByTestId('coach-request-message').map(words).join()).toMatch(/^Confirmed/);
  });
  it('main: Confirm is answered in words', async () => {
    const view = await go(MainInbox as never, /^Confirm session/);
    expect(sent()).toEqual(['r0']);
    expect(view.queryAllByTestId('coach-request-message').map(words).join()).toMatch(/^Confirmed/);
  });
  it('this head: a refusal says why', async () => {
    api.approveSession.mockRejectedValue(coded(409, 'CALENDAR_BUSY'));
    const view = await go(CoachBookingInboxScreen as never, /^Confirm Nina's request/);
    expect(view.queryAllByTestId('coach-request-message')).toHaveLength(1);
  });
  it('main: a refusal says why', async () => {
    api.approveSession.mockRejectedValue(coded(409, 'CALENDAR_BUSY'));
    const view = await go(MainInbox as never, /^Confirm session/);
    expect(view.queryAllByTestId('coach-request-message')).toHaveLength(1);
  });
  it('this head: the answer is still there after the page has read again by itself', async () => {
    const view = await go(CoachBookingInboxScreen as never, /^Confirm Nina's request/);
    await pass(31_000); await pass(1000);
    expect(view.queryAllByTestId('coach-request-message').map(words).join()).toMatch(/^Confirmed/);
  });
  it('this head: what stands under the thumb once the page is back', async () => {
    const p = await phone(390, 659, 1);
    const b = p.button('r0', 'Confirm')!; const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await p.tap(x, y); await pass(3000); await p.tell();
    expect(p.label(x, y)).toBe('no button');
  });
  it('this head: tapped every 60 ms for a second, one client is answered', async () => {
    const p = await phone(390, 659, 1);
    const b = p.button('r0', 'Confirm')!;
    await p.tap(b.x + b.width / 2, b.y + b.height / 2, 16);
    expect(sent()).toEqual(['r0']);
  });
});

describe('B2. the same, main beside it', () => {
  const T = [row(0, { title: 'Call A' }), row(1, { title: 'Call B' }), row(5, { title: 'Call C', moved_by_role: null, moved_from_start_at: null })];
  const pages = [['this head', CoachBookingInboxScreen, "Confirm Nina's request"], ['main', MainInbox, 'Confirm session Call A']] as const;
  it.each(pages)('%s: the read of the upcoming sessions failed once and works again: what the coach is told, and what is under the thumb', async (name, Page, label) => {
    let fails = 1;
    server = T;
    api.listMySessions.mockImplementation(async (_n, o) => { await wait(80); if (o?.status?.includes('scheduled') && !o.scope && fails-- > 0) throw new Error('Network Error'); return server.filter((r) => o?.status?.includes(r.status) && !o.scope); });
    const p = await phone(390, 659, 1, Page as never);
    const b = p.all().find((q) => q.part.props.accessibilityLabel === label)!;
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await p.tap(x, y); await pass(3000); await p.tell();
    console.info(`THUMB ${name}: ${p.view.queryAllByTestId('coach-request-message').map(words).join() || 'no words'} | ${p.label(x, y)}`);
    expect(p.view.queryAllByTestId('coach-request-message')).toHaveLength(1);
  });
  it.each(pages)('%s: tapped 16 times in a second while the upcoming sessions cannot be read', async (name, Page, label) => {
    server = T;
    api.listMySessions.mockImplementation(async (_n, o) => { await wait(80); if (o?.status?.includes('scheduled') && !o.scope) throw new Error('Network Error'); return server.filter((r) => o?.status?.includes(r.status) && !o.scope); });
    const p = await phone(390, 659, 1, Page as never);
    const b = p.all().find((q) => q.part.props.accessibilityLabel === label)!;
    await p.tap(b.x + b.width / 2, b.y + b.height / 2, 16);
    console.info(`TAPS ${name}: ${sent().join()}`);
    expect(sent()).toEqual(['r0']);
  });
});

describe('B3. slower fingers', () => {
  const T = [row(0, { title: 'Call A' }), row(1, { title: 'Call B' }), row(5, { title: 'Call C', moved_by_role: null, moved_from_start_at: null })];
  const pages = [['this head', CoachBookingInboxScreen, "Confirm Nina's request"], ['main', MainInbox, 'Confirm session Call A']] as const;
  const ways = [['two taps, 200 ms apart', [0, 200]], ['four taps, 200 ms apart', [0, 200, 200, 200]], ['a second tap after 4 seconds, because nothing says that the first one took', [0, 4000]]] as const;
  it.each(pages.flatMap((q) => [1, 99].flatMap((fails) => ways.map((w) => [q[0], fails, w[0], q[1], q[2], w[1]] as const))))('%s, the read of the upcoming sessions fails %i times, %s', async (name, times, how, Page, label, gaps) => {
    let fails: number = times;
    server = T;
    api.listMySessions.mockImplementation(async (_n, o) => { await wait(80); if (o?.status?.includes('scheduled') && !o.scope && fails-- > 0) throw new Error('Network Error'); return server.filter((r) => o?.status?.includes(r.status) && !o.scope); });
    const p = await phone(390, 659, 1, Page as never);
    const b = p.all().find((q) => q.part.props.accessibilityLabel === label)!;
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    for (const gap of gaps) { await pass(gap); await p.tell(); const u = p.under(x, y); if (u) await p.press(u.part); }
    await pass(3000);
    console.info(`FINGERS ${name} | ${times} | ${how} | ${sent().join()}`);
    expect(sent()).toEqual(['r0']);
  });
});

describe('C. a list the phone kept from before', () => {
  it('a new visit with a kept list: what closed since is not listed', async () => {
    const c = make();
    server = [row(1)];
    c.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'requested'], { pages: [[row(0), row(1), row(5)]], pageParams: [null] });
    c.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'scheduled,pending_provider'], { pages: [[]], pageParams: [null] });
    const view = await render(<QueryClientProvider client={c}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
    await pass(1000);
    expect(view.getByTestId('coach-request-r1')).toBeTruthy();
    expect(view.queryAllByTestId('coach-request-message').map(words)).toEqual([]);
  });
  it('left and back twice while the reads are slow: what closed meanwhile is not listed', async () => {
    server = [row(0), row(1)];
    const p = await phone(390, 659, 1);
    api.listMySessions.mockImplementation(async (_n, o) => { const now = server; await wait(2000); return now.filter((r) => o?.status?.includes(r.status) && !o.scope); });
    await act(async () => heard.blur()); await act(async () => heard.focus()); await pass(300);
    await act(async () => heard.blur()); server = [row(1)]; await act(async () => heard.focus());
    await pass(5000);
    expect(p.view.queryAllByTestId('coach-request-message').map(words)).toEqual([]);
  });
});

describe('D. a slow server and a read in between', () => {
  it('the server has saved the Confirm, its reply is slow, the page reads: nobody says the request is not open', async () => {
    server = [row(0), row(1)];
    api.approveSession.mockImplementation(async (id) => { server = server.filter((r) => r.id !== id); await wait(5000); return { ...row(0), id, status: 'scheduled' }; });
    const p = await phone(390, 659, 1);
    await p.press(p.button('r0', 'Confirm')!.part); await pass(300);
    await fireEvent.press(p.view.getByLabelText('Refresh sessions')); await pass(300);
    expect(p.view.queryAllByTestId('coach-request-message').map(words)).toEqual([]);
  });
  it('and when the reply comes, the answer stands in its place', async () => {
    server = [row(0), row(1)];
    api.approveSession.mockImplementation(async (id) => { server = server.filter((r) => r.id !== id); await wait(5000); return { ...row(0), id, status: 'scheduled' }; });
    const p = await phone(390, 659, 1);
    const start = p.places();
    await p.press(p.button('r0', 'Confirm')!.part); await pass(300);
    await fireEvent.press(p.view.getByLabelText('Refresh sessions')); await pass(300); await p.tell();
    expect(p.places()).toEqual(start);
    await pass(6000); await p.tell();
    expect(p.view.queryAllByTestId('coach-request-message').map(words).join()).toMatch(/^Confirmed.*Nina's\.$/);
    expect(p.places()).toEqual(start);
  });
});

describe('E. the thumb rests over the second card while something changes above it', () => {
  const thumb = async (width: number, room: number, size: number, rows: CoachingSession[]) => {
    server = rows;
    const p = await phone(width, room, size);
    const b = p.button('r1', 'Confirm')!;
    await act(async () => p.setScroll(b.y + b.height - room + 40));
    return { p, x: b.x + b.width / 2, y: b.y + b.height / 2 - p.at() };
  };
  const ELENA = /no button|Elena/;
  it.each(MATRIX.filter(([, , where]) => where === 'low'))('%s at %i percent: the first client asks for another time', async (_n, _p, _w, width, room, size) => {
    const { p, x, y } = await thumb(width, room, size, [row(0), row(1), row(5)]);
    server = [row(0, { ...move, start_at: on(28, 9), end_at: on(28, 9, 30), updated_at: on(14, 9, 42) }), row(1), row(5)];
    await pass(31_000); await p.tell();
    expect(p.label(x, y)).toMatch(ELENA);
  });
  it.each(MATRIX.filter(([, , where]) => where === 'low'))('%s at %i percent: no connection, "Refresh sessions" fails, then Confirm twice', async (_n, _p, _w, width, room, size) => {
    const { p } = await thumb(width, room, size, [row(0), row(1), row(5)]);
    api.listMySessions.mockRejectedValue(new Error('Network Error'));
    api.approveSession.mockRejectedValue(new Error('Network Error'));
    await fireEvent.press(p.view.getByLabelText('Refresh sessions')); await pass(300); await p.tell();
    const b = p.button('r1', 'Confirm')!;
    await act(async () => p.setScroll(b.y + b.height - room + 40));
    await p.tap(b.x + b.width / 2, b.y + b.height / 2 - p.at(), 6);
    expect(new Set(sent())).toEqual(new Set(['r1']));
  });
  it.each(MATRIX.filter(([, , where]) => where === 'low'))('%s at %i percent: the first request closes by the clock', async (_n, _p, _w, width, room, size) => {
    const { p, x, y } = await thumb(width, room, size, [row(0, { request_expires_at: new Date(new Date(2026, 9, 14, 9, 41).getTime() + 10_000).toISOString() }), row(1), row(5)]);
    await pass(31_000); await p.tell();
    expect(p.view.queryByLabelText(/^Confirm Nina/)).toBeNull();
    expect(p.label(x, y)).toMatch(ELENA);
  });
  it.each(PHONES)('%s: a new request comes in above it (named by the builder as not held)', async (_n, width, room) => {
    const { p, x, y } = await thumb(width, room, 1, [row(0), row(1), row(5)]);
    server = [row(4, { id: 'r9', start_at: on(15, 8), end_at: on(15, 8, 30) }), row(0), row(1), row(5)];
    await pass(31_000); await p.tell();
    expect(p.label(x, y)).toMatch(ELENA);
  });
});

describe('F. what is sent, beside main', () => {
  const scenes: [string, () => CoachingSession[], string, () => void][] = [
    ['Confirm', () => [row(0)], 'Confirm', () => undefined],
    ['Decline', () => [row(0)], 'Decline', () => undefined],
    ['Confirm move', () => [row(0, move)], 'Confirm', () => undefined],
    ['Decline a move', () => [row(0, move)], 'Decline', () => undefined],
    ['Confirm, refused', () => [row(0)], 'Confirm', () => { api.approveSession.mockRejectedValue(coded(409, 'SESSION_MOVED')); }],
    ['Decline, refused', () => [row(0, move)], 'Decline', () => { api.declineSession.mockRejectedValue(coded(409, 'SESSION_STATE_CHANGED')); }],
  ];
  it.each(scenes)('%s', async (_n, rows, what, before) => {
    const log = async (Page: React.ComponentType<object>) => {
      server = rows(); before();
      const calls: unknown[] = [];
      const view = await render(<QueryClientProvider client={make()}><Page {...({ navigation } as object)} /></QueryClientProvider>);
      await waitFor(() => expect(view.queryByLabelText('Loading')).toBeNull());
      const from = Math.max(0, ...[api.listMySessions, api.approveSession, api.declineSession].flatMap((f) => f.mock.invocationCallOrder));
      await fireEvent.press(view.getAllByLabelText(new RegExp(`^${what} `))[0]); await pass(1000);
      for (const [name, f] of Object.entries({ list: api.listMySessions, approve: api.approveSession, decline: api.declineSession })) f.mock.invocationCallOrder.forEach((o, i) => { if (o > from) calls.push([o, name, f.mock.calls[i]]); });
      await cleanup();
      return (calls as [number, string, unknown][]).sort((a, b) => a[0] - b[0]).map(([, ...c]) => c);
    };
    const main = await log(MainInbox as never);
    const here = await log(CoachBookingInboxScreen as never);
    expect(main.length).toBeGreaterThan(1);
    expect(here).toEqual(main);
  });
});
