/**
 * LS seat, growth-project-mobile#1236 round 1. Never merge. What the crash report is told, letter by letter: the real
 * App.tsx, gate and saved cache, the app's own services/sentry with its filters; only the library that sends is a
 * stand-in, which puts the person, a request and the trail on every report as the library does.
 */
type Step = () => Promise<unknown>;
const mockWell: Step = async () => undefined;
const mockPhone = { fonts: mockWell, database: mockWell, channels: mockWell, removal: mockWell, read: mockWell };
const mockSecure: Record<string, string | null> = {};
const mockSent: Record<string, unknown>[] = [];
jest.mock('@sentry/react-native', () => {
  process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://key@o1.ingest.example.org/1';
  type Ev = Record<string, unknown>;
  let options: { beforeSend?: (e: Ev) => Ev } = {};
  let user: unknown = null;
  type Scope = { extra: Ev; tags: Ev; steps: ((e: Ev) => Ev)[]; setExtra: (k: string, v: unknown) => void; setTag: (k: string, v: unknown) => void; addEventProcessor: (f: (e: Ev) => Ev) => void };
  const fresh = (): Scope => { const s: Scope = { extra: {}, tags: {}, steps: [], setExtra: (k, v) => { s.extra[k] = v; }, setTag: (k, v) => { s.tags[k] = v; }, addEventProcessor: (f) => { s.steps.push(f); } }; return s; };
  let scope = fresh();
  return {
    init: (o: typeof options) => { options = o; },
    wrap: (c: unknown) => c,
    setUser: (u: unknown) => { user = u; },
    setTag: () => undefined, setContext: () => undefined, addBreadcrumb: () => undefined,
    withScope: (run: (s: Scope) => void) => { const before = scope; scope = fresh(); run(scope); scope = before; },
    captureException: (err: Error & { cause?: unknown }) => {
      let e: Ev = {
        exception: { values: [{ type: err.name, value: err.message, ...(err.cause ? { cause: String(err.cause) } : {}) }] }, user, extra: { ...scope.extra }, tags: { ...scope.tags },
        request: { url: 'https://api.example.org/clients/user-B?email=b@example.com' }, breadcrumbs: [{ category: 'console', message: 'Bea b@example.com' }, { category: 'fetch', data: { url: 'https://api.example.org/clients/user-B', method: 'GET' } }],
      };
      for (const step of scope.steps) e = step(e);
      mockSent.push(JSON.parse(JSON.stringify(options.beforeSend ? options.beforeSend(e) : e)));
    },
  };
});
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), loadAsync: () => mockPhone.fonts() }));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    const db = await jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync();
    return { ...db, execAsync: async (sql: string) => { await mockPhone.database(); return db.execAsync(sql); } };
  },
}));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(), setNotificationCategoryAsync: jest.fn(() => mockPhone.channels()),
  getPermissionsAsync: jest.fn(async () => ({ status: 'undetermined' })),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })), addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null), clearLastNotificationResponseAsync: jest.fn(async () => undefined), AndroidImportance: {},
}));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(async () => true), hideAsync: jest.fn(async () => undefined) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('posthog-react-native', () => ({ __esModule: true, default: jest.fn(), PostHogProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../services/otaUpdateTags', () => ({ reportOtaUpdateLaunch: jest.fn() }));
jest.mock('../services/timezoneSync', () => ({ installTimezoneResyncOnForeground: jest.fn(() => () => undefined), syncDeviceTimezone: jest.fn(async () => undefined) }));
jest.mock('../services/appLifecycleEvents', () => ({ installBackgroundedEvent: jest.fn(() => () => undefined), trackInstallOrUpdate: jest.fn(async () => undefined) }));
jest.mock('../services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn(async (k: string) => mockSecure[k] ?? null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined) },
}));
jest.mock('../services/authActions', () => ({ signOut: jest.fn(async () => {}) }));
jest.mock('../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => ({ data: { is_complete: true } })), post: jest.fn(async () => ({ data: {} })) }, usersApi: { updatePushToken: jest.fn(async () => undefined) },
}));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true, default: { getInitialURL: jest.fn(async () => null), addEventListener: jest.fn(() => ({ remove: jest.fn() })), openURL: jest.fn(async () => true) },
}));
function mockPage(testID: string) {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID }, testID);
}
jest.mock('../navigation/CoachNavigator', () => mockPage('nav-coach'));
jest.mock('../navigation/AuthNavigator', () => mockPage('nav-auth'));
jest.mock('../navigation/ClientNavigator', () => () => null);
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../navigation/ConsultationOnboardingNavigator', () => () => null);
jest.mock('../navigation/CoachWizardNavigator', () => () => null);
jest.mock('../navigation/NameAskNavigator', () => () => null);
jest.mock('../screens/consultation/AgeCheckScreen', () => ({ AgeCheckNavigator: () => null }));
jest.mock('../screens/client/Day1WinScreen', () => () => null);
jest.mock('../components/OfflineBanner', () => () => null);
jest.mock('../components/PackageSelectionSheet', () => () => null);
jest.mock('../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn() }));
jest.mock('../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../services/firstWinApi', () => ({ firstWinApi: { getStatus: jest.fn() }, WinType: {} }));
jest.mock('../services/foodLogQueue', () => ({ flush: jest.fn(async () => undefined) }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }), isEffectivelyOnline: () => true }));
jest.mock('../screenshots', () => ({ installAxiosMockAdapter: jest.fn(), isScreenshotMode: () => false, seedDemoUser: jest.fn(), ScreenshotNavigator: () => null }));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../entitlements/EntitlementProvider', () => ({ EntitlementProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({ DunningLockoutProvider: ({ children }: { children: unknown }) => children }));

