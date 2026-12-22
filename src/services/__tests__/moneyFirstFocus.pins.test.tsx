// MONEY-FIRST-FOCUS-M (m#1088 round 4 B1, OR-1221-U1): Money reads when it comes into view for the first time after
// it was drawn beneath another screen (coachTabsV2 on: a "New purchase", refund or dispute link builds the Money tab as
// [CoachMoney, that screen]). The two round 4 B-tests (LO1088.r4.moneyFirstFocusSkip.btest.test.tsx and
// LS1088.r4.moneyFirstFocus.btest.test.tsx) prove the later payout alert tap reads; this file pins the rules around
// that read, each with coachTabsV2 on and off:
// - p1: a focused mount of Money sends exactly one read of each section, also now that its first focus reads too
//   (the in-flight guard holds the mount's reads, whether they answer at once or after the first focus);
// - p3: on the head coach notice Money never reads again: not on a refocus, not on a return to the foreground, not
//   on a payout alert tap, and (on) not on the first focus after a mount beneath another screen;
// - p4: a payout alert tap that is Money's first focus after a mount beneath a charge page or the refunds list reads
//   each section exactly once (off: the tap draws a fresh Money, which reads once);
// - p5: when only the payouts read fails after a tap, the payouts card keeps its rows and says they could not be
//   refreshed, in the sentence the summary and Business already use on this page.
// p2 (the rings Home keeps its first-focus skip) is in src/hooks/__tests__/useRefreshOnOpen.firstFocus.test.tsx.
// The real CoachNavigator (real tabs and native stacks), the real pushTapRouter, incomingLinks and MoneyScreen; every
// other leaf screen is shallow; only the six Money reads and the AI pool's refetch are stubbed.
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
  type NavigationContainerRefWithCurrent,
  type NavigationState,
  type ParamListBase,
} from '@react-navigation/native';
import { act, render, screen, within } from '@testing-library/react-native';

const COACH_ID = 'money-first-focus-coach';
const mockUser: Record<string, unknown> = { id: COACH_ID, role: 'coach', profile: {} };
const SWITCHES = {
  clientCalendar: true, communityTab: true, communityEvents: true, coachCommunity: true, coachTabsV2: true,
  coachBrief: true, coachBriefGate: false, mwbPrograms: true, teamMode: true, clientTutorial: false,
  clientTimelineV2: false, romanChat: false,
};
const mockFlags: Record<string, boolean> = { ...SWITCHES };
const mockReads = {
  summary: jest.fn(),
  attention: jest.fn(),
  charges: jest.fn(),
  payouts: jest.fn(),
  roster: jest.fn(),
  connect: jest.fn(),
};
const mockRefetchAi = jest.fn(async () => undefined);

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
// Each of Money's six reads is counted; the payouts read says what the page shows.
jest.mock('../../api/coachMoneyApi', () => {
  const actual = jest.requireActual('../../api/coachMoneyApi');
  return {
    ...actual,
    coachMoneyApi: {
      ...actual.coachMoneyApi,
      summary: (...a: unknown[]) => mockReads.summary(...a),
      attention: (...a: unknown[]) => mockReads.attention(...a),
      charges: (...a: unknown[]) => mockReads.charges(...a),
      payouts: (...a: unknown[]) => mockReads.payouts(...a),
      roster: (...a: unknown[]) => mockReads.roster(...a),
    },
  };
});
jest.mock('../../api/coachSetupApi', () => {
  const actual = jest.requireActual('../../api/coachSetupApi');
  return { ...actual, coachSetupApi: { ...actual.coachSetupApi, connectStatus: (...a: unknown[]) => mockReads.connect(...a) } };
});
jest.mock('../../hooks/useAIBudget', () => ({
  COACH_AI_BUDGET_QUERY_KEY: ['coach', 'ai', 'budget'],
  useAIBudget: () => ({ data: undefined, isLoading: true, isError: false, error: null, refetch: mockRefetchAi }),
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

// The app's foreground and background changes, sent by hand.
const appStateHandlers = new Set<(s: AppStateStatus) => void>();
jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
  const h = handler as (s: AppStateStatus) => void;
  appStateHandlers.add(h);
  return { remove: () => appStateHandlers.delete(h) } as unknown as ReturnType<typeof AppState.addEventListener>;
});
const appGoes = (s: AppStateStatus) => [...appStateHandlers].forEach((h) => h(s));

const ON_THE_WAY = 'On the way to your bank';
const FAILED = 'Payout failed';
const REASON = 'The bank account on file was closed.';
const CHARGE_ID = '7d3c2a10-5b4e-4f6a-9c1d-2e8f0a6b4c31';

type Status = 'in_transit' | 'failed';
const payout = (status: Status) => [{
  id: 'po_1', amountCents: 50000, currency: 'usd', status, rawStatus: status,
  arrivalDate: '2026-12-22T00:00:00.000Z', failureMessage: status === 'failed' ? REASON : null,
}];
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const down = () => Promise.reject(new Error('MONEY-FIRST-FOCUS-M test: this section does not answer'));

const counts = () => Object.fromEntries(Object.entries(mockReads).map(([k, f]) => [k, f.mock.calls.length]));
const each = (n: number) => ({ summary: n, attention: n, charges: n, payouts: n, roster: n, connect: n });

function moneyStackRoutes(ref: NavigationContainerRefWithCurrent<ParamListBase>, on: boolean) {
  const tab = ref.getRootState().routes.find((r) => r.name === (on ? 'MoneyStack' : 'SettingsStack'));
  return ((tab?.state as NavigationState | undefined)?.routes ?? []).map((r) => r.name);
}
/** The Money page the coach sees (the last one drawn). */
const moneyPage = () => screen.getAllByTestId('money-screen').slice(-1)[0];
const moneySays = (words: string) => within(moneyPage()).queryAllByText(words).length > 0;
const spinning = () => moneyPage().props.refreshControl.props.refreshing as boolean;
const settle = () => act(async () => {
  for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
});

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
  appStateHandlers.clear();
  mockRefetchAi.mockClear();
  for (const f of Object.values(mockReads)) {
    f.mockReset();
    f.mockImplementation(down);
  }
  mockReads.payouts.mockImplementation(async () => payout('in_transit'));
});

