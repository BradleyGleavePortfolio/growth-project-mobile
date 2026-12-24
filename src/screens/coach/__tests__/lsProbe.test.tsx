/**
 * COACH-WEEK-M (K5 Style C, C_week): the Calendar tab opens on the coach's week. What a coach would lose if it broke:
 * the door to the lists for a server without the route, every action of today in its new place, the words of the day,
 * another week, and the answer to a press where it was pressed.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, RefreshControl, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../api/schedulingApi';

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
    cancelSession: jest.fn(), completeSession: jest.fn(), markNoShow: jest.fn(),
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
  api.listMySessions.mockImplementation((_limit, opts) => answer(
    opts?.scope === 'past' ? (opts.status ? server.ended : server.past) : opts?.status?.includes('requested') ? server.requests : server.confirmed, (rows) => rows));
});
afterEach(async () => { await cleanup(); for (const qc of clients.splice(0)) qc.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

const say = (name: string, what: unknown) => process.stdout.write(`PROBE ${name} | ${JSON.stringify(what)}\n`);
const row = (r: Rendered, id: string) => r.getByTestId(`calendar-row-${id}`);
const refusedOf = (r: Rendered) => r.queryAllByTestId('calendar-refused').map((n) => n.props.children);
const confirmAll = () => jest.spyOn(Alert, 'alert').mockImplementation((_t, _w, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
const all = (r: Rendered) => texts(r).join(' | ');
const DROPPED = (what: string) => `The connection dropped before the app could ${what}. Reconnect and refresh your schedule before trying again.`;
/** A call for each session, each ended by the test. */
const calls = (fn: unknown) => {
  const end: Record<string, { ok: () => void; no: (e?: unknown) => void }> = {};
  (fn as jest.Mock).mockImplementation((id: string) => new Promise((ok, no) => { end[id] = { ok: () => ok({ id }), no: (e = offline) => no(e) }; }));
  return end;
};

