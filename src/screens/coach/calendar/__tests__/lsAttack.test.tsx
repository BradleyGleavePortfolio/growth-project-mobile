/** LS lens, round 1: my own attack on the requests, over a made-up wire (services/api), beside main's page of f27411d1. */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), success: jest.fn(), error: jest.fn(), selection: jest.fn() } }));

import api from '../../../../services/api';
import { gold, colors } from '../../../../theme/tokens';
import { StyleSheet } from 'react-native';
import Head from '../../CoachBookingInboxScreen';
import Main from '../../CoachBookingInboxScreenMain';
import { askedLine, clientName } from '../requestWords';

const wire = jest.mocked(api);
const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
const on = (day: number, h: number, m = 0) => new Date(2026, 9, day, h, m).toISOString();
const row = (over: Partial<CoachingSession> & { id: string }): CoachingSession => ({
  coach_id: 'coach-1', client_id: `client-${over.id}`, session_type_id: 'st-1', status: 'requested', start_at: on(14, 15, 30), end_at: on(14, 16),
  title: 'Check-in call', coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null,
  calendar_provider: 'stub', calendar_event_id: null, approved_at: null, ended_at: null, end_reason: null,
  created_at: on(13, 14, 30), updated_at: on(13, 14, 30), request_expires_at: on(14, 14, 30), client_name: 'Nina Ortiz', ...over,
});
const NINA = row({ id: 'r1' });
const ELENA = row({ id: 'r2', client_name: 'Elena Park', title: 'Form review', start_at: on(16, 15), end_at: on(16, 15, 30), created_at: on(10, 8), request_expires_at: on(15, 9), moved_by_role: 'client', moved_from_start_at: on(15, 14), last_moved_at: on(13, 9) });
const BEN = row({ id: 'r3', client_name: 'Ben Hale', title: 'Strength session', start_at: on(19, 10), end_at: on(19, 11), created_at: on(12, 19, 5), request_expires_at: on(15, 19, 5) });
const coded = (status: number, code: string) => ({ response: { status, data: { code, message: 'server text' } } });

let server: CoachingSession[] = [];
let answer: (id: string, what: string) => unknown;
let log: string[] = [];
const clients: QueryClient[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), advanceTimers: true });
  jest.clearAllMocks();
  server = [NINA, ELENA, BEN]; log = [];
  answer = (id, what) => { const s = server.find((r) => r.id === id)!; server = server.filter((r) => r.id !== id); return { ...s, status: what === 'approve' ? 'scheduled' : 'declined' }; };
  wire.get.mockImplementation((async (url: string, config?: { params?: Record<string, string> }) => {
    const p = config?.params ?? {};
    log.push(`GET ${url} ${JSON.stringify(p)}`);
    if (p.scope === 'past' || p.status !== 'requested') return { data: [] };
    const after = p.after ? server.filter((r) => r.start_at > p.after || (r.start_at === p.after && r.id > p.after_id)) : server;
    return { data: after.slice(0, Number(p.limit)) };
  }) as never);
  wire.post.mockImplementation((async (...args: unknown[]) => {
    log.push(`POST ${JSON.stringify(args)}`);
    const [, id, what] = String(args[0]).match(/sessions\/([^/]+)\/(\w+)$/)!;
    return { data: await answer(id, what) };
  }) as never);
});
afterEach(async () => { await cleanup(); for (const c of clients.splice(0)) c.clear(); jest.useRealTimers(); });

const open = async (Page: React.ComponentType = Head) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  const view = await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  await waitFor(() => expect(view.queryByLabelText('Loading')).toBeNull());
  return view;
};
type Screen = Awaited<ReturnType<typeof open>>;
type Node = { type?: unknown; props: Record<string, unknown>; children: (Node | string)[] };
const text = (node: Node | string): string => (typeof node === 'string' ? node : node.children.map(text).join(''));
const lines = (node: unknown): string[] => { const n = node as Node | string; if (typeof n === 'string') return []; return n.type === 'Text' ? [text(n).replace(/\u00A0/g, ' ')].filter((w) => /\w/.test(w)) : n.children.flatMap(lines); };
const card = (view: Screen, id: string) => lines(view.getByTestId(`coach-request-${id}`));
const all = (view: Screen) => lines(view.getByTestId('coach-calendar'));
const pass = (minutes: number) => act(async () => { jest.setSystemTime(Date.now() + minutes * 60_000 - 30_000); jest.advanceTimersByTime(30_000); });
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { jest.advanceTimersByTime(50); }); };

