jest.mock('../services/queryClient', () => jest.requireActual('../services/queryClient.fix2'));
/**
 * S6-P1 — RootNavigator is the identity authority for the persisted query
 * cache (REQUIRED post-fix suite).
 *
 * Renders the REAL RootNavigator with the real `lib/userCache` (AsyncStorage
 * shim), real `queryClient`, real `PersistedQueryCacheGate`; collaborators
 * that touch network/native are mocked exactly as in
 * rootNavigatorAcceptLink.test.tsx.
 *
 * Pins parent decision (b): the committed bootstrap result — token present AND
 * user readable — is the only thing that may authorize restoring a user's
 * persisted queries. A cached user whose token is missing must NOT have their
 * cache read, and the auth stack must render with an empty cache.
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
    NavigationContainer: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    createNavigationContainerRef: () => ({
      isReady: () => true,
      navigate: jest.fn(),
      resetRoot: jest.fn(),
      current: null,
    }),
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
  const { queryClient } = jest.requireActual('../services/queryClient.fix2');
  // The private surface reports what it can see from the cache at mount.
  return () => {
    const me = queryClient.getQueryData(['me']);
    return React.createElement(Text, { testID: 'nav-coach' }, me ? JSON.stringify(me) : 'none');
  };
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
jest.mock('../services/firstWinApi', () => ({
  firstWinApi: { getStatus: jest.fn().mockResolvedValue({ data: { completed: true } }) },
  WinType: {},
}));
jest.mock('../services/foodLogQueue', () => ({ flush: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
  isEffectivelyOnline: () => true,
}));
jest.mock('../utils/authEvents', () => ({
  authEvents: { onAuthChange: jest.fn(() => () => {}), on: jest.fn(() => () => {}), emit: jest.fn() },
}));
jest.mock('../screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
const mockIdentify = jest.fn();
jest.mock('../lib/analytics', () => ({ identify: (...a: unknown[]) => mockIdentify(...a), track: jest.fn() }));
jest.mock('../entitlements/EntitlementProvider', () => ({
  EntitlementProvider: ({ children }: { children: unknown }) => children,
}));

import React from 'react';
import { render, act, waitFor, cleanup, fireEvent } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider, dehydrate } from '@tanstack/react-query';
import { openCacheValue } from '../services/queryCacheCrypto';
import RootNavigator from '../navigation/RootNavigator';
import { createIdentityPersistence, queryClient, persisterKeyForUser, QUERY_CACHE_BUSTER, QUERY_CACHE_KEY_PREFIX } from '../services/queryClient';
import { PERSISTED_CACHE_RESTORE_TIMEOUT_MS } from '../services/PersistedQueryCacheGate';
import {
  clearCoachRecoveryGate,
  clearRoleSelectionPending,
  markRoleSelectionPending,
  writeCoachRecoveryGate,
} from '../lib/roleSelectionGate';

const COACH_B = { id: 'user-B', email: 'b@example.com', role: 'coach', name: 'Bea' };
const KEY_B = persisterKeyForUser('user-B');

function blob(data: unknown): string {
  const tmp = new QueryClient();
  tmp.setQueryData(['me'], data);
  const clientState = dehydrate(tmp);
  tmp.clear(); // drop the throwaway client's gc timer (test-owned real handle that kept Jest alive)
  return JSON.stringify({ buster: QUERY_CACHE_BUSTER, timestamp: Date.now(), clientState });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  queryClient.clear();
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  jest.restoreAllMocks();
});
afterEach(async () => {
  await cleanup();
});

const mount = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <RootNavigator />
    </QueryClientProvider>,
  );


describe('LO round 3: the app was closed while a read was under way', () => {
  it.each([['no read under way', false], ['a read under way', true]])('%s: the next start opens the app', async (_name, waits) => {
    jest.useFakeTimers();
    try {
      mockSecure['supabase_token'] = 'jwt-B';
      await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(COACH_B));
      // Yesterday, by the app's own saved cache.
      const old = new QueryClient(); const kept = createIdentityPersistence('user-B', { client: old });
      await kept.restore();
      old.setQueryData(['me'], COACH_B);
      if (waits) void old.prefetchQuery({ queryKey: ['scheduling', 'timezone'], queryFn: () => new Promise(() => undefined) });
      await jest.advanceTimersByTimeAsync(100); old.setQueryData(['habits'], []); // another read of the page is answered meanwhile
      await jest.advanceTimersByTimeAsync(3000); await kept.drain(); await jest.advanceTimersByTimeAsync(50); kept.retire(); await kept.drain(); old.clear();
      const file = JSON.parse(await openCacheValue((await AsyncStorage.getItem(KEY_B))!));
      expect(file.clientState.queries.map((q: any) => [q.queryKey[0], q.state.status, 'promise' in q])).toEqual([['me', 'success', false], ...(waits ? [['scheduling', 'pending', false]] : []), ['habits', 'success', false]]);
      const seen: unknown[] = [];
      for (const hours of [10, 10, 5]) {
        jest.setSystemTime(Date.now() + hours * 3600_000);
        queryClient.clear();
        const r = await mount();
        await act(async () => { await jest.advanceTimersByTimeAsync(20_000); });
        const look = () => r.queryByTestId('nav-coach') ? `open, ${r.getByTestId('nav-coach').props.children === 'none' ? 'nothing kept' : 'with what was kept'}` : r.queryByTestId('startup-error-line') ? r.getByTestId('startup-error-line').props.children : 'spinner';
        seen.push(look());
        const again = r.queryByTestId('startup-error-retry');
        if (again) { await fireEvent.press(again); await act(async () => { await jest.advanceTimersByTimeAsync(20_000); }); seen.push(`after Try again: ${look()}`); }
        await cleanup(); await act(async () => { await jest.advanceTimersByTimeAsync(3000); });
      }
      console.log('ROOT', _name, JSON.stringify(seen));
      expect(seen).toEqual(['open, with what was kept', 'open, with what was kept', 'open, nothing kept']);
    } finally { jest.useRealTimers(); }
  });
});
