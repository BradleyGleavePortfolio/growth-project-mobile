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
    getItem: jest.fn(async (k: string) => mockSecure[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { mockSecure[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete mockSecure[k]; }),
  },
}));
jest.mock('../services/authActions', () => ({ signOut: jest.fn(async () => {}) }));
const mockPicked = jest.fn(async () => undefined as unknown);
jest.mock('../services/pickedPhotos', () => ({ readsPicked: jest.fn(), clearPicked: () => mockPicked() }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: { is_complete: true } })), post: jest.fn(async () => ({ data: {} })) },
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
import { STARTUP_ERROR_COPY } from '../components/StartupErrorScreen';
import { track } from '../lib/analytics';
import { setPushSession } from '../services/pushTapRouter';
import { captureError, captureErrorWithoutPii } from '../services/sentry';
import { queryClient } from '../services/queryClient';
import { setPhoneLetters } from '../ui/text/FitText';
import { leaveCache, readLeft, spoilLeft } from '../testSupport/leftCache';

const ANA = { id: 'user-A', email: 'a@example.com', role: 'coach', name: 'Ana' };
const BEA = { id: 'user-B', email: 'b@example.com', role: 'coach', name: 'Bea' };
const DAY = 24 * 3600_000;
const never: Step = () => new Promise(() => undefined);
const refuses: Step = async () => { throw new Error('this phone says no'); };
/** Answers that much later, counted from the first time it is asked. */
const after = (ms: number): Step => { let answer: Promise<unknown> | undefined; return () => (answer ??= new Promise((r) => setTimeout(r, ms))); };
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
/** The clock goes on in small steps, so each page comes on when it is due and not at the end of the wait. */
const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 250) await act(async () => { await pass(250); }); };

async function signedIn(person: typeof ANA | null) {
  if (person) mockSecure.supabase_token = `session of ${person.id}`;
  else delete mockSecure.supabase_token;
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(person));
}
/** Another person, or nobody, holds the session now, and the app hears of it. */
async function changeTo(person: typeof ANA | null) {
  await signedIn(person);
  await act(async () => { mockAuthChanged.forEach((run) => run()); await pass(1); });
}
type Shown = Awaited<ReturnType<typeof render>>;
function stands(r: Shown): string {
  const line = r.queryByTestId('nav-coach') ?? r.queryByTestId('nav-auth') ?? r.queryByTestId('startup-error-line');
  if (line) return String(line.props.children);
  if (r.toJSON() === null) return 'nothing is drawn';
  return r.queryByText('TGP Fitness') ? 'the opening mark' : 'a waiting page';
}
const until = async (come: () => boolean) => { for (let i = 0; i < 40 && !come(); i += 1) await wait(250); expect(come()).toBe(true); };
const pictureGone = () => mockPictureGoes.mock.calls.length > 0;
async function closed() {
  await cleanup();
  await act(async () => { await pass(3000); });
  queryClient.clear();
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  Object.assign(mockPhone, { fonts: mockWell, database: mockWell, channels: mockWell, removal: mockWell });
  mockAuthChanged.length = 0;
  mockDrawn.length = 0;
  mockMeasured.length = 0;
  setPhoneLetters(false);
  mockNotice = null;
  setPushSession({ kind: 'unknown' }); // as an app that was just started has it
  jest.clearAllMocks();
  const remove = AsyncStorage.removeItem.bind(AsyncStorage);
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (k: string) => { if (k.startsWith('TGP_RQ_CACHE_V1')) await mockPhone.removal(); return remove(k); });
  await signedIn(BEA);
});
afterEach(async () => {
  jest.restoreAllMocks();
  await closed();
  jest.useRealTimers();
});

/** Bea's file of the day before yesterday: it is too old, so this start removes it. */
const anOldFile = async () => { await leaveCache('user-B', BEA, () => undefined, pass); jest.setSystemTime(Date.now() + 2 * DAY); };

const FOUR = ['fonts', 'database', 'channels', 'removal'] as const;
const FAULTS = FOUR.flatMap((step) => [[step, 'never answers', never], [step, 'throws', refuses]] as const);

it.each(FAULTS)('%s: this phone %s, and the app opens within ten seconds', async (step, _what, fault) => {
  await anOldFile();
  mockPhone[step] = fault;
  const r = await render(<App />);
  await wait(10_000);
  expect([stands(r), pictureGone()]).toEqual(['nothing kept', true]);
  await wait(20_000);
  expect(mockDrawn).toEqual(['nothing kept']);
});

