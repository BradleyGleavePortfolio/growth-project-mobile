/**
 * LS lens, growth-project-mobile#1204: the client's file, in the app's own tabs (the set-up of clientFileReadAgain.test.tsx).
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

it('B2 the weight of a client who has weighed in since sign-up is the newest weigh-in, not the one of sign-up', async () => {
  // As CoachService.getClientSummary sends it: the profile keeps the weight of sign-up (WeightService never writes it), weight_logs newest first.
  row = { ...SIGNED_UP, current_weight_lbs: 190, target_weight_lbs: 165 };
  answer({ weight_logs: [{ id: 'w2', weight_lbs: 170, date: getTodayString() }, { id: 'w1', weight_lbs: 188, date: '2026-12-01' }] });
  const view = await fileOnSummary();
  expect(view.getByTestId('Weight').props.children).toBe('170 lbs');
});

it('B1 the file of a vegan client who said Nothing does not say None named', async () => {
  row = { ...SIGNED_UP, dietary_pattern: 'vegan', dietary_restrictions: [] };
  const view = await fileOnSummary();
  expect(says(view)).not.toBe('None named');
});

it('C an older None named after a failed read on the way back is marked', async () => {
  const view = await fileOnSummary();
  expect(says(view)).toBe('None named');
  await away(view);
  summaryRead.mockRejectedValueOnce(new Error('Network Error'));
  await back();
  expect(view.queryByText(/out of date|could not be read/i) ?? says(view)).not.toBe('None named');
});

it('C the server does not know the client any more: that is no "has not said yet"', async () => {
  summaryRead.mockImplementation(async () => ({ data: { error: 'Client not found' } }));
  const view = await fileOnSummary();
  expect(view.queryByTestId('Food limits')?.props.children).not.toBe('Has not said yet');
});
