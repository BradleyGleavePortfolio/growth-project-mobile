// LO-1088-3 (m#1088 AUDIT LO round 3): a coach's payout alert must open Money showing money read after the tap.
// B1 (since f1e0bd28, the PR's first head; the same class as LO-1088-2 B1 and B2, which fix round 2 closed for the
// charge page and the charges list only): tgp://coach/billing/transfers (the server's payout.failed, payout.canceled
// and transfer.failed alert, backend billing.service.ts COACH_TRANSFER_FAILED_DEEP_LINK) and tgp://coach/money (the
// payout notice) resolve to CoachMoney: `{ root: 'MoneyStack', screen: 'CoachMoney', pop: true }` with coachTabsV2
// on, `SettingsStack/CoachMoney` (`initial: false`) off. When the coach has looked at Money earlier in the session,
// that page is still mounted: on, `pop` returns to the Money tab's root route; off, a navigate to the open
// CoachMoney reuses it. Its params stay `undefined`, so MoneyScreen gets nothing new, and its sections read only on
// mount (useSection deps []; Money reads again only on pull to refresh). So the failed payout the alert is about
// still says "On the way to your bank", with no failure reason, until the coach pulls to refresh. At main the tap
// opened the notification list, so this landing is new with the PR. The house rule for a tap that opens a screen
// already in front is to read it again (pushTapRouter: refreshDmReads, REFINE-985 B1; refreshMealPlanToday).
// The real CoachNavigator (real tabs and native stacks), the real pushTapRouter, incomingLinks and MoneyScreen;
// every other leaf screen is shallow; only the Money reads are stubbed. This file asserts only that a read is made
// after the tap and what the page says once it answers, so any fix shape passes it.
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
  type NavigationContainerRefWithCurrent,
  type NavigationState,
  type ParamListBase,
} from '@react-navigation/native';
import { act, render, screen, within } from '@testing-library/react-native';

const COACH_ID = 'lo-1088-3-coach';
const mockUser: Record<string, unknown> = { id: COACH_ID, role: 'coach', profile: {} };
const SWITCHES = {
  clientCalendar: true, communityTab: true, communityEvents: true, coachCommunity: true, coachTabsV2: true,
  coachBrief: true, coachBriefGate: false, mwbPrograms: true, teamMode: true, clientTutorial: false,
  clientTimelineV2: false, romanChat: false,
};
const mockFlags: Record<string, boolean> = { ...SWITCHES };
const mockPayouts = jest.fn();
const never = () => new Promise<never>(() => {});

jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (s: unknown) => s }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(),
    heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn(),
  },
}));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: true }) }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => '#000000' }) }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../services/api', () => ({ coachApi: {
  getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }),
  getClients: async () => ({ data: [] }),
} }));
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ isSuccess: false }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (s: unknown) => s }));
jest.mock('../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
  withCommunityTerms: (s: unknown) => s,
}));
jest.mock('../../components/coachless/JoinCoachState', () => ({
  CoachOnlyGate: ({ children }: { children: React.ReactNode }) => children,
  COMMUNITY_LOCK_TITLE: '', COMMUNITY_LOCK_BODY: '',
}));
// MoneyScreen's other reads never answer (their sections keep their loading state); the payouts read is stubbed.
jest.mock('../../api/coachMoneyApi', () => {
  const actual = jest.requireActual('../../api/coachMoneyApi');
  return {
    ...actual,
    coachMoneyApi: {
      ...actual.coachMoneyApi,
      summary: () => never(),
      attention: () => never(),
      charges: () => never(),
      roster: () => never(),
      payouts: (limit: number) => mockPayouts(limit),
    },
  };
});
jest.mock('../../api/coachSetupApi', () => {
  const actual = jest.requireActual('../../api/coachSetupApi');
  return { ...actual, coachSetupApi: { ...actual.coachSetupApi, connectStatus: () => never() } };
});
jest.mock('../../hooks/useAIBudget', () => ({
  COACH_AI_BUDGET_QUERY_KEY: ['coach', 'ai', 'budget'],
  useAIBudget: () => ({ data: undefined, isLoading: true, isError: false, error: null, refetch: async () => undefined }),
}));
jest.mock('../../screens/coach/money/MoneyAIPool', () => () => null);
jest.mock('../../components/roman/RomanPayoutNotice', () => () => null);
jest.mock('../../components/command-center/KpiTile', () => () => null);
jest.mock('../../components/command-center/AlertRow', () => () => null);
jest.mock('../../lib/money/csvFile', () => ({ CsvFileError: class extends Error {}, shareCsvFile: jest.fn() }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn() }));

