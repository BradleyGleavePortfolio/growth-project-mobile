/**
 * COACH-REQUESTS-M: the requests on the real Calendar page, over a server that answers by status. Who asks for what,
 * until when, what each button sends, and each answer where its card stood. The phone's clock stands at Wed Oct 14, 9:41 AM.
 */
import React from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
// COACH-WEEK-M: a server without the coach's week, so the page is the lists.
jest.mock('../../../../hooks/useCoachCalendar', () => ({ calendarUnavailable: () => true, useCoachCalendar: () => ({ error: new Error('404') }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { listMySessions: jest.fn(), approveSession: jest.fn(), declineSession: jest.fn() },
}));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), success: jest.fn(), error: jest.fn(), selection: jest.fn() } }));

import { schedulingApi } from '../../../../api/schedulingApi';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { COACH_CODE_MESSAGES } from '../../../../calendar/schedulingErrors';
import { colors, gold, lightTokens } from '../../../../theme/tokens';
import { useUpcomingSessionsByStatus } from '../../../../hooks/useCalendar';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';
import { RequestsSection } from '../RequestsSection';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const haptic = HapticService as jest.Mocked<typeof HapticService>;
const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);

const on = (day: number, h: number, m = 0) => new Date(2026, 9, day, h, m).toISOString();
const row = (over: Partial<CoachingSession> & { id: string }): CoachingSession => ({
  coach_id: 'coach-1', client_id: `client-${over.id}`, session_type_id: 'st-1', status: 'requested', start_at: on(14, 15, 30), end_at: on(14, 16),
  title: 'Check-in call', coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null,
  calendar_provider: 'stub', calendar_event_id: null, approved_at: null, ended_at: null, end_reason: null,
  created_at: on(13, 14, 30), updated_at: on(13, 14, 30), request_expires_at: on(14, 14, 30), client_name: 'Nina Ortiz', ...over,
});
const NINA = row({ id: 'r1' });
const ELENA = row({ id: 'r2', client_name: 'Elena Park', title: 'Form review', start_at: on(16, 15), end_at: on(16, 15, 30), created_at: on(10, 8), request_expires_at: on(15, 9),
  moved_by_role: 'client', moved_from_start_at: on(15, 14), last_moved_at: on(13, 9) });
const BEN = row({ id: 'r3', client_name: 'Ben Hale', title: 'Strength session', start_at: on(19, 10), end_at: on(19, 11), created_at: on(12, 19, 5), request_expires_at: on(15, 19, 5) });
const coded = (status: number, code: string) => ({ response: { status, data: { code, message: 'server text' } } });

let server: CoachingSession[] = [];
let heard: Record<string, () => void> = {};
const navigation = { addListener: (event: string, run: () => void) => { heard[event] = run; return () => { delete heard[event]; }; } };
const clients: QueryClient[] = [];

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), advanceTimers: true });
  jest.clearAllMocks();
  heard = {};
  server = [NINA, ELENA, BEN];
  api.listMySessions.mockImplementation(async (_n, opts) => server.filter((r) => opts?.status?.includes(r.status) && !opts.scope));
  api.approveSession.mockImplementation(async (id) => { server = server.filter((r) => r.id !== id); return { ...NINA, id, status: 'scheduled' }; });
  api.declineSession.mockImplementation(async (id) => { server = server.filter((r) => r.id !== id); return { ...NINA, id, status: 'declined' }; });
});
afterEach(async () => {
  await cleanup();
  for (const client of clients.splice(0)) client.clear();
  jest.useRealTimers();
});

const open = async (node = <CoachBookingInboxScreen navigation={navigation} />) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  const view = await render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  await waitFor(() => expect(view.queryByLabelText('Loading')).toBeNull());
  return view;
};
type Screen = Awaited<ReturnType<typeof open>>;
type Node = { type?: unknown; props: Record<string, unknown>; children: (Node | string)[] };
const text = (node: Node | string): string => (typeof node === 'string' ? node : node.children.map(text).join(''));
/** Every line of words under a part, top to bottom, as the coach reads them; an icon is none. */
const lines = (node: unknown): string[] => {
  const n = node as Node | string;
  if (typeof n === 'string') return [];
  return n.type === 'Text' ? [text(n).replace(/\u00A0/g, ' ')].filter((words) => /\w/.test(words)) : n.children.flatMap(lines);
};
const card = (view: Screen, id: string) => lines(view.getByTestId(`coach-request-${id}`));
/** The page's lines from the head of the requests to the next head. */
const section = (view: Screen) => { const all = lines(view.getByTestId('coach-calendar')); return all.slice(all.indexOf('Pending requests'), all.indexOf('Upcoming sessions')); };
const colorOf = (node: { props: Record<string, unknown> }) => (StyleSheet.flatten(node.props.style as object) as { color?: string }).color;
const press = (view: Screen, label: string) => fireEvent.press(view.getByLabelText(label));
const reads = () => api.listMySessions.mock.calls.filter(([, o]) => o?.status?.includes('requested')).length;
const RULE = "A request you don't answer closes after 48 hours, or an hour before it starts, and the time opens again. Only your own clients can ask you for time.";
const CONFIRMED = (title: string, whose = "your client's") => `Confirmed. ${title} is now in your Calendar and in ${whose}.`;
const DECLINED = (who = 'Your client') => `Declined. ${who} sees the request as not accepted and can pick another time.`;
/** What the answers on the page say, from the top down. */
const answers = (view: Screen) => view.queryAllByTestId('coach-request-message').map((n) => n.props.children);

