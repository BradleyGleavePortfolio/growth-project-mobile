/**
 * COACH-CALENDAR-FIRST-M: when the first steps stand on the Calendar page. "Clients can't book you yet." is said only
 * when the app knows it, by the server's own rule: no active type, or no weekly window that counts for an active one.
 * The real page, hooks and saves; only the network is a stand-in. "The week" is the page of today, "the lists" the page a
 * server without the coach's calendar gets.
 */
import React from 'react';
import { Pressable, Text } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AvailabilityWindow, CoachCalendar, CoachingSession, SessionType } from '../../../api/schedulingApi';

jest.mock('../../../hooks/useScheduling', () => require('../../../hooks/useSchedulingLsb14'));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: jest.fn() }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: {
    getCoachCalendar: jest.fn(), listMySessions: jest.fn(), getAvailability: jest.fn(), setAvailability: jest.fn(), listSessionTypes: jest.fn(),
    createSessionType: jest.fn(), updateSessionType: jest.fn(), getMyBookingOptions: jest.fn(), declineSession: jest.fn(), completeSession: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { useCreateSessionType, useSetAvailability, useUpdateSessionType } from '../../../hooks/useScheduling';
import CoachBookingInboxScreen from '../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const SENTENCE = 'Clients can\u2019t book you yet.';
const DAY = 24 * 60 * 60_000;
const HOUR = DAY / 24;
const windowFor = (session_type_id: string | null = null, minutes = 480, start_minute = 540) =>
  ({ id: `w${start_minute}`, coach_id: 'coach-1', day_of_week: 1, start_minute, end_minute: start_minute + minutes, session_type_id }) as AvailabilityWindow;
const type = (id = 'st-1', archived = false, duration_minutes = 30) => ({ id, coach_id: 'coach-1', name: 'Check-in call', duration_minutes, archived_at: archived ? '2026-12-01T00:00:00Z' : null }) as SessionType;
const session = (status: CoachingSession['status'], from = DAY) => ({
  id: `${status}-1`, coach_id: 'coach-1', client_id: 'client-1', client_name: 'Nina Ortiz', title: 'Check-in call', status, updated_at: '2026-12-01T00:00:00Z',
  start_at: new Date(Date.now() + from).toISOString(), end_at: new Date(Date.now() + from + 30 * 60_000).toISOString(), video_url: null,
}) as CoachingSession;
const refusal = (status: number) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: {} } });
const NO_LIST = '<html>Sign in to this network</html>' as never;
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });

/** What the server answers; a test may change it between two reads. 'waits' never answers. */
type Answer<T> = T | Error | 'waits';
const server: { week: Answer<CoachingSession[]>; hours: Answer<AvailabilityWindow[]>; types: Answer<SessionType[]>; rules: Answer<object>; requests: Answer<CoachingSession[]>; agenda: CoachingSession[]; ended: Answer<CoachingSession[]> } =
  { week: [], hours: [], types: [], rules: {}, requests: [], agenda: [], ended: [] };
const give = <T,>(answer: Answer<T>): Promise<T> => (answer === 'waits' ? new Promise(() => undefined) : answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer));

