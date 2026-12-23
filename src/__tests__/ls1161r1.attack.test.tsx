/**
 * LS attack on growth-project-mobile#1161: make the strip behind the clock lie. The real pages, the real navigators, the
 * real StatusBar of React Native (its own stack of wishes) and the app's two StatusBars, so `clock` is what the phone was
 * told last. Strip and clock must always be those of the page in front.
 */
import React from 'react';
import { AppState, NativeModules, Platform, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { CommonActions, NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { ForestStatusBar, STATUS_BAR_BONE, StatusBarBand } from '../components/StatusBarBand';
import { queryClient } from '../services/queryClient';
import { forestPop, lightTokens } from '../theme/tokens';

jest.mock('../config/featureFlags', () => ({ featureFlags: new Proxy({}, { get: (_t, k: string) => ['coachHomeV11', 'coachTabsV2', 'communitySpaceChat'].includes(k) }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, MaterialCommunityIcons: () => null, Feather: () => null }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }), isEffectivelyOnline: () => true }));
let mockCoachless = false;
let mockAccess: { entitlementActive: boolean; status: string; confirmedActive: boolean } = { entitlementActive: true, status: 'active', confirmedActive: true };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', name: 'Jordan Lee', email: 'jordan@example.test', role: 'student', coach_id: mockCoachless ? null : 'c1' }) }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => mockCoachless }));
jest.mock('../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ ...mockAccess, refreshEntitlement: async () => undefined, openPlans: () => undefined, messageCoach: () => undefined }) }));
function mockAnswer(page: string) {
  const EMPTY: Record<string, unknown> = {
    api: { id: 'c1', name: 'Sam Rivera', roster_size: 0, active_today: 0, open_alerts: 0, win_streak_count: 0, unread_messages: 0, pending_actions: 0 },
    list: [], counts: { total: 0, by_client: {} }, timeline: { events: [], nextCursor: null, total: 0 },
    brief: { id: 'b1', brief_date: '2026-12-23', status: 'generated', summary: { narrative: 'Good morning, Jordan. A quiet night.', action_items: [] } },
    me: { feature_flag_state: 'enabled', workspace_id: 'w1', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } },
    cohorts: { feature_flag_state: 'enabled', cohorts: [], locked: [] },
  };
  return EMPTY[page];
}
function mockRead(page: string) { return async () => mockAnswer(page); }
function mockData(page: string) { return async () => ({ data: mockAnswer(page) }); }
const mockLocked = { enabled: true, state: 'locked', purchase_id: 'p1', amount_cents: 15000, currency: 'usd', failed_at: '2026-10-01T15:00:00.000Z', lockout_at: '2026-10-11T15:00:00.000Z', locked_at: '2026-10-11T15:07:00.000Z', day: 10, coach_name: 'Avery', card_last4: '4242', card_brand: 'visa' };
const mockCoach = { id: 'c1', name: 'Sam Rivera', photo_url: null, business_name: null, bio: null };
const mockPackage = { id: 'k1', name: 'Coaching', amount_cents: 15000, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1, recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false };
let mockLock = false;
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string) => (String(url).includes('dunning') ? { data: mockLock ? mockLocked : { ...mockLocked, enabled: false, state: 'none' } } : { data: mockAnswer('api') }),
    post: async (url: string) => (String(url).endsWith('/check') ? { data: { valid: true, coach: mockCoach } } : { data: {
      status: 'checkout_required', already_attached: false, coach: mockCoach, next: { featured_package: null, packages_available: 1 }, grant: null,
      join: { status: 'checkout_required', grant_mode: 'none', package: mockPackage, coach: { id: 'c1', first_name: 'Sam' }, code: 'TGP-ABCDEFG' },
    } }),
  },
  authApi: {}, checkInsApi: { list: mockData('list') }, workoutApi: { getAll: mockData('list') }, coachApi: { getUnreadCounts: mockData('counts') },
}));
jest.mock('../lib/packagePayment', () => ({ ...jest.requireActual('../lib/packagePayment'), listClientPlans: mockRead('list') }));
jest.mock('../lib/coachSharingNotice', () => ({ ...jest.requireActual('../lib/coachSharingNotice'), useCoachSharingNotice: () => null }));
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
jest.mock('../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  const read = (key: string) => () => useQuery({ queryKey: ['community', key], retry: false, queryFn: async () => mockAnswer(key) });
  return { useCommunityMe: read('me'), useCommunityCohorts: read('cohorts'), useCommunityWorkspace: () => ({ data: { name: 'The club' } }), communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] } };
});

