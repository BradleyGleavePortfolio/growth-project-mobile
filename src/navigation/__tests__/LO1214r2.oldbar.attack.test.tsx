/**
 * BUILDER-ASKS-M, fix round 1. Settings, "Workout builder" opens a new workout in the Programs tab, where new workouts live. In
 * the Clients tab Home's rows "All N clients" and "Needs you" took it away with everything in it: they go to that tab's list by
 * a nested navigate with `pop`, which the library applies while it draws, so no page under it hears that it goes.
 *
 * Real: the coach tab bar (CoachNavigator) with its stacks, the Settings page with its row, the builder, and Home's own two calls
 * (CommandCenterScreen). Stand-ins: the network, the phone's question window, the look of Home (two rows with the calls it is
 * given) and most other pages, each a label. Names are made up.
 */
import React from 'react';
import { Alert, Text, type AlertButton } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';

const mockEnv = { made: 0, takes: 100, fails: false, sent: [] as string[] };
const mockPlan = (id: string) => ({
  id, coach_id: 'c', name: id === 'made' ? 'Push day A' : 'Leg day', type: 'strength', duration_estimate_minutes: 45, created_at: 'x', updated_at: 'x', archived_at: null, program_id: null,
  exercises: [{ id: '10000000-0000-4000-8000-000000000000', workout_plan_id: id, exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 10,
    unit: 'reps', rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null }],
});
// The switches of the store build that matter here.
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, mwbAutosave: true, coachTabsV2: false, coachHomeV11: true, mwbPrograms: true, coachAiCredits: false, mealPlansV2: false, coachLessons: false } };
});
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../services/api', () => {
  const quiet = new Proxy({}, { get: () => async () => ({ data: {} }) });
  return {
    __esModule: true, profileApi: quiet, notificationsApi: quiet, deletionApi: quiet, practiceTypeApi: quiet, usersApi: quiet,
    coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }), getClients: async () => ({ data: [] }) },
    default: {
      get: async (url: string) => ({ data: url.startsWith('/workout-plans/') ? mockPlan(url.split('/')[2]) : { items: [], next_cursor: null, goal_tags: [] } }),
      post: async (url: string) => {
        if (!url.startsWith('/workout-plans')) return { data: {} };
        await new Promise<void>((done) => { setTimeout(done, mockEnv.takes); });
        if (mockEnv.fails) throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
        mockEnv.made += 1;
        return { data: mockPlan('made') };
      },
      put: async () => ({ data: mockPlan('made').exercises }),
      patch: async (url: string, body: unknown) => {
        mockEnv.sent.push(`${url} ${JSON.stringify(body)}`);
        return { data: url.endsWith('/autosave') ? { head_revision_index: 1, lock_token: '0000000000abc001', saved_at: '2026-12-24T00:00:00.000Z' } : mockPlan('p1') };
      },
      delete: async () => ({ data: {} }),
    },
  };
});
jest.mock('../../components/BiometricUnlockSetting', () => ({ __esModule: true, default: () => null }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: async (id: string) => ({ data: { id, name: 'Back Squat' } }),
  search: async () => ({ data: { items: [{ id: 'squat', name: 'Back Squat', bodyPart: 'upper legs' }], nextCursor: null, total: 1 } }),
} }));
jest.mock('../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'paused', credits: { remaining_pct: 80, resets_at: null } }) } }));
jest.mock('../../screens/client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

for (const part of ['BookingOptionsEntry', 'AICreditsRow', 'CoachRomanSwitch', 'ProfileSection', 'SettingsToggles', 'BillingSection', 'DangerZone']) {
  jest.doMock(`../../screens/coach/settings/${part}`, () => ({ __esModule: true, [part]: () => null }));
}
/* eslint-disable-next-line @typescript-eslint/no-var-requires */
const router = require('../../services/pushTapRouter');
const source = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const [, modulePath] of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  if (/CoachWorkoutBuilderScreen|CommandCenterScreen|\/SettingsScreen/.test(modulePath)) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.doMock('../CoachCommunityNavigator', () => ({ __esModule: true, default: function Screen() { return <Text>Community</Text>; } }));
for (const part of ['OverviewScreen', 'AtRiskScreen', 'WinStreaksScreen', 'InboxScreen', 'ActionQueueScreen', 'CoachHomeCards']) {
  jest.doMock(`../../screens/coach/command-center/${part}`, () => ({ __esModule: true, default: () => null }));
}
jest.doMock('../../screens/coach/home-v11/CoachHomeV11', () => ({
  __esModule: true,
  default: ({ onOpenClients, onOpenNeedsYou }: { onOpenClients: () => void; onOpenNeedsYou: () => void }) => (
    <><Text onPress={onOpenClients}>All 45 clients</Text><Text onPress={onOpenNeedsYou}>Needs you</Text></>
  ),
}));
/* eslint-disable-next-line @typescript-eslint/no-var-requires */
const CoachNavigator = require('../CoachNavigator').default;

const nav = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
const pass = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = async (n: unknown) => { await act(async () => { await fireEvent.press(n as never); }); await pass(500); };
const go = async (name: string, params?: object) => { await act(async () => { nav.navigate(name, params); }); await pass(1_000); };
const back = async () => { await act(async () => { nav.goBack(); }); await pass(500); };
const tab = (v: View, name: string) => press(v.getByLabelText(new RegExp(`^${name}(, tab, \\d of \\d)?$`)));
const pagesOf = (tabName: string) => nav.getRootState().routes.find((r) => r.name === tabName)?.state?.routes.map((r) => r.name);
const builders = () => nav.getRootState().routes.flatMap((r) => (r.state?.routes ?? []).filter((page) => page.name === 'CoachWorkoutBuilder').map(() => r.name));
const names = (v: View) => v.getAllByLabelText('Plan name').map((box) => box.props.value as string).sort();
const questions = () => jest.mocked(Alert.alert).mock.calls.filter(([title]) => title === 'Leave without saving?');
const leave = async () => {
  await act(async () => { (questions().at(-1)?.[2] as AlertButton[]).find((b) => b.text === 'Leave')?.onPress?.(); });
  await pass(500);
};
let client: QueryClient;
async function start(): Promise<View> {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}><NavigationContainer ref={nav}><CoachNavigator /></NavigationContainer></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await pass(500);
  return v;
}
/** Home's gear (its own call), Settings, Coach tools, "Workout builder". */
async function tapRow(v: View) {
  await go('SettingsStack', { screen: 'SettingsHome', pop: true });
  await press(v.getByLabelText('Open workout builder'));
  expect(nav.getCurrentRoute()?.name).toBe('CoachWorkoutBuilder');
}
/** A new workout from that row, with a name and an exercise in it. */
async function writeNew(): Promise<View> {
  const v = await start();
  await tapRow(v);
  await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Push day A'); });
  await act(async () => { await fireEvent.changeText(v.getByLabelText('Search exercise catalog'), 'squat'); });
  await pass(1_000);
  await press(v.getAllByText('Back Squat').at(-1));
  expect(v.getByTestId('row-0-header')).toBeTruthy();
  return v;
}
const allOfItIsThere = (v: View) => {
  expect(nav.getCurrentRoute()?.name).toBe('CoachWorkoutBuilder');
  expect(names(v)).toEqual(['Push day A']);
  expect(v.getByTestId('row-0-header')).toBeTruthy();
};

beforeEach(async () => {
  Object.assign(mockEnv, { made: 0, takes: 100, fails: false, sent: [] });
  jest.useFakeTimers();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });



describe('LO attack, the bar without the six tabs', () => {
  it('the row opens it in Programs, the list of clients leaves it there, Back asks, Leave opens the list', async () => {
    const v = await writeNew();
    await go('ClientsStack', { screen: 'ClientsList', pop: true });
    expect({ page: nav.getCurrentRoute()?.name, workoutIn: builders(), pages: pagesOf('Templates') }).toEqual({ page: 'ClientsList', workoutIn: ['Templates'], pages: ['ProgramsLibrary', 'CoachWorkoutBuilder'] });
    await tab(v, 'Programs');
    allOfItIsThere(v);
    await back();
    expect(questions()).toHaveLength(1);
    await leave();
    expect(pagesOf('Templates')).toEqual(['ProgramsLibrary']);
  });
});