const clients: QueryClient[] = [];
const newClient = () => { const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, retry: 1, gcTime: Infinity }, mutations: { retry: false } } }); clients.push(qc); return qc; };
const page = (qc: QueryClient) => <QueryClientProvider client={qc}><CoachBookingInboxScreen /></QueryClientProvider>;
const settle = () => act(async () => { for (let i = 0; i < 25; i++) await new Promise((done) => setTimeout(done, 0)); });
const mount = async (qc = newClient()) => { const r = await render(page(qc)); await settle(); return r; };
type Rendered = Awaited<ReturnType<typeof mount>>;
const stands = (r: Rendered) => r.queryAllByText(SENTENCE).length === 1;
const EMPTY = ['No pending requests.', 'No confirmed sessions coming up.', 'No past sessions waiting for an outcome.'];
const HEADS = ['Pending requests', 'Upcoming sessions', 'Past sessions'];
const NO_TODAY = 'No sessions today.';
const seen = (r: Rendered, words: string[]) => words.filter((w) => r.queryByText(w));
const today = (r: Rendered) => r.queryAllByText(/^Today/).length > 0;
const pull = (r: Rendered) => act(async () => { (r.getByTestId('coach-calendar').props.refreshControl as { props: { onRefresh: () => void } }).props.onRefresh(); });
/** What the phone had kept, from `age` ago. */
const keep = (qc: QueryClient, hours: unknown, types: unknown, age: number, who = 'coach-1') => {
  if (hours) qc.setQueryData(['scheduling', 'availability', who], hours, { updatedAt: Date.now() - age });
  if (types) qc.setQueryData(['scheduling', 'sessionTypes', who, 'all'], types, { updatedAt: Date.now() - age });
};
const READS = [api.getAvailability, api.listSessionTypes, api.getMyBookingOptions];

