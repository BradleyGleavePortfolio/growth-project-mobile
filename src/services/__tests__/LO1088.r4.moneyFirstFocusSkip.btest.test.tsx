// LO-1088-4 (m#1088 AUDIT LO round 4): a coach's payout alert must open Money showing money read after the tap.
// B1 (fix round 3, 11e43565): Money reads again when it is opened again through useRefreshOnOpen, which skips the
// FIRST focus on the belief that the first focus is the mount, whose reads are running. With coachTabsV2 on, a
// "New purchase", refund or dispute link opens the Money tab's stack as [CoachMoney, <that screen>] (nested,
// `initial: false`): Money mounts beneath that screen and reads then, unfocused. When a failed payout or payout notice
// alert is tapped later in the session, `pop` returns to that CoachMoney, and that is its FIRST focus, so the hook
// skips it: no read is made and the payout the alert is about still says "On the way to your bank", with no failure
// reason. The same landing LO-1088-3 B1 named, through a path the round 3 tests do not take (both start by opening
// the Money tab itself). Off, the Settings stack holds no CoachMoney beneath a charge page, so the alert pushes a
// fresh Money that reads on mount; only coachTabsV2 on is affected.
// The real CoachNavigator (real tabs and native stacks), the real pushTapRouter, incomingLinks and MoneyScreen;
// every other leaf screen is shallow; only the Money reads are stubbed. This file asserts only that a read is made
// after the alert tap and what Money says once it answers, so any fix shape passes it.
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

const COACH_ID = 'lo-1088-4-coach';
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
const PURCHASE = 'tgp://coach/purchases/3f1c2a4e-8b7d-4c6e-9a1b-2d3e4f5a6b7c';
const REFUNDS = 'tgp://coach/billing/refunds';
const DISPUTES = 'tgp://coach/billing/disputes';
const ON_THE_WAY = 'On the way to your bank';
const FAILED = 'Payout failed';
const REASON = 'The bank account on file was closed.';

const payout = (id: string, status: 'in_transit' | 'failed' | 'paid', failureMessage: string | null = null) => ({
  id, amountCents: 50000, currency: 'usd', status, rawStatus: status,
  arrivalDate: '2026-12-22T00:00:00.000Z', failureMessage,
});

function moneyStackRoutes(ref: NavigationContainerRefWithCurrent<ParamListBase>) {
  const tab = ref.getRootState().routes.find((r) => r.name === 'MoneyStack');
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

describe('LO-1088-4 B1: coachTabsV2 on, Money first mounted beneath another Money screen by a money link', () => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = true;
  });

  it.each([
    ['a "New purchase" link', 'the failed payout alert', PURCHASE, 'CoachMoneyCharge', TRANSFERS],
    ['a "New purchase" link', 'the payout notice', PURCHASE, 'CoachMoneyCharge', MONEY],
    ['a refund link', 'the failed payout alert', REFUNDS, 'CoachMoneyCharges', TRANSFERS],
    ['a dispute link', 'the failed payout alert', DISPUTES, 'CoachMoneyCharges', TRANSFERS],
  ] as const)('%s opens the Money tab first; later the payout fails and %s is tapped in the Notification center: Money reads and shows the payout as failed, not the earlier "On the way to your bank"', async (_opener, _alert, openLink, openScreen, alertLink) => {
    let failed = false;
    mockPayouts.mockImplementation(async () => [failed ? payout('po_1', 'failed', REASON) : payout('po_1', 'in_transit')]);
    const ref = await mountCoach();
    // The coach taps a money alert before ever opening the Money tab: Money mounts beneath that screen and reads.
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    await act(async () => { linkTap(openLink, 'n-open'); });
    expect(ref.getCurrentRoute()?.name).toBe(openScreen);
    expect(moneyStackRoutes(ref)).toEqual(['CoachMoney', openScreen]);
    expect(mockPayouts).toHaveBeenCalledTimes(1);

    // Later the bank returns the payout; the coach is in the Notification center and taps the alert's row.
    failed = true;
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    const reads = mockPayouts.mock.calls.length;
    await act(async () => { linkTap(alertLink, 'n-alert'); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(moneyStackRoutes(ref)).toEqual(['CoachMoney']);
    // Fails at 2946cc39: this is CoachMoney's first focus, which useRefreshOnOpen skips, so no read is made.
    expect(mockPayouts.mock.calls.length).toBeGreaterThan(reads);
    expect(moneySays(FAILED)).toBe(true);
    expect(moneySays(REASON)).toBe(true);
    expect(moneySays(ON_THE_WAY)).toBe(false);
  });
});
