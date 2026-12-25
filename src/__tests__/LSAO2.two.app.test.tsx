/**
 * LS seat, growth-project-mobile#1236 round 1. Never merge. Two people on one phone through the real App.tsx, with every
 * limit of the start running out at random. The stand-ins are the builder's of appOpensSlowPhone.app.test.tsx.
 */
type Step = () => Promise<unknown>;
const mockWell: Step = async () => undefined;
/** What this phone does when it is asked for one of the four. */
const mockPhone = { fonts: mockWell, database: mockWell, channels: mockWell, removal: mockWell };
const mockSecure: Record<string, string | null> = {};
const mockAuthChanged: (() => void)[] = [];
/** Every first page as it comes on, so a page that is drawn a second time is seen. */
let mockNotice: object | null = null;
/** Whom the gate was drawn for last; the gate itself is the real one. */
const mockGate: { userId: string | null | undefined } = { userId: undefined };
const mockMet: [string, string[]][] = [];
let mockSlowRead = () => 1000;
const mockOwners = (client: { getQueryCache: () => { getAll: () => { state: { data?: unknown } }[] } }) =>
  [...new Set(client.getQueryCache().getAll().map((q) => (q.state.data as { owner?: string } | undefined)?.owner).filter(Boolean))] as string[];
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), loadAsync: () => mockPhone.fonts() }));
// The app keeps its open database from one start to the next in this file, so what it runs there waits as well.
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    const db = await jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync();
    return { ...db, execAsync: async (sql: string) => { await mockPhone.database(); return db.execAsync(sql); } };
  },
}));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationCategoryAsync: jest.fn(() => mockPhone.channels()),
  getPermissionsAsync: jest.fn(async () => ({ status: 'undetermined' })),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => mockNotice),
  clearLastNotificationResponseAsync: jest.fn(async () => undefined),
  AndroidImportance: {},
}));
const mockPictureGoes = jest.fn(async () => undefined);
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(async () => true), hideAsync: () => mockPictureGoes() }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('posthog-react-native', () => ({ __esModule: true, default: jest.fn(), PostHogProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../services/sentry', () => ({
  initSentry: jest.fn(), wrap: (component: unknown) => component, setSentryUser: jest.fn(), captureError: jest.fn(), captureErrorWithoutPii: jest.fn(),
}));
jest.mock('../services/otaUpdateTags', () => ({ reportOtaUpdateLaunch: jest.fn() }));
jest.mock('../services/timezoneSync', () => ({ installTimezoneResyncOnForeground: jest.fn(() => () => undefined), syncDeviceTimezone: jest.fn(async () => undefined) }));
jest.mock('../services/appLifecycleEvents', () => ({ installBackgroundedEvent: jest.fn(() => () => undefined), trackInstallOrUpdate: jest.fn(async () => undefined) }));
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
  usersApi: { updatePushToken: jest.fn(async () => undefined) },
}));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: { getInitialURL: jest.fn(async () => null), addEventListener: jest.fn(() => ({ remove: jest.fn() })), openURL: jest.fn(async () => true) },
}));
jest.mock('../services/PersistedQueryCacheGate', () => {
  const React = jest.requireActual('react');
  const actual = jest.requireActual('../services/PersistedQueryCacheGate');
  const Gate = (props: { userId: string | null | undefined }) => { mockGate.userId = props.userId; return React.createElement(actual.PersistedQueryCacheGate, props); };
  return { ...actual, __esModule: true, default: Gate, PersistedQueryCacheGate: Gate };
});
/** Each first page says whom the gate let in, and the owners of all it found in memory as it came on. */
jest.mock('../navigation/CoachNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { queryClient } = require('../services/queryClient');
  return () => {
    const [who] = React.useState(() => {
      const me = String(mockGate.userId);
      mockMet.push([me, mockOwners(queryClient)]);
      return me;
    });
    React.useEffect(() => {
      queryClient.setQueryData(['me'], { owner: who });
      queryClient.setQueryData(['private', mockMet.length % 3], { owner: who });
      void queryClient.prefetchQuery({ queryKey: ['slow', mockMet.length % 2], retry: false, staleTime: 0, queryFn: () => new Promise((r) => setTimeout(() => r({ owner: who }), mockSlowRead())) });
    }, [who]);
    return React.createElement(Text, { testID: 'nav-coach' }, who);
  };
});
jest.mock('../navigation/AuthNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { queryClient } = require('../services/queryClient');
  return () => { React.useState(() => mockMet.push(['nobody', mockOwners(queryClient)])); return React.createElement(Text, { testID: 'nav-auth' }, 'nobody'); };
});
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
jest.mock('../utils/authEvents', () => ({
  authEvents: { onAuthChange: jest.fn((run: () => void) => { mockAuthChanged.push(run); return () => {}; }), on: jest.fn(() => () => {}), emit: jest.fn() },
}));
jest.mock('../screenshots', () => ({ installAxiosMockAdapter: jest.fn(), isScreenshotMode: () => false, seedDemoUser: jest.fn(), ScreenshotNavigator: () => null }));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../entitlements/EntitlementProvider', () => ({ EntitlementProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({ DunningLockoutProvider: ({ children }: { children: unknown }) => children }));