beforeEach(() => {
  jest.clearAllMocks();
  (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-1', role: 'coach', email: 'sam@example.com' });
  Object.assign(server, { week: [], hours: [], types: [], rules: { min_notice_minutes: 5, booking_window_days: 120 }, requests: [], agenda: [], ended: [] });
  api.getCoachCalendar.mockImplementation(async (from, to) => ({
    from, to, timezone: 'UTC', generated_at: '', min_notice_minutes: 5, booking_window_days: 120, sessions: await give(server.week), stretches: [], full_days: [] }) as CoachCalendar);
  api.getAvailability.mockImplementation(() => give(server.hours));
  api.listSessionTypes.mockImplementation(() => give(server.types));
  api.getMyBookingOptions.mockImplementation(() => give(server.rules) as ReturnType<typeof api.getMyBookingOptions>);
  api.listMySessions.mockImplementation((_n, opts) => give(opts?.scope === 'past' ? server.ended : opts?.status?.includes('requested') ? server.requests : server.agenda));
});
afterEach(async () => { await cleanup(); for (const qc of clients.splice(0)) qc.clear(); });

describe.each<['the week' | 'the lists', Answer<CoachingSession[]>]>([['the week', []], ['the lists', refusal(404)]])('who cannot be booked, on %s', (_page, week) => {
  beforeEach(() => { server.week = week; });
  it.each<[string, Answer<AvailabilityWindow[]>, Answer<SessionType[]>, boolean]>([
    ['no hours and no type', [], [], true],
    ['hours, no type', [windowFor()], [], true],
    ['hours, the only type archived', [windowFor()], [type('st-1', true)], true],
    ['a type, no hours', [], [type()], true],
    ['hours only for an archived type', [windowFor('old')], [type(), type('old', true)], true],
    ['hours for every type, and a type', [windowFor()], [type()], false],
    ['hours for the active type', [windowFor('old'), windowFor('st-1')], [type(), type('old', true)], false],
    ['hours shorter than every type', [windowFor(null, 60)], [type('st-1', false, 90), type('st-2', false, 240), type('st-3', true, 30)], true],
    ['hours as long as the shortest type', [windowFor(null, 90)], [type('st-1', false, 90), type('st-2', false, 240)], false],
    ['hours long enough only for the other type', [windowFor('st-1', 60), windowFor('st-2', 480)], [type('st-1', false, 90), type('st-2', false, 481)], true],
    ['two short windows that touch: the server cuts each by itself', [windowFor(null, 60), windowFor(null, 60, 600)], [type('st-1', false, 90)], true],
    ['a type, the hours answer is no list', NO_LIST, [type()], false],
    ['hours, the types answer is no list', [windowFor()], NO_LIST, false],
    ['no hours, the types not read yet', [], 'waits', true],
    ['no type, the hours not read yet', 'waits', [], true],
    ['hours, the types not read yet', [windowFor()], 'waits', false],
    ['hours for one type, the types not read yet', [windowFor('st-1')], 'waits', false],
    ['a type, the hours not read yet', 'waits', [type()], false],
    ['neither read yet', 'waits', 'waits', false],
    ['hours, the types failed', [windowFor()], refusal(500), false],
    ['a type, the hours failed', refusal(500), [type()], false],
    ['both failed', offline, offline, false],
    ['not offered to this account', refusal(403), refusal(404), false],
  ])('%s', async (_name, hours, types, told) => {
    Object.assign(server, { hours, types });
    expect(stands(await mount())).toBe(told);
  });

  it('an account that is not a coach is asked nothing and sees the page of before', async () => {
    (useCurrentUser as jest.Mock).mockReturnValue({ id: 'owner-1', role: 'owner', email: 'o@example.com' });
    const r = await mount();
    expect(stands(r)).toBe(false);
    expect(seen(r, [NO_TODAY, ...EMPTY])).toEqual(week instanceof Error ? EMPTY : [NO_TODAY]);
    for (const read of READS) expect(read).not.toHaveBeenCalled();
  });

  it('while the first answers are on their way nothing is drawn that then goes, and a coach who can be booked gets the page of before', async () => {
    let answer: (rows: SessionType[]) => void = () => undefined;
    server.hours = [windowFor()];
    api.listSessionTypes.mockImplementation(() => new Promise((done) => { answer = done; }));
    const r = await mount();
    expect([seen(r, [SENTENCE, NO_TODAY, ...EMPTY]), today(r)]).toEqual([[], false]);
    expect(r.getByLabelText(/^Loading/)).toBeTruthy();
    await act(async () => answer([type()]));
    await settle();
    expect(seen(r, [SENTENCE, NO_TODAY, ...EMPTY])).toEqual(week instanceof Error ? EMPTY : [NO_TODAY]);
    expect(r.queryByLabelText(/^Loading/)).toBeNull();
  });

  it('a coach who could be booked when the phone last knew it does not wait: the page of before at once', async () => {
    const qc = newClient();
    qc.setQueryData(['scheduling', 'availability', 'coach-1'], [windowFor()], { updatedAt: Date.now() - HOUR });
    qc.setQueryData(['scheduling', 'sessionTypes', 'coach-1', 'all'], [type()], { updatedAt: Date.now() - HOUR });
    Object.assign(server, { hours: 'waits', types: 'waits' });
    const r = await mount(qc);
    expect(seen(r, [SENTENCE, NO_TODAY, ...EMPTY])).toEqual(week instanceof Error ? EMPTY : [NO_TODAY]);
  });
});

describe('the week around the steps', () => {
  it('hours shorter than every type: step 1 is the next one again, step 2 stays done, and no first booking is promised', async () => {
    Object.assign(server, { hours: [windowFor(null, 60)], types: [type('st-1', false, 90)] });
    const r = await mount();
    expect([stands(r), !!r.queryByTestId('calendar-set-hours'), seen(r, ['Your first booking lands here'])]).toEqual([true, true, []]);
    expect(['hours', 'types'].map((s) => r.getByTestId(`calendar-step-${s}`).props.accessibilityLabel.endsWith(', done'))).toEqual([false, true]);
  });

  const SHORT = 'Your hours are shorter than your sessions.';
  it('hours shorter than every type: step 1 says so under its words, and to a screen reader with the row', async () => {
    Object.assign(server, { hours: [windowFor(null, 60), windowFor('st-1', 75, 600)], types: [type('st-1', false, 90), type('st-2', false, 240), type('st-3', true, 30)] });
    const r = await mount();
    expect([r.queryAllByText(SHORT).length, r.getByTestId('calendar-step-hours').props.accessibilityLabel]).toEqual([1, `Set your weekly hours, ${SHORT}`]);
  });
  it('in every other state step 1 has no such line', async () => {
    const states: [string, Answer<AvailabilityWindow[]>, Answer<SessionType[]>, boolean][] = [
      ['no hours, no type', [], [], true], ['no hours, a type', [], [type()], true], ['hours, no type', [windowFor(null, 60)], [], true],
      ['hours, the only type archived', [windowFor(null, 60)], [type('st-1', true, 90)], true], ['short hours only for an archived type', [windowFor('old', 60)], [type('st-1', false, 90), type('old', true)], true],
      ['one window longer than the other type', [windowFor('st-1', 60), windowFor('st-2', 480)], [type('st-1', false, 90), type('st-2', false, 481)], true],
      ['no hours, the types not read yet', [], 'waits', true], ['no type, the hours not read yet', 'waits', [], true],
      ['short hours, the types not read yet', [windowFor(null, 60)], 'waits', false], ['hours as long as a type', [windowFor(null, 90)], [type('st-1', false, 90)], false],
    ];
    for (const [state, hours, types, told] of states) {
      Object.assign(server, { hours, types });
      const r = await mount();
      expect([state, stands(r), r.queryAllByText(SHORT).length, r.queryAllByLabelText(/shorter/).length]).toEqual([state, told, 0, 0]);
      await cleanup();
    }
  });

  it('a pull on the first Calendar of a coach who can be booked reads both again', async () => {
    Object.assign(server, { hours: [windowFor()], types: [type()] });
    const r = await mount();
    expect([stands(r), seen(r, ['Your first booking lands here']).length]).toEqual([false, 1]);
    server.hours = [];
    await pull(r);
    await settle();
    expect(stands(r)).toBe(true);
  });

  it('the answer to the last past session stays, with Today over it', async () => {
    server.ended = [session('scheduled', -8 * DAY)];
    api.completeSession.mockImplementation(async () => { server.ended = []; return session('completed', -8 * DAY); });
    const r = await mount();
    await fireEvent.press(r.getByTestId('coach-complete-scheduled-1'));
    await settle();
    expect([stands(r), today(r), r.queryAllByText(/^Marked done\./).length]).toEqual([true, true, 1]);
  });

  it('with nothing else to say the steps stand alone under the green top: no empty Today', async () => {
    const r = await mount();
    expect([seen(r, [SENTENCE, NO_TODAY]), today(r)]).toEqual([[SENTENCE], false]);
    expect(r.getAllByRole('header')).toHaveLength(2); // the week and the sentence
    expect(seen(r, ['Your first booking lands here'])).toEqual([]);
  });

  it.each<[string, () => Partial<typeof server>, string]>([
    ['a request', () => ({ week: [session('requested')], requests: [session('requested')] }), 'calendar-waiting'],
    ['a session of this week', () => ({ week: [session('scheduled', 0)] }), 'calendar-today'],
    ['a past session', () => ({ ended: [session('scheduled', -DAY)] }), 'coach-ended-scheduled-1'],
    ['a list that did not load', () => ({ ended: refusal(500) }), 'coach-ended-error'],
    ['a request for a later week', () => ({ requests: [session('requested', 9 * DAY)] }), 'calendar-waiting'],
    ['requests that did not load', () => ({ requests: refusal(500) }), 'coach-requests-error'],
  ])('with %s all of the week stands under the steps, as before', async (_name, over, part) => {
    Object.assign(server, over());
    const r = await mount();
    expect([stands(r), today(r), !!r.getByTestId(part)]).toEqual([true, true, true]);
  });

  it('another week has no steps, and says that it is empty', async () => {
    let left: (() => React.ReactNode) | undefined;
    const navigation = { addListener: () => () => undefined, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }), setOptions: (o: { headerLeft?: () => React.ReactNode }) => { left = o.headerLeft; } };
    const r = await render(<QueryClientProvider client={newClient()}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
    await settle();
    expect(stands(r)).toBe(true);
    const bar = await render(<>{left?.()}</>);
    await fireEvent.press(bar.getByLabelText('Next week'));
    await settle();
    expect([stands(r), seen(r, [NO_TODAY]), r.queryAllByText(/^No sessions from /).length]).toEqual([false, [], 1]);
  });
});

