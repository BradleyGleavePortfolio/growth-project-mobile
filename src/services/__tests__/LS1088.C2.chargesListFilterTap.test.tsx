// FIX-1088-1, m#1088 AUDIT LS round 1 C2 (= AUDIT LO round 1 N1), and Back after LS B1.
// C2: with m#1088, tgp://coach/billing/refunds and tgp://coach/billing/disputes open CoachMoneyCharges with the filter
// the link names, in the Money tab (coachTabsV2 on) or the Settings stack (off). When that stack's open screen is
// already the charges list, the native stack's navigate keeps the same route and only swaps its params (React
// Navigation 7 StackRouter: same name as the open route), and MoneyChargesScreen read its filter into state once, so
// a dispute tap left the list on Refunded (and the reverse). The list must follow the filter the newest link names,
// with one list in the stack (no stacked copies), and a chip the coach picks by hand holds until the next link.
// B1 Back: a second "New purchase" tap opens the second charge on its own page; Back from it returns to the charge
// that was open before, and Back from that one goes where it went before (Money with the six tabs, Settings off).
// The real CoachNavigator (real tabs and native stacks in a NavigationContainer), the real pushTapRouter,
// incomingLinks, MoneyChargesScreen and MoneyChargeScreen; every other leaf screen is shallow (as
// LS1088.B1.secondChargeTap.btest.test.tsx and pushTapStack.test.tsx); only the two Money reads are stubbed.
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
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

const COACH_ID = 'c2-coach';
const mockUser: Record<string, unknown> = { id: COACH_ID, role: 'coach', profile: {} };
const SWITCHES = {
  clientCalendar: true, communityTab: true, communityEvents: true, coachCommunity: true, coachTabsV2: true,
  coachBrief: true, coachBriefGate: false, mwbPrograms: true, teamMode: true, clientTutorial: false,
  clientTimelineV2: false, romanChat: false,
};
const mockFlags: Record<string, boolean> = { ...SWITCHES };
const mockCharges = jest.fn();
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
// Only the list read and the charge read are stubbed; the rest of coachMoneyApi is real.
jest.mock('../../api/coachMoneyApi', () => {
  const actual = jest.requireActual('../../api/coachMoneyApi');
  return {
    ...actual,
    coachMoneyApi: {
      ...actual.coachMoneyApi,
      charges: (filter: string, opts: unknown) => mockCharges(filter, opts),
      charge: (id: string) => mockCharge(id),
    },
  };
});

// Every leaf screen CoachNavigator imports is shallow, except the real charges list and charge page. MoneyScreen
// also lends both its styles.
const REAL = new Set(['../screens/coach/money/MoneyChargesScreen', '../screens/coach/money/MoneyChargeScreen']);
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
    if (REAL.has(modulePath)) continue;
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

type Filter = 'all' | 'paid' | 'failed' | 'refunded' | 'disputed';
/** One stand-in client per filter, so the drawn rows tell which list the server was asked for. */
const NAME: Record<Filter, string> = {
  all: 'Alex All', paid: 'Pat Paid', failed: 'Frankie Failed', refunded: 'Riley Refund', disputed: 'Dana Dispute',
};
const rowFor = (filter: Filter) => ({
  id: `ch-${filter}`, client: { id: `client-${filter}`, name: NAME[filter] }, packageName: 'Strength Block',
  amountCents: 12000, currency: 'usd', billingType: 'one_time', billingInterval: null, billingIntervalCount: null,
  state: filter === 'all' || filter === 'paid' ? 'paid' : filter, rawState: filter, refundedCents: 0,
  chargedBackCents: 0, createdAt: '2026-12-20T10:00:00.000Z', movedAwayAt: null, waitingOn: null,
});

const linkTap = (link: string, n: string) => push.routePushTap('NotificationCenter', undefined, n, link);
const REFUNDS = 'tgp://coach/billing/refunds';
const DISPUTES = 'tgp://coach/billing/disputes';
const LINK: Record<'refunded' | 'disputed', string> = { refunded: REFUNDS, disputed: DISPUTES };

