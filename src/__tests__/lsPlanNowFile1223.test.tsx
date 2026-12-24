/**
 * LS attack on growth-project-mobile#1223, the whole file in a navigator. The harness is the one of clientPlanNowFile.test.tsx.
 */
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import type { ClientsStackParamList } from '../navigation/CoachNavigator';

const mockPlan = jest.fn(), mockPost = jest.fn(), mockWeek = jest.fn();
jest.mock('../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default, semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-test' }) }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => (/planned-workouts$/.test(url) ? mockPlan(url) : { data: [] }), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: {
    getClientWeek: (...a: unknown[]) => mockWeek(...a),
    getClientSummary: async (id: string) => ({ data: { client_name: id, profile: {}, today: {}, open_safety_alert: null } }),
    getClientTimeline: async () => ({ data: { meals: [], checkIns: [], weights: [] } }),
    getClients: async () => ({ data: ['client-a', 'client-b'].map((id) => ({ id, name: id, role: 'student', archived_at: null })) }),
  },
}));
jest.mock('../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForClient: async () => ({ data: null }) } }));
jest.mock('../components/coach/ai-entry/AdjustForClient', () => ({ AdjustForClientEntry: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

const program = { id: 'copy-1', name: 'Strength Base', from: 'you', first_on: '2026-12-01', last_on: '2027-01-25', workouts: 16, done: 5, left: 11, missed: 0 };
const plan = (programs: object[], single_workouts: object[] = []) => ({ data: { programs, single_workouts, single_workouts_total: single_workouts.length, programs_on_same_days: 0 } });
const week = (extra: object = {}) => ({ data: { week_start: '2026-12-21', today: '2026-12-25', assignments: [{ day: '2026-12-25' }], can_edit_days: true, ...extra } });

const Stack = createNativeStackNavigator<ClientsStackParamList>();
const ref = createNavigationContainerRef<ClientsStackParamList>();
const settle = (what: () => unknown = () => undefined) => act(async () => { await what(); for (let i = 0; i < 12; i += 1) await Promise.resolve(); });
const open = async () => {
  const v = await render(
    <QueryClientProvider client={new QueryClient()}>
      <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
        <NavigationContainer ref={ref} initialState={{ routes: [{ name: 'ClientDetail', params: { clientId: 'client-a', clientName: 'Maya Lopez' } }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="ClientDetail" component={ClientDetailScreen} />
            <Stack.Screen name="ClientMessages" component={() => null} />
          </Stack.Navigator>
        </NavigationContainer>
      </SafeAreaInsetsContext.Provider>
    </QueryClientProvider>,
  );
  await settle();
  expect(mockPlan).not.toHaveBeenCalled(); // the plan is asked for when Workouts opens, not with the file
  await workouts(v);
  return v;
};
type Opened = Awaited<ReturnType<typeof render>>;
const workouts = async (v: Opened) => { await fireEvent.press(v.getByLabelText('Workouts')); await settle(); };
const say = (node: { children: unknown[] }): string => node.children.map((c) => (typeof c === 'string' ? c : say(c as never))).join('');
const words = (v: Opened) => within(v.getByTestId('client-plan-now')).getAllByText(/[\s\S]/).map((t) => say(t as never));
const remove = async (v: Opened) => {
  await fireEvent.press(v.getByRole('button', { name: 'Remove' }));
  await settle(jest.mocked(Alert.alert).mock.calls[0][2]![1].onPress);
};
beforeEach(() => {
  mockPlan.mockReset().mockResolvedValue(plan([program]));
  mockPost.mockReset().mockResolvedValue({ data: { removed: 11, kept: 5 } });
  mockWeek.mockReset().mockResolvedValue(week());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { jest.restoreAllMocks(); });


const OFF = /^Strength Base is off Maya's plan\./;
const dayRow = { id: 'd', name: 'Push day', from: 'you', planned_on: '2026-12-25' };
const alerts = () => jest.mocked(Alert.alert).mock.calls;

it('B1 the program is given again in Programs and the coach comes back to the file: it does not say that it is off the plan', async () => {
  const v = await open();
  mockPlan.mockResolvedValue(plan([]));
  await remove(v);
  expect(words(v)[1]).toMatch(OFF);
  await settle(() => ref.navigate('ClientMessages', { clientId: 'client-a', clientName: 'Maya Lopez' }));
  mockPlan.mockResolvedValue(plan([{ ...program, id: 'copy-9', first_on: '2026-12-28', last_on: '2027-02-21', done: 0, left: 16 }]));
  await settle(() => ref.goBack());
  console.log('B1', JSON.stringify(words(v)));
  expect(words(v)).toContain('0 of 16 workouts done, 16 left');
  expect(words(v).filter((t) => OFF.test(t))).toEqual([]);
});

it('B2 the app comes to the front the next morning: a workout of yesterday was planned, it is not still ahead', async () => {
  const front = new Set<(s: string) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => { front.add(cb); return { remove: () => front.delete(cb) }; }) as never);
  mockPlan.mockResolvedValue(plan([], [dayRow]));
  const v = await open();
  expect(words(v)).toContain('Friday, December 25');
  mockWeek.mockResolvedValue(week({ today: '2026-12-26' }));
  await settle(() => front.forEach((cb) => cb('active')));
  await fireEvent.press(v.getByRole('button', { name: 'Remove' }));
  console.log('B2', JSON.stringify(words(v)), alerts()[0]?.[1]);
  expect(words(v)).toContain('Was planned for Friday, December 25');
});

it('B3 the coach looks at another tab of the file while a removal runs: back at Workouts the program does not stand there as if nothing had happened', async () => {
  const v = await open();
  let done: (r: unknown) => void = () => undefined;
  mockPost.mockReturnValue(new Promise((yes) => { done = yes; }));
  await remove(v);
  await fireEvent.press(v.getByLabelText('Progress')); await settle();
  await workouts(v);
  mockPlan.mockResolvedValue(plan([]));
  await settle(() => done({ data: { removed: 11, kept: 5 } }));
  console.log('B3', JSON.stringify(words(v)));
  expect(words(v)).not.toContain('Strength Base');
});

it('B4 the week cannot be read after a removal: the part and its line stay', async () => {
  const v = await open();
  mockPlan.mockResolvedValue(plan([]));
  mockWeek.mockRejectedValue(new Error('Network Error'));
  await remove(v);
  expect(words(v)[1]).toMatch(OFF);
});

it('B5 the week says from now on that this coach may not change the plan: the part goes', async () => {
  const v = await open();
  mockWeek.mockResolvedValue(week({ can_edit_days: false }));
  mockPlan.mockResolvedValue(plan([program]));
  await remove(v);
  expect(v.queryByTestId('client-plan-now')).toBeNull();
});
