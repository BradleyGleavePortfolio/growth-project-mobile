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
  return { ...actual, featureFlags: { ...actual.featureFlags, mwbAutosave: true, coachTabsV2: process.env.LO_TABS !== 'old', coachHomeV11: true, mwbPrograms: true, coachAiCredits: false, mealPlansV2: false, coachLessons: false } };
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


type Door = [string, () => Promise<View>];
const writeIn = async (v: View) => {
  await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Push day A'); });
  await act(async () => { await fireEvent.changeText(v.getByLabelText('Search exercise catalog'), 'squat'); });
  await pass(1_000);
  await press(v.getAllByText('Back Squat').at(-1));
  expect(v.getByTestId('row-0-header')).toBeTruthy();
};
const fromLibrary = async (): Promise<View> => {
  const v = await start();
  await tab(v, 'Programs');
  await press(v.getAllByText('Saved workouts')[0]);
  await press(v.getByLabelText('New workout'));
  expect(nav.getCurrentRoute()?.name).toBe('CoachWorkoutBuilder');
  await writeIn(v);
  return v;
};
const DOORS: Door[] = [['Settings', writeNew], ['Programs, New workout', fromLibrary]];
const ID = '10000000-0000-4000-8000-000000000001';
const PUSHES = Object.keys(router.COACH_PUSH_ROUTES);
const LINKS = ['messages', `messages/${ID}`, `community/dm/${ID}`, 's/abcdefgh', 'coach/invite-codes', `coach/clients/${ID}`, `coach/clients/${ID}/checkins`,
  `coach/sessions/${ID}`, 'coach/brief/today', 'coach/alerts', 'coach/money', 'coach/billing/refunds', 'coach/billing/disputes', `coach/purchases/${ID}`, `workouts/${ID}`, 'home'];
const TABS = ['Home', 'Money', 'Calendar', 'Messages', 'Clients'];

describe.each(DOORS)('LO attack, the door %s', (_door, write) => {
  it('every tab and that tab once more, both rows of Home, every notice and every link: the workout still stands in Programs, nothing was asked', async () => {
    const v = await write();
    const key = nav.getCurrentRoute()?.key;
    const still = (after: string) => {
      const pages = nav.getRootState().routes.find((r) => r.name === 'Templates')?.state?.routes ?? [];
      expect({ after, there: pages.some((p) => p.key === key), pages: pages.map((p) => p.name) }).toEqual({ after, there: true, pages: ['ProgramsLibrary', 'CoachWorkoutBuilder'] });
      expect({ after, asked: questions().length }).toEqual({ after, asked: 0 });
    };
    for (const name of TABS) {
      await tab(v, name); still(`tab ${name}`);
      await tab(v, name); still(`tab ${name} twice`);
    }
    for (const row of ['All 45 clients', 'Needs you']) { await tab(v, 'Home'); await press(v.getByText(row)); still(row); }
    const off = router.attachPushNavigator(nav);
    router.setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
    for (const screen of PUSHES) {
      await act(async () => { router.routePushTap(screen, { alertId: ID, clientId: ID }); });
      await pass(300); still(`push ${screen}`);
    }
    for (const link of LINKS) {
      await act(async () => { router.routeAppLink(link); });
      await pass(300); still(`link ${link}`);
    }
    off();
    await tab(v, 'Programs');
    allOfItIsThere(v);
    await back();
    expect(questions()).toHaveLength(1);
    await leave();
    expect(pagesOf('Templates')).toEqual(['ProgramsLibrary']);
  });
});

describe('LO attack, the row in Settings', () => {
  it('over a day of a program: the tab asks for the new one only, Leave opens the list, and the change to the day is on the server', async () => {
    const v = await start();
    await go('Templates', { screen: 'ProgramHistory', params: { programId: 'g1' }, initial: false });
    await go('Templates', { screen: 'CoachWorkoutBuilder', params: { planId: 'p1' } });
    expect(names(v)).toEqual(['Leg day']);
    await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Leg day two'); });
    await tapRow(v);
    expect(pagesOf('Templates')).toEqual(['ProgramsLibrary', 'ProgramHistory', 'CoachWorkoutBuilder', 'CoachWorkoutBuilder']);
    expect(names(v)).toEqual(['']);
    expect(v.getAllByLabelText('Plan name', { includeHiddenElements: true }).map((b) => b.props.value)).toEqual(['Leg day two', '']);
    await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Push day A'); });
    await tab(v, 'Programs');
    expect(questions()).toHaveLength(1);
    await leave();
    await pass(5_000);
    expect(pagesOf('Templates')).toEqual(['ProgramsLibrary']);
    expect(mockEnv.sent.filter((s) => s.includes('Leg day two')).length).toBeGreaterThan(0);
    expect(mockEnv.sent.filter((s) => s.includes('Push day A'))).toEqual([]);
    expect(mockEnv.made).toBe(0);
  });

  it('Back after Leave goes on to Settings, where the coach came from', async () => {
    const v = await writeNew();
    await back();
    await leave();
    expect(nav.getCurrentRoute()?.name).toBe('ProgramsLibrary');
    await back();
    expect(nav.getCurrentRoute()?.name).toBe('SettingsHome');
    expect(v).toBeTruthy();
  });

  it('Create plan from this door: one workout, the list of programs, and the row then opens an empty page', async () => {
    const v = await writeNew();
    await press(v.getByTestId('builder-save'));
    await pass(3_000);
    expect(mockEnv.made).toBe(1);
    expect(nav.getCurrentRoute()?.name).toBe('ProgramsLibrary');
    expect(jest.mocked(Alert.alert).mock.calls.map(([t]) => t)).toEqual(['Plan saved']);
    await tapRow(v);
    expect(names(v)).toEqual(['']);
  });

  it('Create plan is slow, and the coach taps the row again meanwhile: what stands there, and what is made', async () => {
    const v = await writeNew();
    mockEnv.takes = 4_000;
    await press(v.getByTestId('builder-save'));
    await pass(200);
    await tapRow(v);
    const during = { names: names(v), pages: pagesOf('Templates') };
    await pass(8_000);
    expect({ during, after: pagesOf('Templates'), made: mockEnv.made, said: jest.mocked(Alert.alert).mock.calls.map(([t]) => t) }).toEqual({
      during: { names: ['Push day A'], pages: ['ProgramsLibrary', 'CoachWorkoutBuilder'] }, after: ['ProgramsLibrary'], made: 1, said: ['Plan saved'],
    });
  });

  it('Create plan fails while the coach is with the clients: the coach is told, the workout stands, and Back asks', async () => {
    const v = await writeNew();
    Object.assign(mockEnv, { takes: 2_000, fails: true });
    await press(v.getByTestId('builder-save'));
    await pass(200);
    await tab(v, 'Home');
    await press(v.getByText('Needs you'));
    await pass(8_000);
    expect(jest.mocked(Alert.alert).mock.calls.map(([t]) => t)).toEqual(['Could not save workout']);
    await tab(v, 'Programs');
    allOfItIsThere(v);
    await back();
    expect(questions()).toHaveLength(1);
  });
});