// Every leaf screen CoachNavigator imports is shallow, except the real Money page.
const REAL = new Set(['../screens/coach/money/MoneyScreen']);
function mockLeaf(label: string) {
  return function LeafScreen() {
    return <Text>{label}</Text>;
  };
}
{
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'navigation', 'CoachNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    const modulePath = match[1];
    if (REAL.has(modulePath)) continue;
    jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: mockLeaf(modulePath) }));
  }
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.doMock('../../navigation/ProgramsStackNavigator', () => ({
  __esModule: true, default: function ProgramsStack() { return <Text>ProgramsStackNavigator</Text>; },
}));
const CoachNavigator = require('../../navigation/CoachNavigator').default;
const push = require('../pushTapRouter');

const linkTap = (link: string, n: string) => push.routePushTap('NotificationCenter', undefined, n, link);
const TRANSFERS = 'tgp://coach/billing/transfers';
const MONEY = 'tgp://coach/money';
const ON_THE_WAY = 'On the way to your bank';
const FAILED = 'Payout failed';
const REASON = 'The bank account on file was closed.';

const payout = (id: string, status: 'in_transit' | 'failed' | 'paid', failureMessage: string | null = null) => ({
  id, amountCents: 50000, currency: 'usd', status, rawStatus: status,
  arrivalDate: '2026-12-22T00:00:00.000Z', failureMessage,
});

function moneyStackRoutes(ref: NavigationContainerRefWithCurrent<ParamListBase>, on: boolean) {
  const tab = ref.getRootState().routes.find((r) => r.name === (on ? 'MoneyStack' : 'SettingsStack'));
  return ((tab?.state as NavigationState | undefined)?.routes ?? []).map((r) => r.name);
}
/** The Money page the coach sees (the last one drawn). */
const moneyPage = () => screen.getAllByTestId('money-screen').slice(-1)[0];
const moneySays = (words: string) => within(moneyPage()).queryAllByText(words).length > 0;

async function mountCoach() {
  const ref = createNavigationContainerRef<ParamListBase>();
  await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
  push.__resetPushTapRouterForTests();
  push.attachPushNavigator(ref);
  push.setPushSession({ kind: 'app', userId: COACH_ID, role: 'coach' });
  return ref;
}

beforeEach(() => {
  Object.assign(mockFlags, SWITCHES);
  mockPayouts.mockReset();
});

describe.each([
  ['on', true],
  ['off', false],
])('LO-1088-3 B1: coachTabsV2 %s', (_state, on) => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = on;
  });
  const moneyStack = () => (on ? ['CoachMoney'] : ['SettingsHome', 'CoachMoney']);

  it.each([
    ['the failed payout alert', TRANSFERS],
    ['the payout notice', MONEY],
  ] as const)('Money opened earlier in the session, then the payout fails: %s tapped in the Notification center shows the payout as failed, not the earlier "On the way to your bank"', async (_alert, link) => {
    let failed = false;
    mockPayouts.mockImplementation(async () => [failed ? payout('po_1', 'failed', REASON) : payout('po_1', 'in_transit')]);
    const ref = await mountCoach();
    // The coach looks at Money (the Money tab on; Settings, then Money off) while the payout is on its way.
    await act(async () => {
      if (on) ref.navigate('MoneyStack');
      else ref.navigate('SettingsStack', { screen: 'CoachMoney', initial: false });
    });
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(moneyStackRoutes(ref, on)).toEqual(moneyStack());
    expect(mockPayouts).toHaveBeenCalledTimes(1);
    expect(moneySays(ON_THE_WAY)).toBe(true);
    expect(moneySays(FAILED)).toBe(false);

    // Later the bank returns the payout; the coach is in the Notification center and taps the alert's row.
    failed = true;
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    const reads = mockPayouts.mock.calls.length;
    await act(async () => { linkTap(link, `n-${link}`); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(moneyStackRoutes(ref, on)).toEqual(moneyStack());
    // Fails at cc1f0cdd: the mounted Money page comes back with its earlier read and reads nothing.
    expect(mockPayouts.mock.calls.length).toBeGreaterThan(reads);
    expect(moneySays(FAILED)).toBe(true);
    expect(moneySays(REASON)).toBe(true);
    expect(moneySays(ON_THE_WAY)).toBe(false);
  });
});
