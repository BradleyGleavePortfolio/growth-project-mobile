/**
 * LS round 1 on BUILDER-ASKS-M: the workout builder also stands in the Clients tab (Settings, "Workout builder"). There the
 * coach's Home takes it away with everything in it and nothing asks: "All N clients" and "Needs you" jump with a nested
 * navigate and `pop: true`, which the library applies while it draws, so no page below hears that it goes.
 *
 * Real: the coach tab bar (CoachNavigator), the Clients stack, the builder, Home's own two calls (CommandCenterScreen) and
 * the push router. Stand-ins: the network, the phone's question window, the look of Home (two rows with the calls it is
 * given) and every other page, a label; Settings' row makes the call of SettingsScreen.tsx:639. Names are made up.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, BackHandler, Text, type AlertButton } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const MockText = Text;
const mockPlan = (id: string) => ({
  id, coach_id: 'c', name: 'Leg day', type: 'strength', duration_estimate_minutes: 45, created_at: 'x', updated_at: 'x', archived_at: null, program_id: null,
  exercises: [{ id: '10000000-0000-4000-8000-000000000000', workout_plan_id: id, exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 10,
    unit: 'reps', rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null }],
});
jest.mock('../../services/api', () => ({
  __esModule: true,
  coachApi: { getClients: async () => ({ data: [] }), getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) },
  default: {
    get: async (url: string) => ({ data: url.startsWith('/workout-plans/') ? mockPlan(url.split('/')[2]) : {} }),
    post: async () => ({ data: mockPlan('made') }), put: async () => ({ data: [] }), patch: async () => ({ data: {} }), delete: async () => ({ data: {} }),
  },
}));
jest.mock('../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: async (id: string) => ({ data: { id, name: 'Back Squat' } }),
  search: async () => ({ data: { items: [{ id: 'squat', name: 'Back Squat', bodyPart: 'upper legs' }], nextCursor: null, total: 1 } }),
} }));
jest.mock('../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'paused', credits: { remaining_pct: 80, resets_at: null } }) } }));
// The switches of the store build that matter here.
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, coachTabsV2: true, coachHomeV11: true, mwbAutosave: true, mwbPrograms: true, coachCommunity: true, communityHomeV2: true, coachAiCredits: false } };
});
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../screens/client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../screens/coach/home-v11/CoachHomeV11', () => ({
  __esModule: true,
  default: function Home(p: { onOpenClients: () => void; onOpenNeedsYou: () => void }) {
    return <><MockText onPress={p.onOpenClients}>All 45 clients</MockText><MockText onPress={p.onOpenNeedsYou}>Needs you</MockText></>;
  },
}));
jest.mock('../../screens/coach/SettingsScreen', () => ({
  __esModule: true,
  default: function Settings() {
    const navigation = require('@react-navigation/native').useNavigation();
    return <MockText onPress={() => navigation.navigate('ClientsStack', { screen: 'CoachWorkoutBuilder' })}>Workout builder</MockText>;
  },
}));
jest.mock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
for (const name of ['ProgramsStackNavigator', 'CoachCommunityNavigator']) {
  jest.doMock(`../${name}`, () => ({ __esModule: true, default: function Screen() { return <MockText>{name}</MockText>; } }));
}
const REAL = ['../screens/coach/CoachWorkoutBuilderScreen', '../screens/coach/command-center/CommandCenterScreen', '../screens/coach/SettingsScreen', '../screens/coach/ed/FirstPaymentWowHost'];
const source = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const [, modulePath] of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  if (REAL.includes(modulePath)) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <MockText>{modulePath.split('/').pop()}</MockText>; } }));
}
const CoachNavigator = require('../CoachNavigator').default;
const { attachPushNavigator, setPushSession, routePushTap } = require('../../services/pushTapRouter');

type View = Awaited<ReturnType<typeof render>>;
type Nav = { index: number; routes: { name: string; state?: Nav }[] };
const nav = createNavigationContainerRef<ParamListBase>();
const tab = () => nav.getRootState().routes[nav.getRootState().index].name;
const clientsPages = () => (nav.getRootState() as unknown as Nav).routes.find((r) => r.name === 'ClientsStack')?.state?.routes.map((r) => r.name);
const pass = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = async (n: unknown) => { await act(async () => { await fireEvent.press(n as never); }); await pass(500); };
const type = (v: View, label: string, text: string) => act(async () => { await fireEvent.changeText(v.getByLabelText(label), text); });
const questions = () => jest.mocked(Alert.alert).mock.calls.filter(([title]) => title === 'Leave without saving?');
const answer = async (label: string) => {
  await act(async () => { (questions().at(-1)?.[2] as AlertButton[]).find((b) => b.text === label)?.onPress?.(); });
  await pass(500);
};
let androidBack: (() => boolean | null | undefined)[] = [];
let client: QueryClient;

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  androidBack = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, take) => {
    androidBack.push(take);
    return { remove: () => { androidBack = androidBack.filter((f) => f !== take); } };
  });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

/** Settings, Coach tools, "Workout builder"; a name and an exercise. */
async function writeOne(): Promise<View> {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}><NavigationContainer ref={nav}><CoachNavigator /></NavigationContainer></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await pass(500);
  await act(async () => { nav.navigate('SettingsStack', { screen: 'SettingsHome', pop: true }); });
  await pass(500);
  await press(v.getByText('Workout builder'));
  expect(nav.getCurrentRoute()?.name).toBe('CoachWorkoutBuilder');
  await type(v, 'Plan name', 'Push day A');
  await type(v, 'Search exercise catalog', 'squat');
  await pass(1_000);
  await press(v.getAllByText('Back Squat').at(-1));
  expect(v.getByTestId('row-0-header')).toBeTruthy();
  return v;
}
const goHome = async () => { await act(async () => { nav.navigate('CommandCenter'); }); await pass(500); expect(tab()).toBe('CommandCenter'); };