describe('what a card says', () => {
  it('who asks for what, when, how long and since when, until when; then the two buttons, and one sentence at the end', async () => {
    const view = await open();
    expect(section(view).slice(0, 3)).toEqual(['Pending requests', 'Refresh sessions', '3 waiting · the first closes at 2:30 PM']);
    expect(card(view, 'r1')).toEqual(['N', 'Nina asks for a check-in call', 'Today · 3:30 PM', '30 min · Asked yesterday, 2:30 PM', 'Answer by today, 2:30 PM', 'Decline', 'Confirm']);
    expect(card(view, 'r3')).toEqual(['B', 'Ben asks for a strength session', 'Mon Oct 19 · 10:00 AM', '60 min · Asked Mon, 7:05 PM', 'Answer by Thu, 7:05 PM', 'Decline', 'Confirm']);
    expect(section(view).slice(-1)).toEqual([RULE]);
  });

  it('a move says the old time, that it is not held, and what Decline does, before the tap', async () => {
    const view = await open();
    expect(card(view, 'r2')).toEqual(['E', 'Elena asks to move a form review', 'Fri Oct 16 · 3:00 PM', 'From Thu Oct 15 · 2:00 PM',
      'The earlier time is no longer held. Decline ends this session.', '30 min · Asked yesterday, 9:00 AM', 'Answer by Thu, 9:00 AM', 'Decline', 'Confirm move']);
    const right = StyleSheet.flatten(view.getByLabelText("Confirm Elena's request").props.style);
    expect([right.backgroundColor, right.borderColor]).toEqual(['transparent', lightTokens.accent]);
  });

  it('only the request that closes first has its line in gold; with another page none has, and the line says 50+', async () => {
    const view = await open();
    const until = (id: string) => colorOf(view.getByTestId(`coach-request-until-${id}`));
    expect(['r1', 'r2', 'r3'].map(until)).toEqual([gold[800], colors.graphite, colors.graphite]);
    await cleanup();
    server = Array.from({ length: 50 }, (_, i) => row({ id: `p${i}` }));
    const full = await open();
    expect(within(full.getByTestId('coach-calendar')).getByText('50+ waiting')).toBeTruthy();
    expect(full.getAllByTestId(/^coach-request-until-/).filter((n) => colorOf(n) === gold[800])).toHaveLength(0);
  });

  it('without a name, or with an address in its place: "A client", a person in the round, "this request"', async () => {
    server = [row({ id: 'r1', client_name: null }), row({ id: 'r2', client_name: 'nina@example.com', start_at: on(15, 9) })];
    const view = await open();
    for (const id of ['r1', 'r2']) expect(card(view, id)).toContain('A client asks for a check-in call');
    expect(view.getAllByLabelText('Confirm this request')).toHaveLength(2);
    expect(view.getAllByLabelText('Decline this request')).toHaveLength(2);
    expect(JSON.stringify(view.toJSON())).not.toContain('example.com');
  });

  it('two clients called Nina are told apart, on the card and on its buttons', async () => {
    server = [NINA, row({ id: 'r2', client_name: 'Nina Park', start_at: on(15, 9) })];
    const view = await open();
    expect(card(view, 'r1')).toContain('Nina O. asks for a check-in call');
    expect(view.getByLabelText("Decline Nina P.'s request")).toBeTruthy();
    await press(view, "Confirm Nina O.'s request");
    await waitFor(() => expect(answers(view)).toEqual([CONFIRMED('Check-in call', "Nina O.'s")]));
    expect(card(view, 'r2')).toContain('Nina P. asks for a check-in call'); // told apart as long as both stand on the page
  });

  it('two requests of one client: a screen reader hears the day and time on their buttons, a request alone has none', async () => {
    server = [NINA, row({ id: 'r2', client_id: NINA.client_id, start_at: on(19, 10) }), BEN];
    const view = await open();
    const labels = view.getAllByRole('button').map((b) => String(b.props.accessibilityLabel).replace(/\u00A0/g, ' ')).filter((l) => l.startsWith('Confirm'));
    expect(labels).toEqual(["Confirm Nina's request, Today, 3:30 PM", "Confirm Nina's request, Mon Oct 19, 10:00 AM", "Confirm Ben's request"]);
  });

  it('a move without the time it was asked at leaves out since when', async () => {
    server = [{ ...ELENA, last_moved_at: null }];
    expect(card(await open(), 'r2')).toEqual(expect.arrayContaining(['From Thu Oct 15 · 2:00 PM', '30 min', 'Answer by Thu, 9:00 AM']));
  });

  it('an older answer without the new fields gives a card without those lines, and nothing broken', async () => {
    server = [row({ id: 'r1', created_at: '', updated_at: '', request_expires_at: undefined, client_name: undefined, end_at: '' })];
    const view = await open();
    expect(card(view, 'r1')).toEqual(['A client asks for a check-in call', 'Today · 3:30 PM', 'Decline', 'Confirm']);
    expect(section(view)).toContain('1 waiting');
    expect(JSON.stringify(view.toJSON())).not.toMatch(/Invalid|NaN|undefined/);
  });
});

