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

it('the days are held against the day of the client, which the week knows', async () => {
  mockPlan.mockResolvedValue(plan([], [{ id: 'd', name: 'Push day', from: 'you', planned_on: '2026-12-24' }]));
  expect(words(await open())).toEqual(["On Maya's plan now", 'Push day', 'Was planned for Thursday, December 24', 'Edit', 'Remove']);
  expect(mockPlan.mock.calls).toEqual([['/coach/clients/client-a/planned-workouts']]);
});

it.each<[string, unknown, number]>([
  ['says that this coach may not change the plan', week({ can_edit_days: false }), 0], ['does not say it', week({ can_edit_days: undefined }), 1], ['could not be read', null, 1],
])('the week %s: %#', async (_case, answer, asked) => {
  if (answer) mockWeek.mockResolvedValue(answer); else mockWeek.mockRejectedValue(new Error('Network Error'));
  const v = await open();
  expect([mockPlan.mock.calls.length, v.queryAllByTestId('client-plan-now').length]).toEqual([asked, asked]);
  expect(v.getByText('Build a program for Maya with Roman')).toBeTruthy();
});

it('after a removal the week is read again, and This week draws it', async () => {
  const v = await open();
  expect(mockWeek).toHaveBeenCalledTimes(1);
  mockWeek.mockResolvedValue(week({ assignments: [{ day: '2026-12-25', completed_at: '2026-12-25T18:00:00.000Z' }] }));
  mockPlan.mockResolvedValue(plan([]));
  await remove(v);
  expect(mockWeek).toHaveBeenCalledTimes(2);
  expect(words(v)).toEqual(["On Maya's plan now", "Strength Base is off Maya's plan. 11 workouts were taken away, 5 finished ones stay.", 'Nothing planned right now.']);
  await fireEvent.press(v.getByLabelText('This week'));
  expect(within(v.getByTestId('file-week')).getByText('1 of 1 done')).toBeTruthy();
});

it('a pull, the way back from another page and the app coming back to the front read the plan again', async () => {
  const front = new Set<(s: string) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => { front.add(cb); return { remove: () => front.delete(cb) }; }) as never);
  const v = await open();
  const reads = [mockPlan.mock.calls.length];
  type Host = { props: { refreshControl?: { props: { onRefresh: () => Promise<void> } } }; children: (Host | string)[] };
  const pull = (n: Host): Host['props']['refreshControl'] => n.props.refreshControl ?? n.children.map((c) => (typeof c === 'string' ? undefined : pull(c))).find(Boolean);
  await settle(pull(v.container as unknown as Host)!.props.onRefresh);
  reads.push(mockPlan.mock.calls.length);
  await settle(() => ref.navigate('ClientMessages', { clientId: 'client-a', clientName: 'Maya Lopez' }));
  mockPlan.mockResolvedValue(plan([{ ...program, name: 'Hypertrophy' }]));
  await settle(() => ref.goBack());
  reads.push(mockPlan.mock.calls.length);
  expect(words(v)).toContain('Hypertrophy');
  await settle(() => front.forEach((cb) => cb('active')));
  expect([...reads, mockPlan.mock.calls.length]).toEqual([1, 2, 3, 4]);
});

it('SMALL-TRUTHS-5-M: the program is given again in Programs and the coach comes back to the file: it does not say that it is off the plan', async () => {
  const v = await open();
  mockPlan.mockResolvedValue(plan([]));
  await remove(v);
  expect(words(v)[1]).toMatch(/^Strength Base is off Maya's plan\./);
  await settle(() => ref.navigate('ClientMessages', { clientId: 'client-a', clientName: 'Maya Lopez' }));
  mockPlan.mockResolvedValue(plan([{ ...program, id: 'copy-9', first_on: '2026-12-28', last_on: '2027-02-21', done: 0, left: 16 }]));
  await settle(() => ref.goBack());
  expect(words(v)).toEqual(["On Maya's plan now", 'Strength Base', 'Dec 28 to Feb 21', '0 of 16 workouts done, 16 left', 'Edit', 'Remove']);
});

it('the file of another client opens while a removal runs: nothing of the first one stands there', async () => {
  const v = await open();
  let done: (r: unknown) => void = () => undefined;
  mockPost.mockReturnValue(new Promise((yes) => { done = yes; }));
  await remove(v);
  mockPlan.mockResolvedValue(plan([{ ...program, id: 'copy-b', name: 'Hypertrophy' }]));
  await settle(() => ref.navigate({ name: 'ClientDetail', params: { clientId: 'client-b', clientName: 'Noah Kim' }, merge: false } as never));
  await workouts(v);
  await settle(() => done({ data: { removed: 11, kept: 5 } }));
  expect(words(v)).toEqual(["On Noah's plan now", 'Hypertrophy', 'Dec 1 to Jan 25', '5 of 16 workouts done, 11 left', 'Edit', 'Remove']);
  expect(v.queryByText(/Maya|Strength Base/)).toBeNull();
});
