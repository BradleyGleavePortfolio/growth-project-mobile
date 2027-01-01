/**
 * COACH-WEEK-M (K5 Style C, C_week): the Calendar tab opens on the coach's week. What a coach would lose if it broke:
 * the door to the lists for a server without the route, every action of today in its new place, the words of the day,
 * another week, and the answer to a press where it was pressed.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, RefreshControl, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession, SessionType } from '../../../api/schedulingApi';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn() },
}));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: {
    getCoachCalendar: jest.fn(), listMySessions: jest.fn(), approveSession: jest.fn(), declineSession: jest.fn(), attachManualVideoLink: jest.fn(),
    cancelSession: jest.fn(), completeSession: jest.fn(), markNoShow: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { HapticService } from '../../../ui/haptics/haptics.service';
import CoachBookingInboxScreen from '../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const NOW = new Date(2026, 9, 14, 9, 41); // Wednesday
const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute);
const LINK = { video_url: 'https://meet.example.com/a', meeting_link_status: 'ready' as const };
const one = (id: string, name: string, kind: string, start: Date, minutes: number, over: Partial<CoachingSession> = {}): CoachingSession => ({
  id, client_id: `client-${name}`, coach_id: 'coach-1', status: 'scheduled', title: kind, session_type: { name: kind }, client_name: name,
  start_at: start.toISOString(), end_at: new Date(+start + minutes * 60_000).toISOString(), video_url: null, meeting_link_status: 'pending', ...over,
}) as CoachingSession;
/** The week of the drawing. */
const nina = one('nina', 'Nina Ortiz', 'Check-in call', at(14, 15, 30), 30, { status: 'requested', request_expires_at: at(14, 14, 30).toISOString() });
const elena = one('elena', 'Elena Cruz', 'Form review', at(16, 15), 30, {
  status: 'requested', request_expires_at: at(15, 9).toISOString(), moved_from_start_at: at(15, 14).toISOString(), moved_by_role: 'client' });
const ben = one('ben', 'Ben Ford', 'Strength session', at(19, 10), 60, { status: 'requested', request_expires_at: at(15, 19).toISOString() });
const drawn = () => [
  one('m1', 'Leo Park', 'Check-in call', at(12, 9), 30, { status: 'completed' }), one('m2', 'Ivy Stone', 'Check-in call', at(12, 11), 30, { status: 'completed' }),
  one('t1', 'Max Hill', 'Form review', at(13, 9), 30, { status: 'completed' }), one('t2', 'Leo Park', 'Check-in call', at(13, 15), 30, { status: 'no_show' }),
  one('ana', 'Ana Reyes', 'Check-in call', at(14, 9), 30, LINK), one('maya', 'Maya Lind', 'Form review', at(14, 10), 30, LINK),
  one('omar', 'Omar Said', 'Strength session', at(14, 13), 60), nina,
  one('ruth', 'Ruth Hall', 'Welcome call', at(15, 11), 30, LINK),
  one('jordan', 'Jordan Fox', 'Check-in call', at(16, 13), 30, { ...LINK, moved_from_start_at: at(15, 13).toISOString(), moved_by_role: 'coach' }), elena,
  one('kim', 'Kim West', 'Check-in call', at(16, 16), 30, LINK),
];
const old = (n: number) => Array.from({ length: n }, (_, i) => one(`old${i}`, 'Pat Moss', 'Check-in call', new Date(2026, 9, 9 - i, 9), 30, LINK));

const refusal = (status: number, code?: string) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: code ? { code } : {} } });
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
type Rows = CoachingSession[] | Error;
/** What the server holds; a test may change it between two reads. `weeks` by the day of the Monday asked for. */
const server: { weeks: (monday: Date) => Rows; requests: Rows; ended: Rows; confirmed: Rows; past: Rows } = { weeks: () => [], requests: [], ended: [], confirmed: [], past: [] };
const answer = <T,>(rows: Rows, as: (rows: CoachingSession[]) => T): Promise<T> => (rows instanceof Error ? Promise.reject(rows) : Promise.resolve(as(rows)));

const clients: QueryClient[] = [];
const newClient = () => { const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity }, mutations: { retry: false } } }); clients.push(qc); return qc; };
type Navigation = NonNullable<React.ComponentProps<typeof CoachBookingInboxScreen>['navigation']>;
/** The stack around the page: what it put at the left of the bar, and the bar's own ways to say "in view" and "left". */
const stack = (root = 'CoachBookingInbox') => {
  const heard: Record<string, (() => void)[]> = { focus: [], blur: [] };
  let put: (left: (() => React.ReactNode) | undefined) => void = () => undefined;
  const navigation: Navigation = {
    addListener: (event, on) => { heard[event].push(on); return () => { heard[event] = heard[event].filter((h) => h !== on); }; },
    setOptions: (options) => put(options.headerLeft), getState: () => ({ routes: [{ name: root }] }),
  };
  const Bar = () => {
    const [left, setLeft] = React.useState<(() => React.ReactNode) | undefined>();
    put = (next) => setLeft(() => next);
    return <View testID={root}>{left?.()}</View>;
  };
  const bar = () => within(screen.getByTestId(root));
  return {
    navigation, Bar, say: (event: 'focus' | 'blur') => act(async () => heard[event].forEach((h) => h())),
    labels: () => bar().queryAllByRole('button').map((x) => x.props.accessibilityLabel),
    tap: (label: string) => fireEvent.press(bar().getByLabelText(label)),
  };
};
const mount = async (s?: ReturnType<typeof stack>, qc = newClient()) => render(
  <QueryClientProvider client={qc}><CoachBookingInboxScreen navigation={s?.navigation} />{s ? <s.Bar /> : null}</QueryClientProvider>);
