// MERGEUP-976-M (m#1090 AUDIT LO C2 and AUDIT LS C1; LS-1090-1 fix (a)): the four in-app ways into Plans
// (MoreTab > ClientPackages) that this PR gives `initial: false`, each fired for real on a cold start (the You tab
// never opened): RootNavigator's onOpenPlans in the package_prompt and student branches, CoachlessHomeSlot's iOS
// "Choose a plan" and Messages' no-coach "Choose a plan". Plans opens over the You home, its own Back lands on the You
// home, and the Plans screen unmounts, so anything held in that screen's hooks (m#1090's buy-button hold) ends with it.
// Without the key Plans is the You tab's only screen: Back leaves for Home and Plans stays mounted in the You tab.
// The real ClientNavigator (real tabs and native stacks) in a real NavigationContainer, every leaf screen it imports
// made shallow from its own imports (as inAppTapStack.test.tsx); each leaf counts its own mounts. RootNavigator's two
// run in the real RootNavigator (the rootNavigatorInAppBack.test.tsx harness, its own ClientNavigator a stub): its
// module-private ref hands each navigate to the real container, so RootNavigator's exact call reaches the real tabs.
// Proof holds on @react-navigation/core 7.21.1 (getStateFromParams, useNavigationBuilder.tsx).
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Platform, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  NavigationContext,
  NavigationRouteContext,
  type NavigationContainerRefWithCurrent,
  type NavigationProp,
  type NavigationState,
  type ParamListBase,
} from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { CoachCodeSheetProps } from '../../components/coachless/CoachCodeSheet';

const mockUser: Record<string, unknown> = { id: 'client-S', role: 'client', profile: {} }; // no coach: the slot's and Messages' path
// Every switch these paths read on ([R27]); youTabV2 runs both ways below.
const SWITCHES = { clientCalendar: true, communityTab: true, youTabV2: true, romanChat: false, clientTutorial: false };
const mockFlags: Record<string, boolean> = { ...SWITCHES };

