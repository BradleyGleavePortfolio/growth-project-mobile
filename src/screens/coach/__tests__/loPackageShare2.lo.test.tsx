/**
 * PACKAGE-SHARE-M (#DYN-E88 point 3, style A #ALM-E209): Share and QR code on the card of each package and first on Edit
 * package, one card over the list while Get paid is not finished, and the white page with a package's code.
 * The real pages in the real tab bar and stack under a 47 pt notch; only the server's answers are stood in.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Dimensions, Platform, ScrollView, Share, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CoachPackage } from '../../../api/packagesApi';
import CodeQr from '../../../components/coach/CodeQr';
import { StatusBarBand } from '../../../components/StatusBarBand';
import { track } from '../../../lib/analytics';
import { qrMatrix, qrPath } from '../../../lib/qrMatrix';
import { lightTokens } from '../../../theme/tokens';
import { buildPackageShareUrl } from '../../../utils/packageShare';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS);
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

const DAY = '2026-10-01T00:00:00Z';
const pkg = (over: Partial<CoachPackage> = {}): CoachPackage => ({
  id: 'p1', coachUserId: 'c1', title: 'Strength, 12 weeks', description: 'Three days a week.', priceCents: 18000, currency: 'usd',
  billingInterval: 'monthly', intervalCount: 1, trialDays: null, features: [], status: 'active', shareToken: 'tok_1', subscriberCount: 3,
  monthlyRevenueCents: 54000, statsAvailable: true, pricingLocked: false, createdAt: DAY, updatedAt: DAY, archivedAt: null, publishedAt: DAY, ...over,
});
const DRAFT = pkg({ id: 'p2', title: 'Marathon block', status: 'draft', publishedAt: null, shareToken: 'tok_2' });
const OLD = pkg({ id: 'p3', title: 'Starter plan', status: 'archived', archivedAt: DAY, shareToken: 'tok_3' });
const POUNDS = pkg({ id: 'p4', title: 'London days', currency: 'gbp', shareToken: 'tok_4' });
const NEW = pkg({ shareToken: null });
const never = () => new Promise<never>(() => undefined);
const offline = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const teamMember = () => Object.assign(new Error('403'), { response: { status: 403, data: { kind: 'sub_coach_billing_blocked' } } });

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Other = () => <Text>another page</Text>;
const Pages = () => (
  <Stack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
    <Stack.Screen name="Under" component={Other} />
    <Stack.Screen name="CoachPackagesList" component={CoachPackagesListScreen as never} />
    <Stack.Screen name="CoachPackageEdit" component={CoachPackageEditScreen as never} />
    <Stack.Screen name="CoachSetup" component={Other} />
  </Stack.Navigator>
);
const INSETS = { top: 47, bottom: 34, left: 0, right: 0 };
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
const LIST = (...items: CoachPackage[]) => { mockApi.list.mockResolvedValue({ data: items }); return open('CoachPackagesList'); };
const EDIT = (over?: Partial<CoachPackage>) => open('CoachPackageEdit', { packageId: 'p1', initialPackage: pkg(over) });
const away = () => act(async () => { nav.navigate('Elsewhere'); });
const back = () => act(async () => { nav.navigate('Settings'); });

type Node = { type: string; props: Record<string, unknown>; parent: Node | null; children: (Node | string)[] };
const style = (n: unknown) => (StyleSheet.flatten((n as Node).props.style as never) ?? {}) as Record<string, number | string | undefined>;
const words = (n: unknown): string => (typeof n === 'string' ? n : ((n as Node).children ?? []).map(words).join(''));
/** Two taps before the page is drawn again. */
const twice = (n: unknown) => act(async () => { const { onClick } = (n as { props: { onClick: () => void } }).props; onClick(); onClick(); });
const labels = (view: RenderResult) => view.getAllByRole('button').map((b) => String(b.props.accessibilityLabel));
const still = (view: RenderResult) => view.queryAllByTestId('package-share-checking', { includeHiddenElements: true });
/** What the drawn code holds: the path of the squares, as the app makes it from an address. */
const drawnCode = (code: unknown) => (code as { queryAll: (is: (n: Node) => boolean) => Node[] }).queryAll((n) => n.type === 'RNSVGPath')[0].props.d;
const codeOf = (token: string) => qrPath(qrMatrix(buildPackageShareUrl(token)), 4);
const sheet = () => Share.share as unknown as jest.Mock;
const alerts = () => (Alert.alert as jest.Mock).mock.calls;

const NOT_READY = 'Finish Get paid setup to share your packages.';
const NOT_CHECKED = 'This could not be checked just now.';
const SHARE = 'Share Strength, 12 weeks';
const CODE = 'QR code for Strength, 12 weeks';

const realWindow = Dimensions.get('window');
beforeEach(() => {
  jest.clearAllMocks();
  for (const k of ['list', 'update', 'publish', 'unpublish', 'archive', 'mintShareLink']) mockApi[k] = jest.fn(never);
  mockConnect.mockReset().mockResolvedValue({ state: 'active' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction } as never);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 1 } });
});
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: realWindow }); });


