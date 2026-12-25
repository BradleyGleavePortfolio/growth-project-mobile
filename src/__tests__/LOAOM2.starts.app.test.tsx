/**
 * APP-OPENS-M-2 - no step of the start can keep the app shut. Found by both reviews of growth-project-mobile#1207: the
 * removal of a saved file, the fonts, the local database and the notification channels were waited for without a limit,
 * or their error was dropped, and then the app did not open.
 *
 * Real parts: App.tsx, the opening mark, the theme, the lock, RootNavigator, the gate, the shared query client with its
 * saved cache and seal, the tables of the local database, the channels, the notice router, the navigation container.
 * The network, the phone's storage, its fonts, its database and its notifications are stand-ins, and so are the pages.
 */
type Step = () => Promise<unknown>;
const mockWell: Step = async () => undefined;
/** What this phone does when it is asked for one of the four. */
const mockPhone = { fonts: mockWell, database: mockWell, channels: mockWell, removal: mockWell };
let mockNet: Step = mockWell;
let mockSession: Step = mockWell;
const mockSecure: Record<string, string | null> = {};
const mockAuthChanged: (() => void)[] = [];
/** Every first page as it comes on, so a page that is drawn a second time is seen. */
const mockDrawn: string[] = [];
const mockMeasured: number[] = [];
let mockNotice: object | null = null;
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
    getItem: jest.fn(async (k: string) => { if (k === 'supabase_token') await mockSession(); return mockSecure[k] ?? null; }),
    setItem: jest.fn(async (k: string, v: string) => { mockSecure[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete mockSecure[k]; }),
  },
}));
jest.mock('../services/authActions', () => ({ signOut: jest.fn(async () => {}) }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => { await mockNet(); return { data: { is_complete: true } }; }), post: jest.fn(async () => ({ data: {} })) },
  authApi: { me: jest.fn(async () => { await mockNet(); return { data: {} }; }) },
  usersApi: { updatePushToken: jest.fn(async () => undefined) },
}));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: { getInitialURL: jest.fn(async () => null), addEventListener: jest.fn(() => ({ remove: jest.fn() })), openURL: jest.fn(async () => true) },
}));
/** The app of a coach: each page says what it was opened with, and the first one whose data it found in memory. */
jest.mock('../navigation/CoachNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { createNativeStackNavigator } = jest.requireActual('@react-navigation/native-stack');
  const { queryClient } = require('../services/queryClient');
  const Stack = createNativeStackNavigator();
  const Home = ({ route }: { route: { params?: { screen?: string } } }) => {
    const [who] = React.useState(() => {
      const name = queryClient.getQueryData(['me'])?.name ?? 'nothing kept';
      mockDrawn.push(name);
      mockMeasured.push(require('../ui/text/FitText').lineWidth([['4', { fontFamily: 'CormorantGaramond_400Regular', fontSize: 100 }]]));
      return name;
    });
    return React.createElement(React.Fragment, null,
      React.createElement(Text, { testID: 'nav-coach' }, who),
      React.createElement(Text, { testID: 'opened-with' }, route.params?.screen ?? 'nothing'));
  };
  return () => React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } }, React.createElement(Stack.Screen, { name: 'ClientsStack', component: Home }));
});
jest.mock('../navigation/AuthNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => { React.useState(() => mockDrawn.push('sign-in')); return React.createElement(Text, { testID: 'nav-auth' }, 'sign-in'); };
});
jest.mock('../navigation/ClientNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { queryClient } = require('../services/queryClient');
  return () => {
    const [who] = React.useState(() => { const name = queryClient.getQueryData(['me'])?.name ?? 'nothing kept'; mockDrawn.push(name); return name; });
    return React.createElement(Text, { testID: 'nav-client' }, who);
  };
});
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
import { captureError } from '../services/sentry';
import { queryClient } from '../services/queryClient';
import { setPushSession } from '../services/pushTapRouter';
import { setPhoneLetters } from '../ui/text/FitText';
import { leaveCache, spoilLeft } from '../testSupport/leftCache';

jest.setTimeout(280_000);
const profile = { date_of_birth: '1990-01-01', onboardingCompleted: true };
const BEA = { id: 'user-B', email: 'b@example.com', role: 'student', name: 'Bea', profile };
const CAL = { id: 'user-C', email: 'c@example.com', role: 'coach', name: 'Cal' };
const ANA = { id: 'user-A', email: 'a@example.com', role: 'student', name: 'Ana', profile };
type Person = { id: string; name: string; role: string };
const never: Step = () => new Promise(() => undefined);
const refuses: Step = async () => { throw new Error('no space left on this phone'); };
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 500) await act(async () => { await pass(500); }); };
const later = (ms: number, then: Step = mockWell): Step => () => new Promise((r) => setTimeout(r, ms)).then(then);