/** The routes of the stack the money links open: the Money tab (on) or the Settings tab (off). */
function moneyStackRoutes(ref: NavigationContainerRefWithCurrent<ParamListBase>, on: boolean) {
  const tab = ref.getRootState().routes.find((r) => r.name === (on ? 'MoneyStack' : 'SettingsStack'));
  return ((tab?.state as NavigationState | undefined)?.routes ?? []).map((r) => r.name);
}
/** The list on top of its stack (a stack draws its routes in order; a page under it may stay drawn). */
const topList = () => screen.getAllByTestId('money-charges-screen').slice(-1)[0];
const chipOn = (f: Filter) => within(topList()).getByTestId(`money-filter-${f}`).props.accessibilityState?.selected === true;
const listShows = (f: Filter) => within(topList()).queryAllByText(NAME[f]).length > 0;

async function mountCoach() {
  const ref = createNavigationContainerRef<ParamListBase>();
  await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
  push.__resetPushTapRouterForTests();
  push.attachPushNavigator(ref);
  push.setPushSession({ kind: 'app', userId: COACH_ID, role: 'coach' });
  return ref;
}

/** A refund or dispute alert tapped first opens the list on that filter. */
async function launchWithList(first: 'refunded' | 'disputed', on: boolean) {
  const ref = await mountCoach();
  await act(async () => { linkTap(LINK[first], 'n-1'); });
  expect(ref.getCurrentRoute()?.name).toBe('CoachMoneyCharges');
  expect(ref.getCurrentRoute()?.params).toEqual({ filter: first });
  expect(chipOn(first)).toBe(true);
  expect(listShows(first)).toBe(true);
  expect(moneyStackRoutes(ref, on).filter((n) => n === 'CoachMoneyCharges')).toHaveLength(1);
  return ref;
}

beforeEach(() => {
  Object.assign(mockFlags, SWITCHES);
  mockCharges.mockReset();
  mockCharge.mockReset();
  mockCharges.mockImplementation(async (filter: Filter) => ({ charges: [rowFor(filter)], nextCursor: null }));
});

describe.each([
  ['on', true],
  ['off', false],
])('C2: coachTabsV2 %s', (_state, on) => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = on;
  });

  it.each([
    ['refunded', 'disputed'],
    ['disputed', 'refunded'],
  ] as const)('the list open on %s, then a %s alert tapped in the Notification center: that list shows, once', async (first, next) => {
    const ref = await launchWithList(first, on);
    // The coach leaves the list open, goes to the Notification center and taps the next money alert's row.
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    await act(async () => { linkTap(LINK[next], 'n-2'); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoneyCharges');
    expect(ref.getCurrentRoute()?.params).toEqual({ filter: next });
    // One list, not a copy stacked over the first.
    expect(moneyStackRoutes(ref, on).filter((n) => n === 'CoachMoneyCharges')).toHaveLength(1);
    // Fails at f1e0bd28: the list kept the filter it was opened with.
    expect(mockCharges).toHaveBeenLastCalledWith(next, expect.anything());
    expect(chipOn(next)).toBe(true);
    expect(chipOn(first)).toBe(false);
    expect(listShows(next)).toBe(true);
    expect(listShows(first)).toBe(false);
  });

  it('a chip the coach picks holds until the next refund or dispute link names a filter', async () => {
    const ref = await launchWithList('refunded', on);
    await act(async () => { fireEvent.press(within(topList()).getByTestId('money-filter-paid')); });
    expect(chipOn('paid')).toBe(true);
    expect(listShows('paid')).toBe(true);
    // Away to the Notification center and back to the open list: the hand-picked chip holds.
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    await act(async () => { ref.navigate(on ? 'MoneyStack' : 'SettingsStack'); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoneyCharges');
    expect(chipOn('paid')).toBe(true);
    expect(listShows('paid')).toBe(true);
    // Into a charge from the list and Back: it still holds.
    await act(async () => { fireEvent.press(within(topList()).getByTestId('money-charges-row-ch-paid')); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: 'ch-paid' });
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoneyCharges');
    expect(chipOn('paid')).toBe(true);
    expect(listShows('paid')).toBe(true);
    // The next refund alert names Refunded again: the list follows it.
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    await act(async () => { linkTap(REFUNDS, 'n-2'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ filter: 'refunded' });
    expect(moneyStackRoutes(ref, on).filter((n) => n === 'CoachMoneyCharges')).toHaveLength(1);
    // Fails at f1e0bd28: the list stayed on Paid for a refund alert.
    expect(chipOn('refunded')).toBe(true);
    expect(chipOn('paid')).toBe(false);
    expect(listShows('refunded')).toBe(true);
  });
});

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const breakdown = (id: string, name: string) => ({
  charge: { ...rowFor('paid'), id, client: { id: `client-${id}`, name } },
  priceCents: 12000, processingCents: 378, platformFeeCents: 240, headCoachSplitCents: 0, refundedCents: 0,
  netCents: 11382, processingPaidBy: 'coach', settled: true,
});
const purchaseTap = (id: string, n: string) => linkTap(`tgp://coach/purchases/${id}`, n);
const topPage = () => screen.getAllByTestId('money-charge-screen').slice(-1)[0];
const pageShows = (name: string) => within(topPage()).queryAllByText(new RegExp(name)).length > 0;

describe.each([
  ['on', true],
  ['off', false],
])('B1 Back: coachTabsV2 %s', (_state, on) => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = on;
  });

  it('a second "New purchase" opens its own page; Back returns to the first charge, then where Back went before', async () => {
    mockCharge.mockImplementation(async (id: string) => breakdown(id, id === A ? 'Avery Stone' : 'Blake Rivers'));
    const ref = await mountCoach();
    await act(async () => { purchaseTap(A, 'n-a'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: A });
    expect(pageShows('Avery Stone')).toBe(true);
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    await act(async () => { purchaseTap(B, 'n-b'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: B });
    expect(pageShows('Blake Rivers')).toBe(true);
    expect(pageShows('Avery Stone')).toBe(false);
    const below = on ? 'CoachMoney' : 'SettingsHome';
    // Fails at f1e0bd28: B took over A's page, so the stack holds one charge page and Back skips A.
    expect(moneyStackRoutes(ref, on)).toEqual([below, 'CoachMoneyCharge', 'CoachMoneyCharge']);
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: A });
    expect(pageShows('Avery Stone')).toBe(true);
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.name).toBe(below);
    // The same charge tapped again reuses its open page: no second copy.
    await act(async () => { purchaseTap(A, 'n-a2'); });
    await act(async () => { purchaseTap(A, 'n-a3'); });
    expect(moneyStackRoutes(ref, on)).toEqual([below, 'CoachMoneyCharge']);
    expect(pageShows('Avery Stone')).toBe(true);
  });
});

