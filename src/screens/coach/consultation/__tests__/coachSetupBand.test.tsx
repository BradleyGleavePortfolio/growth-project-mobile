/**
 * COACH-START-C-M part 2: the strip behind the clock. The setup is drawn straight under the root navigator, in no screen,
 * so a render inside a test navigator would look right and the phone be wrong. Here the real RootNavigator opens it, with
 * the app's own strip over it (StatusBarBand, App.tsx).
 */
const mockSecure: Record<string, string | null> = { supabase_token: 'jwt-C' };
jest.mock('../../../../services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn(async (k: string) => mockSecure[k] ?? null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined) },
}));
const mockCall = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (url: string) => mockCall('get', url), put: (url: string) => mockCall('put', url), post: (url: string) => mockCall('post', url) },
}));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: { getInitialURL: async () => null, addEventListener: () => ({ remove: jest.fn() }), openURL: jest.fn() },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  NavigationContainer: ({ children }: { children: unknown }) => children,
  createNavigationContainerRef: () => ({ isReady: () => true, navigate: jest.fn(), resetRoot: jest.fn(), getCurrentRoute: () => undefined, addListener: () => () => undefined, current: null }),
}));
function mockScreen(testID: string) {
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => createElement(Text, { testID }, testID);
}
jest.mock('../../../../navigation/AuthNavigator', () => mockScreen('nav-auth'));
jest.mock('../../../../navigation/CoachNavigator', () => mockScreen('nav-coach'));
jest.mock('../../../../navigation/ClientNavigator', () => mockScreen('nav-client'));
jest.mock('../../../../navigation/OnboardingNavigator', () => () => null);
jest.mock('../../../../navigation/Day1OnboardingNavigator', () => () => null);
jest.mock('../../../../components/OfflineBanner', () => () => null);
jest.mock('../../../../components/PackageSelectionSheet', () => () => null);
jest.mock('../../../../screens/client/Day1WinScreen', () => () => null);
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn(async () => undefined) }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn() }));
jest.mock('../../../../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../../../../services/foodLogQueue', () => ({ flush: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }), isEffectivelyOnline: () => true }));
jest.mock('../../../../screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../../../../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../../../../entitlements/EntitlementProvider', () => ({ EntitlementProvider: ({ children }: { children: unknown }) => children }));
/** Held once the root has read the account: the wizard's own first wait then stands. */
let mockHeld: Promise<void> | null = null;
jest.mock('../../../../lib/userCache', () => {
  const actual = jest.requireActual('../../../../lib/userCache');
  return { ...actual, readUserCache: async () => { await mockHeld; return actual.readUserCache(); } };
});

import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RootNavigator from '../../../../navigation/RootNavigator';
import { StatusBarBand, STATUS_BAR_BONE } from '../../../../components/StatusBarBand';
import { queryClient } from '../../../../services/queryClient';
import { lightTokens } from '../../../../theme/tokens';
import { draftKey } from '../../../../lib/coachConsultation/draft';
import { STARTUP_STEP_TIMEOUT_MS } from '../../../../lib/startupTimebox';
import CoachConsultationFlow from '../CoachConsultationFlow';
import { STEP_COMPONENTS } from '../registry';

const FOREST = lightTokens.surface.forestBand;
const FULL = { display_name: 'Cass Reyes', clients_today: '1_10' };
const METRICS = { insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } };
const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const notThere = () => Promise.reject(Object.assign(new Error('nf'), { response: { status: 404 } }));
const wait = () => { let go: () => void = () => undefined; const held = new Promise<void>((done) => { go = done; }); return { held, go: () => act(async () => { go(); await held; }) }; };

type R = Awaited<ReturnType<typeof render>>;
const band = (r: R) => (StyleSheet.flatten(r.getByTestId('status-bar-band').props.style) as { backgroundColor?: string }).backgroundColor;
const under = (children: React.ReactNode) => render(
  <SafeAreaProvider initialMetrics={METRICS}><QueryClientProvider client={queryClient}><StatusBarBand />{children}</QueryClientProvider></SafeAreaProvider>,
);
const keep = (step: string, answers: object = FULL) =>
  AsyncStorage.setItem(draftKey('coach-C'), JSON.stringify({ v: 1, step, answers, synced: false, updatedAt: '2026-12-23T19:00:00.000Z' }));

