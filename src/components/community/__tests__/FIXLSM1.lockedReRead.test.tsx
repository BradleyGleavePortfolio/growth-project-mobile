/**
 * FIX-LSM-1 (growth-project-mobile#1067 round 1, OPERATOR RULING 7427983057; LS B2 = LO C1, class-first): a locked
 * row leaves "Locked for you" once the server opens it to her, without a restart. The class (search: every read of
 * the one list, GET /community/cohorts, communityKeys.cohorts()): a space count moves (useSpaceTree), a membership
 * ping (useCommunity), a space page or the drawer mounts, a leave or mute writes it. None of them follows a way in.
 * The two reads this round adds, and their limits:
 *   (a) her Community Home back in front while the list holds a locked row: the one list is read again, once; with
 *       nothing locked it is not read; no poll.
 *   (b) a package purchase finishes (usePackagePurchase finishSuccess -> plansChanged): the list is read again at
 *       once, before she is back on Community.
 * Only the one list is read: never a locked row's posts, members or counts.
 *
 * The real CommunityHomeScreen, SpaceTree and opener in real tab and stack routers, on the app's own query client
 * (the one plansChanged outdates); the list is the parsed answer, as lockedRows.test.tsx stands it in. The purchase
 * is the real usePackagePurchase with synthetic boundaries (as usePackagePurchase.clearReceipt.test.tsx).
 */
import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import type { PurchasablePackage } from '../../../lib/planTerms';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: {
    communityChallenges: false, communitySearch: false, communityClassroom: false, communitySpaceChat: true, communityDm: false,
    clientBillingV2: true, deliverables: true,
  },
}));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), error: jest.fn(), softImpact: jest.fn(), success: jest.fn(async () => undefined), light: jest.fn(), lightImpact: jest.fn(), mediumImpact: jest.fn() },
}));
const mockApi = { get: jest.fn(), post: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../space-chat/spaceChatOutbox', () => ({ startSpaceOutbox: jest.fn() }));
// The purchase's boundaries: the payment sheet ends paid and the purchase is in force.
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: async () => undefined,
  initPaymentSheet: async () => ({}),
  presentPaymentSheet: async () => ({}),
}));
let mockPaid = false;
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: {
    getPurchases: async () => ({ ok: true, data: mockPaid ? [mockOwnPaid] : [] }),
    getEntitlement: async () => ({ ok: true, data: { active: mockPaid } }),
  },
}));

let mockRows: Array<Record<string, unknown>> = [];
let mockLocked: Array<Record<string, unknown>> = [];
let mockReads = 0;
jest.mock('../../../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    useCommunityMe: () => ({ data: { feature_flag_state: 'enabled', workspace_id: 'ws-1', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } }, isLoading: false, isError: false }),
    // The parsed list, as communityApi.getCohorts hands it on, with the app's own 60 s freshness (useCommunityCohorts).
    useCommunityCohorts: () => useQuery({
      queryKey: ['community', 'cohorts'],
      staleTime: 60_000,
      queryFn: async () => {
        mockReads += 1;
        return { feature_flag_state: 'enabled', cohorts: mockRows.map((r) => ({ ...r })), locked: mockLocked.map((r) => ({ ...r })) };
      },
    }),
    useCommunityWorkspace: (id: string | null) => ({ data: id ? { name: "Sam's Strength Club" } : undefined }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});

const { queryClient } = require('../../../services/queryClient') as typeof import('../../../services/queryClient');
const { usePackagePurchase } = require('../../../hooks/usePackagePurchase') as typeof import('../../../hooks/usePackagePurchase');
const CommunityHomeScreen = require('../../../screens/community/CommunityHomeScreen').default as React.ComponentType;

const row = (id: string, name: string, parent_id: string | null, sort_order: number, extra: Record<string, unknown> = {}) => ({
  id, workspace_id: 'ws-1', name, is_default: false, kind: 'chat', member_count: 14, my_role: 'client', left_at: null, parent_id, sort_order, ...extra,
});
const SUMMER_LOCKED = { id: 'l-summer', name: 'Summer Cut', kind: 'section', parent_id: null, sort_order: 3, reason: { kind: 'package', packages: ['12-week cut plan'] } };
/** What the server lists once Summer Cut is hers: the section and its space, and no stub. */
const opened = () => {
  mockRows = [row('c-every', 'Everyone', null, 1), row('l-summer', 'Summer Cut', null, 3, { kind: 'section', member_count: 0 }), row('c-cut-chat', 'Cut chat', 'l-summer', 0)];
  mockLocked = [];
};

const PKG: PurchasablePackage = {
  id: '11111111-2222-4333-8444-555555555555', name: '12-week cut plan', amountCents: 4900, currency: 'usd',
  renewing: false, interval: null, intervalCount: 1, oneTimeCents: 0, trialDays: 0,
};
const mockOwnPaid = {
  id: 'pur-own', package_id: PKG.id, status: 'paid', entitlement_active: true, billing_type: 'one_time', created_at: '2026-12-04T12:00:00.000Z',
  access_expires_at: null, current_period_end: null, cancel_at_period_end: false, canceled_at: null, currency: 'usd', amount_cents: 4900, first_charge_cents: 4900,
};

