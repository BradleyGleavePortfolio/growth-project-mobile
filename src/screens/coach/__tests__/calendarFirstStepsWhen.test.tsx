/**
 * COACH-CALENDAR-FIRST-M: when the first steps stand on the Calendar page. "Clients can't book you yet." is said only
 * when the app knows it, by the server's own rule: no active type, or no weekly window that counts for an active one.
 */
import React from 'react';
import { Pressable, Text } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AvailabilityWindow, CoachingSession, SessionType } from '../../../api/schedulingApi';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: jest.fn() }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: {
    listMySessions: jest.fn(), getAvailability: jest.fn(), setAvailability: jest.fn(), listSessionTypes: jest.fn(), createSessionType: jest.fn(),
    updateSessionType: jest.fn(), getMyBookingOptions: jest.fn(), declineSession: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useCreateSessionType, useSetAvailability, useUpdateSessionType } from '../../../hooks/useScheduling';
import CoachBookingInboxScreen from '../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const SENTENCE = 'Clients can\u2019t book you yet.';
const DAY = 24 * 60 * 60_000;
const windowFor = (session_type_id: string | null = null) => ({ id: 'w', coach_id: 'coach-1', day_of_week: 1, start_minute: 540, end_minute: 1020, session_type_id }) as AvailabilityWindow;
const type = (id = 'st-1', archived = false) => ({ id, coach_id: 'coach-1', name: 'Check-in call', duration_minutes: 30, archived_at: archived ? '2026-12-01T00:00:00Z' : null }) as SessionType;
const session = (status: CoachingSession['status'], from = DAY) => ({
  id: `${status}-1`, coach_id: 'coach-1', client_id: 'client-1', client_name: 'Nina Ortiz', title: 'Check-in call', status,
  start_at: new Date(Date.now() + from).toISOString(), end_at: new Date(Date.now() + from + 30 * 60_000).toISOString(), video_url: null,
}) as CoachingSession;
const refusal = (status: number) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: {} } });
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });

/** What the server answers; a test may change it between two reads. 'waits' never answers. */
type Answer<T> = T | Error | 'waits';
const server: { hours: Answer<AvailabilityWindow[]>; types: Answer<SessionType[]>; rules: Answer<object>; requests: Answer<CoachingSession[]>; agenda: CoachingSession[]; ended: Answer<CoachingSession[]> } =
  { hours: [], types: [], rules: {}, requests: [], agenda: [], ended: [] };
const give = <T,>(answer: Answer<T>): Promise<T> => (answer === 'waits' ? new Promise(() => undefined) : answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer));

const clients: QueryClient[] = [];
const newClient = () => { const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, retry: 1, gcTime: Infinity }, mutations: { retry: false } } }); clients.push(qc); return qc; };
const page = (qc: QueryClient) => <QueryClientProvider client={qc}><CoachBookingInboxScreen /></QueryClientProvider>;
const mount = async (qc = newClient()) => { const r = await render(page(qc)); await settle(); return r; };
type Rendered = Awaited<ReturnType<typeof mount>>;
const settle = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((done) => setTimeout(done, 0)); });
const stands = (r: Rendered) => r.queryAllByText(SENTENCE).length === 1;
const EMPTY = ['No pending requests.', 'No confirmed sessions coming up.', 'No past sessions waiting for an outcome.'];
const HEADS = ['Pending requests', 'Upcoming sessions', 'Past sessions'];
const seen = (r: Rendered, words: string[]) => words.filter((w) => r.queryByText(w));

