/**
 * HOME-NEXT-STEP: with no workout left today Home's green button names the next meal to log, by the clock of the Add sheet,
 * then the next workout in Train's words; a tap opens that meal on Food, or that workout. The real Home and the real Food
 * page in one navigator, over stand-ins for the server.
 */
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { queryClient } from '../../../services/queryClient';
import { allAnswered } from '../../../testSupport/answers';
import type { MealType } from '../../../types';
import { addDays, getTodayString } from '../../../utils/date';

const realTimers = ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
  'queueMicrotask', 'hrtime', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] as const;
/** Thursday, November 5, at this hour; only the date is played. */
const at = (time: string) => jest.useFakeTimers({ now: new Date(`2026-11-05T${time}:00`), advanceTimers: true, doNotFake: [...realTimers] });
at('12:00');
afterAll(() => jest.useRealTimers());

const today = getTodayString();
const mockUser: { id: string; coach_id?: string; profile: object } = { id: 'u1', coach_id: 'c1', profile: {} };
const mockDay = {
  selectedDate: today, selectedOn: today, foodLogs: [] as object[], hasLoadedDay: true, dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
  waterOz: 0, waterEntries: [], isLoading: false, loadError: null as string | null, setSelectedDate: jest.fn(),
  loadDayData: jest.fn(async () => undefined), loadProfile: jest.fn(async () => undefined), refreshShownDay: jest.fn(async () => undefined),
  logWater: jest.fn(), removeFoodLogLocally: jest.fn(),
};
let mockRows: object[] | null = [];
let mockHistory: object[] = [];
let mockPlan: object = { assignments: [] };
let mockFasts: object[] = [];
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientHomeRings: true, foodPlanChecklist: true, clientTrainV2: true } };
});
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: Object.assign(() => mockDay, { getState: () => mockDay }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
const mockRead = { data: undefined, isSuccess: true, isError: false, refetch: jest.fn() };
jest.mock('../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => mockRead }));
jest.mock('../../../hooks/useWearableConnections', () => ({ useWearableConnections: () => mockRead }));
jest.mock('../../../hooks/useDeviceHealthOnOpen', () => ({ useDeviceHealthOnOpen: jest.fn() }));
jest.mock('../../../hooks/useApi', () => ({ ...jest.requireActual('../../../hooks/useApi'), useTodayCheckIn: () => mockRead, useHabits: () => mockRead, useHabitLogs: () => mockRead }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../hooks/useFoodBrowse', () => ({ useFoodBrowse: () => ({ recentFoods: [], frequentFoods: [], lastMeals: {}, addLogged: jest.fn(), loadBrowseFoods: jest.fn(async () => undefined) }) }));
jest.mock('../../../hooks/usePhysicianOk', () => ({ usePhysicianOk: () => ({ known: true, waits: false, haveIt: jest.fn(), ask: jest.fn(async () => undefined) }) }));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn() }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url.startsWith('/me/meal-plan') ? mockPlan : { name: 'Sam Carter' } }) },
  workoutApi: { getAll: async () => ({ data: mockHistory }) }, foodApi: {}, fastingApi: { getHistory: async () => ({ data: mockFasts }) }, logApi: { getDaily: async () => ({ data: { entries: [] } }) },
}));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => { if (!mockRows) throw new Error('offline'); return mockRows; } } }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../offline', () => ({
  listUnsentCompletions: async () => [], listSentAssignments: async () => [], workoutSyncEvents: new (require('eventemitter3'))(),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
for (const part of ['ProfileNudge', 'PushPermissionCard', 'CoachIntroductionBanner', 'FullMacrosIntroCard', 'HomeHeaderActions']) {
  jest.doMock(`../../../components/home/${part}`, () => () => null);
}
jest.doMock('../../../components/renewal/RenewalHome', () => () => null);
jest.doMock('../../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.doMock('../../../components/PendingInviteBanner', () => () => null);
jest.doMock('../../../components/join/FinishJoining', () => () => null);
jest.doMock('../../../components/coachless/CoachlessHomeSlot', () => () => null);
jest.doMock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));
const HomeScreen = require('../HomeScreen').default;
const LogScreen = require('../LogScreen').default;

const row = (id: string, day: string, name: string, extra: object = {}) => ({
  id, client_id: 'u1', scheduled_for: day, completed_at: null, skipped_at: null, snapshot: { plan_name: name, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name, exercises: [] }, exercises: [], ...extra,
});
const DONE = { completed_at: `${today}T08:00:00`, started_at: `${today}T07:00:00` };
const sessionB = row('b', addDays(today, 3), 'Session B');
const logged = (...meals: MealType[]) => meals.map((mealType) => ({ id: mealType, date: today, mealType, foodName: mealType, calories: 1, protein: 1, carbs: 1, fat: 1, quantity: 1, unit: 'serving' }));
const slot = (slot_label: string, name: string, order: number) => ({ id: slot_label, slot_label, order, meal_template: { name, calories_kcal: 500, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } });
const SAMS_DAY = { date: today, assignments: [{ daily_meal_plan: { id: 'p', name: 'Lean week', notes: null, slots: [slot('breakfast', 'Overnight oats', 0), slot('lunch', 'Chicken and rice', 1)] } }] };