import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import App from '../../App';
import { queryClient } from '../services/queryClient';
import { openCacheValue } from '../services/queryCacheCrypto';
import { setPushSession } from '../services/pushTapRouter';
import { setPhoneLetters } from '../ui/text/FitText';

const EVENINGS = Number(process.env.LSAO2_EVENINGS ?? 120);
jest.setTimeout(900_000);
const people = { 'user-A': { id: 'user-A', email: 'a@example.com', role: 'coach', name: 'Ana' }, 'user-B': { id: 'user-B', email: 'b@example.com', role: 'coach', name: 'Bea' } } as const;
type Who = keyof typeof people | 'nobody';
const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 500) await act(async () => { await jest.advanceTimersByTimeAsync(500); }); };
/** The same evening for the same number. */
const dice = (seed: number) => { let a = seed * 7919 + 13; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

it('two people on one phone, every limit running out at random: nobody meets the other, and everybody gets in once the phone is well', async () => {
  const real = { get: AsyncStorage.getItem.bind(AsyncStorage), set: AsyncStorage.setItem.bind(AsyncStorage), remove: AsyncStorage.removeItem.bind(AsyncStorage), keys: AsyncStorage.getAllKeys.bind(AsyncStorage), many: AsyncStorage.removeMany.bind(AsyncStorage) };
  const { secureStorage } = jest.requireMock('../services/secureStorage');
  const seen = { pages: 0, kept: 0, stuck: 0, retries: 0, open: 0, faults: {} as Record<string, number> };
  const wrong: string[] = [];
  for (let n = 1; n <= EVENINGS; n += 1) {
    jest.useFakeTimers();
    await AsyncStorage.clear();
    queryClient.clear();
    const roll = dice(n);
    let ill = 0.15 + roll() * 0.6;
    const told: string[] = [];
    /** One call to the phone: well, late, refused or never answered. */
    const phone = async <T,>(name: string, work: () => Promise<T>, ways = ['late', 'refused', 'never']): Promise<T> => {
      if (roll() > ill) return work();
      const way = ways[Math.floor(roll() * ways.length)];
      seen.faults[`${name} ${way}`] = (seen.faults[`${name} ${way}`] ?? 0) + 1;
      told.push(`${name} ${way}`);
      if (way === 'never') return new Promise<T>(() => undefined);
      if (way === 'refused') throw new Error('no');
      await new Promise((r) => setTimeout(r, Math.floor(roll() * 12_000)));
      return work();
    };
    const mine = (k: string) => k.startsWith('TGP_RQ_CACHE_V1');
    for (const s of ['fonts', 'database', 'channels'] as const) { const first = phone(s, async () => undefined); first.catch(() => undefined); mockPhone[s] = () => first; }
    mockPhone.removal = async () => undefined;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation((k: string) => (mine(k) ? phone('read', () => real.get(k)) : real.get(k)));
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation((k: string, v: string) => (mine(k) ? phone('write', () => real.set(k, v)) : real.set(k, v)));
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation((k: string) => (mine(k) ? phone('removal', () => real.remove(k)) : real.remove(k)));
    jest.spyOn(AsyncStorage, 'getAllKeys').mockImplementation((() => phone('list', () => real.keys())) as never);
    secureStorage.getItem.mockImplementation((k: string) => (roll() < 0.12 && ill > 0 ? phone('session', async () => mockSecure[k] ?? null, ['late', 'never']) : Promise.resolve(mockSecure[k] ?? null)));
    const cancel = queryClient.cancelQueries.bind(queryClient);
    jest.spyOn(queryClient, 'cancelQueries').mockImplementation(((...a: Parameters<typeof cancel>) => (roll() < 0.3 ? phone('cancel', () => cancel(...a)) : cancel(...a))) as never);
    const clear = queryClient.clear.bind(queryClient);
    jest.spyOn(queryClient, 'clear').mockImplementation(() => { if (roll() < ill * 0.35) { told.push('clear throws'); seen.faults['clear throws'] = (seen.faults['clear throws'] ?? 0) + 1; throw new Error('no'); } clear(); });
    mockSlowRead = () => Math.floor(roll() * 9000);
    mockAuthChanged.length = 0; mockGate.userId = undefined; mockMet.length = 0;
    setPushSession({ kind: 'unknown' }); setPhoneLetters(false);

    let now: Who = roll() < 0.5 ? 'user-A' : 'user-B';
    const holds = async (who: Who) => { now = who; if (who === 'nobody') delete mockSecure.supabase_token; else mockSecure.supabase_token = `session of ${who}`; await real.set('prefs:auth.user_data', JSON.stringify(who === 'nobody' ? null : people[who])); };
    await holds(now);
    const walk: string[] = [now];
    const r = await render(<App />);
    const look = (at: string) => {
      const page = r.queryByTestId('nav-coach') ?? r.queryByTestId('nav-auth');
      if (!page) return;
      const who = String(page.props.children);
      const owners = mockOwners(queryClient);
      if (owners.some((o) => o !== who)) wrong.push(`${n} ${at}: the page of ${who} stands over ${owners.join('+')} (${walk.join(' > ')}; ${told.join(', ')})`);
    };
    const again = async () => { const b = r.queryByTestId('startup-error-retry'); if (b) { seen.retries += 1; await fireEvent.press(b); } };
    const steps = 3 + Math.floor(roll() * 4);
    for (let s = 0; s < steps; s += 1) {
      const stay = Math.floor(roll() * 9000);
      for (let gone = 0; gone < stay; gone += 500) { await wait(500); look(`step ${s}`); }
      if (roll() < 0.3) await again();
      const next = (['user-A', 'user-B', 'nobody'] as const)[Math.floor(roll() * 3)];
      walk.push(next);
      await holds(next);
      await act(async () => { mockAuthChanged.forEach((run) => run()); await jest.advanceTimersByTimeAsync(1); });
    }
    ill = -1; // the phone is well from here on; what was asked before stays late or unanswered
    let into: number | null = null;
    for (let gone = 0; gone < 60_000; gone += 1000) {
      await wait(1000); look('well');
      if (String((r.queryByTestId('nav-coach') ?? r.queryByTestId('nav-auth'))?.props.children) === now) { into = gone; break; }
      if (r.queryByTestId('startup-error-line')) { seen.stuck += 1; await again(); }
    }
    if (into === null) wrong.push(`${n}: ${now} never gets in (${walk.join(' > ')}; ${told.join(', ')}); stands ${JSON.stringify(r.toJSON())?.slice(0, 160)}`);
    else seen.open += 1;
    // Late answers of the evening land now; what is on the phone after them belongs to its own person.
    for (let gone = 0; gone < 14_000; gone += 1000) { await wait(1000); look('after'); }
    for (const [who, owners] of mockMet) {
      seen.pages += 1;
      if (owners.length) seen.kept += 1;
      if (owners.some((o) => o !== who)) wrong.push(`${n}: ${who} meets ${owners.join('+')} (${walk.join(' > ')}; ${told.join(', ')})`);
    }
    for (const k of (await real.keys()).filter(mine)) {
      const file = await openCacheValue((await real.get(k))!).catch(() => '{}');
      const others = Object.keys(people).filter((p) => !k.endsWith(p) && String(file).includes(`"owner":"${p}"`));
      if (others.length) wrong.push(`${n}: the file ${k} holds ${others.join('+')}`);
    }
    await cleanup();
    await act(async () => { await jest.advanceTimersByTimeAsync(15_000); });
    jest.restoreAllMocks();
    clear();
    jest.useRealTimers();
  }
  process.stderr.write(`EVENINGS| ${EVENINGS}: ${JSON.stringify(seen)}; wrong ${wrong.length}\n${wrong.slice(0, 12).map((w) => `EVENINGS| ${w}`).join('\n')}\n`);
  expect(wrong).toEqual([]);
});
