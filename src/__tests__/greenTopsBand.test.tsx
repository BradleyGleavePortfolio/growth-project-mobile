/**
 * YOU-TOP-BAND-M: every page whose top is green runs that green up to the edge of the phone. The app's one strip behind
 * the clock (StatusBarBand) takes the page's own top while the page is in front, with a light clock, in every state it
 * has; a page opened over it, another tab and the first page after sign-out get their own strip again.
 * The real pages in the real tab bar and stack under a 47 pt notch, as clientFileStyleC150 draws the client file. Only
 * the server's answers are stood in, never the focus hook.
 */
import React from 'react';
import { Platform, StatusBar, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { ForestStatusBar, STATUS_BAR_BONE, StatusBarBand } from '../components/StatusBarBand';
import { queryClient } from '../services/queryClient';
import { forestPop, layout, lightTokens } from '../theme/tokens';

jest.mock('../config/featureFlags', () => ({ featureFlags: new Proxy({}, { get: (_t, k: string) => ['coachHomeV11', 'coachTabsV2', 'communitySpaceChat'].includes(k) }) }));
jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, `icons-${style}`) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, MaterialCommunityIcons: () => null, Feather: () => null }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }), isEffectivelyOnline: () => true }));
let mockCoachless = false;
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', name: 'Jordan Lee', email: 'jordan@example.test', role: 'student', coach_id: mockCoachless ? null : 'c1' }) }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => mockCoachless }));
jest.mock('../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, status: 'active', confirmedActive: true }) }));
const mockSeen: string[] = []; // the clock's colour and the sheet, in the order they come
jest.mock('../components/coachless/CoachCodeSheet', () => ({ onClose }: { onClose: () => void }) => {
  const R = jest.requireActual('react');
  R.useState(() => mockSeen.push('the sheet'));
  return R.createElement(jest.requireActual('react-native').Text, { onPress: onClose }, 'the code sheet');
});

// Every read of every page gives this one answer: none yet, a failure, or what its page's row below says.
let mockAnswer: (page: string) => Promise<unknown> = async () => undefined;
// Function declarations: hoisted with their bodies, so the factories below can use them.
function mockRead(page: string) { return () => mockAnswer(page); }
function mockData(page: string) { return async () => ({ data: await mockAnswer(page) }); }
jest.mock('../services/api', () => ({ __esModule: true, default: { get: mockData('api') }, checkInsApi: { list: mockData('list') }, workoutApi: { getAll: mockData('list') }, coachApi: { getUnreadCounts: mockData('counts') } }));
jest.mock('../lib/packagePayment', () => ({ ...jest.requireActual('../lib/packagePayment'), listClientPlans: mockRead('list') }));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: mockRead('list') } }));
jest.mock('../api/schedulingApi', () => ({ ...jest.requireActual('../api/schedulingApi'), schedulingApi: { listMyCoaches: mockRead('list'), listMySessions: mockRead('list'), listSessionTypes: mockRead('list') } }));
jest.mock('../services/timelineApi', () => ({ fetchTimeline: mockRead('timeline') }));
jest.mock('../api/coachBriefApi', () => ({ coachBriefApi: { today: mockRead('brief'), markRead: jest.fn(async () => undefined) }, CoachBriefApiError: class extends Error {} }));
jest.mock('../services/commandCenterApi', () => ({ ...jest.requireActual('../services/commandCenterApi'), __USING_MOCK_DATA: false }));
jest.mock('../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../hooks/usePendingAiDrafts', () => ({ usePendingAiDrafts: () => ({ data: { drafts: [] }, refetch: jest.fn() }) }));
jest.mock('../screens/coach/command-center/CoachHomeCards', () => () => null);
jest.mock('../screens/coach/command-center/WinStreaksScreen', () => () => null);
jest.mock('../components/community/space-chat/spaceChatOutbox', () => ({ startSpaceOutbox: jest.fn() }));
jest.mock('react-native-webview', () => ({ __esModule: true, default: () => null }));
jest.mock('@stripe/stripe-react-native', () => ({ initStripe: jest.fn(), initPaymentSheet: jest.fn(), presentPaymentSheet: jest.fn() }));
jest.mock('../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  const read = (key: string) => () => useQuery({ queryKey: ['community', key], retry: false, queryFn: () => mockAnswer(key) });
  return { useCommunityMe: read('me'), useCommunityCohorts: read('cohorts'), useCommunityWorkspace: () => ({ data: { name: 'The club' } }), communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] } };
});

