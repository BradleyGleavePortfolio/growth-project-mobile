/**
 * LS lens, round 1 of growth-project-mobile#1215: one client's words on the wrong workout, the wrong client, or in the wrong
 * place. All of it holds but the four cases named "OPEN" (none blocks the merge; the AUDIT says which is what): they are red.
 */
import React from 'react';
import { Alert, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import type { ClientsStackParamList, CoachTabParamList } from '../navigation/CoachNavigator';
import { coachApi } from '../services/api';
import { useCoachStore } from '../store/coachStore';
import { getTodayString } from '../utils/date';
import { mapCoachWorkoutSessions } from '../utils/workout/workoutLogging';
import { loggedWorkoutEditPayload, loggedWorkoutExercises, completedExercisePayload, type LoggedWorkout } from '../screens/client/active-workout/sessionQuality';
import { onPhone, type Part } from '../testSupport/phoneScreen';
import { WorkoutsTab } from '../screens/coach/client-detail/WorkoutsTab';
import { makeStyles } from '../screens/coach/client-detail/styles';
import { testColors } from '../screens/client/wearables/recoveryTestColors';

jest.mock('../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), mediumImpact: jest.fn(), softImpact: jest.fn(), success: jest.fn(), error: jest.fn() },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default,
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-test' }) }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../services/api', () => ({ coachApi: {
  getClientSummary: jest.fn(), getClientTimeline: jest.fn(), getClientWeek: jest.fn(), getClients: jest.fn(),
} }));
jest.mock('../services/commandCenterApi', () => ({ commandCenterApi: { dismissAlert: jest.fn() } }));
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn() } }));
jest.mock('../components/coach/ai-entry/AdjustForClient', () => ({ AdjustForClientEntry: () => null }));
jest.mock('../screens/coach/client-detail/SummaryTab', () => ({ SummaryTab: () => null }));
jest.mock('../screens/coach/client-detail/FoodLogReviewSection', () => ({ FoodLogReviewSection: () => null }));
jest.mock('../screens/coach/client-detail/TimelineTab', () => ({ TimelineTab: () => null }));
jest.mock('../screens/coach/client-detail/ProgressTab', () => ({ ProgressTab: () => null }));
jest.mock('../screens/coach/client-detail/HealthFitnessTab', () => ({ HealthFitnessTab: () => null }));
jest.mock('../screens/coach/client-detail/SleepRecoveryTab', () => ({ SleepRecoveryTab: () => null }));
jest.mock('../screens/coach/client-detail/WeeklySummaryTab', () => ({ WeeklySummaryTab: () => null }));
jest.mock('../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

type Extra = Record<string, unknown>;
const set = (day: string | null, extra: Extra = {}) => ({ id: `s-${day}`, exercise_name: 'Back squat', sets_completed: 3,
  weight_per_set: [185, 185, 185], reps_per_set: [5, 5, 5], notes: '', plan_assignment_id: day, ...extra });
const workout = (id: string, exercises: unknown[], extra: Extra = {}) => ({ id, workout_name: 'Lower A', date: '2026-12-21T00:00:00.000Z',
  created_at: '2026-12-21T18:00:00.000Z', duration_minutes: 52, notes: '', exercises, ...extra });
const answer = (recent_workouts: unknown[], recent_assignments: unknown[] = []) => ({
  data: { client_name: 'x', profile: null, today: {}, open_safety_alert: null, weight_logs: [], recent_workouts, recent_assignments },
});
const read = coachApi.getClientSummary as jest.Mock;

const Tab = createBottomTabNavigator<CoachTabParamList>();
const Clients = createNativeStackNavigator<ClientsStackParamList>();
const ref = createNavigationContainerRef<CoachTabParamList>();
const Nothing = () => null;
const ClientsTab = () => (
  <Clients.Navigator screenOptions={{ headerShown: false }}>
    <Clients.Screen name="ClientsList" component={Nothing} />
    <Clients.Screen name="ClientDetail" component={ClientDetailScreen} />
  </Clients.Navigator>
);
const mount = () => render(
  <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
    <NavigationContainer ref={ref} initialState={{ index: 1, routes: [{ name: 'Messages' }, { name: 'ClientsStack',
      state: { index: 1, routes: [{ name: 'ClientsList' }, { name: 'ClientDetail', params: { clientId: 'A', clientName: 'Ann Alder', initialTab: 'workouts' } }] } }] }}>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Messages" component={Nothing} />
        <Tab.Screen name="ClientsStack" component={ClientsTab} />
      </Tab.Navigator>
    </NavigationContainer>
  </SafeAreaInsetsContext.Provider>,
);
const settle = () => act(async () => undefined);
const go = async (screen: string, params?: object) => { await act(async () => { (ref.navigate as (n: string, p: object) => void)('ClientsStack', { screen, params }); }); await settle(); };
const openB = () => go('ClientDetail', { clientId: 'B', clientName: 'Ben Birch', initialTab: 'workouts' });

beforeEach(() => {
  jest.clearAllMocks();
  useCoachStore.getState().reset();
  read.mockReset();
  (coachApi.getClientTimeline as jest.Mock).mockResolvedValue({ data: {} });
  (coachApi.getClientWeek as jest.Mock).mockResolvedValue({ data: { week_start: '2026-12-21', today: getTodayString(), assignments: [] } });
  (coachApi.getClients as jest.Mock).mockResolvedValue({ data: ['A', 'B'].map((id) => ({ id, name: id, role: 'student', archived_at: null })) });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('two clients', () => {
  const slow = () => { const later: Record<string, (v: unknown) => void> = {}; read.mockImplementation((id: string) => new Promise((yes) => { later[id] = yes; })); return later; };
  const wordsOf = (id: string) => answer([workout(`w-${id}`, [set(`d-${id}`)])], [{ id: `d-${id}`, post_rpe: id === 'A' ? 9 : 2, post_notes: `Words of ${id}` }]);
  it.each([['over it', false], ['after closing it', true]])('B opened %s: the late answer of A is never on B', async (_n, close) => {
    const later = slow();
    const v = await mount();
    await settle();
    if (close) await go('ClientsList');
    await openB();
    await act(async () => { later.B?.(wordsOf('B')); });
    expect(v.getByText('Note for the coach: Words of B')).toBeTruthy();
    await act(async () => { later.A?.(wordsOf('A')); });
    await settle();
    expect(v.queryByText(/Words of A/)).toBeNull();
    expect(v.queryByText('How hard: 9 of 10')).toBeNull();
    expect(v.getByText('Note for the coach: Words of B')).toBeTruthy();
  });
  it('A first and whole, then B whose answer is slow: nothing of A stands on the page of B meanwhile', async () => {
    const later = slow();
    const v = await mount();
    await act(async () => { later.A?.(wordsOf('A')); });
    expect(v.getByText('Note for the coach: Words of A')).toBeTruthy();
    await openB();
    expect(v.queryByText(/Words of A/)).toBeNull();
  });
});

describe('the file stays open', () => {
  const away = async () => { await act(async () => { ref.navigate('Messages' as never); }); };
  const back = async () => { await act(async () => { ref.navigate('ClientsStack' as never); }); await settle(); };
  const first = answer([workout('w', [set('d')], { post_rpe: 9, post_notes: 'Knee hurt.' })]);
  it('the client stops sharing workouts: on the way back the words are gone', async () => {
    read.mockResolvedValue(first);
    const v = await mount(); await settle();
    expect(v.getByText('Note for the coach: Knee hurt.')).toBeTruthy();
    await away(); read.mockResolvedValue(answer([], [])); await back();
    expect(v.queryByText(/Knee hurt|How hard/)).toBeNull();
  });
  it('the words arrive after the workout: on the way back they are there', async () => {
    read.mockResolvedValue(answer([workout('w', [set('d')], { post_rpe: null, post_notes: null })]));
    const v = await mount(); await settle();
    expect(v.queryByText(/How hard/)).toBeNull();
    await away(); read.mockResolvedValue(first); await back();
    expect(v.getByText('How hard: 9 of 10')).toBeTruthy();
  });
  it.each([
    ['OPEN, refused with 403', () => read.mockRejectedValue(Object.assign(new Error('Forbidden'), { response: { status: 403 } }))],
    ['OPEN, client no longer known', () => read.mockResolvedValue({ data: { error: 'Client not found' } })],
  ])('%s: the words are gone', async (_n, refuse) => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    read.mockResolvedValue(first);
    const v = await mount(); await settle();
    await away(); refuse(); await back();
    expect(v.queryByText(/Knee hurt/)).toBeNull();
  });
});

describe('whose words', () => {
  const said = (rows: unknown[], days?: unknown) => Object.fromEntries(mapCoachWorkoutSessions(rows, days).map((s) => [s.id, [s.howHard, s.coachNote]]));
  const day = (id: string, post_rpe: unknown, post_notes: unknown) => ({ id, workout_plan_id: 'plan', scheduled_for: '2026-12-21T00:00:00.000Z', post_rpe, post_notes });
  it('one plan twice on one day, same name, same minute: every order of both lists gives each its own', () => {
    const rows = [workout('am', [set('d1')]), workout('pm', [set('d2')]), workout('free', [set(null)])];
    const days = [day('d1', 9, 'one'), day('d2', 2, 'two'), day('d3', 5, 'three')];
    for (const r of [rows, [...rows].reverse()]) for (const d of [days, [...days].reverse()]) {
      expect(said(r, d)).toEqual({ am: [9, 'one'], pm: [2, 'two'], free: [null, ''] });
    }
  });
  it('the most a client can give: 10', () => {
    expect(said([workout('w', [set('d')], { post_rpe: 10, post_notes: null })])).toEqual({ w: [10, ''] });
  });
  it.each([[true, {}], [NaN, ['x']], [Infinity, 0], ['', false], [{}, null], [[9], undefined]])('of another kind (%p, %p): nothing', (rpe, note) => {
    expect(said([workout('w', [set('d')], { post_rpe: rpe, post_notes: note })], [day('d', 9, 'no')])).toEqual({ w: [null, ''] });
    expect(said([workout('w', [set('d')])], [day('d', rpe, note)])).toEqual({ w: [null, ''] });
  });
  it.each([[null], [{}], ['x'], [0]])('planned days %p: nothing and no error', (days) => {
    expect(said([workout('w', [set('d')])], days)).toEqual({ w: [null, ''] });
  });
  it('a workout without exercises, and one whose list is not there', () => {
    expect(said([workout('a', []), { ...workout('b', []), exercises: undefined }, { ...workout('c', []), exercises: null }], [day('d', 9, 'no')])).toEqual({ a: [null, ''], b: [null, ''], c: [null, ''] });
  });
  it('OPEN, an empty place in the planned days does not take the whole file down', () => {
    expect(said([workout('w', [set('d')])], [null, day('d', 9, 'one')])).toEqual({ w: [9, 'one'] });
  });
  it('OPEN, one planned day logged twice: the words stand on one card only', () => {
    const got = said([workout('first', [set('d')]), workout('again', [set('d')], { created_at: '2026-12-22T18:00:00.000Z', date: '2026-12-22T00:00:00.000Z' })], [day('d', 9, 'one')]);
    expect(Object.values(got).filter(([, n]) => n === 'one')).toHaveLength(1);
  });
  it('the client swaps one exercise, adds one, corrects the workout later: it still names its planned day', () => {
    const s = [{ weight: 1, reps: 1, completed: true }];
    const live = [
      { exerciseId: 'a', exerciseName: 'Leg press', muscleGroup: 'legs', sets: s, restSec: 60 },
      { exerciseId: 'b', exerciseName: 'Row', muscleGroup: 'back', sets: s, restSec: 60, planOrder: 1 },
    ];
    const sent = live.map((e) => completedExercisePayload(e as never, 'd'));
    expect(sent.map((e) => e.plan_assignment_id)).toEqual([undefined, 'd']);
    const saved = { id: 'w', notes: '', exercises: sent } as unknown as LoggedWorkout;
    const again = loggedWorkoutEditPayload(saved, loggedWorkoutExercises(saved), 'new');
    expect(said([workout('w', again.exercises)], [day('d', 9, 'one')])).toEqual({ w: [9, 'one'] });
  });
});

it('the words are not kept on the phone and not written to a log', async () => {
  const kept = [jest.spyOn(AsyncStorage, 'setItem')];
  const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => undefined));
  read.mockResolvedValue(answer([workout('w', [set('d')], { post_rpe: 9, post_notes: 'SECRETWORD' })]));
  const v = await mount(); await settle();
  expect(v.getByText('Note for the coach: SECRETWORD')).toBeTruthy();
  await fireEvent.press(v.getByLabelText('Timeline'));
  const all = [...kept, ...logs].flatMap((m) => (m as unknown as jest.Mock).mock.calls.map((c) => { try { return JSON.stringify(c); } catch { return String(c); } }));
  expect(all.filter((c) => /SECRETWORD/.test(c ?? ''))).toEqual([]);
});

