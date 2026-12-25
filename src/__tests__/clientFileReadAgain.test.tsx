/**
 * FOOD-LIMITS-M: the coach's file of a client, in the app's own tabs, is read again when the coach comes back to it. The
 * two cases of the chat are the LS lens's of growth-project-mobile#1195 (btest/LS-1195-r2): the coach reads the food
 * limits, opens the chat with the file's own Message button, the client names an allergy there and saves it, and the coach
 * comes back to the file, which has stayed open under its tab. What stands stays until the answer, and nothing blinks.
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
const mockProgress: { weightLogs: { date: string; weight: number }[] } = { weightLogs: [] };
jest.mock('../screens/coach/client-detail/ProgressTab', () => ({ ProgressTab: ({ weightLogs }: typeof mockProgress) => { mockProgress.weightLogs = [...weightLogs]; return null; } }));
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
it.each([['None named', { ...SIGNED_UP, dietary_restrictions: [] }], ['Has not said yet', NEVER_ASKED]])('the file said %s; after the chat it names the allergy the client has saved meanwhile', async (first, before) => {
  row = before;
  const view = await fileOnSummary();
  expect(says(view)).toBe(first);
  await away(view);
  row = { ...before, dietary_restrictions: ['Nut Allergy'] };
  await back();
  expect(says(view)).toBe('Nut allergy');
});

it('opening it reads once; while it is read again, and when that read fails, what stands stays: no loading page, no error page', async () => {
  row = { ...SIGNED_UP, dietary_restrictions: ['fish'] };
  const view = await fileOnSummary();
  expect(summaryRead).toHaveBeenCalledTimes(1);
  await away(view);
  let fail: (e: Error) => void = () => undefined;
  summaryRead.mockImplementationOnce(() => new Promise((_, no) => { fail = no; }));
  await back();
  expect([summaryRead.mock.calls.length, says(view)]).toEqual([2, 'Fish']);
  await act(async () => fail(new Error('Network Error')));
  expect(says(view)).toBe('Fish. This may be out of date.');
  await away(view);
  await back();
  expect(says(view)).toBe('Fish');
});

it('a client without a profile: a failed read on the way back does not put the error page over the file', async () => {
  row = null as unknown as object;
  const view = await fileOnSummary();
  await away(view);
  summaryRead.mockRejectedValueOnce(new Error('Network Error'));
  await back();
  expect(says(view)).toBe('Has not said yet. This may be out of date.');
});

it.each([
  ['does not know the client any more', () => summaryRead.mockImplementation(async () => ({ data: { error: 'Client not found' } }))],
  ['shuts the door', () => summaryRead.mockRejectedValue(Object.assign(new Error('Forbidden'), { response: { status: 403 } }))],
])('the server %s: could not be read, also over an older answer', async (_, refuse) => {
  const view = await fileOnSummary();
  expect(says(view)).toBe('None named');
  await away(view);
  refuse();
  await back();
  expect(says(view)).toBe('Could not be read');
});

it('opened for a client the server does not know any more: could not be read, never "has not said yet" (LS lens)', async () => {
  summaryRead.mockImplementation(async () => ({ data: { error: 'Client not found' } }));
  expect(says(await fileOnSummary())).toBe('Could not be read');
});

it('the weight is the newest weigh-in of the same answer; taken away again, the profile’s own under its own name (LO and LS lens)', async () => {
  row = { ...SIGNED_UP, current_weight_lbs: 190 };
  const answer = (weight_logs: object[]) => summaryRead.mockImplementation(async () => ({ data: { client_name: 'Sam Rivera', profile: row, today: {}, open_safety_alert: null, weight_logs } }));
  answer([{ id: 'w2', weight_lbs: 170, date: `${getTodayString()}T00:00:00.000Z` }, { id: 'w1', weight_lbs: 188, date: '2026-12-01T00:00:00.000Z' }]);
  const view = await fileOnSummary();
  const weight = () => ['Weight', 'Profile weight'].map((label) => view.queryByTestId(label)?.props.children);
  expect(weight()).toEqual(['170 lbs', undefined]);
  await away(view);
  answer([]);
  await back();
  expect(weight()).toEqual([undefined, '190 lbs']);
});

it.each([['later', false], ['earlier', true]])('two weigh-ins on one day, the %s one first in the answer: Weight is the later one, and Progress gets them in that order', async (_first, turned) => {
  const today = `${getTodayString()}T00:00:00.000Z`;
  const day = [{ id: 'evening', weight_lbs: 182, date: today, logged_at: '2026-12-24T19:00:00.000Z' }, { id: 'morning', weight_lbs: 128, date: today, logged_at: '2026-12-24T07:00:00.000Z' }];
  const old = { id: 'old', weight_lbs: 188, date: '2026-12-01T00:00:00.000Z', logged_at: '2026-12-24T21:00:00.000Z' }; // an old day entered last
  if (turned) day.reverse();
  summaryRead.mockImplementation(async () => ({ data: { client_name: 'Sam Rivera', profile: row, today: {}, open_safety_alert: null, weight_logs: [...day, old] } }));
  const view = await fileOnSummary();
  expect(view.getByTestId('Weight').props.children).toBe('182 lbs');
  await fireEvent.press(view.getByLabelText('Progress'));
  expect(mockProgress.weightLogs.sort((a, b) => a.date.localeCompare(b.date)).map((w) => w.weight)).toEqual([188, 128, 182]); // as ProgressTab sorts them
});

it('the app comes back to the front while the file is open: read again; not while the chat lies over it', async () => {
  const listeners = new Set<(s: string) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => { listeners.add(cb); return { remove: () => listeners.delete(cb) }; }) as never);
  const view = await fileOnSummary();
  row = { ...SIGNED_UP, dietary_restrictions: ['Nut Allergy'] };
  await act(async () => { listeners.forEach((cb) => cb('active')); });
  await act(async () => undefined);
  expect(says(view)).toBe('Nut allergy');
  await away(view);
  const before = summaryRead.mock.calls.length;
  await act(async () => { listeners.forEach((cb) => cb('active')); });
  expect(summaryRead).toHaveBeenCalledTimes(before);
});