const Tab = createBottomTabNavigator();
const Food = createNativeStackNavigator();
const nav = createNavigationContainerRef<ParamListBase>();
/** As ClientNavigator draws it: the restaurant builder's wish goes in by hand, Home's meal stands on the route. */
const FoodDay = ({ navigation, route }: { navigation: { setParams: (p: object) => void }; route: { params?: { editEntry?: string } } }) => (
  <LogScreen editEntry={route.params?.editEntry} onEditEntry={() => navigation.setParams({ editEntry: undefined })} />
);
let client: QueryClient;
const open = () => render(
  <QueryClientProvider client={client = new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <NavigationContainer ref={nav}>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Home" component={HomeScreen} />
        <Tab.Screen name="WorkoutTab">{() => null}</Tab.Screen>
        <Tab.Screen name="Log">{() => <Food.Navigator><Food.Screen name="FoodDay">{FoodDay}</Food.Screen></Food.Navigator>}</Tab.Screen>
        <Tab.Screen name="WorkoutAssignmentDetail">{() => null}</Tab.Screen>
      </Tab.Navigator>
    </NavigationContainer>
  </QueryClientProvider>,
);
const button = async () => (await screen.findByTestId('home-continue-cta')).props.accessibilityLabel as string;

beforeEach(() => {
  jest.clearAllMocks();
  at('12:00');
  Object.assign(mockDay, { foodLogs: [], hasLoadedDay: true, loadError: null });
  mockUser.coach_id = 'c1';
  mockRows = [row('a', today, 'Session A', DONE), sessionB];
  mockHistory = [];
  mockPlan = { assignments: [] };
  mockFasts = [];
});

it.each<[string, string, MealType[], string]>([
  ['7:20 am, nothing eaten', '07:20', [], 'Log breakfast'],
  ['breakfast is logged', '09:00', ['breakfast'], 'Log lunch'],
  ['noon', '12:00', [], 'Log lunch'],
  ['6:58 pm', '18:58', ['lunch'], 'Log dinner'],
  ['a snack is none of the three', '18:58', ['snack'], 'Log dinner'],
  ['the last meal is logged', '18:58', ['dinner'], 'Next: Sunday, Nov 8, Session B'],
  ['all three are logged by noon', '12:00', ['breakfast', 'lunch', 'dinner'], 'Next: Sunday, Nov 8, Session B'],
])('the workout is sent, %s', async (_when, time, meals, words) => {
  at(time);
  mockDay.foodLogs = logged(...meals);
  await open();
  expect(await button()).toBe(words);
});

it.each<[string, () => void, string]>([
  ['a day without a workout, and Session B to come', () => { mockRows = [sessionB]; }, 'Log lunch'],
  ['no workout ever, and no coach', () => { mockRows = []; mockUser.coach_id = undefined; }, 'Log lunch'],
  ["today's workout is open", () => { mockRows = [row('a', today, 'Session A')]; }, 'Start Session A'],
  ['the second of the day is open', () => { mockRows = [row('a', today, 'Session A', DONE), row('c', today, 'Session C')]; }, 'Start Session C'],
  ['nobody knows: the workouts were not read', () => { mockRows = null; }, 'Open Train'],
  ['all is logged, and nothing is to come', () => { mockRows = [row('a', today, 'Session A', DONE)]; mockHistory = [{ id: 'w1', date: today, exercises: [] }]; mockDay.foodLogs = logged('lunch', 'dinner'); }, 'Open Train'],
  ['the food did not load', () => { Object.assign(mockDay, { hasLoadedDay: false, loadError: 'No connection.' }); }, 'Log lunch'],
])('%s', async (_what, given, words) => {
  given();
  await open();
  expect(await button()).toBe(words);
});

const fast = (start: string, protocol: string, end: string | null = null) => [{ id: 'f', start_time: new Date(start).toISOString(), end_time: end && new Date(end).toISOString(), protocol }];
it.each<[string, () => void, string, string]>([
  ['Session B is next', () => undefined, 'Next: Sunday, Nov 8, Session B', 'WorkoutAssignmentDetail'],
  ["today's workout is open", () => { mockRows = [row('a', today, 'Session A')]; }, 'Start Session A', 'WorkoutAssignmentDetail'],
  ['no workout ever, and no coach', () => { mockRows = []; mockUser.coach_id = undefined; }, 'Open Train', 'WorkoutTab'],
])('a 24-hour fast runs: no meal, %s', async (_what, given, words, opens) => {
  mockFasts = fast('2026-11-05T10:00:00', '24:0');
  given();
  await open();
  await fireEvent.press(await screen.findByLabelText(words));
  expect(screen.queryByLabelText(/^Log (a meal|lunch)/)).toBeNull();
  expect(nav.getCurrentRoute()).toMatchObject({ name: opens });
});
it.each([
  ['the fast was ended', fast('2026-11-04T18:00:00', '24:0', '2026-11-05T11:00:00')],
  ['the hours of the fast are over', fast('2026-11-04T18:00:00', '16:8')],
])('%s: the meal is back', async (_what, fasts) => {
  mockFasts = fasts;
  await open();
  expect(await screen.findByTestId('home-tile-fasting')).toHaveTextContent(/17 h|18 h/);
  expect(await button()).toBe('Log lunch');
});

it('names no meal before the food of the day is read', async () => {
  mockDay.hasLoadedDay = false;
  await open();
  await allAnswered(client, queryClient);
  expect(screen.getByTestId('cta-skeleton')).toBeTruthy();
  expect(screen.queryByTestId('home-continue-cta')).toBeNull();
});

it('"Next" opens that workout', async () => {
  mockDay.foodLogs = logged('lunch', 'dinner');
  await open();
  await fireEvent.press(await screen.findByLabelText('Next: Sunday, Nov 8, Session B'));
  expect(nav.getCurrentRoute()).toMatchObject({ name: 'WorkoutAssignmentDetail', params: { assignmentId: 'b' } });
});

it('"Log lunch" opens the Add sheet on lunch, once: a later visit to Food is the day alone', async () => {
  await open();
  await fireEvent.press(await screen.findByLabelText('Log lunch'));
  expect(await screen.findByTestId('food-search-meal')).toHaveTextContent('Lunch');
  expect(nav.getCurrentRoute()).toMatchObject({ name: 'FoodDay' });
  expect(nav.getCurrentRoute()?.params).toEqual({ meal: undefined });
  await fireEvent.press(screen.getByLabelText('Close food search'));
  await waitFor(() => expect(screen.queryByTestId('food-search-meal')).toBeNull());
  await act(async () => { nav.navigate('Home'); });
  await act(async () => { nav.navigate('Log'); });
  expect(screen.queryByTestId('food-search-meal')).toBeNull();
});

it.each<[string, () => void, string, object, string | null]>([
  ['the first week: a coach, and no plan yet', () => { mockRows = []; }, 'Log lunch', { name: 'FoodDay' }, 'Lunch'],
  ['a rest day, with Session B ahead', () => { mockRows = [sessionB]; }, 'Log lunch', { name: 'FoodDay' }, 'Lunch'],
  ["after today's workout", () => undefined, 'Log lunch', { name: 'FoodDay' }, 'Lunch'],
  ['no plan and no coach, in the evening', () => { at('19:00'); mockRows = []; mockUser.coach_id = undefined; }, 'Log dinner', { name: 'FoodDay' }, 'Dinner'],
  ['a meal of a restaurant is the lunch', () => { mockDay.foodLogs = [{ ...logged('lunch')[0], foodItem: { built_at: 'cava' } }]; }, 'Log dinner', { name: 'FoodDay' }, 'Dinner'],
  ["a rest day, and only yesterday's workout is still open", () => { mockRows = [row('m', addDays(today, -1), 'Session A')]; }, 'Start Session A', { name: 'WorkoutAssignmentDetail', params: { assignmentId: 'm' } }, null],
  ['all is logged, and nothing is to come', () => { mockRows = []; mockDay.foodLogs = logged('lunch', 'dinner'); }, 'Log a meal', { name: 'FoodDay' }, null],
  ['all is logged, the last workout is done, nothing is to come', () => { mockRows = [row('a', today, 'Session A', DONE)]; mockHistory = [{ id: 'w1', date: today, exercises: [] }]; mockDay.foodLogs = logged('lunch', 'dinner'); }, 'Open Train', { name: 'WorkoutTab' }, null],
])('the words name what opens: %s', async (_what, given, words, opens, meal) => {
  given();
  await open();
  await fireEvent.press(await screen.findByLabelText(words));
  expect(nav.getCurrentRoute()).toMatchObject(opens);
  if (meal) expect(await screen.findByTestId('food-search-meal')).toHaveTextContent(meal);
});

it("with a lunch of the coach's still to eat \"Log lunch\" opens the day with that lunch on the large card, not with the breakfast before it", async () => {
  mockPlan = SAMS_DAY;
  await open();
  await fireEvent.press(await screen.findByLabelText('Log lunch'));
  expect(await screen.findByText('Ate it as planned')).toBeTruthy();
  expect(screen.getByTestId('food-day-next')).toHaveTextContent(/Chicken and rice/);
  expect(screen.queryByTestId('food-search-meal')).toBeNull();
});
