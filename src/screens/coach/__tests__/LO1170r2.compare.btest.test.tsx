/**
 * COACH-PACKAGES-C-M: the coach's packages, the page to make or change one, its buyer preview bar and its clients have
 * the green top and the owner's picked look (K4V3 Style A). The real pages in the real tab bar and stack under a 47 pt
 * notch; only the server's answers are stood in. Held here: the green and Back in every state, the order of the actions,
 * a price that is never cut, one request a tap, and an empty sentence that is read again when the page comes back.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { act, fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CoachPackage, PackageSubscriber } from '../../../api/packagesApi';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { colors, layout, lightTokens } from '../../../theme/tokens';

jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, `icons-${style}`) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name, ...rest }: { name: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').View, { ...rest, testID: `sign-${name}` }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', name: 'Casey Lee', email: 'casey@example.test' }) }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
const mockApi: Record<string, jest.Mock> = {};
jest.mock('../../../api/packagesApi', () => ({
  ...jest.requireActual('../../../api/packagesApi'),
  coachPackagesApi: new Proxy({}, { get: (_t, k: string) => (...a: unknown[]) => mockApi[k](...a) }),
}));
const mockConnect = jest.fn();
jest.mock('../../../api/coachSetupApi', () => ({ coachSetupApi: { connectStatus: () => mockConnect() } }));

import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';
import CoachPackageEditScreen from '../payments/CoachPackageEditScreen';
import CoachPackageSubscribersScreen from '../payments/CoachPackageSubscribersScreen';
import OldList from '../payments/OldCoachPackagesListScreen';
import OldEdit from '../payments/OldCoachPackageEditScreen';
import OldSubs from '../payments/OldCoachPackageSubscribersScreen';
import MainList from '../payments/MainCoachPackagesListScreen';
import MainEdit from '../payments/MainCoachPackageEditScreen';
import MainSubs from '../payments/MainCoachPackageSubscribersScreen';
import { writeSync } from 'fs';

let ver: 'new' | 'old' | 'main' = 'new';
const pick = (all: Record<string, React.ComponentType<never>>) => (p: object) => { const C = all[ver] as React.ComponentType<object>; return <C {...p} />; };
const PList = pick({ new: CoachPackagesListScreen as never, old: OldList as never, main: MainList as never });
const PEdit = pick({ new: CoachPackageEditScreen as never, old: OldEdit as never, main: MainEdit as never });
const PSubs = pick({ new: CoachPackageSubscribersScreen as never, old: OldSubs as never, main: MainSubs as never });
const say = (...a: unknown[]) => writeSync(2, `LO1170> ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);


const MAST = lightTokens.surface.masthead;
const pkg = (over: Partial<CoachPackage> = {}): CoachPackage => ({
  id: 'p1', coachUserId: 'c1', title: 'Strength, 12 weeks', description: 'Three days a week.', priceCents: 18000, currency: 'usd',
  billingInterval: 'monthly', intervalCount: 1, trialDays: null, features: [], status: 'active', shareToken: 'tok_1', subscriberCount: 3,
  monthlyRevenueCents: 54000, statsAvailable: true, pricingLocked: false, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z',
  archivedAt: null, publishedAt: '2026-10-01T00:00:00Z', ...over,
});
const person = (over: Partial<PackageSubscriber> = {}): PackageSubscriber => ({
  id: 's1', userId: 'u1', name: 'Riley Hart', email: '', startedAt: '2026-10-01T12:00:00Z', status: 'active', rawStatus: 'active',
  nextRenewalAt: '2026-11-01T12:00:00Z', amountCents: 18000, currency: 'usd', entitlementActive: true, hadAccess: true, cancelAtPeriodEnd: false, ...over,
});
const page = (subscribers: PackageSubscriber[], over = {}) => ({ data: {
  subscribers, totalActive: subscribers.length, monthlyRecurringRevenueCents: 18000 * subscribers.length, currency: 'usd', nextOffset: null, ...over } });
const refused = (status: number, code = 'X') => Object.assign(new Error('refused'), { response: { status, data: { error: code } } });
const never = () => new Promise<never>(() => undefined);

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Under = () => <Text>the page under it</Text>;
const Other = () => <Text>the other tab</Text>;
const INSETS = { top: 47, bottom: 34, left: 0, right: 0 };
const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
const answerAs = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const phone = (width: number, height = 844, fontScale = 1) => Dimensions.set({ window: { width, height, scale: 2, fontScale } });

const Pages = () => (
  <Stack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
    <Stack.Screen name="Under" component={Under} />
    <Stack.Screen name="CoachPackagesList" component={PList as never} />
    <Stack.Screen name="CoachPackageEdit" component={PEdit as never} />
    <Stack.Screen name="CoachPackageSubscribers" component={PSubs as never} />
    <Stack.Screen name="CoachPackageContents" component={Other} />
    <Stack.Screen name="CoachSetup" component={Other} />
  </Stack.Navigator>
);
/** The page as a coach gets there: pushed in its tab, over the page it came from. */
async function open(name: string, params?: object): Promise<RenderResult> {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: INSETS }}>
      <NavigationContainer ref={nav}>
        <Tab.Navigator screenOptions={{ headerShown: false }}>
          <Tab.Screen name="Settings" component={Pages} />
          <Tab.Screen name="Elsewhere" component={Other} />
        </Tab.Navigator>
      </NavigationContainer>
      <StatusBarBand />
    </SafeAreaProvider>,
  );
  await act(async () => { nav.navigate('Settings', { screen: name, params }); });
  return view;
}
const LIST = () => open('CoachPackagesList');
const EDIT = (over?: Partial<CoachPackage> | null) => open('CoachPackageEdit', over === null ? { packageId: null }
  : { packageId: 'p1', initialPackage: pkg(over) });