describe('the lists around the steps', () => {
  beforeEach(() => { server.week = refusal(404); });
  it('with no session of any kind the three empty cards and their heads are left out', async () => {
    const r = await mount();
    expect(seen(r, [SENTENCE, ...HEADS, ...EMPTY])).toEqual([SENTENCE]);
    expect(r.getByRole('header', { name: 'Calendar' })).toBeTruthy();
  });

  it.each<[string, () => Partial<typeof server>, string[]]>([
    ['a request', () => ({ requests: [session('requested')] }), EMPTY.slice(1)],
    ['a coming session', () => ({ agenda: [session('scheduled')] }), [EMPTY[0], EMPTY[2]]],
    ['a past session', () => ({ ended: [session('scheduled', -DAY)] }), EMPTY.slice(0, 2)],
  ])('with %s all three sections stand under the steps, as before', async (_name, over, empty) => {
    Object.assign(server, over());
    const r = await mount();
    expect(seen(r, HEADS)).toEqual(HEADS);
    expect(seen(r, EMPTY)).toEqual(empty);
    expect(r.getAllByRole('header').map((h) => h.props.children)).toEqual(['Calendar', SENTENCE, ...HEADS]);
  });

  it('"Refresh sessions" reads the hours and the types again as well', async () => {
    server.requests = [session('requested')];
    const r = await mount();
    expect(stands(r)).toBe(true);
    Object.assign(server, { hours: [windowFor()], types: [type()] });
    await fireEvent.press(r.getByText('Refresh sessions'));
    await settle();
    expect([stands(r), seen(r, HEADS)]).toEqual([false, HEADS]);
  });

  it('a list that did not load still says so under the steps', async () => {
    server.ended = refusal(500);
    let r = await mount();
    expect([stands(r), !!r.getByTestId('coach-ended-error')]).toEqual([true, true]);
    await cleanup();
    Object.assign(server, { ended: [], requests: offline });
    r = await mount();
    expect([stands(r), !!r.getByTestId('coach-requests-error')]).toEqual([true, true]);
  });

  it('the answer to the last request stays in sight', async () => {
    server.requests = [session('requested')];
    api.declineSession.mockImplementation(async () => { server.requests = []; return session('declined'); });
    const r = await mount();
    await fireEvent.press(r.getByLabelText('Decline Nina\'s request'));
    await settle();
    expect(r.queryByLabelText('Decline Nina\'s request')).toBeNull();
    expect(r.getByTestId('coach-request-message')).toBeTruthy();
    expect(stands(r)).toBe(true);
  });
});

