/** LS round 2 on the coach's list of packages: the real page in a real tab bar and stack; only the server's answers are stood in. */
import React from 'react';
import { Dimensions, Platform, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreenNew';

jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
const mockList = jest.fn();
jest.mock('../../../api/packagesApi', () => ({ ...jest.requireActual('../../../api/packagesApi'), coachPackagesApi: { list: () => mockList() } }));
import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';

const NO_SIGNAL = 'The service could not be reached. Check your connection and try again.';
const pack = (title: string) => ({ id: title, title, status: 'active', priceCents: 14900, currency: 'usd', billingInterval: 'monthly', intervalCount: 1, subscriberCount: 2, monthlyRevenueCents: 29800 });
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const gone = () => Object.assign(new Error('gone'), { response: { status: 404, data: { error: 'PACKAGES_DISABLED' } } });
type Read = { answer: (t: string[]) => Promise<void>; lose: (e?: Error) => Promise<void> };
let reads: Read[] = [];
const hold = () => mockList.mockImplementation(() => new Promise((ok, no) => {
  reads.push({ answer: (t) => act(async () => { ok({ data: t.map(pack) }); }), lose: (e = lost()) => act(async () => { no(e); }) });
}));

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Other = () => <Text>elsewhere</Text>;
const Pages = () => (
  <Stack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
    <Stack.Screen name="Under" component={Other} />
    <Stack.Screen name="CoachPackagesList" component={CoachPackagesListScreen as never} />
    <Stack.Screen name="CoachPackageEdit" component={Other} />
  </Stack.Navigator>
);
const App = ({ who }: { who: string }) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
    <NavigationContainer ref={nav}>
      {who ? (
        <Tab.Navigator screenOptions={{ headerShown: false }}>
          <Tab.Screen name="Settings" component={Pages} />
          <Tab.Screen name="Elsewhere" component={Other} />
        </Tab.Navigator>
      ) : <Text>signed out</Text>}
    </NavigationContainer>
  </SafeAreaProvider>
);
const go = (name: string, params?: object) => act(async () => { nav.navigate(name, params); });
async function open(): Promise<RenderResult> {
  const view = await render(<App who="A" />);
  await go('Settings', { screen: 'CoachPackagesList' });
  return view;
}
const says = (v: RenderResult) => ['No packages yet', 'Packages unavailable', NO_SIGNAL].filter((t) => v.queryByText(t))
  .concat(v.queryByLabelText('Try again') ? ['Try again'] : [], v.queryByRole('progressbar') ? ['reading'] : [], ['A', 'B', 'C'].filter((t) => v.queryByText(t)));
const [os, win] = [Platform.OS, Dimensions.get('window')];
beforeEach(() => { reads = []; mockList.mockReset(); hold(); jest.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os }); Dimensions.set({ window: win }); });

it('how many reads run at the opening', async () => { await open(); console.log(`LS2 reads at opening: ${reads.length}`); expect(reads.length).toBeGreaterThan(0); });

// Every order of two reads, each good, empty, lost or 404. What the page must say at the end is worked out from the newest answer.
type End = 'good' | 'empty' | 'lost' | '404';
const ENDS: End[] = ['good', 'empty', 'lost', '404'];
const CASES = ENDS.flatMap((a) => ENDS.flatMap((b) => [[a, b, 0], [a, b, 1]] as [End, End, number][]));
it.each(CASES)('two reads: the older is %s, the newer is %s, the one that ends first is number %i', async (a, b, first) => {
  const v = await open();
  if (reads.length < 2) { await go('Elsewhere'); await go('Settings'); }
  while (reads.length > 2) await reads.shift()!.lose();
  const finish = (r: Read, e: End, t: string) => (e === 'good' ? r.answer([t]) : e === 'empty' ? r.answer([]) : e === 'lost' ? r.lose() : r.lose(gone()));
  expect(says(v)).toEqual(['reading']);
  const steps = [() => finish(reads[0], a, 'A'), () => finish(reads[1], b, 'B')];
  await steps[first]();
  if (first === 0) expect(says(v)).toEqual(a === 'good' ? ['A'] : ['reading']); // the newer one still runs: nothing but packages may be said
  await steps[1 - first]();
  const want = b === 'good' ? ['B'] : b === 'empty' ? ['No packages yet'] : b === '404' ? ['Packages unavailable'] : a === 'good' ? [NO_SIGNAL, 'A'] : [NO_SIGNAL, 'Try again'];
  expect(says(v)).toEqual(want);
});

