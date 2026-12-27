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


describe('LS attack', () => {
  const on = (os: 'android' | 'ios') => Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
  const real = Platform.OS as 'ios';
  afterEach(() => { on(real); });
  const G = lightTokens.surface.forestBand;
  const MEAL = { date: '2026-12-27', slotId: 's-gone' };
  const plan = { package_id: 'p1', package_name: 'Strength Builder', description: 'Get strong.', price_cents: 9900, currency: 'usd', billing_cycle: 'monthly',
    trial_days: null, features: [], coach: { display_name: 'Sam', avatar_url: null, bio: null, verified: true } };
  const press = async (v: RenderResult, words: string) => { await fireEvent.press(v.getByText(words)); await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };

  it.each(['android', 'ios'] as const)('A Plan a meal on %s: failed, try again twice, then gone: every step green, never a white frame', async (os) => {
    on(os);
    const seen: unknown[] = [];
    mockAnswer = fails;
    const v = await render(app(PlanMealScreen as Page[1], true, MEAL));
    await shown(v, 'plan-meal-plan-error'); seen.push(band(v));
    await press(v, 'Try again'); await shown(v, 'plan-meal-plan-error'); seen.push(band(v));
    mockAnswer = never; await press(v, 'Try again'); seen.push(band(v), !!v.queryByTestId('plan-meal-plan-error'));
    expect(seen).toEqual([[G, true], [G, true], [G, true], expect.anything()]);
    console.info('A', os, JSON.stringify(seen));
  });

  it('B the untitled masthead: what a screen reader and a finger can meet', async () => {
    mockAnswer = fails;
    const v = await render(app(PlanMealScreen as Page[1], true, MEAL));
    await shown(v, 'plan-meal-plan-error');
    console.info('B headers', v.queryAllByRole('header').length, 'with hidden', v.queryAllByRole('header', { includeHiddenElements: true }).length, JSON.stringify(StyleSheet.flatten(v.getByTestId('plan-meal-masthead').props.style)));
    expect(v.queryAllByRole('header')).toHaveLength(0);
  });

  it('C the plan from a link on Android: failed (white), try again, shown (green), read again fails', async () => {
    on('android');
    mockAnswer = fails;
    const v = await render(app(PackageCheckoutScreen as Page[1], true, { shareToken: 'abc-123_DEF' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const seen: unknown[] = [band(v)];
    mockAnswer = async () => plan;
    await press(v, 'Try again');
    await shown(v, 'package-detail-one-to-one'); seen.push(band(v));
    await go('Home'); seen.push(band(v)); await go('Train'); seen.push(band(v)); await go('Page'); seen.push(band(v));
    await act(async () => { for (let i = 0; i < 6; i += 1) { ref.navigate('Home'); ref.navigate('Page'); } }); seen.push(band(v));
    expect(seen).toEqual([CREAM, [MAST, true], CREAM, [MAST, true], [MAST, true], [MAST, true]]);
  });

  it('D the pay page opened over the plan from a link on Android: one green, closed in one step back to the plan', async () => {
    on('android');
    mockAnswer = async () => plan;
    const v = await render(app(BrandedCheckoutWebViewScreen as Page[1], true, { checkoutUrl: 'https://checkout.stripe.com/c/pay' }));
    await shown(v, 'branded-checkout-header');
    const seen = [band(v)];
    await go('Asks'); seen.push(band(v)); await back(); seen.push(band(v));
    await act(async () => { fireEvent.press(v.getByTestId('branded-checkout-close')); fireEvent.press(v.getByTestId('branded-checkout-close')); });
    seen.push(band(v));
    expect(seen).toEqual([[forestPop.deep, true], [MAST, true], [forestPop.deep, true], [forestPop.deep, true]]);
  });

  it('E no inset (the offline band is up): no strip, and the green bar still starts at the top of its page', async () => {
    on('android'); top = 0;
    mockAnswer = async () => plan;
    const v = await render(app(PackageCheckoutScreen as Page[1], true, { shareToken: 'abc-123_DEF' }));
    await shown(v, 'package-detail-one-to-one');
    expect(v.queryByTestId('status-bar-band')).toBeNull();
    expect(StyleSheet.flatten(v.getByTestId('package-checkout-title').parent?.props.style)).toMatchObject({ marginTop: -layout.statusBarGap, paddingTop: layout.statusBarGap });
  });
});