describe('a new workout opened from Settings stands in the Clients tab', () => {
  it('the door is the one Settings has', () => {
    const settings = fs.readFileSync(path.join(__dirname, '../../screens/coach/SettingsScreen.tsx'), 'utf8');
    expect(settings).toContain("navigation.navigate('ClientsStack', { screen: 'CoachWorkoutBuilder' })");
  });

  it('Home and back by the tab: it is still there', async () => {
    const v = await writeOne();
    await goHome();
    await press(v.getByRole('tab', { name: /^Clients/ }));
    expect(clientsPages()).toEqual(['ClientsList', 'CoachWorkoutBuilder']);
    expect(v.getByLabelText('Plan name').props.value).toBe('Push day A');
    expect(questions()).toHaveLength(0);
  });

  it('a tap on the Clients tab it stands in asks, and Leave opens the list', async () => {
    const v = await writeOne();
    await press(v.getByRole('tab', { name: /^Clients/ }));
    expect(questions()).toHaveLength(1);
    await answer('Leave');
    expect(clientsPages()).toEqual(['ClientsList']);
  });

  it.each(['All 45 clients', 'Needs you'])('Home, "%s": it asks before the workout is gone', async (row) => {
    const v = await writeOne();
    await goHome();
    await press(v.getByText(row));
    expect({ asked: questions().length, pages: clientsPages() }).toEqual({ asked: 1, pages: ['ClientsList', 'CoachWorkoutBuilder'] });
  });
});

describe('LS probe: a push while the question stands', () => {
  it.each(['arrow', 'android'])('%s: Leave takes the builder away, and not the page the push opened', async (way) => {
    const v = await writeOne();
    if (way === 'arrow') await press(v.getByLabelText('Back'));
    else { await act(async () => { [...androidBack].reverse().some((take) => take()); }); await pass(500); }
    expect(questions()).toHaveLength(1);
    await act(async () => {
      attachPushNavigator(nav);
      setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
      routePushTap('CoachBookingInbox');
    });
    await pass(500);
    expect(tab()).toBe('CalendarStack');
    await answer('Leave');
    expect({ tab: tab(), pages: clientsPages() }).toEqual({ tab: 'CalendarStack', pages: ['ClientsList'] });
  });
});

describe('LS probe: Settings, "Workout builder", while a saved workout is open on the Clients tab', () => {
  it('what the page is then', async () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const v = await render(
      <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
        <QueryClientProvider client={client}><NavigationContainer ref={nav}><CoachNavigator /></NavigationContainer></QueryClientProvider>
      </SafeAreaProvider>,
    );
    await pass(500);
    await act(async () => { nav.navigate('ClientsStack', { screen: 'CoachWorkoutBuilder', params: { planId: 'p1', clientId: 'cl1', clientName: 'Ana Diaz' }, initial: false }); });
    await pass(1_500);
    expect(v.getByLabelText('Plan name').props.value).toBe('Leg day');
    await act(async () => { nav.navigate('SettingsStack', { screen: 'SettingsHome', pop: true }); });
    await pass(500);
    await press(v.getByText('Workout builder'));
    const seen = { params: nav.getCurrentRoute()?.params ?? null, pages: clientsPages(), title: !!v.queryByText('New workout plan'), name: v.getByLabelText('Plan name').props.value };
    await press(v.getByLabelText('Back'));
    expect({ ...seen, asked: questions().length }).toEqual({ params: null, pages: ['ClientsList', 'CoachWorkoutBuilder'], title: true, name: '', asked: 0 });
  });
});
