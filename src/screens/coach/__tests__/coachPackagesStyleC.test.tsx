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
    <Stack.Screen name="CoachPackagesList" component={CoachPackagesListScreen as never} />
    <Stack.Screen name="CoachPackageEdit" component={CoachPackageEditScreen as never} />
    <Stack.Screen name="CoachPackageSubscribers" component={CoachPackageSubscribersScreen as never} />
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

describe('GreenBack', () => {
  it('is a 44 pt button a screen reader calls "Go back"', async () => {
    const { default: GreenBack } = jest.requireActual<{ default: React.ComponentType<{ onPress: () => void; testID?: string }> }>('../../../components/coach/GreenBack');
    const onPress = jest.fn();
    const view = await render(<GreenBack onPress={onPress} testID="back" />);
    const back = view.getByRole('button', { name: 'Go back' });
    expect(back.props.testID).toBe('back');
    expect(style(back)).toMatchObject({ width: layout.touchMin, height: layout.touchMin });
    expect(view.getByTestId('sign-chevron-back').props).toMatchObject({ size: 24, color: lightTokens.textOnAccent });
    await fireEvent.press(back);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

type State = [string, () => void, () => Promise<RenderResult>, string, string];
const STATES: State[] = [
  ['the list, loading', () => mockApi.list.mockImplementation(never), LIST, 'Packages', ''],
  ['the list', () => undefined, LIST, 'Packages', 'Strength, 12 weeks'],
  ['the list, none yet', () => mockApi.list.mockResolvedValue({ data: [] }), LIST, 'Packages', 'No packages yet'],
  ['the list, not in this version', () => mockApi.list.mockRejectedValue(refused(404, 'PACKAGES_DISABLED')), LIST, 'Packages', 'Packages unavailable'],
  ['the list, a failed read', () => mockApi.list.mockRejectedValue(refused(500)), LIST, 'Packages', 'The service is temporarily unavailable. Try again in a moment.'],
  ['a new package', () => undefined, () => EDIT(null), 'New package', 'Create package'],
  ['a package on sale', () => undefined, () => EDIT(), 'Edit package', 'Save changes'],
  ['a draft', () => undefined, () => EDIT({ status: 'draft', publishedAt: null }), 'Edit package', 'Make Strength, 12 weeks live'],
  ['an archived package', () => undefined, () => EDIT({ status: 'archived', archivedAt: '2026-10-20T00:00:00Z' }), 'Edit package', 'Archived'],
  ['the clients, loading', () => mockApi.subscribers.mockImplementation(never), CLIENTS, 'Strength, 12 weeks', ''],
  ['the clients', () => undefined, CLIENTS, 'Strength, 12 weeks', 'Riley Hart'],
  ['the clients, none yet', () => mockApi.subscribers.mockResolvedValue(page([])), CLIENTS, 'Strength, 12 weeks', 'No subscribers yet'],
  ['the clients of a package that is gone', () => mockApi.subscribers.mockRejectedValue(refused(404)), CLIENTS, 'Strength, 12 weeks', 'Not available'],
  ['the clients, a failed read', () => mockApi.subscribers.mockRejectedValue(refused(500)), CLIENTS, 'Strength, 12 weeks', 'The service is temporarily unavailable. Try again in a moment.'],
];

describe('the green top', () => {
  it.each(STATES)('%s: green up to the clock with light icons, the title a header, Back, and green above it on a pull', async (_n, given, go, title, says) => {
    given();
    const view = await go();
    if (says) await view.findByText(says);
    const head = view.getByRole('header', { name: title });
    expect(style(head).color).toBe(lightTokens.textOnAccent);
    const top = green(head);
    expect(style(top).paddingTop).toBe(INSETS.top + layout.statusBarGap);
    expect(style(top.children.find((c) => style(c).position === 'absolute'))).toMatchObject({ backgroundColor: MAST, left: 0, right: 0, top: -1000, height: 1000 });
    // It is the page's first part and scrolls with it.
    expect(scrollOf(top)).toBeTruthy();
    expect(style(view.getByTestId('status-bar-band')).backgroundColor).toBe(MAST);
    expect(view.getByText('icons-light')).toBeTruthy();
    // No spinner stands on the page.
    expect(view.root?.queryAll((n) => n.type === 'ActivityIndicator')).toHaveLength(0);
    await fireEvent.press(within(top as never).getByLabelText('Go back'));
    await view.findByText('the page under it');
    expect(style(view.getByTestId('status-bar-band')).backgroundColor).toBe(STATUS_BAR_BONE);
  });

  it.each([['the list', LIST, 'list'], ['the clients', CLIENTS, 'subscribers']] as const)(
    '%s: three still cards while it loads, a light pull sign only after it, and the same top the whole time', async (_n, go, call) => {
      let answer: (v: unknown) => void = () => undefined;
      mockApi[call].mockImplementation(() => new Promise((ok) => { answer = ok; }));
      const view = await go();
      expect(view.getByRole('progressbar').children).toHaveLength(3);
      const sign = () => scrollOf(view.getByLabelText('Go back')).props.refreshControl as React.ReactElement<{ tintColor: string; progressViewOffset?: number }> | undefined;
      expect(sign()).toBeUndefined();
      await act(async () => { answer(call === 'list' ? { data: [pkg()] } : page([person()])); });
      expect(view.queryByRole('progressbar')).toBeNull();
      expect(sign()?.props.tintColor).toBe(lightTokens.textOnAccent);
      expect(sign()?.props.progressViewOffset).toBe(INSETS.top); // under the clock and the notch, not behind them
    });

  // Android draws the pull sign around the scroll view: one that came later would draw the page, and its green, anew.
  it.each([['the list', LIST, 'list'], ['the clients', CLIENTS, 'subscribers']] as const)('%s on Android: the pull sign is there from the start and answers only once loaded', async (_n, go, call) => {
    answerAs('android');
    let answer: (v: unknown) => void = () => undefined;
    mockApi[call].mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await go();
    const props = () => (scrollOf(view.getByLabelText('Go back')).props.refreshControl as React.ReactElement<{ enabled: boolean; progressViewOffset?: number }> | undefined)?.props;
    const sign = () => props()?.enabled;
    expect(sign()).toBe(false);
    await act(async () => { answer(call === 'list' ? { data: [pkg()] } : page([person()])); });
    expect(sign()).toBe(true);
    expect(props()?.progressViewOffset).toBe(INSETS.top);
  });
});

describe('an empty page that stays open under another tab', () => {
  it.each([
    ['the list', LIST, 'list', 'No packages yet', { data: [] }, { data: [pkg()] }, 'Strength, 12 weeks'],
    ['the clients', CLIENTS, 'subscribers', 'No subscribers yet', page([]), page([person()]), 'Riley Hart'],
  ] as const)('%s: read once more when it comes back, and its empty sentence is not said while that read runs', async (_n, go, call, nothing, none, some, found) => {
    mockApi[call].mockResolvedValue(none);
    const view = await go();
    await view.findByText(nothing);
    await act(async () => { nav.navigate('Elsewhere'); });
    let answer: (v: unknown) => void = () => undefined;
    mockApi[call].mockClear().mockImplementation(() => new Promise((ok) => { answer = ok; }));
    await act(async () => { nav.navigate('Settings'); });
    expect(mockApi[call]).toHaveBeenCalledTimes(1);
    expect(view.queryByText(nothing)).toBeNull();
    expect(view.getByRole('progressbar')).toBeTruthy();
    await act(async () => { answer(some); });
    expect(view.getByText(found)).toBeTruthy();
    expect(view.queryByText(nothing)).toBeNull();
  });

  it('the list: with two reads at once it says nothing yet until the last one is answered', async () => {
    const answers: ((v: unknown) => void)[] = [];
    mockApi.list.mockImplementation(() => new Promise((ok) => { answers.push(ok); }));
    const view = await LIST();
    await act(async () => { nav.navigate('Elsewhere'); });
    await act(async () => { nav.navigate('Settings'); });
    expect(answers.length).toBeGreaterThan(1);
    await act(async () => { answers.slice(0, -1).forEach((answer) => answer({ data: [] })); });
    expect(view.queryByText('No packages yet')).toBeNull();
    expect(view.getByRole('progressbar')).toBeTruthy();
    await act(async () => { answers.at(-1)?.({ data: [] }); });
    expect(view.getByText('No packages yet')).toBeTruthy();
  });

  it('the clients: a page with people on it is not read again', async () => {
    const view = await CLIENTS();
    await view.findByText('Riley Hart');
    await act(async () => { nav.navigate('Elsewhere'); });
    await act(async () => { nav.navigate('Settings'); });
    expect(mockApi.subscribers).toHaveBeenCalledTimes(1);
  });
});

describe('the list', () => {
  it('a card: the name in two lines at most, the state, the price in serif and one line under it', async () => {
    mockApi.list.mockResolvedValue({ data: [pkg({ title: 'Long '.repeat(20).trim(), status: 'draft', publishedAt: null })] });
    const view = await LIST();
    const card = await view.findByLabelText(/^Edit Long/);
    // The card is a plain box to its edges; the button "Edit" fills it, so all of it opens the package.
    expect(style(card)).toMatchObject({ padding: 20 });
    expect(style(card.parent)).toMatchObject({ backgroundColor: lightTokens.bgSurface, padding: 0 });
    expect(within(card).getByText(/^Long/).props.numberOfLines).toBe(2);
    expect(style(within(card).getByText('Draft')).fontSize).toBe(12);
    const price = within(card).getByText(/^\$180\.00/);
    expect(style(price)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 32 });
    expect(words(price)).toBe('$180.00 / mo');
    for (const line of ['3 clients', '$540.00 / mo']) expect(style(within(card).getByText(line)).color).toBe(colors.graphite);
  });

  it('a free package: "Free" and its clients, and no "$0.00" (LAST-MENDS-7)', async () => {
    mockApi.list.mockResolvedValue({ data: [pkg({ title: 'First week free', priceCents: 0, billingInterval: 'one_time', monthlyRevenueCents: 0 })] });
    const card = await (await LIST()).findByLabelText('Edit First week free');
    expect([within(card).getByText('Free'), within(card).getByText('3 clients')]).toHaveLength(2);
    expect(within(card).queryByText(/\$/)).toBeNull();
  });

  it('REAL-MENDS: the package everyone who joins gets says so, and no other', async () => {
    const free = { priceCents: 0, billingInterval: 'one_time' as const, monthlyRevenueCents: 0 };
    mockApi.list.mockResolvedValue({ data: [pkg({ ...free, title: 'Knee start', welcome: true }), pkg({ ...free, id: 'p2', title: 'First week', welcome: false }), pkg({ ...free, id: 'p3', title: 'Old one', welcome: true, status: 'archived' })] });
    const view = await LIST();
    expect(within(await view.findByLabelText('Edit Knee start, For everyone who joins')).getByText('For everyone who joins')).toBeTruthy();
    expect([view.getByLabelText('Edit First week'), view.getByLabelText('Edit Old one')]).toHaveLength(2);
  });

  // On a 320 pt phone the page has 272 pt, and "Packages" at 40 pt is 138 wide.
  it('at twice the text on a small phone the title stays whole and the state stands under the name', async () => {
    phone(320, 640, 2);
    const view = await LIST();
    const card = await view.findByLabelText('Edit Strength, 12 weeks');
    expect(style(within(card).getByText('Strength, 12 weeks').parent)).toMatchObject({ flexDirection: 'column' });
    expect(view.getByRole('header', { name: 'Packages' }).props.maxFontSizeMultiplier).toBeLessThan(272 / 138);
  });

  it('with no package yet the button on the card makes one too', async () => {
    mockApi.list.mockResolvedValue({ data: [] });
    const view = await LIST();
    await fireEvent.press(await view.findByLabelText('Create your first package'));
    expect(nav.getCurrentRoute()).toMatchObject({ name: 'CoachPackageEdit', params: { packageId: null } });
  });

  it('plus makes a package, and is not there when packages are not', async () => {
    const view = await LIST();
    await fireEvent.press(await view.findByLabelText('Create package'));
    expect(nav.getCurrentRoute()).toMatchObject({ name: 'CoachPackageEdit', params: { packageId: null } });
    await view.unmount();
    mockApi.list.mockRejectedValue(refused(404, 'PACKAGES_DISABLED'));
    const off = await LIST();
    await off.findByText('Packages unavailable');
    expect(off.queryByLabelText('Create package')).toBeNull();
  });
});

describe('the editor', () => {
  const SALE = ['Preview as client', 'Manage content', 'View subscribers', 'Unpublish package', 'Archive package'];
  const DRAFT = SALE.filter((a) => a !== 'Unpublish package');
  it.each([
    ['on sale, Stripe ready', {}, { state: 'active' }, ['Share package link', 'QR code for Strength, 12 weeks'], SALE],
    ['on sale, Get paid not finished', {}, { state: 'not_started' }, ['Get paid'], SALE],
    ['on sale, the check failed', {}, null, ['Try again'], SALE],
    ['a draft', { status: 'draft', publishedAt: null }, null, [], ['Make Strength, 12 weeks live', ...DRAFT]],
    ['archived', { status: 'archived' }, null, [], DRAFT],
  ] as const)('%s: first how it is shared, then the fields; after Save changes what a draft asks for, then the rows', async (_n, over, connect, first, order) => {
    if (connect) mockConnect.mockResolvedValue(connect); else mockConnect.mockRejectedValue(new Error('net'));
    const view = await EDIT(over as Partial<CoachPackage>);
    const buttons = within(view.getByTestId('coach-package-edit')).getAllByRole('button');
    const all = buttons.map((b) => b.props.accessibilityLabel);
    expect(all.slice(0, 2 + first.length)).toEqual(['Go back', ...first, 'One-time']);
    expect(all.slice(all.indexOf('Save changes') + 1)).toEqual(order);
    // Save changes is the one filled button of the page.
    const filled = buttons.filter((b) => style(b).backgroundColor === lightTokens.accent && Number(style(b).minHeight) >= 54);
    expect(filled.map((b) => b.props.accessibilityLabel)).toEqual(['Save changes']);
  });

  // Where nothing will ever take its place the block would stand for good, in the place of Make live or of nothing.
  it.each([
    ['on sale while Stripe is asked', {}, never, 2],
    ['a coach whose money is the head coach\'s', {}, async () => { throw Object.assign(new Error('403'), { response: { status: 403, data: { kind: 'sub_coach_billing_blocked' } } }); }, 0],
    ['a draft', { status: 'draft', publishedAt: null }, never, 0],
    ['archived', { status: 'archived', archivedAt: '2026-11-01T00:00:00Z' }, never, 0],
    ['in euro', { currency: 'eur' }, never, 0],
  ] as const)('%s: the still blocks in the place of Share and QR code, and that they never look like an empty text box', async (_n, over, asked, there) => {
    mockConnect.mockImplementation(asked);
    const view = await EDIT(over as Partial<CoachPackage>);
    const blocks = view.queryAllByTestId('package-share-checking', { includeHiddenElements: true });
    expect(blocks).toHaveLength(there);
    for (const block of blocks) {
      const still = style(block);
      expect(still).toMatchObject({ backgroundColor: lightTokens.data.trackLight, borderColor: lightTokens.data.trackLight });
      expect(style(view.getByPlaceholderText('e.g. 12-week transformation')).backgroundColor).not.toBe(still.backgroundColor);
    }
  });

  it('a row says its words, its second line and nothing about its arrow; while busy the sign stands there and a second tap does nothing', async () => {
    mockApi.unpublish.mockImplementation(never);
    const view = await EDIT();
    const row = view.getByLabelText('Unpublish package');
    expect(Number(style(row).minHeight)).toBeGreaterThanOrEqual(60);
    expect(within(row).getByText('On sale. Unpublishing stops new sales; current clients keep access.')).toBeTruthy();
    expect(row.props.accessibilityHint).toBe('On sale. Unpublishing stops new sales; current clients keep access.');
    expect(view.getByText('View subscribers (3)')).toBeTruthy();
    const arrow = within(row).getByTestId('sign-chevron-forward', { includeHiddenElements: true });
    expect(arrow.props).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no' });
    await fireEvent.press(row);
    const busy = view.getByLabelText('Unpublish package');
    expect(busy.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect(within(busy).queryByTestId('sign-chevron-forward', { includeHiddenElements: true })).toBeNull();
    expect(within(busy).getByText('Unpublish package')).toBeTruthy();
    await fireEvent.press(busy);
    expect(mockApi.unpublish).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Unpublish package', {}, 'unpublish'], ['Make Strength, 12 weeks live', { status: 'draft', publishedAt: null }, 'publish'],
  ] as const)('%s: two taps before the page is drawn again send one request, and a later tap one more', async (name, over, call) => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi[call].mockImplementation(() => new Promise((_ok, no) => { answer = no; }));
    const view = await EDIT(over as Partial<CoachPackage>);
    await twice(view.getByLabelText(name));
    expect(mockApi[call]).toHaveBeenCalledTimes(1);
    await act(async () => { answer(refused(500)); });
    await fireEvent.press(view.getByLabelText(name));
    expect(mockApi[call]).toHaveBeenCalledTimes(2);
  });

  // Unpublish acts at once and Archive asks first: a tap aimed at a row that has just moved away may not take a package off sale.
  it('Unpublish takes no tap in the half second after its row moved, as when the sentence over Get paid comes in', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(50_000);
    const view = await EDIT();
    await fireEvent(view.getByTestId('package-edit-live'), 'layout', { nativeEvent: { layout: { x: 0, y: 1300, width: 342, height: 400 } } });
    for (const [at, sent] of [[50_020, 0], [50_490, 0], [50_510, 1]]) {
      now.mockReturnValue(at);
      await fireEvent.press(view.getByLabelText('Unpublish package'));
      expect(mockApi.unpublish).toHaveBeenCalledTimes(sent);
    }
  });

  it('Archive package shows its sign and takes no second tap while it is archived, and none afterwards', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.archive.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await EDIT();
    const row = () => view.getByLabelText('Archive package');
    await fireEvent.press(row());
    const [, , buttons] = (Alert.alert as jest.Mock).mock.calls.at(-1) as [string, string, { text: string; onPress?: () => void }[]];
    await act(async () => { buttons.find((b) => b.text === 'Archive')?.onPress?.(); });
    expect(row().props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect((row() as unknown as { queryAll: (is: (n: Node) => boolean) => Node[] }).queryAll((n) => n.type === 'ActivityIndicator')).toHaveLength(1);
    await fireEvent.press(row());
    await act(async () => { answer({ data: pkg({ status: 'archived', archivedAt: '2026-10-20T00:00:00Z' }) }); });
    expect(within(row()).getByText('Archived')).toBeTruthy();
    expect(row().props.accessibilityState).toMatchObject({ busy: false, disabled: true });
    await fireEvent.press(row());
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(mockApi.archive).toHaveBeenCalledTimes(1);
  });

  it('a number of clients the server does not have is left out', async () => {
    const view = await EDIT({ statsAvailable: false });
    expect(within(view.getByLabelText('View subscribers')).getByText('View subscribers')).toBeTruthy();
    expect(view.queryByText(/View subscribers \(/)).toBeNull();
  });

  it('the price is typed on the number keys, twelve signs at most', async () => {
    const view = await EDIT(null);
    expect(view.getByPlaceholderText('199.00').props).toMatchObject({ keyboardType: 'decimal-pad', maxLength: 12 });
  });

  it.each([[320, 1], [320, 1.3], [320, 2], [360, 1.3], [390, 1]])('%i wide, text at %f: twelve signs of a price fit its line', async (width, scale) => {
    phone(width, 640, scale);
    const view = await EDIT(null);
    const field = view.getByPlaceholderText('199.00');
    expect(style(field)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', color: lightTokens.textPrimary });
    if (scale === 1) expect(style(field).fontSize).toBe(48);
    await fireEvent.changeText(field, '123456789.99');
    // Cormorant's widest lining digit is 0.4931 em (read from the font).
    expect(Number(style(view.getByPlaceholderText('199.00')).fontSize) * scale * 0.4931 * 12).toBeLessThanOrEqual(width - 2 * layout.gutter);
  });

  it.each([
    [390, 1, 4, 5], [375, 1, 4, 5], [360, 1, 4, 2], [320, 1, 2, 2], [390, 1.3, 2, 2],
  ])('%i wide, text at %f: Billing stands %i in a row and Free trial %i, all the same width and 44 high', async (width, scale, billing, trial) => {
    phone(width, 844, scale);
    const view = await EDIT(null);
    const row = (names: string[]) => names.map((n) => style(view.getByLabelText(n)));
    for (const [cells, inRow] of [[row(['One-time', 'Monthly', 'Quarterly', 'Yearly']), billing],
      [row(['No free trial', '3-day free trial', '7-day free trial', '14-day free trial', '30-day free trial']), trial]] as const) {
      expect(new Set(cells.map((c) => c.width)).size).toBe(1);
      expect(Math.min(...cells.map((c) => Number(c.minHeight)))).toBeGreaterThanOrEqual(44);
      const [cell, room] = [Number(cells[0].width), width - 2 * layout.gutter - 8 - 2 * StyleSheet.hairlineWidth];
      expect(Math.floor((room + 4) / (cell + 4))).toBe(inRow);
    }
  });

  it('the error of a save stands right above the button', async () => {
    const view = await EDIT({ priceCents: 500 });
    await fireEvent.changeText(view.getByPlaceholderText('199.00'), '4');
    await fireEvent.press(view.getByLabelText('Save changes'));
    const button = view.getByLabelText('Save changes') as unknown as Node;
    const around = button.parent!.children as Node[];
    expect(style(around[around.indexOf(button) - 1]).color).toBe(colors.error);
    expect(mockApi.update).not.toHaveBeenCalled();
  });

  it.each([['ios', layout.statusBarGap], ['android', INSETS.top + layout.statusBarGap]] as const)('the buyer preview on %s: its bar is the green of the page under it, and Close leads back', async (os, top) => {
    answerAs(os);
    const view = await EDIT();
    await fireEvent.press(view.getByLabelText('Preview as client'));
    const bar = view.getByTestId('coach-package-preview-bar');
    expect(style(bar)).toMatchObject({ backgroundColor: MAST, paddingTop: top });
    expect(style(within(bar).getByRole('header', { name: 'Client preview' }))).toMatchObject({ color: lightTokens.textOnAccent, fontSize: 22 });
    await fireEvent.press(within(bar).getByLabelText('Close preview'));
    expect(view.queryByTestId('coach-package-preview-bar')).toBeNull();
  });

  // The keyboard view is the page itself, so nothing above it goes uncounted; an iPhone leaves the rest to the page.
  it.each([[390, 844, 336], [375, 667, 260]])('iPhone %i by %i: the field in use and the button end above the keyboard', async (width, height, keyboard) => {
    answerAs('ios');
    phone(width, height);
    const view = await EDIT();
    const around = view.getByTestId('coach-package-edit');
    const area = scrollOf(view.getByPlaceholderText('199.00'));
    await act(async () => { around.props.onLayout({ persist: () => undefined, nativeEvent: { layout: { x: 0, y: 0, width, height } } }); });
    const e = { endCoordinates: { screenX: 0, screenY: height - keyboard, width, height: keyboard }, duration: 0, easing: 'keyboard' };
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', e); DeviceEventEmitter.emit('keyboardWillChangeFrame', e); });
    expect(style(view.getByTestId('coach-package-edit')).paddingBottom).toBe(keyboard);
    const room = height - keyboard;
    await act(async () => { (area.props.onLayout as ((e: object) => void) | undefined)?.({ nativeEvent: { layout: { x: 0, y: 0, width, height: room } } }); });
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    const field = { top: 620, height: 96 };
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(24, field.top, 342, field.height) } as never);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', e); });
    // At least the end of the field: what stands under it comes too (coachPackagesOnPhone.test.tsx). Its top stays in sight.
    const { y } = to.mock.calls.at(-1)?.[0] as { y: number };
    expect(y).toBeGreaterThanOrEqual(field.top + field.height - room);
    expect(y).toBeLessThanOrEqual(field.top);
    // The button is in the same scroll area, one scroll away, and the first tap on it lands.
    expect(scrollOf(view.getByLabelText('Save changes'))).toBe(scrollOf(view.getByPlaceholderText('199.00')));
    expect(area.props.keyboardShouldPersistTaps).toBe('handled');
  });
});

describe('the clients of a package', () => {
  it('the name in three lines at most, and the two numbers in the green', async () => {
    const view = await CLIENTS('A name of a package that is long '.repeat(3).trim());
    await view.findByText('Riley Hart');
    expect(view.getByRole('header').props.numberOfLines).toBe(3);
    for (const [number, label] of [['1', 'Clients with access'], ['$180.00', 'MRR']]) {
      const [n, l] = [view.getByText(number), view.getByText(label)];
      expect(green(n)).toBe(green(l));
      expect(style(n)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 32, color: lightTokens.textOnAccent });
      expect(style(l).color).toBe(lightTokens.textOnMastheadMuted);
    }
  });

  it.each([[320, 1.3], [320, 2], [390, 1]])('%i wide, text at %f: both numbers have one size and the longer one fits its half', async (width, scale) => {
    phone(width, 640, scale);
    mockApi.subscribers.mockResolvedValue(page([person()], { totalActive: 1200, monthlyRecurringRevenueCents: 1234567890 }));
    const view = await CLIENTS();
    const [a, b] = [await view.findByText('1200'), view.getByText('$12,345,678.90')].map((n) => Number(style(n).fontSize));
    expect(a).toBe(b);
    expect(b * scale * 0.4931 * '$12,345,678.90'.length).toBeLessThanOrEqual(width / 2 - layout.gutter - 16);
  });

  it('numbers the server does not have say so in the green, as before', async () => {
    mockApi.subscribers.mockResolvedValue(page([person()], { totalActive: null, monthlyRecurringRevenueCents: null }));
    const view = await CLIENTS();
    await view.findByText('Riley Hart');
    for (const n of view.getAllByText('Not available')) expect(green(n)).toBeTruthy();
    expect(view.getAllByText('Not available')).toHaveLength(2);
  });

  it('Load more clients: two taps before the page is drawn again send one request, and it is off until that is answered', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.subscribers.mockResolvedValueOnce(page([person()], { nextOffset: 50 })).mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await CLIENTS();
    await twice(await view.findByLabelText('Load more clients'));
    expect(mockApi.subscribers.mock.calls).toEqual([['p1'], ['p1', 50]]);
    expect(view.getByText('Loading clients')).toBeTruthy();
    expect(view.getByLabelText('Load more clients').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => { answer(page([person({ id: 's2', name: 'Avery Cole' })], { nextOffset: 100 })); });
    expect(view.getByText('Avery Cole')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Load more clients'));
    expect(mockApi.subscribers).toHaveBeenLastCalledWith('p1', 100);
  });

  it('a person: name, state, the line of access and dates, the price; more of them one tap away, with its error above it', async () => {
    mockApi.subscribers.mockResolvedValueOnce(page([person()], { nextOffset: 50 })).mockRejectedValueOnce(refused(500));
    const view = await CLIENTS();
    const name = await view.findByText('Riley Hart');
    let row = name as unknown as Node;
    while (!words(row).includes('Package price')) row = row.parent!;
    expect(words(row)).toBe('Riley HartActiveAccess active \u00b7 Started Oct\u00a01,\u00a02026 \u00b7 Renews Nov\u00a01,\u00a02026Package price $180.00');
    const more = view.getByLabelText('Load more clients');
    expect(Number(style(more).minHeight)).toBeGreaterThanOrEqual(48);
    await fireEvent.press(more);
    const failed = await view.findByText('The service is temporarily unavailable. Try again in a moment.');
    const foot = failed.parent as unknown as Node;
    const at = (n: unknown) => (foot.children as Node[]).findIndex((c) => c === n || words(c) === words(n));
    expect(at(failed)).toBeLessThan(at(view.getByLabelText('Load more clients')));
  });
});