describe('the answer', () => {
  it('stands where the card stood until the page is left, once for a screen reader, and names the client; the next visit lists open requests only', async () => {
    const view = await open();
    await press(view, "Confirm Ben's request");
    await waitFor(() => expect(answers(view)).toEqual([CONFIRMED('Strength session', "Ben's")]));
    expect(api.approveSession.mock.calls).toEqual([['r3', { expected_start_at: BEN.start_at }]]);
    expect(section(view).slice(-3)).toEqual(['B', CONFIRMED('Strength session', "Ben's"), RULE]); // the third card's place
    expect(section(view)[2]).toBe('2 waiting · the first closes at 2:30 PM');
    expect(say.mock.calls).toEqual([[CONFIRMED('Strength session', "Ben's"), { queue: true }]]);
    expect([haptic.softImpact, haptic.success, haptic.error].map((f) => f.mock.calls.length)).toEqual([1, 1, 0]);

    await press(view, "Decline Nina's request");
    await waitFor(() => expect(answers(view)).toEqual([DECLINED('Nina'), CONFIRMED('Strength session', "Ben's")])); // each in its own card's place
    expect(api.declineSession.mock.calls).toEqual([['r1', { expected_start_at: NINA.start_at }]]);
    expect(section(view).slice(3, 5)).toEqual(['N', DECLINED('Nina')]); // the first card's place
    expect([say.mock.calls.length, haptic.softImpact.mock.calls.length, haptic.success.mock.calls.length]).toEqual([2, 1, 2]);

    await act(async () => heard.blur());
    await act(async () => heard.focus());
    expect(answers(view)).toEqual([]);
    expect(view.getAllByTestId(/^coach-request-r\d$/).map((n) => n.props.testID)).toEqual(['coach-request-r2']);
  });

  it('without a name it says "your client"', async () => {
    server = [row({ id: 'r1', client_name: null }), row({ id: 'r2', client_name: null, start_at: on(15, 9) })];
    const view = await open();
    await fireEvent.press(view.getAllByLabelText('Confirm this request')[0]);
    await waitFor(() => expect(answers(view)).toEqual([CONFIRMED('Check-in call')]));
    await press(view, 'Decline this request');
    await waitFor(() => expect(answers(view)).toEqual([CONFIRMED('Check-in call'), DECLINED()]));
  });

  it('the last card answered: the sentence and "No pending requests."', async () => {
    server = [ELENA];
    const view = await open();
    await press(view, "Confirm Elena's request");
    await waitFor(() => expect(section(view)).toEqual(['Pending requests', 'Refresh sessions', 'E', CONFIRMED('Form review', "Elena's"), 'No pending requests.']));
    expect(haptic.softImpact).toHaveBeenCalledTimes(1);
    const line = view.getByTestId('coach-requests-line'); // it keeps its room, and a screen reader passes it by
    expect([line.props.children, line.props.accessible]).toEqual([' ', false]);
  });

  it('a list read before the answer does not bring the card back; the client asking again does', async () => {
    server = [NINA, BEN];
    api.approveSession.mockResolvedValue({ ...NINA, status: 'scheduled' }); // the list still has it
    const view = await open();
    const before = reads();
    await press(view, "Confirm Nina's request");
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    await waitFor(() => expect(section(view)).toContain(CONFIRMED('Check-in call', "Nina's")));
    expect(view.queryByTestId('coach-request-r1')).toBeNull();
    server = [{ ...NINA, updated_at: on(14, 9, 42), start_at: on(16, 9), end_at: on(16, 9, 30), moved_by_role: 'client', moved_from_start_at: NINA.start_at, last_moved_at: on(14, 9, 42) }, BEN];
    await press(view, 'Refresh sessions');
    await waitFor(() => expect(card(view, 'r1')).toContain('Nina asks to move a check-in call'));
    expect(view.queryByTestId('coach-request-message')).toBeNull();
    server = [BEN]; // and takes that back: the old "Confirmed" is not true any more
    await press(view, 'Refresh sessions');
    await waitFor(() => expect(answers(view)).toEqual(["Nina's request is no longer open."]));
  });

  it('one press at a time: while an answer is under way its own buttons are off, and no other press is sent', async () => {
    let done: (s: CoachingSession) => void = () => undefined;
    api.approveSession.mockImplementation(() => new Promise((resolve) => { done = resolve; }));
    const view = await open();
    const off = (label: string) => (view.getByLabelText(label).props.accessibilityState as { disabled: boolean }).disabled;
    await press(view, "Confirm Nina's request");
    await waitFor(() => expect([off("Decline Nina's request"), off("Confirm Nina's request"), off("Confirm Ben's request")]).toEqual([true, true, false]));
    await press(view, "Confirm Ben's request");
    await press(view, "Decline Ben's request");
    await act(async () => done({ ...NINA, status: 'scheduled' }));
    await waitFor(() => expect(view.getByTestId('coach-request-message')).toBeTruthy());
    expect([api.approveSession.mock.calls.length, api.declineSession.mock.calls.length]).toEqual([1, 0]);
    await press(view, "Confirm Ben's request");
    await waitFor(() => expect(api.approveSession).toHaveBeenLastCalledWith('r3', { expected_start_at: BEN.start_at }));
  });

  it('Decline turns its own card off as well while it is under way', async () => {
    api.declineSession.mockImplementation(() => new Promise(() => undefined));
    const view = await open();
    await press(view, "Decline Nina's request");
    await waitFor(() => expect(["Decline Nina's request", "Confirm Nina's request", "Confirm Ben's request"].map((l) => (view.getByLabelText(l).props.accessibilityState as { disabled: boolean }).disabled)).toEqual([true, true, false]));
  });

  it('a refusal stands in its card above the buttons, and the requests are read again: the new time is on the card', async () => {
    api.approveSession.mockRejectedValue(coded(409, 'SESSION_MOVED'));
    const view = await open();
    const before = reads();
    server = [ELENA, { ...NINA, start_at: on(17, 9), end_at: on(17, 9, 30), updated_at: on(14, 9, 40) }, BEN];
    await press(view, "Confirm Nina's request");
    await waitFor(() => expect(card(view, 'r1')).toContain('Sat Oct 17 · 9:00 AM'));
    expect(card(view, 'r1').slice(-3)).toEqual([COACH_CODE_MESSAGES.SESSION_MOVED, 'Decline', 'Confirm']);
    expect(within(view.getByTestId('coach-request-r1')).getByTestId('coach-request-message')).toBeTruthy();
    expect(api.approveSession).toHaveBeenCalledWith('r1', { expected_start_at: NINA.start_at });
    expect(reads()).toBeGreaterThan(before);
    expect(say.mock.calls).toEqual([[COACH_CODE_MESSAGES.SESSION_MOVED, { queue: true }]]);
    expect([haptic.success, haptic.error].map((f) => f.mock.calls.length)).toEqual([0, 1]);
  });

  it('a refused request keeps its place, whatever its new time, and its reason while others are answered; the next visit has the order of the server', async () => {
    api.approveSession.mockRejectedValueOnce(coded(409, 'SESSION_MOVED'));
    const view = await open();
    const order = () => view.getAllByTestId(/^coach-request-r\d$/).map((n) => n.props.testID);
    server = [ELENA, BEN, { ...NINA, start_at: on(20, 9), end_at: on(20, 9, 30), updated_at: on(14, 9, 40) }];
    await press(view, "Confirm Nina's request");
    await waitFor(() => expect(card(view, 'r1')).toContain('Tue Oct 20 · 9:00 AM'));
    expect(order()).toEqual(['coach-request-r1', 'coach-request-r2', 'coach-request-r3']);
    await press(view, "Decline Elena's request");
    await waitFor(() => expect(answers(view)).toEqual([COACH_CODE_MESSAGES.SESSION_MOVED, DECLINED('Elena')]));
    await act(async () => heard.blur());
    await act(async () => heard.focus());
    expect(order()).toEqual(['coach-request-r3', 'coach-request-r1']);
  });

  it('refused because it had closed: the card goes with the next read, the reason stays in its place and says whose it was', async () => {
    server = [NINA, ELENA, BEN];
    api.declineSession.mockImplementation(async () => { server = [NINA, BEN]; throw coded(409, 'SESSION_STATE_CHANGED'); });
    const view = await open();
    await press(view, "Decline Elena's request");
    await waitFor(() => expect(view.queryByTestId('coach-request-r2')).toBeNull());
    const all = section(view);
    expect(all.slice(all.indexOf('E'), all.indexOf('B'))).toEqual(['E', `Elena: ${COACH_CODE_MESSAGES.SESSION_STATE_CHANGED}`]);
  });

  it('no connection: the reason stands in the card, nothing is lost, and the button works again', async () => {
    const view = await open();
    const list = api.listMySessions.getMockImplementation()!;
    const approve = api.approveSession.getMockImplementation()!;
    api.listMySessions.mockRejectedValue(new Error('Network Error'));
    api.approveSession.mockRejectedValue(new Error('Network Error'));
    await press(view, "Confirm Ben's request");
    await waitFor(() => expect(view.getByTestId('coach-requests-error')).toBeTruthy());
    expect(within(view.getByTestId('coach-request-r3')).getByTestId('coach-request-message')).toBeTruthy();
    for (const id of ['r1', 'r2', 'r3']) expect(view.getByTestId(`coach-request-${id}`)).toBeTruthy();
    api.listMySessions.mockImplementation(list);
    api.approveSession.mockImplementation(approve);
    await press(view, "Confirm Ben's request");
    await waitFor(() => expect(section(view)).toContain(CONFIRMED('Strength session', "Ben's")));
    await waitFor(() => expect(view.queryByTestId('coach-requests-error')).toBeNull());
  });
});

