/**
 * LS lens, growth-project-mobile#1204 round 2: the weight and the food limits in the client's file, through the real page.
 */
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import type { ClientsStackParamList, CoachTabParamList, MessagesStackParamList } from '../navigation/CoachNavigator';
import { coachApi } from '../services/api';
import { commandCenterApi } from '../services/commandCenterApi';
import { macrosApi } from '../api/macrosApi';
import { HapticService } from '../ui/haptics/haptics.service';
import { useCoachStore } from '../store/coachStore';
import { bucketDateLocal, getTodayString } from '../utils/date';
import { featureFlags } from '../config/featureFlags';
import { NEVER_ASKED, SIGNED_UP } from '../lib/__fixtures__/savedProfileRows';

jest.mock('../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
const mockFlags = featureFlags as Record<string, boolean>;
jest.mock('../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), mediumImpact: jest.fn(), softImpact: jest.fn(), success: jest.fn(), error: jest.fn() },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default,
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-test' }) }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../services/api', () => ({ coachApi: {
  getClientSummary: jest.fn(), getClientTimeline: jest.fn(), getClientWeek: jest.fn(), getClients: jest.fn(),
} }));
jest.mock('../services/commandCenterApi', () => ({ commandCenterApi: { dismissAlert: jest.fn() } }));
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn() } }));
function mockMarker(id: string) {
  return () => jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, id);
}
jest.mock('../components/coach/CoachAiSection', () => () => null);
jest.mock('../screens/coach/client-detail/ConsultationSummaryCard', () => ({ ConsultationSummaryCard: () => null }));
jest.mock('../screens/coach/client-detail/ProfileRow', () => ({ ProfileRow: ({ label, value }: { label: string; value: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { testID: label }, value) }));
jest.mock('../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: null, isLoading: false, isError: false }) }));
jest.mock('../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({}) }));
jest.mock('../lib/money/headCoachRole', () => ({ useHeadCoachHandlesMoney: () => false }));
jest.mock('../screens/coach/client-detail/WorkoutsTab', () => ({ WorkoutsTab: mockMarker('workouts-body') }));
jest.mock('../screens/coach/client-detail/FoodLogReviewSection', () => ({ FoodLogReviewSection: ({ onOpenMessages }: { onOpenMessages: () => void }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { onPress: onOpenMessages }, 'logs-body') }));
jest.mock('../screens/coach/client-detail/TimelineTab', () => ({ TimelineTab: mockMarker('timeline-body') }));
jest.mock('../screens/coach/client-detail/ProgressTab', () => ({ ProgressTab: mockMarker('progress-body') }));
jest.mock('../screens/coach/client-detail/HealthFitnessTab', () => ({ HealthFitnessTab: () => null }));
jest.mock('../screens/coach/client-detail/SleepRecoveryTab', () => ({ SleepRecoveryTab: () => null }));
jest.mock('../screens/coach/client-detail/WeeklySummaryTab', () => ({ WeeklySummaryTab: () => null }));
jest.mock('../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: mockMarker('paused-plans') }));

const params = { clientId: 'client-test', clientName: 'Sam Rivera' };
const CHAT = { clientId: params.clientId, clientName: params.clientName };
// The app's two places for a chat: Messages over its inbox, and Clients over the list and the file.
const Tab = createBottomTabNavigator<CoachTabParamList>();
const Clients = createNativeStackNavigator<ClientsStackParamList>();
const Inbox = createNativeStackNavigator<MessagesStackParamList>();
const ref = createNavigationContainerRef<CoachTabParamList>();
const Nothing = () => null;
const MessagesTab = () => (
  <Inbox.Navigator screenOptions={{ headerShown: false }}>
    <Inbox.Screen name="MessagesInbox" component={Nothing} />
    <Inbox.Screen name="ClientMessages" component={Nothing} />
  </Inbox.Navigator>
);
const ClientsTab = () => (
  <Clients.Navigator screenOptions={{ headerShown: false }}>
    <Clients.Screen name="ClientsList" component={Nothing} />
    <Clients.Screen name="ClientDetail" component={ClientDetailScreen} />
    <Clients.Screen name="ClientMessages" component={Nothing} />
  </Clients.Navigator>
);
const mount = () => render(
  <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
    <NavigationContainer ref={ref} initialState={{ index: 1, routes: [
      { name: 'Messages' },
      { name: 'ClientsStack', state: { index: 1, routes: [{ name: 'ClientsList' }, { name: 'ClientDetail', params }] } },
    ] }}>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Messages" component={MessagesTab} />
        <Tab.Screen name="ClientsStack" component={ClientsTab} />
      </Tab.Navigator>
    </NavigationContainer>
  </SafeAreaInsetsContext.Provider>,
);

const summaryRead = coachApi.getClientSummary as jest.Mock;
const dismiss = commandCenterApi.dismissAlert as jest.Mock;
let row: object = {};

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.coachTabsV2 = true;
  useCoachStore.getState().reset();
  const now = new Date();
  const monday = bucketDateLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)));
  row = { ...SIGNED_UP, dietary_restrictions: [] };
  summaryRead.mockReset().mockImplementation(async () => ({
    data: { client_name: 'Sam Rivera', profile: row, today: {}, open_safety_alert: null },
  }));
  (coachApi.getClientTimeline as jest.Mock).mockReset().mockResolvedValue({ data: { meals: [], checkIns: [], weights: [] } });
  (coachApi.getClientWeek as jest.Mock).mockReset().mockResolvedValue({ data: { week_start: monday, today: getTodayString(), assignments: [] } });
  (macrosApi.currentForClient as jest.Mock).mockReset().mockResolvedValue({ data: null });
  (coachApi.getClients as jest.Mock).mockReset().mockResolvedValue({ data: [{ id: 'client-test', name: 'Sam Rivera', role: 'student', archived_at: null }] });
  dismiss.mockReset().mockResolvedValue({ data: { ok: true } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  const overlaps = jest.mocked(console.error).mock.calls.filter(([m]) => String(m).includes('overlapping act()'));
  jest.restoreAllMocks();
  expect(overlaps).toEqual([]); // TEST-LEAK: acts out of order leave React's act scope stuck for every later test
});

const says = (view: Awaited<ReturnType<typeof mount>>) => view.getByTestId('Food limits').props.children;
async function fileOnSummary() {
  const view = await mount();
  await act(async () => undefined);
  await fireEvent.press(await view.findByLabelText('Summary'));
  return view;
}
const away = async (view: Awaited<ReturnType<typeof mount>>) => {
  await fireEvent.press(view.getByText('Message Sam'));
  expect(ref.getCurrentRoute()?.name).toBe('ClientMessages');
};
const back = async () => {
  await act(async () => { ref.navigate('ClientsStack' as never); });
  await act(async () => undefined);
  expect(ref.getCurrentRoute()?.name).toBe('ClientDetail');
};

const answer = (more: object) => summaryRead.mockImplementation(async () => ({ data: { client_name: 'Sam Rivera', profile: row, today: {}, open_safety_alert: null, ...more } }));


const shown = (view: Awaited<ReturnType<typeof mount>>) => ['Weight', 'Profile weight'].map((label) => view.queryByTestId(label)?.props.children);
const day = `${getTodayString()}T00:00:00.000Z`;

it('two weigh-ins on one day: the newer one stands there, as the client reads it on Progress', async () => {
  // The server sorts by day alone (coach.service.ts, orderBy date desc), and an index read backwards brings the newer row of a day first.
  row = { ...SIGNED_UP, current_weight_lbs: 190 };
  answer({ weight_logs: [
    { id: 'w3', weight_lbs: 183, date: day, logged_at: `${getTodayString()}T18:00:00.000Z` },
    { id: 'w2', weight_lbs: 185, date: day, logged_at: `${getTodayString()}T07:00:00.000Z` },
    { id: 'w1', weight_lbs: 188, date: '2026-12-01T00:00:00.000Z', logged_at: '2026-12-01T07:00:00.000Z' },
  ] });
  expect(shown(await fileOnSummary())).toEqual(['183 lbs', undefined]);
});

it.each([
  ['no weigh-in and no weight in the profile', { current_weight_lbs: null }, [], ['\u2014', undefined]],
  ['a weigh-in of today over the weight of sign-up', { current_weight_lbs: 190 }, [{ id: 'a', weight_lbs: 180.78, date: day }], ['180.8 lbs', undefined]],
  ['sign-up not finished, no weigh-in', { onboardingCompleted: false, current_weight_lbs: 190 }, [], [undefined, '190 lbs']],
  ['an old day entered late', { current_weight_lbs: 190 }, [{ id: 'a', weight_lbs: 181, date: day }, { id: 'b', weight_lbs: 189, date: '2026-12-01T00:00:00.000Z' }], ['181 lbs', undefined]],
])('the weight: %s', async (_, more, weight_logs, weight) => {
  row = { ...SIGNED_UP, ...more };
  answer({ weight_logs });
  expect(shown(await fileOnSummary())).toEqual(weight);
});

it('a read that fails twice, then comes back: marked, marked, no mark', async () => {
  row = { ...SIGNED_UP, dietary_pattern: 'vegan', dietary_restrictions: [] };
  const view = await fileOnSummary();
  expect(says(view)).toBe('Vegan');
  for (let i = 0; i < 2; i += 1) {
    await away(view);
    summaryRead.mockRejectedValueOnce(new Error('Network Error'));
    await back();
    expect(says(view)).toBe('Vegan. This may be out of date.');
  }
  await away(view);
  row = { ...SIGNED_UP, dietary_pattern: 'none', dietary_restrictions: [] };
  await back();
  expect(says(view)).toBe('None named');
});

it('refused, then a lost signal: still no answer, never the old names as if they held', async () => {
  const view = await fileOnSummary();
  expect(says(view)).toBe('None named');
  await away(view);
  summaryRead.mockRejectedValueOnce(Object.assign(new Error('Not found'), { response: { status: 404 } }));
  await back();
  expect(says(view)).toBe('Could not be read');
  await away(view);
  summaryRead.mockRejectedValueOnce(new Error('Network Error'));
  await back();
  expect(says(view)).toBe('Could not be read');
});