// RootNavigator's container and ref (rootNavigatorInAppBack.test.tsx): the container is a fragment and the ref hands
// each navigate to the real container the test mounts beside it.
const mockRootNavigates: unknown[][] = [];
let mockTarget: { navigate: (...args: never[]) => void } | null = null;
jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual('react');
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    NavigationContainer: ({ children, onReady }: { children: React.ReactNode; onReady?: () => void }) => {
      ReactActual.useEffect(() => { onReady?.(); }, [onReady]);
      return ReactActual.createElement(ReactActual.Fragment, null, children);
    },
    createNavigationContainerRef: () => ({
      isReady: () => true,
      navigate: (...args: unknown[]) => {
        mockRootNavigates.push(args);
        mockTarget?.navigate(...(args as never[]));
      },
      resetRoot: jest.fn(),
      getCurrentRoute: () => undefined,
      addListener: () => () => undefined,
      current: null,
    }),
  };
});
const mockSecure: Record<string, string | null> = {};
jest.mock('../../services/secureStorage', () => ({
  secureStorage: {
    getItem: jest.fn(async (k: string) => mockSecure[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { mockSecure[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete mockSecure[k]; }),
  },
}));
jest.mock('../../services/authActions', () => ({ signOut: jest.fn(async () => {}) }));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    getInitialURL: jest.fn(async () => null),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    openURL: jest.fn(async () => true),
  },
}));
jest.mock('../AuthNavigator', () => () => null);
jest.mock('../CoachNavigator', () => () => null);
// RootNavigator's own ClientNavigator is a stub; the real one is mounted in the real container below.
jest.mock('../ClientNavigator', () => {
  const ReactActual = jest.requireActual('react');
  const { Text: RNText } = jest.requireActual('react-native');
  return () => ReactActual.createElement(RNText, { testID: 'nav-client' }, 'client');
});
jest.mock('../OnboardingNavigator', () => () => null);
jest.mock('../CoachWizardNavigator', () => () => null);
jest.mock('../Day1OnboardingNavigator', () => () => null);
jest.mock('../../components/OfflineBanner', () => () => null);
jest.mock('../../components/PackageSelectionSheet', () => {
  const ReactActual = jest.requireActual('react');
  const { Text: RNText } = jest.requireActual('react-native');
  return () => ReactActual.createElement(RNText, { testID: 'package-prompt' }, 'prompt');
});
const mockGetEntitlement = jest.fn();
jest.mock('../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: { getEntitlement: () => mockGetEntitlement() },
}));
jest.mock('../../screens/client/Day1WinScreen', () => () => null);
jest.mock('../../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn() }));
jest.mock('../../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../../services/firstWinApi', () => ({
  firstWinApi: { getStatus: jest.fn().mockResolvedValue({ data: { completed: true } }) },
  WinType: {},
}));
jest.mock('../../services/foodLogQueue', () => ({ flush: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
  isEffectivelyOnline: () => true,
}));
jest.mock('../../utils/authEvents', () => ({
  authEvents: { onAuthChange: jest.fn(() => () => {}), on: jest.fn(() => () => {}), emit: jest.fn() },
}));
jest.mock('../../screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
// RootNavigator hands onOpenPlans to EntitlementProvider (captured); the client app's screens read useEntitlement.
let mockEntitlementProps: { onOpenPlans: () => void } | null = null;
jest.mock('../../entitlements/EntitlementProvider', () => ({
  EntitlementProvider: (props: { children: unknown; onOpenPlans: () => void }) => {
    mockEntitlementProps = props;
    return props.children;
  },
  useEntitlement: () => ({
    entitlementActive: true, confirmedActive: true, status: 'active',
    refreshEntitlement: async () => false, messageCoach: jest.fn(),
  }),
}));
jest.mock('../../entitlements/dunning/DunningLockoutProvider', () => ({
  ...jest.requireActual('../../entitlements/dunning/DunningLockoutProvider'),
  DunningLockoutProvider: (props: { children: unknown }) => props.children,
}));
jest.mock('../../entitlements/dunning/dunningApi', () => ({
  ...jest.requireActual('../../entitlements/dunning/dunningApi'),
  dunningApi: {
    getStatus: jest.fn(async () => ({ enabled: false, state: 'none' })),
    createCardSetup: jest.fn(), confirmCardUpdate: jest.fn(), cancelPlan: jest.fn(),
  },
}));

// The client navigator's edges, from inAppTapStack.test.tsx.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn(), identify: jest.fn() }));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => ({ __esModule: true, default: mockLeaf('UpdateCardScreen') }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(),
    heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn(),
  },
}));
jest.mock('../../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../../theme/tokens');
  return {
    useTheme: () => ({
      semanticColors: tokens.lightTokens, tokens: tokens.default, colorScheme: 'light',
      colors: new Proxy({}, { get: () => '#000000' }),
    }),
    LightTheme: ({ children }: { children: React.ReactNode }) => children,
    ThemeColors: {},
  };
});
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
const mockCoachlessHome = {
  eligible: true,
  coach_attached: false,
  banner: { title: 'Banner title', offer_text: 'Offer text.', code: 'GP-TOP' },
  roman_card: null,
  roman_card_hidden_reason: null,
  featured_coach: null,
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  authApi: { me: async () => ({ data: { profile: { date_of_birth: '1990-01-01' } } }) },
  default: {
    get: jest.fn(async (url: string) => ({ data: url === '/coachless/home' ? mockCoachlessHome : [] })),
    post: jest.fn(async () => ({ data: { recorded: true, visible: true } })),
    delete: jest.fn(),
  },
  messagesApi: {
    list: jest.fn(async () => Promise.reject({ response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } })),
    coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })),
    send: jest.fn(),
    markRead: jest.fn(async () => ({ data: {} })),
  },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ flags: { messaging_core_v2: false, coachless_home: true } }),
}));
jest.mock('../../config/purchaseSurfaces', () => ({ nonP2PPurchasesHidden: () => true })); // iOS: CoachlessHomeSlot.tsx:144
jest.mock('../../lib/userCache', () => ({
  ...jest.requireActual('../../lib/userCache'), // RootNavigator reads the signed-in user from it
  patchUserCache: jest.fn(async () => undefined),
  readUserCacheSync: () => null,
}));
jest.mock('../../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../../hooks/useBlockedUsersHydration', () => ({
  useBlockedUsersHydration: () => ({ serverHydrationComplete: true }),
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
let mockSheetProps: CoachCodeSheetProps | null = null;
jest.mock('../../components/coachless/CoachCodeSheet', () => (props: CoachCodeSheetProps) => {
  mockSheetProps = props;
  return null;
});

// Every leaf screen ClientNavigator imports is shallow (read from its own imports), keeps its own navigation (Back is
// the screen's own goBack()) and counts its mounts, so a test can see the Plans screen unmount.
const HOME = '../screens/client/HomeScreen';
const PLANS = '../screens/client/ClientPackagesScreen';
const REAL = new Set(['../screens/client/MessagesScreen']);
const mockScreenNavs = new Map<string, NavigationProp<ParamListBase>>();
const mockMounted = new Map<string, number>();
const mockBodies: Record<string, React.ComponentType | undefined> = {};
function mockLeaf(label: string) {
  return function LeafScreen() {
    const navigation = React.useContext(NavigationContext);
    const route = React.useContext(NavigationRouteContext);
    if (navigation && route) {
      mockScreenNavs.set(route.key, navigation as NavigationProp<ParamListBase>);
    }
    React.useEffect(() => {
      mockMounted.set(label, (mockMounted.get(label) ?? 0) + 1);
      return () => { mockMounted.set(label, (mockMounted.get(label) ?? 0) - 1); };
    }, []);
    const Body = mockBodies[label];
    return <>{Body ? <Body /> : null}<Text>{label}</Text></>;
  };
}
const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (REAL.has(modulePath)) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: mockLeaf(modulePath) }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: function Community() { return null; } }));
const { NavigationContainer: RealNavigationContainer, createNavigationContainerRef: realContainerRef } =
  jest.requireActual('@react-navigation/native');