type Rendered = Awaited<ReturnType<typeof mount>>;
const hidden = { includeHiddenElements: true };
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const plain = (words: string) => words.replace(/\u00A0/g, ' ');
/** Every word on the page, as drawn, one string a text. */
const texts = (r: Rendered) => r.getAllByText(/./, hidden).map((t) => plain([t.props.children].flat(9).filter((c) => typeof c === 'string').join('')));
const labels = (r: Rendered, id: string) => within(r.getByTestId(id)).queryAllByLabelText(/./).map((n) => n.props.accessibilityLabel);
const ring = (r: Rendered) => r.getByTestId('calendar-ring').props.accessibilityLabel;
const opened = async (...args: Parameters<typeof mount>) => { const r = await mount(...args); await waitFor(() => expect(r.queryByLabelText('Loading your week')).toBeNull()); return r; };

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-1', role: 'coach', name: 'Sam Doe', email: 'sam@example.com' });
  Object.assign(server, { weeks: (monday: Date) => (monday.getDate() === 12 ? drawn() : []), requests: [nina, elena, ben], ended: [], confirmed: [], past: [] });
  api.getCoachCalendar.mockImplementation((from, to) => answer(server.weeks(new Date(from)), (sessions) => ({
    from, to, timezone: 'UTC', generated_at: new Date().toISOString(), min_notice_minutes: 5, booking_window_days: 120, sessions, stretches: [], full_days: [] })));
  api.getAvailability.mockResolvedValue([{ id: 'h1', coach_id: 'coach-1', day_of_week: 1, start_minute: 540, end_minute: 720, session_type_id: null, created_at: '', updated_at: '' }]);
  api.listSessionTypes.mockResolvedValue([{ id: 'type-1', coach_id: 'coach-1', name: 'Check-in call', duration_minutes: 30, archived_at: null } as SessionType]);
  api.listMySessions.mockImplementation((_limit, opts) => answer(
    opts?.scope === 'past' ? (opts.status ? server.ended : server.past) : opts?.status?.includes('requested') ? server.requests : server.confirmed, (rows) => rows));
});
afterEach(async () => { await cleanup(); for (const qc of clients.splice(0)) qc.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

describe('the door', () => {
  it.each([[404, 'a server without the route'], [403, 'an account that is not a coach']])('a %i (%s) gives the page of before, asked once and without a flash of loading later', async (status) => {
    server.weeks = () => refusal(status);
    const s = stack();
    const r = await mount(s);
    // While it asks: the green top of the week, not the lists.
    expect(r.getByRole('header', { name: 'Sam\u2019s week' })).toBeTruthy();
    expect(r.queryByText('Pending requests')).toBeNull();
    await waitFor(() => expect(r.getByRole('header', { name: 'Calendar' })).toBeTruthy());
    await waitFor(() => expect(r.getByLabelText("Confirm Elena's request")).toBeTruthy());
    for (const name of ['Pending requests', 'Upcoming sessions', 'Past sessions']) expect(r.getByRole('header', { name })).toBeTruthy();
    expect(s.labels()).toEqual([]);
    await s.say('blur');
    await s.say('focus');
    await wait(180_000);
    expect(r.queryByLabelText('Loading your week')).toBeNull();
    expect(r.getByRole('header', { name: 'Calendar' })).toBeTruthy();
    expect(api.getCoachCalendar).toHaveBeenCalledTimes(1);
  });

  it.each([[refusal(500), 'Your sessions are safe. Try again in a moment.'], [offline, 'Your sessions are safe. Check your connection and try again.']])(
    'another failure is said on a card, never as the old page or an empty week; Try again reads, and the card stays until it has', async (error, line) => {
      server.weeks = () => error;
      const r = await opened();
      const card = within(await r.findByTestId('calendar-failed'));
      expect([card.getByText('Your week didn\u2019t load.'), card.getByText(line)]).toHaveLength(2);
      expect(card.queryByText('Contact support')).toBeNull(); // no navigator, no dead button
      expect(r.queryByText(/no sessions/i)).toBeNull();
      expect(r.queryByTestId('calendar-ring')).toBeNull();
      // The requests stand on their own read.
      await fireEvent.press(r.getByTestId('calendar-tab-requests'));
      expect(await r.findByLabelText("Confirm Elena's request")).toBeTruthy();
      await fireEvent.press(r.getByTestId('calendar-tab-week'));
      let go: () => void = () => undefined;
      api.getCoachCalendar.mockImplementationOnce(() => new Promise((_, no) => { go = () => no(error); }));
      await fireEvent.press(r.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(r.getByRole('button', { name: 'Try again' }).props.accessibilityState.busy).toBe(true));
      expect(r.queryByLabelText('Loading your week')).toBeNull();
      server.weeks = () => drawn();
      await act(async () => go());
      expect(await r.findByTestId('calendar-today')).toBeTruthy();
    });

  it('a saved week without a connection stands, with its time and what waits', async () => {
    const qc = newClient();
    const first = await opened(undefined, qc);
    await first.unmount();
    await act(async () => jest.setSystemTime(at(14, 9, 50)));
    server.weeks = () => offline;
    const r = await opened(undefined, qc);
    expect(r.getByTestId('calendar-today')).toBeTruthy();
    await waitFor(() => expect(texts(r)).toContain('You\u2019re offline. This is your week as of 9:41 AM. Moves, cancels and answers wait until you\u2019re back online.'));
    // The clock still runs: nothing that depends on now was kept.
    expect(labels(r, 'calendar-today')).toContain('Up next, Form review with Maya, 10:00 AM, in 10 minutes, call link ready');
    await act(async () => jest.setSystemTime(new Date(2026, 9, 19, 8)));
    await wait(30_000);
    expect(r.queryByTestId('calendar-today')).toBeNull(); // Sunday's week is not this week on Monday
  });

  it('a saved week and a server without the route: the lists, not the saved week', async () => {
    const qc = newClient();
    const first = await opened(undefined, qc);
    await first.unmount();
    server.weeks = () => refusal(404);
    const r = await mount(undefined, qc);
    await waitFor(() => expect(r.getByRole('header', { name: 'Calendar' })).toBeTruthy());
    expect(await r.findByLabelText("Confirm Elena's request")).toBeTruthy();
    expect(r.queryByTestId('calendar-today')).toBeNull();
    await wait(180_000);
    expect(api.getCoachCalendar).toHaveBeenCalledTimes(2); // once saved, once refused
  });

  it('while it loads: the title and the dates at once, no number, and "Loading your week" once', async () => {
    api.getCoachCalendar.mockReturnValue(new Promise(() => undefined));
    const r = await mount();
    await waitFor(() => expect(r.getByRole('tab', { name: 'Requests 3' })).toBeTruthy());
    expect(texts(r).slice(0, 2)).toEqual(['Sam\u2019s week', 'Oct 12 to 18']);
    expect(r.getAllByLabelText('Loading your week')).toHaveLength(1);
    expect(r.getByTestId('calendar-day-5').props.accessibilityLabel).toBe('Fri 16');
    expect(texts(r).join()).not.toMatch(/no sessions|to come/);
  });
});

describe('the week as drawn', () => {
  it('the top: the name, the dates, the numbers, the ring and the seven days', async () => {
    const r = await opened();
    expect(texts(r).slice(0, 5)).toEqual(['Sam\u2019s week', 'Oct 12 to 18 \u00B7 10 sessions', '3 done \u00B7 1 to mark done \u00B7 1 missed', '5', 'to come']);
    expect(r.getAllByRole('header')[0].props.children).toBe('Sam\u2019s week');
    expect(ring(r)).toBe('This week: 10 sessions, 3 done, 1 to mark done, 1 missed, 5 to come');
    expect([1, 3, 5, 0].map((d) => r.getByTestId(`calendar-day-${d}`).props.accessibilityLabel)).toEqual([
      'Mon 12: 2 sessions', 'Wed 14: 3 sessions, 1 request', 'Fri 16: 2 sessions, 1 request', 'Sun 18: no sessions']);
    expect(r.getAllByRole('tab').map((t) => [t.props.accessibilityLabel, t.props.accessibilityState.selected])).toEqual([['Day', false], ['Week', true], ['Month', false], ['Requests 3', false]]);
  });

  it.each([[null, 'Your week'], ['sam@example.com', 'Your week']])('a coach named %p reads %p', async (name, title) => {
    (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-1', role: 'coach', name, email: 'sam@example.com' });
    const r = await opened();
    expect(r.getByRole('header', { name: title })).toBeTruthy();
  });

  it('today in order, the row before its Mark done; then who waits, then the rest of the week with each day once', async () => {
    const r = await opened();
    expect(texts(r)).toEqual(expect.arrayContaining(['Today \u00B7 Wednesday', '3 sessions \u00B7 1 request']));
    expect(labels(r, 'calendar-today')).toEqual([
      '9:00 AM, Ana, Check-in call, Ended 9:30', 'Mark Check-in call done', 'Up next, Form review with Maya, 10:00 AM, in 19 minutes, call link ready',
      '1:00 PM, Omar, Strength session, 60 min, no call link yet', '3:30 PM, Nina asks for a check-in call, Answer by 2:30 PM',
    ]);
    expect(r.getByTestId('calendar-waiting').props.accessibilityLabel).toBe('3 requests waiting. Nina\u2019s closes at 2:30 PM.');
    expect(labels(r, 'calendar-week-card')).toEqual([
      'Thu 15, 11:00 AM, Ruth, Welcome call', 'Fri 16, 1:00 PM, Jordan, Check-in call, Moved by you from Thu',
      'Fri 16, 3:00 PM, Elena asks to move a form review here', 'Fri 16, 4:00 PM, Kim, Check-in call',
    ]);
    const card = within(r.getByTestId('calendar-week-card'));
    expect([card.getAllByText('Thu 15', hidden), card.getAllByText('Fri 16', hidden)].map((d) => d.length)).toEqual([1, 1]);
    // No button lies inside another one.
    for (const button of r.getAllByRole('button')) expect(within(button).queryAllByRole('button')).toHaveLength(0);
    expect(r.queryByText('Past sessions')).toBeNull();
  });

  it('nothing today: a sentence; no request, no card; nothing left, no card', async () => {
    server.weeks = () => [one('m1', 'Leo Park', 'Check-in call', at(12, 9), 30, { status: 'completed' })];
    server.requests = [];
    const r = await opened();
    await waitFor(() => expect(r.getByRole('tab', { name: 'Requests' })).toBeTruthy());
    expect(r.getByText('No sessions today.')).toBeTruthy();
    expect([r.queryByTestId('calendar-waiting'), r.queryByTestId('calendar-week-card'), r.queryByText('Rest of the week')]).toEqual([null, null, null]);
    expect(ring(r)).toBe('This week: 1 session, 1 done');
    expect(texts(r).slice(3, 5)).toEqual(['1', 'done']);
  });

  it('45 sessions: the words carry the true numbers', async () => {
    server.weeks = () => Array.from({ length: 45 }, (_, i) => one(`s${i}`, `Client${i} Name`, 'Check-in call', at(12 + (i % 7), 8 + Math.floor(i / 7)), 30, i % 7 < 2 ? { status: 'completed' } : {}));
    const r = await opened();
    expect(ring(r)).toBe('This week: 45 sessions, 14 done, 2 to mark done, 29 to come');
  });

  it('requests that did not load are said in their place, with Try again, and the tab has no number', async () => {
    server.requests = refusal(500);
    const r = await opened();
    const error = within(await r.findByTestId('coach-requests-error'));
    expect(r.getByRole('tab', { name: 'Requests' })).toBeTruthy();
    server.requests = [nina];
    await fireEvent.press(error.getByText('Try again'));
    await waitFor(() => expect(r.getByTestId('calendar-waiting').props.accessibilityLabel).toBe('1 request waiting. Nina\u2019s closes at 2:30 PM.'));
  });

  it('the clock: a minute later it says so, out of view it rests, and coming back reads the week again', async () => {
    const s = stack();
    const r = await opened(s);
    const next = () => labels(r, 'calendar-today').find((l) => l.startsWith('Up next'));
    await wait(60_000);
    expect(next()).toBe('Up next, Form review with Maya, 10:00 AM, in 18 minutes, call link ready');
    await s.say('blur');
    await wait(120_000);
    expect(next()).toBe('Up next, Form review with Maya, 10:00 AM, in 18 minutes, call link ready');
    [api.getCoachCalendar, api.listMySessions].forEach((f) => (f as jest.Mock).mockClear());
    await s.say('focus');
    expect(next()).toBe('Up next, Form review with Maya, 10:00 AM, in 16 minutes, call link ready');
    expect([api.getCoachCalendar.mock.calls.length, api.listMySessions.mock.calls.length]).toEqual([1, 2]);
    await wait(16 * 60_000); // over the start of the session
    expect(labels(r, 'calendar-today')).toContain('10:00 AM, Maya, Form review, Until 10:30, call link ready');
  });

  it('pulling down reads everything again', async () => {
    const r = await opened();
    [api.getCoachCalendar, api.listMySessions].forEach((f) => (f as jest.Mock).mockClear());
    const pull = (r.getByTestId('coach-calendar').props.refreshControl as React.ReactElement<React.ComponentProps<typeof RefreshControl>>).props;
    await act(async () => { pull.onRefresh?.(); });
    expect([api.getCoachCalendar.mock.calls.length, api.listMySessions.mock.calls.length]).toEqual([1, 2]);
  });
});

describe('Mark done', () => {
  const done = (r: Rendered) => r.getByTestId('coach-complete-ana');
  it('sends today\'s call once, says so while it goes, and then row, numbers and ring follow, read aloud', async () => {
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    let finish: () => void = () => undefined;
    api.completeSession.mockImplementation((id) => new Promise((ok) => { finish = () => ok({ id } as CoachingSession); }));
    const r = await opened();
    await fireEvent.press(done(r));
    await fireEvent.press(done(r));
    expect(api.completeSession.mock.calls).toEqual([['ana', undefined]]);
    await waitFor(() => expect(done(r).props.accessibilityState).toEqual({ disabled: true, busy: true }));
    expect(HapticService.mediumImpact).toHaveBeenCalledTimes(1);
    api.getCoachCalendar.mockReturnValue(new Promise(() => undefined)); // the week is still on its way
    await act(async () => finish());
    await waitFor(() => expect(labels(r, 'calendar-today')[0]).toBe('9:00 AM, Ana, Check-in call, Done'));
    expect(r.queryByTestId('coach-complete-ana')).toBeNull();
    expect(ring(r)).toBe('This week: 10 sessions, 4 done, 1 missed, 5 to come');
    expect(aloud).toHaveBeenCalledWith('Marked done. Check-in call shows as completed in Calendar for Ana Reyes.');
    expect(HapticService.success).toHaveBeenCalledTimes(1);
  });

  it.each([[refusal(409, 'SESSION_NOT_ACTIVE'), 'This session has not started yet. Mark it done after it starts.'],
    [offline, 'The connection dropped before the app could mark the session done. Reconnect and refresh your schedule before trying again.']])(
    'a refusal, or a press without a connection, says why under the row, aloud, and the row keeps its button', async (error, line) => {
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    api.completeSession.mockRejectedValue(error);
    const r = await opened();
    await fireEvent.press(done(r));
    expect((await r.findByTestId('calendar-refused')).props.children).toBe(line);
    expect(aloud.mock.calls).toEqual([[line]]);
    expect(done(r).props.accessibilityState.disabled).toBe(false);
    expect([HapticService.error, HapticService.success].map((f) => (f as jest.Mock).mock.calls.length)).toEqual([1, 0]);
  });

  it('two quickly after each other are both sent and both stand', async () => {
    server.weeks = () => [...drawn(), one('eve', 'Eve Long', 'Form review', at(14, 8), 30, LINK)];
    api.completeSession.mockImplementation(async (id) => ({ id }) as CoachingSession);
    const r = await opened();
    api.getCoachCalendar.mockReturnValue(new Promise(() => undefined));
    await fireEvent.press(r.getByTestId('coach-complete-eve'));
    await fireEvent.press(done(r));
    await waitFor(() => expect(labels(r, 'calendar-today').slice(0, 2)).toEqual(['8:00 AM, Eve, Form review, Done', '9:00 AM, Ana, Check-in call, Done']));
    expect(api.completeSession.mock.calls.map(([id]) => id)).toEqual(['eve', 'ana']);
  });

  it('an answer of the week that was already on its way does not take the mark back', async () => {
    api.completeSession.mockImplementation(async (id) => ({ id }) as CoachingSession);
    const s = stack();
    const r = await opened(s);
    let old: () => void = () => undefined;
    api.getCoachCalendar.mockImplementationOnce((from, to) => new Promise((ok) => { old = () => ok({ from, to, sessions: drawn() } as never); }));
    await s.say('focus');
    api.getCoachCalendar.mockReturnValue(new Promise(() => undefined));
    await fireEvent.press(done(r));
    await waitFor(() => expect(labels(r, 'calendar-today')[0]).toMatch(/, Done$/));
    await act(async () => old());
    expect(labels(r, 'calendar-today')[0]).toMatch(/, Done$/);
  });

  it('a session whose link is still being made offers neither outcome after its end', async () => {
    server.weeks = () => [one('ana', 'Ana Reyes', 'Check-in call', at(14, 9), 30, { status: 'pending_provider' })];
    const r = await opened();
    expect(labels(r, 'calendar-today')).toEqual(['9:00 AM, Ana, Check-in call, Ended 9:30']);
    expect(within(r.getByTestId('calendar-today')).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('an answer is heard at the page and kept by session', () => {
  const DROPPED = (what: string) => `The connection dropped before the app could ${what}. Reconnect and refresh your schedule before trying again.`;
  /** A call that is on its way until the test ends it. */
  const under = (call: unknown) => { const end = { ok: () => {}, no: () => {} }; (call as jest.Mock).mockImplementation((id: string) => new Promise((ok, no) => { end.ok = () => ok({ id }); end.no = () => no(offline); })); return end; };
  const confirmAll = () => jest.spyOn(Alert, 'alert').mockImplementation((_title, _words, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
  const row = (r: Rendered, id: string) => r.getByTestId(`calendar-row-${id}`);
  const refused = (r: Rendered) => r.queryAllByTestId('calendar-refused').map((n) => n.props.children);
  const off = (r: Rendered, id: string) => r.getByTestId(id).props.accessibilityState.disabled;
  const past = () => one('old0', 'Pat Moss', 'Check-in call', new Date(2026, 9, 9, 9), 30, LINK);
  type Bar = ReturnType<typeof stack>;

  it.each<[string, (r: Rendered, s: Bar) => Promise<unknown>, (r: Rendered, s: Bar) => Promise<unknown>]>([
    ['looks at the requests', (r) => fireEvent.press(r.getByTestId('calendar-tab-requests')), (r) => fireEvent.press(r.getByTestId('calendar-tab-week'))],
    ['looks at another week', (_r, s) => s.tap('Next week'), (_r, s) => s.tap('This week')],
    ['opens another row', (r) => fireEvent.press(row(r, 'omar')), async () => undefined],
    ['opens the row itself, and closes it', (r) => fireEvent.press(row(r, 'ana')), (r) => fireEvent.press(row(r, 'ana'))]])(
    'Mark done is on its way and the coach %s: its refusal stands under its row, and is read aloud once', async (_what, away, back) => {
      const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
      const answer = under(api.completeSession);
      const s = stack();
      const r = await opened(s);
      await fireEvent.press(r.getByTestId('coach-complete-ana'));
      await away(r, s);
      await act(async () => answer.no());
      await waitFor(() => expect(aloud).toHaveBeenCalledTimes(1));
      await back(r, s);
      await waitFor(() => expect(refused(r)).toEqual([DROPPED('mark the session done')]));
      await wait(1000);
      expect([aloud.mock.calls, (HapticService.error as jest.Mock).mock.calls.length]).toEqual([[[DROPPED('mark the session done')]], 1]);
      expect(off(r, 'coach-complete-ana')).toBe(false);
    });

  it('Mark done is on its way and the row is opened: neither outcome can be sent a second time', async () => {
    confirmAll();
    const answer = under(api.completeSession);
    const r = await opened();
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    await fireEvent.press(row(r, 'ana'));
    expect(['coach-no-show-ana', 'coach-complete-ana'].map((id) => off(r, id))).toEqual([true, true]);
    for (const id of ['coach-no-show-ana', 'coach-complete-ana']) await fireEvent.press(r.getByTestId(id));
    expect([api.completeSession.mock.calls.length, api.markNoShow.mock.calls.length]).toEqual([1, 0]);
    await act(async () => answer.no());
    await waitFor(() => expect(off(r, 'coach-complete-ana')).toBe(false));
  });

  it.each([['Mark missed', 'ana', 'coach-no-show-ana', () => api.markNoShow], ['Cancel session', 'ruth', 'coach-cancel-session-ruth', () => api.cancelSession]] as const)(
    '%s pressed twice in the phone\u2019s own question is sent once', async (word, id, button, call) => {
      const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      ask.mockClear();
      under(call());
      const r = await opened();
      await fireEvent.press(row(r, id));
      await fireEvent.press(r.getByTestId(button));
      const yes = ask.mock.calls[0][2]!.find((b) => b.text === word)!.onPress!;
      await act(async () => { yes(); yes(); });
      expect(call().mock.calls.length).toBe(1);
    });

  it('an answer that comes after the page itself has closed is told to nobody', async () => {
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const answer = under(api.completeSession);
    const r = await opened();
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    aloud.mockClear();
    await r.unmount();
    await act(async () => answer.no());
    await wait(1000);
    expect([aloud.mock.calls, (HapticService.error as jest.Mock).mock.calls]).toEqual([[], []]);
  });

  it('an answer on its way holds its own session alone: the next one can be answered meanwhile', async () => {
    server.weeks = () => [...drawn(), one('eve', 'Eve Long', 'Form review', at(14, 8), 30, LINK)];
    under(api.completeSession);
    const r = await opened();
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    expect(['ana', 'eve'].map((id) => off(r, `coach-complete-${id}`))).toEqual([true, false]);
    await fireEvent.press(r.getByTestId('coach-complete-eve'));
    expect(api.completeSession.mock.calls.map(([id]) => id)).toEqual(['ana', 'eve']);
  });

  const save = async (r: Rendered, id: string) => {
    await fireEvent.changeText(r.getByTestId(`coach-call-link-${id}`), `https://meet.example.com/${id}`);
    await fireEvent.press(r.getByTestId(`coach-save-link-${id}`));
  };
  it('Save call link is on its way, the coach opens the next row: the refusal stands under its own, read aloud once, and in its box when that is open again', async () => {
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const answer = under(api.attachManualVideoLink);
    const r = await opened();
    await fireEvent.press(row(r, 'omar'));
    await save(r, 'omar');
    await fireEvent.press(row(r, 'ruth'));
    await act(async () => answer.no());
    await waitFor(() => expect(refused(r)).toEqual([DROPPED('save the call link')]));
    expect(within(r.getByTestId('calendar-today')).getAllByTestId('calendar-refused')).toHaveLength(1); // Omar is today, Ruth is not
    await wait(1000);
    expect([aloud.mock.calls, (HapticService.error as jest.Mock).mock.calls.length]).toEqual([[[DROPPED('save the call link')]], 1]);
    await fireEvent.press(row(r, 'omar'));
    expect([refused(r), within(r.getByTestId('calendar-open')).getAllByText(DROPPED('save the call link')).map((n) => n.props.accessibilityLiveRegion)]).toEqual([[], ['none']]);
    expect(r.getByTestId('coach-call-link-omar').props.value).toBe('https://meet.example.com/omar');
  });

  it('refused in its open box, and taken the next time: the words of today, and nothing in red is left of the refusal when the row is closed', async () => {
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const answer = under(api.attachManualVideoLink);
    const r = await opened();
    await fireEvent.press(row(r, 'omar'));
    await save(r, 'omar');
    await act(async () => answer.no());
    const box = () => within(r.getByTestId('calendar-open'));
    await waitFor(() => expect(box().getAllByText(DROPPED('save the call link')).map((n) => n.props.accessibilityLiveRegion)).toEqual(['none'])); // read aloud by the page
    for (let i = 0; i < 2; i += 1) await fireEvent.press(row(r, 'omar')); // closed and opened again: what was typed is not lost
    expect([box().getAllByText(DROPPED('save the call link')).length, r.getByTestId('coach-call-link-omar').props.value]).toEqual([1, 'https://meet.example.com/omar']);
    await fireEvent.press(r.getByTestId('coach-save-link-omar'));
    await act(async () => answer.ok());
    await waitFor(() => expect(box().getByText('Call link saved. Your client can open it from their session.').props.accessibilityLiveRegion).toBe('polite'));
    expect(box().queryAllByText(/^The connection dropped/)).toHaveLength(0);
    await fireEvent.press(row(r, 'omar'));
    expect(refused(r)).toEqual([]);
    await fireEvent.press(row(r, 'omar'));
    expect(box().queryAllByText(/^The connection dropped/)).toHaveLength(0);
    // From then on the box has the link the server holds, also one that was given to it on another device.
    server.weeks = () => drawn().map((s) => (s.id === 'omar' ? { ...s, ...LINK } : s));
    await wait(61_000);
    await fireEvent.press(row(r, 'omar'));
    await fireEvent.press(row(r, 'omar'));
    expect(r.getByTestId('coach-call-link-omar').props.value).toBe(LINK.video_url);
    expect([aloud.mock.calls.length, (HapticService.error as jest.Mock).mock.calls.length, (HapticService.success as jest.Mock).mock.calls.length]).toEqual([1, 1, 0]);
  });

  it('Save call link is on its way: nothing else goes out for that session, also from its row opened again, and another one is free', async () => {
    confirmAll();
    const answer = under(api.attachManualVideoLink);
    const r = await opened();
    await fireEvent.press(row(r, 'omar'));
    await save(r, 'omar');
    await fireEvent.press(row(r, 'kim'));
    expect(['coach-save-link-kim', 'coach-cancel-session-kim'].map((id) => off(r, id))).toEqual([false, false]);
    await fireEvent.press(row(r, 'omar'));
    expect(['coach-save-link-omar', 'coach-cancel-session-omar'].map((id) => off(r, id))).toEqual([true, true]);
    for (const id of ['coach-save-link-omar', 'coach-cancel-session-omar']) await fireEvent.press(r.getByTestId(id));
    expect([api.attachManualVideoLink.mock.calls.length, api.cancelSession.mock.calls.length]).toEqual([1, 0]);
    await act(async () => answer.no());
    await waitFor(() => expect(off(r, 'coach-save-link-omar')).toBe(false));
  });

  it('the link was taken while another row stood open: until the week is read again its box still has what was typed', async () => {
    const answer = under(api.attachManualVideoLink);
    const r = await opened();
    await fireEvent.press(row(r, 'omar'));
    await save(r, 'omar');
    await fireEvent.press(row(r, 'ruth'));
    api.getCoachCalendar.mockReturnValue(new Promise(() => undefined));
    await act(async () => answer.ok());
    await fireEvent.press(row(r, 'omar'));
    expect([r.getByTestId('coach-call-link-omar').props.value, refused(r)]).toEqual(['https://meet.example.com/omar', []]);
  });

  it('Cancel session is on its way, the coach opens another row: the refusal stands under its own, and the other stays open with its link', async () => {
    confirmAll();
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const answer = under(api.cancelSession);
    const r = await opened();
    await fireEvent.press(row(r, 'ruth'));
    await fireEvent.press(r.getByTestId('coach-cancel-session-ruth'));
    await fireEvent.press(row(r, 'kim'));
    await fireEvent.press(row(r, 'ruth'));
    expect(['coach-cancel-session-ruth', 'coach-save-link-ruth'].map((id) => off(r, id))).toEqual([true, true]); // opened again: still on its way
    await fireEvent.press(row(r, 'kim'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-kim'), 'https://meet.exa');
    await act(async () => answer.no());
    await waitFor(() => expect(refused(r)).toEqual([DROPPED('cancel the session')]));
    expect([api.cancelSession.mock.calls.length, aloud.mock.calls, r.getByTestId('coach-call-link-kim').props.value]).toEqual([1, [[DROPPED('cancel the session')]], 'https://meet.exa']);
    // In its own row the reason stands where it stood: in the box, once, and it is not read a second time.
    await fireEvent.press(row(r, 'ruth'));
    expect([refused(r), within(r.getByTestId('calendar-open')).getAllByText(DROPPED('cancel the session')).map((n) => n.props.accessibilityLiveRegion)]).toEqual([[], ['none']]);
    await fireEvent.press(row(r, 'kim'));
    await fireEvent.press(row(r, 'ruth'));
    await fireEvent.press(r.getByTestId('coach-cancel-session-ruth'));
    await fireEvent.press(row(r, 'kim'));
    await act(async () => answer.ok());
    await waitFor(() => expect(ring(r)).toBe('This week: 9 sessions, 3 done, 1 to mark done, 1 missed, 4 to come'));
    expect([!!r.queryByTestId('calendar-row-ruth'), r.getByTestId('coach-call-link-kim').props.value]).toEqual([false, 'https://meet.exa']);
    expect(aloud.mock.calls.slice(1)).toEqual([['Session cancelled in TGP.']]);
  });

  it('the answer to one session does not take away the refusal of another', async () => {
    server.weeks = () => [...drawn(), one('eve', 'Eve Long', 'Form review', at(14, 8), 30, LINK)];
    const r = await opened();
    api.completeSession.mockRejectedValueOnce(offline);
    await fireEvent.press(r.getByTestId('coach-complete-eve'));
    await waitFor(() => expect(refused(r)).toHaveLength(1));
    api.completeSession.mockImplementation(async (id) => ({ id }) as CoachingSession);
    api.getCoachCalendar.mockReturnValue(new Promise(() => undefined));
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    await waitFor(() => expect(labels(r, 'calendar-today')).toContain('9:00 AM, Ana, Check-in call, Done'));
    expect(refused(r)).toEqual([DROPPED('mark the session done')]);
  });

  it.each([['the server took Mark done and the answer was lost', 'completed', 'Done'], ['Mark done was refused and the session is recorded as missed on another device', 'no_show', 'Missed']] as const)(
    '%s: after the next read the row says so, and nothing in red', async (_what, status, says) => {
      api.completeSession.mockRejectedValue(offline);
      const r = await opened();
      await fireEvent.press(r.getByTestId('coach-complete-ana'));
      await waitFor(() => expect(refused(r)).toHaveLength(1));
      server.weeks = () => drawn().map((s) => (s.id === 'ana' ? { ...s, status } : s));
      await wait(61_000);
      expect([labels(r, 'calendar-today')[0], refused(r)]).toEqual([`9:00 AM, Ana, Check-in call, ${says}`, []]);
    });

  it('opened with its link, over, Mark done refused, and then gone: the row says that it has gone and nothing in red, and the half typed link stays', async () => {
    api.completeSession.mockRejectedValue(offline);
    const r = await opened();
    await fireEvent.press(row(r, 'maya'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), 'https://meet.exa');
    await wait(50 * 60_000); // 10:31, over
    await fireEvent.press(r.getByTestId('coach-complete-maya'));
    await waitFor(() => expect(refused(r)).toEqual([DROPPED('mark the session done')]));
    server.weeks = () => drawn().filter((s) => s.id !== 'maya');
    await wait(61_000);
    expect([row(r, 'maya').props.accessibilityLabel, refused(r), r.getByTestId('coach-call-link-maya').props.value]).toEqual(['Maya, Form review, No longer at this time.', [], 'https://meet.exa']);
  });

  it('refused, then another week and back: the reason stands under its row, and the page stays at its top', async () => {
    api.completeSession.mockRejectedValue(offline);
    const s = stack();
    const r = await opened(s);
    await fireEvent(r.getByTestId('coach-calendar'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 520 } } });
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_to, done) => done(0, 1000, 255, 60));
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    await waitFor(() => expect(refused(r)).toHaveLength(1));
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await s.tap('Next week');
    await s.tap('This week');
    expect(refused(r)).toEqual([DROPPED('mark the session done')]);
    let box = r.getByTestId('calendar-refused').parent;
    while (box && !box.props.onLayout) box = box.parent;
    await fireEvent(box!, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 327, height: 60 } } });
    expect([scrollTo.mock.calls.length > 0, scrollTo.mock.calls.filter(([to]) => (to as { y: number }).y !== 0)]).toEqual([true, []]);
  });

  it('and where that read is quicker than the refusal, the row that says Done takes none', async () => {
    const answer = under(api.completeSession);
    const r = await opened();
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    server.weeks = () => drawn().map((s) => (s.id === 'ana' ? { ...s, status: 'completed' as const } : s));
    await wait(61_000);
    await act(async () => answer.no());
    await wait(100);
    expect([labels(r, 'calendar-today')[0], refused(r)]).toEqual(['9:00 AM, Ana, Check-in call, Done', []]);
  });

  it('the outcome was recorded on another device while the row stands open: its two buttons go, and the row is no button', async () => {
    const r = await opened();
    await fireEvent.press(row(r, 'ana'));
    expect(r.getByTestId('coach-no-show-ana')).toBeTruthy();
    server.weeks = () => drawn().map((s) => (s.id === 'ana' ? { ...s, status: 'no_show' as const } : s));
    await wait(61_000);
    expect(labels(r, 'calendar-today')[0]).toBe('9:00 AM, Ana, Check-in call, Missed');
    expect([!!r.queryByTestId('calendar-open'), !!r.queryByTestId('coach-complete-ana'), row(r, 'ana').props.accessibilityRole]).toEqual([false, false, undefined]);
  });

  it('out of view the answers and refusals go, and a half typed link stays', async () => {
    confirmAll();
    server.ended = [past(), one('old1', 'Lee Moss', 'Check-in call', new Date(2026, 9, 8, 9), 30, LINK)];
    api.completeSession.mockImplementation(async (id) => { if (id !== 'old0') throw offline; server.ended = (server.ended as CoachingSession[]).slice(1); return { id } as CoachingSession; });
    const s = stack();
    const r = await opened(s);
    for (const id of ['ana', 'old0', 'old1']) await fireEvent.press(await r.findByTestId(`coach-complete-${id}`));
    await fireEvent.press(row(r, 'maya'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), 'https://meet.exa');
    await wait(1000);
    expect([refused(r).length, r.getAllByTestId('coach-outcome-message').length, r.getAllByTestId(/^coach-ended-old/).length]).toEqual([1, 2, 2]);
    await s.say('blur');
    await s.say('focus');
    await wait(1000);
    expect([refused(r), r.queryAllByTestId('coach-outcome-message').length, r.getAllByTestId(/^coach-ended-old/).map((n) => n.props.testID)]).toEqual([[], 0, ['coach-ended-old1']]);
    expect(r.getByTestId('coach-call-link-maya').props.value).toBe('https://meet.exa');
    // A cancelled one goes as well, and so does the answer to Save.
    api.attachManualVideoLink.mockResolvedValue({ id: 'maya' } as CoachingSession);
    await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), LINK.video_url);
    await fireEvent.press(r.getByTestId('coach-save-link-maya'));
    expect(await r.findByText(/^Call link saved/)).toBeTruthy();
    await s.say('blur');
    expect([!!r.queryByText(/^Call link saved/), !!r.queryByTestId('calendar-open')]).toEqual([false, true]);
    await s.say('focus');
    api.cancelSession.mockResolvedValue({ id: 'maya' } as CoachingSession);
    server.weeks = () => drawn().filter((x) => x.id !== 'maya');
    await fireEvent.press(r.getByTestId('coach-cancel-session-maya'));
    await waitFor(() => expect(labels(r, 'calendar-today')).toContain('Maya, Form review, Session cancelled in TGP.'));
    await s.say('blur');
    expect(r.queryByTestId('calendar-row-maya')).toBeNull();
  });

  it('under Past sessions a refused card keeps its place and its reason after a read took the session, without its buttons, until the page is left', async () => {
    server.ended = [past(), one('old1', 'Lee Moss', 'Check-in call', new Date(2026, 9, 8, 9), 30, LINK)];
    const closed = 'This session was already closed or cancelled. Refresh the inbox to see where it stands now.';
    api.completeSession.mockRejectedValue(refusal(409, 'SESSION_STATE_CHANGED'));
    const s = stack();
    const r = await opened(s);
    await fireEvent.press(await r.findByTestId('coach-complete-old0'));
    await waitFor(() => expect(r.getByTestId('coach-outcome-message').props.children).toBe(closed));
    server.ended = (server.ended as CoachingSession[]).slice(1);
    await wait(61_000);
    expect(r.getAllByTestId(/^coach-ended-old/).map((n) => n.props.testID)).toEqual(['coach-ended-old0', 'coach-ended-old1']);
    const card = within(r.getByTestId('coach-ended-old0'));
    expect([card.getByTestId('coach-outcome-message').props.children, card.queryAllByRole('button').length]).toEqual([closed, 0]);
    await s.say('blur');
    await s.say('focus');
    await wait(1000);
    expect([!!r.queryByTestId('coach-ended-old0'), !!r.queryByTestId('coach-outcome-message')]).toEqual([false, false]);
  });

  it('refused under Past sessions while the coach looked at the requests: the reason is in the card, and the page stays at its top', async () => {
    server.ended = [past()];
    const answer = under(api.completeSession);
    const r = await opened();
    await fireEvent(r.getByTestId('coach-calendar'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 520 } } });
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_to, done) => done(0, 1000, 255, 60));
    await fireEvent.press(await r.findByTestId('coach-complete-old0'));
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    await act(async () => answer.no());
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await fireEvent.press(r.getByTestId('calendar-tab-week'));
    const words = within(r.getByTestId('coach-ended-old0')).getByTestId('coach-outcome-message');
    expect(words.props.children).toBe(DROPPED('mark the session done'));
    let box = words.parent;
    while (box && !box.props.onLayout) box = box.parent;
    await fireEvent(box!, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 327, height: 60 } } });
    expect([scrollTo.mock.calls.length > 0, scrollTo.mock.calls.filter(([to]) => (to as { y: number }).y !== 0)]).toEqual([true, []]);
  });
});