import YouScreen from '../screens/client/YouScreen';
import CalendarWeekScreen from '../screens/client/calendar/CalendarWeekScreen';
import TimelinePage from '../screens/client/timeline/TimelinePage';
import CommandCenterScreen from '../screens/coach/command-center/CommandCenterScreen';
import CoachBriefLightScreen from '../screens/coach/brief/CoachBriefLightScreen';
import CommunityHomeScreen from '../screens/community/CommunityHomeScreen';
import JoinPackageHost from '../components/join/JoinPackageHost';
import { DunningLockoutProvider } from '../entitlements/dunning/DunningLockoutProvider';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';

const MAST = lightTokens.surface.masthead;
const PAGES: Record<string, [React.ComponentType<never>, string]> = {
  You: [YouScreen, MAST], Calendar: [CalendarWeekScreen, MAST], Timeline: [TimelinePage, MAST],
  CoachHome: [CommandCenterScreen, forestPop.deep], Brief: [CoachBriefLightScreen, '#162119'], Community: [CommunityHomeScreen, forestPop.deep],
};
const NAMES = Object.keys(PAGES);
const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const ref = createNavigationContainerRef<Record<string, object | undefined>>();
const Cream = () => <Text>a page that asks for nothing</Text>;
const Asks = () => <ForestStatusBar />;
const mine = (name: string) => {
  const Page = PAGES[name][0] as React.ComponentType;
  return function PageStack() {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name={`${name}Page`} component={Page} />
        <Stack.Screen name={`${name}Cream`} component={Cream} />
        <Stack.Screen name={`${name}Asks`} component={Asks} />
        <Stack.Screen name={`${name}Slip`} component={Cream} options={{ presentation: 'modal' }} />
      </Stack.Navigator>
    );
  };
};
const STACKS = Object.fromEntries(NAMES.map((n) => [n, mine(n)]));
const routeListeners = new Set<() => void>();
const none = () => undefined;
function App({ signedIn = true, only = NAMES, lockable = false }: { signedIn?: boolean; only?: string[]; lockable?: boolean }) {
  const tabs = (
    <Tabs.Navigator screenOptions={{ headerShown: false }}>
      {only.map((n) => <Tabs.Screen key={n} name={n} component={STACKS[n]} />)}
      <Tabs.Screen name="Home" component={Cream} />
      <Tabs.Screen name="Train" component={Asks} />
    </Tabs.Navigator>
  );
  return (
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <NavigationContainer ref={ref} onStateChange={() => routeListeners.forEach((l) => l())}>
          {!signedIn ? <Stack.Navigator><Stack.Screen name="First" component={Cream} /></Stack.Navigator> : lockable ? (
            <DunningLockoutProvider
              enabled onMessageCoach={none} onOpenDataExport={none} onOpenDeleteAccount={none} onSignOut={none} onOpenUpdateCard={none}
              getCurrentRouteName={() => (ref.isReady() ? ref.getCurrentRoute()?.name : undefined)}
              subscribeToRouteChanges={(l) => { routeListeners.add(l); return () => { routeListeners.delete(l); }; }}
            >{tabs}</DunningLockoutProvider>
          ) : <>{tabs}<JoinPackageHost /></>}
        </NavigationContainer>
      </QueryClientProvider>
      <StatusBarBand />
    </SafeAreaInsetsContext.Provider>
  );
}