const RealClientNavigator = jest.requireActual('../ClientNavigator').default;
const CoachlessHomeSlot = require('../../components/coachless/CoachlessHomeSlot').default;
const RootNavigator = require('../RootNavigator').default;
const { queryClient } = require('../../services/queryClient');

type Ref = NavigationContainerRefWithCurrent<ParamListBase>;
type View = Awaited<ReturnType<typeof render>>;

const focusedTab = (ref: Ref) => {
  const root = ref.getRootState();
  return root.routes[root.index].name;
};
const stackOf = (ref: Ref, tab: string) =>
  (ref.getRootState().routes.find((route) => route.name === tab)?.state as NavigationState | undefined)
    ?.routes.map((route) => route.name);
const plansMounted = () => mockMounted.get(PLANS) ?? 0;

/** The real client app in a real container, with RootNavigator's ref pointed at it. */
function clientApp(ref: Ref) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockTarget = ref as unknown as { navigate: (...args: never[]) => void };
  return (
    <QueryClientProvider client={qc}>
      <RealNavigationContainer ref={ref}><RealClientNavigator /></RealNavigationContainer>
    </QueryClientProvider>
  );
}

/**
 * On Plans after the tap: it is over the You home and mounted once; its own Back lands on the You home and Plans
 * unmounts; the You tab then shows its home, from Home too.
 */
async function expectPlansOverYouHomeThenGone(ref: Ref) {
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('ClientPackages'));
  const plans = mockScreenNavs.get(ref.getCurrentRoute()!.key)!;
  expect({ tab: focusedTab(ref), stack: stackOf(ref, 'MoreTab'), canGoBack: plans.canGoBack(), mounted: plansMounted() })
    .toEqual({ tab: 'MoreTab', stack: ['MoreIndex', 'ClientPackages'], canGoBack: true, mounted: 1 });
  await act(async () => plans.goBack());
  expect({ back: [focusedTab(ref), ref.getCurrentRoute()?.name], stack: stackOf(ref, 'MoreTab'), mounted: plansMounted() })
    .toEqual({ back: ['MoreTab', 'MoreIndex'], stack: ['MoreIndex'], mounted: 0 });
  await act(async () => ref.navigate('Home'));
  await act(async () => ref.navigate('MoreTab'));
  expect([ref.getCurrentRoute()?.name, plansMounted()]).toEqual(['MoreIndex', 0]);
}

const STUDENT = {
  id: 'client-S',
  email: 's@example.invalid',
  role: 'student',
  name: 'Sam',
  coach_id: 'coach-1',
  profile: { onboarding_completed: true, day_one_completed: true },
};
const PROMPT_KEY = 'prefs:onboarding.package_prompt_dismissed_at:client-S';
const ACTIVE = { ok: true, data: { active: true, entitlement_active: true } };
const NO_PLAN = { ok: true, data: { active: false, entitlement_active: false } };
const realOS = Platform.OS;