describe('a press on a session opens it in its place, one at a time', () => {
  const row = (r: Rendered, id: string) => r.getByTestId(`calendar-row-${id}`);
  it('call link and Save; the row says that the link is ready', async () => {
    const r = await opened();
    await fireEvent.press(row(r, 'maya'));
    await fireEvent.press(row(r, 'omar'));
    expect([row(r, 'maya'), row(r, 'omar')].map((n) => n.props.accessibilityState.expanded)).toEqual([false, true]);
    expect(r.getAllByTestId('calendar-open')).toHaveLength(1);
    server.weeks = () => drawn().map((s) => (s.id === 'omar' ? { ...s, ...LINK } : s));
    api.attachManualVideoLink.mockResolvedValue({ id: 'omar' } as CoachingSession);
    await fireEvent.changeText(r.getByTestId('coach-call-link-omar'), 'https://meet.example.com/a');
    await fireEvent.press(r.getByTestId('coach-save-link-omar'));
    expect(await r.findByText('Call link saved. Your client can open it from their session.')).toBeTruthy();
    expect(api.attachManualVideoLink).toHaveBeenCalledWith('omar', { video_url: 'https://meet.example.com/a' });
    await waitFor(() => expect(labels(r, 'calendar-today')).toContain('1:00 PM, Omar, Strength session, 60 min, call link ready'));
    await fireEvent.press(row(r, 'omar'));
    expect(r.queryByTestId('calendar-open')).toBeNull();
  });

  it('the next session cancelled: numbers and ring follow at once, and the one after it is next', async () => {
    api.cancelSession.mockResolvedValue({ id: 'maya' } as CoachingSession);
    const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-row-maya'));
    await fireEvent.press(r.getByTestId('coach-cancel-session-maya'));
    api.getCoachCalendar.mockImplementation(() => new Promise(() => undefined)); // the week is not read again yet
    await act(async () => ask.mock.calls[0][2]?.find((b) => b.text === 'Cancel session')?.onPress?.());
    await waitFor(() => expect(labels(r, 'calendar-today')).toContain('Maya, Form review, Session cancelled in TGP.'));
    expect(labels(r, 'calendar-today').filter((l) => l.startsWith('Up next'))).toEqual(['Up next, Strength session with Omar, 1:00 PM, 60 min, no call link yet']);
    expect(texts(r)).toContain('2 sessions \u00B7 1 request'); // Maya's still stands there, and is not counted
    await waitFor(() => expect(ring(r)).toBe('This week: 9 sessions, 3 done, 1 to mark done, 1 missed, 4 to come'));
  });

  it('Cancel session: today\'s question, today\'s call, and the answer stays in the row\'s place after the session has left the week', async () => {
    const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    api.cancelSession.mockResolvedValue({ id: 'ruth' } as CoachingSession);
    const r = await opened();
    await fireEvent.press(row(r, 'ruth'));
    await fireEvent.press(r.getByTestId('coach-cancel-session-ruth'));
    expect(ask.mock.calls[0][0]).toBe('Cancel this session?');
    server.weeks = () => drawn().filter((s) => s.id !== 'ruth');
    await act(async () => ask.mock.calls[0][2]?.[1].onPress?.());
    expect(api.cancelSession).toHaveBeenCalledWith('ruth', { expected_start_at: at(15, 11).toISOString() });
    await waitFor(() => expect(ring(r)).toBe('This week: 9 sessions, 3 done, 1 to mark done, 1 missed, 4 to come'));
    expect(labels(r, 'calendar-week-card')[0]).toBe('Ruth, Welcome call, Session cancelled in TGP.');
    expect(aloud.mock.calls).toEqual([['Session cancelled in TGP.']]);
    expect(r.queryByTestId('calendar-open')).toBeNull();
    await fireEvent.press(row(r, 'jordan'));
    expect(r.queryByTestId('calendar-row-ruth')).toBeNull();
  });

  it('a half typed link stays while the week reads again, also when the session ends or leaves it meanwhile', async () => {
    const r = await opened();
    await fireEvent.press(row(r, 'maya'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), 'https://meet.exa');
    await wait(50 * 60_000);
    expect([labels(r, 'calendar-today').find((l) => /Maya/.test(l)), r.getByTestId('coach-call-link-maya').props.value]).toEqual(['10:00 AM, Maya, Form review, Ended 10:30', 'https://meet.exa']);
    server.weeks = () => drawn().filter((s) => s.id !== 'maya');
    await wait(10 * 60_000);
    expect(r.getByTestId('coach-call-link-maya').props.value).toBe('https://meet.exa');
  });

  it('a half typed link is still there after another row and another week were looked at', async () => {
    const s = stack();
    const r = await opened(s);
    await fireEvent.press(row(r, 'omar'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-omar'), 'https://meet.exa');
    await fireEvent.press(row(r, 'maya'));
    await s.tap('Next week');
    await s.tap('This week');
    await fireEvent.press(await r.findByTestId('calendar-row-omar'));
    expect(r.getByTestId('coach-call-link-omar').props.value).toBe('https://meet.exa');
  });

  it('an ended one offers Mark missed with today\'s question; the row then says Missed', async () => {
    const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    api.markNoShow.mockResolvedValue({ id: 'ana' } as CoachingSession);
    const r = await opened();
    await fireEvent.press(row(r, 'ana'));
    // Its two buttons stand in the opened block; the word beside the line rests meanwhile.
    expect(r.getAllByTestId('coach-complete-ana')).toHaveLength(1);
    await fireEvent.press(within(r.getByTestId('calendar-open')).getByTestId('coach-no-show-ana'));
    expect(ask.mock.calls[0][0]).toBe('Mark this session missed?');
    api.getCoachCalendar.mockReturnValue(new Promise(() => undefined));
    await act(async () => ask.mock.calls[0][2]?.[1].onPress?.());
    expect(api.markNoShow).toHaveBeenCalledWith('ana', { expected_start_at: at(14, 9).toISOString() });
    await waitFor(() => expect(labels(r, 'calendar-today')[0]).toBe('9:00 AM, Ana, Check-in call, Missed'));
    expect([r.queryByTestId('calendar-open'), row(r, 'ana').props.accessibilityRole]).toEqual([null, undefined]);
  });
});

describe('the tab Requests', () => {
  it('opens from the tab, the pale card and a request\'s own row, and holds Confirm, Decline and Refresh sessions', async () => {
    const r = await opened();
    for (const door of ['calendar-tab-requests', 'calendar-waiting', 'calendar-row-nina', 'calendar-row-elena']) {
      await fireEvent.press(r.getByTestId(door));
      expect(r.getAllByRole('header')[0].props.children).toBe('Requests');
      expect(texts(r)[1]).toBe('3 waiting \u00B7 the first closes at 2:30 PM');
      expect(r.queryByTestId('calendar-day-1')).toBeNull();
      for (const label of ["Confirm Nina's request", "Decline Nina's request", 'Refresh sessions']) expect(r.getByLabelText(label)).toBeTruthy();
      await fireEvent.press(r.getByTestId('calendar-tab-week'));
      expect(r.getAllByRole('header')[0].props.children).toBe('Sam\u2019s week');
    }
    expect(HapticService.selection).toHaveBeenCalled();
  });

  it('a request confirmed there stands in its day back on Week', async () => {
    api.approveSession.mockResolvedValue({ id: 'nina' } as CoachingSession);
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    server.requests = [elena, ben];
    server.weeks = () => drawn().map((s) => (s.id === 'nina' ? { ...s, ...LINK, status: 'scheduled' as const } : s));
    await fireEvent.press(r.getByLabelText("Confirm Nina's request"));
    await waitFor(() => expect(r.getByRole('tab', { name: 'Requests 2' })).toBeTruthy());
    expect(api.approveSession).toHaveBeenCalledWith('nina', { expected_start_at: nina.start_at });
    await fireEvent.press(r.getByTestId('calendar-tab-week'));
    expect(labels(r, 'calendar-today')).toContain('3:30 PM, Nina, Check-in call, 30 min, call link ready');
  });

  it('"Refresh sessions" that fails says why under the requests, as the page\'s own read does: no card moves', async () => {
    const s = stack();
    const r = await opened(s);
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    const place = () => { const all = texts(r); return ['Try again', 'Refresh sessions', 'Nina'].sort((a, b) => all.indexOf(a) - all.indexOf(b)); };
    server.requests = refusal(500);
    await fireEvent.press(r.getByText('Refresh sessions'));
    await waitFor(() => expect(r.getByTestId('coach-requests-error')).toBeTruthy());
    expect(place()).toEqual(['Refresh sessions', 'Nina', 'Try again']);
    server.requests = [nina, elena, ben];
    await fireEvent.press(r.getByText('Try again'));
    await waitFor(() => expect(r.queryByTestId('coach-requests-error')).toBeNull());
    server.requests = refusal(500);
    await s.say('blur');
    await s.say('focus');
    await waitFor(() => expect(r.getByTestId('coach-requests-error')).toBeTruthy());
    expect(place()).toEqual(['Refresh sessions', 'Nina', 'Try again']);
  });

  it('"Refresh sessions" that fails says so in the line under the title too, and the tab has no number of an old read', async () => {
    server.requests = [nina, { ...elena, request_expires_at: at(14, 20).toISOString() }];
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    const line = () => texts(r)[1].trimEnd();
    const tab = () => r.getAllByRole('tab')[3].props.accessibilityLabel;
    expect([line(), tab()]).toEqual(['2 waiting \u00B7 the first closes at 2:30 PM', 'Requests 2']);
    server.requests = refusal(500);
    await fireEvent.press(r.getByText('Refresh sessions'));
    await waitFor(() => expect(line()).toBe('Not refreshed \u00B7 see why below'));
    expect(tab()).toBe('Requests');
    expect(r.getByTestId('coach-requests-error')).toBeTruthy();
    server.requests = [nina];
    await fireEvent.press(r.getByText('Try again'));
    await waitFor(() => expect([line(), tab()]).toEqual(['1 waiting \u00B7 closes at 2:30 PM', 'Requests 1']));
    // Also where every request was answered on this visit: the line had kept its room.
    api.approveSession.mockImplementation(async (id) => { server.requests = []; return { id } as CoachingSession; });
    await fireEvent.press(r.getByLabelText("Confirm Nina's request"));
    await waitFor(() => expect(tab()).toBe('Requests'));
    server.requests = refusal(500);
    await fireEvent.press(r.getByText('Refresh sessions'));
    await waitFor(() => expect(line()).toBe('Not refreshed'));
  });

  it('an answer still under way when the coach is back on Week says there, aloud, how it ended', async () => {
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
    let refuse: () => void = () => undefined;
    api.approveSession.mockImplementation(() => new Promise((_, no) => { refuse = () => no(refusal(409, 'SESSION_MOVED')); }));
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    await fireEvent.press(r.getByLabelText("Confirm Nina's request"));
    await fireEvent.press(r.getByTestId('calendar-tab-week'));
    await act(async () => refuse());
    await waitFor(() => expect(aloud).toHaveBeenCalledTimes(1));
    expect(HapticService.error).toHaveBeenCalledTimes(1);
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    expect(r.getByTestId('coach-request-message').props.children).toMatch(/moved/);
  });

  const said = (r: Rendered) => r.queryAllByTestId('coach-request-message').map((n) => n.props.children);
  it.each([['Confirm', 'the week never came', () => refusal(500), "Confirmed. Check-in call is now in your Calendar and in Nina's."],
    ['a refusal whose request is gone', 'the week is there', () => drawn(), 'Nina: This changed a moment ago, on another device or by your client. Refresh this screen to see where it stands now.']] as const)(
    '%s, %s: the words stay, also while everything is read again', async (what, _when, week, words) => {
      server.weeks = week;
      const s = stack();
      const r = await opened(s);
      await fireEvent.press(r.getByTestId('calendar-tab-requests'));
      api.approveSession.mockImplementation(async (id) => { server.requests = [elena, ben]; if (what !== 'Confirm') throw refusal(409, 'SESSION_STATE_CHANGED'); return { id } as CoachingSession; });
      await fireEvent.press(await r.findByLabelText("Confirm Nina's request"));
      await wait(3000);
      expect(said(r)).toEqual([words]);
      await wait(61_000);
      expect(said(r)).toEqual([words]);
      await fireEvent.press(r.getByTestId('calendar-tab-week'));
      await fireEvent.press(r.getByTestId('calendar-tab-requests'));
      expect(said(r)).toEqual([]); // the next visit lists open requests only
      expect(r.getByLabelText("Confirm Elena's request")).toBeTruthy();
    });

  it('over the list the phone kept, and back in view: what closed meanwhile just goes, what a later read takes keeps its place', async () => {
    const qc = newClient();
    qc.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'requested'], { pages: [[nina, elena, ben]], pageParams: [null] });
    const lists = api.listMySessions.getMockImplementation()!;
    api.listMySessions.mockImplementation((n, o) => new Promise((ok, no) => { setTimeout(() => lists(n, o).then(ok, no), 300); }));
    server.requests = [elena, ben];
    const s = stack();
    const r = await mount(s, qc);
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    expect(r.getByLabelText("Confirm Nina's request")).toBeTruthy();
    await wait(1000);
    expect([said(r), r.queryByLabelText("Confirm Nina's request")]).toEqual([[], null]);
    server.requests = [ben];
    await s.say('blur');
    await s.say('focus');
    await s.say('blur'); // looked in and out before the first of the two reads was over
    await wait(200);
    await s.say('focus');
    await wait(1000);
    expect([said(r), r.queryByLabelText("Confirm Elena's request")]).toEqual([[], null]);
    server.requests = [];
    await wait(31_000);
    expect(said(r)).toEqual(['Ben\'s request is no longer open.']);
  });

  it('looked in and out: what closed after that read and before the next look just goes', async () => {
    const s = stack();
    const r = await opened(s);
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    const lists = api.listMySessions.getMockImplementation()!;
    api.listMySessions.mockImplementation((n, o) => new Promise((ok, no) => { setTimeout(() => lists(n, o).then(ok, no), 300); }));
    await s.say('blur');
    await s.say('focus');
    await s.say('blur');
    await wait(1000); // the read of that look ends while the page is out of view
    server.requests = [elena, ben];
    await s.say('focus');
    await wait(1000);
    expect([said(r), r.queryByLabelText("Confirm Nina's request")]).toEqual([[], null]);
  });

  it('the only request answered: the line under the title keeps its room until the tab is left', async () => {
    server.requests = [nina];
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    expect(texts(r).slice(0, 3)).toEqual(['Requests', '1 waiting \u00B7 closes at 2:30 PM', 'Day']);
    api.approveSession.mockImplementation(async (id) => { server.requests = []; return { id } as CoachingSession; });
    await fireEvent.press(r.getByLabelText("Confirm Nina's request"));
    await wait(1000);
    const kept = () => within(r.getByTestId('calendar-top')).queryAllByText(' ', { normalizer: (words) => words }).map((n) => n.props.accessible);
    expect([said(r).length, kept()]).toEqual([1, [false]]); // a screen reader passes it by
    await fireEvent.press(r.getByTestId('calendar-tab-week'));
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    expect([texts(r).slice(0, 2), kept()]).toEqual([['Requests', 'Day'], []]);
  });

  it('fifty and another page: "50+", on the tab and on the card; the page shows more', async () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ ...ben, id: `r${i}`, client_id: `r${i}`, client_name: `Asker${i} Ford` }));
    server.requests = many;
    const r = await opened();
    expect(await r.findByRole('tab', { name: 'Requests 50+' })).toBeTruthy();
    expect(r.getByTestId('calendar-waiting').props.accessibilityLabel).toBe('50+ requests waiting.');
    await fireEvent.press(r.getByTestId('calendar-waiting'));
    server.requests = [{ ...ben, id: 'r50', client_id: 'r50', client_name: 'Last Ford' }];
    await fireEvent.press(r.getByTestId('coach-requests-more'));
    expect(await r.findByLabelText("Confirm Last's request")).toBeTruthy();
    expect(api.listMySessions).toHaveBeenLastCalledWith(50, expect.objectContaining({ afterId: 'r49' }));
  });
});

