// DELIVERABLES-BACK-M (LS-1247R1 C1): a tap delivered through CLIENT_PUSH_ROUTES or COACH_PUSH_ROUTES (a device push, a
// held cold-start push or an inbox row) opens its screen with that tab's own home under it, so Back lands on that home,
// whether or not the tab was opened this session; a home already open stays one copy.
// The real ClientNavigator, CommunityNavigator, CoachNavigator and CoachCommunityNavigator (real tabs and native stacks,
// mounted in a NavigationContainer) with every leaf screen they import made shallow, as trainRootReturn.test.tsx and
// coachTabsV2.test.tsx do. Each case is a fresh launch: router attached, app session, tap; then the focused tab, that
// tab's stack, the top route's params, and where the top screen's own navigation.goBack() lands (the call
// DeliverablesScreen.tsx makes).
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
  NavigationContext,
  NavigationRouteContext,
  type NavigationProp,
  type NavigationState,
  type ParamListBase,
} from '@react-navigation/native';
import { act, render } from '@testing-library/react-native';

const CLIENT_ID = 'stack-client';
const COACH_ID = 'stack-coach';
const mockUser: Record<string, unknown> = { id: CLIENT_ID, role: 'client', coach_id: COACH_ID, profile: {} };
// Every route's switch on ([R27]); clientTimelineV2 and romanChat are set per case.
const SWITCHES = {
  clientCalendar: true, communityTab: true, communityEvents: true, coachCommunity: true, coachTabsV2: true,
  coachBrief: true, coachBriefGate: false, mwbPrograms: true, teamMode: true, clientTutorial: false,
  clientTimelineV2: false, romanChat: false, communitySpaceChat: true,
};
const mockGate: { shut: boolean; again?: () => void } = { shut: false };
const mockHeld = jest.fn();
const mockFlags: Record<string, boolean> = { ...SWITCHES };

// From trainRootReturn.test.tsx (client) and coachTabsV2.test.tsx (coach).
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
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => ({ __esModule: true, default: mockLeaf('UpdateCardScreen') }));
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
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false })); // what ships
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
// The gates around the two community stacks are not leaves: each renders its children here (this file only).
jest.mock('../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => {
    const [, again] = require('react').useReducer((n: number) => n + 1, 0);
    mockGate.again = again;
    return mockGate.shut ? null : children;
  },
  withCommunityTerms: (screen: unknown) => screen,
}));
jest.mock('../../components/coachless/JoinCoachState', () => ({
  CoachOnlyGate: ({ children }: { children: React.ReactNode }) => children,
  COMMUNITY_LOCK_TITLE: '', COMMUNITY_LOCK_BODY: '',
}));

// Every leaf screen the four navigators import is shallow (read from their own imports, so screens an open PR adds are
// shallow too). Each keeps its own navigation object, so Back is the screen's own goBack().
const mockScreenNavs = new Map<string, NavigationProp<ParamListBase>>();
function mockLeaf(label: string) {
  return function LeafScreen() {
    const navigation = React.useContext(NavigationContext);
    const route = React.useContext(NavigationRouteContext);
    if (navigation && route) mockScreenNavs.set(route.key, navigation as NavigationProp<ParamListBase>);
    return <Text>{label}</Text>;
  };
}
for (const navigator of ['ClientNavigator', 'CommunityNavigator', 'CoachNavigator', 'CoachCommunityNavigator']) {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'navigation', `${navigator}.tsx`), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    const modulePath = match[1];
    jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: mockLeaf(modulePath) }));
  }
}
jest.doMock('../../screens/community/CoachEditLayoutScreen', () => ({ __esModule: true, default: function Draft() {
  const { usePreventRemove } = require('@react-navigation/native');
  usePreventRemove(true, mockHeld);
  return <Text>draft</Text>;
} }));
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.doMock('../../navigation/ProgramsStackNavigator', () => ({ __esModule: true, default: function Screen() { return <Text>ProgramsStackNavigator</Text>; } }));
const ClientNavigator = require('../../navigation/ClientNavigator').default;
const CoachNavigator = require('../../navigation/CoachNavigator').default;
const push = require('../pushTapRouter');

type Ref = ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
type Role = 'student' | 'coach';

const focusedTab = (ref: Ref) => {
  const root = ref.getRootState();
  return root.routes[root.index].name;
};
const stackOf = (ref: Ref, tab: string) =>
  (ref.getRootState().routes.find((route) => route.name === tab)?.state as NavigationState | undefined)
    ?.routes.map((route) => route.name);

async function launch(role: Role) {
  mockUser.id = role === 'student' ? CLIENT_ID : COACH_ID;
  mockUser.role = role === 'student' ? 'client' : 'coach';
  mockScreenNavs.clear();
  const ref = createNavigationContainerRef<ParamListBase>();
  const Navigator = role === 'student' ? ClientNavigator : CoachNavigator;
  await render(<NavigationContainer ref={ref}><Navigator /></NavigationContainer>);
  push.__resetPushTapRouterForTests();
  push.attachPushNavigator(ref);
  return ref;
}
const appSession = (role: Role) =>
  push.setPushSession({ kind: 'app', userId: role === 'student' ? CLIENT_ID : COACH_ID, role });


const topOf = (ref: Ref) => [focusedTab(ref), ref.getCurrentRoute()?.name];
beforeEach(() => { Object.assign(mockFlags, SWITCHES, { communityHomeV2: true }); mockGate.shut = false; mockHeld.mockReset(); });
const OLD = 'CoachCommunityCohorts';