// FIX-1088-2 (m#1088 round 2): LS N2's guard and LS N7's gaps, in the same real coach navigator.
// LS N2: a charge page draws only the charge its route names. LS N7: the A, B, A order, and a list under a charge page.
// The A, B, A and list cases are LO B1's class (a tap that names a charge page lower in the stack, or the open one,
// must read that charge again and draw nothing from an earlier read).
const X = '33333333-3333-4333-8333-333333333333';
const NAMES: Record<string, string> = { [A]: 'Avery Stone', [B]: 'Blake Rivers', [X]: 'Riley Refund' };
const refundedBreakdown = (id: string) => {
  const b = breakdown(id, NAMES[id]);
  return {
    ...b, refundedCents: 12000, netCents: 11382 - 12000,
    charge: { ...b.charge, state: 'refunded', rawState: 'refunded', refundedCents: 12000 },
  };
};
const readsOf = (id: string) => mockCharge.mock.calls.filter(([asked]) => asked === id).length;
const pageSays = (words: string) => within(topPage()).queryAllByText(words).length > 0;
const toInbox = async (ref: NavigationContainerRefWithCurrent<ParamListBase>) => {
  await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
};

describe.each([
  ['on', true],
  ['off', false],
])('FIX-1088-2 charge pages: coachTabsV2 %s', (_state, on) => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = on;
  });
  const below = () => (on ? 'CoachMoney' : 'SettingsHome');

  it('LS N2 guard: a charge page draws only the charge its route names (a read that answers for another charge leaves the loading state)', async () => {
    mockCharge.mockImplementation(async () => breakdown(B, 'Blake Rivers'));
    const ref = await mountCoach();
    await act(async () => { purchaseTap(A, 'n-a'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: A });
    expect(moneyStackRoutes(ref, on)).toEqual([below(), 'CoachMoneyCharge']);
    expect(mockCharge).toHaveBeenCalledWith(A);
    // Fails without the guard: charge B's client is drawn under charge A's route.
    expect(pageShows('Blake Rivers')).toBe(false);
    expect(within(topPage()).getByLabelText('Loading this charge')).toBeTruthy();
  });

  it('LS N7 A, B, A: A tapped again shows A read after the tap, never B or its earlier read; once more on top, it reads again; Back walks B, then where Back went before', async () => {
    let aRefunded = false;
    mockCharge.mockImplementation(async (id: string) =>
      (id === A && aRefunded ? refundedBreakdown(A) : breakdown(id, NAMES[id])));
    const ref = await mountCoach();
    await act(async () => { purchaseTap(A, 'n-a'); });
    expect(pageShows('Avery Stone')).toBe(true);
    expect(pageSays('Paid')).toBe(true);
    await toInbox(ref);
    await act(async () => { purchaseTap(B, 'n-b'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: B });
    expect(pageShows('Blake Rivers')).toBe(true);
    // A is refunded; its alert is tapped again while B is open and A's page sits under it.
    aRefunded = true;
    await toInbox(ref);
    let reads = readsOf(A);
    await act(async () => { purchaseTap(A, 'n-a2'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: A });
    expect(moneyStackRoutes(ref, on)).toEqual([below(), 'CoachMoneyCharge', 'CoachMoneyCharge']);
    // Fails at 4739096d: A's page comes back with its first read and reads nothing.
    expect(readsOf(A)).toBeGreaterThan(reads);
    expect(pageShows('Avery Stone')).toBe(true);
    expect(pageShows('Blake Rivers')).toBe(false);
    expect(pageSays('Paid')).toBe(false);
    expect(pageSays('Refunded')).toBe(true);
    // The same alert once more while A is the open page: a fresh read again.
    await toInbox(ref);
    reads = readsOf(A);
    await act(async () => { purchaseTap(A, 'n-a3'); });
    expect(readsOf(A)).toBeGreaterThan(reads);
    expect(moneyStackRoutes(ref, on)).toEqual([below(), 'CoachMoneyCharge', 'CoachMoneyCharge']);
    expect(pageShows('Avery Stone')).toBe(true);
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: B });
    expect(pageShows('Blake Rivers')).toBe(true);
    expect(pageShows('Avery Stone')).toBe(false);
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.name).toBe(below());
  });

  it('LS N7 a list under a charge: a charge from the Refunded list, then another charge by its alert, then the first again; each page draws its own charge read after the tap, and Back reaches the list as it was', async () => {
    mockCharges.mockImplementation(async (filter: Filter) => ({
      charges: filter === 'refunded' ? [refundedBreakdown(X).charge] : [], nextCursor: null,
    }));
    mockCharge.mockImplementation(async (id: string) => (id === X ? refundedBreakdown(X) : breakdown(id, NAMES[id])));
    const ref = await mountCoach();
    await act(async () => { linkTap(REFUNDS, 'n-r'); });
    expect(chipOn('refunded')).toBe(true);
    const listReads = mockCharges.mock.calls.length;
    await act(async () => { fireEvent.press(within(topList()).getByTestId(`money-charges-row-${X}`)); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: X });
    expect(pageShows('Riley Refund')).toBe(true);
    await toInbox(ref);
    await act(async () => { purchaseTap(A, 'n-a'); });
    expect(moneyStackRoutes(ref, on)).toEqual([below(), 'CoachMoneyCharges', 'CoachMoneyCharge', 'CoachMoneyCharge']);
    expect(pageShows('Avery Stone')).toBe(true);
    expect(pageShows('Riley Refund')).toBe(false);
    // The first charge's own alert while A is open: its page comes up from under A and reads again.
    await toInbox(ref);
    const reads = readsOf(X);
    await act(async () => { purchaseTap(X, 'n-x'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: X });
    expect(moneyStackRoutes(ref, on)).toEqual([below(), 'CoachMoneyCharges', 'CoachMoneyCharge', 'CoachMoneyCharge']);
    // Fails at 4739096d: the page comes back with its first read and reads nothing.
    expect(readsOf(X)).toBeGreaterThan(reads);
    expect(pageShows('Riley Refund')).toBe(true);
    expect(pageShows('Avery Stone')).toBe(false);
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: A });
    expect(pageShows('Avery Stone')).toBe(true);
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoneyCharges');
    expect(chipOn('refunded')).toBe(true);
    expect(listShows('refunded')).toBe(true);
    // Back is not a new link: the list keeps its read.
    expect(mockCharges.mock.calls.length).toBe(listReads);
  });
});