describe('Past sessions', () => {
  it('ended without an answer and not in today\'s timeline: the answer stands in the card of the session', async () => {
    server.ended = [one('ana', 'Ana Reyes', 'Check-in call', at(14, 9), 30, LINK), ...old(2)];
    api.completeSession.mockImplementation(async (id) => { server.ended = old(2).filter((s) => s.id !== id); return { id } as CoachingSession; });
    const r = await opened();
    expect(await r.findByText('Past sessions')).toBeTruthy();
    expect(r.getAllByTestId(/^coach-ended-old/)).toHaveLength(2);
    expect(r.queryByTestId('coach-ended-ana')).toBeNull();
    await fireEvent.press(within(r.getByTestId('coach-ended-old1')).getByTestId('coach-complete-old1'));
    const card = within(r.getByTestId('coach-ended-old1'));
    await waitFor(() => expect(card.getByTestId('coach-outcome-message').props.children).toBe('Marked done. Check-in call shows as completed in Calendar for Pat Moss.'));
    await wait(1000); // the list has read again without it
    expect(within(r.getByTestId('coach-ended-old1')).queryAllByRole('button')).toHaveLength(0);
    expect(within(r.getByTestId('coach-ended-old0')).getByTestId('coach-no-show-old0')).toBeTruthy();
    expect(texts(r)).toEqual(expect.arrayContaining(['Fri Oct 9 \u00B7 9:00 AM', '30 min \u00B7 Client: Pat Moss']));
  });

  it('more than twenty: Show more past sessions; their read failed: today\'s line with Try again', async () => {
    server.ended = old(20);
    const r = await opened();
    server.ended = [one('older', 'Pat Moss', 'Check-in call', new Date(2026, 7, 3, 9), 30)];
    await fireEvent.press(await r.findByTestId('coach-ended-more'));
    expect(await r.findByTestId('coach-ended-older')).toBeTruthy();
    await r.unmount();
    server.ended = refusal(500);
    const again = await opened();
    expect(await again.findByTestId('coach-ended-error-retry')).toBeTruthy();
  });
});