type Node = { props?: Record<string, unknown>; children?: (Node | string)[] | null };
const find = (t: Node, is: (n: Node) => boolean): Node | null => (is(t) ? t : (t.children ?? []).reduce<Node | null>((f, c) => f ?? (typeof c === 'string' ? null : find(c, is)), null));
let clock = 'dark-content';
const settle = () => act(async () => { for (let i = 0; i < 3; i += 1) await new Promise((r) => { setImmediate(r); }); });
/** The strip's colour and the clock the phone was told last. */
const seen = (v: RenderResult) => [StyleSheet.flatten(v.getByTestId('status-bar-band', { includeHiddenElements: true }).props.style).backgroundColor, clock];
const CREAM = [STATUS_BAR_BONE, 'dark-content'];
const green = (c: string) => [c, 'light-content'];
const wanted = () => {
  const name = ref.getCurrentRoute()?.name ?? '';
  if (name.endsWith('Page')) return green(PAGES[name.slice(0, -4)][1]);
  return name.endsWith('Asks') || name === 'Train' ? green(MAST) : CREAM;
};

beforeEach(() => {
  queryClient.clear();
  queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
  mockCoachless = false;
  mockLock = false;
  mockAccess = { entitlementActive: true, status: 'active', confirmedActive: true };
  dunningLockoutStore.__resetForTests();
  clock = 'dark-content';
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(NativeModules.StatusBarManager, 'setStyle').mockImplementation((s) => { clock = s as string; });
});
afterEach(async () => { await settle(); queryClient.clear(); jest.restoreAllMocks(); });

