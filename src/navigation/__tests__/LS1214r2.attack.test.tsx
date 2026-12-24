/** LS lens, round 2 of growth-project-mobile#1214: attacks. The frame is that of newWorkoutFromSettings.test.tsx, with slow and failing saves. */
import React from 'react';
import { Alert, Text, type AlertButton } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';

const mockEnv = { takes: 0, saves: 'work' as 'work' | 'fail', ai: 'paused' as 'on' | 'paused', sent: [] as string[] };
const mockWait = () => new Promise<void>((done) => { setTimeout(done, mockEnv.takes); });
const mockPlan = (id: string) => ({
  id, coach_id: 'c', name: 'Leg day', type: 'strength', duration_estimate_minutes: 45, created_at: 'x', updated_at: 'x', archived_at: null, program_id: null,
  exercises: [{ id: '10000000-0000-4000-8000-000000000000', workout_plan_id: id, exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 10,
    unit: 'reps', rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null }],
});
// The switches of the store build that matter here.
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
      get: async (url: string) => ({ data: url.startsWith('/workout-plans/') ? mockPlan(url.split('/')[2]) : { items: [], next_cursor: null, goal_tags: [] } }),
      post: async (url: string) => { await mockWait(); mockEnv.sent.push(`POST ${url}`); if (mockEnv.saves === 'fail') throw new Error('no'); return { data: mockPlan('made') }; },
      put: async (url: string) => { await mockWait(); mockEnv.sent.push(`PUT ${url}`); if (mockEnv.saves === 'fail') throw new Error('no'); return { data: mockPlan(url.split('/')[2]).exercises }; },
      patch: async (url: string) => {
        if (url.endsWith('/autosave')) return { data: { head_revision_index: 1, lock_token: '0000000000abc001', saved_at: '2026-12-24T00:00:00.000Z' } };
        await mockWait(); mockEnv.sent.push(`PATCH ${url}`); if (mockEnv.saves === 'fail') throw new Error('no'); return { data: mockPlan(url.split('/')[2]) };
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
jest.mock('../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: mockEnv.ai, credits: { remaining_pct: 80, resets_at: null } }) } }));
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

import { COACH_PUSH_ROUTES, attachPushNavigator, routeAppLink, routeInAppNotification, setPushSession, __resetPushTapRouterForTests } from '../../services/pushTapRouter';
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
  jest.useFakeTimers();
  Object.assign(mockEnv, { takes: 0, saves: 'work', ai: 'paused', sent: [] });
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });


const titles = () => jest.mocked(Alert.alert).mock.calls.map(([title]) => title);
const newBuilder = () => nav.getRootState().routes.find((r) => r.name === 'Templates')?.state?.routes.filter((r) => r.name === 'CoachWorkoutBuilder' && !(r.params as { planId?: string } | undefined)?.planId).length;
/** A saved workout in the Programs tab whose "Save changes" is slow, and the row in Settings while it runs. */
async function savedThenRow(): Promise<View> {
  const v = await start();
  await go('Templates', { screen: 'CoachWorkoutBuilder', params: { planId: 'p1' }, initial: false });
  expect(names(v)).toEqual(['Leg day']);
  mockEnv.takes = 6_000;
  await press(v.getByTestId('builder-save'));
  await tapRow(v);
  expect(pagesOf('Templates')).toEqual(['ProgramsLibrary', 'CoachWorkoutBuilder', 'CoachWorkoutBuilder']);
  expect(newBuilder()).toBe(1);
  return v;
}

describe('two builders in one tab: "Save changes" of a saved workout is slow, and the row in Settings opens a new one over it', () => {
  it('A1 the new, empty page is not closed by the save of the other', async () => {
    const v = await savedThenRow();
    expect(titles()).toEqual([]);
    await pass(30_000);
    expect(titles()).toEqual(['Plan saved']);
    expect({ onTop: nav.getCurrentRoute()?.params, newOnes: newBuilder(), names: names(v) }).toEqual({ onTop: undefined, newOnes: 1, names: expect.arrayContaining(['']) });
  });

  it('A2 with a name in the new one: nothing asks without a step of the coach', async () => {
    const v = await savedThenRow();
    await act(async () => { await fireEvent.changeText(v.getAllByLabelText('Plan name').find((b) => b.props.value === '') as never, 'Push day A'); });
    await pass(30_000);
    expect(titles()).toEqual(['Plan saved']);
  });

  it('A2b and if it asks: what Leave does then (the new one is not lost)', async () => {
    const v = await savedThenRow();
    await act(async () => { await fireEvent.changeText(v.getAllByLabelText('Plan name').find((b) => b.props.value === '') as never, 'Push day A'); });
    await pass(30_000);
    if (questions().length) await leave();
    expect({ newOnes: newBuilder(), names: names(v) }).toEqual({ newOnes: 1, names: expect.arrayContaining(['Push day A']) });
  });
});