import YouScreen from '../screens/client/YouScreen';
import CalendarWeekScreen from '../screens/client/calendar/CalendarWeekScreen';
import TimelinePage from '../screens/client/timeline/TimelinePage';
import CommandCenterScreen from '../screens/coach/command-center/CommandCenterScreen';
import CoachBriefLightScreen from '../screens/coach/brief/CoachBriefLightScreen';
import CommunityHomeScreen from '../screens/community/CommunityHomeScreen';
import PlanMealScreen from '../screens/client/mealplan/PlanMealScreen';
import BrandedCheckoutWebViewScreen from '../screens/client/BrandedCheckoutWebViewScreen';
import PackageCheckoutScreen from '../screens/client/PackageCheckoutScreen';

const EMPTY: Record<string, unknown> = {
  api: { id: 'c1', name: 'Sam Rivera', roster_size: 0, active_today: 0, open_alerts: 0, win_streak_count: 0, unread_messages: 0, pending_actions: 0 },
  list: [], counts: { total: 0, by_client: {} },
  timeline: { events: [], nextCursor: null, total: 0 },
  brief: { id: 'b1', brief_date: '2026-12-23', status: 'generated', summary: { narrative: 'Good morning, Jordan. A quiet night.', action_items: [] } },
  me: { feature_flag_state: 'enabled', workspace_id: 'w1', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } },
  cohorts: { feature_flag_state: 'enabled', cohorts: [], locked: [] },
};
const never = () => new Promise<unknown>(() => undefined);
const fails = async () => { throw new Error('no answer'); };
const loaded = async (page: string) => EMPTY[page];

const MAST = lightTokens.surface.masthead;
/** The page, the green of its top, and what each state draws (the proof that the state is the one on show). */
type Page = [string, React.ComponentType<never>, string, { loading: string; failed: string; loaded: string }];
const PAGES: Page[] = [
  ['You', YouScreen, MAST, { loading: 'you-coach-loading', failed: 'you-coach-error', loaded: 'you-coach' }],
  ['Calendar', CalendarWeekScreen, MAST, { loading: 'week-loading', failed: 'week-error', loaded: 'week-empty' }],
  ['Timeline', TimelinePage, MAST, { loading: 'timeline-loading', failed: 'timeline-error', loaded: 'timeline-log-weight' }],
  ['coach Home', CommandCenterScreen, forestPop.deep, { loading: 'home-loading', failed: 'home-retry', loaded: 'home-hero-zero' }],
  ["the coach's brief", CoachBriefLightScreen, '#162119', /* its field, right under the clock */ { loading: 'brief-dots', failed: 'brief-row-retry', loaded: 'brief-para-1' }],
  ['Community home', CommunityHomeScreen, forestPop.deep, { loading: 'community-home-loading', failed: 'community-home-error', loaded: 'community-home-list' }],
];

