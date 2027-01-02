/**
 * WATCH-GUIDE-M (#CABO-E86, the way ONE): from "Which watch do you wear?" to the first numbers, in a real stack. The phone's
 * health store, the server's answers and the way out to other apps are stand-ins.
 */
import React from 'react';
import { AppState, Dimensions, Linking, Platform, Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../../../../config/healthConnect', () => ({ ...jest.requireActual('../../../../../config/healthConnect'), isHealthConnectProviderDisabled: () => false }));
jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../../lib/userCache'), readUserCacheSync: () => mockUser }));
jest.mock('../../../../../hooks/useCommunity', () => ({ useMyCoachName: () => ({ name: mockUser.coach_id ? 'Sam Rivera' : null, settled: true }) }));
jest.mock('../../../../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => ({ data: mockConnections }),
  useLocalOnDeviceAuthorization: () => ({ data: mockConnections.length ? { connectionId: 'c1' } : null }),
  useInvalidateWearableConnections: () => jest.fn(),
  useStartOauth: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock('../../../../../hooks/useWearableSamples', () => ({
  useWearableSamples: ({ bucket }: { bucket: string }) => {
    const data = { series: mockSeries[bucket] ?? [] };
    return { data, isPending: false, isError: false, refetch: async () => ({ data: { series: mockSeries[bucket] ?? [] } }) };
  },
}));
jest.mock('../../../../../services/health/onDeviceConnect', () => ({ ...jest.requireActual('../../../../../services/health/onDeviceConnect'), connectOnDeviceProvider: async () => mockAnswer }));
jest.mock('../../../../../services/health/onDeviceSync', () => ({
  ...jest.requireActual('../../../../../services/health/onDeviceSync'),
  beginOnDeviceConnect: async () => ({ userId: 'u1', assertCurrent: async () => undefined, throwIfStopped: () => undefined, cancel: () => undefined }),
  connectOnDevice: async () => { mockConnections = [{ id: 'c1', provider: 'HEALTH_CONNECT', status: 'connected', last_synced_at: null }]; return { kind: 'imported', source: 'HEALTH_CONNECT', connectionId: 'c1', postedCount: 0, complete: true }; },
  refreshOnDevice: async () => mockRefresh(),
}));

import WatchGuideScreen from '../WatchGuideScreen';
import WatchQuietScreen, { lastRead } from '../WatchQuietScreen';
import { sleepLeads } from '../useGuide';
import { readWatchGuide } from '../guideState';
import { watchesFor } from '../watches';
import { onPhone, type Part } from '../../../../../testSupport/phoneScreen';

let mockUser: { id: string; coach_id: string | null } = { id: 'u1', coach_id: 'k1' };
let mockConnections: object[] = [];
let mockSeries: Record<string, object[]> = {};
let mockAnswer = 'granted';
const mockRefresh = jest.fn();
type Row = { from: string; value: number };
const day = (ago: number): string => { const d = new Date(); d.setDate(d.getDate() - ago); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const series = (metric: string, ...rows: Row[]) => ({ metric, unit: 'x', provider_used: null, sample_count: rows.length, samples: rows.map((r) => ({ start_at: `${r.from}T00:00:00.000Z`, end_at: `${r.from}T23:59:59.999Z`, value: r.value })) });
const night = (...ago: number[]) => [series('SLEEP_TOTAL_MIN', ...[...ago].sort((a, b) => b - a).map((n) => ({ from: day(n), value: 432 })))];

const Stack = createNativeStackNavigator();
const openUrl = jest.spyOn(Linking, 'openURL');
let wake: ((s: string) => void)[] = [];
const os = Platform.OS;
const version = Platform.Version;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockUser = { id: 'u1', coach_id: 'k1' }; mockConnections = []; mockSeries = {}; mockAnswer = 'granted';
  wake = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, f) => { wake.push(f as (s: string) => void); return { remove: () => { wake = wake.filter((x) => x !== f); } } as never; });
  openUrl.mockResolvedValue(true);
  Platform.OS = 'android';
  Object.defineProperty(Platform, 'Version', { value: 35, configurable: true });
});
afterAll(() => { Platform.OS = os; Object.defineProperty(Platform, 'Version', { value: version, configurable: true }); });