describe('another week', () => {
  const asked = () => api.getCoachCalendar.mock.calls.map(([from]) => new Date(from).toDateString());
  it('next, further and back: its dates, its days, its sessions, never the old rows under new dates', async () => {
    const s = stack();
    server.weeks = (monday) => (monday.getDate() === 12 ? drawn() : monday.getDate() === 19 ? [ben, one('gus', 'Gus Tate', 'Form review', at(20, 9), 30, LINK)] : []);
    const r = await opened(s);
    expect(s.labels()).toEqual(['Previous week', 'Next week']);
    await s.tap('Next week');
    expect(texts(r).slice(0, 2)).toEqual(['Sam\u2019s week', 'Oct 19 to 25']); // at the tap, before the answer
    expect([r.queryByTestId('calendar-today'), r.queryByTestId('calendar-week-card')]).toEqual([null, null]);
    await waitFor(() => expect(ring(r)).toBe('Oct 19 to 25: 1 session, 1 to come'));
    expect(labels(r, 'calendar-week-card')).toEqual(['Mon 19, 10:00 AM, Ben asks for a strength session', 'Tue 20, 9:00 AM, Gus, Form review']);
    expect(texts(r).join()).not.toMatch(/Today|Rest of the week|waiting/);
    expect(s.labels()).toEqual(['Previous week', 'Next week', 'This week']);
    await s.tap('Next week');
    expect(await r.findByText('No sessions from Oct 26 to Nov 1.')).toBeTruthy();
    await s.tap('This week');
    expect(r.getByTestId('calendar-today')).toBeTruthy();
    expect(s.labels()).toEqual(['Previous week', 'Next week']);
  });

  it('a past week ends each row with Done, Missed or Mark done, and marks there', async () => {
    const s = stack();
    server.weeks = (monday) => (monday.getDate() === 12 ? drawn() : [
      one('p1', 'Leo Park', 'Check-in call', at(5, 9), 30, { status: 'completed' }), one('p2', 'Ivy Stone', 'Check-in call', at(5, 11), 30, { status: 'no_show' }), one('p3', 'Max Hill', 'Form review', at(9, 9), 30)]);
    api.completeSession.mockImplementation(async (id) => ({ id }) as CoachingSession);
    const r = await opened(s);
    await s.tap('Previous week');
    await r.findByTestId('calendar-week-card');
    expect(labels(r, 'calendar-week-card')).toEqual([
      'Mon 5, 9:00 AM, Leo, Check-in call, Done', 'Mon 5, 11:00 AM, Ivy, Check-in call, Missed', 'Fri 9, 9:00 AM, Max, Form review', 'Mark Form review done']);
    expect(within(r.getByTestId('coach-complete-p3')).queryByText(/\u00B7/)).toBeNull(); // nothing stands before it here, so no dot
    api.getCoachCalendar.mockReturnValue(new Promise(() => undefined));
    await fireEvent.press(r.getByTestId('coach-complete-p3'));
    await waitFor(() => expect(ring(r)).toBe('Oct 5 to 11: 3 sessions, 2 done, 1 missed'));
  });

  it('five quick taps end five weeks on; 52 weeks is the furthest; the open row closes', async () => {
    const s = stack();
    const r = await opened(s);
    await fireEvent.press(r.getByTestId('calendar-row-maya'));
    for (let i = 0; i < 5; i += 1) await s.tap('Next week');
    await waitFor(() => expect(texts(r)[1]).toBe('Nov 16 to 22 \u00B7 no sessions'));
    expect(asked().at(-1)).toBe('Mon Nov 16 2026');
    expect(r.queryByTestId('calendar-open')).toBeNull();
    for (let i = 0; i < 60; i += 1) await s.tap('Next week');
    expect(texts(r)[1]).toMatch(/^Oct 11 to 17/); // 2027
    for (let i = 0; i < 110; i += 1) await s.tap('Previous week');
    expect(texts(r)[1]).toMatch(/^Oct 13 to 19/); // 2025
  }, 30_000);

  it('the arrows stand only with the tab Week, and not where the bar has Back', async () => {
    const s = stack();
    const r = await opened(s);
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    expect(s.labels()).toEqual([]);
    await fireEvent.press(r.getByTestId('calendar-tab-week'));
    expect(s.labels()).toEqual(['Previous week', 'Next week']);
    const pushed = stack('ClientsList');
    await opened(pushed);
    expect(pushed.labels()).toEqual([]);
  });

  it('on Sunday at midnight "this week" is the new one', async () => {
    jest.setSystemTime(new Date(2026, 9, 18, 23, 59, 50));
    const r = await opened();
    expect(texts(r)[1]).toMatch(/^Oct 12 to 18/);
    await wait(30_000);
    expect(texts(r)[1]).toMatch(/^Oct 19 to 25/);
  });
});

