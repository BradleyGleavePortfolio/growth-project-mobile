/**
 * m#1104 AUDIT LS round 1, B1 (the seat's test, btest/LS-1104-r1). Once Android verifies the domain, the web links in
 * app.json's web filter leave the browser and open the app. A coach who taps the link they hand out (/join/<code>,
 * /s/<token>) saw the web page before; with no answer in the app, the tap would show nothing. Any visible answer passes
 * here: a screen, or the web page in a browser. coachOwnLinksStack.test.tsx pins which screen it is.
 */
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react-native';

let mockUser: { id: string; role: string; profile: object } | null;
let mockUrlListener: ((event: { url: string }) => void) | undefined;
const mockNavigate = jest.fn();
const mockKeepCode = jest.fn();
const mockOpenWeb = jest.fn();

jest.mock('expo-web-browser', () => ({
  ...jest.requireActual('expo-web-browser'),
  openBrowserAsync: async (url: string) => mockOpenWeb(url),
}));
jest.mock('../../lib/userCache', () => ({ readUserCache: async () => mockUser, readUserCacheSync: () => mockUser, clearUserCache: jest.fn(), patchUserCache: jest.fn() }));
jest.mock('../../lib/pendingInviteCode', () => ({
  ...jest.requireActual('../../lib/pendingInviteCode'),
  writePendingInviteCode: async (code: string) => mockKeepCode(code),
}));
jest.mock('../../services/secureStorage', () => ({ secureStorage: { getItem: async () => (mockUser ? 'session' : null) } }));
jest.mock('../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../services/api', () => ({
  __esModule: true, default: { get: async () => ({ data: { is_complete: true } }) }, authApi: { me: async () => ({ data: mockUser }) },
}));
jest.mock('../../utils/authEvents', () => ({ authEvents: { onAuthChange: () => () => {}, on: () => () => {} } }));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    getInitialURL: async () => null,
    addEventListener: (_: string, fn: typeof mockUrlListener) => { mockUrlListener = fn; return { remove: jest.fn() }; },
    openURL: async (url: string) => mockOpenWeb(url),
  },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  NavigationContainer: ({ children }: { children: React.ReactNode }) => children,
  createNavigationContainerRef: () => ({
    isReady: () => true,
    navigate: (...args: unknown[]) => mockNavigate(...args),
    getRootState: () => ({ routeNames: mockUser?.role === 'coach'
      ? ['ClientsStack', 'Messages', 'CommunityStack', 'SettingsStack', 'MoneyStack', 'CalendarStack', 'CommandCenter']
      : ['Home', 'WorkoutTab', 'MoreTab', 'Log', 'CommunityTab'] }),
    getCurrentRoute: () => undefined,
    addListener: () => () => {},
  }),
}));
jest.mock('../AuthNavigator', () => () => null);
jest.mock('../ClientNavigator', () => () => null);
jest.mock('../CoachNavigator', () => () => null);
jest.mock('../CoachWizardNavigator', () => () => null);
jest.mock('../ConsultationOnboardingNavigator', () => () => null);
jest.mock('../OnboardingNavigator', () => () => null);
jest.mock('../../components/OfflineBanner', () => () => null);
jest.mock('../../components/PackageSelectionSheet', () => () => null);
jest.mock('../../screens/client/Day1WinScreen', () => () => null);
jest.mock('../../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn() }));
jest.mock('../../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: () => {} }));
jest.mock('../../hooks/useFoodLogQueueSync', () => ({ useFoodLogQueueSync: () => {} }));
jest.mock('../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }), isEffectivelyOnline: () => true,
}));
jest.mock('../../offline', () => ({ triggerSync: async () => {} }));
jest.mock('../../services/firstWinApi', () => ({ firstWinApi: { getStatus: async () => ({ data: { completed: true } }) } }));
jest.mock('../../screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../../entitlements/EntitlementProvider', () => ({ EntitlementProvider: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../entitlements/dunning/DunningLockoutProvider', () => ({
  DunningLockoutProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../services/PersistedQueryCacheGate', () => ({
  PersistedQueryCacheGate: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communityTab: true, coachCommunity: true, coachTabsV2: true, communitySpaceChat: true } };
});

import RootNavigator from '../RootNavigator';
import { __resetPushTapRouterForTests } from '../../services/pushTapRouter';

const WEB = 'https://app.trygrowthproject.com';
const SPACE = `${WEB}/s/ABCDEFGHIJKLMNOPQRSTUV`;
const CLIENT = { id: 'client-one', name: 'Alex Moss', role: 'student', profile: { onboarding_completed: true, date_of_birth: '1990-01-01' } };
const COACH = { id: 'coach-one', name: 'Sam Rivera', role: 'coach', profile: {} };

beforeEach(() => { jest.clearAllMocks(); __resetPushTapRouterForTests(); mockUrlListener = undefined; });
afterEach(cleanup);

async function tap(url: string) {
  await render(<RootNavigator />);
  await waitFor(() => expect(mockUrlListener).toBeDefined());
  await act(async () => { mockUrlListener?.({ url }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}

it('control: a signed-in client opens a public space link', async () => {
  mockUser = CLIENT;
  await tap(SPACE);
  expect(mockNavigate).toHaveBeenCalledWith('CommunityTab', expect.objectContaining({ screen: 'PublicSpacePreview' }));
});

it('control: a signed-in client keeps the code of an invite link', async () => {
  mockUser = CLIENT;
  await tap(`${WEB}/join/TGP-ABC2345`);
  expect(mockKeepCode).toHaveBeenCalledWith('TGP-ABC2345');
});

it('control: a signed-in coach is in the app (a money alert link opens Money)', async () => {
  mockUser = COACH;
  await tap('tgp://coach/money');
  expect(mockNavigate).toHaveBeenCalledWith('MoneyStack', expect.anything());
});

it.each([
  ['their own invite link', `${WEB}/join/TGP-ABC2345`],
  ['the link of their own public space', SPACE],
])('B1: a signed-in coach taps %s and something opens', async (_name, url) => {
  mockUser = COACH;
  await tap(url);
  const opened = mockNavigate.mock.calls.length + mockOpenWeb.mock.calls.length;
  expect(opened).toBeGreaterThan(0);
});
