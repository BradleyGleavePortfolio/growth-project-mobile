/**
 * COACH-SETTINGS-2-M: the coach's "Haptics" switch rules every haptic of the coach's pages, the client's switch those of
 * the client, and nothing plays past them. Real: RootNavigator, ui/haptics/haptics.service, the switches kept on the phone;
 * expo-haptics, the navigators and the network stand in (harness of rootNavigatorInAppBack.test.tsx).
 */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

const mockPlayed = jest.fn(async () => undefined);
jest.mock('../../src/ui/haptics/haptics.service', () => jest.requireActual('./haptics.service'));
jest.mock('expo-haptics', () => ({
  selectionAsync: () => mockPlayed(), impactAsync: () => mockPlayed(), notificationAsync: () => mockPlayed(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
const mockSecure: Record<string, string | null> = {};
let mockSetUp = true;
jest.mock('../../src/services/secureStorage', () => ({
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
jest.mock('../../src/services/authActions', () => ({ signOut: jest.fn(async () => {}) }));
jest.mock('../../src/services/api', () => ({
  authApi: { me: async () => ({ data: { profile: { date_of_birth: '1990-01-01' } } }) },
  __esModule: true,
  default: {
    get: jest.fn(async () => ({ data: { is_complete: mockSetUp } })),
    post: jest.fn(async () => ({ data: {} })),
  },
}));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    getInitialURL: jest.fn(async () => null),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    openURL: jest.fn(async () => true),
  },
}));
jest.mock('@react-navigation/native', () => {
  const React = jest.requireActual('react');
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    NavigationContainer: ({ children, onReady }: { children: React.ReactNode; onReady: () => void }) => {
      React.useEffect(() => { onReady(); }, [onReady]);
      return React.createElement(React.Fragment, null, children);
    },
    createNavigationContainerRef: () => ({
      isReady: () => true,
      navigate: jest.fn(),
      resetRoot: jest.fn(),
      getCurrentRoute: () => undefined,
      addListener: () => () => undefined,
      current: null,
    }),
  };
});
jest.mock('../../src/navigation/AuthNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-auth' }, 'auth');
});
jest.mock('../../src/navigation/CoachNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-coach' }, 'coach');
});
jest.mock('../../src/navigation/ClientNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-client' }, 'client');
});
jest.mock('../../src/navigation/OnboardingNavigator', () => () => null);
jest.mock('../../src/navigation/CoachWizardNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-wizard' }, 'wizard');
});
jest.mock('../../src/navigation/Day1OnboardingNavigator', () => () => null);
jest.mock('../../src/components/OfflineBanner', () => () => null);
jest.mock('../../src/components/PackageSelectionSheet', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'package-prompt' }, 'prompt');
});
jest.mock('../../src/api/clientPaymentsApi', () => ({
  clientPaymentsApi: { getEntitlement: async () => ({ ok: true, data: { active: true, entitlement_active: true } }) },
}));
jest.mock('../../src/screens/client/Day1WinScreen', () => () => null);
jest.mock('../../src/services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn() }));
jest.mock('../../src/hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../../src/services/firstWinApi', () => ({
  firstWinApi: { getStatus: jest.fn().mockResolvedValue({ data: { completed: true } }) },
  WinType: {},
}));
jest.mock('../../src/services/foodLogQueue', () => ({ flush: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../src/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
  isEffectivelyOnline: () => true,
}));
jest.mock('../../src/utils/authEvents', () => ({
  authEvents: { onAuthChange: jest.fn(() => () => {}), on: jest.fn(() => () => {}), emit: jest.fn() },
}));
jest.mock('../../src/screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../../src/offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../../src/entitlements/EntitlementProvider', () => ({ EntitlementProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../../src/entitlements/dunning/DunningLockoutProvider', () => ({ DunningLockoutProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../../src/config/featureFlags', () => {
  const actual = jest.requireActual('../../src/config/featureFlags');
  return {
    ...actual,
    featureFlags: new Proxy(actual.featureFlags, {
      get: (t, k) => (k === 'clientTutorial' || k === 'consultationOnboarding' ? false : Reflect.get(t, k)),
    }),
  };
});
import React from 'react';
import { act, cleanup, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import RootNavigator from '../../src/navigation/RootNavigator';
import { queryClient } from '../../src/services/queryClient';
import { HapticService, refreshEnabled, setHapticsEnabled } from '../../src/ui/haptics/haptics.service';

const DONE = { profile: { onboarding_completed: true, day_one_completed: true } };
const person = (id: string, role: string) => ({ id, email: `${id}@example.org`, role, name: 'Sam Fox', coach_id: role === 'student' ? 'c9' : undefined, ...DONE });
const PAGES: Record<string, string> = { coach: 'nav-coach', owner: 'nav-coach', student: 'nav-client' };

/** The app opened by this person, with what the phone keeps. */
async function open(id: string, role: string) {
  mockSecure['supabase_token'] = 'jwt';
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(person(id, role)));
  await AsyncStorage.setItem('onboarding_complete', 'true');
  await AsyncStorage.setItem('day_one_completed', 'true');
  queryClient.clear();
  const r = await render(<QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>);
  await r.findByTestId(mockSetUp ? PAGES[role] : 'nav-wizard');
  await act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });
}
const plays = async () => {
  mockPlayed.mockClear();
  await Promise.all(Object.values(HapticService).map((play) => play()));
  return mockPlayed.mock.calls.length;
};
const kept = (key: string, on: boolean) => AsyncStorage.setItem(key, JSON.stringify({ hapticsEnabled: on }));
const ALL = Object.keys(HapticService).length;

beforeEach(async () => {
  mockSetUp = true;
  await AsyncStorage.clear();
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  setHapticsEnabled(true);
});
afterEach(cleanup);

it.each(['coach', 'owner'])('a %s who turned haptics off feels none on the pages of a coach, whatever the client switch of this phone says', async (role) => {
  await kept('gp_coach_settings_u1', false);
  await kept('gp_client_settings', true);
  await refreshEnabled();
  await open('u1', role);
  expect(await plays()).toBe(0);
});

it('a coach who left them on feels all of them, also on a phone where the client switch is off', async () => {
  await kept('gp_client_settings', false);
  await refreshEnabled();
  await open('u1', 'coach');
  expect(await plays()).toBe(ALL);
});

it('a person who is both keeps one switch per role: each rules the pages of its own role', async () => {
  await kept('gp_coach_settings_u1', false);
  await kept('gp_client_settings', true);
  await refreshEnabled();
  await open('u1', 'coach');
  expect(await plays()).toBe(0);
  await cleanup();
  await open('u1', 'student');
  expect(await plays()).toBe(ALL);
  await cleanup();
  await kept('gp_client_settings', false);
  await refreshEnabled();
  expect(await plays()).toBe(0);
});

it('the pages of the coach\'s setup follow the same switch', async () => {
  mockSetUp = false;
  await kept('gp_coach_settings_u1', false);
  await open('u1', 'coach');
  expect(await plays()).toBe(0);
});

it('the switch of another coach on this phone is not this coach\'s', async () => {
  await kept('gp_coach_settings_u2', false);
  await open('u1', 'coach');
  expect(await plays()).toBe(ALL);
});

it('no file but the service calls expo-haptics or the vibration of React Native', () => {
  const src = path.join(__dirname, '..');
  const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__') && !f.includes('__mocks__'));
  expect(files.length).toBeGreaterThan(800);
  const found = files.filter((f) => {
    const { importedFiles } = ts.preProcessFile(fs.readFileSync(path.join(src, f), 'utf8'), true, true);
    return importedFiles.some((i) => i.fileName === 'expo-haptics') || /\bVibration\b/.test(fs.readFileSync(path.join(src, f), 'utf8'));
  });
  expect(found.map((f) => f.split(path.sep).join('/'))).toEqual(['ui/haptics/haptics.service.ts']);
});