it('what the phone had kept says nothing when today\u2019s read fails; what was read on this visit stands when a later read fails', async () => {
  const qc = newClient();
  qc.setQueryData(['scheduling', 'availability', 'coach-1'], [], { updatedAt: Date.now() - HOUR });
  qc.setQueryData(['scheduling', 'sessionTypes', 'coach-1', 'all'], [], { updatedAt: Date.now() - HOUR });
  Object.assign(server, { hours: offline, types: offline, rules: offline });
  expect(stands(await mount(qc))).toBe(false);
  await cleanup();
  Object.assign(server, { hours: [], types: [type()] });
  const next = newClient();
  const r = await mount(next);
  expect(r.queryByText(/notice/)).toBeNull(); // the rules were not read
  Object.assign(server, { hours: offline, types: offline });
  await act(async () => { await next.refetchQueries({ queryKey: ['scheduling'] }); });
  expect(stands(r)).toBe(true);
  expect(r.getByTestId('calendar-step-types').props.accessibilityLabel).toMatch(/, done$/);
});

it('the rules: their row is left out where they are not offered, and nothing is asked again while every answer is fresh', async () => {
  server.rules = refusal(404);
  const r = await mount();
  expect([stands(r), !!r.queryByTestId('calendar-step-rules')]).toEqual([true, false]);
  await cleanup();
  const qc = newClient();
  qc.setQueryData(['scheduling', 'availability', 'coach-1'], [windowFor()]);
  qc.setQueryData(['scheduling', 'sessionTypes', 'coach-1', 'all'], [type()]);
  jest.clearAllMocks();
  await mount(qc);
  for (const read of READS) expect(read).not.toHaveBeenCalled();
});