describe('a new workout from Settings, more ways off and in', () => {
  it('A3 every notice a coach can get, and every link: the workout still stands with everything in it, nothing asks', async () => {
    const v = await writeNew();
    __resetPushTapRouterForTests();
    attachPushNavigator({
      isReady: () => nav.isReady(), navigate: (name, params) => nav.navigate(name, params), dispatch: (action) => nav.dispatch(action), getRootState: () => nav.getRootState() as never,
    });
    setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
    const id = '10000000-0000-4000-8000-000000000001';
    const seen: string[] = [];
    for (const screen of Object.keys(COACH_PUSH_ROUTES)) {
      let ok = false;
      await act(async () => { ok = routeInAppNotification(screen, { alertId: id, clientId: id, eventId: id }); });
      await pass(300);
      seen.push(`${screen} ${ok} ${nav.getCurrentRoute()?.name}`);
      expect([screen, builders()]).toEqual([screen, ['Templates']]);
    }
    for (const path of ['messages', `coach/clients/${id}`, `coach/clients/${id}/checkins`, 'coach/invite-codes', `coach/sessions/${id}`, 'coach/brief/today', 'coach/alerts', 'coach/money', 'coach/billing/refunds', `coach/purchases/${id}`]) {
      await act(async () => { routeAppLink(path); });
      await pass(300);
      seen.push(`${path} ${nav.getCurrentRoute()?.name}`);
      expect([path, builders()]).toEqual([path, ['Templates']]);
    }
    expect(questions()).toHaveLength(0);
    process.stdout.write(`A3 ${seen.join(' | ')}\n`);
    await tab(v, 'Programs');
    allOfItIsThere(v);
  });

  it('A4 two quick taps on the row make one page', async () => {
    const v = await start();
    await go('SettingsStack', { screen: 'SettingsHome', pop: true });
    const row = v.getByLabelText('Open workout builder');
    await act(async () => { await fireEvent.press(row); await fireEvent.press(row); });
    await pass(1_000);
    expect(pagesOf('Templates')).toEqual(['ProgramsLibrary', 'CoachWorkoutBuilder']);
    await back();
    expect(nav.getCurrentRoute()?.name).toBe('ProgramsLibrary');
    expect(questions()).toHaveLength(0);
  });

  it('A5 Create plan is slow, Back, and the row again: the new page is empty and stays when the first save has its answer', async () => {
    const v = await writeNew();
    mockEnv.takes = 5_000;
    await press(v.getByTestId('builder-save'));
    await back();
    expect(nav.getCurrentRoute()?.name).toBe('ProgramsLibrary');
    await tapRow(v);
    expect(names(v)).toEqual(['']);
    await pass(30_000);
    expect(titles()).toEqual(['Plan saved']);
    expect(pagesOf('Templates')).toEqual(['ProgramsLibrary', 'CoachWorkoutBuilder']);
    expect(names(v)).toEqual(['']);
  });

  it('A6 a new one over a saved one, the tab tapped: one question, Leave opens the list, both are gone', async () => {
    const v = await start();
    await go('Templates', { screen: 'CoachWorkoutBuilder', params: { planId: 'p1' }, initial: false });
    await tapRow(v);
    await act(async () => { await fireEvent.changeText(v.getAllByLabelText('Plan name').find((b) => b.props.value === '') as never, 'Push day A'); });
    await tab(v, 'Programs');
    expect(questions()).toHaveLength(1);
    await leave();
    expect(pagesOf('Templates')).toEqual(['ProgramsLibrary']);
    expect(questions()).toHaveLength(1);
  });

  it('A7 Create plan of a new one over a saved one: says it is saved and closes only itself', async () => {
    const v = await start();
    await go('Templates', { screen: 'CoachWorkoutBuilder', params: { planId: 'p1' }, initial: false });
    await tapRow(v);
    await act(async () => { await fireEvent.changeText(v.getAllByLabelText('Plan name').find((b) => b.props.value === '') as never, 'Push day A'); });
    await press(v.getAllByTestId('builder-save').at(-1));
    await pass(5_000);
    expect(titles()).toEqual(['Plan saved']);
    expect(nav.getCurrentRoute()?.params).toEqual({ planId: 'p1' });
  });
});

describe('the same closing line in the Clients tab (as on main)', () => {
  it("A8 a client's copy whose Save changes is slow, and a safety alert opened over it: the alert is not closed by that save", async () => {
    const v = await start();
    await go('ClientsStack', { screen: 'CoachWorkoutBuilder', params: { planId: 'p1', clientId: 'cl1', clientName: 'Ana Diaz' }, initial: false });
    mockEnv.takes = 6_000;
    await press(v.getByTestId('builder-save'));
    await go('ClientsStack', { screen: 'CoachSafetyAlert', params: { alertId: 'a1' }, initial: false });
    expect(nav.getCurrentRoute()?.name).toBe('CoachSafetyAlert');
    await pass(30_000);
    expect({ titles: titles(), here: nav.getCurrentRoute()?.name }).toEqual({ titles: ['Plan saved'], here: 'CoachSafetyAlert' });
  });
});