async function open(name = 'WatchGuide', params?: object) {
  const at = [{ name: 'HomeMain' }, { name, params }];
  await render(
    <SafeAreaInsetsContext.Provider value={{ top: 24, bottom: 24, left: 0, right: 0 }}>
      <NavigationContainer initialState={{ routes: at, index: 1 }}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="HomeMain">{() => <Text>Home page</Text>}</Stack.Screen>
          <Stack.Screen name="Health">{() => <Text>Health page</Text>}</Stack.Screen>
          <Stack.Screen name="WatchGuide" component={WatchGuideScreen} />
          <Stack.Screen name="WatchQuiet" component={WatchQuietScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaInsetsContext.Provider>,
  );
}
const press = async (name: string) => { await fireEvent.press(await screen.findByRole('button', { name })); };
const title = async (name: string) => expect(await screen.findByRole('header', { name })).toBeTruthy();
const comeBack = async () => { await act(async () => { [...wake].forEach((f) => f('active')); }); };

it('a Galaxy Watch: the question, the steps in Samsung Health, back again, this app asks, and tonight', async () => {
  await open();
  await title('Which watch do you wear?');
  await press('Samsung Galaxy Watch');
  await title('Let Samsung Health share your numbers');
  expect(screen.queryByRole('button', { name: 'Yes, I did this' })).toBeNull();
  await press('Open Samsung Health');
  expect(openUrl).toHaveBeenCalledWith('market://details?id=com.sec.android.app.shealth');
  await comeBack();
  await title('Welcome back. Did you turn it on?');
  expect(await screen.findByText('Turn on steps, heart rate, sleep and exercise.', { exact: false })).toBeTruthy();
  await press('Yes, I did this');
  await title('Let this app read your numbers');
  expect(screen.getByText('Samsung Health is done', { includeHiddenElements: true })).toBeTruthy(); // the page under the sheet
  expect(await screen.findByLabelText('Who. You and Sam, your coach, for your training, recovery and check-ins.')).toBeTruthy();
  await press('Continue connecting Health Connect');
  await title('Wear your watch tonight'); // nothing was there to bring in: the page says what comes, not that something is wrong
  expect(await screen.findByLabelText('Sleep, After tonight')).toBeTruthy();
  expect(await readWatchGuide('u1')).toEqual({ watch: 'galaxy', at: 'connected', on: day(0) });
  await press('Done');
  expect(await screen.findByText('Home page')).toBeTruthy();
});

it('Cancel in this app’s question leads back to the steps, and nothing is called connected', async () => {
  await open('WatchGuide', { page: 'steps', watch: 'garmin' });
  await title('Look for Health Connect in Garmin Connect'); // the maker’s page did not show the way
  await press('Open Garmin Connect');
  await comeBack();
  await press('Yes, I did this');
  await press('Cancel');
  await title('Welcome back. Did you turn it on?');
  expect(await readWatchGuide('u1')).toMatchObject({ watch: 'garmin', at: 'sharing' });
});

it('after a restart the guide opens at the steps it had reached, and Back leads to the question', async () => {
  await AsyncStorage.setItem('wearables_on_device:guide:u1', JSON.stringify({ watch: 'oura', at: 'sharing', on: day(0) }));
  await open();
  await title('Welcome back. Did you turn it on?');
  await press('Back');
  await title('Which watch do you wear?');
});

it('the app and its store page do not open: the page says so and the steps stay', async () => {
  openUrl.mockRejectedValue(new Error('no'));
  await open('WatchGuide', { page: 'steps', watch: 'whoop' });
  await press('Open WHOOP');
  expect(await screen.findByText('WHOOP did not open from here. Open it yourself, then come back.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Yes, I did this' })).toBeTruthy();
});

