/** LS lens, round 1 of growth-project-mobile#1292: the road from the client's file to a sent change and back, and who may not go it. */
jest.mock('../screens/coach/ClientDetailScreen', () => jest.requireActual('../screens/coach/ClientDetailScreen.before'));
jest.mock('../screens/coach/client-detail/useThisWeek', () => jest.requireActual('../screens/coach/client-detail/useThisWeek.before'));
jest.mock('../screens/coach/client-detail/StyleCFile', () => jest.requireActual('../screens/coach/client-detail/StyleCFile.before'));
jest.mock('../screens/coach/client-detail/ClientPlanNow', () => jest.requireActual('../screens/coach/client-detail/ClientPlanNow.before'));
jest.mock('../screens/coach/client-detail/thisWeek', () => jest.requireActual('../screens/coach/client-detail/thisWeek.before'));
jest.mock('../screens/coach/client-plan/ClientPlanScreen', () => jest.requireActual('../screens/coach/client-plan/ClientPlanScreen.before'));
jest.mock('../screens/coach/client-plan/planWeek', () => jest.requireActual('../screens/coach/client-plan/planWeek.before'));
jest.mock('../screens/coach/client-plan/planSend', () => jest.requireActual('../screens/coach/client-plan/planSend.before'));
jest.mock('../screens/coach/client-plan/PlanExercisePage', () => jest.requireActual('../screens/coach/client-plan/PlanExercisePage.before'));
jest.mock('../screens/coach/programs/ProgramUi', () => jest.requireActual('../screens/coach/programs/ProgramUi.before'));
import React from 'react';
import { Alert, AppState, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import { WorkoutsTab } from '../screens/coach/client-detail/WorkoutsTab';
import { makeStyles } from '../screens/coach/client-detail/styles';
import { testColors } from '../screens/client/wearables/recoveryTestColors';
import { FileHead } from '../screens/coach/client-detail/StyleCFile';
import { workoutWeek } from '../screens/coach/client-detail/thisWeek';
import ClientPlanScreen from '../screens/coach/client-plan/ClientPlanScreen';
import type { ClientsStackParamList } from '../navigation/CoachNavigator';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

const mockFlags = { coachTabsV2: true };
const mockPlan = jest.fn(), mockPost = jest.fn(), mockWeek = jest.fn(), mockDays = jest.fn(), mockSummary = jest.fn(), mockPut = jest.fn();
jest.mock('../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default, semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-test', name: 'Sam Carter' }) }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false, bodyWeight: {} }) }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string, config?: { params?: { week?: string } }) => (/planned-workouts$/.test(url) ? mockPlan(url)
      : /plan-days$/.test(url) ? { data: await mockDays(url.split('/')[3], config?.params?.week ?? 'now') } : { data: [] }),
    post: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPut(...a),
  },
  coachApi: {
    getClientWeek: (...a: unknown[]) => mockWeek(...a),
    getClientSummary: (id: string) => mockSummary(id),
    getClientTimeline: async () => ({ data: { meals: [], checkIns: [], weights: [] } }),
    getClients: async () => ({ data: ['client-a', 'client-b'].map((id) => ({ id, name: id, role: 'student', archived_at: null })) }),
  },
}));
jest.mock('../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForClient: async () => ({ data: null }) } }));
jest.mock('../components/coach/ai-entry/AdjustForClient', () => ({ AdjustForClientEntry: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

/** The client's week, Monday Dec 28 to Sunday Jan 3; today is Tuesday the 29th. Two programs side by side, one workout by itself. */
const MONDAY = '2026-12-28', TODAY = '2026-12-29';
const row = (id: string, day: string, name: string, program: string | null, state = day < TODAY ? 'missed' : 'open') => ({
  id, day, name, type: 'strength', program: program ? { id: program, name: program === 'p1' ? 'Strength foundations' : 'Hypertrophy', week: 3, weeks: 8 } : null, program_day: 1, state,
  can_change: state === 'open' || state === 'missed', version: 'v1', note: null, kept_earlier: false, removed: [],
  exercises: [{ order: 1, exercise_external_id: 'squat', key: 'squat', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false }],
});
type Row = ReturnType<typeof row>;
const monday = (day: string) => { const d = new Date(`${day}T00:00:00Z`); return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10); };
let rows: Row[];
let aheadComplete: boolean;
let now: string, can: string[];
/** As the server: the asked week, and every open day from today on, in order. */
const daysOf = (_client: string, asked: string) => {
  const week = asked === 'now' ? MONDAY : monday(asked);
  return {
    week_start: week, today: now, can, days: rows.filter((r) => monday(r.day) === week), ahead_complete: aheadComplete,
    ahead: rows.filter((r) => r.state === 'open' && r.day >= now && r.name !== 'beyond the 200').map((r) => ({ id: r.id, day: r.day, program_id: r.program?.id ?? null, program_day: 1, keys: ['squat'] })),
  };
};
const program = (extra: object = {}) => ({ id: 'p1', name: 'Strength foundations', from: 'you', first_on: '2026-12-07', last_on: '2027-02-04', workouts: 24, done: 9, left: 15, missed: 1, ...extra });
const OTHER = program({ id: 'p2', name: 'Hypertrophy', first_on: '2027-02-02', last_on: '2027-03-11' });
const PUSH = { id: 'push', name: 'Push day', from: 'you', planned_on: '2027-01-02' };
const plan = (programs: object[], single_workouts: object[] = []) => ({ data: { programs, single_workouts, single_workouts_total: single_workouts.length, programs_on_same_days: 0 } });
const week = (extra: object = {}) => ({ data: { week_start: MONDAY, today: TODAY, assignments: [{ day: '2026-12-28' }, { day: TODAY }, { day: '2027-01-02' }], can_edit_days: true, ...extra } });
const refusal = (status: number) => Object.assign(new Error(String(status)), { response: { status, data: {} } });

const Stack = createNativeStackNavigator<ClientsStackParamList>();
let ref: ReturnType<typeof createNavigationContainerRef<ClientsStackParamList>>;
let client: QueryClient;
let front: Set<(s: string) => void>;
const settle = (what: () => unknown = () => undefined) => act(async () => { await what(); for (let i = 0; i < 20; i += 1) await Promise.resolve(); await jest.advanceTimersByTimeAsync(50); });
const open = async (params: object = {}, tab: 'Workouts' | 'This week' = 'Workouts') => {
  ref = createNavigationContainerRef<ClientsStackParamList>();
  const v = await render(
    <QueryClientProvider client={client}>
      <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
        <NavigationContainer ref={ref} initialState={{ routes: [{ name: 'ClientsList' }, { name: 'ClientDetail', params: { clientId: 'client-a', clientName: 'Maya Lopez', ...params } }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="ClientsList" component={() => null} />
            <Stack.Screen name="ClientDetail" component={ClientDetailScreen} />
            <Stack.Screen name="ClientPlan" component={ClientPlanScreen as React.ComponentType} />
            <Stack.Screen name="ClientMessages" component={() => null} />
          </Stack.Navigator>
        </NavigationContainer>
      </SafeAreaInsetsContext.Provider>
    </QueryClientProvider>,
  );
  await settle();
  if (tab === 'Workouts') { await fireEvent.press(v.getByLabelText('Workouts')); await settle(); }
  return v;
};
const day = (d: number) => screen.queryByTestId(`file-day-${d}`);
const strip = () => [0, 1, 2, 3, 4, 5, 6].map((d) => day(d)?.props);
const edits = () => screen.queryAllByLabelText(/^Edit /).map((b) => b.props.accessibilityLabel);
const press = async (label: string | RegExp) => { await fireEvent.press(screen.getByLabelText(label)); await settle(); };
const pages = () => ref.getRootState().routes.map((r) => r.name);
/** The page of the days that is open: what the way in told it, and what it shows. */
const inside = () => {
  const route = ref.getCurrentRoute()!;
  const page = within(screen.getByTestId('plan-day'));
  return { params: route.params, title: page.getByTestId('plan-day-title').props.children, chosen: page.getAllByRole('button').filter((b) => b.props.accessibilityState?.selected).map((b) => b.props.accessibilityLabel) };
};
const back = () => settle(() => ref.goBack());

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-30T05:30:00Z') }); // for the coach it is another day already
  mockFlags.coachTabsV2 = true;
  rows = [
    row('mon', '2026-12-28', 'Upper body', 'p1'), row('tue', TODAY, 'Full body A', 'p1'), row('push', '2027-01-02', 'Push day', null),
    row('next', '2027-01-05', 'Full body B', 'p1'), row('h1', '2027-02-02', 'Chest and back', 'p2'), row('last', '2027-02-04', 'Lower body', 'p1'), row('h2', '2027-03-11', 'Legs', 'p2'),
  ];
  aheadComplete = true; now = TODAY; can = ['save']; // what is live today: no later days yet
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } }); // as the app's own
  mockPlan.mockReset().mockResolvedValue(plan([program(), OTHER], [PUSH]));
  mockPost.mockReset().mockResolvedValue({ data: { removed: 15, kept: 9 } });
  // A server that keeps what it was sent: the numbers of the day of the path, for that client, on that version.
  mockPut.mockReset().mockImplementation(async (url: string, body: { version: string; exercises?: Array<{ from?: number; reps_or_duration_seconds?: number }> }) => {
    const id = url.split('/').pop();
    const d = rows.find((r) => r.id === id);
    if (!d) throw refusal(404);
    if (d.version !== body.version) throw Object.assign(new Error('409'), { response: { status: 409, data: { code: 'day_changed' } } });
    const next = { ...d, version: `${d.version}+`, exercises: d.exercises.map((e) => { const s = body.exercises?.find((x) => x.from === e.order); return s?.reps_or_duration_seconds ? { ...e, reps_or_duration_seconds: s.reps_or_duration_seconds, was: { reps_or_duration_seconds: 10 } as never } : e; }) };
    rows = rows.map((r) => (r.id === id ? next : r));
    return { data: { change_id: 'c', day: next, changed: [id], stayed: [] } };
  });
  mockWeek.mockReset().mockResolvedValue(week());
  mockSummary.mockReset().mockImplementation(async (id: string) => ({ data: { client_name: id === 'client-a' ? 'Maya Lopez' : 'Noah Kim', profile: {}, today: {}, open_safety_alert: null } }));
  mockDays.mockReset().mockImplementation(async (id: string, asked: string) => daysOf(id, asked));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  front = new Set();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => { front.add(cb); return { remove: () => front.delete(cb) }; }) as never);
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });


const SQUAT = /^Back squat, 3 sets of/;
/** The squat opened, one rep more, Done. */
const oneMore = async () => { await press(SQUAT); await press('Increase reps'); await settle(() => fireEvent.press(screen.getByTestId('plan-exercise-done'))); };
const send = () => settle(() => fireEvent.press(screen.getByTestId('plan-send')));
const there = (words: string | RegExp) => screen.queryAllByText(words).length;
const seconds = async (n: number) => { for (let i = 0; i < n; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(1_000); }); };
const asked = () => (Alert.alert as jest.Mock).mock.calls.filter(([t]) => t === 'Discard changes?');
const choose = async (what: string) => { const [, , buttons] = asked().at(-1)!; await settle(() => buttons.find((b: { text: string }) => b.text === what).onPress?.()); };
const before = () => JSON.stringify(rows);

describe('the whole road', () => {
  it('Edit on a program that starts in five weeks: change, Send, back, and in again: the client, the day and the version of that workout alone', async () => {
    await open();
    const others = rows.filter((r) => r.id !== 'h1');
    await press('Edit Hypertrophy');
    expect(inside()).toMatchObject({ title: 'Chest and back', chosen: ['Tuesday 2, planned, Chest and back'] });
    await oneMore();
    expect(screen.getByTestId('plan-send')).toHaveTextContent('Send to Maya');
    await send();
    expect(mockPut.mock.calls.map(([url, sent, config]) => [url, sent, typeof config.headers['Idempotency-Key']])).toEqual([
      ['/coach/clients/client-a/plan-days/h1', { version: 'v1', exercises: [{ from: 1, reps_or_duration_seconds: 11 }] }, 'string']]);
    expect([there('Changed for Maya'), there('3 \u00d7 11'), screen.queryByTestId('plan-send'), rows.filter((r) => r.id !== 'h1')]).toEqual([1, 1, null, others]);
    await back(); // nothing is unsent: no question
    expect([asked().length, pages(), mockWeek.mock.calls.length, mockPlan.mock.calls.length, edits().length]).toEqual([0, ['ClientsList', 'ClientDetail'], 2, 2, 3]);
    await seconds(10);
    await press('Edit Hypertrophy');
    expect([inside().title, there('3 \u00d7 11'), there('Changed for Maya \u00b7 was 3 \u00d7 10')]).toEqual(['Chest and back', 1, 1]);
  });
  it('a day of the strip, a change that is not sent: Back asks, Keep editing keeps, Discard goes to the file and nothing is sent', async () => {
    await open({}, 'This week');
    const stood = before();
    await settle(() => fireEvent.press(day(5)!));
    await oneMore();
    await press('Back');
    expect([asked().length, pages().length]).toEqual([1, 3]);
    await choose('Keep editing');
    expect([pages().length, there('3 \u00d7 11')]).toEqual([3, 1]);
    await press('Back');
    await choose('Discard changes');
    expect([pages(), mockPut.mock.calls.length, before() === stood, mockWeek.mock.calls.length]).toEqual([['ClientsList', 'ClientDetail'], 0, true, 2]);
  });
  it('a day with two workouts: the strip shows both, and the one that is chosen is the one that is sent', async () => {
    rows = [row('extra', TODAY, 'Mobility', null), ...rows];
    await open();
    await press('Tue 29 today');
    expect(inside().title).toBe('Tuesday has 2 workouts.');
    await press(/^Full body A, /);
    await oneMore();
    await send();
    expect(mockPut.mock.calls.map(([url]) => url)).toEqual(['/coach/clients/client-a/plan-days/tue']);
  });
});