const pass = (minutes: number) => act(async () => { jest.setSystemTime(Date.now() + minutes * 60_000 - 30_000); jest.advanceTimersByTime(30_000); });

it('a later read that fails keeps the requests, and the reason stands under them, also after "Refresh sessions": no card moves, then or when a read works again', async () => {
  const view = await open();
  const list = api.listMySessions.getMockImplementation()!;
  api.listMySessions.mockRejectedValue(new Error('Network Error'));
  const place = () => { const all = lines(view.getByTestId('coach-calendar')); return ['Try again', 'Pending requests', RULE].sort((a, b) => all.indexOf(a) - all.indexOf(b)); };
  await press(view, 'Refresh sessions');
  await waitFor(() => expect(view.getByTestId('coach-requests-error')).toBeTruthy());
  expect(place()).toEqual(['Pending requests', RULE, 'Try again']);
  expect(section(view)[2].trimEnd()).toBe('Not refreshed · see why below'); // in sight, also where the reason is under the edge of the screen
  expect(view.getByTestId('coach-request-r3')).toBeTruthy();
  api.listMySessions.mockImplementation(list);
  await fireEvent.press(within(view.getByTestId('coach-requests-error')).getByText('Try again'));
  await waitFor(() => expect(view.queryByTestId('coach-requests-error')).toBeNull());
  expect(section(view)[2]).toBe('3 waiting · the first closes at 2:30 PM');
  api.listMySessions.mockRejectedValue(new Error('Network Error'));
  await pass(1); // the page's own read every 30 seconds
  await waitFor(() => expect(view.getByTestId('coach-requests-error')).toBeTruthy());
  expect(place()).toEqual(['Pending requests', RULE, 'Try again']);
});

