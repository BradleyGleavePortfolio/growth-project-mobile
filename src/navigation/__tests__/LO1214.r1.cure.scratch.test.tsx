/**
 * LO round 1 on growth-project-mobile#1214. A new workout that was opened from Settings, "Workout builder", stands in the
 * Clients tab. Home's rows "Needs you" and "All clients" go to the list of that tab with a nested navigate and `pop`, and that
 * way off the page sends no beforeRemove: the workout is gone and nothing asked. The real CoachNavigator, the real builder and
 * the real Home frame (CommandCenterScreen) with its own two ways to Clients, and the real Settings page with its row; every other
 * page is a label. Either cure turns it green: the row opens the builder in Programs, or Home's rows ask first. Names are made up.
 */
import React from 'react';
import { Alert, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';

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
    default: { get: async () => ({ data: { items: [], next_cursor: null, goal_tags: [] } }), post: async () => ({ data: {} }), put: async () => ({ data: {} }), patch: async () => ({ data: {} }), delete: async () => ({ data: {} }) },
  };
});
for (const part of ['BookingOptionsEntry', 'AICreditsRow', 'CoachRomanSwitch', 'ProfileSection', 'SettingsToggles', 'BillingSection', 'DangerZone']) {
  jest.doMock(`../../screens/coach/settings/${part}`, () => ({ __esModule: true, [part]: () => null }));
}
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

const navSource = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (/CoachWorkoutBuilderScreen|CommandCenterScreen|\/SettingsScreen/.test(modulePath)) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.doMock('../CoachCommunityNavigator', () => ({ __esModule: true, default: function Screen() { return <Text>Community</Text>; } }));
for (const part of ['OverviewScreen', 'AtRiskScreen', 'WinStreaksScreen', 'InboxScreen', 'ActionQueueScreen', 'CoachHomeCards']) {
  jest.doMock(`../../screens/coach/command-center/${part}`, () => ({ __esModule: true, default: () => null }));
}
// Home's page itself reads the server; its rows call what the frame hands it, as CoachHomeV11.tsx:190 and :328 do.
jest.doMock('../../screens/coach/home-v11/CoachHomeV11', () => ({
  __esModule: true,
  default: ({ onOpenClients, onOpenNeedsYou }: { onOpenClients: () => void; onOpenNeedsYou: () => void }) => (
    <><Text onPress={onOpenClients}>All 45 clients</Text><Text onPress={onOpenNeedsYou}>Needs you</Text></>
  ),
}));
jest.doMock('../../screens/coach/SettingsScreen', () => jest.requireActual('../../screens/coach/LOScratchSettings'));
/* eslint-disable-next-line @typescript-eslint/no-var-requires */
const CoachNavigator = require('../CoachNavigator').default;

const nav = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
const pass = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = async (n: unknown) => { await act(async () => { await fireEvent.press(n as never); }); await pass(500); };
const tab = (v: View, name: string) => press(v.getByLabelText(new RegExp(`^${name}(, tab, \\d of \\d)?$`)));
const questions = () => jest.mocked(Alert.alert).mock.calls.filter(([title]) => title === 'Leave without saving?');
/** Every page that is open in some tab. */
const openPages = () => nav.getRootState().routes.flatMap((r) => r.state?.routes.map((page) => page.name) ?? []);
let client: QueryClient;
async function start(): Promise<View> {
  client = new QueryClient();
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}><NavigationContainer ref={nav}><CoachNavigator /></NavigationContainer></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await pass(500);
  return v;
}
async function write(v: View) {
  await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Push day A'); });
  await act(async () => { await fireEvent.changeText(v.getByLabelText('Search exercise catalog'), 'squat'); });
  await pass(1_000);
  await press(v.getAllByText('Back Squat').at(-1));
  expect(v.getByTestId('row-0-header')).toBeTruthy();
}
/** Home's gear, Settings, "Workout builder". */
async function fromSettings(v: View) {
  await act(async () => { nav.navigate('SettingsStack', { screen: 'SettingsHome', pop: true }); });
  await pass(300);
  await press(v.getByLabelText('Open workout builder'));
  expect(nav.getCurrentRoute()?.name).toBe('CoachWorkoutBuilder');
  await write(v);
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

it.each(['All 45 clients', 'Needs you'])('a new workout opened from Settings, then Home, then "%s": it is not gone without a question', async (row) => {
  const v = await start();
  await fromSettings(v);
  await tab(v, 'Home');
  expect(openPages()).toContain('CoachWorkoutBuilder');
  await press(v.getByText(row));
  // Either it asks, or the workout is still there: never neither.
  expect({ asked: questions().length > 0, there: openPages().includes('CoachWorkoutBuilder') }).not.toEqual({ asked: false, there: false });
});

it('the same workout opened from Programs is still there after Home, "All 45 clients" and Programs', async () => {
  const v = await start();
  await tab(v, 'Programs');
  await act(async () => { nav.navigate('Templates', { screen: 'CoachWorkoutBuilder', initial: false }); });
  await pass(500);
  await write(v);
  await tab(v, 'Home');
  await press(v.getByText('All 45 clients'));
  await tab(v, 'Programs');
  expect(nav.getCurrentRoute()?.name).toBe('CoachWorkoutBuilder');
  expect(v.getByLabelText('Plan name').props.value).toBe('Push day A');
  expect(questions()).toHaveLength(0);
});

it('cure: Back from it asks too, and Leave opens the Programs list', async () => {
  const v = await start();
  await fromSettings(v);
  await press(v.getAllByLabelText('Back').at(-1));
  expect(questions()).toHaveLength(1);
  await act(async () => { (questions()[0][2] as { onPress?: () => void }[])[1].onPress?.(); });
  await pass(500);
  expect(nav.getCurrentRoute()?.name).toBe('ProgramsLibrary');
});
