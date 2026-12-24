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

const DROPPED = (what: string) => `The connection dropped before the app could ${what}. Reconnect and refresh your schedule before trying again.`;
const under = (call: unknown) => { const ends: Record<string, { ok: () => void; no: () => void }> = {}; (call as jest.Mock).mockImplementation((id: string) => new Promise((ok, no) => { ends[id] = { ok: () => ok({ id }), no: () => no(offline) }; })); return ends; };
const confirmAll = () => jest.spyOn(Alert, 'alert').mockImplementation((_t, _w, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
const row = (r: Rendered, id: string) => r.getByTestId(`calendar-row-${id}`);
const refused = (r: Rendered) => r.queryAllByTestId('calendar-refused').map((n) => n.props.children);
const note = (what: string, seen: unknown) => process.stdout.write(`LOPROBE ${what} :: ${JSON.stringify(seen)}\n`);
const field = (r: Rendered, id: string) => r.queryByTestId(`coach-call-link-${id}`)?.props.value;
const without = (id: string) => drawn().filter((s) => s.id !== id);
const HALF = 'https://meet.exa';

describe('S1 Save call link', () => {
  it('S1a is on its way, the coach opens the next row to give it its link, and it is refused: the coach hears of it', async () => {
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const answer = under(api.attachManualVideoLink);
    const r = await opened();
    await fireEvent.press(row(r, 'omar'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-omar'), 'https://meet.example.com/omar');
    await fireEvent.press(r.getByTestId('coach-save-link-omar'));
    await fireEvent.press(row(r, 'ruth'));
    await act(async () => answer.omar.no());
    await wait(1000);
    const there = () => texts(r).filter((t) => /save the call link/.test(t));
    const elsewhere = there();
    await fireEvent.press(row(r, 'omar'));
    note('S1a', { aloud: aloud.mock.calls, haptic: (HapticService.error as jest.Mock).mock.calls.length, elsewhere, reopened: there(), box: field(r, 'omar'), label: row(r, 'omar').props.accessibilityLabel });
    expect([...elsewhere, ...there()].length).toBeGreaterThan(0);
  });
  it('S1b the same on the lists, as before this page: the reason stands in its card', async () => {
    server.weeks = () => refusal(404);
    server.confirmed = [one('omar', 'Omar Said', 'Strength session', at(14, 13), 60), one('ruth', 'Ruth Hall', 'Welcome call', at(15, 11), 30, LINK)];
    const answer = under(api.attachManualVideoLink);
    const r = await mount();
    await waitFor(() => expect(r.getByTestId('coach-call-link-omar')).toBeTruthy());
    await fireEvent.changeText(r.getByTestId('coach-call-link-omar'), 'https://meet.example.com/omar');
    await fireEvent.press(r.getByTestId('coach-save-link-omar'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-ruth'), 'https://meet.example.com/ruth');
    await act(async () => answer.omar.no());
    await wait(1000);
    expect(texts(r).filter((t) => /save the call link/.test(t))).toHaveLength(1);
  });
});

describe('S2 the client moves the session to next week while its row stands open', () => {
  const later = { start_at: at(20, 15).toISOString(), end_at: at(20, 15, 30).toISOString(), moved_from_start_at: at(14, 10).toISOString(), moved_by_role: 'client' as const, last_moved_at: at(14, 9, 41).toISOString() };
  const maya = () => drawn().find((s) => s.id === 'maya')!;
  it.each([['as a request', { status: 'requested' as const, request_expires_at: at(15, 9).toISOString() }], ['confirmed at once', {}]])('S2 %s', async (what, over) => {
    const s = stack();
    const r = await opened(s);
    await fireEvent.press(row(r, 'maya'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), HALF);
    const now = { ...maya(), ...later, ...over };
    server.weeks = (monday) => (monday.getDate() === 12 ? without('maya') : monday.getDate() === 19 ? [now] : []);
    if (over.status) server.requests = [nina, elena, ben, now];
    await wait(61_000);
    const label = row(r, 'maya').props.accessibilityLabel;
    const pale = r.getByTestId('calendar-waiting').props.accessibilityLabel;
    const kept = field(r, 'maya');
    const next = labels(r, 'calendar-today').filter((l) => /^Up next/.test(l));
    await s.tap('Next week');
    await wait(100);
    note(`S2 ${what}`, { label, pale, kept, next, top: texts(r)[1], nextWeek: r.queryByTestId('calendar-row-maya')?.props.accessibilityLabel });
    expect([label, kept, next.length]).toEqual(['Maya, Form review, No longer in your calendar.', HALF, 1]);
    expect(r.queryByTestId('calendar-row-maya')).toBeTruthy(); // the calendar has it
  });
});

describe('S5 moved inside the week while the row stands open', () => {
  it.each([['later today, as a request', at(14, 16), { status: 'requested' as const, request_expires_at: at(14, 15).toISOString() }, 'calendar-today'],
    ['to Thursday, as a request', at(15, 16), { status: 'requested' as const, request_expires_at: at(14, 22).toISOString() }, 'calendar-week-card'],
    ['later today, confirmed at once', at(14, 16), {}, 'calendar-today'], ['to Thursday, confirmed at once', at(15, 16), {}, 'calendar-week-card']] as const)('S5 %s', async (what, start, over, part) => {
    const r = await opened();
    await fireEvent.press(row(r, 'maya'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), HALF);
    server.weeks = () => [...without('maya'), { ...drawn().find((s) => s.id === 'maya')!, start_at: start.toISOString(), end_at: new Date(+start + 1_800_000).toISOString(), moved_from_start_at: at(14, 10).toISOString(), moved_by_role: 'client' as const, ...over }];
    await wait(61_000);
    const all = [...labels(r, 'calendar-today'), ...labels(r, 'calendar-week-card')];
    note(`S5 ${what}`, { mine: all.filter((l) => /Maya/.test(l)), next: all.filter((l) => /^Up next/.test(l)), counts: texts(r).filter((t) => /sessions?( |$)/.test(t)), kept: field(r, 'maya') });
    expect(r.getAllByTestId('calendar-row-maya')).toHaveLength(1);
    expect(labels(r, part).some((l) => /Maya/.test(l))).toBe(true);
    expect([texts(r).includes('No longer in your calendar.'), field(r, 'maya')]).toEqual([false, HALF]);
    expect(all.filter((l) => /^Up next/.test(l))).toHaveLength(1);
  });
  it('S3 moved to Thursday, and cancelled after that', async () => {
    const r = await opened();
    await fireEvent.press(row(r, 'maya'));
    server.weeks = () => [...without('maya'), { ...drawn().find((s) => s.id === 'maya')!, start_at: at(15, 16).toISOString(), end_at: at(15, 16, 30).toISOString() }];
    await wait(61_000);
    const one_ = labels(r, 'calendar-week-card').filter((l) => /Maya/.test(l));
    server.weeks = () => without('maya');
    await wait(61_000);
    note('S3', { moved: one_, today: labels(r, 'calendar-today').filter((l) => /Maya/.test(l)), rest: labels(r, 'calendar-week-card').filter((l) => /Maya/.test(l)) });
    expect(r.getAllByTestId('calendar-row-maya')).toHaveLength(1);
  });
});

describe('S6 every refusal, once, at its session, wherever the coach went', () => {
  const ways: [string, (r: Rendered, s: ReturnType<typeof stack>) => Promise<unknown>, (r: Rendered, s: ReturnType<typeof stack>) => Promise<unknown>][] = [
    ['the requests', (r) => fireEvent.press(r.getByTestId('calendar-tab-requests')), (r) => fireEvent.press(r.getByTestId('calendar-tab-week'))],
    ['last week', (_r, s) => s.tap('Previous week'), (_r, s) => s.tap('This week')],
    ['another tab of the app', (_r, s) => s.say('blur'), (_r, s) => s.say('focus')],
  ];
  it.each(ways.flatMap((w) => ([['Mark missed', 'ana', 'coach-no-show-ana', 'mark the session missed'], ['Cancel session', 'ruth', 'coach-cancel-session-ruth', 'cancel the session']] as const).map((a) => [a[0], w[0], a, w] as const)))(
    'S6 %s, then %s', async (_a, _w, [word, id, button, what], [, away, back]) => {
      confirmAll();
      const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
      const answer = under(word === 'Mark missed' ? api.markNoShow : api.cancelSession);
      const s = stack();
      const r = await opened(s);
      await fireEvent.press(row(r, id));
      await fireEvent.press(r.getByTestId(button));
      await away(r, s);
      await act(async () => answer[id].no());
      await wait(500);
      await back(r, s);
      await wait(500);
      const seen = texts(r).filter((t) => t === DROPPED(what));
      expect([seen.length, aloud.mock.calls]).toEqual([1, [[DROPPED(what)]]]);
      expect(within(r.getByTestId(id === 'ana' ? 'calendar-today' : 'calendar-week-card')).getAllByText(DROPPED(what))).toHaveLength(1);
      await wait(61_000);
      expect([texts(r).filter((t) => t === DROPPED(what)).length, aloud.mock.calls.length]).toEqual([1, 1]);
    });
  it('S6 two at once and a third under Past sessions: each keeps its own', async () => {
    confirmAll();
    server.weeks = () => [...drawn(), one('eve', 'Eve Long', 'Form review', at(14, 8), 30, LINK)];
    server.ended = old(1);
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const done = under(api.completeSession);
    const cancel = under(api.cancelSession);
    const r = await opened();
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    await fireEvent.press(r.getByTestId('coach-complete-eve'));
    await fireEvent.press(await r.findByTestId('coach-complete-old0'));
    await fireEvent.press(row(r, 'ruth'));
    await fireEvent.press(r.getByTestId('coach-cancel-session-ruth'));
    await fireEvent.press(row(r, 'kim'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-kim'), HALF);
    for (const id of ['old0', 'eve']) await act(async () => done[id].no());
    await act(async () => cancel.ruth.no());
    await act(async () => done.ana.ok());
    await wait(500);
    expect(aloud.mock.calls).toHaveLength(4);
    expect(refused(r)).toEqual([DROPPED('mark the session done'), DROPPED('cancel the session')]);
    expect(within(r.getByTestId('coach-ended-old0')).getByTestId('coach-outcome-message').props.children).toBe(DROPPED('mark the session done'));
    expect(field(r, 'kim')).toBe(HALF);
  });
  it('S6 refused in last week, the same session stands under Past sessions of this week', async () => {
    const friday = one('fri9', 'Pat Moss', 'Check-in call', new Date(2026, 9, 9, 9), 30, LINK);
    server.weeks = (monday) => (monday.getDate() === 12 ? drawn() : monday.getDate() === 5 ? [friday] : []);
    server.ended = [friday];
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const answer = under(api.completeSession);
    const s = stack();
    const r = await opened(s);
    await s.tap('Previous week');
    await wait(100);
    await fireEvent.press(r.getByTestId('coach-complete-fri9'));
    await s.tap('This week');
    await wait(100);
    const button = r.getByTestId('coach-complete-fri9').props.accessibilityState;
    await fireEvent.press(r.getByTestId('coach-complete-fri9'));
    await act(async () => answer.fri9.no());
    await wait(500);
    note('S6 past', { button, calls: api.completeSession.mock.calls.length, seen: texts(r).filter((t) => t === DROPPED('mark the session done')).length, aloud: aloud.mock.calls.length });
    expect([api.completeSession.mock.calls.length, texts(r).filter((t) => t === DROPPED('mark the session done')).length, aloud.mock.calls.length]).toEqual([1, 1, 1]);
  });
  it('S7 refused, and then recorded as missed on another device: nothing in red under "Missed"', async () => {
    api.completeSession.mockRejectedValue(offline);
    const r = await opened();
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    await waitFor(() => expect(refused(r)).toHaveLength(1));
    server.weeks = () => drawn().map((s) => (s.id === 'ana' ? { ...s, status: 'no_show' as const } : s));
    await wait(61_000);
    expect([labels(r, 'calendar-today')[0], refused(r)]).toEqual(['9:00 AM, Ana, Check-in call, Missed', []]);
  });
  it('S8 Mark done in today, answered: it is not a card under Past sessions too', async () => {
    api.completeSession.mockImplementation(async (id) => { server.weeks = () => drawn().map((s) => (s.id === 'ana' ? { ...s, status: 'completed' as const } : s)); return { id } as CoachingSession; });
    const r = await opened();
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    await wait(500);
    expect([labels(r, 'calendar-today')[0], !!r.queryByTestId('coach-ended-ana'), !!r.queryByRole('header', { name: 'Past sessions' })]).toEqual(['9:00 AM, Ana, Check-in call, Done', false, false]);
  });
});

it('S9 a half typed link outlives reads, a failed read, other rows, both tabs, another week, another tab of the app, its session gone', async () => {
  const s = stack();
  const r = await opened(s);
  const reopen = async () => { if (field(r, 'maya') === undefined) await fireEvent.press(row(r, 'maya')); return field(r, 'maya'); };
  await fireEvent.press(row(r, 'maya'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), HALF);
  const seen: Record<string, unknown> = {};
  await wait(61_000); seen.read = await reopen();
  server.weeks = () => offline; await wait(61_000); seen.failed = await reopen();
  server.weeks = () => drawn(); await wait(61_000); seen.back = await reopen();
  await fireEvent.press(row(r, 'kim')); seen.other = await reopen();
  await fireEvent.press(r.getByTestId('calendar-tab-requests')); await fireEvent.press(r.getByTestId('calendar-tab-week')); seen.requests = await reopen();
  await s.tap('Next week'); await wait(100); await s.tap('This week'); await wait(100); seen.week = await reopen();
  await s.say('blur'); await wait(600_000); await s.say('focus'); await wait(500); seen.app = await reopen();
  server.weeks = () => without('maya'); await wait(61_000); seen.gone = field(r, 'maya');
  await s.say('blur'); await s.say('focus'); await wait(500); seen.goneAndBack = [field(r, 'maya'), row(r, 'maya').props.accessibilityLabel];
  server.weeks = () => drawn(); await wait(61_000); seen.there = [field(r, 'maya'), row(r, 'maya').props.accessibilityLabel];
  note('S9', seen);
  expect(Object.values(seen).map((v) => (Array.isArray(v) ? v[0] : v))).toEqual(Array(10).fill(HALF));
});