describe('while the page stands open, and when it is left', () => {
  const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  /** The server has the answer at once and the request is off its list; the phone hears of it after five seconds. */
  const slowAnswer = (ok = true) => async (id: string) => {
    server = server.filter((r) => r.id !== id);
    await new Promise((done) => setTimeout(done, 5000));
    if (!ok) throw coded(409, 'SESSION_STATE_CHANGED');
    return { ...NINA, id, status: 'scheduled' as const };
  };
  const off = (view: Screen, label: string) => (view.getByLabelText(label).props.accessibilityState as { disabled: boolean }).disabled;

  it.each([['three requests', () => [NINA, ELENA, BEN]], ['more than one page of them', () => [NINA, ...Array.from({ length: 49 }, (_, i) => row({ id: `p${i}`, client_name: `Asker${i} Hale`, start_at: on(20, 9) }))]]] as const)(
    '%s: a read while an answer is under way does not say that the request is closed, and its card stays, its buttons off', async (_name, rows) => {
      server = rows();
      api.approveSession.mockImplementation(slowAnswer());
      const view = await open();
      await press(view, "Confirm Nina's request");
      if (server.length > 40) server = [...server, row({ id: 'p49', client_name: 'Last Hale', start_at: on(21, 9) })]; // still another page
      await press(view, 'Refresh sessions');
      await wait(300);
      expect(answers(view)).toEqual([]);
      expect([off(view, "Confirm Nina's request"), off(view, "Decline Nina's request")]).toEqual([true, true]);
      await wait(5000);
      expect(answers(view)).toEqual([CONFIRMED('Check-in call', "Nina's")]);
    });

  it('answered before the first read is over: the card stays until the answer is there', async () => {
    api.approveSession.mockImplementation(slowAnswer());
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    clients.push(client);
    client.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'requested'], { pages: [[NINA, ELENA, BEN]], pageParams: [null] });
    client.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'scheduled,pending_provider'], { pages: [[]], pageParams: [null] });
    const lists = api.listMySessions.getMockImplementation()!;
    api.listMySessions.mockImplementation(async (n, o) => { await new Promise((done) => setTimeout(done, 300)); return lists(n, o); });
    const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
    await press(view, "Confirm Nina's request");
    await wait(1000);
    expect(off(view, "Confirm Nina's request")).toBe(true);
    await wait(5000);
    expect(answers(view)).toEqual([CONFIRMED('Check-in call', "Nina's")]);
  });

  it('the first visit after a start of the app, over the list the phone kept: what closed meanwhile just goes', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    clients.push(client);
    client.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'requested'], { pages: [[NINA, ELENA, BEN]], pageParams: [null] });
    client.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'scheduled,pending_provider'], { pages: [[]], pageParams: [null] });
    server = [BEN];
    const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
    await wait(1000);
    expect(view.getAllByTestId(/^coach-request-r\d$/).map((n) => n.props.testID)).toEqual(['coach-request-r3']);
    expect(answers(view)).toEqual([]);
  });

  describe('the sessions coming up were never read', () => {
    const agendaFails = async () => {
      const lists = api.listMySessions.getMockImplementation()!;
      api.listMySessions.mockImplementation(async (n, o) => {
        await new Promise((done) => setTimeout(done, 80));
        if (o?.status?.includes('scheduled') && !o.scope) throw new Error('Network Error');
        return lists(n, o);
      });
      const view = await open();
      await waitFor(() => expect(view.getByTestId('coach-agenda-error')).toBeTruthy());
      return view;
    };

    it('Confirm is answered in words, and they stay', async () => {
      const view = await agendaFails();
      await press(view, "Confirm Nina's request");
      await wait(3000);
      expect(answers(view)).toEqual([CONFIRMED('Check-in call', "Nina's")]);
      expect(view.getByLabelText("Confirm Elena's request")).toBeTruthy();
    });

    it('a refusal says why, and that stays', async () => {
      api.approveSession.mockRejectedValue(coded(409, 'CALENDAR_BUSY'));
      const view = await agendaFails();
      await press(view, "Confirm Nina's request");
      await wait(3000);
      expect(answers(view)).toEqual([COACH_CODE_MESSAGES.CALENDAR_BUSY]);
    });

    it('while they are read again their place says so, not "No confirmed sessions coming up."', async () => {
      const view = await agendaFails();
      api.listMySessions.mockImplementation(() => new Promise(() => undefined));
      await press(view, 'Refresh sessions');
      await waitFor(() => expect(view.queryByTestId('coach-agenda-error')).toBeNull());
      expect([view.queryAllByText('No confirmed sessions coming up.').length, view.queryAllByLabelText('Loading').length]).toEqual([0, 1]);
      expect(view.getByTestId('coach-request-r1')).toBeTruthy();
    });
  });

  it('a request that closes says when, and its two buttons go; it does not count as waiting', async () => {
    server = [NINA, BEN];
    api.listMySessions.mockImplementation(async (_n, opts) => (opts?.status?.includes('requested') ? [NINA, BEN] : []));
    const view = await open();
    await pass(4 * 60); // 1:41 PM
    expect(view.getByLabelText("Confirm Nina's request")).toBeTruthy();
    await pass(50); // 2:31 PM
    expect(card(view, 'r1').slice(-2)).toEqual(['30 min · Asked yesterday, 2:30 PM', 'This request closed at 2:30 PM.']);
    expect(view.queryByLabelText("Confirm Nina's request")).toBeNull();
    expect(section(view)[2]).toBe('1 waiting · closes Thu at 7:05 PM');
    expect(colorOf(view.getByTestId('coach-request-until-r3'))).toBe(gold[800]);
  });

  it('the clock alone closes it, without a read; after a refusal the reason stays and the buttons go all the same', async () => {
    const still = { data: { pages: [[NINA]] }, isError: false, isFetching: false, isFetchedAfterMount: true, hasNextPage: false } as unknown as ReturnType<typeof useUpcomingSessionsByStatus>;
    api.approveSession.mockRejectedValue(coded(409, 'CALENDAR_BUSY'));
    const view = await open(<RequestsSection requests={still} onRefresh={() => undefined} heading />);
    await press(view, "Confirm Nina's request");
    await waitFor(() => expect(card(view, 'r1').slice(-3)).toEqual([COACH_CODE_MESSAGES.CALENDAR_BUSY, 'Decline', 'Confirm']));
    await pass(290); // 2:31 PM
    expect(card(view, 'r1').slice(-2)).toEqual(['This request closed at 2:30 PM.', COACH_CODE_MESSAGES.CALENDAR_BUSY]);
  });

  it('out of view the clock stands still and the last answer is let go; back in view it has the time and reads again', async () => {
    const view = await open();
    await press(view, "Decline Elena's request");
    await waitFor(() => expect(view.getByTestId('coach-request-message')).toBeTruthy());
    await act(async () => heard.blur());
    expect(view.queryByTestId('coach-request-message')).toBeNull();
    await pass(5 * 60);
    expect(card(view, 'r1')).toContain('Answer by today, 2:30 PM');
    const before = reads();
    await act(async () => heard.focus());
    expect(card(view, 'r1')).toContain('This request closed at 2:30 PM.');
    await waitFor(() => expect(reads()).toBe(before + 1));
  });

  it('a request that a read takes away keeps its place and says so, by name; it does not wait any more, and the next visit has none of it', async () => {
    const view = await open();
    server = [NINA, BEN]; // Elena took it back
    await press(view, 'Refresh sessions');
    await waitFor(() => expect(view.queryByTestId('coach-request-r2')).toBeNull());
    const all = section(view);
    expect(all.slice(all.indexOf('E'), all.indexOf('B'))).toEqual(['E', "Elena's request is no longer open."]);
    expect(all[2]).toBe('2 waiting · the first closes at 2:30 PM');
    server = [BEN]; // closed while the coach was away
    await act(async () => heard.blur());
    await act(async () => heard.focus());
    await waitFor(() => expect(view.queryByTestId('coach-request-r1')).toBeNull());
    expect(answers(view)).toEqual([]);
  });

  it('with another page a request that leaves the list may only have moved on to it: nothing is said of it', async () => {
    const page = Array.from({ length: 51 }, (_, i) => row({ id: `p${10 + i}` }));
    server = page.slice(0, 50);
    const view = await open();
    server = page.slice(1);
    await press(view, 'Refresh sessions');
    await waitFor(() => expect(view.queryByTestId('coach-request-p10')).toBeNull());
    expect(answers(view)).toEqual([]);
  });

  it('the first look does not read the lists a second time', async () => {
    const view = await open();
    const before = reads();
    await act(async () => heard.focus());
    expect([view.queryByText('Pending requests') !== null, reads()]).toEqual([true, before]);
  });

  it('left with an answer under way: it is there when the coach comes back', async () => {
    let refuse: (e: unknown) => void = () => undefined;
    api.declineSession.mockImplementation(() => new Promise((_ok, no) => { refuse = no; }));
    const view = await open();
    await press(view, "Decline Ben's request");
    await act(async () => heard.blur());
    await act(async () => refuse(coded(409, 'CALENDAR_BUSY')));
    await act(async () => heard.focus());
    expect(within(view.getByTestId('coach-request-r3')).getByText(COACH_CODE_MESSAGES.CALENDAR_BUSY)).toBeTruthy();
  });

  it('"No pending requests." only after a finished read: a list the phone kept from before is no answer', async () => {
    let answer: (rows: CoachingSession[]) => void = () => undefined;
    api.listMySessions.mockImplementation((_n, opts) => (opts?.status?.includes('requested') ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve([])));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    clients.push(client);
    client.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'requested'], { pages: [[]], pageParams: [null] });
    const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
    await waitFor(() => expect(view.getByText('Pending requests')).toBeTruthy());
    expect(view.queryByText('No pending requests.')).toBeNull();
    await act(async () => answer([]));
    await waitFor(() => expect(view.getByText('No pending requests.')).toBeTruthy());
    expect(view.queryByTestId('coach-requests-rule')).toBeNull();
  });
});