describe('who may not', () => {
  it('the client leaves between Edit and Send: no word of a connection, no button; back without a question, and both ways in are gone with the plan', async () => {
    await open();
    await press('Edit Push day');
    await oneMore();
    mockPut.mockRejectedValue(refusal(403));
    mockDays.mockRejectedValue(refusal(403));
    mockWeek.mockRejectedValue(refusal(404));
    mockPlan.mockRejectedValue(refusal(403));
    await send();
    await settle();
    expect([there('The plan did not load.'), there(/did not save/), screen.queryByTestId('plan-send')]).toEqual([1, 0, null]);
    await back();
    expect([asked().length, pages(), day(0), edits(), screen.queryByTestId('client-plan-now')]).toEqual([0, ['ClientsList', 'ClientDetail'], null, [], null]);
  });
  it('the week says no by the time the coach is back: a strip to look at, no Edit', async () => {
    await open();
    await press('Edit Push day');
    mockWeek.mockResolvedValue(week({ can_edit_days: false }));
    await back();
    expect([day(1)!.props.accessibilityRole, day(1)!.props.accessibilityHint, edits()]).toEqual(['text', undefined, []]);
  });
  it('the file of a second client over the open page of the first: each door leads to its own client, and the first page is as it was', async () => {
    await open();
    await press('Edit Push day');
    await settle(() => ref.navigate({ name: 'ClientDetail', params: { clientId: 'client-b', clientName: 'Noah Kim' }, merge: false } as never));
    await settle(() => fireEvent.press(screen.getAllByTestId('file-day-1').at(-1)!));
    expect(ref.getCurrentRoute()).toMatchObject({ name: 'ClientPlan', params: { clientId: 'client-b', clientName: 'Noah Kim', day: TODAY } });
    await back(); await back();
    expect(ref.getCurrentRoute()).toMatchObject({ name: 'ClientPlan', params: { clientId: 'client-a', workoutId: 'push' } });
  });
});