describe('A. three hundred steps at random over all six pages', () => {
  it.each([1161, 7, 20261223])('seed %i: strip and clock are always those of the page in front', async (seed) => {
    let s = seed;
    const rnd = (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
    const one = () => {
      const t = NAMES[rnd(NAMES.length)];
      switch (rnd(9)) {
        case 0: ref.navigate('Home'); return 'Home';
        case 1: ref.navigate('Train'); return 'Train';
        case 2: ref.navigate(t, { screen: `${t}Cream`, initial: false }); return `${t} > cream`;
        case 3: ref.navigate(t, { screen: `${t}Asks`, initial: false }); return `${t} > asks`;
        case 4: ref.navigate(t, { screen: `${t}Slip`, initial: false }); return `${t} > slip`;
        case 5: if (ref.canGoBack()) ref.goBack(); return 'back';
        case 6: ref.navigate(t, { screen: `${t}Page`, pop: true }); return `${t} > page`;
        case 7: { const r = ref.getCurrentRoute()?.name ?? ''; const own = NAMES.find((n) => r.startsWith(n)); if (own) ref.dispatch(StackActions.replace(`${own}Cream`)); return 'replace'; }
        default: ref.navigate(t); return t;
      }
    };
    const v = await render(<App />);
    const wrong: unknown[] = [];
    let greens = 0;
    for (let i = 0; i < 100; i += 1) {
      const did: string[] = [];
      if (i % 25 === 24) {
        await v.rerender(<App signedIn={false} />);
        await settle();
        if (JSON.stringify(seen(v)) !== JSON.stringify(CREAM)) wrong.push([i, 'signed out', seen(v)]);
        await v.rerender(<App />);
      } else {
        await act(async () => { for (let k = rnd(4); k >= 0; k -= 1) did.push(one()); });
      }
      await settle();
      const is = seen(v);
      const should = wanted();
      if (should[1] === 'light-content') greens += 1;
      if (JSON.stringify(is) !== JSON.stringify(should)) wrong.push([i, did, ref.getCurrentRoute()?.name, is, should]);
    }
    expect(wrong).toEqual([]);
    expect(greens).toBeGreaterThan(20);
  }, 240000);
});

describe('B. the page in front changes its own face', () => {
  it('Calendar: the plan gate comes over it and goes again; a coach comes while it is open', async () => {
    const v = await render(<App only={['Calendar']} />);
    await v.findByTestId('week-page', { includeHiddenElements: true });
    await settle();
    const got = [seen(v)];
    mockAccess = { entitlementActive: false, status: 'inactive', confirmedActive: false };
    await v.rerender(<App only={['Calendar']} />);
    await act(async () => { ref.dispatch(CommonActions.setParams({ x: 1 })); });
    await settle();
    got.push(seen(v));
    const gate = !!v.queryByTestId('protected-screen-coach-managed') || !!v.queryByTestId('protected-screen-paywall');
    mockAccess = { entitlementActive: true, status: 'active', confirmedActive: true };
    mockCoachless = true;
    await act(async () => { ref.dispatch(CommonActions.setParams({ x: 2 })); });
    await settle();
    got.push(seen(v));
    mockCoachless = false;
    await act(async () => { ref.dispatch(CommonActions.setParams({ x: 3 })); });
    await settle();
    got.push(seen(v));
    expect(gate).toBe(true);
    expect(got).toEqual([green(MAST), CREAM, green(MAST), green(MAST)]);
  });
});

describe('B2. the app away and back', () => {
  it.each(NAMES)('%s: the strip and the clock stay those of the page', async (name) => {
    const heard: ((s: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((e: string, f: (s: string) => void) => { if (e === 'change') heard.push(f); return { remove: () => undefined }; }) as never);
    const v = await render(<App only={[name]} />);
    await settle();
    const got = [seen(v)];
    for (const state of ['inactive', 'background', 'active']) {
      await act(async () => { heard.forEach((f) => f(state)); });
      await settle();
      got.push(seen(v));
    }
    expect(got).toEqual(Array(4).fill(green(PAGES[name][1])));
  });
});

describe('C. over the page, without the page leaving the front', () => {
  it.each(['You', 'Calendar', 'Timeline', 'Community', 'Train'])('%s: the payment lock comes: strip and clock are those of the lock page', async (name) => {
    mockLock = true;
    const v = await render(<App only={name === 'Train' ? ['You'] : [name]} lockable />);
    if (name === 'Train') await act(async () => { ref.navigate('Train'); }); // stands for the rings Home, which asks today
    await settle();
    await act(async () => { dunningLockoutStore.reportLocked({ requestId: null, generation: dunningLockoutStore.currentGeneration() }); });
    await v.findByTestId('dunning-lockout-screen');
    await settle();
    // The colour the lock page draws behind the clock: its own top band when it has one, else its ground.
    const lock = find(v.toJSON() as unknown as Node, (n) => n.props?.testID === 'dunning-lockout-screen') as Node;
    const band = find(lock, (n) => { const st = StyleSheet.flatten(n.props?.style as object) as { backgroundColor?: string; paddingTop?: number } | undefined; return !!st?.backgroundColor && (st.paddingTop ?? 0) >= 47; });
    const top = (StyleSheet.flatten((band ?? lock).props?.style as object) as { backgroundColor?: string }).backgroundColor ?? lightTokens.bgPrimary;
    expect(seen(v)).toEqual(top === lightTokens.bgPrimary ? CREAM : green(top));
  });
});

describe('D. Android, whose sheets fill the page and keep the clock they open with', () => {
  const real = Platform.OS;
  beforeEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' }); mockCoachless = true; });
  afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: real }); });

  it('You: the code sheet is opened and closed, then a cream page and back: dark, light, dark, light', async () => {
    const v = await render(<App only={['You']} />);
    await settle();
    const got: string[] = [clock];
    await fireEvent.press(await v.findByTestId('you-enter-code'));
    await settle();
    got.push(clock);
    await fireEvent.press(await v.findByTestId('coach-code-cancel'));
    await settle();
    got.push(clock);
    await act(async () => { ref.navigate('YouCream'); });
    await settle();
    got.push(clock);
    await act(async () => { ref.goBack(); });
    await settle();
    got.push(clock);
    expect(got).toEqual(['light-content', 'dark-content', 'light-content', 'dark-content', 'light-content']);
  });

  it('You: a code with a paid package closes the sheet and opens the package page (cream): the clock on it is dark', async () => {
    const v = await render(<App only={['You']} />);
    await fireEvent.press(await v.findByTestId('you-enter-code'));
    await fireEvent.changeText(await v.findByTestId('coach-code-input'), 'TGP-ABCDEFG');
    await fireEvent.press(await v.findByTestId('coach-code-join'));
    expect(await v.findByTestId('join-package', {}, { timeout: 5000 })).toBeTruthy();
    await settle();
    expect(v.queryByTestId('coach-code-sheet')).toBeNull();
    expect(clock).toBe('dark-content');
  });
});
