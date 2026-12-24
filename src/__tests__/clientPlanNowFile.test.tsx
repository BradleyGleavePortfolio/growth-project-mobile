/**
 * COACH-REMOVES-ANY-M: "On Maya's plan now" as part of the whole file of a client, in a navigator. When the plan is asked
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
import { useCoachStore } from '../store/coachStore';

const mockPlan = jest.fn(), mockPost = jest.fn(), mockWeek = jest.fn();
jest.mock('../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), error: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default,
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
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
jest.mock('../screens/coach/client-detail/SummaryTab', () => ({ SummaryTab: () => null }));
jest.mock('../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

const program = { id: 'copy-1', name: 'Strength Base', library_program_id: null, from: 'former_coach', first_on: '2026-12-01', last_on: '2027-01-25', workouts: 16, done: 5, left: 11, missed: 0, upcoming: 11 };
const plan = (programs: object[], single_workouts: object[] = []) => ({ data: { programs, single_workouts, single_workouts_total: single_workouts.length, programs_on_same_days: 0 } });
const week = (extra: object = {}) => ({ data: { week_start: '2026-12-21', today: '2026-12-25', assignments: [{ day: '2026-12-25' }], ...extra } });

const Stack = createNativeStackNavigator<ClientsStackParamList>();
const ref = createNavigationContainerRef<ClientsStackParamList>();
const settle = () => act(async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); });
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
  return v;
};
type Opened = Awaited<ReturnType<typeof open>>;
const workouts = async (v: Opened) => { await fireEvent.press(v.getByLabelText('Workouts')); await settle(); };
const say = (node: { children: unknown[] }): string => node.children.map((c) => (typeof c === 'string' ? c : say(c as never))).join('');
const words = (v: Opened) => within(v.getByTestId('client-plan-now')).getAllByText(/[\s\S]/).map((t) => say(t as never));

beforeEach(() => {
  jest.clearAllMocks();
  useCoachStore.getState().reset();
  mockPlan.mockReset().mockResolvedValue(plan([program]));
  mockPost.mockReset().mockResolvedValue({ data: { removed: 11, kept: 5 } });
  mockWeek.mockReset().mockResolvedValue(week({ can_edit_days: true }));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { jest.restoreAllMocks(); });
const remove = async (v: Opened) => {
  await fireEvent.press(v.getByRole('button', { name: 'Remove' }));
  await act(async () => { jest.mocked(Alert.alert).mock.calls[0][2]![1].onPress!(); });
  await settle();
};

it('the plan is asked for when Workouts opens, not with the file, and its days are the ones of the client', async () => {
  mockPlan.mockResolvedValue(plan([], [{ id: 'd', name: 'Push day', from: 'you', planned_on: '2026-12-24' }]));
  const v = await open();
  expect(mockPlan).not.toHaveBeenCalled();
  await workouts(v);
  expect(mockPlan.mock.calls.map(([url]) => url)).toEqual(['/coach/clients/client-a/planned-workouts']);
  expect(words(v)).toEqual(["On Maya's plan now", 'Push day', 'Was planned for Thursday, December 24', 'Remove']);
});

it.each<[string, unknown, number]>([
  ['says that this coach may not', week({ can_edit_days: false }), 0], ['does not say it yet', week(), 1], ['could not be read', null, 1],
])('the week %s: %#', async (_case, answer, asked) => {
  if (answer) mockWeek.mockResolvedValue(answer); else mockWeek.mockRejectedValue(new Error('Network Error'));
  const v = await open();
  await workouts(v);
  expect(mockPlan).toHaveBeenCalledTimes(asked);
  expect(v.queryAllByTestId('client-plan-now')).toHaveLength(asked);
  expect(v.getByText('Build a program for Maya with AI')).toBeTruthy();
});

it('after a removal the week at the top of the file is read again and drawn', async () => {
  const v = await open();
  await workouts(v);
  expect(v.getByText('0 of 1 done')).toBeTruthy();
  const before = mockWeek.mock.calls.length;
  mockWeek.mockResolvedValue(week({ can_edit_days: true, assignments: [{ day: '2026-12-25', completed_at: '2026-12-25T18:00:00.000Z' }] }));
  mockPlan.mockResolvedValue(plan([]));
  await remove(v);
  expect(mockWeek).toHaveBeenCalledTimes(before + 1);
  expect(v.getByText('1 of 1 done')).toBeTruthy();
  expect(words(v)).toEqual(["On Maya's plan now", "Strength Base is off Maya's plan. 11 workouts were taken away, 5 finished ones stay.", 'Nothing planned right now.']);
});

it('a pull, the way back from another page and the app coming back to the front read the plan again', async () => {
  const front = new Set<(s: string) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => { front.add(cb); return { remove: () => front.delete(cb) }; }) as never);
  const v = await open();
  await workouts(v);
  const reads = () => mockPlan.mock.calls.length;
  expect(reads()).toBe(1);
  type Host = { props: { refreshControl?: { props: { onRefresh: () => Promise<void> } } }; children: (Host | string)[] };
  const pull = (n: Host): Host['props']['refreshControl'] => n.props.refreshControl ?? n.children.map((c) => (typeof c === 'string' ? undefined : pull(c))).find(Boolean);
  await act(async () => { await pull(v.container as unknown as Host)!.props.onRefresh(); });
  await settle();
  expect(reads()).toBe(2);
  await act(async () => { ref.navigate('ClientMessages', { clientId: 'client-a', clientName: 'Maya Lopez' }); });
  mockPlan.mockResolvedValue(plan([{ ...program, name: 'Hypertrophy' }]));
  await act(async () => { ref.goBack(); });
  await settle();
  expect(reads()).toBe(3);
  expect(words(v)).toContain('Hypertrophy');
  await act(async () => { front.forEach((cb) => cb('active')); });
  await settle();
  expect(reads()).toBe(4);
});

it('the file of another client opens while a removal runs: nothing of the first one stands there', async () => {
  const v = await open();
  await workouts(v);
  let done: (r: unknown) => void = () => undefined;
  mockPost.mockReturnValue(new Promise((yes) => { done = yes; }));
  await remove(v);
  mockPlan.mockResolvedValue(plan([{ ...program, id: 'copy-b', name: 'Hypertrophy' }]));
  await act(async () => { ref.navigate({ name: 'ClientDetail', params: { clientId: 'client-b', clientName: 'Noah Kim' }, merge: false } as never); });
  await settle();
  await workouts(v);
  const before = words(v);
  await act(async () => { done({ data: { removed: 11, kept: 5 } }); });
  await settle();
  expect(words(v)).toEqual(before);
  expect(before.slice(0, 2)).toEqual(["On Noah's plan now", 'Hypertrophy']);
  expect(v.queryByText(/Maya|Strength Base/)).toBeNull();
});
