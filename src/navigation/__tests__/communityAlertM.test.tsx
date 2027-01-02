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
import { engine, findParts, pageLayout, type Part } from '../../testSupport/pageLayout';
import { safetyGold } from '../../theme/safetyGold';
import { spacing } from '../../theme/tokens';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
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
// The Needs you list takes Roman's own lines from his alert page.
jest.doMock('../../screens/coach/CoachSafetyAlertScreen', () => ({
  __esModule: true, default: () => <Text>CoachSafetyAlertScreen</Text>,
  SAFETY_ALERT_SUMMARY: jest.requireActual('../../screens/coach/CoachSafetyAlertScreen').SAFETY_ALERT_SUMMARY,
}));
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

describe('where a tap on Actions leads', () => {
  beforeAll(() => { engine(); }, 120_000);

  it.each(KINDS)('point 2 (%s): a person who is not on the list opens the space, and Back the Community page', async (kind) => {
    const view = await actions(row(kind, { space_id: SPACE }));
    await loadList('active');
    await tap(view, kind);
    expect(where()).toEqual(TO_SPACE);
    expect(params()).toEqual({ cohortId: SPACE });
    await act(async () => ref.goBack());
    expect(where()).toEqual(TO_COMMUNITY);
  });

  it.each(KINDS)('point 3 (%s): without a space it opens the Community page, also over a page left open there', async (kind) => {
    const view = await actions(row(kind));
    await loadList('active');
    await act(async () => ref.navigate('CommunityStack', { screen: 'CoachCommunityInbox', initial: false }));
    await act(async () => ref.navigate('CommandCenter'));
    await tap(view, kind);
    expect(where()).toEqual(TO_COMMUNITY);
  });

  it.each([
    ['an empty list', undefined, 'jordan'],
    ['a list of archived clients', 'archived', 'sam'], // sam is the coach's own client
  ] as const)('point 4: with %s in memory both rows open pages that load', async (_name, status, client_id) => {
    const view = await actions(row(KINDS[0], { client_id, space_id: SPACE }), row(KINDS[1], { client_id }));
    if (status) await loadList(status);
    await tap(view, KINDS[0]);
    expect([where(), params()]).toEqual([TO_SPACE, { cohortId: SPACE }]);
    await act(async () => ref.navigate('CommandCenter'));
    await tap(view, KINDS[1]);
    expect(where()).toEqual(TO_COMMUNITY);
  });

  it.each(KINDS)('point 1 (%s): a person on the coach\'s list opens their file', async (kind) => {
    const view = await actions(row(kind, { client_id: 'sam', space_id: SPACE }));
    await loadList('active');
    await tap(view, kind);
    expect([where(), params()]).toEqual([TO_FILE, { clientId: 'sam', clientName: 'Jordan Lee' }]);
  });

  it.each(['coachCommunity', 'communitySpaceChat'])('point 5: with %s off a tap opens the file, as before', async (flag) => {
    mockFlags[flag] = false;
    const view = await actions(row(KINDS[0], { space_id: SPACE }), row(KINDS[1]));
    for (const kind of KINDS) {
      await act(async () => ref.navigate('CommandCenter'));
      await tap(view, kind);
      expect([where()[0], where().at(-1), params()]).toEqual(['ClientsStack', 'ClientDetail', { clientId: 'jordan', clientName: 'Jordan Lee' }]);
    }
  });

  it.each(['missed_checkins', 'a_kind_of_tomorrow'])('point 6 (%s): every other row opens the file, in the look it had', async (kind) => {
    const view = await actions(row(kind));
    expect(view.getByTestId('command-center-action-queue-row')).toBeTruthy();
    expect(view.queryByTestId('command-center-safety-alert-row')).toBeNull();
    await tap(view, kind);
    expect([where(), params()]).toEqual([TO_FILE, { clientId: 'jordan', clientName: 'Jordan Lee' }]);
  });

  it.each(['roman_urgent_reply', 'roman_eating_disorder_reply', 'roman_crisis_reply'])('point 6 (%s): opens its alert page', async (kind) => {
    const view = await actions(row(kind, { quote: 'My words.' }));
    await tap(view, kind);
    expect(where()).toEqual(['ClientsStack', 'ClientsList', 'CoachSafetyAlert']);
    expect(params()).toMatchObject({ alertType: kind, clientId: 'jordan', quote: 'My words.' });
  });

  it.each(KINDS)('point 6 (%s): Dismiss sends the same call and takes the row away', async (kind) => {
    const view = await actions(row(kind));
    await fireEvent.press(await view.findByLabelText('Dismiss alert for Jordan Lee'));
    expect(mockDismiss).toHaveBeenCalledWith(`a-${kind}`);
    expect(view.queryByText(`The line of ${kind}.`)).toBeNull();
    expect(where()).toEqual(['CommandCenter']);
  });

  it('REAL-MENDS: the Home tab leads from Actions back to the Home, also from another tab; a new alert opens Actions again', async () => {
    const view = await actions(row('no_login'));
    const home = async () => { await fireEvent.press(view.getByRole('tab', { name: /^(Home|Overview), tab/ })); };
    await home();
    expect(view.queryByText('Action Queue')).toBeNull();
    await act(async () => ref.navigate('CommandCenter', { tab: 'action-queue' }));
    await waitFor(() => expect(view.getByText('Action Queue')).toBeTruthy());
    for (let twice = 0; twice < 2; twice += 1) {
      await act(async () => ref.navigate('ClientsStack'));
      await home();
      expect(where()[0]).toBe('CommandCenter');
      expect(view.queryByText('Action Queue')).toBeNull();
    }
  });

  it.each(KINDS)('the look (%s): safety gold with the name, the Safety tag and the server\'s line in full, never a quote', async (kind) => {
    const view = await actions(row(kind, { quote: 'My words.' }));
    const card = view.getByTestId('command-center-safety-alert-row');
    expect(StyleSheet.flatten(card.props.style)).toMatchObject({ backgroundColor: safetyGold.card, borderColor: safetyGold.edge });
    expect(view.getByText('Jordan Lee')).toBeTruthy(); // the whole name: the page a tap opens does not say who
    expect(card.props.accessibilityLabel).toBe(`Jordan Lee. The line of ${kind}.`);
    expect(view.getByText(`The line of ${kind}.`).props.numberOfLines).toBe(0);
    expect(view.getByTestId('safety-tag', { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByText('My words.')).toBeNull();
  });

  it.each([...KINDS, 'a_kind_of_tomorrow'])('no quote (%s): a quote the server sends is neither drawn nor spoken', async (kind) => {
    const view = await actions(row(kind, { quote: 'My words.', sent_at: '2026-12-26T09:00:00.000Z' }));
    expect(view.getByText(`The line of ${kind}.`)).toBeTruthy();
    expect(view.queryByText(/My words/)).toBeNull();
    expect(view.queryByLabelText(/My words/)).toBeNull();
  });

  it.each(KINDS)('the look (%s): at 320 wide and text at 130 percent a long name is drawn whole', async (kind) => {
    const name = 'Constantinos Papadimitriou'; // 25 letters
    const view = await actions(row(kind, { client_name: name }));
    await view.findByText(name);
    const [{ part: card }] = findParts(view.toJSON() as unknown as Part, (p) => p.props.testID === 'command-center-safety-alert-row');
    const [{ part: title }] = findParts(card, (p) => p.type === 'Text' && p.children?.[0] === name);
    const height = () => pageLayout(card, { width: 320 - 2 * spacing.lg, height: 568, strip: 0, text: 1.3 }).get(title)?.height;
    const drawn = height();
    title.props = { ...title.props, numberOfLines: 0 }; // no limit: every line the name needs
    expect(drawn).toBe(height());
    title.props = { ...title.props, numberOfLines: 1 };
    expect(drawn).toBeGreaterThan(height() ?? 0); // it does need more than one there
  });
});

describe('the Needs you list', () => {
  const list = async (...rows: object[]) => {
    const group = rows.some((r) => /^(community|roman)/.test((r as { alert_type: string }).alert_type)) ? 'safety' : 'alerts';
    mockRealList = true;
    mockRows = rows;
    const view = await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
    await act(async () => ref.navigate('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' } }));
    await waitFor(() => expect(view.getByTestId(`needs-group-${group}`)).toBeTruthy());
    return view;
  };

  it('both kinds are pinned under Safety, over a red risk that came first', async () => {
    const view = await list(row('high_churn_risk'), ...KINDS.map((k) => row(k)));
    expect(view.getAllByTestId(/^needs-(safety|alert)-a-/).map((r) => r.props.testID)).toEqual([
      ...KINDS.map((k) => `needs-safety-a-${k}`), 'needs-alert-a-high_churn_risk']);
    expect(view.getByText(`The line of ${KINDS[0]}.`)).toBeTruthy();
  });

  it("Roman's and the community's alerts stand together under Safety, in the server's order", async () => {
    const safety = [KINDS[0], 'roman_crisis_reply', KINDS[1], 'roman_urgent_reply', 'roman_eating_disorder_reply'];
    const view = await list(row('high_churn_risk'), row(safety[0]), row(safety[1]), row('missed_checkins'), ...safety.slice(2).map((k) => row(k)));
    expect(view.getAllByTestId(/^needs-(safety|alert)-a-/).map((r) => r.props.testID)).toEqual([
      ...safety.map((k) => `needs-safety-a-${k}`), 'needs-alert-a-high_churn_risk', 'needs-alert-a-missed_checkins']);
  });

  it.each([...KINDS, 'a_kind_of_tomorrow'])('no quote (%s): a quote the server sends is neither drawn nor spoken', async (kind) => {
    const view = await list(row(kind, { quote: 'My words.', sent_at: '2026-12-26T09:00:00.000Z' }));
    expect(view.getByText(`The line of ${kind}.`)).toBeTruthy();
    expect(view.queryByText(/My words/)).toBeNull();
    expect(view.queryByLabelText(/My words/)).toBeNull();
  });

  it.each([
    ["a client on the coach's list", { client_id: 'sam', space_id: SPACE }],
    ['a person of a space', { space_id: SPACE }],
    ['a person of the Hall', {}],
  ])('a tap there on %s opens Actions, where the alert is dismissed', async (_who, more) => {
    const view = await list(row(KINDS[0], more));
    await waitFor(() => expect(useCoachStore.getState().clients).toHaveLength(1));
    await fireEvent.press(view.getByTestId(`needs-safety-a-${KINDS[0]}`));
    expect(where()).toEqual(['CommandCenter']);
    expect(params()).toEqual({ tab: 'action-queue' });
  });

  it('point 5: with communitySpaceChat off a tap there opens Actions, as before', async () => {
    mockFlags.communitySpaceChat = false;
    const view = await list(row(KINDS[0], { space_id: SPACE }));
    await fireEvent.press(view.getByTestId(`needs-safety-a-${KINDS[0]}`));
    expect(where()).toEqual(['CommandCenter']);
    expect(params()).toEqual({ tab: 'action-queue' });
  });
});