/** A row of numbers that is the same in every run. */
function dice(seed: number) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const real = { getItem: AsyncStorage.getItem.bind(AsyncStorage), setItem: AsyncStorage.setItem.bind(AsyncStorage), removeItem: AsyncStorage.removeItem.bind(AsyncStorage), getAllKeys: AsyncStorage.getAllKeys.bind(AsyncStorage) };
async function signedIn(person: Person | null) {
  if (person) mockSecure.supabase_token = `session of ${person.id}`; else delete mockSecure.supabase_token;
  await real.setItem('prefs:auth.user_data', JSON.stringify(person));
  if (person?.role === 'student') await real.setItem('onboarding_complete', 'true');
}
type Shown = Awaited<ReturnType<typeof render>>;
function stands(r: Shown): string {
  for (const id of ['nav-client', 'nav-coach', 'nav-auth']) { const n = r.queryByTestId(id); if (n) return `${id}: ${String(n.props.children)}`; }
  const line = r.queryByTestId('startup-error-line');
  if (line) return `error: ${String(line.props.children)}`;
  if (r.toJSON() === null) return 'nothing is drawn';
  return r.queryByText('TGP Fitness') ? 'the opening mark' : 'a waiting page';
}
const STEPS = ['fonts', 'database', 'channels', 'removal', 'cacheRead', 'list', 'flags', 'write', 'session', 'net'] as const;
type Plan = Record<(typeof STEPS)[number], Step>;
const well = Object.fromEntries(STEPS.map((s) => [s, mockWell])) as Plan;
let plan: Plan = well;
function use(p: Plan) { plan = p; Object.assign(mockPhone, { fonts: p.fonts, database: p.database, channels: p.channels, removal: p.removal }); mockNet = p.net; mockSession = p.session; }

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const saved = (k: string) => k.startsWith('TGP_RQ_CACHE_V1');
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (k: string) => { await (saved(k) ? plan.cacheRead : k === 'prefs:auth.user_data' ? mockWell : plan.flags)(); return real.getItem(k); });
  jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => { await plan.write(); return real.setItem(k, v); });
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (k: string) => { if (saved(k)) await plan.removal(); return real.removeItem(k); });
  jest.spyOn(AsyncStorage, 'getAllKeys').mockImplementation(async () => { await plan.list(); return real.getAllKeys(); });
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

interface Told { seed: number; plan: string; at: string; end: string; drawn: string[]; }
async function oneStart(seed: number, onlyFour = false): Promise<{ told: Told; wrong: string[] }> {
  const roll = dice(seed);
  use(well);
  await AsyncStorage.clear();
  queryClient.clear();
  mockAuthChanged.length = 0; mockDrawn.length = 0; mockMeasured.length = 0; mockNotice = null;
  setPhoneLetters(false);
  setPushSession({ kind: 'unknown' });
  (captureError as jest.Mock).mockClear();
  mockPictureGoes.mockClear();
  const first: Person = roll() < 0.7 ? BEA : CAL;
  await signedIn(first);
  const file = roll();
  if (file < 0.8) await leaveCache(first.id, first, () => undefined, pass);
  if (file < 0.2) await spoilLeft(first.id, (f) => { f.clientState.queries.push(null); });
  else if (file < 0.45) jest.setSystemTime(Date.now() + 30 * 3600_000);
  await leaveCache(ANA.id, ANA, () => undefined, pass);
  const names: string[] = [];
  const next = Object.fromEntries(STEPS.map((s) => {
    const d = roll();
    const ms = Math.round(roll() * 12_000);
    if (onlyFour && !['fonts', 'database', 'channels', 'removal', 'cacheRead', 'list', 'write'].includes(s)) return [s, mockWell];
    const [name, step]: [string, Step] = d < (onlyFour ? 0.2 : 0.45) ? ['well', mockWell] : d < 0.65 ? [`after ${ms}`, later(ms)] : d < 0.8 ? ['never', never] : d < 0.92 ? ['refuses', refuses] : [`refuses after ${ms}`, later(ms, refuses)];
    if (name !== 'well') names.push(`${s} ${name}`);
    return [s, step];
  })) as Plan;
  use(next);
  const r = await render(<App />);
  let last: Person | null = first;
  const turn = roll();
  let clear: jest.SpyInstance | undefined;
  let open = false;
  if (turn < 0.4) {
    await wait(Math.round(roll() * 18_000));
    open = mockDrawn.length > 0;
    last = turn < 0.2 ? null : ANA;
    names.push(last ? 'Ana comes in' : 'signed out');
    if (onlyFour && roll() < 0.5) { names.push('the clear throws'); clear = jest.spyOn(queryClient, 'clear').mockImplementation(() => { throw new Error('no'); }); }
    await signedIn(last);
    await act(async () => { mockAuthChanged.forEach((run) => run()); await pass(1); });
  }
  await wait(60_000);
  const at = stands(r);
  const wrong: string[] = [];
  if (['nothing is drawn', 'the opening mark', 'a waiting page'].includes(at)) wrong.push(`after 60 seconds: ${at}`);
  if (mockPictureGoes.mock.calls.length === 0) wrong.push('the picture of the start still stands');
  // The phone is well again: whatever page stands, its button leads in.
  use(well);
  if (clear && at.startsWith('error')) {
    if (open && !at.includes('on this phone')) wrong.push(`the wrong sentence: ${at}`);
    await act(async () => { fireEvent.press(r.getByTestId('startup-error-retry')); await pass(1); }); await wait(20_000);
    if (open && !stands(r).startsWith('error')) wrong.push(`in over a memory that was not cleared: ${stands(r)}`);
  }
  clear?.mockRestore();
  if (stands(r).startsWith('error')) { await act(async () => { fireEvent.press(r.getByTestId('startup-error-retry')); await pass(1); }); await wait(20_000); }
  const end = stands(r);
  if (!end.startsWith('nav-')) wrong.push(`after Try again: ${end}`);
  const kept = mockDrawn.filter((n) => n !== 'nothing kept' && n !== 'sign-in');
  if (kept.some((n) => n !== first.name && n !== last?.name)) wrong.push(`drawn: ${kept.join()}`);
  if (last === ANA && kept.lastIndexOf(first.name) > kept.indexOf('Ana') && kept.includes('Ana')) wrong.push(`the last person after the next: ${kept.join()}`);
  if (end.startsWith('nav-') && last && end.includes(':') && ![last.name, 'nothing kept', 'sign-in'].includes(end.split(': ')[1])) wrong.push(`at the end: ${end}`);
  if ((captureError as jest.Mock).mock.calls.filter(([, w]) => w?.phase === 'fonts').length > 1) wrong.push('the fonts are told twice');
  const told = { seed,  plan: names.join(', ') || 'well', at, end, drawn: [...mockDrawn] };
  await cleanup();
  await act(async () => { await pass(15_000); });
  return { told, wrong };
}