describe('what goes over the wire, beside main', () => {
  const SCENES: [string, () => void, 'Confirm' | 'Decline', number][] = [
    ['confirm a request', () => undefined, 'Confirm', 0],
    ['decline a request', () => undefined, 'Decline', 0],
    ['confirm a move', () => undefined, 'Confirm', 1],
    ['decline a move', () => undefined, 'Decline', 1],
    ['confirm, moved meanwhile', () => { answer = () => { server = [ELENA, { ...NINA, start_at: on(17, 9), end_at: on(17, 9, 30), updated_at: on(14, 9, 40) }, BEN]; throw coded(409, 'SESSION_MOVED'); }; }, 'Confirm', 0],
    ['decline, moved meanwhile', () => { answer = () => { throw coded(409, 'SESSION_MOVED'); }; }, 'Decline', 2],
    ['confirm, closed meanwhile', () => { answer = () => { server = [ELENA, BEN]; throw coded(409, 'REQUEST_EXPIRED'); }; }, 'Confirm', 0],
    ['decline, taken back', () => { answer = () => { server = [NINA, BEN]; throw coded(409, 'SESSION_STATE_CHANGED'); }; }, 'Decline', 1],
    ['confirm, no connection', () => { answer = () => { throw new Error('Network Error'); }; }, 'Confirm', 2],
  ];
  it.each(SCENES)('%s: the same calls in the same order', async (_name, scene, what, nth) => {
    const run = async (Page: React.ComponentType) => {
      server = [NINA, ELENA, BEN];
      answer = (id, w) => { const s = server.find((r) => r.id === id)!; server = server.filter((r) => r.id !== id); return { ...s, status: w === 'approve' ? 'scheduled' : 'declined' }; };
      scene();
      const view = await open(Page);
      await settle();
      const first = log.slice(); log = [];
      await fireEvent.press(view.getAllByLabelText(new RegExp(`^${what} (session .*|.* request)$`))[nth]);
      await settle();
      const then = log.slice(); log = [];
      await cleanup();
      return { first, then };
    };
    const main = await run(Main as React.ComponentType);
    const head = await run(Head as React.ComponentType);
    expect(head).toEqual(main);
    expect(head.then.filter((l) => l.startsWith('POST'))).toEqual([`POST ${JSON.stringify([`/scheduling/sessions/${['r1', 'r2', 'r3'][nth]}/${what === 'Confirm' ? 'approve' : 'decline'}`, { expected_start_at: [NINA, ELENA, BEN][nth].start_at }])}`]);
  });
});

