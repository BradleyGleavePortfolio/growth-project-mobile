jest.mock('../services/queryClient', () => jest.requireActual('../services/c1removalbounded.queryClient'));
jest.mock('../services/PersistedQueryCacheGate', () => jest.requireActual('../services/c1removalbounded.Gate'));
/**
 * LS lens copy of the head of the builder's file. APP-OPENS-M - the app opens whatever the last session left on the phone. Found by the LO lens in round 3 of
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
  const { queryClient } = jest.requireActual('../services/c1removalbounded.queryClient');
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
import * as base from '../services/lsao1Base.queryClient';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent } from '@testing-library/react-native';
import { secureStorage } from '../services/secureStorage';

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


const HOUR = 3600_000;
const never = () => new Promise<never>(() => undefined);
/** A page with two reads: one answered, one still open, the app ended (AUDIT 8039612575 of growth-project-mobile#1200). */
async function twoReads(make: typeof base.createIdentityPersistence, userId: string, me: unknown) {
  const client = new QueryClient({ defaultOptions: queryClient.getDefaultOptions() });
  const kept = make(userId, { client });
  await kept.restore();
  void client.prefetchQuery({ queryKey: ['open'], queryFn: never });
  void client.prefetchQuery({ queryKey: ['me'], queryFn: async () => { await new Promise((r) => setTimeout(r, 300)); return me; } });
  await pass(1600);
  kept.retire();
  await pass(50);
  await kept.drain();
  client.clear();
}
it.each([0, 20, 23, 25])('a page with two reads, one still open, ended by the build before this one: %s hours later the app opens', async (hours) => {
  await signedIn(BEA);
  await twoReads(base.createIdentityPersistence, 'user-B', BEA);
  expect(JSON.stringify(await readLeft('user-B'))).toContain('"promise":{}');
  jest.setSystemTime(Date.now() + hours * HOUR);
  expect((await open())()).toBe(hours < 24 ? 'Bea' : 'nothing kept');
});
it.each([0, 20, 23, 25])('the same ended by this build: %s hours later the app opens', async (hours) => {
  await signedIn(BEA);
  const { createIdentityPersistence } = jest.requireActual('../services/c1removalbounded.queryClient');
  await twoReads(createIdentityPersistence, 'user-B', BEA);
  jest.setSystemTime(Date.now() + hours * HOUR);
  expect((await open())()).toBe(hours < 24 ? 'Bea' : 'nothing kept');
});
it('both people have a file of the build before with a read that ran: A in, signed out by the event, B in', async () => {
  await twoReads(base.createIdentityPersistence, 'user-A', ANA);
  await twoReads(base.createIdentityPersistence, 'user-B', BEA);
  await signedIn(ANA);
  const seen = await open();
  expect(seen()).toBe('Ana');
  await signedIn(null);
  await act(async () => { mockAuthChanged.forEach((run) => run()); await pass(20_000); });
  expect(seen()).toBe('auth');
  await signedIn(BEA);
  await act(async () => { mockAuthChanged.forEach((run) => run()); await pass(20_000); });
  expect(seen()).toBe('nothing kept');
  expect(JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state.data) ?? '')).not.toContain('Ana');
});
it('PROBE root removal hangs: what stands on the phone, after Try again, and at the next start', async () => {
  await signedIn(BEA);
  await leaveCache('user-B', BEA, () => undefined, pass);
  await spoilLeft('user-B', (file) => { file.clientState.queries.push(null); });
  const spy = jest.spyOn(AsyncStorage, 'removeItem').mockImplementation((k: string) => (k.startsWith('TGP_RQ') ? never() : Promise.resolve()));
  const seen = await open();
  const first = seen();
  await closed();
  const second = (await open())();
  spy.mockRestore();
  expect([first, second]).toEqual(['nothing kept', 'nothing kept']);
});
it('PROBE root clear throws twice, Try again, the stored session is slow, Try again: whose page', async () => {
  await leaveCache('user-A', ANA, () => undefined, pass);
  await signedIn(ANA);
  const r = await render(<QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>);
  await settle();
  expect(r.getByTestId('nav-coach').props.children).toBe('Ana');
  const spy = jest.spyOn(queryClient, 'clear').mockImplementation(() => { throw new Error('x'); });
  await signedIn(BEA);
  await act(async () => { mockAuthChanged.forEach((run) => run()); await pass(1000); });
  await settle();
  expect(r.queryByTestId('nav-coach')).toBeNull();
  spy.mockRestore();
  (secureStorage.getItem as jest.Mock).mockImplementationOnce(never);
  await act(async () => { fireEvent.press(r.getByTestId('startup-error-retry')); await pass(9000); });
  await settle();
  expect(r.getByTestId('startup-error-line').props.children).toBe("I couldn't open your account on this phone. Nothing is lost.");
  await act(async () => { fireEvent.press(r.getByTestId('startup-error-retry')); await pass(1000); });
  await settle();
  expect(r.queryByTestId('nav-coach')?.props.children).toBe('nothing kept');
});
void CLOSED_WHILE;