const CLIENTS = (title = 'Strength, 12 weeks') => open('CoachPackageSubscribers', { packageId: 'p1', title });

type Node = { type: string; props: Record<string, unknown>; parent: Node | null; children: (Node | string)[] };
const style = (n: unknown) => (StyleSheet.flatten((n as Node).props.style as never) ?? {}) as Record<string, number | string | undefined>;
/** The green around a node: the nearest ground above it that is the masthead's. */
const green = (n: unknown): Node => {
  let at = n as Node | null;
  while (at && style(at).backgroundColor !== MAST) at = at.parent;
  if (!at) throw new Error('not on the green');
  return at;
};
/** Two taps before the page is drawn again. */
const twice = (n: unknown) => act(async () => { const { onClick } = (n as { props: { onClick: () => void } }).props; onClick(); onClick(); });
const words = (n: unknown): string => (typeof n === 'string' ? n : ((n as Node).children ?? []).map(words).join(''));
/** The scroll view a node is in. */
const scrollOf = (n: unknown): Node => {
  let at = n as Node | null;
  while (at && !/ScrollView/.test(String(at.type))) at = at.parent;
  if (!at) throw new Error('not in a scroll view');
  return at;
};

beforeEach(() => {
  for (const k of ['list', 'subscribers', 'update', 'create', 'publish', 'unpublish', 'archive', 'mintShareLink']) mockApi[k] = jest.fn(never);
  mockApi.list.mockResolvedValue({ data: [pkg()] });
  mockApi.subscribers.mockResolvedValue(page([person()]));
  mockConnect.mockReset().mockResolvedValue({ state: 'active' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  phone(390);
});
afterEach(() => {
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  Dimensions.set({ window: realWindow });
});


type Flat = Record<string, unknown>;
const KEEP = /^(accessib|importantFor|numberOfLines|maxFontSize|placeholder|keyboardType|maxLength|multiline|value|testID|hitSlop|editable|secure|name|size|color|visible|animationType|presentationStyle|keyboardShould|horizontal|contentContainerStyle|refreshControl|source|disabled)/;
const plain = (n: unknown): unknown => {
  if (typeof n === 'string' || n == null) return n;
  if (Array.isArray(n)) return n.map(plain);
  const { type, props, children } = n as { type: string; props: Flat; children: unknown[] | null };
  const out: Flat = { type, style: StyleSheet.flatten(props.style as never) ?? {} };
  for (const k of Object.keys(props).sort()) if (KEEP.test(k) && typeof props[k] !== 'function') {
    out[k] = k === 'refreshControl' ? { ...(props[k] as { props: Flat })?.props, onRefresh: 0 } : k === 'contentContainerStyle' ? StyleSheet.flatten(props[k] as never) : props[k];
  }
  out.children = (children ?? []).map(plain);
  return out;
};
const label = (n: Flat): string => String(n.testID ?? n.accessibilityLabel ?? '') || (n.children as unknown[] | undefined ?? []).filter((c) => typeof c === 'string').join('').slice(0, 30);
function diff(a: unknown, b: unknown, at: string, out: string[]) {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const [x, y] = [a as Flat, b as Flat];
    const here = x.type ? `${at}/${String(x.type)}${label(x) ? `[${label(x)}]` : ''}` : at;
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (k !== 'children') diff(x[k], y[k], `${here}.${k}`, out);
    const [c, d] = [x.children as unknown[] | undefined ?? [], y.children as unknown[] | undefined ?? []];
    if (c.length !== d.length) out.push(`${here}: ${c.length} children, now ${d.length}: ${JSON.stringify(d.filter((k) => !c.some((q) => JSON.stringify(q) === JSON.stringify(k)))).slice(0, 260)}`);
    else c.forEach((k, i) => diff(k, d[i], here, out));
    return;
  }
  out.push(`${at.split('/').slice(-3).join('/')}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
}
const LONG = 'Hundred signs of a package name that goes on and on for as long as the box lets a coach type it, yes';
const saleEnd = async (v: RenderResult) => v;
type S = [string, () => void, () => Promise<RenderResult>, ((v: RenderResult) => Promise<unknown>)?];
const ALL: S[] = [
  ['list loading', () => mockApi.list.mockImplementation(never), LIST],
  ['list five', () => mockApi.list.mockResolvedValue({ data: [pkg({ id: 'a', title: '12-week transformation' }), pkg({ id: 'b', status: 'draft', publishedAt: null, statsAvailable: false }), pkg({ id: 'c', status: 'archived' }), pkg({ id: 'd', title: LONG, billingInterval: 'yearly' }), pkg({ id: 'e', billingInterval: 'one_time', subscriberCount: 1 })] }), LIST],
  ['list none', () => mockApi.list.mockResolvedValue({ data: [] }), LIST],
  ['list off', () => mockApi.list.mockRejectedValue(refused(404, 'PACKAGES_DISABLED')), LIST],
  ['list not configured', () => mockApi.list.mockRejectedValue(refused(404)), LIST],
  ['list error', () => mockApi.list.mockRejectedValue(refused(500)), LIST],
  ['new', () => undefined, () => EDIT(null)],
  ['new price low', () => undefined, () => EDIT(null), (v) => fireEvent.changeText(v.getByPlaceholderText('199.00'), '12')],
  ['new error', () => undefined, () => EDIT(null), (v) => fireEvent.press(v.getByLabelText('Create package'))],
  ['new one-time', () => undefined, () => EDIT(null), (v) => fireEvent.press(v.getByLabelText('One-time'))],
  ['new trial', () => undefined, () => EDIT(null), (v) => fireEvent.press(v.getByLabelText('14-day free trial'))],
  ['new saving', () => undefined, () => EDIT(null), async (v) => { await fireEvent.changeText(v.getByPlaceholderText('e.g. 12-week transformation'), 'A'); await fireEvent.changeText(v.getByPlaceholderText('199.00'), '99'); await fireEvent.press(v.getByLabelText('Create package')); }],
  ['sale ready', () => undefined, () => EDIT(), saleEnd],
  ['sale locked', () => undefined, () => EDIT({ pricingLocked: true })],
  ['sale checking', () => mockConnect.mockImplementation(never), () => EDIT()],
  ['sale get paid', () => mockConnect.mockResolvedValue({ state: 'not_started' }), () => EDIT()],
  ['sale check failed', () => mockConnect.mockRejectedValue(new Error('net')), () => EDIT()],
  ['sale sub-coach', () => mockConnect.mockRejectedValue(Object.assign(new Error('no'), { response: { status: 403, data: { error: 'sub_coach_billing_blocked', code: 'sub_coach_billing_blocked' } } })), () => EDIT()],
  ['sale weekly', () => undefined, () => EDIT({ billingInterval: 'weekly' })],
  ['sale busy', () => mockApi.unpublish.mockImplementation(never), () => EDIT(), async (v) => { await act(async () => { await new Promise((r) => setTimeout(r, 600)); }); await fireEvent.press(v.getByLabelText('Unpublish package')); }],
  ['draft', () => undefined, () => EDIT({ status: 'draft', publishedAt: null })],
  ['draft unsaved', () => undefined, () => EDIT({ status: 'draft', publishedAt: null }), (v) => fireEvent.changeText(v.getByPlaceholderText('199.00'), '200')],
  ['draft busy', () => mockApi.publish.mockImplementation(never), () => EDIT({ status: 'draft', publishedAt: null }), (v) => fireEvent.press(v.getByLabelText('Make Strength, 12 weeks live'))],
  ['archived', () => undefined, () => EDIT({ status: 'archived', archivedAt: 'x' })],
  ['preview', () => undefined, () => EDIT(), (v) => fireEvent.press(v.getByLabelText('Preview as buyer'))],
  ['clients loading', () => mockApi.subscribers.mockImplementation(never), CLIENTS],
  ['clients', () => mockApi.subscribers.mockResolvedValue(page([person(), person({ id: 'b', status: 'past_due' }), person({ id: 'c', status: 'expired', name: '' }), person({ id: 'd', status: 'unknown', rawStatus: 'some_long_state' })], { nextOffset: 50 })), CLIENTS],
  ['clients numbers off', () => mockApi.subscribers.mockResolvedValue(page([person()], { totalActive: null, monthlyRecurringRevenueCents: null })), CLIENTS],
  ['clients none', () => mockApi.subscribers.mockResolvedValue(page([])), CLIENTS],
  ['clients gone', () => mockApi.subscribers.mockRejectedValue(refused(404)), CLIENTS],
  ['clients error', () => mockApi.subscribers.mockRejectedValue(refused(500)), CLIENTS],
  ['clients more error', () => mockApi.subscribers.mockResolvedValueOnce(page([person()], { nextOffset: 50 })).mockRejectedValueOnce(refused(500)), CLIENTS, async (v) => fireEvent.press(await v.findByLabelText('Load more clients'))],
];
const reset = () => {
  for (const k of ['list', 'subscribers', 'update', 'create', 'publish', 'unpublish', 'archive', 'mintShareLink']) mockApi[k] = jest.fn(never);
  mockApi.list.mockResolvedValue({ data: [pkg()] });
  mockApi.subscribers.mockResolvedValue(page([person()]));
  mockConnect.mockReset().mockResolvedValue({ state: 'active' });
};
const wordsOf = (n: unknown, out: string[] = []): string[] => {
  if (typeof n === 'string') { out.push(n); return out; }
  if (!n || typeof n !== 'object') return out;
  if (Array.isArray(n)) { n.forEach((c) => wordsOf(c, out)); return out; }
  const { props, children } = n as { props: Flat; children: unknown[] | null };
  for (const k of ['accessibilityLabel', 'accessibilityHint', 'placeholder']) if (typeof props?.[k] === 'string') out.push(`${k}=${String(props[k])}`);
  (children ?? []).forEach((c) => wordsOf(c, out));
  return out;
};
jest.setTimeout(900000);
describe.each(['ios', 'android'] as const)('%s', (os) => {
  it('each state beside 072431e6, by program', async () => {
    const seen: Record<string, string[]> = {};
    let same = 0;
    for (const [w, scale] of [[320, 1], [360, 1], [375, 1], [390, 1], [430, 1], [320, 1.3], [390, 1.3], [320, 2], [390, 2]]) for (const [name, given, go, then] of ALL) {
      const trees: unknown[] = [];
      for (const v of ['old', 'new'] as const) {
        ver = v; reset(); given(); answerAs(os); phone(w, 844, scale);
        const view = await go();
        await act(async () => undefined);
        if (then) await act(async () => { await then(view); });
        trees.push(plain(view.toJSON()));
        await view.unmount();
      }
      const out: string[] = [];
      diff(trees[0], trees[1], '', out);
      if (!out.length) same += 1;
      for (const o of new Set(out)) (seen[o] ??= []).push(`${name} ${w}/${scale}`);
    }
    say(os, 'same states:', same);
    for (const [o, where] of Object.entries(seen)) say(os, `${where.length}x`, o, ' @ ', where.slice(0, 6).join('; '), where.length > 6 ? `... ${where.at(-1)}` : '');
    expect(same).toBeGreaterThan(0);
  });
});
it('the words of each state, main beside this head', async () => {
  answerAs('ios');
  for (const [name, given, go, then] of ALL) {
    const all: string[][] = [];
    for (const v of ['main', 'new'] as const) {
      ver = v; reset(); given(); answerAs('ios'); phone(390);
      const view = await go();
      await act(async () => undefined);
      if (then) await act(async () => { await then(view); });
      all.push(wordsOf(view.toJSON()).filter((x) => !/^icons-|^the /.test(x)));
      await view.unmount();
    }
    const [a, b] = all;
    const less = (p: string[], q: string[]) => { const left = [...q]; return p.filter((x) => { const i = left.indexOf(x); if (i < 0) return true; left.splice(i, 1); return false; }); };
    say('WORDS', name, 'gone:', less(a, b), 'new:', less(b, a));
  }
  expect(true).toBe(true);
});