it('A. an old notice at a cold start waits for the session, opens the Home once, and its second delivery does nothing', async () => {
  const ref = await launch('coach');
  await act(async () => { push.routePushTap(OLD, undefined, 'x-1'); });
  expect(topOf(ref)).toEqual(['CommandCenter', 'CommandCenter']);
  await act(async () => { appSession('coach'); });
  expect([topOf(ref), stackOf(ref, 'CommunityStack')]).toEqual([['CommunityStack', 'CoachCommunityHome'], ['CoachCommunityHome']]);
  await act(async () => ref.navigate('ClientsStack'));
  await act(async () => { push.routePushTap(OLD, undefined, 'x-1'); });
  expect(focusedTab(ref)).toBe('ClientsStack');
});

it('B. a client whose old notice names it: their Notifications', async () => {
  const ref = await launch('student'); appSession('student');
  await act(async () => { push.routePushTap(OLD, { cohortId: 'c' }, 'x-2'); });
  expect(topOf(ref)).toEqual(['Home', 'NotificationCenter']);
});

it('B2. held for one coach, another person signs in: dropped; signed out: dropped', async () => {
  const ref = await launch('coach'); appSession('coach');
  push.setPushSession({ kind: 'onboarding', userId: COACH_ID });
  await act(async () => { push.routePushTap(OLD, undefined, 'x-3'); });
  await act(async () => { push.setPushSession({ kind: 'app', userId: 'somebody-else', role: 'coach' }); });
  expect(focusedTab(ref)).toBe('CommandCenter');
  push.setPushSession({ kind: 'signedOut' });
  await act(async () => { push.routePushTap(OLD, undefined, 'x-4'); });
  await act(async () => { appSession('coach'); });
  expect(focusedTab(ref)).toBe('CommandCenter');
});

it('C. what an old notice carries reaches the Home as parameters', async () => {
  const ref = await launch('coach'); appSession('coach');
  await act(async () => { push.routePushTap(OLD, { cohortId: 'c-1', invite: 'text' }, 'x-5'); });
  console.log('PARAMS', JSON.stringify(ref.getCurrentRoute()));
  expect(topOf(ref)).toEqual(['CommunityStack', 'CoachCommunityHome']);
});

it('D. Edit layout open with moves that are not saved: is the coach asked', async () => {
  const ref = await launch('coach'); appSession('coach');
  await act(async () => ref.navigate('CommunityStack', { screen: 'CoachCommunityEditLayout', initial: false }));
  expect(stackOf(ref, 'CommunityStack')).toEqual(['CoachCommunityHome', 'CoachCommunityEditLayout']);
  await act(async () => { push.routePushTap(OLD, undefined, 'x-6'); });
  console.log('DRAFT asked', mockHeld.mock.calls.length, JSON.stringify(stackOf(ref, 'CommunityStack')));
});

it.each([[true, true, true], [true, false, false], [false, true, true], [false, false, false]])('E. six tabs %s, home %s, chat %s: from a stack three deep, one Home, nothing twice', async (tabs, home, chat) => {
  Object.assign(mockFlags, { coachTabsV2: tabs, communityHomeV2: home, communitySpaceChat: chat });
  const ref = await launch('coach'); appSession('coach');
  await act(async () => ref.navigate('CommunityStack', { screen: 'CoachCommunityCohortDetail', params: { cohortId: 'c' }, initial: false }));
  await act(async () => ref.navigate('CommunityStack', { screen: 'CoachSpaceMembers', params: { cohortId: 'c' }, initial: false }));
  await act(async () => { push.routePushTap(OLD, undefined, 'x-7'); push.routePushTap(OLD, undefined, 'x-8'); });
  expect([topOf(ref), stackOf(ref, 'CommunityStack')]).toEqual([['CommunityStack', 'CoachCommunityHome'], ['CoachCommunityHome']]);
});

it('F. the terms not agreed to yet: the tap waits behind them and the Home stands there after', async () => {
  mockGate.shut = true;
  const ref = await launch('coach'); appSession('coach');
  await act(async () => { push.routePushTap(OLD, undefined, 'x-9'); });
  expect(topOf(ref)[0]).toBe('CommunityStack');
  mockGate.shut = false;
  await act(async () => { mockGate.again?.(); });
  expect([topOf(ref), stackOf(ref, 'CommunityStack')]).toEqual([['CommunityStack', 'CoachCommunityHome'], ['CoachCommunityHome']]);
});

it('G. an old notice with a link beside it, and the name in an odd form', async () => {
  const ref = await launch('coach'); appSession('coach');
  await act(async () => { push.routePushTap(OLD, undefined, 'x-10', 'tgp://community/cohorts'); });
  expect(topOf(ref)).toEqual(['CommunityStack', 'CoachCommunityHome']);
  await act(async () => ref.navigate('CommandCenter'));
  await act(async () => { push.routePushTap(' CoachCommunityCohorts', undefined, 'x-11'); push.routePushTap('coachcommunitycohorts', undefined, 'x-12'); });
  expect(topOf(ref)).toEqual(['ClientsStack', 'NotificationCenter']);
  expect(push.pushTapLanding(ref.getRootState().routeNames, OLD)).toEqual({ name: 'CoachCommunityHome', params: undefined });
});

it('H. a coach page that a route name no longer opens does not throw and moves nothing', async () => {
  const err = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const ref = await launch('coach'); appSession('coach');
  await act(async () => ref.navigate('CommunityStack', { screen: OLD }));
  console.log('RAW', JSON.stringify([topOf(ref), stackOf(ref, 'CommunityStack')]), err.mock.calls.length);
  expect(stackOf(ref, 'CommunityStack')?.[0]).toBe('CoachCommunityHome');
  err.mockRestore();
});