describe('the first week', () => {
  beforeEach(() => { server.weeks = () => []; server.requests = []; });
  it('is said only when there never was a session: the week, the requests, the sessions coming up and the past ones are read and empty', async () => {
    let past: () => void = () => undefined;
    const reads = api.listMySessions.getMockImplementation()!;
    api.listMySessions.mockImplementation((limit, o) => (o?.scope === 'past' && !o.status ? new Promise((ok) => { past = () => ok([]); }) : reads(limit, o)));
    const r = await opened();
    await wait(1000);
    // Until the last of them is read nothing is claimed, and the pale ring holds the place: the page does not jump.
    expect([texts(r)[1], !!r.queryByTestId('calendar-ring-waiting')]).toEqual(['Oct 12 to 18', true]);
    await act(async () => past());
    await waitFor(() => expect(r.getByTestId('calendar-ring').props.accessibilityLabel).toBe('No sessions yet'));
    expect(texts(r).slice(1, 3)).toEqual(['Oct 12 to 18 \u00B7 no sessions yet', 'Your first booking lands here']);
  });
  it.each<['requests' | 'confirmed' | 'past', Rows]>([
    ['requests', [ben]], ['confirmed', [ben]], ['past', old(1)], ['requests', refusal(500)], ['confirmed', refusal(500)], ['past', refusal(500)],
  ])('not with something in or a failed read of %s', async (which, rows) => {
    server[which] = rows;
    const r = await opened();
    await wait(1000);
    expect(texts(r)[1]).toBe('Oct 12 to 18 \u00B7 no sessions');
    expect(r.queryByTestId('calendar-ring')).toBeNull();
  });
  it('a week with sessions never reads the two lists that only the first week asks for', async () => {
    server.weeks = () => drawn();
    await opened();
    expect(api.listMySessions.mock.calls.map(([, o]) => [o?.scope, o?.status?.join()])).toEqual([[undefined, 'requested'], ['past', 'scheduled']]);
  });
});