const TOK = 'V1StGXR8_Z5jdHi6B-myT';
const url = buildPackageShareUrl(TOK);
describe('LO: a day of one coach', () => {
  it('L1 the first package: a draft has no Share; Make live, then Share and QR on Edit, back on the list the same link, one request in all', async () => {
    const draft = pkg({ status: 'draft', publishedAt: null, shareToken: null });
    const live = pkg({ shareToken: null });
    const view = await LIST(draft);
    await view.findByLabelText('Edit Strength, 12 weeks');
    expect(labels(view).filter((l) => /^(Share|QR)/.test(l))).toEqual([]);
    expect(mockConnect).not.toHaveBeenCalled();
    await fireEvent.press(view.getByLabelText('Edit Strength, 12 weeks'));
    expect(view.queryByLabelText('Share package link')).toBeNull();
    mockApi.publish.mockResolvedValue({ data: live });
    mockApi.mintShareLink.mockResolvedValue({ data: { shareToken: TOK } });
    await fireEvent.press(view.getByLabelText('Make Strength, 12 weeks live'));
    await fireEvent.press(await view.findByLabelText('Share package link'));
    expect(sheet().mock.calls.map(([m]) => m.url)).toEqual([url]);
    mockApi.list.mockResolvedValue({ data: [pkg({ shareToken: TOK })] });
    await fireEvent.press(view.getByLabelText('Go back'));
    await fireEvent.press(await view.findByLabelText(CODE));
    expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(codeOf(TOK));
    expect(mockApi.mintShareLink).toHaveBeenCalledTimes(1);
  });
  it('L2 taken off sale: Share and QR code go at once on Edit, and on the list after the return', async () => {
    const view = await LIST(pkg({ shareToken: TOK }));
    await fireEvent.press(await view.findByLabelText('Edit Strength, 12 weeks'));
    await view.findByLabelText('Share package link');
    mockApi.unpublish.mockResolvedValue({ data: pkg({ publishedAt: null, shareToken: TOK }) });
    const t = Date.now(); jest.spyOn(Date, 'now').mockReturnValue(t + 5000);
    await fireEvent.press(view.getByLabelText('Unpublish package'));
    expect(view.queryByLabelText('Share package link')).toBeNull();
    expect(view.queryByLabelText(CODE)).toBeNull();
    mockApi.list.mockResolvedValue({ data: [pkg({ publishedAt: null, shareToken: TOK })] });
    await fireEvent.press(view.getByLabelText('Go back'));
    await view.findByLabelText('Edit Strength, 12 weeks');
    expect(labels(view).filter((l) => /^(Share|QR)/.test(l))).toEqual([]);
  });
  it('L3 the order of the list changes while a link is made: the code is that of the package that was touched', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const other = pkg({ id: 'p9', title: 'Nutrition coaching', priceCents: 14900, shareToken: 'zzzzzzzzzzzzzzzzzzzzz' });
    const view = await LIST(NEW, other);
    const list = view.getByTestId('coach-packages-list');
    await fireEvent.press(await view.findByLabelText(CODE));
    mockApi.list.mockResolvedValue({ data: [other, NEW] });
    const pull = (list.props.refreshControl as { props: { onRefresh: () => void } }).props.onRefresh;
    await act(async () => { pull(); });
    await act(async () => { answer({ data: { shareToken: TOK } }); });
    const page = within(view.getByTestId('package-code-page'));
    expect(page.getByRole('header', { name: 'Strength, 12 weeks' })).toBeTruthy();
    expect(page.getByText('$180.00 / mo')).toBeTruthy();
    expect(drawnCode(page.getByTestId('coach-code-qr'))).toBe(codeOf(TOK));
    await fireEvent.press(page.getByLabelText(SHARE));
    expect(sheet().mock.calls.map(([m]) => m.url)).toEqual([url]);
    await fireEvent.press(page.getByLabelText('Close'));
    await fireEvent.press(view.getByLabelText('QR code for Nutrition coaching'));
    expect(within(view.getByTestId('package-code-page')).getByText('$149.00 / mo')).toBeTruthy();
    expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(codeOf('zzzzzzzzzzzzzzzzzzzzz'));
  });
  it('L4 a package taken off sale on another phone: after the return its buttons are gone, the other one keeps its own', async () => {
    const other = pkg({ id: 'p9', title: 'Nutrition coaching', shareToken: 'zzzzzzzzzzzzzzzzzzzzz' });
    const view = await LIST(pkg({ shareToken: TOK }), other);
    await view.findByLabelText(SHARE);
    mockApi.list.mockResolvedValue({ data: [pkg({ publishedAt: null, shareToken: TOK }), other] });
    await away(); await back();
    expect(labels(view).filter((l) => /^(Share|QR)/.test(l))).toEqual(['Share Nutrition coaching', 'QR code for Nutrition coaching']);
    await fireEvent.press(view.getByLabelText('Share Nutrition coaching'));
    expect(sheet().mock.calls.map(([m]) => m.url)).toEqual([buildPackageShareUrl('zzzzzzzzzzzzzzzzzzzzz')]);
  });
  it('L5 an assistant coach, with the refusal as the live server words it (code and message only): list, code, card, Edit show nothing of sharing', async () => {
    mockConnect.mockRejectedValue(Object.assign(new Error('403'), { response: { status: 403, data: { statusCode: 403, code: 'sub_coach_billing_blocked', message: 'Sub-coaches cannot access billing or financial surfaces.' } } }));
    const view = await LIST(pkg({ shareToken: TOK }));
    await fireEvent.press(await view.findByLabelText('Edit Strength, 12 weeks'));
    await act(async () => undefined);
    expect(labels(view).filter((l) => /^(Share|QR|Get paid|Try again)/.test(l))).toEqual([]);
    expect(still(view)).toHaveLength(0);
    expect(view.queryByText(/Get paid setup|could not be checked/)).toBeNull();
  });
  it('L6 Get paid half done: card, Get paid, finished, Back: the buttons; then Stripe pauses the account: the card is back on the next return', async () => {
    mockConnect.mockResolvedValue({ state: 'details_needed' });
    const view = await LIST(pkg({ shareToken: TOK }));
    await fireEvent.press(await view.findByLabelText('Get paid'));
    expect(nav.getCurrentRoute()).toMatchObject({ name: 'CoachSetup', params: { section: 'get_paid' } });
    mockConnect.mockResolvedValue({ state: 'active' });
    await act(async () => { nav.goBack(); });
    expect(await view.findByLabelText(CODE)).toBeTruthy();
    mockConnect.mockResolvedValue({ state: 'restricted' });
    await away(); await back();
    expect(view.queryByLabelText(CODE)).toBeNull();
    expect(view.getAllByText(NOT_READY)).toHaveLength(1);
  });
  it('S1 first package: after Make live the page goes to its top, where Share and QR code came in', async () => {
    const { ScrollView } = jest.requireActual('react-native');
    const to = jest.spyOn(ScrollView.prototype ?? {}, 'scrollTo' as never).mockImplementation((() => undefined) as never);
    const view = await EDIT({ status: 'draft', publishedAt: null, shareToken: TOK });
    mockApi.publish.mockResolvedValue({ data: pkg({ shareToken: TOK }) });
    to.mockClear();
    await fireEvent.press(view.getByLabelText('Make Strength, 12 weeks live'));
    await view.findByLabelText('Share package link');
    expect(to.mock.calls).toEqual([[expect.objectContaining({ y: 0 })]]);
    expect(labels(view).slice(0, 3)).toEqual(['Go back', 'Share package link', CODE]);
  });
  it('S2 the coach holds up the code while the list comes back with a new price and name: page, code and Share follow; the link stays', async () => {
    const view = await LIST(pkg({ shareToken: TOK }));
    const list = view.getByTestId('coach-packages-list');
    await fireEvent.press(await view.findByLabelText(CODE));
    mockApi.list.mockResolvedValue({ data: [pkg({ title: 'Strength, 16 weeks', priceCents: 21000, shareToken: null })] });
    await act(async () => { (list.props.refreshControl as { props: { onRefresh: () => void } }).props.onRefresh(); });
    const page = within(view.getByTestId('package-code-page'));
    expect(page.getByRole('header', { name: 'Strength, 16 weeks' })).toBeTruthy();
    expect(page.getByText('$210.00 / mo')).toBeTruthy();
    expect(drawnCode(page.getByTestId('coach-code-qr'))).toBe(codeOf(TOK));
    await fireEvent.press(page.getByLabelText('Share Strength, 16 weeks'));
    expect(sheet().mock.calls).toEqual([[{ message: `Join my coaching package: Strength, 16 weeks\n${url}`, url }]]);
    expect(mockApi.mintShareLink).not.toHaveBeenCalled();
  });
  it('S3 one slow link, then the other package: its code opens, Close, and the first one late opens nothing; its next tap needs no request', async () => {
    const answers: Record<string, (v: unknown) => void> = {};
    mockApi.mintShareLink.mockImplementation((id: string) => new Promise((ok) => { answers[id] = ok; }));
    const view = await LIST(NEW, pkg({ id: 'p9', title: 'Nutrition coaching', shareToken: 'zzzzzzzzzzzzzzzzzzzzz' }));
    await fireEvent.press(await view.findByLabelText(SHARE));
    await fireEvent.press(view.getByLabelText('QR code for Nutrition coaching'));
    expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(codeOf('zzzzzzzzzzzzzzzzzzzzz'));
    await fireEvent.press(view.getByLabelText('Close'));
    await act(async () => { answers.p1({ data: { shareToken: TOK } }); });
    expect(sheet()).not.toHaveBeenCalled();
    expect(view.queryByTestId('package-code-page')).toBeNull();
    await fireEvent.press(view.getByLabelText(SHARE));
    expect(sheet().mock.calls.map(([m]) => m.url)).toEqual([url]);
    expect(mockApi.mintShareLink).toHaveBeenCalledTimes(1);
  });
});