describe('the answer stays in sight', () => {
  /** The page at 375 by 667, dragged to `y`, with three cards of 260 pt; `words`: where the answer stands on the page. */
  const page = async (y: number, words: number) => {
    server = [...server, { ...BEN, id: 's1', status: 'scheduled' }];
    const view = await open();
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
    const lay = (id: string, layout: object) => fireEvent(view.getByTestId(id), 'layout', { nativeEvent: { layout } });
    const scroll = (at: number) => fireEvent.scroll(view.getByTestId('coach-calendar'), { nativeEvent: { contentOffset: { x: 0, y: at } } });
    const drag = async (at: number) => { await fireEvent(view.getByTestId('coach-calendar'), 'scrollBeginDrag'); await scroll(at); };
    await lay('coach-calendar', { x: 0, y: 0, width: 375, height: 520 });
    for (const [i, id] of ['r1', 'r2', 'r3'].entries()) await lay(`coach-request-${id}`, { x: 0, y: i * 272, width: 327, height: 260 });
    await drag(y);
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_to, done) => done(0, words, 255, 60));
    return { view, scroll, drag, to: () => to.mock.calls.map(([o]) => o) };
  };
  afterEach(() => { jest.spyOn(View.prototype, 'measureLayout').mockRestore(); });

  it('the card keeps its height, so nothing under it moves; an answer in sight does not move the page', async () => {
    const { view, to } = await page(500, 700);
    await press(view, "Confirm Ben's request");
    const words = await waitFor(() => view.getByTestId('coach-request-message'));
    const least = (node: typeof words.parent) => (StyleSheet.flatten(node?.props.style as object) as { minHeight?: number } | undefined)?.minHeight;
    let box = words.parent;
    while (box && least(box) === undefined) box = box.parent;
    expect(least(box)).toBe(260);
    expect(to()).toEqual([]);
  });

  it.each([
    ['under the lower edge', 500, 1000, { y: 1000 + 60 + 24 - 520, animated: true }],
    ['over the upper edge', 900, 700, { y: 700 - 24, animated: true }],
  ])('an answer %s is brought in whole', async (_name, y, words, brought) => {
    const { view, to } = await page(y, words);
    await press(view, "Confirm Ben's request");
    await waitFor(() => expect(to()).toEqual([brought]));
  });

  it('a refusal that gets its new time while it is being brought in is brought in again', async () => {
    api.approveSession.mockRejectedValue(coded(409, 'SESSION_MOVED'));
    const { view, scroll, to } = await page(500, 1000);
    await press(view, "Confirm Ben's request");
    await waitFor(() => expect(to()).toHaveLength(1));
    await scroll(530); // half way, by itself
    server = [NINA, ELENA, { ...BEN, start_at: on(20, 10), end_at: on(20, 11), updated_at: on(14, 9, 40) }];
    await press(view, 'Refresh sessions');
    await waitFor(() => expect(card(view, 'r3')).toContain('Tue Oct 20 · 10:00 AM'));
    expect(to()).toHaveLength(2);
  });

  it.each([
    ['has dragged the page back up', 500, 1000, (p: Awaited<ReturnType<typeof page>>) => p.drag(100)],
    ['has dragged the page on', 500, 700, (p: Awaited<ReturnType<typeof page>>) => p.drag(900)],
    ['types into a call link', 500, 1000, (p: Awaited<ReturnType<typeof page>>) => fireEvent(p.view.getByTestId('coach-call-link-s1'), 'focus')],
  ])('the coach %s before the answer comes: the page is not pulled back to it', async (_name, y, words, moveOn) => {
    let done: (s: CoachingSession) => void = () => undefined;
    api.approveSession.mockImplementation(() => new Promise((resolve) => { done = resolve; }));
    const p = await page(y, words);
    await press(p.view, "Confirm Ben's request");
    await moveOn(p);
    await act(async () => done({ ...BEN, status: 'scheduled' }));
    await waitFor(() => expect(answers(p.view)).toEqual([CONFIRMED('Strength session', "Ben's")]));
    expect(p.to()).toEqual([]);
  });
});

it('behind a tab that says Requests: only "Refresh sessions" over the cards, no head and no line', async () => {
  function Tab() {
    const requests = useUpcomingSessionsByStatus(['requested']);
    return requests.data ? <View testID="coach-calendar"><RequestsSection requests={requests} onRefresh={() => undefined} heading={false} /></View> : null;
  }
  const view = await open(<Tab />);
  await waitFor(() => expect(lines(view.getByTestId('coach-calendar'))[0]).toBe('Refresh sessions'));
  expect(view.queryByText('Pending requests')).toBeNull();
  expect(view.queryByTestId('coach-requests-line')).toBeNull();
  expect(card(view, 'r1')).toContain('Nina asks for a check-in call');
});
