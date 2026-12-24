/**
 * COACH-REQUESTS-M: one answer after another on the real Calendar page, laid out by the phone's own engine; its layout
 * events, measureLayout and scroll are fed from that layout. Every answer stands where its card stood until the page is
 * left, so a double tap answers one client, and a card that a read takes away does not bring the next client's button
 * under the thumb. Each case stands on both pages that draw the requests: the lists, and the tab Requests of the week.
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
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), approveSession: jest.fn(), declineSession: jest.fn(), completeSession: jest.fn(), markNoShow: jest.fn() },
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
const COMING = row(0, { id: 's1', client_id: 'client-9', client_name: 'Jordan Lane', status: 'scheduled', start_at: on(14, 18), end_at: on(14, 18, 30) });
const refusal = (status: number, code: string) => Object.assign(new Error(code), { response: { status, data: { code } } });
const DOORS = ['the lists', 'the tab Requests'] as const;
type Door = (typeof DOORS)[number];
let door: Door = 'the lists';
let server: CoachingSession[] = [];
let ended: CoachingSession[] = [];
let slow = 0; // how long the lists take, in ms
let heard: Record<string, (() => void)[]> = {};
const navigation = { addListener: (event: 'focus' | 'blur', run: () => void) => { (heard[event] ??= []).push(run); return () => { heard[event] = heard[event].filter((h) => h !== run); }; } };
const say = (event: 'focus' | 'blur') => act(async () => heard[event].forEach((h) => h()));
const clients: QueryClient[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), advanceTimers: true });
  jest.clearAllMocks();
  door = 'the lists'; server = []; ended = []; slow = 0; heard = {};
  api.getCoachCalendar.mockImplementation(async (from, to) => { if (door === 'the lists') throw refusal(404, 'NOT_FOUND'); return { from, to, sessions: [], stretches: [], full_days: [] } as never; });
  api.listMySessions.mockImplementation(async (_n, o) => { if (slow) await wait(slow); return o?.scope === 'past' ? ended : server.filter((r) => o?.status?.includes(r.status)); });
  const answer = (status: CoachingSession['status']) => async (id: string) => { server = server.filter((r) => r.id !== id); await wait(150); return { ...row(0), id, status }; };
  api.approveSession.mockImplementation(answer('scheduled'));
  api.declineSession.mockImplementation(answer('declined'));
});
afterEach(async () => { await cleanup(); for (const c of clients.splice(0)) c.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
type Inst = { props: Record<string, unknown> };
const holds = (p: Part | string, id: string): boolean => typeof p !== 'string' && (p.props.testID === id || (p.children ?? []).some((c) => holds(c, id)));
const whoIn = (p: Part | string): string | undefined => {
  if (typeof p === 'string') return undefined;
  const id = String(p.props.testID ?? '');
  return id.startsWith('coach-who-') ? id : (p.children ?? []).map(whoIn).find(Boolean);
};

/** The page on a phone whose list has `room` points between the bar and the tabs, once the part called `first` is on it. */
async function phone(width: number, room: number, fontScale: number, first = 'coach-request-r0') {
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
  const cardOf = (id: string, placed = lay()) => placed.filter((p) => p.part.props.onLayout && p.part.props.testID === undefined && (p.part.children ?? []).length === 1 && holds(p.part, `coach-who-${id}`)).pop();
  let last = ''; // whose answer is measured: the inner part of an answer has a style that all answers share
  const find = (inst: Inst, placed: Placed[]) => {
    const same = placed.filter((p) => p.part.type === 'View' && p.part.props.style === inst.props.style && p.part.props.onLayout === inst.props.onLayout);
    const card = same.length === 1 ? undefined : cardOf(last, placed);
    return same.length === 1 ? same[0] : same.filter((p) => card && holds(p.part, 'coach-request-message') && p.y >= card.y && p.y + p.height <= card.y + card.height + 0.5).pop();
  };
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: unknown, to: unknown, done: (x: number, y: number, w: number, h: number) => void) {
    const placed = lay(); const [a, b] = [find(this as Inst, placed), find(to as Inst, placed)];
    if (!a || !b) throw new Error('a part that is measured is not in the layout');
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  const setScroll = (y: number) => { const placed = lay(); scroll = Math.max(0, Math.min(y, content(placed) - room)); (placed.find((p) => p.part.props.testID === 'coach-calendar')!.part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } }); };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => setScroll(o.y)) as never);
  const drag = (y: number) => act(async () => { (lay().find((p) => p.part.props.testID === 'coach-calendar')!.part.props.onScrollBeginDrag as () => void)(); setScroll(y); });
  /** What the phone tells after it has laid out: every part that listens and whose place changed. */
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
  if (door === 'the tab Requests' && first === 'coach-request-r0') await fireEvent.press(await view.findByTestId('calendar-tab-requests'));
  await waitFor(() => expect(view.getByTestId(first)).toBeTruthy());
  await tell();
  const button = (label: string) => lay().find((p) => p.part.props.accessibilityLabel === label && p.part.props.accessibilityRole === 'button');
  const press = (p: Part) => {
    const label = String(p.props.accessibilityLabel);
    last = `r${NAMES.findIndex((name) => label.endsWith(` ${name}'s request`))}`;
    return fireEvent.press(view.getByLabelText(label));
  };
  /** The button under a point of the screen, if any. */
  const under = (x: number, y: number) => lay().filter((p) => p.part.props.accessibilityRole === 'button' && x >= p.x && x <= p.x + p.width && y + scroll >= p.y && y + scroll <= p.y + p.height).pop();
  const cardTop = (id: string) => { const p = lay().find((q) => q.part.props.testID === `coach-request-${id}`)!; return p.y - scroll; };
  const answerCard = () => { const m = lay().filter((p) => holds(p.part, 'coach-request-message') && Number((Object.assign({}, ...[p.part.props.style].flat(9)) as { minHeight?: number }).minHeight) > 0).pop()!; return { top: m.y - scroll, end: m.y + m.height - scroll }; };
  const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  /** Where the place of a request, a card or its answer, stands on the screen. */
  const placeOf = (id: string) => Math.round(cardOf(id)!.y - scroll);
  /** The button, brought just over the lower edge of the screen if it stands under it: the point its middle has there. */
  const reach = async (label: string) => {
    const b = button(label)!;
    if (b.y + b.height > room) await drag(b.y + b.height - room + 8);
    return [b.x + b.width / 2, b.y + b.height / 2 - scroll] as const;
  };
  return { view, lay, button, press, under, tell, setScroll, cardTop, answerCard, placeOf, reach, pass, room, at: () => scroll };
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

