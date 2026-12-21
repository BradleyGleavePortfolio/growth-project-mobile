// LO-1088-2 (m#1088 AUDIT LO round 2): a money alert or a charge row must open a Money screen that shows money read
// after the tap, never an earlier read the open stack still holds.
// B1 (FIX-1088-1, getId on CoachMoneyCharge): React Navigation 7's StackRouter finds a route with the same getId
// anywhere in the stack and moves that same route to the top (StackRouter NAVIGATE and PUSH, `findLast`, then
// `routes.filter(...)` and push of the same key). The moved page keeps its mounted MoneyChargeScreen, whose
// useSection reads again only when the charge id changes, so it draws the read it made when it first opened. A coach
// who opened charge A from its "New purchase" alert, then tapped a refund alert, sees A as Refunded in the list; a tap
// on that row brings back A's first page, still "Paid" with the full net, and makes no new read (not even offline,
// where at main a fresh page shows the error). At f1e0bd28 (no getId) the row tap pushed a fresh page.
// B2 (since f1e0bd28; the FIX-1088-1 filter sync is keyed on the filter value for the read): a refund or dispute
// alert that reaches the charges list already open on that filter swaps its params in place; the filter state does
// not change, so the list is not read again, and the refund or dispute the alert is about is missing (with no others,
// it still says "No refunds or chargebacks.").
// The real CoachNavigator (real tabs and native stacks in a NavigationContainer), the real pushTapRouter,
// incomingLinks, MoneyChargesScreen and MoneyChargeScreen; every other leaf screen is shallow (as
// LS1088.C2.chargesListFilterTap.test.tsx); only the two Money reads are stubbed.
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

const COACH_ID = 'lo-r2-coach';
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


const A = '11111111-1111-4111-8111-111111111111';
const breakdown = (state: 'paid' | 'refunded', refundedCents: number) => ({
  charge: {
    ...rowFor('paid'), id: A, client: { id: 'client-a', name: 'Avery Stone' }, state, rawState: state, refundedCents,
  },
  priceCents: 12000, processingCents: 378, platformFeeCents: 240, headCoachSplitCents: 0, refundedCents,
  netCents: 11382 - refundedCents, processingPaidBy: 'coach', settled: true,
});
const OFFLINE = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const purchaseTap = (id: string, n: string) => linkTap(`tgp://coach/purchases/${id}`, n);
/** The charge page on top of its stack (a stack draws its routes in order; a page under it may stay drawn). */
const topPage = () => screen.getAllByTestId('money-charge-screen').slice(-1)[0];
const pageShows = (text: string) => within(topPage()).queryAllByText(text).length > 0;
const toInbox = async (ref: NavigationContainerRefWithCurrent<ParamListBase>) => {
  await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
};

describe.each([
  ['on', true],
  ['off', false],
])('LO-1088-2 B1: coachTabsV2 %s', (_state, on) => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = on;
  });

  it.each([
    ['answers', false],
    ['fails (offline)', true],
  ] as const)('charge A opened by its "New purchase" alert, then refunded; A tapped in the Refunded list never shows the earlier "Paid" read (the read after the tap %s)', async (_how, offline) => {
    let refunded = false;
    mockCharge.mockImplementation(async (id: string) => {
      if (id !== A) throw new Error(`unexpected charge ${id}`);
      if (!refunded) return breakdown('paid', 0);
      if (offline) throw OFFLINE;
      return breakdown('refunded', 12000);
    });
    mockCharges.mockImplementation(async (filter: Filter) => ({
      charges: filter === 'refunded' ? [breakdown('refunded', 12000).charge] : [],
      nextCursor: null,
    }));
    const ref = await mountCoach();
    // The "New purchase" alert opens charge A: paid, the full net.
    await act(async () => { purchaseTap(A, 'n-a'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: A });
    expect(pageShows('Paid')).toBe(true);
    // The coach leaves the page open. A is refunded; the coach taps the refund alert in the Notification center.
    refunded = true;
    await toInbox(ref);
    await act(async () => { linkTap(REFUNDS, 'n-r'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ filter: 'refunded' });
    expect(within(topList()).getByTestId(`money-charges-row-${A}`)).toBeTruthy();
    expect(within(topList()).queryAllByText('Refunded').length).toBeGreaterThan(0);
    const reads = mockCharge.mock.calls.length;
    // The coach taps A's row, which says Refunded.
    await act(async () => { fireEvent.press(within(topList()).getByTestId(`money-charges-row-${A}`)); });
    expect(ref.getCurrentRoute()?.params).toEqual({ chargeId: A });
    // Fails at 4739096d: the row tap brings back A's first page; no new read is made.
    expect(mockCharge.mock.calls.length).toBeGreaterThan(reads);
    expect(pageShows('Paid')).toBe(false);
    if (offline) {
      expect(within(topPage()).queryAllByTestId('money-charge-error').length).toBeGreaterThan(0);
    } else {
      expect(pageShows('Refunded')).toBe(true);
    }
  });
});

describe.each([
  ['on', true],
  ['off', false],
])('LO-1088-2 B2: coachTabsV2 %s', (_state, on) => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = on;
  });

  it.each([
    ['refunded', 'No refunds or chargebacks.'],
    ['disputed', 'No disputed charges.'],
  ] as const)('the list open on %s from an earlier alert; the next alert of that kind shows its charge, not the earlier read', async (filter, emptyWords) => {
    let happened = false;
    mockCharges.mockImplementation(async (f: Filter) => ({
      charges: f === filter && happened ? [rowFor(filter)] : [],
      nextCursor: null,
    }));
    const ref = await mountCoach();
    // An earlier alert of this kind opened the list; nothing was on it then.
    await act(async () => { linkTap(LINK[filter], 'n-1'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ filter });
    expect(chipOn(filter)).toBe(true);
    expect(within(topList()).getByText(emptyWords)).toBeTruthy();
    // The coach leaves the list open. A charge is refunded or disputed; the coach taps that alert.
    happened = true;
    await toInbox(ref);
    const reads = mockCharges.mock.calls.length;
    await act(async () => { linkTap(LINK[filter], 'n-2'); });
    expect(ref.getCurrentRoute()?.params).toEqual({ filter });
    expect(moneyStackRoutes(ref, on).filter((n) => n === 'CoachMoneyCharges')).toHaveLength(1);
    expect(chipOn(filter)).toBe(true);
    // Fails at 4739096d: the list is not read again, so the alert's own charge is missing.
    expect(mockCharges.mock.calls.length).toBeGreaterThan(reads);
    expect(listShows(filter)).toBe(true);
    expect(within(topList()).queryAllByText(emptyWords)).toHaveLength(0);
  });
});
