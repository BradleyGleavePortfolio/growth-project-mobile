jest.mock('../services/queryClient', () => jest.requireActual('../services/n5draindropsretired.queryClient'));
jest.mock('../services/PersistedQueryCacheGate', () => jest.requireActual('../services/n5draindropsretired.Gate'));
/**
 * APP-OPENS-M - the app opens whatever the last session left on the phone. Found by the LO lens in round 3 of
 * growth-project-mobile#1200 (follow-up F1): the app was closed while a read had no answer, and the next start stood at
 * "I couldn't reach the server. Your answers are safe." until the file was 24 hours old.
 *
 * Real parts: RootNavigator, the gate, the shared query client, its saved cache, the seal, the library. The files are
 * written by the app's own cache (testSupport/leftCache). Network and native parts are stand-ins, as in
 * rootNavigatorPersistedCacheGate.test.tsx.
 */
const mockSecure: Record<string, string | null> = {};
const mockAuthChanged: (() => void)[] = [];
jest.mock('../services/secureStorage', () => ({
  secureStorage: {
    getItem: jest.fn(async (k: string) => mockSecure[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { mockSecure[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete mockSecure[k]; }),
  },
}));
jest.mock('../services/authActions', () => ({ signOut: jest.fn(async () => {}) }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: { is_complete: true } })), post: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: { getInitialURL: jest.fn(async () => null), addEventListener: jest.fn(() => ({ remove: jest.fn() })), openURL: jest.fn(async () => true) },
}));
jest.mock('@react-navigation/native', () => {
  const React = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    NavigationContainer: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    createNavigationContainerRef: () => ({ isReady: () => true, navigate: jest.fn(), resetRoot: jest.fn(), current: null }),
  };
});
jest.mock('../navigation/AuthNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-auth' }, 'auth');
});
jest.mock('../navigation/CoachNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { queryClient } = jest.requireActual('../services/n5draindropsretired.queryClient');
  // The first page says whose data it finds in memory as it comes on.
  return () => React.createElement(Text, { testID: 'nav-coach' }, queryClient.getQueryData(['me'])?.name ?? 'nothing kept');
});
jest.mock('../navigation/ClientNavigator', () => () => null);
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../navigation/CoachWizardNavigator', () => () => null);
jest.mock('../navigation/Day1OnboardingNavigator', () => () => null);
jest.mock('../components/OfflineBanner', () => () => null);
jest.mock('../components/PackageSelectionSheet', () => () => null);
jest.mock('../screens/client/Day1WinScreen', () => () => null);
jest.mock('../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn() }));
jest.mock('../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../services/firstWinApi', () => ({ firstWinApi: { getStatus: jest.fn().mockResolvedValue({ data: { completed: true } }) }, WinType: {} }));
jest.mock('../services/foodLogQueue', () => ({ flush: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }), isEffectivelyOnline: () => true }));
jest.mock('../utils/authEvents', () => ({
  authEvents: { onAuthChange: jest.fn((run: () => void) => { mockAuthChanged.push(run); return () => {}; }), on: jest.fn(() => () => {}), emit: jest.fn() },
}));
jest.mock('../screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../entitlements/EntitlementProvider', () => ({ EntitlementProvider: ({ children }: { children: unknown }) => children }));

import React from 'react';
import { act, cleanup, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider, onlineManager } from '@tanstack/react-query';
import RootNavigator from '../navigation/RootNavigator';
import { persisterKeyForUser, queryClient } from '../services/queryClient';
import { CLOSED_WHILE, leaveCache, readLeft, spoilLeft } from '../testSupport/leftCache';

const ANA = { id: 'user-A', email: 'a@example.com', role: 'coach', name: 'Ana' };
const BEA = { id: 'user-B', email: 'b@example.com', role: 'coach', name: 'Bea' };
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const settle = () => act(async () => { await pass(20_000); });

async function signedIn(person: typeof ANA | null) {
  if (person) mockSecure.supabase_token = `session of ${person.id}`;
  else delete mockSecure.supabase_token;
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(person));
}
/** Opens the app, waits 20 seconds and says what stands on the phone. */
async function open() {
  const r = await render(<QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>);
  await settle();
  return () => {
    const line = r.queryByTestId('nav-coach') ?? r.queryByTestId('nav-auth') ?? r.queryByTestId('startup-error-line');
    return line ? line.props.children : 'still loading';
  };
}
async function closed() {
  await cleanup();
  await act(async () => { await pass(3000); });
  queryClient.clear();
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  mockAuthChanged.length = 0;
});
afterEach(async () => {
  await closed();
  onlineManager.setOnline(true);
  jest.useRealTimers();
});

it.each(Object.keys(CLOSED_WHILE))('closed while %s: the next two starts open with what was kept', async (what) => {
  await signedIn(BEA);
  if (what === 'a read waits for a signal') onlineManager.setOnline(false);
  await leaveCache('user-B', BEA, CLOSED_WHILE[what], pass);
  onlineManager.setOnline(true);
  expect((await open())()).toBe('Bea');
  await closed();
  expect((await open())()).toBe('Bea');
});

it.each<[string, Parameters<typeof spoilLeft>[1]]>([
  ['is cut in the middle', (file) => JSON.stringify(file).slice(0, 200)],
  ['has a read without a state', (file) => { delete (file.clientState.queries[1] as { state?: unknown }).state; }],
  ['holds null among the reads', (file) => { file.clientState.queries.push(null); }],
])('a file that %s: the app opens without it, and the next start finds a good one', async (_what, spoil) => {
  await signedIn(BEA);
  await leaveCache('user-B', BEA, (client) => void client.setQueryData(['habits'], []), pass);
  await spoilLeft('user-B', spoil);
  expect((await open())()).toBe('nothing kept');
  await act(async () => { queryClient.setQueryData(['me'], BEA); await pass(1500); });
  expect((await readLeft('user-B')).clientState.queries.map((q: { queryKey: unknown }) => q.queryKey)).toEqual([['me']]);
  await closed();
  expect((await open())()).toBe('Bea');
});

it('a sealed file that lost its second half: the app opens', async () => {
  await signedIn(BEA);
  await leaveCache('user-B', BEA, () => undefined, pass);
  const key = persisterKeyForUser('user-B');
  const sealed = (await AsyncStorage.getItem(key))!;
  await AsyncStorage.setItem(key, sealed.slice(0, sealed.length / 2));
  expect((await open())()).toBe('nothing kept');
});

it('two people on one phone, each closed in the middle of a read: both get in, and neither meets the other', async () => {
  const shut = CLOSED_WHILE['a read runs and another one was answered since'];
  await leaveCache('user-B', BEA, shut, pass);
  await leaveCache('user-A', ANA, shut, pass);
  await signedIn(ANA);
  const seen = await open();
  expect(seen()).toBe('Ana');
  // The next one signs in without a sign-out in between: only the own file is read.
  await signedIn(BEA);
  await act(async () => { mockAuthChanged.forEach((run) => run()); await pass(20_000); });
  expect(seen()).toBe('Bea');
  expect(JSON.stringify(await readLeft('user-B'))).not.toContain('Ana');
  // Signed out: the way in stands, and nothing of either is left.
  await signedIn(null);
  await act(async () => { mockAuthChanged.forEach((run) => run()); await pass(20_000); });
  expect(seen()).toBe('auth');
  expect((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('TGP_RQ_CACHE_V1'))).toEqual([]);
});