it('rules that the phone had kept from before say nothing while they are read', async () => {
  const qc = newClient();
  qc.setQueryData(['scheduling', 'bookingOptions'], { min_notice_minutes: 60, booking_window_days: 30 }, { updatedAt: Date.now() - HOUR });
  server.rules = 'waits';
  const r = await mount(qc);
  expect([stands(r), !!r.queryByTestId('calendar-step-rules'), r.queryAllByText(/notice/).length]).toEqual([true, true, 0]);
});

it('the only type is archived on a coach who could be booked: rules kept from before still say nothing while they are read', async () => {
  const qc = newClient();
  qc.setQueryData(['scheduling', 'bookingOptions'], { min_notice_minutes: 60, booking_window_days: 30 }, { updatedAt: Date.now() - HOUR });
  Object.assign(server, { hours: [windowFor()], types: [type()], rules: 'waits' });
  keep(qc, server.hours, server.types, 20_000);
  const r = await mount(qc);
  expect(stands(r)).toBe(false);
  await act(async () => { qc.setQueryData(['scheduling', 'sessionTypes', 'coach-1', 'all'], [type('st-1', true)]); });
  await settle();
  expect([stands(r), !!r.queryByTestId('calendar-step-rules'), r.queryAllByText(/notice/).length]).toEqual([true, true, 0]);
});

it('the saved user is enough: the steps do not wait for the read of who is signed in', async () => {
  (useCurrentUser as jest.Mock).mockReturnValue(null);
  await setUserCache({ id: 'coach-1', role: 'coach', email: 'sam@example.com' });
  try { expect(stands(await mount())).toBe(true); } finally { await clearUserCache(); }
});