describe('the clock', () => {
  it('a phone five minutes fast: says closed and has no button while the server would still take an answer', async () => {
    jest.setSystemTime(new Date(2026, 9, 14, 14, 31)); // the truth is 14:26
    server = [NINA];
    const view = await open();
    expect(card(view, 'r1')).toContain('This request closed at 2:30 PM.');
    expect(view.queryByLabelText("Confirm Nina's request")).toBeNull();
    await fireEvent.press(view.getByLabelText('Refresh sessions'));
    await settle();
    expect(view.getByTestId('coach-request-r1')).toBeTruthy(); // the read does not take it away
  });
  it('a phone five minutes slow: the tap is refused, the reason stands where the card stood, no button is left', async () => {
    jest.setSystemTime(new Date(2026, 9, 14, 14, 27)); // the truth is 14:32
    server = [NINA, BEN];
    answer = () => { server = [BEN]; throw coded(409, 'REQUEST_EXPIRED'); };
    const view = await open();
    await fireEvent.press(view.getByLabelText("Confirm Nina's request"));
    await waitFor(() => expect(view.queryByTestId('coach-request-r1')).toBeNull());
    expect(view.getByTestId('coach-request-message')).toBeTruthy();
    expect(view.queryByLabelText("Confirm Nina's request")).toBeNull();
    expect(lines(view.getByTestId('coach-request-message').parent!.parent as never).join('|')).toMatch(/The schedule changed while you were using it/);
  });
  it('open over midnight: today, yesterday and the line under the head follow the phone', async () => {
    jest.setSystemTime(new Date(2026, 9, 14, 23, 50));
    server = [row({ id: 'r1', start_at: on(15, 9), end_at: on(15, 9, 30), created_at: on(14, 20), request_expires_at: on(15, 8) })];
    const view = await open();
    expect(card(view, 'r1').slice(2, 5)).toEqual(['Thu Oct 15 \u00B7 9:00 AM', '30 min \u00B7 Asked today, 8:00 PM', 'Answer by Thu, 8:00 AM']);
    expect(all(view)).toContain('1 waiting \u00B7 closes Thu at 8:00 AM');
    await pass(11);
    expect(card(view, 'r1').slice(2, 5)).toEqual(['Today \u00B7 9:00 AM', '30 min \u00B7 Asked yesterday, 8:00 PM', 'Answer by today, 8:00 AM']);
    expect(all(view)).toContain('1 waiting \u00B7 closes at 8:00 AM');
  });
});

describe('which one is gold', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => row({ id: `p${String(i).padStart(3, '0')}`, start_at: new Date(Date.parse(on(14, 15, 30)) + i * 60_000).toISOString(), request_expires_at: new Date(Date.parse(on(15, 9)) - i * 60_000).toISOString() }));
  const golds = (view: Screen) => view.getAllByTestId(/^coach-request-until-/).filter((n) => (StyleSheet.flatten(n.props.style as object) as { color?: string }).color === gold[800]).map((n) => String(n.props.testID));
  it('1, 3 and 49: the one that closes first, wherever it stands', async () => {
    for (const n of [1, 3, 49]) {
      server = many(n);
      const view = await open();
      expect(golds(view)).toEqual([`coach-request-until-p${String(n - 1).padStart(3, '0')}`]);
      expect(all(view)).toContain(n === 1 ? '1 waiting \u00B7 closes Thu at 9:00 AM' : `${n} waiting \u00B7 the first closes Thu at ${n === 3 ? '8:58' : '8:12'} AM`);
      await cleanup();
    }
  });
  it('50 and 51: none, until the last page is read', async () => {
    server = many(51);
    const view = await open();
    expect([golds(view), all(view).includes('50+ waiting')]).toEqual([[], true]);
    await fireEvent.press(view.getByTestId('coach-requests-more'));
    await waitFor(() => expect(all(view)).toContain('51 waiting \u00B7 the first closes Thu at 8:10 AM'));
    expect(golds(view)).toEqual(['coach-request-until-p050']);
    expect(colors.graphite).not.toBe(gold[800]);
  });
});