it('last night is in: the numbers, and who sees them; with no coach nobody is named', async () => {
  mockConnections = [{ id: 'c1', provider: 'HEALTH_CONNECT', status: 'connected', last_synced_at: null }];
  mockSeries = { SLEEP_RECOVERY: night(0), HEALTH_FITNESS: [series('STEPS', { from: new Date().toISOString().slice(0, 10), value: 812 })] };
  await open('WatchGuide', { page: 'result', watch: 'galaxy' });
  await title('Your first night is in');
  expect(await screen.findByLabelText('7.2 h asleep last night')).toBeTruthy();
  expect(await screen.findByText(/^Sam, your coach, sees these too\./)).toBeTruthy();
  mockUser = { id: 'u1', coach_id: null };
  await press('See more numbers');
  expect(await screen.findByText('Health page')).toBeTruthy();
  await open('WatchGuide', { page: 'result', watch: 'galaxy' });
  expect(screen.queryByText(/your coach/)).toBeNull();
});

it('"I wore it last night already": three checks; nothing new says so, and once the night is there it is shown', async () => {
  mockConnections = [{ id: 'c1', provider: 'HEALTH_CONNECT', status: 'connected', last_synced_at: null }];
  mockRefresh.mockResolvedValue({ kind: 'imported', postedCount: 0 });
  await open('WatchGuide', { page: 'result', watch: 'galaxy' });
  await press('I wore it last night already');
  await title('Last night is not here yet');
  await press('I checked. Look again');
  expect(await screen.findByText(/^Nothing new yet\./)).toBeTruthy();
  mockRefresh.mockRejectedValueOnce(new Error('offline'));
  await press('I checked. Look again');
  expect(await screen.findByText(/^This app could not look just now\./)).toBeTruthy();
  mockSeries = { SLEEP_RECOVERY: night(0) };
  await press('I checked. Look again');
  await title('Your first night is in');
});

it('a watch that cannot be read says so and offers what works', async () => {
  Object.defineProperty(Platform, 'Version', { value: 33, configurable: true });
  await open();
  await press('Garmin');
  await title('This app cannot read your watch yet');
  expect(await screen.findByText(/^Garmin Connect shares with Health Connect only from Android 14 on/)).toBeTruthy();
  await press('Not now');
  expect(await screen.findByText('Home page')).toBeTruthy();
});