beforeEach(() => {
  jest.clearAllMocks();
  (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-1', role: 'coach', email: 'sam@example.com' });
  Object.assign(server, { hours: [], types: [], rules: { min_notice_minutes: 5, booking_window_days: 120 }, requests: [], agenda: [], ended: [] });
  api.getAvailability.mockImplementation(() => give(server.hours));
  api.listSessionTypes.mockImplementation(() => give(server.types));
  api.getMyBookingOptions.mockImplementation(() => give(server.rules) as ReturnType<typeof api.getMyBookingOptions>);
  api.listMySessions.mockImplementation((_n, opts) => give(opts?.scope === 'past' ? server.ended : opts?.status?.includes('requested') ? server.requests : server.agenda));
});
afterEach(async () => { await cleanup(); for (const qc of clients.splice(0)) qc.clear(); });

describe('who cannot be booked', () => {
  it.each<[string, Answer<AvailabilityWindow[]>, Answer<SessionType[]>, boolean]>([
    ['no hours and no type', [], [], true],
    ['hours, no type', [windowFor()], [], true],
    ['hours, the only type archived', [windowFor()], [type('st-1', true)], true],
    ['a type, no hours', [], [type()], true],
    ['hours only for an archived type', [windowFor('old')], [type(), type('old', true)], true],
    ['hours for every type, and a type', [windowFor()], [type()], false],
    ['hours for the active type', [windowFor('old'), windowFor('st-1')], [type(), type('old', true)], false],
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
    expect(seen(r, EMPTY)).toEqual(EMPTY);
    for (const read of [api.getAvailability, api.listSessionTypes, api.getMyBookingOptions]) expect(read).not.toHaveBeenCalled();
  });
});

describe('the page around the steps', () => {
  it('with no session of any kind the three empty cards and their heads are left out', async () => {
    const r = await mount();
    expect(seen(r, [SENTENCE, ...HEADS, ...EMPTY])).toEqual([SENTENCE]);
    expect(r.getByRole('header', { name: 'Calendar' })).toBeTruthy();
  });

  it.each<[string, Partial<typeof server>, string[]]>([
    ['a request', { requests: [session('requested')] }, EMPTY.slice(1)],
    ['a coming session', { agenda: [session('scheduled')] }, [EMPTY[0], EMPTY[2]]],
    ['a past session', { ended: [session('scheduled', -DAY)] }, EMPTY.slice(0, 2)],
  ])('with %s all three sections stand under the steps, as before', async (_name, over, empty) => {
    Object.assign(server, over);
    const r = await mount();
    expect(seen(r, HEADS)).toEqual(HEADS);
    expect(seen(r, EMPTY)).toEqual(empty);
    expect(r.getAllByRole('header').map((h) => h.props.children)).toEqual(['Calendar', SENTENCE, ...HEADS]);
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
    await fireEvent.press(r.getByLabelText('Decline session Check-in call'));
    await settle();
    expect(r.queryByLabelText('Decline session Check-in call')).toBeNull();
    expect(r.getByTestId('coach-request-message')).toBeTruthy();
    expect(stands(r)).toBe(true);
  });

  it('while the first answers are on their way no empty card is drawn that then goes, and a coach who can be booked gets the page of before', async () => {
    let answer: (rows: SessionType[]) => void = () => undefined;
    server.hours = [windowFor()];
    api.listSessionTypes.mockImplementation(() => new Promise((done) => { answer = done; }));
    const r = await mount();
    expect(seen(r, [SENTENCE, ...EMPTY])).toEqual([]);
    expect(r.getByLabelText('Loading')).toBeTruthy();
    await act(async () => answer([type()]));
    await settle();
    expect(seen(r, [SENTENCE, ...EMPTY])).toEqual(EMPTY);
    expect(r.queryByLabelText('Loading')).toBeNull();
  });
});

it('offline with an older answer the steps stand by that answer', async () => {
  const qc = newClient();
  qc.setQueryData(['scheduling', 'availability', 'coach-1'], [], { updatedAt: Date.now() - DAY });
  qc.setQueryData(['scheduling', 'sessionTypes', 'coach-1', 'all'], [type()], { updatedAt: Date.now() - DAY });
  Object.assign(server, { hours: offline, types: offline, rules: offline });
  const r = await mount(qc);
  expect(stands(r)).toBe(true);
  expect(r.getByTestId('calendar-step-types').props.accessibilityLabel).toMatch(/, done$/);
  expect(r.queryByText(/notice/)).toBeNull();
});

it('the rules: their row is left out where they are not offered, and they are not read for a coach who can be booked', async () => {
  server.rules = refusal(404);
  const r = await mount();
  expect([stands(r), r.queryByTestId('calendar-step-rules')]).toEqual([true, null]);
  await cleanup();
  const qc = newClient();
  qc.setQueryData(['scheduling', 'availability', 'coach-1'], [windowFor()]);
  qc.setQueryData(['scheduling', 'sessionTypes', 'coach-1', 'all'], [type()]);
  jest.clearAllMocks();
  await mount(qc);
  // Both answers are fresh: nothing is asked again.
  for (const read of [api.getAvailability, api.listSessionTypes, api.getMyBookingOptions]) expect(read).not.toHaveBeenCalled();
});

describe('there and back, with the real stack and the real saves', () => {
  const nav = createNavigationContainerRef<ParamListBase>();
  const Stack = createNativeStackNavigator();
  const save = async (label: string) => { await fireEvent.press(screenOf.getByLabelText(label)); await settle(); };
  let screenOf: Rendered;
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
        <Pressable accessibilityLabel="Archive it" onPress={() => change.mutate({ id: 'st-1', input: { archived: true } })}><Text>Archive</Text></Pressable>
      </>
    );
  }
  const PAGES = ['CoachAvailabilityEditor', 'CoachAppointmentTypes', 'CoachBookingOptions'];
  const open = async () => {
    screenOf = await render(
      <QueryClientProvider client={newClient()}>
        <NavigationContainer ref={nav}>
          <Stack.Navigator>
            <Stack.Screen name="CoachBookingInbox" component={CoachBookingInboxScreen} />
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

  it('hours, then a type: the steps change and leave by themselves; archived again they are back with step 1 done', async () => {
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
    expect(seen(screenOf, [SENTENCE, ...EMPTY])).toEqual(EMPTY);
    await act(async () => nav.navigate('CoachAppointmentTypes'));
    await save('Archive it');
    await back();
    expect(labels()).toEqual([true, false]);
    await press('calendar-step-hours');
    await save('Save no hours');
    await back();
    expect(labels()).toEqual([false, false]);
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

  it('a read that failed is asked again when the coach comes back, one that did not fail is not', async () => {
    Object.assign(server, { hours: refusal(500), types: [type()] });
    await open();
    expect(stands(screenOf)).toBe(false);
    server.hours = [];
    api.listSessionTypes.mockClear();
    await act(async () => nav.navigate('CoachBookingOptions'));
    await back();
    await waitFor(() => expect(stands(screenOf)).toBe(true));
    expect(api.listSessionTypes).not.toHaveBeenCalled();
  });
});

it('another coach on the same phone never sees the steps of the one before', async () => {
  const qc = newClient();
  const r = await mount(qc);
  expect(stands(r)).toBe(true);
  (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-2', role: 'coach', email: 'kim@example.com' });
  Object.assign(server, { hours: 'waits', types: 'waits' });
  await r.rerender(page(qc));
  await settle();
  expect(stands(r)).toBe(false);
  expect(api.getAvailability).toHaveBeenLastCalledWith('coach-2');
});
