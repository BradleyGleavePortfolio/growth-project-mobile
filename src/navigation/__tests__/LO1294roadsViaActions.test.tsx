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
jest.mock('../../screens/coach/lookup/ClientLookupScreen', () => jest.requireActual('../../screens/coach/lookup/ClientLookupScreen.brk99'));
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


const S2 = '5bace000-0000-4000-8000-000000000002';
const LINE = {
  text: 'Something Jordan wrote in the community set off the safety check. Please check in with them today.',
  photo: 'Our safety check stopped a space chat photo from Jordan. Please check in with them today.',
};
/** The server's order, newest first: red risk, Jordan in space 1 today, Roman's for Sam yesterday, Jordan in space 2 last week, one dismissed. */
const world = () => [
  row('high_churn_risk', { client_id: 'sam', client_name: 'Sam Client', message: 'Sam Client crossed into the red risk band (82%).', created_at: '2026-12-26T11:00:00.000Z' }),
  row('community_text_safety', { alert_id: 't1', message: LINE.text, space_id: SPACE }),
  row('roman_crisis_reply', { alert_id: 'r1', client_id: 'sam', client_name: 'Sam Client', message: 'Roman sent Sam a crisis safety reply. Please check in with them today.', created_at: '2026-12-25T10:00:00.000Z' }),
  row('community_photo_safety', { alert_id: 'p1', message: LINE.photo, space_id: S2, created_at: '2026-12-19T10:00:00.000Z' }),
  row('community_photo_safety', { alert_id: 'gone', message: 'A dismissed one.', space_id: S2, dismissed_at: '2026-12-20T10:00:00.000Z', created_at: '2026-12-18T10:00:00.000Z' }),
];
const list = async (...rows: object[]) => {
  mockRealList = true;
  mockRows = rows;
  const view = await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' } }));
  await waitFor(() => expect(view.getByTestId('needs-group-safety')).toBeTruthy());
  return view;
};


const back = () => act(async () => ref.goBack());

describe('LO lens, Actions', () => {
  it('LO1 the order and what is heard: the server\'s order, name first, then a line that says safety; the dismissed one is gone', async () => {
    const view = await actions(...world());
    const rows = await view.findAllByTestId(/^command-center-(safety-alert|action-queue)-row$/);
    expect(rows.map((r) => r.props.accessibilityLabel)).toEqual([
      'Sam Client. Sam Client crossed into the red risk band (82%).',
      `Jordan Lee. ${LINE.text}`,
      'Roman sent Sam a crisis safety reply. Please check in with them today.',
      `Jordan Lee. ${LINE.photo}`,
    ]);
    expect(view.getByText('4 actions waiting')).toBeTruthy();
  });

  it('LO2 two alerts of one person in two spaces: each tap its own space, one chat page at a time, Back to Community, then to Actions', async () => {
    const view = await actions(...world());
    await loadList('active');
    await fireEvent.press(await view.findByText(LINE.text));
    expect([where(), params()]).toEqual([TO_SPACE, { cohortId: SPACE }]);
    await act(async () => ref.navigate('CommandCenter'));
    await fireEvent.press(await view.findByText(LINE.photo));
    expect([where(), params()]).toEqual([TO_SPACE, { cohortId: S2 }]);
    await back();
    expect(where()).toEqual(TO_COMMUNITY);
    await back();
    expect(where()).toEqual(['CommandCenter']);
    expect(view.getByText('Action Queue')).toBeTruthy();
  });

  it('LO3 a quick second tap opens nothing twice', async () => {
    const view = await actions(...world());
    await loadList('active');
    const card = await view.findByText(LINE.text);
    await fireEvent.press(card);
    await fireEvent.press(card);
    expect(where()).toEqual(TO_SPACE);
  });

  it('LO4 a page left open in Community stays under the space', async () => {
    const view = await actions(...world());
    await loadList('active');
    await act(async () => ref.navigate('CommunityStack', { screen: 'CoachCommunityInbox', initial: false }));
    await act(async () => ref.navigate('CommandCenter'));
    await fireEvent.press(await view.findByText(LINE.text));
    expect(where()).toEqual(['CommunityStack', 'CoachCommunityHome', 'CoachCommunityInbox', 'CommunitySpaceChat']);
  });

  it('LO5 an archived client on the archived list opens their file, and Back the client list', async () => {
    const view = await actions(row('community_text_safety', { client_id: 'riley', client_name: 'Riley Client', message: 'Riley line.' }));
    await loadList('archived');
    await fireEvent.press(await view.findByText('Riley line.'));
    expect([where(), params()]).toEqual([TO_FILE, { clientId: 'riley', clientName: 'Riley Client' }]);
    await back();
    expect(where()).toEqual(['ClientsStack', 'ClientsList']);
  });
});

describe('LO lens, the Needs you list', () => {
  it('LO6 the order and what is heard: all three safety alerts first, newest first, each begins with Safety alert and the name', async () => {
    const view = await list(...world());
    expect(view.getAllByTestId(/^needs-(safety|alert)-[a-z]/).map((r) => r.props.testID)).toEqual([
      'needs-safety-t1', 'needs-safety-r1', 'needs-safety-p1', 'needs-alert-a-high_churn_risk']);
    expect(view.getByTestId('needs-safety-t1').props.accessibilityLabel).toMatch(/^Safety alert\. Jordan Lee\. .*Something Jordan wrote/);
    expect(view.getByTestId('needs-safety-p1').props.accessibilityLabel).toMatch(/^Safety alert\. Jordan Lee\. .*Our safety check stopped/);
    expect(view.getByLabelText('Safety, 3, pinned first')).toBeTruthy();
  });

  it('LO7 the file of a client opens over the list, and Back is the Needs you list', async () => {
    const view = await list(row('community_text_safety', { client_id: 'sam', client_name: 'Sam Client', space_id: SPACE }));
    await waitFor(() => expect(useCoachStore.getState().clients).toHaveLength(1));
    await fireEvent.press(view.getByTestId('needs-safety-a-community_text_safety'));
    expect(where()).toEqual(TO_FILE);
    await back();
    expect([where(), params()]).toEqual([['ClientsStack', 'ClientsList'], { view: 'needs' }]);
  });

  it('LO8 a space opened from the list: Back is Community, then Clients without the Needs you list', async () => {
    const view = await list(...world());
    await waitFor(() => expect(useCoachStore.getState().clients).toHaveLength(1));
    await fireEvent.press(view.getByTestId('needs-safety-t1'));
    expect([where(), params()]).toEqual([TO_SPACE, { cohortId: SPACE }]);
    await back();
    expect(where()).toEqual(TO_COMMUNITY);
    await back();
    expect(where()).toEqual(['ClientsStack', 'ClientsList']);
    expect((params() as { view?: string } | undefined)?.view).toBeUndefined();
  });

  it.each([['their file', { client_id: 'sam' }], ['a space', { space_id: SPACE }], ['the Community page', {}]])(
    'LO9 after a tap that opens %s the alert can be dismissed on that road', async (_to, more) => {
      const view = await list(row('community_text_safety', more));
      await waitFor(() => expect(useCoachStore.getState().clients).toHaveLength(1));
      const dismiss = () => view.queryAllByLabelText(/^Dismiss alert for/).length;
      let seen = dismiss();
      await fireEvent.press(view.getByTestId('needs-safety-a-community_text_safety'));
      for (let n = 0; n < 5; n += 1) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
      seen += dismiss();
      expect(seen).toBeGreaterThan(0);
    });
});