it('two coaches on one phone: the next one never sees the week of the one before', async () => {
  const r = await opened();
  expect(r.getByTestId('calendar-row-ana')).toBeTruthy();
  await r.unmount();
  (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-2', role: 'coach', name: 'Kay Lin', email: 'kay@example.com' });
  server.weeks = () => [];
  const next = await mount(undefined, newClient()); // signing out empties the cache (services/queryClient.ts)
  expect(next.queryByTestId('calendar-row-ana')).toBeNull();
  expect(next.getByRole('header', { name: 'Kay\u2019s week' })).toBeTruthy();
});

describe('an opened row is brought into sight, over the keyboard too', () => {
  it('after a call link was in use in a row that closed: the next answer to a request is brought into sight again', async () => {
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-row-maya'));
    await fireEvent(r.getByTestId('coach-call-link-maya'), 'focus');
    await fireEvent.press(r.getByTestId('calendar-tab-requests')); // the row goes, and a field that goes says nothing of it
    await fireEvent(r.getByTestId('coach-calendar'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 520 } } });
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_to, done) => done(0, 1000, 255, 60));
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    api.approveSession.mockResolvedValue({ id: 'nina' } as CoachingSession);
    await fireEvent.press(r.getByLabelText("Confirm Nina's request"));
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ y: 1000 + 60 + 24 - 520, animated: true }));
  });

  it.each([['in today\'s timeline', 'coach-complete-ana', 'calendar-refused'], ['under Past sessions', 'coach-complete-old1', 'coach-outcome-message']])(
    'a refusal %s is brought into sight, and the page is left alone when the coach has dragged it on since the press', async (_place, button, words) => {
      server.ended = old(2);
      const r = await opened();
      await fireEvent(r.getByTestId('coach-calendar'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 520 } } });
      jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_to, done) => done(0, 1000, 255, 60));
      const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
      const drag = () => fireEvent(r.getByTestId('coach-calendar'), 'scrollBeginDrag');
      let refuse: () => void = () => undefined;
      api.completeSession.mockImplementation(() => new Promise((_, no) => { refuse = () => no(offline); }));
      const layOut = async () => {
        let box = (await r.findByTestId(words)).parent;
        while (box && !box.props.onLayout) box = box.parent;
        await fireEvent(box!, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 327, height: 60 } } });
      };
      await drag(); // before the press: that is how the coach came here
      await fireEvent.press(await r.findByTestId(button));
      await act(async () => refuse());
      await layOut();
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 1000 + 60 + 24 - 520, animated: true });
      scrollTo.mockClear();
      await fireEvent.press(r.getByTestId(button));
      await drag();
      await act(async () => refuse());
      await layOut();
      expect(scrollTo).not.toHaveBeenCalled();
    });

  it('a row that opens after the page was dragged comes into sight whole', async () => {
    const r = await opened();
    await fireEvent(r.getByTestId('coach-calendar'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 520 } } });
    await fireEvent(r.getByTestId('coach-calendar'), 'scrollBeginDrag');
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_to, done) => done(0, 1000, 255, 60));
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await fireEvent.press(r.getByTestId('calendar-row-kim'));
    await fireEvent(r.getByTestId('calendar-open').parent!.parent!, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 327, height: 200 } } });
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 1000 + 60 + 24 - 520, animated: true });
  });

  const up = (screenY: number) => act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY, width: 390, height: 300 }, duration: 0, easing: 'keyboard' }); });
  afterEach(() => act(async () => { DeviceEventEmitter.emit('keyboardDidHide', { endCoordinates: { screenX: 0, screenY: 844, width: 390, height: 0 } }); }));
  it.each([['390 by 844', 844, 508], ['375 by 667', 667, 407]])('%s, the last row of the page: the field and Save end above the keyboard', async (_name, height, keyboardTop) => {
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-row-kim'));
    const field = r.getByTestId('coach-call-link-kim');
    jest.spyOn(View.prototype, 'measure').mockImplementation((say) => say(0, 0, 308, 120, 41, height - 200));
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await fireEvent(field, 'focus');
    await up(keyboardTop);
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ y: height - 200 + 120 + 12 - keyboardTop }));
  });
});