describe('there and back, with the real stack and the real saves', () => {
  const nav = createNavigationContainerRef<ParamListBase>();
  const Stack = createNativeStackNavigator();
  let screenOf: Rendered;
  const save = async (label: string) => { await fireEvent.press(screenOf.getByLabelText(label)); await settle(); };
  /** The pages behind the steps, cut down to the saves the real ones make. */
  function Behind() {
    const hours = useSetAvailability('coach-1');
    const add = useCreateSessionType();
    const change = useUpdateSessionType();
    return (
      <>
        <Pressable accessibilityLabel="Save hours" onPress={() => hours.mutate({ windows: [windowFor() as never] })}><Text>Hours</Text></Pressable>
        <Pressable accessibilityLabel="Save no hours" onPress={() => hours.mutate({ windows: [] })}><Text>None</Text></Pressable>
        <Pressable accessibilityLabel="Add a type" onPress={() => add.mutate({ name: 'Call', duration_minutes: 30 })}><Text>Add</Text></Pressable>
        <Text testID="add">{add.isError ? 'refused' : add.isSuccess ? 'made' : ''}</Text>
        <Pressable accessibilityLabel="Archive it" onPress={() => change.mutate({ id: 'st-1', input: { archived: true } })}><Text>Archive</Text></Pressable>
      </>
    );
  }
  const PAGES = ['CoachAvailabilityEditor', 'CoachAppointmentTypes', 'CoachBookingOptions'];
  const open = async (qc = newClient()) => {
    screenOf = await render(
      <QueryClientProvider client={qc}>
        <NavigationContainer ref={nav}>
          <Stack.Navigator>
            <Stack.Screen name="CoachBookingInbox" component={CoachBookingInboxScreen as never} />
            {PAGES.map((name) => <Stack.Screen key={name} name={name} component={Behind} />)}
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>);
    await settle();
  };
  const press = async (id: string) => { await fireEvent.press(screenOf.getByTestId(id)); await settle(); };
  const back = async () => { await act(async () => nav.goBack()); await settle(); };
  const labels = () => ['hours', 'types'].map((s) => /, done$/.test(screenOf.getByTestId(`calendar-step-${s}`).props.accessibilityLabel));

  beforeEach(() => {
    api.setAvailability.mockImplementation(async (_id, input) => (server.hours = input.windows as AvailabilityWindow[]));
    api.createSessionType.mockImplementation(async () => { server.types = [type()]; return type(); });
    api.updateSessionType.mockImplementation(async () => { server.types = [type('st-1', true)]; return type('st-1', true); });
  });

  it('each step opens its page with the coach, and two fast taps open it once', async () => {
    await open();
    for (const [id, name, params] of [
      ['calendar-step-hours', PAGES[0], { coachId: 'coach-1' }], ['calendar-step-types', PAGES[1], { coachId: 'coach-1' }],
      ['calendar-step-rules', PAGES[2], undefined], ['calendar-set-hours', PAGES[0], { coachId: 'coach-1' }],
    ] as const) {
      const button = screenOf.getByTestId(id);
      await act(async () => { await fireEvent.press(button); await fireEvent.press(button); });
      expect(nav.getCurrentRoute()).toMatchObject({ name, ...(params ? { params } : {}) });
      expect(nav.getRootState().routes).toHaveLength(2);
      await back();
    }
  });

  it.each<[string, Answer<CoachingSession[]>]>([['the week', []], ['the lists', refusal(404)]])('on %s: hours, then a type: the steps change and leave by themselves; archived again they are back with step 1 done', async (_page, week) => {
    server.week = week;
    await open();
    await press('calendar-set-hours');
    await back(); // without a save nothing changes
    expect(labels()).toEqual([false, false]);
    await press('calendar-set-hours');
    await save('Save hours');
    await back();
    expect(labels()).toEqual([true, false]);
    expect(screenOf.queryByTestId('calendar-set-hours')).toBeNull();
    await press('calendar-step-types');
    await save('Add a type');
    await back();
    expect(seen(screenOf, [SENTENCE, NO_TODAY, ...EMPTY])).toEqual(week instanceof Error ? EMPTY : [NO_TODAY]);
    await act(async () => nav.navigate('CoachAppointmentTypes'));
    await save('Archive it');
    await back();
    expect(labels()).toEqual([true, false]);
    await press('calendar-step-hours');
    await save('Save no hours');
    await back();
    expect(labels()).toEqual([false, false]);
  });

  const there = async () => { await act(async () => nav.navigate('CoachBookingOptions')); await settle(); };
  const now = () => [stands(screenOf), screenOf.queryAllByLabelText(/, done$/).length, !!screenOf.queryByTestId('calendar-set-hours'), !!screenOf.queryByLabelText(/^Loading/)];

  it.each<[string, Answer<CoachingSession[]>, unknown[], unknown[]]>([
    ['the week, nothing set', [], [], []], ['the week, a type', [], [], [type()]], ['the week, hours', [], [windowFor()], []],
    ['the lists, nothing set', refusal(404), [], []], ['the lists, a type', refusal(404), [], [type()]], ['the lists, hours', refusal(404), [windowFor()], []],
  ])('%s: fresh answers from before the page opened stand while they are read again on the way back, and say nothing once that failed', async (_page, week, hours, types) => {
    Object.assign(server, { week, hours, types });
    const qc = newClient();
    keep(qc, hours, types, 20_000);
    await open(qc);
    const before = now();
    expect(before[0]).toBe(true);
    await there();
    Object.assign(server, { hours: 'waits', types: 'waits' });
    await back();
    expect(now()).toEqual(before);
    await act(async () => { await qc.cancelQueries(); });
    await there();
    Object.assign(server, { hours: offline, types: offline });
    await back();
    expect(stands(screenOf)).toBe(false);
  });

  it('older hours whose read was stopped by the way to their page say nothing on the way back', async () => {
    const qc = newClient();
    keep(qc, [], null, HOUR);
    server.hours = 'waits';
    await open(qc);
    expect(now()).toEqual([true, 0, false, false]); // no type settles it; nothing is said of the hours
    await press('calendar-step-hours');
    await back();
    expect(now()).toEqual([true, 0, false, false]);
  });

  it('rules that could not be read are asked again on the way back', async () => {
    server.rules = refusal(500);
    await open();
    expect([stands(screenOf), screenOf.queryAllByText(/notice/).length]).toEqual([true, 0]);
    server.rules = { min_notice_minutes: 60, booking_window_days: 30 };
    await there();
    await back();
    expect(screenOf.queryAllByText('Now 1 hour notice, up to 30 days ahead')).toHaveLength(1);
  });

  it('the answer to the last request goes with the visit: back on the lists the steps stand alone', async () => {
    Object.assign(server, { week: refusal(404), requests: [session('requested')] });
    api.declineSession.mockImplementation(async () => { server.requests = []; return session('declined'); });
    await open();
    await fireEvent.press(screenOf.getByLabelText('Decline Nina\'s request'));
    await settle();
    expect(seen(screenOf, HEADS)).toEqual(HEADS);
    await there();
    await back();
    expect([stands(screenOf), seen(screenOf, HEADS)]).toEqual([true, []]);
  });

  it('a type is made while the list of types was no list: the save stands, and nothing is claimed', async () => {
    Object.assign(server, { hours: [windowFor()], types: NO_LIST });
    api.createSessionType.mockImplementation(async () => type());
    await open();
    await act(async () => nav.navigate('CoachAppointmentTypes'));
    await save('Add a type');
    expect(screenOf.getByTestId('add').props.children).toBe('made');
    await back();
    expect(stands(screenOf)).toBe(false);
  });

  it('Back before the save has answered: the steps change when it has', async () => {
    let done: () => void = () => undefined;
    api.setAvailability.mockImplementation((_id, input) => new Promise((ok) => { done = () => { server.hours = input.windows as AvailabilityWindow[]; ok(server.hours); }; }));
    await open();
    await press('calendar-set-hours');
    await save('Save hours');
    await back();
    expect(labels()).toEqual([false, false]);
    await act(async () => done());
    await settle();
    expect(labels()).toEqual([true, false]);
  });

  it('what failed is asked again when the coach comes back; a coach who can be booked is not asked again', async () => {
    Object.assign(server, { hours: refusal(500), types: [type()], agenda: [session('scheduled')] });
    await open();
    expect(stands(screenOf)).toBe(false);
    server.hours = [];
    await act(async () => nav.navigate('CoachBookingOptions'));
    await back();
    await waitFor(() => expect(stands(screenOf)).toBe(true));
    server.hours = [windowFor()];
    await act(async () => nav.navigate('CoachBookingOptions'));
    await back();
    expect(stands(screenOf)).toBe(false);
    jest.clearAllMocks();
    await act(async () => nav.navigate('CoachBookingOptions'));
    await back();
    expect(api.getCoachCalendar).toHaveBeenCalled();
    for (const read of READS) expect(read).not.toHaveBeenCalled();
  });
});

it('another coach on the same phone never sees the steps of the one before', async () => {
  const qc = newClient();
  const r = await mount(qc);
  expect(stands(r)).toBe(true);
  (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-2', role: 'coach', email: 'kim@example.com' });
  Object.assign(server, { hours: 'waits', types: 'waits' });
  keep(qc, [], [], HOUR, 'coach-2'); // older than the visit: it says nothing of the second coach either
  await r.rerender(page(qc));
  await settle();
  expect(stands(r)).toBe(false);
  expect(api.getAvailability).toHaveBeenLastCalledWith('coach-2');
});