it('Try again pressed while the first read still hangs: each answer counts by its age, and the last error speaks alone', async () => {
  const v = await open();
  while (reads.length < 2) { await go('Elsewhere'); await go('Settings'); }
  const n = reads.length;
  await reads[n - 1].lose();
  expect(says(v)).toEqual([NO_SIGNAL, 'Try again']);
  await fireEvent.press(v.getByLabelText('Try again'));
  expect(says(v)).toEqual(['reading']);
  await reads[0].answer(['A']);
  expect(says(v)).toEqual(['A']);
  await reads[n].lose();
  expect(says(v)).toEqual([NO_SIGNAL, 'A']);
  await go('Elsewhere'); await go('Settings');
  expect(says(v)).toEqual(['A']);
  await reads[n + 1].answer(['B']);
  expect(says(v)).toEqual(['B']);
});

it('ten taps on Try again: the newest answer stands', async () => {
  const v = await open();
  for (const r of reads.slice()) await r.lose();
  const n = reads.length;
  const press = v.getByLabelText('Try again').props.onClick as () => void;
  await act(async () => { for (let i = 0; i < 10; i++) press(); });
  expect(reads.length).toBe(n + 10);
  for (const r of reads.slice(n, -1).reverse()) await r.lose();
  expect(says(v)).toEqual(['reading']);
  await reads.at(-1)!.answer([]);
  expect(says(v)).toEqual(['No packages yet']);
});

it.each(['ios', 'android'] as const)('%s: after a failed opening a pull reads again and its sign ends, good or lost', async (as) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => as });
  const v = await open();
  for (const r of reads.slice()) await r.lose();
  const sign = () => v.getByTestId('coach-packages-list').props.refreshControl.props as { refreshing: boolean; enabled: boolean; onRefresh: () => void };
  expect(sign()).toMatchObject({ refreshing: false, enabled: true });
  for (const end of ['lost', 'good'] as const) {
    await act(async () => { sign().onRefresh(); });
    expect(sign().refreshing).toBe(true);
    await (end === 'lost' ? reads.at(-1)!.lose() : reads.at(-1)!.answer(['A']));
    expect(sign().refreshing).toBe(false);
    expect(says(v)).toEqual(end === 'lost' ? [NO_SIGNAL, 'Try again'] : ['A']);
  }
});

it('"not in this version", then a good read: the packages; and the sign for a new one is back', async () => {
  const v = await open();
  for (const r of reads.slice()) await r.lose(gone());
  expect(says(v)).toEqual(['Packages unavailable']);
  expect(v.queryByLabelText('Create package')).toBeNull();
  await go('Elsewhere'); await go('Settings');
  await reads.at(-1)!.answer(['A']);
  expect(says(v)).toEqual(['A']);
  expect(v.getByLabelText('Create package')).toBeTruthy();
});

it('known packages and a 404, an empty answer, each the newest: no old package stays', async () => {
  const v = await open();
  for (const r of reads.slice()) await r.answer(['A']);
  await go('Elsewhere'); await go('Settings');
  await reads.at(-1)!.lose(gone());
  expect(says(v)).toEqual(['Packages unavailable']);
  await go('Elsewhere'); await go('Settings');
  await reads.at(-1)!.answer(['A']);
  await go('Elsewhere'); await go('Settings');
  await reads.at(-1)!.answer([]);
  expect(says(v)).toEqual(['No packages yet']);
});