it.each([['never answer', never], ['throw', refuses]])('all four %s at once: the app opens within twelve seconds', async (_what, fault) => {
  await anOldFile();
  FOUR.forEach((step) => { mockPhone[step] = fault; });
  const r = await render(<App />);
  await wait(12_000);
  expect([stands(r), pictureGone()]).toEqual(['nothing kept', true]);
});

it('a well phone waits for no limit: the pages are there within two seconds, and nothing is reported', async () => {
  await leaveCache('user-B', BEA, () => undefined, pass);
  const r = await render(<App />);
  await wait(2000);
  expect(stands(r)).toBe('Bea');
  await wait(20_000);
  expect([mockDrawn, (captureError as jest.Mock).mock.calls, (captureErrorWithoutPii as jest.Mock).mock.calls]).toEqual([['Bea'], [], []]);
});

it('CHAT-PHOTO-M: what a photo pick left on the phone is cleared once at the start, and a phone that never ends it keeps nobody waiting', async () => {
  mockPicked.mockReturnValueOnce(never());
  await leaveCache('user-B', BEA, () => undefined, pass);
  const r = await render(<App />);
  await wait(2000);
  expect([stands(r), mockPicked.mock.calls.length]).toEqual(['Bea', 1]);
});

it.each(FOUR)('%s: the answer comes one second after the limit, and the open page stays as it is', async (step) => {
  await anOldFile();
  const limit = { fonts: 4000, database: 8000, channels: 8000, removal: 1000 }[step];
  mockPhone[step] = after(limit + 1000);
  const r = await render(<App />);
  await wait(limit + 2000);
  await wait(10_000);
  expect([stands(r), mockDrawn]).toEqual(['nothing kept', ['nothing kept']]);
  // What changes from here on is on the phone, and the next start finds it.
  await act(async () => { queryClient.setQueryData(['me'], BEA); await pass(1500); });
  expect((await readLeft('user-B')).clientState.queries.map((q: { queryKey: unknown[] }) => q.queryKey[0])).toContain('me');
  await closed();
  const again = await render(<App />);
  await wait(12_000);
  expect(stands(again)).toBe('Bea');
});

it.each([['fonts', 4000], ['database', 8000], ['channels', 8000]] as const)('%s: the crash report hears of it once, and the start of the app is still counted', async (step, limit) => {
  mockPhone[step] = never;
  await render(<App />);
  await wait(12_000);
  const told = (captureError as jest.Mock).mock.calls.map(([err, where]) => [(err as Error).message, where]);
  expect(told).toEqual([[expect.stringContaining(`did not answer within ${limit} ms`), expect.objectContaining({ phase: expect.any(String) })]]);
  expect((track as jest.Mock).mock.calls.map(([event]) => event)).toContain('app_opened');
});

it.each([['comes', mockWell, 50], ['never answers', never, 67], ['fails', refuses, 67]])('a font that %s: the first page measures its numbers in the letters that are drawn', async (_what, fonts, wide) => {
  mockPhone.fonts = fonts;
  await render(<App />);
  await wait(10_000);
  expect(mockMeasured).toEqual([wide]);
});

it('a font that fails is not waited for until the limit, and the crash report hears why', async () => {
  mockPhone.fonts = refuses;
  const r = await render(<App />);
  await wait(2000);
  expect(stands(r)).toBe('nothing kept');
  await wait(10_000);
  expect((captureError as jest.Mock).mock.calls.map(([err, where]) => [(err as Error).message, where])).toEqual([['this phone says no', { phase: 'fonts' }]]);
});

it('SPEED-13: the app starts under the opening mark, so its first reads do not wait for the mark to go', async () => {
  const r = await render(<App />);
  await wait(500);
  expect([r.queryByText('TGP Fitness') !== null, mockDrawn]).toEqual([true, ['nothing kept']]);
  await wait(1500);
  expect([r.queryByText('TGP Fitness'), mockDrawn]).toEqual([null, ['nothing kept']]); // the same page, drawn once
});

it('a broken file: the crash report hears one fixed sentence, without a name, an id or anything that was in it', async () => {
  await leaveCache('user-B', BEA, () => undefined, pass);
  await spoilLeft('user-B', (file) => { file.clientState.queries.push(null); });
  const r = await render(<App />);
  await wait(3000);
  expect(stands(r)).toBe('nothing kept');
  const told = (captureErrorWithoutPii as jest.Mock).mock.calls;
  expect(told.map(([err, where]) => [(err as Error).message, where])).toEqual([['The saved cache could not be read and is removed', {}]]);
  expect(captureError).not.toHaveBeenCalled();
});