it.each([1, 2, 3, 4, 5, 6, 7, 8])('LO: 25 starts in a row on a full, old and slow phone, part %i: each ends on a page of the app or on one whose button leads in', async (part) => {
  const wrong: string[] = [];
  const count: Record<string, number> = {};
  for (let i = 0; i < 25; i += 1) {
    const one = await oneStart(part * 1000 + i);
    count[one.told.at] = (count[one.told.at] ?? 0) + 1;
    if (one.wrong.length) wrong.push(`${one.wrong.join('; ')} <- ${JSON.stringify(one.told)}`);
  }
  // eslint-disable-next-line no-console
  console.log(`LO part ${part}: ${JSON.stringify(count)}`);
  expect(wrong).toEqual([]);
});

it.each([1, 2, 3, 4, 5, 6, 7, 8])('LO: 25 more, part %i: only the steps of this change and the saved file fail, and at times the memory cannot be cleared for the next person', async (part) => {
  const wrong: string[] = [];
  const count: Record<string, number> = {};
  for (let i = 0; i < 25; i += 1) {
    const one = await oneStart(90_000 + part * 1000 + i, true);
    count[one.told.at] = (count[one.told.at] ?? 0) + 1;
    if (one.wrong.length) wrong.push(`${one.wrong.join('; ')} <- ${JSON.stringify(one.told)}`);
  }
  // eslint-disable-next-line no-console
  console.log(`LO four ${part}: ${JSON.stringify(count)}`);
  expect(wrong).toEqual([]);
});

describe('LO: the phone reads, and never answers a write', () => {
  const writesNever = (bounded: boolean) => { use({ ...well, write: never }); if (bounded) {
    const { withStartupTimeout } = require('../lib/startupTimebox');
    (AsyncStorage.setItem as jest.Mock).mockImplementation((k: string) => (/^(onboarding_done:|prefs:auth.user_data)/.test(k) ? withStartupTimeout(never(), 'write', 1000) : never())); } };
  const open = async (person: Person, marked: boolean, bounded: boolean) => {
    use(well); await AsyncStorage.clear(); queryClient.clear(); mockAuthChanged.length = 0; mockDrawn.length = 0; setPushSession({ kind: 'unknown' });
    await signedIn(person);
    if (marked) await real.setItem(`onboarding_done:${person.id}`, 'true');
    writesNever(bounded);
    const r = await render(<App />);
    await wait(60_000);
    const first = stands(r);
    const retry = r.queryByTestId('startup-error-retry');
    if (retry) { await act(async () => { fireEvent.press(retry); await pass(1); }); await wait(60_000); }
    const again = stands(r);
    await cleanup(); await act(async () => { await pass(15_000); });
    return [first, again];
  };
  const noDob = { ...BEA, profile: { onboardingCompleted: true } };
  const IN = ['nav-client: nothing kept', 'nav-client: nothing kept'];
  it('a coach', async () => { expect(await open(CAL, false, false)).toEqual(['nav-coach: nothing kept', 'nav-coach: nothing kept']); });
  it('a client whose done mark is on the phone', async () => { expect(await open(BEA, true, false)).toEqual(IN); });
  it('a client whose done mark is not on the phone yet', async () => { expect(await open(BEA, false, false)).toEqual(IN); });
  it('the same, that write waited for one second', async () => { expect(await open(BEA, false, true)).toEqual(IN); });
  it('a client whose birth date only the server has', async () => {
    const { authApi } = jest.requireMock('../services/api');
    authApi.me.mockResolvedValue({ data: { id: BEA.id, profile } });
    expect(await open(noDob, true, false)).toEqual(IN);
  });
});
