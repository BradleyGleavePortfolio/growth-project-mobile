// FIX-1088-3 (m#1088 fix round 3, LO-1088-3 B1): how Money reads again when it is opened again. The B-test
// (LO1088.r3.staleMoneyRoot.btest.test.tsx) proves a payout alert tap onto a Money page opened earlier reads its
// sections again; this file pins the rules around that read, each with coachTabsV2 on and off:
// - no second read on the first mount, and a re-render reads nothing new;
// - one read per focus: leaving Money reads nothing; its tab and Back from a charge page read once; Money brought up
//   again while it is in front reads nothing; a return to the foreground while Money is in front reads once;
// - a read that is still running is not sent again;
// - pull to refresh still reads every section;
// - a late older answer never overwrites a newer one;
// - what the coach sees while the read runs (the earlier rows under the refresh spinner) and when it fails.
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
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

const COACH_ID = 'fix-1088-3-coach';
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

const MONEY = 'tgp://coach/money';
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
const down = () => Promise.reject(new Error('FIX-1088-3 test: this section does not answer'));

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

describe.each([
  ['on', true],
  ['off', false],
])('FIX-1088-3 Money reads again when opened again: coachTabsV2 %s', (_state, on) => {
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

  it('no second read on the first mount: opening Money reads each section once, and a re-render (a new period) reads only that period\'s summary', async () => {
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(moneyStackRoutes(ref, on)).toEqual(moneyStack());
    expect(counts()).toEqual(each(1));
    expect(moneySays(ON_THE_WAY)).toBe(true);

    await act(async () => { fireEvent.press(within(moneyPage()).getByTestId('money-range-90d')); });
    await settle();
    expect(counts()).toEqual({ ...each(1), summary: 2 });
    expect(mockRefetchAi).not.toHaveBeenCalled();
  });

  it('one read per focus: leaving reads nothing; its tab reads each section once; Money brought up again while in front reads nothing; Back from a charge page reads once', async () => {
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    expect(counts()).toEqual(each(1));

    await leave(ref);
    await settle();
    expect(counts()).toEqual(each(1));

    await tabBack(ref);
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(moneyStackRoutes(ref, on)).toEqual(moneyStack());
    expect(counts()).toEqual(each(2));

    // Unchanged focus: Money is already in front.
    await tabBack(ref);
    await settle();
    expect(counts()).toEqual(each(2));

    // A charge page over Money, then Back.
    await act(async () => {
      ref.navigate(on ? 'MoneyStack' : 'SettingsStack', { screen: 'CoachMoneyCharge', params: { chargeId: CHARGE_ID } });
    });
    await settle();
    expect(moneyStackRoutes(ref, on)).toEqual([...moneyStack(), 'CoachMoneyCharge']);
    expect(counts()).toEqual(each(2));
    await act(async () => { ref.goBack(); });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(counts()).toEqual(each(3));
  });

  it('a return to the foreground while Money is in front reads it once (a push tapped with the app in the background); not while another screen is in front', async () => {
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    await act(async () => { appGoes('background'); appGoes('active'); });
    await settle();
    expect(counts()).toEqual(each(2));
    // The payout notice push tapped as the app comes back: Money is already in front, so no further read.
    await act(async () => { push.routePushTap('NotificationCenter', undefined, 'n-fg', MONEY); });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(counts()).toEqual(each(2));

    await leave(ref);
    await act(async () => { appGoes('background'); appGoes('active'); });
    await settle();
    expect(counts()).toEqual(each(2));
  });

  it('while the read runs the coach sees the earlier rows under the refresh spinner; once it answers, the failed payout and its reason', async () => {
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    expect(spinning()).toBe(false);
    await leave(ref);

    const later = deferred<ReturnType<typeof payout>>();
    mockReads.payouts.mockImplementationOnce(() => later.promise);
    await act(async () => { push.routePushTap('NotificationCenter', undefined, 'n-1', 'tgp://coach/billing/transfers'); });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
    expect(counts()).toEqual(each(2));
    expect(spinning()).toBe(true);
    expect(moneySays(ON_THE_WAY)).toBe(true);
    expect(moneySays(FAILED)).toBe(false);

    await act(async () => { later.resolve(payout('failed')); });
    await settle();
    expect(spinning()).toBe(false);
    expect(moneySays(FAILED)).toBe(true);
    expect(moneySays(REASON)).toBe(true);
    expect(moneySays(ON_THE_WAY)).toBe(false);
  });

  it('a read that fails keeps the earlier rows and ends the spinner; the next open reads again', async () => {
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    await leave(ref);

    mockReads.payouts.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true })));
    await tabBack(ref);
    await settle();
    expect(counts()).toEqual(each(2));
    expect(spinning()).toBe(false);
    expect(moneySays(ON_THE_WAY)).toBe(true);

    mockReads.payouts.mockImplementation(async () => payout('failed'));
    await leave(ref);
    await tabBack(ref);
    await settle();
    expect(counts()).toEqual(each(3));
    expect(moneySays(FAILED)).toBe(true);
    expect(moneySays(ON_THE_WAY)).toBe(false);
  });

  it('a read that is still running is not sent again: not the mount read, and not an earlier open\'s read', async () => {
    const mountRead = deferred<ReturnType<typeof payout>>();
    mockReads.payouts.mockImplementationOnce(() => mountRead.promise);
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    expect(counts()).toEqual(each(1));

    // Back while the mount's payouts read still runs: the sections that answered read again, payouts does not.
    await leave(ref);
    await tabBack(ref);
    await settle();
    expect(counts()).toEqual({ ...each(2), payouts: 1 });
    await act(async () => { mountRead.resolve(payout('in_transit')); });
    await settle();
    expect(moneySays(ON_THE_WAY)).toBe(true);

    // An open's read still running: leaving and coming back again sends nothing.
    const openRead = deferred<ReturnType<typeof payout>>();
    mockReads.payouts.mockImplementationOnce(() => openRead.promise);
    await leave(ref);
    await tabBack(ref);
    await settle();
    expect(counts()).toEqual({ ...each(3), payouts: 2 });
    expect(spinning()).toBe(true);
    await leave(ref);
    await tabBack(ref);
    await settle();
    expect(counts()).toEqual({ ...each(3), payouts: 2 });
    await act(async () => { openRead.resolve(payout('failed')); });
    await settle();
    expect(spinning()).toBe(false);
    expect(moneySays(FAILED)).toBe(true);

    await leave(ref);
    await tabBack(ref);
    await settle();
    expect(counts()).toEqual({ ...each(4), payouts: 3 });
  });

  it('pull to refresh still reads every section and the AI pool, as before', async () => {
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    expect(counts()).toEqual(each(1));
    mockReads.payouts.mockImplementation(async () => payout('failed'));
    await act(async () => { await moneyPage().props.refreshControl.props.onRefresh(); });
    await settle();
    expect(counts()).toEqual(each(2));
    expect(mockRefetchAi).toHaveBeenCalledTimes(1);
    expect(moneySays(FAILED)).toBe(true);
    expect(spinning()).toBe(false);
  });

  it('a late older answer never overwrites a newer one: the mount read answering after a pull\'s read', async () => {
    const mountRead = deferred<ReturnType<typeof payout>>();
    mockReads.payouts.mockImplementationOnce(() => mountRead.promise);
    const ref = await mountCoach();
    await openMoney(ref);
    await settle();
    mockReads.payouts.mockImplementation(async () => payout('failed'));
    await act(async () => { await moneyPage().props.refreshControl.props.onRefresh(); });
    await settle();
    expect(moneySays(FAILED)).toBe(true);

    await act(async () => { mountRead.resolve(payout('in_transit')); });
    await settle();
    expect(moneySays(FAILED)).toBe(true);
    expect(moneySays(REASON)).toBe(true);
    expect(moneySays(ON_THE_WAY)).toBe(false);
    expect(ref.getCurrentRoute()?.name).toBe('CoachMoney');
  });
});