const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const ref = createNavigationContainerRef<Record<string, object | undefined>>();
let top = 47;
const Cream = () => <Text>a page that asks for nothing</Text>;
const Green = () => <ForestStatusBar />;
const app = (Page: Page[1], signedIn = true, params?: object) => (
  <QueryClientProvider client={queryClient}>
    <SafeAreaInsetsContext.Provider value={{ top, bottom: 34, left: 0, right: 0 }}>
      <NavigationContainer ref={ref}>
        {signedIn ? (
          <Tabs.Navigator screenOptions={{ headerShown: false }}>
            <Tabs.Screen name="Page">
              {() => (
                <Stack.Navigator screenOptions={{ headerShown: false }}>
                  <Stack.Screen name="Main" component={Page as React.ComponentType} initialParams={params} />
                  <Stack.Screen name="ProfileMain" component={Cream} />
                  <Stack.Screen name="Asks" component={Green} />
                </Stack.Navigator>
              )}
            </Tabs.Screen>
            <Tabs.Screen name="Home" component={Cream} />
            <Tabs.Screen name="Train" component={Green} />
          </Tabs.Navigator>
        ) : (
          <Stack.Navigator><Stack.Screen name="First" component={Cream} /></Stack.Navigator>
        )}
      </NavigationContainer>
      <StatusBarBand />
    </SafeAreaInsetsContext.Provider>
  </QueryClientProvider>
);
/** The strip's colour, and whether the clock and icons are light. */
const band = (v: RenderResult) =>
  [StyleSheet.flatten(v.getByTestId('status-bar-band').props.style).backgroundColor, !!v.queryByText('icons-light')];
const CREAM = [STATUS_BAR_BONE, false];
const go = (name: string) => act(async () => { ref.navigate(name); });
const back = () => act(async () => { ref.goBack(); });
const shown = (v: RenderResult, id: string) => v.findByTestId(id, { includeHiddenElements: true });