it('P1 moved to next week while the link is typed: what the row says, what Save says, and what next week says', async () => {
  const s = stack();
  const r = await opened(s);
  await fireEvent.press(row(r, 'kim'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-kim'), 'https://meet.example.com/new');
  const kim = drawn().find((x) => x.id === 'kim')!;
  const moved = { ...kim, start_at: at(21, 16).toISOString(), end_at: at(21, 16, 30).toISOString(), moved_from_start_at: kim.start_at, moved_by_role: 'client' as const };
  server.weeks = (monday) => (monday.getDate() === 12 ? drawn().filter((x) => x.id !== 'kim') : [moved]);
  await wait(61_000);
  say('P1 row', labels(r, 'calendar-week-card').filter((l) => /Kim/.test(l)));
  api.attachManualVideoLink.mockResolvedValue(moved);
  await fireEvent.press(r.getByTestId('coach-save-link-kim'));
  await wait(500);
  say('P1 after Save', [labels(r, 'calendar-week-card').filter((l) => /Kim/.test(l)), texts(r).filter((t) => /Call link saved|No longer/.test(t))]);
  await s.tap('Next week');
  await wait(500);
  say('P1 next week', labels(r, 'calendar-week-card'));
  // The two lines may not stand together.
  expect(labels(r, 'calendar-week-card').some((l) => /Kim/.test(l))).toBe(true);
});

it('P2 Cancel refused because the client had moved it, the coach was at the requests, a read took it out of the week: is it said anywhere', async () => {
  confirmAll();
  const end = calls(api.cancelSession);
  const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  const r = await opened();
  await fireEvent.press(row(r, 'kim'));
  await fireEvent.press(r.getByTestId('coach-cancel-session-kim'));
  await fireEvent.press(r.getByTestId('calendar-tab-requests'));
  server.weeks = (monday) => (monday.getDate() === 12 ? drawn().filter((x) => x.id !== 'kim') : []);
  await act(async () => end.kim.no(refusal(409, 'SESSION_MOVED')));
  await wait(61_000);
  await fireEvent.press(r.getByTestId('calendar-tab-week'));
  await wait(500);
  say('P2', [aloud.mock.calls, refusedOf(r), !!r.queryByTestId('calendar-row-kim'), /moved this request/.test(all(r))]);
  expect(/moved this request/.test(all(r))).toBe(true);
});

it('P3 two rows opened in turn, both on their way, answered in the other order', async () => {
  confirmAll();
  const end = calls(api.cancelSession);
  const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  const r = await opened();
  await fireEvent.press(row(r, 'kim'));
  await fireEvent.press(r.getByTestId('coach-cancel-session-kim'));
  await fireEvent.press(row(r, 'ruth'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-ruth'), 'https://meet.exa');
  await fireEvent.press(r.getByTestId('coach-cancel-session-ruth'));
  await fireEvent.press(row(r, 'kim'));
  await act(async () => end.ruth.no());
  await wait(100);
  expect([refusedOf(r), api.cancelSession.mock.calls.length]).toEqual([[DROPPED('cancel the session')], 2]);
  await act(async () => end.kim.ok());
  server.weeks = () => drawn().filter((x) => x.id !== 'kim');
  await wait(61_000);
  expect(labels(r, 'calendar-week-card').filter((l) => /Kim/.test(l))).toEqual(['Kim, Check-in call, Session cancelled in TGP.']);
  expect(refusedOf(r)).toEqual([DROPPED('cancel the session')]);
  expect(aloud.mock.calls.map(([w]) => w)).toEqual([DROPPED('cancel the session'), 'Session cancelled in TGP.']);
  await fireEvent.press(row(r, 'ruth'));
  expect([r.getByTestId('coach-call-link-ruth').props.value, r.queryByTestId('calendar-row-kim')]).toEqual(['https://meet.exa', null]);
  expect(ring(r)).toBe('This week: 9 sessions, 3 done, 1 to mark done, 1 missed, 4 to come');
});

it.each(['no', 'ok'] as const)('P4 the answer (%s) comes while the page is out of view: it stands once on the way back', async (how) => {
  confirmAll();
  const cancel = calls(api.cancelSession);
  const done = calls(api.completeSession);
  const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  const s = stack();
  const r = await opened(s);
  await fireEvent.press(r.getByTestId('coach-complete-ana'));
  await fireEvent.press(row(r, 'maya'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), 'https://meet.exa');
  await fireEvent.press(r.getByTestId('coach-cancel-session-maya'));
  await s.say('blur');
  await act(async () => { cancel.maya[how](); done.ana[how](); });
  if (how === 'ok') server.weeks = () => drawn().filter((x) => x.id !== 'maya').map((x) => (x.id === 'ana' ? { ...x, status: 'completed' as const } : x));
  await wait(61_000);
  await s.say('focus');
  await wait(1000);
  say(`P4 ${how}`, [labels(r, 'calendar-today'), refusedOf(r), aloud.mock.calls.map(([w]) => w), r.queryByTestId('coach-call-link-maya')?.props.value]);
  if (how === 'no') expect(all(r).split(DROPPED('cancel the session')).length - 1).toBe(1);
  if (how === 'no') expect(refusedOf(r)).toEqual([DROPPED('mark the session done')]);
});

it.each(['no', 'ok'] as const)('P5 Mark done is on its way over Sunday midnight, and it ends "%s"', async (how) => {
  jest.setSystemTime(at(18, 23, 59));
  const late = one('late', 'Kim West', 'Check-in call', at(18, 23), 30, LINK);
  server.weeks = (monday) => (monday.getDate() === 12 ? [...drawn(), late] : [one('mon', 'Ana Reyes', 'Check-in call', at(19, 9), 30, LINK)]);
  server.ended = [late];
  const done = calls(api.completeSession);
  const r = await opened();
  await fireEvent.press(r.getByTestId('coach-complete-late'));
  await act(async () => jest.setSystemTime(at(19, 0, 1)));
  await wait(31_000);
  say(`P5 before ${how}`, [labels(r, 'calendar-today'), r.queryAllByTestId(/^coach-ended-late/).length, r.queryAllByTestId('coach-complete-late').map((n) => n.props.accessibilityState)]);
  for (const b of r.queryAllByTestId('coach-complete-late')) await fireEvent.press(b);
  expect(api.completeSession.mock.calls.length).toBe(1);
  if (how === 'ok') server.ended = [];
  await act(async () => done.late[how]());
  await wait(500);
  say(`P5 after ${how}`, [texts(r).filter((t) => /connection dropped|Marked done/.test(t)), r.queryAllByTestId(/^coach-ended-late/).length]);
  if (how === 'no') expect(texts(r).filter((t) => t === DROPPED('mark the session done'))).toHaveLength(1);
});

it('P6 a hundred sessions, thirty answers on their way at once, every third refused', async () => {
  const many = Array.from({ length: 100 }, (_, i) => one(`s${i}`, `Client${i} Nr${i}`, 'Check-in call', i < 30 ? at(14, 0, i * 15) : at(15, 0, (i - 30) * 15), 15, LINK));
  server.weeks = () => many;
  const done = calls(api.completeSession);
  const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  const r = await opened();
  api.getCoachCalendar.mockReturnValue(new Promise(() => undefined));
  for (let i = 0; i < 30; i++) { await fireEvent.press(r.getByTestId(`coach-complete-s${i}`)); await fireEvent.press(r.getByTestId(`coach-complete-s${i}`)); }
  expect(api.completeSession.mock.calls.length).toBe(30);
  for (let i = 29; i >= 0; i--) await act(async () => done[`s${i}`][i % 3 ? 'ok' : 'no']());
  await wait(100);
  expect(ring(r)).toBe('This week: 100 sessions, 20 done, 10 to mark done, 70 to come');
  expect([refusedOf(r).length, aloud.mock.calls.length]).toEqual([10, 30]);
  expect(r.getAllByTestId(/^calendar-row-/)).toHaveLength(100);
});

it('P7 opened under way with its link, it ends, Mark done is on its way: nothing else goes out, and the link stays', async () => {
  confirmAll();
  const done = calls(api.completeSession);
  const r = await opened();
  await act(async () => jest.setSystemTime(at(14, 10, 5)));
  await wait(30_000);
  await fireEvent.press(row(r, 'maya'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), 'https://meet.exa');
  await act(async () => jest.setSystemTime(at(14, 10, 31)));
  await wait(30_000);
  await fireEvent.press(r.getByTestId('coach-complete-maya'));
  await fireEvent.press(r.getByTestId('coach-cancel-session-maya'));
  await fireEvent.press(r.getByTestId('coach-save-link-maya'));
  expect([api.completeSession.mock.calls.length, api.cancelSession.mock.calls.length, api.attachManualVideoLink.mock.calls.length]).toEqual([1, 0, 0]);
  await act(async () => done.maya.no());
  await wait(100);
  expect([refusedOf(r), r.getByTestId('coach-call-link-maya').props.value]).toEqual([[DROPPED('mark the session done')], 'https://meet.exa']);
  // The session goes from the week with that refusal under it.
  server.weeks = () => drawn().filter((x) => x.id !== 'maya');
  await wait(61_000);
  say('P7 gone', [labels(r, 'calendar-today').filter((l) => /Maya/.test(l)), refusedOf(r), r.queryByTestId('coach-call-link-maya')?.props.value]);
  expect(refusedOf(r)).toEqual([]);
});

it('P8 a half typed link: moved to Friday, to today again, gone, back, the requests, another week, out of view, another row', async () => {
  const s = stack();
  const r = await opened(s);
  await fireEvent.press(row(r, 'maya'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), 'https://meet.exa');
  const value = () => r.queryByTestId('coach-call-link-maya')?.props.value;
  const maya = drawn().find((x) => x.id === 'maya')!;
  const put = async (over: Partial<CoachingSession> | null) => { server.weeks = () => [...drawn().filter((x) => x.id !== 'maya'), ...(over ? [{ ...maya, ...over }] : [])]; await wait(61_000); };
  const seen: unknown[] = [];
  await put({ start_at: at(16, 10).toISOString(), end_at: at(16, 10, 30).toISOString() }); seen.push(['friday', value(), r.queryAllByTestId('calendar-row-maya').length]);
  await put({ start_at: at(14, 17).toISOString(), end_at: at(14, 17, 30).toISOString() }); seen.push(['today', value(), r.queryAllByTestId('calendar-row-maya').length]);
  await put(null); seen.push(['gone', value(), r.queryAllByTestId('calendar-row-maya').length]);
  await put({}); seen.push(['back', value(), r.queryAllByTestId('calendar-row-maya').length]);
  await fireEvent.press(r.getByTestId('calendar-tab-requests')); await fireEvent.press(r.getByTestId('calendar-tab-week')); await fireEvent.press(row(r, 'maya')); seen.push(['requests', value(), 1]);
  await s.tap('Next week'); await wait(100); await s.tap('This week'); await wait(100); await fireEvent.press(row(r, 'maya')); seen.push(['week', value(), 1]);
  await s.say('blur'); await wait(120_000); await s.say('focus'); await wait(500); seen.push(['out of view', value(), 1]);
  await fireEvent.press(row(r, 'omar')); await fireEvent.press(row(r, 'maya')); seen.push(['other row', value(), 1]);
  for (const x of seen) expect(x).toEqual([(x as string[])[0], 'https://meet.exa', 1]);
});

it('P9 the client asks for another time while the row stands open: what the row is then', async () => {
  const r = await opened();
  await fireEvent.press(row(r, 'maya'));
  server.weeks = () => drawn().map((x) => (x.id === 'maya' ? { ...x, status: 'requested' as const, start_at: at(15, 10).toISOString(), end_at: at(15, 10, 30).toISOString(), moved_from_start_at: x.start_at, moved_by_role: 'client' as const, request_expires_at: at(14, 20).toISOString() } : x));
  await wait(61_000);
  say('P9', [labels(r, 'calendar-today'), labels(r, 'calendar-week-card').filter((l) => /Maya/.test(l)), row(r, 'maya').props.accessibilityState, !!r.queryByTestId('coach-cancel-session-maya')]);
  expect(r.getAllByTestId('calendar-row-maya')).toHaveLength(1);
});

it('P10 the only session of the week goes while its row stands open: the top, the count and the line', async () => {
  const only = drawn().find((x) => x.id === 'maya')!;
  server.weeks = () => [only];
  server.requests = []; server.past = [only];
  const r = await opened();
  await fireEvent.press(row(r, 'maya'));
  server.weeks = () => [];
  await wait(61_000);
  say('P10', texts(r));
  expect(labels(r, 'calendar-today')).toEqual(['Maya, Form review, No longer in your calendar.']);
});

it('P11 answered in its row and once more under Past sessions: one session stands once', async () => {
  server.ended = [one('old0', 'Pat Moss', 'Check-in call', at(13, 18), 30, LINK)];
  server.weeks = (monday) => (monday.getDate() === 12 ? [...drawn(), (server.ended as CoachingSession[])[0] ?? one('old0', 'Pat Moss', 'Check-in call', at(13, 18), 30, { ...LINK, status: 'completed' })] : []);
  api.completeSession.mockImplementation(async (id) => { server.ended = []; return { id } as CoachingSession; });
  const r = await opened();
  await fireEvent.press(r.getByTestId('coach-complete-ana'));
  await wait(61_000);
  expect([r.queryAllByTestId('coach-ended-ana').length, r.queryAllByTestId(/^calendar-row-ana$/).length]).toEqual([0, 1]);
  await fireEvent.press(await r.findByTestId('coach-complete-old0').catch(() => r.getByTestId('calendar-row-ana')));
  await wait(500);
  say('P11', [r.queryAllByTestId(/^coach-ended-/).map((n) => n.props.testID), texts(r).filter((t) => /^Marked/.test(t))]);
});

it('P12 Cancel is refused in its open box after the coach has dragged the page on: does the page jump back', async () => {
  confirmAll();
  const end = calls(api.cancelSession);
  const r = await opened();
  await fireEvent(r.getByTestId('coach-calendar'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 520 } } });
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_to, done) => done(0, 1000, 255, 60));
  await fireEvent.press(row(r, 'kim'));
  await fireEvent.press(r.getByTestId('coach-cancel-session-kim'));
  await fireEvent(r.getByTestId('coach-calendar'), 'scrollBeginDrag', { nativeEvent: {} });
  await act(async () => end.kim.no());
  const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
  let box = r.getByTestId('calendar-open').parent;
  while (box && !box.props.onLayout) box = box.parent;
  if (box) await fireEvent(box, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 327, height: 300 } } });
  say('P12 scrolls', [!!box, scrollTo.mock.calls]);
});
