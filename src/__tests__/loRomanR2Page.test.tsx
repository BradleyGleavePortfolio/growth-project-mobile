/**
 * LO lens, round 2 of growth-project-mobile#1231: "Look in your messages with Jordan before you send it again." The coach
 * does that from the client's file, in the app's own tabs, and comes back. The set-up is clientFileReadAgain.test.tsx's.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import type { ClientsStackParamList, CoachTabParamList, MessagesStackParamList } from '../navigation/CoachNavigator';
import { coachApi } from '../services/api';
import { macrosApi } from '../api/macrosApi';
import { useCoachStore } from '../store/coachStore';
import { bucketDateLocal, getTodayString } from '../utils/date';
import { SIGNED_UP } from '../lib/__fixtures__/savedProfileRows';
import * as server from '../testSupport/romanAnswers';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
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
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getClientSummary: jest.fn(), getClientTimeline: jest.fn(), getClientWeek: jest.fn(), getClients: jest.fn() },
}));
jest.mock('../services/commandCenterApi', () => ({ commandCenterApi: { dismissAlert: jest.fn() } }));
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn() } }));
jest.mock('../components/coach/CoachAiSection', () => () => null);
jest.mock('../screens/coach/client-detail/ConsultationSummaryCard', () => ({ ConsultationSummaryCard: () => null }));
jest.mock('../screens/coach/client-detail/ProfileRow', () => ({ ProfileRow: () => null }));
jest.mock('../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: null, isLoading: false, isError: false }) }));
jest.mock('../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({}) }));
jest.mock('../lib/money/headCoachRole', () => ({ useHeadCoachHandlesMoney: () => false }));
jest.mock('../screens/coach/client-detail/WorkoutsTab', () => ({ WorkoutsTab: () => null }));
jest.mock('../screens/coach/client-detail/FoodLogReviewSection', () => ({ FoodLogReviewSection: () => null }));
jest.mock('../screens/coach/client-detail/TimelineTab', () => ({ TimelineTab: () => null }));
jest.mock('../screens/coach/client-detail/ProgressTab', () => ({ ProgressTab: () => null }));
jest.mock('../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
// The two health tabs with the real suggestion and nothing else: which of them stands is the page's own doing.
jest.mock('../screens/coach/client-detail/HealthFitnessTab', () => ({ HealthFitnessTab: ({ clientId }: { clientId: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('../screens/coach/client-detail/WearableInsightPanel').WearableInsightPanel, { side: 'coach', bucket: 'HEALTH_FITNESS', clientId }) }));
jest.mock('../screens/coach/client-detail/SleepRecoveryTab', () => ({ SleepRecoveryTab: ({ clientId }: { clientId: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('../screens/coach/client-detail/WearableInsightPanel').WearableInsightPanel, { side: 'coach', bucket: 'SLEEP_RECOVERY', clientId }) }));
jest.mock('../screens/coach/client-detail/WeeklySummaryTab', () => ({ WeeklySummaryTab: () => null }));
jest.mock('../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

const params = { clientId: 'client-test', clientName: 'Sam Rivera' };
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
let qc: QueryClient;
const mount = () => render(
  <QueryClientProvider client={qc}>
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
    </SafeAreaInsetsContext.Provider>
  </QueryClientProvider>,
);

const ROMAN = 'Hey Sam, your deep sleep dipped. Did your evenings change?';
const OWN = 'Sam, forget the numbers this week. Call me when you can.';
const MAYBE = 'This may have been sent already. Look in your messages with this client before you send it again.';
type View = Awaited<ReturnType<typeof mount>>;
const press = (v: View, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
const stands = (v: View) => [v.getByTestId('coach-insight-draft-input').props.value, v.queryByTestId('coach-insight-sheet-error')?.props.children ?? null];

beforeEach(() => {
  jest.clearAllMocks();
  useCoachStore.getState().reset();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const now = new Date();
  const monday = bucketDateLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)));
  (coachApi.getClientSummary as jest.Mock).mockReset().mockImplementation(async () => ({ data: { client_name: 'Sam Rivera', profile: { ...SIGNED_UP, dietary_restrictions: [] }, today: {}, open_safety_alert: null } }));
  (coachApi.getClientTimeline as jest.Mock).mockReset().mockResolvedValue({ data: { meals: [], checkIns: [], weights: [] } });
  (coachApi.getClientWeek as jest.Mock).mockReset().mockResolvedValue({ data: { week_start: monday, today: getTodayString(), assignments: [] } });
  (macrosApi.currentForClient as jest.Mock).mockReset().mockResolvedValue({ data: null });
  (coachApi.getClients as jest.Mock).mockReset().mockResolvedValue({ data: [{ id: 'client-test', name: 'Sam Rivera', role: 'student', archived_at: null }] });
  mockGet.mockReset().mockImplementation(async (url: string) => (/insights\/coach/.test(url) ? { data: {
    observation: 'Deep sleep down', hypothesis: 'Late caffeine', suggested_action: 'Ask', suggested_message_draft: ROMAN, confidence_level: 'fairly_sure', source_metrics: ['SLEEP_DEEP_MIN'],
  } } : { data: {} }));
  mockPost.mockReset().mockRejectedValue(server.noAnswer());
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { qc.clear(); jest.restoreAllMocks(); });

const lost = async () => {
  const v = await mount();
  await act(async () => undefined);
  await fireEvent.press(await v.findByLabelText('Recovery'));
  await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
  await press(v, 'coach-insight-panel');
  await press(v, 'coach-insight-review-cta');
  await act(async () => { fireEvent.changeText(v.getByTestId('coach-insight-draft-input'), OWN); });
  await press(v, 'coach-insight-edit-send');
  await waitFor(() => expect(stands(v)).toEqual([OWN, MAYBE]));
  await act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); });
  return v;
};

it('P1 by "Message Sam" to the chat in Messages and back by the tab Clients: the words and the line still stand', async () => {
  const v = await lost();
  await fireEvent.press(v.getByText('Message Sam'));
  expect(ref.getCurrentRoute()?.name).toBe('ClientMessages');
  await act(async () => { ref.navigate('ClientsStack' as never); });
  await act(async () => undefined);
  expect(ref.getCurrentRoute()?.name).toBe('ClientDetail');
  await press(v, 'coach-insight-review-cta');
  expect(stands(v)).toEqual([OWN, MAYBE]);
});

it('P2 another tab of the same file and back: the words and the line still stand', async () => {
  const v = await lost();
  await fireEvent.press(v.getByLabelText('Summary'));
  await fireEvent.press(v.getByLabelText('Recovery'));
  await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
  await press(v, 'coach-insight-panel');
  await press(v, 'coach-insight-review-cta');
  expect(stands(v)).toEqual([OWN, MAYBE]);
});