it('sign-out while a read runs, and another coach on the same phone: nothing of the first coach is on the page', async () => {
  const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const v = await open();
  const old = reads.slice();
  await v.rerender(<App who="" />);
  expect(v.getByText('signed out')).toBeTruthy();
  reads = [];
  await v.rerender(<App who="B" />);
  await go('Settings', { screen: 'CoachPackagesList' });
  expect(says(v)).toEqual(['reading']);
  for (const r of old) await r.answer(['A']);
  expect(says(v)).toEqual(['reading']);
  for (const r of reads.slice()) await r.lose();
  expect(says(v)).toEqual([NO_SIGNAL, 'Try again']);
  await fireEvent.press(v.getByLabelText('Try again'));
  await reads.at(-1)!.answer(['B']);
  expect(says(v)).toEqual(['B']);
  expect(errors.mock.calls.map((c) => String(c[0])).filter((t) => /unmounted|act\(/.test(t))).toEqual([]);
});

it.each([
  ['a 500', Object.assign(new Error('x'), { response: { status: 500 } }), 'The service is temporarily unavailable. Try again in a moment.'],
  ['a time-out', Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED' }), 'The request timed out. Check your connection and try again.'],
])('%s: its line and Try again, no empty sentence', async (_n, e, line) => {
  const v = await open();
  for (const r of reads.slice()) await r.lose(e);
  expect(v.getByText(line)).toBeTruthy();
  expect(says(v)).toEqual(['Try again']);
});

// The newest layout helper (c659888e), the real icons, the real page: where each part of the failed state stands.
describe('the failed state on a phone, by the newest layout helper', () => {
  const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
  const end = (p: Placed) => p.y + p.height;
  const rows: string[] = [];
  afterAll(() => console.log(`LS2 TABLE\n${rows.join('\n')}`));
  const SIZES = [[320, 568, 20, 0], [360, 640, 24, 0], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
  it.each(SIZES.flatMap((s) => [1, 1.3, 2].map((f) => [...s, f] as const)))('%i by %i, clock %i, foot %i, text %f', async (width, height, top, bottom, fontScale) => {
    Dimensions.set({ window: { width, height, scale: 3, fontScale } });
    for (const [what, err] of [['no signal', lost()], ['time-out', Object.assign(new Error('t'), { code: 'ETIMEDOUT' })], ['500', Object.assign(new Error('x'), { response: { status: 503 } })]] as const) {
      reads = [];
      const v = await render(
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top, bottom, left: 0, right: 0 } }}>
          <CoachPackagesListScreen navigation={{ goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined } as never} />
        </SafeAreaProvider>,
      );
      await reads[0].lose(err);
      const bar = 60 + bottom; // CoachNavigator's tab bar
      const all = onPhone([v.toJSON() as unknown as Part], { width, height: height - bar, fontScale, insets: { top, bottom, left: 0, right: 0 } });
      const button = all.find((a) => a.part.props.accessibilityLabel === 'Try again')!;
      const card = all.find((a) => (StyleSheet.flatten(a.part.props.style as object) as { borderLeftWidth?: number } | undefined)?.borderLeftWidth === 3)!;
      const label = all.find((a) => a.part.type === 'Text' && said(a.part) === 'Try again')!;
      const line = all.find((a) => a.part.type === 'Text' && /try again\.$|Try again in a moment\.$/.test(said(a.part)))!;
      rows.push(`${width}x${height} ${fontScale} ${what}: line ${line.y.toFixed(0)}-${end(line).toFixed(0)}, button ${button.y.toFixed(0)}-${end(button).toFixed(0)}, card ends ${end(card).toFixed(0)}, bar begins ${height - bar}`);
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.y).toBeGreaterThanOrEqual(end(line));
      expect(end(card)).toBeGreaterThanOrEqual(end(button) + 20);
      expect(line.x + line.width).toBeLessThanOrEqual(card.x + card.width);
      expect(Math.round(label.height)).toBe(Math.round(22 * fontScale));
      if (fontScale < 2) expect(end(button)).toBeLessThanOrEqual(height - bar);
      await v.unmount();
    }
  });
});
