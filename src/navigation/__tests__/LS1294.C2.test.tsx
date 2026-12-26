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
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size }: { size: number }) => require('react').createElement(require('react-native').View, { style: { width: size, height: size } }),
}));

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

import { onPhone, type Part, type Placed } from '../../testSupport/phoneScreen';

const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const NAME = 'Constantinos Papadopoulos'; // two words of 12 letters each
/** The page as drawn; with `lines` the name's Text may take that many lines (0: as many as it needs). */
const copy = (part: Part | string, lines?: number): Part | string => (typeof part === 'string' ? part : {
  type: part.type, props: lines !== undefined && part.type === 'Text' && said(part) === NAME ? { ...part.props, numberOfLines: lines } : part.props,
  children: (part.children ?? []).map((c) => copy(c, lines)),
});

it('C2 the name on the gold card on Actions stands whole at 320 wide and text at 130 percent', async () => {
  const view = await actions(row(KINDS[0], { client_name: NAME, space_id: SPACE }));
  const page = view.getByTestId('command-center-action-queue') as unknown as Part;
  const measure = (width: number, fontScale: number) => {
    const phone = { width, height: 700, fontScale };
    const find = (laid: Placed[]) => laid.find((p) => p.part.type === 'Text' && said(p.part) === NAME)!;
    const laid = onPhone([copy(page) as Part], phone);
    const [text, card, dismiss] = [find(laid), laid.find((p) => p.part.props.testID === 'command-center-safety-alert-row')!, laid.find((p) => p.part.props.testID === 'command-center-alert-dismiss')!];
    const style = { ...StyleSheet.flatten(text.part.props.style as object), flex: undefined, marginRight: undefined };
    const alone = (words: string) => onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ type: 'Text', props: { numberOfLines: 1, style }, children: [words] }] }], { ...phone, width: 4000 }).at(-1)!.width;
    let shown = NAME.length;
    while (shown > 0 && alone(shown === NAME.length ? NAME : `${NAME.slice(0, shown).trimEnd()}\u2026`) > text.width + 0.5) shown -= 1;
    const free = find(onPhone([copy(page, 0) as Part], phone));
    return {
      at: `${width} wide, ${Math.round(fontScale * 100)} percent`, name: shown === NAME.length ? 'whole' : 'cut', reads: shown === NAME.length ? NAME : `${NAME.slice(0, shown).trimEnd()}...`,
      lines: text.part.props.numberOfLines, room: text.width, needs: alone(NAME), card: card.width, dismiss: dismiss.width,
      withoutLimit: { lines: Math.round(free.height / (26 * fontScale)), room: free.width, longestWord: Math.max(...NAME.split(' ').map(alone)) },
    };
  };
  const asked = measure(320, 1.3);
  console.log(['C2 MEASURED', ...[asked, measure(320, 1), measure(390, 1.3), measure(390, 1)].map((m) => JSON.stringify(m))].join('\n'));
  expect(asked).toMatchObject({ at: '320 wide, 130 percent', name: 'whole' });
}, 300_000);
