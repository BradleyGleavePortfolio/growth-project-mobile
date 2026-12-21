// LS-1088-1 B1 (m#1088 AUDIT LS round 1): a coach's second "New purchase" tap must open the charge it names.
// With m#1088, tgp://coach/purchases/<id> opens CoachMoneyCharge { chargeId } in the Money tab (coachTabsV2 on) or the
// Settings stack (off). When that stack's open screen is already a charge page (the coach left charge A open), the
// native stack's navigate reuses that same route and only swaps its params (React Navigation 7 StackRouter: same name
// as the open route, no getId), so MoneyChargeScreen keeps its loaded data (useSection keeps the last good data while
// a reload runs or fails) and draws charge A while the coach asked for charge B: for the whole load, and for good when
// B's read fails (a free invite-grant or free package claim alert, whose purchase is a 404 MONEY_CHARGE_NOT_FOUND on
// the charge page, as the PR's own follow-up 1 says; or offline). At main the link opened the notification list.
// The real CoachNavigator (real tabs and native stacks in a NavigationContainer), the real pushTapRouter,
// incomingLinks and MoneyChargeScreen; every other leaf screen is shallow (as pushTapStack.test.tsx); only the charge
// read is stubbed.
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { act, render, screen, within } from '@testing-library/react-native';

const COACH_ID = 'b1-coach';
const mockUser: Record<string, unknown> = { id: COACH_ID, role: 'coach', profile: {} };
const SWITCHES = {
  clientCalendar: true, communityTab: true, communityEvents: true, coachCommunity: true, coachTabsV2: true,
  coachBrief: true, coachBriefGate: false, mwbPrograms: true, teamMode: true, clientTutorial: false,
  clientTimelineV2: false, romanChat: false,
};
const mockFlags: Record<string, boolean> = { ...SWITCHES };
const mockCharge = jest.fn();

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
// Only the charge read is stubbed; the rest of coachMoneyApi is real.
jest.mock('../../api/coachMoneyApi', () => {
  const actual = jest.requireActual('../../api/coachMoneyApi');
  return { ...actual, coachMoneyApi: { ...actual.coachMoneyApi, charge: (id: string) => mockCharge(id) } };
});

// Every leaf screen CoachNavigator imports is shallow, except the real charge page. MoneyScreen also lends the
// charge page its styles.
const MONEY_CHARGE = '../screens/coach/money/MoneyChargeScreen';
const MONEY = '../screens/coach/money/MoneyScreen';
function mockLeaf(label: string) {
  return function LeafScreen() {
    return <Text>{label}</Text>;
  };
}
{
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'navigation', 'CoachNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    const modulePath = match[1];
    if (modulePath === MONEY_CHARGE) continue;
    jest.doMock(`../${modulePath}`, () => ({
      __esModule: true,
      default: mockLeaf(modulePath),
      ...(modulePath === MONEY ? { makeStyles: () => new Proxy({}, { get: () => ({}) }) } : {}),
    }));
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

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const CHARGE_A = {
  charge: {
    id: A, client: { id: 'client-a', name: 'Avery Stone' }, packageName: 'Strength Block', amountCents: 12000,
    currency: 'usd', billingType: 'one_time', billingInterval: null, billingIntervalCount: null, state: 'paid',
    rawState: 'paid', refundedCents: 0, chargedBackCents: 0, createdAt: '2026-12-20T10:00:00.000Z', movedAwayAt: null,
    waitingOn: null,
  },
  priceCents: 12000, processingCents: 378, platformFeeCents: 240, headCoachSplitCents: 0, refundedCents: 0,
  netCents: 11382, processingPaidBy: 'coach', settled: true,
};
// The server's answer for a purchase the charge page does not list (a free grant's "New purchase"), as axios rejects it.
const NOT_FOUND = Object.assign(new Error('Request failed with status code 404'), {
  response: { status: 404, data: { code: 'MONEY_CHARGE_NOT_FOUND', message: 'This charge is not one of your sales.' } },
});
const purchaseTap = (id: string, n: string) => push.routePushTap('NotificationCenter', undefined, n, `tgp://coach/purchases/${id}`);
/** The charge page on top of its stack (a stack draws its routes in order; a page under it may stay drawn). */
const topPage = () => screen.getAllByTestId('money-charge-screen').slice(-1)[0];
const aShown = () => within(topPage()).queryAllByText(/Avery Stone/).length > 0;

async function launchWithChargeA() {
  const ref = createNavigationContainerRef<ParamListBase>();
  await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
  push.__resetPushTapRouterForTests();
  push.attachPushNavigator(ref);
  push.setPushSession({ kind: 'app', userId: COACH_ID, role: 'coach' });
  // The first "New purchase" tap opens charge A, which loads.
  await act(async () => { purchaseTap(A, 'n-a'); });
  expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: A });
  expect(aShown()).toBe(true);
  return ref;
}

beforeEach(() => {
  Object.assign(mockFlags, SWITCHES);
  mockCharge.mockReset();
});

describe.each([
  ['on', true],
  ['off', false],
])('B1: coachTabsV2 %s', (_state, on) => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = on;
  });

  it('a second "New purchase" row tapped in the Notification center, charge A left open, never shows charge A', async () => {
    mockCharge.mockImplementation(async (id: string) => {
      if (id === A) return CHARGE_A;
      throw NOT_FOUND;
    });
    const ref = await launchWithChargeA();
    // The coach leaves charge A open, goes to the Notification center and taps the next purchase's row.
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    await act(async () => { purchaseTap(B, 'n-b'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: B });
    expect(mockCharge).toHaveBeenLastCalledWith(B);
    // Fails at the head: charge A's page (its client, amount and "Message Avery Stone") is still drawn for charge B.
    expect(aShown()).toBe(false);
    expect(within(topPage()).getByText('That charge is not on your account')).toBeTruthy();
  });

  it('a second "New purchase" push tapped while charge A is open shows no part of charge A while B loads', async () => {
    mockCharge.mockImplementation((id: string) => (id === A ? Promise.resolve(CHARGE_A) : new Promise(() => {})));
    const ref = await launchWithChargeA();
    await act(async () => { purchaseTap(B, 'n-b'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: B });
    // Fails at the head: charge A stays on screen under charge B's route until B's read answers.
    expect(aShown()).toBe(false);
  });
});