it('no sleep since a day: where to look first; once last night is in, the numbers', async () => {
  await AsyncStorage.setItem('wearables_on_device:guide:u1', JSON.stringify({ watch: 'galaxy', at: 'connected', on: day(20) }));
  mockConnections = [{ id: 'c1', provider: 'HEALTH_CONNECT', status: 'connected', last_synced_at: new Date(Date.now() - 125_000).toISOString() }];
  mockSeries = { SLEEP_RECOVERY: night(3, 4) };
  await open('WatchQuiet');
  await title(`No sleep since ${new Date(`${day(3)}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}`);
  expect(await screen.findByLabelText('This app reads Health Connect. Last read 2 minutes ago. It works, but no new night was there.')).toBeTruthy();
  await press('Open Samsung Health');
  mockSeries = { SLEEP_RECOVERY: night(0, 3, 4) };
  await comeBack();
  await title('Last night is in');
});

it('"It works" is said only of the last day', () => {
  const now = Date.parse('2027-01-02T12:00:00Z');
  expect([null, '2027-01-02T11:59:50Z', '2027-01-02T11:00:00Z', '2026-12-30T11:00:00Z'].map((at) => lastRead(at, now))).toEqual([
    null, 'Last read just now. It works, but no new night was there.', 'Last read 1 hour ago. It works, but no new night was there.', 'The last numbers came 3 days ago.',
  ]);
});

it('where Home’s Sleep tile leads: tonight, the first night, where the nights stopped, else to Health', () => {
  const at = (nights: string[], on = '2027-01-01') => sleepLeads(nights, '2027-01-02', on);
  expect([at([]), at(['2027-01-02']), at(['2027-01-02', '2027-01-01']), at(['2027-01-01']), at(['2026-12-31']), at(['2027-01-02'], '2026-12-01')])
    .toEqual(['tonight', 'first', null, null, 'quiet', null]);
});

it('each phone is offered only what works with it, and no step is claimed that the maker’s page did not show', () => {
  expect(watchesFor('ios').map((w) => w.id)).toEqual(['apple', 'garmin', 'fitbit', 'oura', 'whoop', 'polar', 'amazfit', 'other', 'phone']);
  expect(watchesFor('android').map((w) => w.id)).toEqual(['galaxy', 'garmin', 'fitbit', 'pixel', 'oura', 'whoop', 'polar', 'amazfit', 'other', 'phone']);
  const byId = (id: string) => watchesFor('android').find((w) => w.id === id)?.android;
  expect([byId('garmin')?.steps, byId('amazfit')?.steps, byId('amazfit')?.sure]).toEqual(['look', 'look', false]);
});

it('a title that turns never leaves its last word alone on a line', async () => {
  await open();
  await title('Which watch do you wear?');
  expect(screen.getByRole('header').props.children).toBe('Which watch do you\u00a0wear?');
});

// The drawing's small phone: 360 x 640 with letters at 130 percent, laid out by the phone's own engine.
it('a small phone with large letters: the step, the numbers and where the nights stopped stand over the button, not under it', async () => {
  const window = Dimensions.get('window');
  const size = { width: 360, height: 640, scale: 3, fontScale: 1.3 };
  await act(async () => { Dimensions.set({ window: size, screen: size }); });
  const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
  // How far the last line of these words ends over the button's upper edge.
  const room = (page: string, text: string, button: string): number => {
    const find = (p: Part | string): Part | undefined => (typeof p === 'string' ? undefined : p.props.testID === page ? p : p.children?.map(find).find(Boolean));
    const all = onPhone([([screen.toJSON()].flat() as unknown as Part[]).map(find).find(Boolean)!], size);
    const at = all.filter((a) => a.part.type === 'Text' && words(a.part).startsWith(text)).pop()!;
    return all.find((a) => a.part.props.accessibilityLabel === button)!.y - at.y - at.height;
  };
  await open('WatchGuide', { page: 'steps', watch: 'galaxy' });
  await title('Let Samsung Health share your numbers');
  const over = [room('watch-guide', 'Tap Samsung Health.', 'Open Samsung Health')];
  await screen.unmount();
  mockConnections = [{ id: 'c1', provider: 'HEALTH_CONNECT', status: 'connected', last_synced_at: null }];
  mockSeries = { SLEEP_RECOVERY: night(0), HEALTH_FITNESS: [series('STEPS', { from: day(0), value: 812 }), series('HEART_RATE_BPM', { from: day(0), value: 64 })] };
  await open('WatchGuide', { page: 'result', watch: 'galaxy' });
  await title('Your first night is in');
  over.push(room('watch-guide', 'steps so far today', 'Done'));
  await screen.unmount();
  await AsyncStorage.setItem('wearables_on_device:guide:u1', JSON.stringify({ watch: 'galaxy', at: 'connected', on: day(9) }));
  mockSeries = { SLEEP_RECOVERY: night(3, 4) };
  await open('WatchQuiet');
  await screen.findByText('Your nights may be waiting here');
  over.push(room('watch-quiet', 'Your nights may be waiting here', 'Open Samsung Health') - 74); // the tab bar stands under this page
  await act(async () => { Dimensions.set({ window, screen: window }); });
  expect(over.map((n) => n > 0)).toEqual([true, true, true]);
});