let done = false;
let answer: Record<string, () => Promise<unknown>> = {};
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify({ id: 'coach-C', email: 'c@example.com', role: 'coach', name: 'Cass Reyes' }));
  [done, mockHeld, answer] = [false, null, {}];
  mockCall.mockReset().mockImplementation((_how: string, url: string) => answer[url]?.() ?? (url === '/coach/onboarding' ? Promise.resolve({ data: { is_complete: done } }) : notThere()));
});
afterEach(() => { jest.useRealTimers(); });

it('from the first wait to the last page the strip is forest, and the coach app gets its own back', async () => {
  const [account, consult, finish] = [wait(), wait(), wait()];
  answer['/coach/onboarding'] = async () => { mockHeld = account.held; return { data: { is_complete: done } }; };
  answer['/coach/consultation'] = async () => { await consult.held; return notThere(); };
  answer['/coach/consultation/complete'] = async () => { await finish.held; done = true; return { data: {} }; };
  const r = await under(<RootNavigator />);
  const seen: string[] = [];
  const see = (what: string, there: unknown) => { expect([what, !!there]).toEqual([what, true]); seen.push(`${what} ${band(r)}`); };
  await later(500);
  see('first wait', r.queryByLabelText('Loading your setup'));
  await account.go();
  await later(100);
  see('wait of the flow', r.queryByLabelText('Loading your practice setup'));
  await consult.go();
  await later(500);
  see('welcome', r.queryByTestId('coach-consult-K0'));
  await fireEvent.press(r.getByTestId('coach-consult-K0-cta'));
  await later(500);
  see('Your card', r.queryByTestId('coach-consult-K1'));
  await fireEvent.press(r.getByTestId('coach-consult-finish-later'));
  await later(500);
  see('pause', r.queryByTestId('coach-consult-paused'));
  await r.unmount();
  mockHeld = null;
  await keep('K8');
  const again = await under(<RootNavigator />);
  await later(500);
  expect(band(again)).toBe(FOREST);
  await fireEvent.press(again.getByTestId('k8-show-me-around'));
  expect([again.getByTestId('k8-show-me-around').props.accessibilityState.busy, band(again)]).toEqual([true, FOREST]);
  await finish.go();
  await later(500);
  expect(again.queryByTestId('nav-coach')).toBeTruthy();
  expect(band(again)).toBe(STATUS_BAR_BONE);
  expect(seen).toEqual(['first wait', 'wait of the flow', 'welcome', 'Your card', 'pause'].map((what) => `${what} ${FOREST}`));
});

it('no answer from the server on the last page, then none at all: the strip stays forest on the page that could not save', async () => {
  await keep('K8');
  answer['/coach/consultation/complete'] = () => Promise.reject(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', request: {} }));
  const r = await under(<RootNavigator />);
  await later(500);
  await fireEvent.press(r.getByTestId('k8-show-me-around'));
  await later(500);
  expect([!!r.queryByTestId('coach-consult-problem'), band(r)]).toEqual([true, FOREST]);
  await fireEvent.press(r.getByTestId('coach-consult-problem-link'));
  expect([!!r.queryByTestId('coach-step-K8'), band(r)]).toEqual([true, FOREST]);
});

it('offline from the start: forest while it waits its 8 seconds, then the saved step opens on the same green', async () => {
  await keep('K4');
  answer['/coach/consultation'] = () => new Promise(() => undefined);
  const r = await under(<RootNavigator />);
  await later(500);
  expect([!!r.queryByTestId('coach-consult-loading'), band(r)]).toEqual([true, FOREST]);
  await later(STARTUP_STEP_TIMEOUT_MS + 100);
  expect([!!r.queryByTestId('coach-consult-K4'), band(r)]).toEqual([true, FOREST]);
});

it('while it saves on a page of its own (a build without the last page) the strip is forest', async () => {
  await keep('K1');
  const r = await under(<CoachConsultationFlow userId="coach-C" user={null} onComplete={jest.fn()} steps={{ K1: STEP_COMPONENTS.K1 }}
    api={{ load: async () => null, saveDraft: async () => 'saved', complete: () => new Promise(() => undefined) }} />);
  await later(500);
  await fireEvent.press(r.getByTestId('coach-consult-K1-cta'));
  expect([!!r.queryByTestId('coach-consult-saving'), band(r)]).toEqual([true, FOREST]);
});
