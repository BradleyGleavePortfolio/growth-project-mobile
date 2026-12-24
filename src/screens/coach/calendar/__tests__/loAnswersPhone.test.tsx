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

const SOME = [['one request', 1], ['eight requests', 8]] as const;
describe.each(DOORS)('%s', (which) => {
  beforeEach(() => { door = which; });
  it.each([[320, 568, 1.3], [320, 568, 2], [360, 500, 2], [375, 543, 2], [320, 568, 3.1], [390, 659, 3.1]].flatMap(([w, h, s]) => SOME.map(([what, n]) => [w, h, s, what, n] as const)))('LO %i wide, %i high, text at %d, %s: "Refresh sessions" fails, no card moves, and none when it works again', async (width, room, scale, what, n) => {
    server = [...NAMES.slice(0, n).map((_, i) => row(i)), COMING];
    const p = await phone(width, room, scale);
    const line = () => p.lay().find((q) => q.part.type === 'Text' && /waiting|Not refreshed/.test(JSON.stringify(q.part.children)))!;
    const [before, stood, was] = [p.placeOf('r0'), line().height, JSON.stringify(line().part.children)];
    const lists = api.listMySessions.getMockImplementation()!;
    api.listMySessions.mockRejectedValue(new Error('Network Error'));
    await fireEvent.press(p.view.getByText('Refresh sessions')); await p.pass(200); await p.tell();
    const now = [p.placeOf('r0'), line().height, JSON.stringify(line().part.children)];
    api.listMySessions.mockImplementation(lists);
    await fireEvent.press(p.view.getByText('Refresh sessions')); await p.pass(200); await p.tell();
    process.stdout.write(`LOPROBE R ${which} ${width}@${scale} ${what} :: ${JSON.stringify({ was, now, right: Math.round(line().x + line().width) })}\n`);
    expect(String(now[2])).toContain('Not refreshed');
    expect(now.slice(0, 2)).toEqual([before, stood]);
    expect([p.placeOf('r0'), line().height, JSON.stringify(line().part.children)]).toEqual([before, stood, was]);
  });
});
