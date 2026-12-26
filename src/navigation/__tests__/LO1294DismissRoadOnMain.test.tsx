/**
 * LO round 1, growth-project-mobile#1294, B1: a community safety alert opened from the Needs you list can be dismissed on
 * that road. Before the change the row opened Actions, where the alert is read and dismissed; now it opens the client's
 * file, the space or the Community page. None of them has Dismiss for this alert, and the gold row stays first.
 *
 * Real: CoachNavigator, CoachCommunityNavigator, CommandCenterScreen with Actions, the Needs you list and the client
 * list's store. Stand-ins as in communityAlertM.test.tsx.
 */
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../utils/coach/needsYou', () => jest.requireActual('../../utils/coach/needsYou.brkmain'));
jest.mock('../../screens/coach/command-center/ActionQueueScreen', () => jest.requireActual('../../screens/coach/command-center/ActionQueueScreen.brkmain'));
jest.mock('../../screens/coach/command-center/CommandCenterScreen', () => jest.requireActual('../../screens/coach/command-center/CommandCenterScreen.brkmain'));
jest.mock('../../screens/coach/lookup/ClientLookupScreen', () => jest.requireActual('../../screens/coach/lookup/ClientLookupScreen.brkmain'));
const BUILD = { coachTabsV2: true, coachHomeV11: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true };
const mockFlags: Record<string, boolean> = {};
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => '#000000' }),
    tokens: jest.requireActual('../../theme/tokens'),
  }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
const mockGetClients = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: async () => ({ data: {} }) },
  coachApi: { getClients: (...a: unknown[]) => mockGetClients(...a), getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) },
}));
let mockRows: object[] = [];
const mockDismiss = jest.fn();
jest.mock('../../services/commandCenterApi', () => ({
  ...jest.requireActual('../../services/commandCenterApi.brkmain'),
  __USING_MOCK_DATA: false,
  commandCenterApi: {
    getActionQueue: async () => ({ data: { items: mockRows, total_pending: mockRows.length } }),
    dismissAlert: (id: string) => mockDismiss(id),
  },
}));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ isSuccess: false }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../screens/coach/home-v11/blockList', () => ({
  needsYouReason: jest.requireActual('../../screens/coach/home-v11/blockList').needsYouReason,
  useCoachBlockList: () => ({ blockedIds: [], known: true, loading: false, error: null, refresh: jest.fn() }),
}));
jest.mock('../../components/community/CommunityTermsGate', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
for (const part of ['components/home/PushPermissionCard', 'components/NotificationBadge', 'components/roman/adjust/RomanAdjustmentsSection',
  'components/coach/credits/CreditMomentsHost', 'screens/coach/home-v11/CoachHomeV11', 'screens/coach/command-center/CoachHomeCards',
  'screens/coach/lookup/ClientPeekSheet']) {
  jest.doMock(`../../${part}`, () => ({ __esModule: true, default: () => null }));
}
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => () => undefined }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

// Every other screen of both navigators is a label; the client list is the real one in the Needs you cases.
for (const file of ['CoachNavigator.tsx', 'CoachCommunityNavigator.tsx']) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  for (const [, screen] of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    if (/CommandCenterScreen$|ClientsListScreen$/.test(screen)) continue;
    jest.doMock(`../${screen}`, () => ({ __esModule: true, default: () => <Text>{screen}</Text> }));
  }
}
let mockRealList = false;
jest.doMock('../../screens/coach/ClientsListScreen', () => ({
  __esModule: true,
  default: (props: object) => (mockRealList
    ? React.createElement(require('../../screens/coach/lookup/ClientLookupScreen').default, props) : <Text>ClientsListScreen</Text>),
}));
jest.mock('../../screens/coach/broadcasts/BroadcastsEntry', () => ({ BroadcastsEntry: () => null }));
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: () => null }));
const CoachNavigator = require('../CoachNavigator').default;
const { useCoachStore } = require('../../store/coachStore');

const ref = createNavigationContainerRef<ParamListBase>();

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, BUILD);
  mockRealList = true;
  mockDismiss.mockReset().mockResolvedValue({});
  mockGetClients.mockReset().mockResolvedValue({
    data: [{ id: 'sam', name: 'Sam Client', role: 'student', created_at: '2026-01-01T00:00:00.000Z', archived_at: null }],
  });
  useCoachStore.getState().reset();
});

it.each([
  ["a client on the coach's list", { client_id: 'sam' }],
  ['a person of a space', { client_id: 'jordan', space_id: '5bace000-0000-4000-8000-000000000001' }],
  ['a person of the Hall', { client_id: 'jordan' }],
])('B1 (%s): Home, Needs you, the alert: it can be dismissed on that road', async (_who, more) => {
  mockRows = [{
    alert_id: 'a1', alert_type: 'community_text_safety', client_name: 'Jordan Lee', message: 'The line.',
    created_at: '2026-12-26T10:00:00.000Z', dismissed_at: null, ...more,
  }];
  const view = await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
  // The Home's Needs you card (CommandCenterScreen.tsx, openNeedsYou).
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' }, pop: true }));
  await waitFor(() => expect(useCoachStore.getState().clients).toHaveLength(1));
  const rowOf = await view.findByTestId(/^needs-(safety|alert)-a1$/);
  const dismiss = () => view.queryAllByLabelText('Dismiss alert for Jordan Lee');
  if (dismiss().length === 0) {
    await fireEvent.press(rowOf);
    for (let n = 0; n < 5; n += 1) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  }
  expect(dismiss()).toHaveLength(1);
  await fireEvent.press(dismiss()[0]);
  expect(mockDismiss).toHaveBeenCalledWith('a1');
});