beforeEach(async () => {
  Object.assign(mockFlags, SWITCHES);
  for (const k of Object.keys(mockBodies)) delete mockBodies[k];
  mockScreenNavs.clear();
  mockMounted.clear();
  mockRootNavigates.length = 0;
  mockTarget = null;
  mockSheetProps = null;
  mockEntitlementProps = null;
  mockGetEntitlement.mockReset();
  queryClient.clear();
  await AsyncStorage.clear();
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  mockSecure['supabase_token'] = 'jwt-S';
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(STUDENT));
  await AsyncStorage.setItem('onboarding_complete', 'true');
  await AsyncStorage.setItem('day_one_completed', 'true');
  // Dismissed more than 24h ago, so only the entitlement decides which branch RootNavigator draws.
  await AsyncStorage.setItem(PROMPT_KEY, new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString());
});
afterEach(async () => {
  await cleanup();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
});

describe.each([true, false])('youTabV2 %s: each in-app way into Plans, the You tab never opened', (youTabV2) => {
  beforeEach(() => { mockFlags.youTabV2 = youTabV2; });

  it.each([
    ['RootNavigator.tsx:1094 onOpenPlans (package_prompt branch)', NO_PLAN, 'package-prompt'],
    ['RootNavigator.tsx:1125 onOpenPlans (student branch)', ACTIVE, 'nav-client'],
  ] as const)('%s: Plans over the You home; Back lands there and Plans unmounts', async (_name, entitlement, shown) => {
    mockGetEntitlement.mockResolvedValue(entitlement);
    const ref = realContainerRef() as Ref;
    const view = await render(
      <>
        <QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>
        {clientApp(ref)}
      </>,
    );
    await view.findByTestId(shown);
    await view.findByTestId('nav-client');
    await waitFor(() => expect(ref.isReady()).toBe(true));
    expect(mockEntitlementProps).not.toBeNull();
    expect([focusedTab(ref), stackOf(ref, 'MoreTab'), plansMounted()]).toEqual(['Home', undefined, 0]);
    mockRootNavigates.length = 0;
    await act(async () => mockEntitlementProps!.onOpenPlans());
    expect(mockRootNavigates.map(([name]) => name)).toEqual(['MoreTab']); // RootNavigator's one call, as it sends it
    await expectPlansOverYouHomeThenGone(ref);
  });

  it('CoachlessHomeSlot.tsx:145, Home code sheet "Choose a plan" (iOS): Plans over the You home; Back lands there and Plans unmounts', async () => {
    mockBodies[HOME] = () => <CoachlessHomeSlot />;
    const ref = realContainerRef() as Ref;
    const view: View = await render(clientApp(ref));
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('HomeMain'));
    expect([stackOf(ref, 'MoreTab'), plansMounted()]).toEqual([undefined, 0]);
    await fireEvent.press(await view.findByTestId('coachless-join'));
    await waitFor(() => expect(mockSheetProps).not.toBeNull());
    await act(async () => mockSheetProps!.onChoosePlan('pkg-49'));
    await expectPlansOverYouHomeThenGone(ref);
  });

  it('MessagesScreen.tsx:593, no-coach code sheet "Choose a plan": Plans over the You home; Back lands there and Plans unmounts', async () => {
    const ref = realContainerRef() as Ref;
    const view: View = await render(clientApp(ref));
    await waitFor(() => expect(ref.isReady()).toBe(true));
    await act(async () => ref.navigate('Home', { screen: 'Messages' }));
    expect([ref.getCurrentRoute()?.name, stackOf(ref, 'MoreTab'), plansMounted()]).toEqual(['Messages', undefined, 0]);
    await fireEvent.press(await view.findByTestId('messages-no-coach-code'));
    await waitFor(() => expect(mockSheetProps).not.toBeNull());
    await act(async () => mockSheetProps!.onChoosePlan(null));
    await expectPlansOverYouHomeThenGone(ref);
  });

  it('control, main\'s argument (no `initial: false`): Plans alone in the You tab; Back leaves for Home and Plans stays mounted', async () => {
    const ref = realContainerRef() as Ref;
    await render(clientApp(ref));
    await waitFor(() => expect(ref.isReady()).toBe(true));
    await act(async () => ref.navigate('MoreTab', { screen: 'ClientPackages' }));
    const plans = mockScreenNavs.get(ref.getCurrentRoute()!.key)!;
    expect([stackOf(ref, 'MoreTab'), plansMounted()]).toEqual([['ClientPackages'], 1]);
    await act(async () => plans.goBack());
    expect([focusedTab(ref), ref.getCurrentRoute()?.name, plansMounted()]).toEqual(['Home', 'HomeMain', 1]);
    await act(async () => ref.navigate('MoreTab'));
    expect([ref.getCurrentRoute()?.name, plansMounted()]).toEqual(['ClientPackages', 1]);
  });
});
