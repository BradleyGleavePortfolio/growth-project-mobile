/**
 * COMMUNITY-ALERT-M: a safety alert from the community (community_photo_safety, community_text_safety) stands with the
 * phone's safety alerts, and a tap leads where the coach can act. The numbers in the names are the order's points.
 *
 * Real: CoachNavigator, CoachCommunityNavigator, CommandCenterScreen with Actions, the Needs you list and the client
 * list's store. Stand-ins: HTTP, the signed-in coach, the switches, the theme, icons, and every other screen (labels).
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';
import { safetyGold } from '../../theme/safetyGold';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const BUILD = { coachTabsV2: true, coachHomeV11: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true };
const mockFlags: Record<string, boolean> = {};
const mockGate = { open: true, tell: () => undefined as void, useGate(): boolean {
  const [, again] = require('react').useState(0);
  mockGate.tell = () => again((n: number) => n + 1);
  return mockGate.open;
} };
const mockAsked = jest.fn();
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
  ...jest.requireActual('../../services/commandCenterApi'),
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
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => (mockGate.useGate() ? children : require('react').createElement(require('react-native').Text, null, 'the gate')),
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
jest.doMock('../../screens/community/CoachNewSpaceScreen', () => ({ __esModule: true, default: () => {
  const [step, setStep] = React.useState('step two');
  require('@react-navigation/native').usePreventRemove(step === 'step two', () => { mockAsked(); setStep('step one'); });
  return <Text>{step}</Text>;
} }));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: () => null }));
const CoachNavigator = require('../CoachNavigator').default;
const { useCoachStore } = require('../../store/coachStore');

const SPACE = '5bace000-0000-4000-8000-000000000001';
const row = (alert_type: string, more: object = {}) => ({
  alert_id: `a-${alert_type}`, alert_type, client_id: 'jordan', client_name: 'Jordan Lee', message: `The line of ${alert_type}.`,
  created_at: '2026-12-26T10:00:00.000Z', dismissed_at: null, ...more,
});
const KINDS = ['community_text_safety', 'community_photo_safety'];
const wire = (id: string, archived_at: string | null = null) => ({ id, name: `${id} Client`, role: 'student', created_at: '2026-01-01T00:00:00.000Z', archived_at });

const ref = createNavigationContainerRef<ParamListBase>();
type Nav = { index: number; routes: { name: string; params?: object; state?: Nav }[] };
const root = () => ref.getRootState() as unknown as Nav;
/** The tab in front and the pages open in it, the top one last. */
const where = () => {
  const tab = root().routes[root().index];
  return [tab.name, ...(tab.state?.routes.map((r) => r.name) ?? [])];
};
const params = () => ref.getCurrentRoute()?.params;
const loadList = (status: 'active' | 'archived') => act(async () => { await useCoachStore.getState().loadClients('coach-1', status); });

async function actions(...rows: object[]) {
  mockRows = rows;
  const view = await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
  await act(async () => ref.navigate('CommandCenter', { tab: 'action-queue' }));
  await waitFor(() => expect(view.getByText('Action Queue')).toBeTruthy());
  return view;
}
async function tap(view: Awaited<ReturnType<typeof actions>>, type: string) {
  const reads = mockGetClients.mock.calls.length;
  await fireEvent.press(await view.findByText(`The line of ${type}.`));
  expect(mockGetClients.mock.calls.length).toBe(reads); // point 4: a tap reads nothing more
}

const TO_SPACE = ['CommunityStack', 'CoachCommunityHome', 'CommunitySpaceChat'];
const TO_COMMUNITY = ['CommunityStack', 'CoachCommunityHome'];
const TO_FILE = ['ClientsStack', 'ClientsList', 'ClientDetail'];

beforeEach(() => {
  mockRealList = false;
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, BUILD);
  mockDismiss.mockReset().mockResolvedValue({});
  mockGetClients.mockReset().mockImplementation(async (status: string) => ({
    data: status === 'archived' ? [wire('riley', '2026-11-01T00:00:00.000Z')] : [wire('sam')],
  }));
  useCoachStore.getState().reset();
});

beforeEach(() => { mockGate.open = true; mockAsked.mockClear(); });
const OTHER = '5bace000-0000-4000-8000-000000000002';
const spoken = (view: { toJSON(): unknown }) => JSON.stringify(view.toJSON());
const needs = async (...rows: object[]) => {
  mockRealList = true;
  mockRows = rows;
  const view = await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' } }));
  await waitFor(() => expect(view.getByTestId('needs-group-safety')).toBeTruthy());
  await waitFor(() => expect(useCoachStore.getState().clients).toHaveLength(1));
  return view;
};

type Drawn = { parent: Drawn | null; props: Record<string, unknown> };
/** Two taps before the page is drawn again, both inside ONE act: nothing of this case runs on into the next one. */
const twice = async (at: unknown) => {
  let card = at as Drawn | null;
  while (card && typeof card.props.onClick !== 'function') card = card.parent;
  const press = card!.props.onClick as (e: object) => void;
  await act(async () => { for (let i = 0; i < 2; i += 1) press({ stopPropagation() {}, preventDefault() {}, persist() {}, nativeEvent: {} }); });
};

describe('LS attack', () => {
  it('A3 two taps at once open one space, one Community page, one file', async () => {
    const view = await actions(row(KINDS[0], { space_id: SPACE }), row(KINDS[1]), row(KINDS[1], { alert_id: 'a-sam', client_id: 'sam', message: 'Of sam.' }));
    await loadList('active');
    await twice(view.getByText(`The line of ${KINDS[0]}.`));
    expect(where()).toEqual(TO_SPACE);
    await act(async () => ref.goBack());
    expect(where()).toEqual(TO_COMMUNITY);
    await act(async () => ref.navigate('CommandCenter'));
    await twice(view.getByText(`The line of ${KINDS[1]}.`));
    expect(where()).toEqual(TO_COMMUNITY);
    await act(async () => ref.navigate('CommandCenter'));
    await twice(view.getByText('Of sam.'));
    expect(where()).toEqual(TO_FILE);
  });
});
