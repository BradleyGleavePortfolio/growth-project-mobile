/**
 * FOOD-LIMITS-M: the coach's file of a client, in the app's own tabs, is read again when the coach comes back to it. The
 * two cases of the chat are the LS lens's of growth-project-mobile#1195 (btest/LS-1195-r2): the coach reads the food
 * limits, opens the chat with the file's own Message button, the client names an allergy there and saves it, and the coach
 * comes back to the file, which has stayed open under its tab. What stands stays until the answer, and nothing blinks.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState } from 'react-native';
import { makeAccessibilitySubscription } from '../screens/client/wearables/testSupport/accessibilityMocks';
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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { writeSync } from 'fs';
import * as server from '../testSupport/romanAnswers';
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
const mockHealthGet = jest.fn();
const mockHealthPost = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockHealthGet(...a), post: (...a: unknown[]) => mockHealthPost(...a) }, coachApi: {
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
const mockProgress: { weightLogs: { date: string; weight: number }[] } = { weightLogs: [] };
jest.mock('../screens/coach/client-detail/ProgressTab', () => ({ ProgressTab: ({ weightLogs }: typeof mockProgress) => { mockProgress.weightLogs = [...weightLogs]; return null; } }));
jest.mock('../screens/coach/client-detail/HealthFitnessTab', () => ({ HealthFitnessTab: ({ clientId }: { clientId: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('../screens/coach/client-detail/WearableInsightPanel').WearableInsightPanel, { side: 'coach', bucket: 'HEALTH_FITNESS', clientId }) }));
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
let qc = new QueryClient();
const mount = () => render(
  <QueryClientProvider client={qc}><SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
    <NavigationContainer ref={ref} initialState={{ index: 1, routes: [
      { name: 'Messages' },
      { name: 'ClientsStack', state: { index: 1, routes: [{ name: 'ClientsList' }, { name: 'ClientDetail', params }] } },
    ] }}>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Messages" component={MessagesTab} />
        <Tab.Screen name="ClientsStack" component={ClientsTab} />
      </Tab.Navigator>
    </NavigationContainer>
  </SafeAreaInsetsContext.Provider></QueryClientProvider>,
);

const summaryRead = coachApi.getClientSummary as jest.Mock;
const dismiss = commandCenterApi.dismissAlert as jest.Mock;
let row: object = {};

beforeEach(() => {
  jest.clearAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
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
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue(makeAccessibilitySubscription());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  const overlaps = jest.mocked(console.error).mock.calls.filter(([m]) => String(m).includes('overlapping act()'));
  jest.restoreAllMocks();
  expect(overlaps).toEqual([]); // TEST-LEAK: acts out of order leave React's act scope stuck for every later test
});


const MAYBE = 'This may have been sent already. Look in your messages with this client before you send it again.';
const OWN = 'My own words, typed for two minutes.';
const insight = { data: { observation: 'o', hypothesis: 'h', suggested_action: 'a', suggested_message_draft: 'R1', confidence_level: 'fairly_sure', source_metrics: ['STEPS'] } };
type View = Awaited<ReturnType<typeof mount>>;
const pause = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
const tap = async (v: View, id: string) => { await fireEvent.press(v.getByTestId(id)); await pause(); };
const seen = (v: View) => [v.getByTestId('coach-insight-draft-input').props.value, v.queryByTestId('coach-insight-sheet-error')?.props.children ?? null];
async function lost() {
  mockHealthGet.mockReset().mockResolvedValue(insight);
  mockHealthPost.mockReset().mockRejectedValueOnce(server.noAnswer());
  const v = await mount();
  await act(async () => undefined);
  await fireEvent.press(await v.findByLabelText('Fitness'));
  await v.findByTestId('coach-insight-panel');
  await tap(v, 'coach-insight-panel'); await tap(v, 'coach-insight-review-cta');
  await fireEvent.changeText(v.getByTestId('coach-insight-draft-input'), OWN);
  await tap(v, 'coach-insight-edit-send');
  expect(seen(v)).toEqual([OWN, MAYBE]);
  await fireEvent.press(v.getByLabelText('Dismiss the review sheet'));
  await pause();
  return v;
}

it('LSR2 the whole way: lost, closed, Message Sam, back to the file: the words and the line are there', async () => {
  const v = await lost();
  await fireEvent.press(v.getByText('Message Sam'));
  expect(ref.getCurrentRoute()?.name).toBe('ClientMessages');
  await act(async () => { ref.navigate('ClientsStack' as never); });
  await pause();
  await pause();
  expect(ref.getCurrentRoute()?.name).toBe('ClientDetail');
  await tap(v, 'coach-insight-review-cta');
  expect(seen(v)).toEqual([OWN, MAYBE]);
  await v.unmount();
});

it('LSR2 INFO another tab of the file and back', async () => {
  const v = await lost();
  await fireEvent.press(v.getByLabelText('Summary'));
  await fireEvent.press(v.getByLabelText('Fitness'));
  await pause();
  await pause();
  if (!v.queryByTestId('coach-insight-review-cta')) await tap(v, 'coach-insight-panel');
  await tap(v, 'coach-insight-review-cta');
  writeSync(1, `\n##[error]LSR2 file: another tab of the file and back: ${JSON.stringify(seen(v))}\n`);
  await v.unmount();
});