const Tabs = createBottomTabNavigator();
const You = createNativeStackNavigator();
const YouStack = () => (
  <You.Navigator>
    <You.Screen name="MoreIndex">{() => <Text>the You menu</Text>}</You.Screen>
    <You.Screen name="ClientPackages">{() => <Text>the packages page</Text>}</You.Screen>
  </You.Navigator>
);
const ref = createNavigationContainerRef<Record<string, object | undefined>>();
const mount = () => render(
  <QueryClientProvider client={queryClient}>
    <NavigationContainer ref={ref}>
      <Tabs.Navigator screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="CommunityTab" component={CommunityHomeScreen} />
        <Tabs.Screen name="MoreTab" component={YouStack} />
      </Tabs.Navigator>
    </NavigationContainer>
  </QueryClientProvider>,
);
/** She takes Summer Cut's way in: the packages page, in the You tab. */
const takeWayIn = async () => {
  await fireEvent.press(await screen.findByTestId('space-section-l-summer'));
  await fireEvent.press(screen.getByTestId('locked-way-l-summer'));
  await screen.findByText('the packages page');
};
/** A few turns of the loop, so a read that was going to start has started. */
const settle = () => act(async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); });

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  mockReads = 0;
  mockPaid = false;
  mockRows = [row('c-every', 'Everyone', null, 1)];
  mockLocked = [SUMMER_LOCKED];
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/messages/unread-count') return { data: { total: 0 } };
    if (url === '/messages?limit=1') return { data: [], headers: {} };
    return { data: { name: 'Sam Carter' } };
  });
  mockApi.post.mockResolvedValue({ data: { client_secret: 'pi_synthetic_secret_example', ephemeral_key: 'ek_synthetic', customer_id: 'cus_synthetic', publishable_key: 'pk_test_synthetic' } });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(async () => true);
});
afterEach(() => {
  jest.restoreAllMocks();
  queryClient.clear();
});

describe('FIX-LSM-1 (a): her Community Home back in front re-reads the one list only while it holds a locked row', () => {
  it('back in front with a locked row held: the list is read again once, and the row the server opened leaves "Locked for you"', async () => {
    await mount();
    expect(within(await screen.findByTestId('space-section-l-summer')).getByText('Locked for you · With 12-week cut plan')).toBeTruthy();
    await takeWayIn();
    const before = mockReads;
    opened();

    await act(async () => { ref.navigate('CommunityTab'); });
    await waitFor(() => expect(screen.getByTestId('space-row-c-cut-chat')).toBeTruthy());
    await settle();
    expect(mockReads).toBe(before + 1);
    expect(screen.queryByText(/Locked for you/)).toBeNull();
    expect(screen.queryByTestId('locked-way-l-summer')).toBeNull();
  });

  it('back in front with a locked row still held: read again once each time, never while she stays (no poll)', async () => {
    await mount();
    await takeWayIn();
    const before = mockReads;
    await act(async () => { ref.navigate('CommunityTab'); });
    await waitFor(() => expect(mockReads).toBe(before + 1));
    await settle();
    expect(mockReads).toBe(before + 1);
    expect(within(screen.getByTestId('space-section-l-summer')).getByText('Locked for you · With 12-week cut plan')).toBeTruthy();
  });

  it('her Home first drawing a locked row reads the list once: a return is what reads it again, not the lock itself', async () => {
    await mount();
    expect(within(await screen.findByTestId('space-section-l-summer')).getByText('Locked for you · With 12-week cut plan')).toBeTruthy();
    await settle();
    expect(mockReads).toBe(1);
  });

  it('back in front with nothing locked: no read', async () => {
    mockLocked = [];
    await mount();
    await screen.findByTestId('space-row-c-every');
    await act(async () => { ref.navigate('MoreTab'); });
    await screen.findByText('the You menu');
    const before = mockReads;
    await act(async () => { ref.navigate('CommunityTab'); });
    await settle();
    expect(mockReads).toBe(before);
  });
});

describe('FIX-LSM-1 (b): a package purchase that finishes re-reads the one list at once', () => {
  it('she takes See Sam\'s packages and buys the package: the list is read again before she is back, and Summer Cut is hers', async () => {
    // renderHook below renders on its own, so `screen` moves to it: Home is read through its own render.
    const home = await mount();
    await takeWayIn();
    const before = mockReads;
    // The server takes the payment: the purchase is in force and Summer Cut is hers.
    mockPaid = true;
    opened();
    const hook = await renderHook(() => usePackagePurchase({
      surface: 'sheet', appearance: {}, colorScheme: 'light',
      entitlementPollDelaysMs: [0, 0, 0], planPollDelaysMs: [0], recheckDelaysMs: [0],
    }));
    await act(async () => { await hook.result.current.start(PKG); });
    await waitFor(() => expect(hook.result.current.state.phase).toBe('success'));

    // Still on the packages page: the list has been read again already.
    await waitFor(() => expect(mockReads).toBe(before + 1));
    expect(home.getByText('the packages page')).toBeTruthy();

    // Back on Community: Summer Cut is open to her, and nothing is locked, so no further read.
    await act(async () => { ref.navigate('CommunityTab'); });
    await waitFor(() => expect(home.getByTestId('space-row-c-cut-chat')).toBeTruthy());
    await settle();
    expect(mockReads).toBe(before + 1);
    expect(home.queryByText(/Locked for you/)).toBeNull();
  });

  it('plansChanged outdates Your plans and the very key the list is read under (useCommunity.ts communityKeys.cohorts())', () => {
    const { communityKeys } = jest.requireActual('../../../hooks/useCommunity') as typeof import('../../../hooks/useCommunity');
    const { plansChanged, YOUR_PLANS_QUERY_KEY } = require('../../../lib/packagePayment') as typeof import('../../../lib/packagePayment');
    const outdated = jest.spyOn(queryClient, 'invalidateQueries');
    plansChanged();
    expect(outdated.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([YOUR_PLANS_QUERY_KEY, communityKeys.cohorts()]);
  });
});