describe('which day', () => {
  it('the read of the far week fails: Try again leads to the workout, not to a rest day and not to this week', async () => {
    await open();
    mockDays.mockImplementation(async (id: string, w: string) => { if (w !== 'now') throw refusal(400); return daysOf(id, w); });
    await press('Edit Hypertrophy');
    await seconds(3);
    expect([there('The plan did not load.'), there('Rest day')]).toEqual([1, 0]);
    mockDays.mockImplementation(async (id: string, w: string) => daysOf(id, w));
    await press('Try again');
    await seconds(1);
    expect(inside()).toMatchObject({ title: 'Chest and back', chosen: ['Tuesday 2, planned, Chest and back'] });
  });
  it("the client finishes today's workout after the coach has seen the week: Edit ends at the next open one", async () => {
    await open();
    await press('Edit Strength foundations');
    expect(inside().title).toBe('Full body A');
    await back();
    rows = rows.map((r) => (r.id === 'tue' ? { ...r, state: 'done', can_change: false } : r));
    await seconds(10);
    await press('Edit Strength foundations');
    await seconds(2);
    expect(inside()).toMatchObject({ title: 'Full body B', chosen: ['Tuesday 5, planned, Full body B'] });
  });
  it('a program that ends inside this week: the next open one of it, and with that one done the missed Monday', async () => {
    rows = [row('mon', '2026-12-28', 'Upper body', 'p1'), row('tue', TODAY, 'Full body A', 'p1'), row('push', '2027-01-02', 'Push day', null)];
    mockPlan.mockResolvedValue(plan([program({ last_on: TODAY, left: 2 })], [PUSH]));
    await open();
    await press('Edit Strength foundations');
    expect(inside().title).toBe('Full body A');
    await back();
    rows = rows.map((r) => (r.id === 'tue' ? { ...r, state: 'done', can_change: false } : r));
    await seconds(10);
    await press('Edit Strength foundations');
    await seconds(2);
    expect(inside()).toMatchObject({ title: 'Upper body', chosen: ['Monday 28, missed, Upper body'] });
  });
  it('NOTE: the only one left was missed two weeks before the last day, which is done: the finished last day opens', async () => {
    rows = [row('miss', '2026-12-08', 'Upper body', 'p1'), { ...row('end', '2026-12-22', 'Lower body', 'p1'), state: 'done', can_change: false }];
    mockPlan.mockResolvedValue(plan([program({ last_on: '2026-12-22', left: 1, missed: 1 })]));
    await open();
    await press('Edit Strength foundations');
    expect([inside().title, there('Done.')]).toEqual(['Lower body', 1]);
  });
  it('NOTE: a door and Back in one moment', async () => {
    await open();
    const [a, b] = ['Edit Push day', 'Back'].map((l) => screen.getAllByLabelText(l)[0].props.onClick);
    await act(async () => { a({ stopPropagation: () => undefined }); b({ stopPropagation: () => undefined }); });
    await settle();
    expect(pages()[0]).toBe('ClientsList');
    expect(['ClientsList,ClientDetail', 'ClientsList,ClientPlan', 'ClientsList,ClientDetail,ClientPlan']).toContain(pages().join());
    process.stdout.write(`LS door and Back: ${pages().join()}\n`);
  });
});