describe.each(DOORS.flatMap((which) => CASES.map((c) => [which, ...c] as const)))('%s, %s, %s, the page at its top', (which, _name, _kind, width, room, rows) => {
  beforeEach(() => { door = which; });
  /** Taps the middle of the button twice, 200 ms apart; the server answers after 150 ms. Returns where the card and the answer stood. */
  const doubleTap = async (p: Awaited<ReturnType<typeof phone>>, what: string, n: number) => {
    const label = `${what} ${NAMES[n]}'s request`;
    const b = p.button(label)!;
    // The button is on the screen: no scroll before the tap. Under the tabs the page is some points lower, there it may take one.
    if (which === 'the lists') expect(b.y + b.height - p.at()).toBeLessThanOrEqual(room);
    const [x, y] = await p.reach(label);
    const card = p.cardTop(`r${n}`);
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

/** The phones of the cases above, and the two small ones; 375 by 667 has no rounded corners, so its bar is lower. */
const PHONES = [['390 by 844', 390, 659], ['375 by 667', 375, 543], ['360 by 640', 360, 500], ['430 by 932', 430, 735]] as const;

describe.each(DOORS)('%s', (which) => {
  beforeEach(() => { door = which; });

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

  describe.each(PHONES)('%s: "Refresh sessions" failed, then the connection is back', (_name, width, room) => {
    const start = async () => {
      server = [...NAMES.map((_, n) => row(n)), COMING];
      const p = await phone(width, room, 1);
      const lists = api.listMySessions.getMockImplementation()!;
      api.listMySessions.mockRejectedValue(new Error('Network Error'));
      await fireEvent.press(p.view.getByText('Refresh sessions')); await p.pass(200); await p.tell();
      expect(p.view.getByTestId('coach-requests-error')).toBeTruthy();
      api.listMySessions.mockImplementation(lists); slow = 100;
      return { p, thumb: await p.reach("Confirm Nina's request") };
    };

    it('Confirm on the first card, tapped twice 300 ms apart: one client is answered', async () => {
      const { p, thumb } = await start();
      await p.press(p.under(...thumb)!.part); await p.pass(300); await p.tell();
      const second = p.under(...thumb); if (second) await p.press(second.part);
      await p.pass(800);
      expect(sent()).toEqual(['r0']);
    });

    it('the read every 30 seconds works again: no card moves, the same button stays under the thumb', async () => {
      const { p, thumb } = await start();
      const before = p.placeOf('r0');
      await p.pass(31_000); await p.tell();
      expect(p.view.queryByTestId('coach-requests-error')).toBeNull();
      expect([p.placeOf('r0'), p.under(...thumb)?.part.props.accessibilityLabel]).toEqual([before, "Confirm Nina's request"]);
    });
  });

  it.each([[320, 568, 1], [360, 500, 1.3], [375, 543, 1.3], [390, 659, 1], [390, 659, 2]])('%i wide, %i high, text at %d: "Refresh sessions" fails: the line says so in the room it had, and no card moves', async (width, room, scale) => {
    server = [...NAMES.map((_, n) => row(n)), COMING];
    const p = await phone(width, room, scale);
    const line = () => p.lay().find((q) => q.part.type === 'Text' && /waiting|Not refreshed/.test(JSON.stringify(q.part.children)))!;
    const [before, stood] = [p.placeOf('r0'), line().height];
    api.listMySessions.mockRejectedValue(new Error('Network Error'));
    await fireEvent.press(p.view.getByText('Refresh sessions')); await p.pass(200); await p.tell();
    expect(p.view.getByTestId('coach-requests-error')).toBeTruthy();
    expect(JSON.stringify(line().part.children)).toContain('Not refreshed');
    expect([p.placeOf('r0'), line().height]).toEqual([before, stood]);
  });

  it.each(PHONES)('%s: the only request is confirmed: the answer stands where its card stood', async (_name, width, room) => {
    server = [row(0), COMING];
    const p = await phone(width, room, 1);
    await p.reach("Confirm Nina's request");
    const before = p.placeOf('r0');
    await p.press(p.button("Confirm Nina's request")!.part); await p.pass(500); await p.tell();
    expect(p.placeOf('r0')).toBe(before);
  });

  it('refused because the client moved it: the second press sends the time that stands on the card now', async () => {
    server = [row(0), row(1), COMING];
    const moved = on(28, 9);
    api.approveSession.mockImplementationOnce(async () => { server = server.map((r) => (r.id === 'r0' ? { ...r, start_at: moved, end_at: on(28, 9, 30), updated_at: on(14, 9, 40) } : r)); throw refusal(409, 'SESSION_MOVED'); });
    const p = await phone(390, 659, 1);
    for (let n = 0; n < 2; n += 1) { await p.press(p.button("Confirm Nina's request")!.part); await p.pass(400); await p.tell(); }
    expect(api.approveSession.mock.calls.map(([, sentWith]) => sentWith)).toEqual([{ expected_start_at: on(15, 15) }, { expected_start_at: moved }]);
  });

  it('after the first return to the page a request that a read takes away keeps its place as on the first visit', async () => {
    server = [row(0), row(1), COMING];
    const p = await phone(390, 659, 1);
    await say('blur'); await say('focus'); await p.pass(200); await p.tell();
    const before = p.placeOf('r1');
    server = server.filter((r) => r.id !== 'r0');
    await p.pass(31_000); await p.tell();
    expect([p.view.getByTestId('coach-request-message').props.children, p.placeOf('r1')]).toEqual(["Nina's request is no longer open.", before]);
  });
});

describe('Past sessions on the week, four of them, the third pressed with its button at the lower edge of the screen', () => {
  const past = [0, 1, 2, 3].map((n) => row(n, { id: `e${n}`, status: 'scheduled', start_at: on(12 - n, 18), end_at: on(12 - n, 18, 30) }));
  const done = async (id: string) => { ended = past.filter((s) => s.id !== id); return { ...row(0), id }; };
  const dropped = () => Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }));
  const sizes = [['375 by 667', 375, 543, 1], ['375 by 667 at 130 percent', 375, 543, 1.3], ['360 by 640', 360, 500, 1], ['360 by 640 at 130 percent', 360, 500, 1.3]] as const;
  const answers = [['Mark done', done, /^Marked done\./], ['Mark missed', done, /^Marked missed\./], ['Mark done without a connection', dropped, /connection/], ['Mark missed without a connection', dropped, /connection/]] as const;
  it.each(sizes.flatMap(([size, ...at]) => answers.map(([what, ...then]) => [size, what, ...at, ...then] as const)))('%s, %s: the answer is whole on the screen, in the card that was pressed, and no other card is under the thumb', async (_size, what, width, room, scale, answer, words) => {
    door = 'the tab Requests'; ended = past;
    api.completeSession.mockImplementation(answer as never); api.markNoShow.mockImplementation(answer as never);
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _words, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
    const p = await phone(width, room, scale, 'coach-ended-e2');
    const id = `${what.startsWith('Mark done') ? 'coach-complete' : 'coach-no-show'}-e2`;
    const b = p.lay().find((q) => q.part.props.testID === id)!;
    await act(async () => p.setScroll(b.y + b.height - room + 4));
    const thumb = [b.x + b.width / 2, b.y + b.height / 2 - p.at()] as const;
    await fireEvent.press(p.view.getByTestId(id)); await p.pass(400); await p.tell(); await p.pass(400); await p.tell();
    const parts = p.lay();
    const [card, said] = ['coach-ended-e2', 'coach-outcome-message'].map((t) => parts.find((q) => q.part.props.testID === t)!);
    expect(p.view.getByTestId('coach-outcome-message').props.children).toMatch(words);
    expect([said.y >= card.y, said.y + said.height <= card.y + card.height]).toEqual([true, true]);
    expect([said.y - p.at() >= 0, said.y + said.height - p.at() <= room]).toEqual([true, true]);
    expect(String(p.under(...thumb)?.part.props.testID ?? id)).toMatch(/-e2$/);
  });
});
