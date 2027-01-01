/**
 * BUILDER-ASKS-M, fix round 1. Settings, "Workout builder" opens a new workout in the Programs tab, where new workouts live. In
 * the Clients tab Home's rows "All N clients" and "Needs you" took it away with everything in it: they went to that tab's list
 * by a nested navigate with `pop`, which the library applies while it draws, so no page under it heard that it goes. Since
 * DRAFT-JUMP-M a page with something unsaved is asked there too (openClientsList).
 *
 * Real: the coach tab bar (CoachNavigator) with its stacks, the Settings page with its row, the builder, and Home's own two calls
 * (CommandCenterScreen). Stand-ins: the network, the phone's question window, the look of Home (two rows with the calls it is
 * given) and most other pages, each a label. Names are made up.
 */
import React from 'react';
import { Alert, Text, type AlertButton } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';
import { builderRows } from '../../testSupport/builderRows';

const mockPlan = (id: string) => ({
  id, coach_id: 'c', name: 'Leg day', type: 'strength', duration_estimate_minutes: 45, created_at: 'x', updated_at: 'x', archived_at: null, program_id: null,
  ...(id.startsWith('day') ? { name: `Leg ${id}`, program_id: 'prog', week_index: 0, day_index: Number(id.slice(3)) - 1 } : {}),
  exercises: [{ id: '10000000-0000-4000-8000-000000000000', workout_plan_id: id, exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 10,
    unit: 'reps', rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null }],
});
const mockProgram = { id: 'prog', name: 'Strength foundations', weeks: 4, days: [1, 4].map((n) => ({ week_index: 0, day_index: n - 1, plan_id: `day${n}`, name: `Leg day${n}`, exercise_count: 1 })) };
// The switches of the store build that matter here.
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../testSupport/phoneWindows').MODAL_THAT_SAYS); // BUILDER-TOP-M: support opens once the page that adds has gone
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, mwbAutosave: true, coachTabsV2: true, coachHomeV11: true, mwbPrograms: true, coachAiCredits: false, mealPlansV2: false, coachLessons: false } };
});
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../services/api', () => {
  const quiet = new Proxy({}, { get: () => async () => ({ data: {} }) });
  return {
    __esModule: true, profileApi: quiet, notificationsApi: quiet, deletionApi: quiet, practiceTypeApi: quiet, usersApi: quiet,
    coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }), getClients: async () => ({ data: [] }) },
    default: {
      get: async (url: string) => ({ data: url.startsWith('/workout-plans/') ? mockPlan(url.split('/')[2]) : url.endsWith('/programs/prog') ? mockProgram : { items: [], next_cursor: null, goal_tags: [] } }),
      post: async () => ({ data: {} }), put: async () => ({ data: {} }), patch: async () => ({ data: {} }), delete: async () => ({ data: {} }),
    },
  };
});
jest.mock('../../components/BiometricUnlockSetting', () => ({ __esModule: true, default: () => null }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: async (id: string) => ({ data: { id, name: 'Back Squat' } }),
} }));
jest.mock('../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'paused', credits: { remaining_pct: 80, resets_at: null } }) } }));
jest.mock('../../screens/client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

for (const part of ['BookingOptionsEntry', 'AICreditsRow', 'CoachRomanSwitch', 'ProfileSection', 'SettingsToggles', 'BillingSection', 'DangerZone']) {
  jest.doMock(`../../screens/coach/settings/${part}`, () => ({ __esModule: true, [part]: () => null }));
}
const source = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const [, modulePath] of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  if (/CoachWorkoutBuilderScreen|CommandCenterScreen|\/SettingsScreen/.test(modulePath)) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock('../../screens/coach/programs/ProgramEditorScreen', () => ({ __esModule: true, default: function Screen() { return <Text>The program</Text>; } }));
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

const { addExercises, openPicker } = builderRows({ act, fireEvent, within });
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
  await press(v.getByLabelText('Workout builder'));
  expect(nav.getCurrentRoute()?.name).toBe('CoachWorkoutBuilder');
}
/** A new workout from that row, with a name and an exercise in it. */
async function writeNew(): Promise<View> {
  const v = await start();
  await tapRow(v);
  await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Push day A'); });
  await addExercises(v, 'squat');
  await pass(500);
  expect(v.getByTestId('row-0-header')).toBeTruthy();
  return v;
}
const allOfItIsThere = (v: View) => {
  expect(nav.getCurrentRoute()?.name).toBe('CoachWorkoutBuilder');
  expect(names(v)).toEqual(['Push day A']);
  expect(v.getByTestId('row-0-header')).toBeTruthy();
};

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('a new workout from Settings, "Workout builder"', () => {
  it.each([
    ['All 45 clients', undefined],
    ['Needs you', { view: 'needs' }],
  ])('Home, then "%s": that list opens, and the workout still stands in the Programs tab with everything in it', async (row, params) => {
    const v = await writeNew();
    await tab(v, 'Home');
    await press(v.getByText(row));
    expect({ page: nav.getCurrentRoute()?.name, params: nav.getCurrentRoute()?.params, workoutIn: builders() }).toEqual({ page: 'ClientsList', params, workoutIn: ['Templates'] });
    await tab(v, 'Programs');
    allOfItIsThere(v);
    expect(questions()).toHaveLength(0);
  });

  it('Back asks, and Leave opens the list of programs, though that tab was not open before', async () => {
    await writeNew();
    await back();
    expect(questions()).toHaveLength(1);
    expect(nav.getCurrentRoute()?.name).toBe('CoachWorkoutBuilder');
    await leave();
    expect(nav.getCurrentRoute()?.name).toBe('ProgramsLibrary');
    expect(questions()).toHaveLength(1);
  });

  it('Home and the Programs tab: it is there; that tab once more asks, and after Leave the tab opens its list and nothing brings the workout back', async () => {
    const v = await writeNew();
    await tab(v, 'Home');
    await tab(v, 'Programs');
    allOfItIsThere(v);
    expect(questions()).toHaveLength(0);
    await tab(v, 'Programs');
    expect(questions()).toHaveLength(1);
    await leave();
    await tab(v, 'Home');
    await tab(v, 'Programs');
    expect(pagesOf('Templates')).toEqual(['ProgramsLibrary']);
  });

  it('the row once more: the same workout comes back with everything in it, and no second one', async () => {
    const v = await writeNew();
    await tapRow(v);
    allOfItIsThere(v);
    expect(builders()).toHaveLength(1);
    expect(questions()).toHaveLength(0);
  });
});

describe('the row while a workout that exists is open', () => {
  it.each([
    ['a saved one, in the Programs tab', 'Templates', { planId: 'p1' }],
    ["a client's copy, in the Clients tab", 'ClientsStack', { planId: 'p1', clientId: 'cl1', clientName: 'Ana Diaz' }],
  ])('%s: it stays what it is, and the new workout has an empty page of its own', async (_what, at, params) => {
    const v = await start();
    await go(at, { screen: 'CoachWorkoutBuilder', params, initial: false });
    const saved = nav.getCurrentRoute();
    expect(names(v)).toEqual(['Leg day']);

    await tapRow(v);
    expect(nav.getCurrentRoute()?.key).not.toBe(saved?.key);
    expect(names(v)).toContain('');
    expect(v.getByText('New workout plan')).toBeTruthy();

    await back();
    await go(at);
    expect(nav.getCurrentRoute()).toEqual(saved);
    expect(names(v)).toEqual(['Leg day']);
    expect(questions()).toHaveLength(0);
  });
});

it.each([
  ['a saved workout, in the Programs tab', 'Templates', { planId: 'p1' }],
  ["a client's copy, in the Clients tab", 'ClientsStack', { planId: 'p1', clientId: 'cl1', clientName: 'Ana Diaz' }],
])('BUILDER-PICKER-M, %s: support is asked for from the page that adds; it opens in the same tab, and Back is the workout with nothing added', async (_what, at, params) => {
  const v = await start();
  await go(at, { screen: 'CoachWorkoutBuilder', params, initial: false });
  await openPicker(v);
  await press(v.getByTestId('picker-support'));
  expect([nav.getCurrentRoute()?.name, pagesOf(at)?.slice(-2), v.queryByTestId('exercise-picker')]).toEqual(['SupportInbox', ['CoachWorkoutBuilder', 'SupportInbox'], null]);
  await back();
  expect([nav.getCurrentRoute()?.name, names(v), v.getAllByTestId(/^row-\d+-header$/).length]).toEqual(['CoachWorkoutBuilder', ['Leg day'], 1]);
});

it('BUILDER-TOP-M, a day of a program: another day opens in its place, it is still there after a look at Home, and Back is the program', async () => {
  const v = await start();
  await go('Templates', { screen: 'ProgramEditor', params: { programId: 'prog' }, initial: false });
  await act(async () => { nav.navigate('CoachWorkoutBuilder', { planId: 'day1' }); }); // the program's own call
  await pass(1_000);
  expect([names(v), !!v.getByText('Strength foundations')]).toEqual([['Leg day1'], true]);
  await press(v.getByTestId('builder-day-4'));
  await pass(1_000);
  expect([pagesOf('Templates'), names(v)]).toEqual([['ProgramsLibrary', 'ProgramEditor', 'CoachWorkoutBuilder'], ['Leg day4']]);
  await tab(v, 'Home');
  await tab(v, 'Programs');
  expect([nav.getCurrentRoute()?.params, names(v)]).toEqual([{ planId: 'day4', place: { programId: 'prog', week: 0, day: 3 }, name: 'Leg day4', roman: expect.objectContaining({ state: 'paused' }) }, ['Leg day4']]);
  await back();
  expect([nav.getCurrentRoute()?.name, questions()]).toEqual(['ProgramEditor', []]);
});
