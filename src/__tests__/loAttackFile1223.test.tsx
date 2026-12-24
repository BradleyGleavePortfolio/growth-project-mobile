/**
 * COACH-REMOVES-ANY-M: "On Maya's plan now" as part of the whole file of a client, in a navigator: when the plan is asked
 * for, when it is read again, and that nothing of one client reaches the file of the next.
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


const tab = async (v: Opened, name: string) => { await fireEvent.press(v.getByLabelText(name)); await settle(); };
it('F1 another tab while the removal runs, and back: when it is through, the row is gone', async () => {
  const v = await open();
  let done: (r: unknown) => void = () => undefined;
  mockPost.mockReturnValue(new Promise((yes) => { done = yes; }));
  await remove(v);
  await tab(v, 'Weekly');
  await workouts(v);
  mockPlan.mockResolvedValue(plan([]));
  await settle(() => done({ data: { removed: 11, kept: 5 } }));
  expect(words(v)).not.toContain('Strength Base');
});
it('F2 the signal is lost on another tab: back on Workouts the coach still hears of it', async () => {
  const v = await open();
  let fail: (r: unknown) => void = () => undefined;
  mockPost.mockReturnValue(new Promise((_yes, no) => { fail = no; }));
  await remove(v);
  await tab(v, 'Weekly');
  await settle(() => fail(new Error('Network Error')));
  await workouts(v);
  expect(v.queryByRole('button', { name: 'Try again' })).not.toBeNull();
});
it('F3 the coach gives the same program again and comes back: no line that it is off the plan', async () => {
  const v = await open();
  mockPlan.mockResolvedValue(plan([]));
  await remove(v);
  await settle(() => ref.navigate('ClientMessages', { clientId: 'client-a', clientName: 'Maya Lopez' }));
  mockPlan.mockResolvedValue(plan([{ ...program, id: 'copy-9', first_on: '2027-01-04', last_on: '2027-02-28', done: 0, left: 16 }]));
  await settle(() => ref.goBack());
  expect(words(v)).toContain('Strength Base');
  expect(words(v).filter((w) => /is off Maya's plan/.test(w))).toEqual([]);
});
it('F4 the question is open while the file of another client opens: the yes goes to the client it named', async () => {
  const v = await open();
  await fireEvent.press(v.getByRole('button', { name: 'Remove' }));
  const [title, , buttons] = jest.mocked(Alert.alert).mock.calls[0];
  expect(title).toBe("Remove Strength Base from Maya's plan?");
  await settle(() => ref.navigate({ name: 'ClientDetail', params: { clientId: 'client-b', clientName: 'Noah Kim' }, merge: false } as never));
  await settle(buttons![1].onPress);
  expect(mockPost.mock.calls.map(([url]) => url)).toEqual(['/coach/clients/client-a/planned-workouts/remove']);
});
