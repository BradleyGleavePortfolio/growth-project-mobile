/**
 * AGE-PART-1: the real RootNavigator with the store's answer. Under 16 by the store shows the stop page in place of the
 * client app, the coach app and the sign-in pages, with the ways out each of them has; any other answer, or the switch
 * off, changes nothing. Collaborators are mocked as in rootNavigatorPersistedCacheGate.test.tsx.
 */
const mockSecure: Record<string, string | null> = {};
jest.mock('../services/secureStorage', () => ({
  secureStorage: {
    getItem: jest.fn(async (k: string) => mockSecure[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => {
      mockSecure[k] = v;
    }),
    removeItem: jest.fn(async (k: string) => {
      delete mockSecure[k];
    }),
  },
}));
jest.mock('../services/authActions', () => ({ signOut: jest.fn(async () => {}) }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(async () => ({ data: { is_complete: true } })),
    post: jest.fn(async () => ({ data: {} })),
  },
  deletionApi: { getDeletionStatus: jest.fn(async () => ({ data: null })) },
  isAccountDeletedError: () => false,
}));
jest.mock('../services/dataExportApi', () => ({
  ...jest.requireActual('../services/dataExportApi'),
  dataExportApi: { getStatus: jest.fn(async () => null), requestExport: jest.fn(), createDownloadLink: jest.fn() },
}));
jest.mock('../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => ['email']) }));
jest.mock('../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => false), reauthenticateWithApple: jest.fn() }));
jest.mock('../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-font', () => ({ isLoaded: () => true, loadAsync: jest.fn() }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    getInitialURL: jest.fn(async () => null),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    openURL: jest.fn(async () => true),
  },
}));
jest.mock('../navigation/AuthNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-auth' }, 'auth');
});
jest.mock('../navigation/CoachNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-coach' }, 'coach');
});
jest.mock('../navigation/ClientNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-client' }, 'client');
});
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../navigation/CoachWizardNavigator', () => () => null);
jest.mock('../navigation/Day1OnboardingNavigator', () => () => null);
jest.mock('../components/OfflineBanner', () => () => null);
jest.mock('../components/PackageSelectionSheet', () => () => null);
jest.mock('../screens/client/Day1WinScreen', () => () => null);
jest.mock('../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn() }));
jest.mock('../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../services/firstWinApi', () => ({
  firstWinApi: { getStatus: jest.fn().mockResolvedValue({ data: { completed: true } }) },
  WinType: {},
}));
jest.mock('../services/foodLogQueue', () => ({ flush: jest.fn(async () => ({ flushed: 0 })), getQueueLength: jest.fn(async () => 0) }));
jest.mock('../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
  isEffectivelyOnline: () => true,
}));
jest.mock('../utils/authEvents', () => ({
  authEvents: { onAuthChange: jest.fn(() => () => {}), on: jest.fn(() => () => {}), off: jest.fn(), emit: jest.fn() },
}));
jest.mock('../screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
const mockIdentify = jest.fn();
jest.mock('../lib/analytics', () => ({ identify: (...a: unknown[]) => mockIdentify(...a), track: jest.fn() }));
jest.mock('../entitlements/EntitlementProvider', () => ({
  EntitlementProvider: ({ children }: { children: unknown }) => children,
}));

const mockRequestAge = jest.fn();
const mockLookup = jest.fn();
jest.mock('expo', () => {
  const actual = jest.requireActual('expo');
  return {
    ...actual,
    requireOptionalNativeModule: (name: string) => (name === 'StoreAge' ? mockLookup(name) : actual.requireOptionalNativeModule(name)),
  };
});
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, storeAge: true } };
});

import React from 'react';
import { Alert, type AlertButton } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import RootNavigator from '../navigation/RootNavigator';
import { featureFlags } from '../config/featureFlags';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';

const CLIENT = { id: 'user-C', email: 'c@example.com', role: 'student', name: 'Cal Reed', profile: { date_of_birth: '1990-01-01' } };
const COACH = { id: 'user-B', email: 'b@example.com', role: 'coach', name: 'Bea Lind' };
const WHO: Array<[string, object | null, string]> = [
  ['client', CLIENT, 'nav-client'],
  ['coach', COACH, 'nav-coach'],
  ['signed out', null, 'nav-auth'],
];

async function open(user: object | null) {
  if (user) {
    mockSecure['supabase_token'] = 'jwt';
    await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(user));
    await AsyncStorage.setItem('onboarding_complete', 'true');
  }
  return render(
    <QueryClientProvider client={queryClient}>
      <RootNavigator />
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  await AsyncStorage.clear();
  queryClient.clear();
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  (featureFlags as { storeAge: boolean }).storeAge = true;
  mockRequestAge.mockReset().mockResolvedValue({ lower: 13, upper: 15 });
  mockLookup.mockReset().mockReturnValue({ requestAge: mockRequestAge });
  (signOut as jest.Mock).mockClear();
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

it.each(WHO)('under 16 by the store, %s: the stop page and its ways out, nothing of the app', async (_who, user, app) => {
  const r = await open(user);
  await r.findByText('Your app store account shows an age under 16.');
  expect(r.getByText('TGP Fitness is for ages 16 and up.')).toBeTruthy();
  expect(r.queryByText('Change my date of birth')).toBeNull();
  expect(r.getByText('Contact support')).toBeTruthy();
  if (user) await r.findByText('Sign out');
  await act(async () => undefined);
  expect(r.queryByTestId(app)).toBeNull();
  const there = ['Download my data', 'Delete my account', 'Sign out'].map((words) => !!r.queryByText(words));
  expect(there).toEqual([!!user, !!user, !!user]);
  if (!user) return;

  await fireEvent.press(r.getByText('Download my data'));
  await r.findByTestId('data-export-screen');
  await fireEvent.press(r.getByLabelText('Go back'));
  await fireEvent.press(await r.findByText('Delete my account'));
  await r.findByText('Delete account');
  await fireEvent.press(r.getByLabelText('Go back'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await fireEvent.press(await r.findByText('Sign out'));
  const buttons = alert.mock.calls[0][2] as AlertButton[];
  buttons.find((b) => b.text === 'Sign out')?.onPress?.();
  expect(signOut).toHaveBeenCalledTimes(1);
});

it.each(WHO)('no answer from the store, %s: the app as today', async (_who, user, app) => {
  mockRequestAge.mockResolvedValue(null);
  const r = await open(user);
  await r.findByTestId(app);
  expect(mockRequestAge).toHaveBeenCalledTimes(1);
  expect(r.queryByTestId('store-age-stop')).toBeNull();
});

it.each(WHO)('nobody waits for a store that never answers, %s', async (_who, user, app) => {
  mockRequestAge.mockReturnValue(new Promise(() => undefined));
  await (await open(user)).findByTestId(app);
});

it.each(WHO)('with the switch off no store is asked, %s', async (_who, user, app) => {
  (featureFlags as { storeAge: boolean }).storeAge = false;
  const r = await open(user);
  await r.findByTestId(app);
  await act(async () => undefined);
  expect(mockLookup).not.toHaveBeenCalled();
  expect(r.queryByTestId('store-age-stop')).toBeNull();
});