import React from 'react';
import { act, cleanup, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import App from '../../App';
import { setSentryUser } from '../services/sentry';
import { queryClient } from '../services/queryClient';
import { setPhoneLetters } from '../ui/text/FitText';
import { leaveCache, spoilLeft } from '../testSupport/leftCache';

jest.setTimeout(60_000);
const BEA = { id: 'user-B', email: 'b@example.com', role: 'coach', name: 'Bea' };
const never: Step = () => new Promise(() => undefined);
const says = (text: string): Step => async () => { throw new Error(text); };
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 250) await act(async () => { await pass(250); }); };

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  Object.assign(mockPhone, { fonts: mockWell, database: mockWell, channels: mockWell, removal: mockWell, read: mockWell });
  setPhoneLetters(false);
  mockSecure.supabase_token = 'session of user-B';
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(BEA));
  const remove = AsyncStorage.removeItem.bind(AsyncStorage);
  const read = AsyncStorage.getItem.bind(AsyncStorage);
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (k: string) => { if (k.startsWith('TGP_RQ_CACHE_V1')) await mockPhone.removal(); return remove(k); });
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (k: string) => { if (k.startsWith('TGP_RQ_CACHE_V1')) await mockPhone.read(); return read(k); });
});
afterEach(async () => {
  jest.restoreAllMocks();
  await cleanup();
  await act(async () => { await pass(3000); });
  jest.useRealTimers();
});
/** The app is opened by Bea, whose id the crash report knows from the sign-in; everything told in thirty seconds. */
async function told() {
  mockSent.length = 0;
  setSentryUser({ id: BEA.id });
  const r = await render(<App />);
  await wait(30_000);
  expect(r.queryByTestId('nav-coach')).not.toBeNull();
  process.stderr.write(`TOLD| ${expect.getState().currentTestName}: ${JSON.stringify(mockSent)}\n`);
  return mockSent;
}
const BROKEN = { exception: { values: [{ type: 'Error', value: 'The saved cache could not be read and is removed' }] }, extra: {}, tags: {} };
const step = (value: string, extra: object, type = 'StartupTimeoutError') => ({ exception: { values: [{ type, value }] }, extra });

it('a well phone: nothing', async () => { await leaveCache('user-B', BEA, () => undefined, pass); expect(await told()).toEqual([]); });

it.each<[string, () => Promise<unknown>]>([
  ['with null among its reads', () => spoilLeft('user-B', (f) => { f.clientState.queries.push(null); })],
  ['cut in the middle', () => spoilLeft('user-B', (f) => JSON.stringify(f).slice(0, 250))],
  ['whose letters hold the person', () => spoilLeft('user-B', () => 'Bea b@example.com user-B 182 lb')],
  ['with a name where the time is read', () => spoilLeft('user-B', (f) => { (f.clientState as unknown as { queries: unknown }).queries = 'Bea b@example.com user-B'; })],
  ['the phone refuses to read', async () => { mockPhone.read = says('SQLITE_IOERR reading TGP_RQ_CACHE_V1:user-B for b@example.com'); }],
])('a file %s: one report, the sentence and nothing else', async (_what, spoil) => {
  await leaveCache('user-B', BEA, () => undefined, pass);
  await spoil();
  expect(await told()).toEqual([BROKEN]);
});

it('a broken file and a removal that never answers: still one report', async () => {
  await leaveCache('user-B', BEA, () => undefined, pass);
  await spoilLeft('user-B', (f) => { f.clientState.queries.push(null); });
  mockPhone.removal = never;
  expect(await told()).toEqual([BROKEN]);
});

it('an old file, and one that is not there: nothing', async () => {
  expect(await told()).toEqual([]);
});

it.each<[string, () => void, object[]]>([
  ['the fonts never answer', () => { mockPhone.fonts = never; }, [step('Startup step "fonts" did not answer within 4000 ms', { phase: 'fonts' })]],
  ['a font fails', () => { mockPhone.fonts = says('Failed to download asset for font "Inter_400Regular"'); }, [step('Failed to download asset for font "Inter_400Regular"', { phase: 'fonts' }, 'Error')]],
  ['the database never answers', () => { mockPhone.database = never; }, [step('Startup step "local database" did not answer within 8000 ms', { phase: 'initApp', step: 'local database' })]],
  ['the database fails', () => { mockPhone.database = says('unable to open database file'); }, [step('unable to open database file', { phase: 'initApp', step: 'local database' }, 'Error')]],
  ['the channels never answer', () => { mockPhone.channels = never; }, [step('Startup step "notification channels" did not answer within 8000 ms', { phase: 'initApp', step: 'notification channels' })]],
  ['PROBE a channel fails', () => { mockPhone.channels = says('no channel'); }, [step('no channel', { phase: 'initApp', step: 'notification channels' }, 'Error')]],
])('%s: one report, with the step and no name, address, request or trail', async (_what, fault, wanted) => {
  fault();
  const sent = await told();
  expect(sent).toEqual(wanted.map((w) => expect.objectContaining(w)));
  expect(JSON.stringify(sent)).not.toMatch(/Bea|example\.com/);
});