describe('a person leaves while a limit runs', () => {
  it('signed out while the removal is waited for: the way in stands, and nothing of the last person is drawn', async () => {
    await anOldFile();
    const removal = jest.fn(never);
    mockPhone.removal = removal;
    const r = await render(<App />);
    await until(() => removal.mock.calls.length > 0);
    expect(mockDrawn).toEqual([]);
    await changeTo(null);
    await wait(10_000);
    expect([stands(r), mockDrawn]).toEqual(['sign-in', ['sign-in']]);
  });

  it('the session ends while the database is waited for: the way in stands, and the old file is gone', async () => {
    await leaveCache('user-B', BEA, () => undefined, pass);
    mockPhone.database = never;
    const r = await render(<App />);
    await wait(3000);
    await changeTo(null);
    await wait(9000);
    expect([stands(r), mockDrawn]).toEqual(['sign-in', ['sign-in']]);
    expect((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('TGP_RQ_CACHE_V1'))).toEqual([]);
  });

  it('Bea leaves and Ana comes in while the removal is waited for: Ana meets the own data only', async () => {
    await leaveCache('user-A', ANA, () => undefined, pass);
    await leaveCache('user-B', BEA, () => undefined, pass);
    await spoilLeft('user-B', (file) => { file.clientState.queries.push(null); });
    const removal = jest.fn(never);
    mockPhone.removal = removal;
    const r = await render(<App />);
    await until(() => removal.mock.calls.length > 0);
    await changeTo(ANA);
    await wait(10_000);
    expect([stands(r), mockDrawn]).toEqual(['Ana', ['Ana']]);
  });
});

it.each(['fonts', 'database', 'channels'] as const)('the app is started by a tap on a notice while the %s never answer: it opens on what the notice is about', async (step) => {
  mockNotice = { notification: { request: { identifier: `notice-${step}`, content: { data: { actionScreen: 'NotificationCenter' } } } } };
  mockPhone[step] = never;
  const r = await render(<App />);
  await wait(12_000);
  expect([stands(r), r.getByTestId('opened-with').props.children]).toEqual(['nothing kept', 'NotificationCenter']);
});

describe('the gate stands because the memory cannot be cleared', () => {
  /** Ana is in. The next person comes, and the clear throws each time until the phone is well again. */
  const stuck = async () => {
    await leaveCache('user-A', ANA, () => undefined, pass);
    await signedIn(ANA);
    const r = await render(<App />);
    await wait(3000);
    expect(stands(r)).toBe('Ana');
    const clear = jest.spyOn(queryClient, 'clear').mockImplementation(() => { throw new Error('no'); });
    await changeTo(BEA);
    await wait(16_000);
    return { r, well: () => clear.mockRestore() };
  };
  const tryAgain = async (r: Shown) => { await fireEvent.press(r.getByTestId('startup-error-retry')); await wait(3000); };

  it('the page says the sentence about this phone, and Try again starts the gate', async () => {
    const { r, well } = await stuck();
    expect(stands(r)).toBe(STARTUP_ERROR_COPY.device);
    await tryAgain(r);
    expect(stands(r)).toBe('a waiting page');
    await wait(16_000);
    expect(stands(r)).toBe(STARTUP_ERROR_COPY.device);
    well();
    await tryAgain(r);
    expect([stands(r), mockDrawn]).toEqual(['nothing kept', ['Ana', 'nothing kept']]);
  });

  it('the page is put away in between, because the stored session is slow: the next gate does not forget whose memory it is', async () => {
    const { r, well } = await stuck();
    well();
    const { secureStorage } = jest.requireMock('../services/secureStorage');
    secureStorage.getItem.mockImplementationOnce(never);
    // The page is left for the one of the slow session before the gate has done its work.
    const cancel = jest.spyOn(queryClient, 'cancelQueries').mockImplementationOnce(never as never);
    await tryAgain(r);
    await wait(9000);
    expect(stands(r)).toBe(STARTUP_ERROR_COPY.device);
    cancel.mockRestore();
    await tryAgain(r);
    expect([stands(r), mockDrawn]).toEqual(['nothing kept', ['Ana', 'nothing kept']]);
  });
});