it.each([320, 360, 390].flatMap((w) => [1, 1.3, 2, 3.1].map((f) => [w, f])))('%s wide, text at %s: both lines and a word without an end stay inside the page and above the numbers', async (width, fontScale) => {
  const sessions = mapCoachWorkoutSessions([workout('w', [set('d')], { post_rpe: 10, post_notes: `See ${'x'.repeat(200)} and\n\nmore.` })]);
  const v = await render(<View style={{ flex: 1, paddingHorizontal: 16 }}><WorkoutsTab colors={testColors} styles={makeStyles(testColors)} clientName="Ann" workoutSessions={sessions as never} /></View>);
  const placed = onPhone(v.container.children as unknown as Part[], { width, height: 844, fontScale });
  const text = (n: Part | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(text).join(''));
  const at = (w: string) => placed.find(({ part }) => part.type === 'Text' && text(part).startsWith(w))!;
  const [hard, note, sets] = [at('How hard: 10 of 10'), at('Note for the coach'), at('Sets')];
  for (const line of [hard, note]) { expect(line.x).toBeGreaterThanOrEqual(16); expect(line.x + line.width).toBeLessThanOrEqual(width - 16 + 0.5); }
  expect(hard.y + hard.height).toBeLessThanOrEqual(note.y);
  expect(note.y + note.height).toBeLessThan(sets.y);
});