const TRANSFERS = 'tgp://coach/billing/transfers';
const PURCHASE = `tgp://coach/purchases/${CHARGE_ID}`;
const REFUNDS = 'tgp://coach/billing/refunds';
const linkTap = (link: string, n: string) => push.routePushTap('NotificationCenter', undefined, n, link);
const httpError = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { response: { status, data, headers: {} } });
const subCoach = () => Promise.reject(httpError(403, { kind: 'sub_coach_billing_blocked', message: 'blocked' }));
// The sentence the summary (money-summary-stale) and Business (money-business-stale) already show on this page.
const STALE = /^These are the numbers from .+\. They could not be refreshed\.$/;
const totals = {
  grossCents: 0, processingCents: 0, platformFeeCents: 0, headCoachSplitCents: 0, refundedCents: 0,
  headCoachIncomeCents: 0, netCents: 0, chargeCount: 0, processingPaidBy: 'none',
};
/** Every section but payouts answers, so a payouts failure is the only one on the page. */
function everyOtherSectionAnswers() {
  mockReads.summary.mockImplementation(async () => ({
    currency: 'usd', currencies: ['usd'],
    window: { from: '2026-11-21T00:00:00.000Z', to: '2026-12-21T00:00:00.000Z' }, compare: null,
    totals, compareTotals: null, changeCents: null, changePct: null,
    recurring: { mrrCents: 0, payingClients: 0, churned30d: 0, newClients30d: 0 },
    attentionCount: 0, heldFromNextSaleCents: null, generatedAt: '2026-12-21T00:00:00.000Z',
  }));
  mockReads.attention.mockImplementation(async () => ({ count: 0, items: [] }));
  mockReads.charges.mockImplementation(async () => ({ charges: [] }));
  mockReads.roster.mockImplementation(async () => ({ rosterClients: 0, joined30d: 0, team: { acquired30d: 0, churned30d: 0 } }));
  mockReads.connect.mockImplementation(async () => ({ state: 'active' }));
}