describe('on the phone', () => {
  it.each([320, 344, 360].flatMap((w) => [1, 1.3, 2].map((f) => [w, f])))('%i wide, text times %d: while a removal runs, and after it failed, no button leaves the page and Edit stays whole', async (width, fontScale) => {
    mockPlan.mockResolvedValue(plan([program({ name: 'Strength foundations for people who are new to the gym' })]));
    const tab = (
      <QueryClientProvider client={client}>
        <WorkoutsTab {...({ plan: { clientId: 'client-a', today: TODAY, reload: 0, onChanged: () => undefined, onEdit: () => undefined } } as object)}
          colors={testColors} styles={makeStyles(testColors)} clientName="Alexandria-Josephine Reyes" workoutSessions={[]} onBuildWithAi={() => undefined} />
      </QueryClientProvider>
    );
    const v = await render(tab);
    await settle();
    let fail: (e: unknown) => void = () => undefined;
    mockPost.mockReturnValue(new Promise((_, no) => { fail = no; }));
    await fireEvent.press(screen.getByLabelText('Remove'));
    await settle((Alert.alert as jest.Mock).mock.calls.at(-1)[2][1].onPress);
    const at = (label: RegExp) => onPhone(v.container.children as unknown as Part[], { width: width - 48, height: 844, fontScale }).filter(({ part }) => part.props.accessibilityRole === 'button' && label.test(String(part.props.accessibilityLabel)));
    for (const label of [/^Edit /, /^Removing$/]) for (const b of at(label)) expect([b.x >= -0.5, b.x + b.width <= width - 47.5, b.height > 43.9, b.width > 43.9]).toEqual([true, true, true, true]);
    expect([at(/^Edit /).length, at(/^Removing$/).length]).toEqual([1, 1]);
    await settle(() => fail(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })));
    const [e] = at(/^Edit /);
    expect([e.x >= -0.5, e.x + e.width <= width - 47.5, e.height > 43.9]).toEqual([true, true, true]);
  });
  it.each([320, 344, 375, 430, 768].flatMap((w) => [1, 1.3, 2].map((f) => [w, f])))('%i wide, text times %d: the seven marks stand even, the first as far from the left edge as the last from the right, a rest day and a missed one too', async (width, fontScale) => {
    const v = await render(<FileHead name="Alexandria-Josephine Reyes" onBack={() => undefined} onDay={() => undefined} week={workoutWeek({ week_start: MONDAY, today: '2026-12-30', assignments: [{ day: MONDAY }, { day: TODAY, completed_at: 'x' }, { day: '2027-01-03' }] }, true)} />);
    const all = onPhone([v.toJSON() as unknown as Part], { width, height: 844, fontScale });
    const marks = all.filter((p) => p.part.props.accessibilityRole === 'text' && /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d/.test(String(p.part.props.accessibilityLabel)));
    expect(marks).toHaveLength(7);
    const x = marks.map((p) => p.x + p.width / 2);
    expect(Math.abs(x[0] - (width - x[6]))).toBeLessThan(1);
    const steps = x.slice(1).map((c, i) => c - x[i]);
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(1);
    expect(marks.every((p) => p.x >= 0 && p.x + p.width <= width)).toBe(true);
  });
});