beforeEach(() => {
  queryClient.clear();
  queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
  mockCoachless = false;
  mockAnswer = loaded;
  top = 47;
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { queryClient.clear(); jest.restoreAllMocks(); });

describe.each(PAGES)('%s', (_name, Page, green, states) => {
  it.each([['loading', never], ['failed', fails], ['loaded', loaded]] as const)('%s: the strip is the green of its top and the clock is light', async (state, answer) => {
    mockAnswer = answer;
    const v = await render(app(Page));
    expect(await shown(v, states[state])).toBeTruthy();
    expect(band(v)).toEqual([green, true]);
  });

  it('a page over it, Home and Train have their own strip; back on it the strip is its green again', async () => {
    const v = await render(app(Page));
    await shown(v, states.loaded);
    const seen: Record<string, unknown> = {};
    await go('ProfileMain');
    seen.over = band(v);
    await go('Home');
    seen.home = band(v);
    await go('Page'); // the page opened over it is still there
    seen.stillOver = band(v);
    await back();
    seen.back = band(v);
    await go('Train');
    seen.train = band(v);
    await go('Page');
    seen.again = band(v);
    await act(async () => { for (let i = 0; i < 5; i += 1) { ref.navigate('Home'); ref.navigate('Page'); } }); // five fast switches
    seen.fast = band(v);
    await go('Home');
    seen.left = band(v);
    expect(seen).toEqual({
      over: CREAM, home: CREAM, stillOver: CREAM, back: [green, true], train: [MAST, true], again: [green, true], fast: [green, true], left: CREAM,
    });
  });

  it('signed out from it: cream on the first page', async () => {
    const v = await render(app(Page));
    await shown(v, states.loaded);
    expect(band(v)).toEqual([green, true]);
    await v.rerender(app(Page, false));
    expect(band(v)).toEqual(CREAM);
  });

  it('a phone with no inset draws no strip', async () => {
    top = 0;
    const v = await render(app(Page));
    await shown(v, states.loaded);
    expect(v.queryByTestId('status-bar-band')).toBeNull();
  });
});

describe('You', () => {
  it('without a coach, and with the sheet for a coach code open, the strip stays green', async () => {
    mockCoachless = true;
    const v = await render(app(YouScreen));
    await fireEvent.press(await v.findByTestId('you-enter-code'));
    expect(v.getByText('the code sheet')).toBeTruthy();
    expect(band(v)).toEqual([MAST, true]);
  });

  it.each([
    ['android', ['dark-content', 'the sheet', 'light-content']], // it fills the page and keeps the clock it opened with
    ['ios', ['the sheet']], // it leaves the top free: the clock stays as it is
  ] as const)('the sheet for a coach code on %s: the clock can be read on it, and is light again after it', async (os, order) => {
    const real = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
    jest.spyOn(StatusBar, 'setBarStyle').mockImplementation((s) => { mockSeen.push(s); });
    mockSeen.length = 0;
    mockCoachless = true;
    const v = await render(app(YouScreen));
    await fireEvent.press(await v.findByTestId('you-enter-code'));
    await fireEvent.press(v.getByText('the code sheet'));
    expect(v.queryByText('the code sheet')).toBeNull();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: real });
    expect(mockSeen).toEqual(order);
  });

  it('Edit opens Profile with its own strip, and Back is green again', async () => {
    const v = await render(app(YouScreen));
    await fireEvent.press(await v.findByTestId('you-edit'));
    expect([ref.getCurrentRoute()?.name, band(v)]).toEqual(['ProfileMain', CREAM]);
    await back();
    expect(band(v)).toEqual([MAST, true]);
  });

  it('pulled down, green stands above the top: hidden from the screen reader, and it takes no touch', async () => {
    const v = await render(app(YouScreen));
    const piece = await v.findByTestId('you-masthead-bleed', { includeHiddenElements: true });
    const style = StyleSheet.flatten(piece.props.style);
    expect(style).toMatchObject({ position: 'absolute', left: 0, right: 0, backgroundColor: MAST });
    expect(style.top).toBe(-style.height);
    expect(style.height).toBeGreaterThanOrEqual(400);
    expect(piece.props).toMatchObject({ pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
  });
});

it('Calendar without a coach, and Timeline with days on it: the same strip', async () => {
  mockCoachless = true;
  const week = await render(app(CalendarWeekScreen));
  await shown(week, 'week-empty');
  expect(band(week)).toEqual([MAST, true]);
  await week.unmount();
  mockAnswer = async () => ({ ...(EMPTY.timeline as object), events: [{ id: 'e1', lane: 'win', eventType: 'checkin_streak_milestone', at: '2026-12-01T12:00:00Z', title: '7 days in a row', metadata: {} }] });
  const line = await render(app(TimelinePage));
  await line.findByText('7 days in a row');
  expect(band(line)).toEqual([MAST, true]);
});

it("coach Home's own lists behind its rows keep the cream strip, and Home is green again after them", async () => {
  mockAnswer = async (page) => (page === 'api' ? { ...(EMPTY.api as object), roster_size: 3, active_today: 1 } : EMPTY[page]);
  const v = await render(app(CommandCenterScreen));
  await fireEvent.press(await v.findByTestId('home-row-streaks'));
  expect(band(v)).toEqual(CREAM);
  await fireEvent.press(v.getByTestId('command-center-tab-overview'));
  expect(band(v)).toEqual([forestPop.deep, true]);
});

/**
 * WHITE-REPAIRS-M: three pages of a client with a green top that left the strip white on Android. The checkouts are pages
 * of their own there, from the top edge down; on an iPhone they are sheets that start under the clock, so they ask for
 * nothing.
 */
describe('Plan a meal and the two checkouts', () => {
  const PLAN_GREEN = lightTokens.surface.forestBand;
  const on = (os: 'android' | 'ios') => Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
  const real = Platform.OS as 'ios';
  afterEach(() => { on(real); });
  const MEAL = { date: '2026-12-27', slotId: 's-gone' };
  const PAY = { checkoutUrl: 'https://checkout.stripe.com/c/pay', packageName: 'Strength Builder' };
  const LINK = { shareToken: 'abc-123_DEF' };
  const plan = { package_id: 'p1', package_name: 'Strength Builder', description: 'Get strong.', price_cents: 9900, currency: 'usd', billing_cycle: 'monthly',
    trial_days: null, features: [], coach: { display_name: 'Sam', avatar_url: null, bio: null, verified: true } }; // as the server sends it
  const sells = async () => plan;

  it.each([
    ['Plan a meal while it loads', PlanMealScreen, MEAL, never, 'plan-meal-masthead', PLAN_GREEN],
    ['Plan a meal that did not load', PlanMealScreen, MEAL, fails, 'plan-meal-plan-error', PLAN_GREEN],
    ['Plan a meal that left the plan', PlanMealScreen, MEAL, async () => ({ date: MEAL.date, assignments: [], changes_today: [] }), 'plan-meal-gone', PLAN_GREEN],
    ['the pay page', BrandedCheckoutWebViewScreen, PAY, loaded, 'branded-checkout-header', forestPop.deep],
    ['the pay page that could not start', BrandedCheckoutWebViewScreen, {}, loaded, 'branded-checkout-error', forestPop.deep],
    ["a coach's plan from a link", PackageCheckoutScreen, LINK, sells, 'package-detail-one-to-one', MAST],
  ] as const)('%s on Android: the strip is the green of its top, and the page after it has its own again', async (_name, Page, params, answer, state, green) => {
    on('android');
    mockAnswer = answer;
    const v = await render(app(Page as Page[1], true, params));
    expect(await shown(v, state)).toBeTruthy();
    const seen: Record<string, unknown> = { open: band(v) };
    await go('ProfileMain');
    seen.over = band(v);
    await back();
    seen.back = band(v);
    await go('Home');
    seen.left = band(v);
    await go('Page');
    seen.again = band(v);
    await v.rerender(app(Page as Page[1], false));
    seen.closed = band(v);
    expect(seen).toEqual({ open: [green, true], over: CREAM, back: [green, true], left: CREAM, again: [green, true], closed: CREAM });
  });

  it("the strip has the colour of the pay page's own bar, and of the bar over a coach's plan, which reaches up to it", async () => {
    on('android');
    const pay = await render(app(BrandedCheckoutWebViewScreen as Page[1], true, PAY));
    expect(StyleSheet.flatten((await shown(pay, 'branded-checkout-header')).props.style).backgroundColor).toBe(band(pay)[0]);
    await pay.unmount();
    mockAnswer = sells;
    const link = await render(app(PackageCheckoutScreen as Page[1], true, LINK));
    await shown(link, 'package-detail-one-to-one');
    const bar = StyleSheet.flatten(link.getByTestId('package-checkout-title').parent?.props.style);
    expect(bar).toMatchObject({ backgroundColor: band(link)[0], marginTop: -layout.statusBarGap, paddingTop: layout.statusBarGap });
  });

  it.each([
    ['loads', never, 'package-checkout-title'],
    ['did not load', fails, 'package-checkout-title'],
  ] as const)("a coach's plan from a link that %s has a white bar and keeps the white strip", async (_name, answer, state) => {
    on('android');
    mockAnswer = answer;
    const v = await render(app(PackageCheckoutScreen as Page[1], true, LINK));
    await shown(v, state);
    await act(async () => undefined);
    expect(StyleSheet.flatten(v.getByTestId(state).parent?.props.style).backgroundColor).toBeUndefined();
    expect(band(v)).toEqual(CREAM);
  });

  it.each([
    ['the pay page', BrandedCheckoutWebViewScreen, PAY, 'branded-checkout-header'],
    ["a coach's plan from a link", PackageCheckoutScreen, LINK, 'package-detail-one-to-one'],
  ] as const)('%s on an iPhone leaves the strip of the page behind it alone', async (_name, Page, params, state) => {
    on('ios');
    mockAnswer = sells;
    const v = await render(app(Page as Page[1], true, params));
    expect(await shown(v, state)).toBeTruthy();
    expect(band(v)).toEqual(CREAM);
  });
});