describe.each([
  ['on', true],
  ['off', false],
])('MONEY-FIRST-FOCUS-M Money reads on its first focus: coachTabsV2 %s', (_state, on) => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = on;
  });
  const moneyStack = () => (on ? ['CoachMoney'] : ['SettingsHome', 'CoachMoney']);
  const openMoney = (ref: NavigationContainerRefWithCurrent<ParamListBase>) =>
    act(async () => {
      if (on) ref.navigate('MoneyStack');
      else ref.navigate('SettingsStack', { screen: 'CoachMoney', initial: false });
    });
  const leave = (ref: NavigationContainerRefWithCurrent<ParamListBase>) =>
    act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
  /** Back to Money through its tab: the Money tab on, the Settings tab (Money open in it) off. */
  const tabBack = (ref: NavigationContainerRefWithCurrent<ParamListBase>) =>
    act(async () => { ref.navigate(on ? 'MoneyStack' : 'SettingsStack'); });

  it('p1: a focused mount reads each section exactly once (opening Money through its tab, or Settings off)', async () => {
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(moneyStackRoutes(ref, on)).toEqual(moneyStack());
    expect(counts()).toEqual(each(1));
    expect(moneySays(ON_THE_WAY)).toBe(true);
    await settle();
    expect(counts()).toEqual(each(1));
  });

  it('p1: a focused mount reads each section exactly once when the mount reads answer only after the first focus', async () => {
    const gate = deferred<void>();
    for (const f of Object.values(mockReads)) {
      const answer = f.getMockImplementation() as (...a: unknown[]) => Promise<unknown>;
      f.mockImplementationOnce(async (...a: unknown[]) => {
        await gate.promise;
        return answer(...a);
      });
    }
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(counts()).toEqual(each(1));
    await act(async () => { gate.resolve(); });
    await settle();
    expect(counts()).toEqual(each(1));
    expect(moneySays(ON_THE_WAY)).toBe(true);
  });

  it('p1: a failed payout alert tap that draws Money for the first time reads each section exactly once', async () => {
    const ref = await mountCoach();
    await leave(ref);
    await act(async () => { linkTap(TRANSFERS, 'n-p1'); });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(counts()).toEqual(each(1));
    await settle();
    expect(counts()).toEqual(each(1));
  });

  it('p3: on the head coach notice Money never reads again: not on a refocus, a return to the foreground or a payout alert tap', async () => {
    for (const f of Object.values(mockReads)) f.mockImplementation(subCoach);
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    expect(within(moneyPage()).getByTestId('money-head-coach')).toBeTruthy();
    expect(counts()).toEqual(each(1));

    await leave(ref);
    await tabBack(ref);
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(counts()).toEqual(each(1));

    await act(async () => { appGoes('background'); appGoes('active'); });
    await settle();
    expect(counts()).toEqual(each(1));

    await leave(ref);
    await act(async () => { linkTap(TRANSFERS, 'n-p3'); });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(within(moneyPage()).getByTestId('money-head-coach')).toBeTruthy();
    expect(counts()).toEqual(each(1));
  });

  it.each([
    ['a "New purchase" link', PURCHASE, 'CoachMoneyCharge'],
    ['a refund link', REFUNDS, 'CoachMoneyCharges'],
  ] as const)('p4: %s first, then the failed payout alert tapped later: Money reads each section exactly once at that tap and shows the payout as failed', async (_opener, openLink, openScreen) => {
    const ref = await mountCoach();
    await leave(ref);
    await act(async () => { linkTap(openLink, 'n-open'); });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe(openScreen);
    // On, Money is drawn beneath that screen and reads then; off, the Settings stack holds no Money yet.
    expect(moneyStackRoutes(ref, on)).toEqual(on ? ['CoachMoney', openScreen] : ['SettingsHome', openScreen]);
    expect(counts()).toEqual(each(on ? 1 : 0));

    mockReads.payouts.mockImplementation(async () => payout('failed'));
    await leave(ref);
    await act(async () => { linkTap(TRANSFERS, 'n-alert'); });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(counts()).toEqual(each(on ? 2 : 1));
    await settle();
    expect(counts()).toEqual(each(on ? 2 : 1));
    expect(spinning()).toBe(false);
    expect(moneySays(FAILED)).toBe(true);
    expect(moneySays(REASON)).toBe(true);
    expect(moneySays(ON_THE_WAY)).toBe(false);
  });

  it('p5: when only the payouts read fails after a tap, the payouts card keeps its rows and says they could not be refreshed, in the sentence the page already uses', async () => {
    everyOtherSectionAnswers();
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    const card = () => within(moneyPage()).getByTestId('money-payouts');
    expect(moneySays(ON_THE_WAY)).toBe(true);
    expect(within(card()).queryByTestId('money-payouts-stale')).toBeNull();

    mockReads.payouts.mockImplementation(() => Promise.reject(httpError(500, { code: 'STRIPE_UNAVAILABLE' })));
    await leave(ref);
    await act(async () => { linkTap(TRANSFERS, 'n-p5'); });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(counts()).toEqual(each(2));
    expect(spinning()).toBe(false);
    // The earlier rows stay, and the card says they are old. Nothing else on the page failed, so no other line says so.
    expect(within(card()).queryAllByText(ON_THE_WAY).length).toBeGreaterThan(0);
    expect(within(card()).getByTestId('money-payouts-stale').props.children).toMatch(STALE);
    expect(within(card()).queryByTestId('money-payouts-error')).toBeNull();
    expect(within(moneyPage()).queryByTestId('money-summary-stale')).toBeNull();
    expect(within(moneyPage()).queryByTestId('money-business-stale')).toBeNull();

    // The next open reads again; once the payouts answer, the line goes.
    mockReads.payouts.mockImplementation(async () => payout('failed'));
    await leave(ref);
    await tabBack(ref);
    await settle();
    expect(counts()).toEqual(each(3));
    expect(within(card()).queryByTestId('money-payouts-stale')).toBeNull();
    expect(moneySays(FAILED)).toBe(true);
    expect(moneySays(ON_THE_WAY)).toBe(false);
  });
});

describe('MONEY-FIRST-FOCUS-M head coach notice, coachTabsV2 on: Money drawn beneath a charge page', () => {
  it('p3: the first focus after a mount beneath a charge page reads nothing on the head coach notice', async () => {
    mockFlags.coachTabsV2 = true;
    for (const f of Object.values(mockReads)) f.mockImplementation(subCoach);
    const ref = await mountCoach();
    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    await act(async () => { linkTap(PURCHASE, 'n-open'); });
    await settle();
    expect(moneyStackRoutes(ref, true)).toEqual(['CoachMoney', 'CoachMoneyCharge']);
    expect(counts()).toEqual(each(1));

    await act(async () => { ref.navigate('ClientsStack', { screen: 'NotificationCenter' }); });
    await act(async () => { linkTap(TRANSFERS, 'n-alert'); });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(within(moneyPage()).getByTestId('money-head-coach')).toBeTruthy();
    expect(counts()).toEqual(each(1));
  });
});