describe('answers in bad moments', () => {
  it('a slow server: a tap on the next card is not sent and not kept; each request is answered once', async () => {
    let done: () => void = () => undefined;
    const quick = answer;
    answer = (id, what) => new Promise((ok) => { done = () => ok(quick(id, what)); });
    const view = await open();
    await fireEvent.press(view.getByLabelText("Confirm Nina's request"));
    await fireEvent.press(view.getByLabelText("Confirm Ben's request"));
    await settle();
    await act(async () => done());
    await waitFor(() => expect(view.getByTestId('coach-request-message')).toBeTruthy());
    await settle();
    expect(log.filter((l) => l.startsWith('POST'))).toHaveLength(1);
    expect(view.getByLabelText("Confirm Ben's request")).toBeTruthy();
  });
  it('the page is gone when the answer comes: nothing breaks and nothing is read out', async () => {
    let done: () => void = () => undefined;
    answer = () => new Promise((ok) => { done = () => ok({ ...NINA, status: 'scheduled' }); });
    const view = await open();
    await fireEvent.press(view.getByLabelText("Confirm Nina's request"));
    await settle();
    await cleanup();
    await act(async () => done());
    expect(say).not.toHaveBeenCalled();
  });
  it('a second try: the old reason stands until the new answer is in, then goes', async () => {
    answer = () => { throw coded(503, 'CALENDAR_BUSY'); };
    const view = await open();
    await fireEvent.press(view.getByLabelText("Confirm Ben's request"));
    await waitFor(() => expect(view.getByTestId('coach-request-message')).toBeTruthy());
    let done: () => void = () => undefined;
    answer = () => new Promise((ok) => { done = () => { server = [NINA, ELENA]; ok({ ...BEN, status: 'scheduled' }); }; });
    await fireEvent.press(view.getByLabelText("Confirm Ben's request"));
    await settle();
    expect(card(view, 'r3').join('|')).toMatch(/calendar is busy/); // still there while the second is under way
    await act(async () => done());
    await waitFor(() => expect(view.getByTestId('coach-request-message').props.children).toMatch(/^Confirmed\. Strength session/));
    expect(say).toHaveBeenCalledTimes(2);
  });
  it('two requests of one client: the buttons of both sound the same', async () => {
    server = [NINA, row({ id: 'r9', client_id: NINA.client_id, title: 'Form review', start_at: on(15, 9), end_at: on(15, 9, 30) })];
    const view = await open();
    expect(view.getAllByLabelText("Confirm Nina's request")).toHaveLength(2);
  });
  it('the answer to one of two Ninas; the other one is only "Nina" then', async () => {
    server = [NINA, row({ id: 'r2', client_name: 'Nina Park', start_at: on(15, 9), end_at: on(15, 9, 30) })];
    const view = await open();
    expect(card(view, 'r2')[1]).toBe('Nina P. asks for a check-in call');
    await fireEvent.press(view.getByLabelText("Decline Nina O.'s request"));
    await waitFor(() => expect(view.queryByTestId('coach-request-r1')).toBeNull());
    expect(log.filter((l) => l.startsWith('POST'))).toEqual([`POST ${JSON.stringify(['/scheduling/sessions/r1/decline', { expected_start_at: NINA.start_at }])}`]);
    expect(card(view, 'r2')[1]).toBe('Nina asks for a check-in call');
  });
  it('a field left out: every line that is left is true and whole', async () => {
    for (const gone of ['start_at', 'end_at', 'title', 'client_id', 'created_at', 'updated_at', 'request_expires_at', 'client_name', 'moved_from_start_at', 'last_moved_at', 'moved_by_role'] as const) {
      const { [gone]: _out, ...rest } = ELENA;
      server = [rest as CoachingSession];
      const view = await open();
      expect([gone, JSON.stringify(view.toJSON()).match(/Invalid|NaN|undefined|null null/)]).toEqual([gone, null]);
      await cleanup();
    }
  });
});

it('odd names of a kind', () => {
  const said = (title: string) => askedLine(row({ id: 'x', title }));
  expect([said('Personal training'), said('A first call'), said('My plan review'), said('Utility session'), said('Honest talk'), said('X-ray review'), said('\u00C9lan session'), said('Body check \u{1F4AA}')]).toEqual([
    'asks for a personal training', 'asks for an a first call', 'asks for a my plan review', 'asks for an utility session', 'asks for a honest talk', 'asks for a x-ray review', 'asks for a \u00E9lan session', 'asks for a body check \u{1F4AA}']);
  const a = row({ id: 'a', client_id: undefined as never, client_name: 'Nina Ortiz' });
  const b = row({ id: 'b', client_id: undefined as never, client_name: 'Nina Park' });
  expect(clientName(a, [a, b])).toBe('Nina');
});
