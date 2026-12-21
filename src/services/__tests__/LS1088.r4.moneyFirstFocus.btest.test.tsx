// LS-1088-4 (m#1088 AUDIT LS round 4): a payout alert tap must show Money read after the tap, also when the Money
// page was first drawn beneath another Money screen by an earlier link.
// B1 (since 11e43565, fix round 3): with coachTabsV2 on, a refund, dispute or new purchase link opened before Money
// itself (`nested('MoneyStack', <screen>)`, `initial: false`) builds the Money tab as [CoachMoney, <that screen>], so
// Money mounts beneath that screen and reads its sections at that tap, without focus. The fix round 3 read
// (useRefreshOnOpen in MoneyScreen) skips the page's first focus ("the mount, whose reads are running"), but here
// the first focus comes later: a failed payout alert or payout notice tapped in the Notification center
// (`{ root: 'MoneyStack', screen: 'CoachMoney', pop: true }`) pops that screen and focuses Money for the first time.
// The skip drops that focus, nothing reads, and the payout the alert is about still says "On the way to your bank",
// read before it failed. Dropping the first-focus skip turns every case green (the in-flight guard already holds
// the mount's reads, which is why the fixer's skip-only mutation turned nothing red). Off, the same links open a
// new Money page over the Settings stack, which reads, so this file runs with coachTabsV2 on only.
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

const COACH_ID = 'ls-1088-4-coach';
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
const CHARGE_ID = '7d3c2a10-5b4e-4f6a-9c1d-2e8f0a6b4c31';
const PURCHASE = `tgp://coach/purchases/${CHARGE_ID}`;
const REFUNDS = 'tgp://coach/billing/refunds';
const ON_THE_WAY = 'On the way to your bank';
const FAILED = 'Payout failed';
const REASON = 'The bank account on file was closed.';

const payout = (id: string, status: 'in_transit' | 'failed', failureMessage: string | null = null) => ({
  id, amountCents: 50000, currency: 'usd', status, rawStatus: status,
  arrivalDate: '2026-12-22T00:00:00.000Z', failureMessage,
});

function moneyTabRoutes(ref: NavigationContainerRefWithCurrent<ParamListBase>) {
  const tab = ref.getRootState().routes.find((r) => r.name === 'MoneyStack');
  return ((tab?.state as NavigationState | undefined)?.routes ?? []).map((r) => r.name);
}
/** The Money page; `beneath` also finds it while another Money screen covers it (hidden from the coach). */
const moneyPage = (beneath = false) =>
  screen.getAllByTestId('money-screen', { includeHiddenElements: beneath }).slice(-1)[0];
const moneySays = (words: string, beneath = false) =>
  within(moneyPage(beneath)).queryAllByText(words, { includeHiddenElements: beneath }).length > 0;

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

describe('LS-1088-4 B1: coachTabsV2 on, Money first drawn beneath another Money screen by a link', () => {
  it.each([
    ['a new purchase', 'the failed payout alert', PURCHASE, 'CoachMoneyCharge', TRANSFERS],
    ['a new purchase', 'the payout notice', PURCHASE, 'CoachMoneyCharge', MONEY],
    ['a refund', 'the failed payout alert', REFUNDS, 'CoachMoneyCharges', TRANSFERS],
    ['a refund', 'the payout notice', REFUNDS, 'CoachMoneyCharges', MONEY],
  ] as const)('%s alert opens the Money tab first; later the payout fails and %s tapped in the Notification center shows the payout as failed, not the earlier "On the way to your bank"', async (_first, _alert, firstLink, firstScreen, link) => {
    let failed = false;
    mockPayouts.mockImplementation(async () => [failed ? payout('po_1', 'failed', REASON) : payout('po_1', 'in_transit')]);
    const ref = await mountCoach();
    // The coach has not opened Money in this session.
    expect(screen.queryAllByTestId('money-screen', { includeHiddenElements: true })).toHaveLength(0);
    expect(mockPayouts).toHaveBeenCalledTimes(0);

    // The coach taps the first alert's row in the Notification center: the Money tab opens on that screen, with
    // Money beneath it. Money reads at this tap, while the payout is on its way.
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    await act(async () => { linkTap(firstLink, `n-first-${firstLink}`); });
    expect(ref.getCurrentRoute()?.name).toBe(firstScreen);
    expect(moneyTabRoutes(ref)).toEqual(['CoachMoney', firstScreen]);
    expect(mockPayouts).toHaveBeenCalledTimes(1);
    expect(moneySays(ON_THE_WAY, true)).toBe(true);

    // The coach moves on to another tab without going Back to Money. Later the bank returns the payout; the coach
    // opens the Notification center and taps the alert's row.
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    failed = true;
    const reads = mockPayouts.mock.calls.length;
    await act(async () => { linkTap(link, `n-${link}`); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(moneyTabRoutes(ref)).toEqual(['CoachMoney']);
    // Fails at 2946cc39: this is Money's first focus, which useRefreshOnOpen skips, so nothing reads.
    expect(mockPayouts.mock.calls.length).toBeGreaterThan(reads);
    expect(moneySays(FAILED)).toBe(true);
    expect(moneySays(REASON)).toBe(true);
    expect(moneySays(ON_THE_WAY)).toBe(false);
  });
});
