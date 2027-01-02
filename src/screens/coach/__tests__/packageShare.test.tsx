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
const mockCode = jest.fn();
jest.mock('../../../api/coachCodesApi', () => ({
  ...jest.requireActual('../../../api/coachCodesApi'),
  coachCodesApi: { create: (...a: unknown[]) => mockCode(...a) },
}));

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
  mockCode.mockReset().mockImplementation(never);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction } as never);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 1 } });
});
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: realWindow }); });

describe('the card of a package', () => {
  it('a live package in US dollars has Share and QR code under it; a draft, an archived one and one in pounds have none', async () => {
    const view = await LIST(pkg(), DRAFT, OLD, POUNDS);
    await view.findByLabelText(SHARE);
    expect(labels(view).filter((l) => /^(Edit|Share|QR)/.test(l))).toEqual(['Edit Strength, 12 weeks', SHARE, CODE, 'Edit Marathon block', 'Edit Starter plan', 'Edit London days']);
    const share = view.getByLabelText(SHARE);
    expect(words(share)).toBe('Share');
    expect(words(view.getByLabelText(CODE))).toBe('QR code');
    expect(style(share)).toMatchObject({ minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: lightTokens.surface.sageLine });
    expect(style(within(share).getByText('Share'))).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 15, color: lightTokens.accent });
    expect(view.queryByText(NOT_READY)).toBeNull();
  });

  it('no button stands inside another: the upper part is "Edit {name}" and still opens Edit with the whole row', async () => {
    const view = await LIST(pkg());
    const upper = await view.findByLabelText('Edit Strength, 12 weeks');
    expect(within(upper).queryAllByRole('button')).toHaveLength(0);
    expect(words(upper)).toContain('$180.00 / mo');
    await fireEvent.press(upper);
    expect(nav.getCurrentRoute()).toMatchObject({ name: 'CoachPackageEdit', params: { packageId: 'p1', initialPackage: pkg() } });
  });

  it('a link that is there is shared at once, with the words of today, and counted', async () => {
    const view = await LIST(pkg());
    await fireEvent.press(await view.findByLabelText(SHARE));
    const url = buildPackageShareUrl('tok_1');
    expect(sheet().mock.calls).toEqual([[{ message: `Join my coaching package: Strength, 12 weeks\n${url}`, url }]]);
    expect(mockApi.mintShareLink).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('coach_package_shared', { package_id: 'p1' });
  });

  it.each([[SHARE], [CODE]])('no link yet: two quick taps on "%s" make one request, the reply\'s own address is never used, and the next tap asks nothing', async (label) => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await LIST(NEW, pkg({ id: 'p9', title: 'Nutrition coaching', shareToken: null }));
    await twice(await view.findByLabelText(label));
    expect(mockApi.mintShareLink.mock.calls).toEqual([['p1']]);
    expect(view.getByLabelText(label).props.accessibilityState).toMatchObject({ busy: true });
    expect(view.getByLabelText('Share Nutrition coaching').props.accessibilityState).toMatchObject({ busy: false });
    expect(sheet()).not.toHaveBeenCalled();
    expect(view.queryByTestId('package-code-page')).toBeNull();
    await act(async () => { answer({ data: { shareToken: 'tok_new', share_url: 'https://elsewhere.example/p/x' } }); });
    if (label === SHARE) expect(sheet().mock.calls.map(([m]) => m.url)).toEqual([buildPackageShareUrl('tok_new')]);
    else {
      expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(codeOf('tok_new'));
      await fireEvent.press(view.getByLabelText('Close'));
    }
    await fireEvent.press(view.getByLabelText(CODE));
    expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(codeOf('tok_new'));
    expect(mockApi.mintShareLink).toHaveBeenCalledTimes(1);
  });

  it.each([
    [SHARE, 'Could not share', 'The share link could not be made. Tap Share to try again.', offline],
    [CODE, 'Could not show the code', 'The QR code could not be made. Tap QR code to try again.', offline],
    [CODE, 'Could not show the code', 'The QR code could not be made. Tap QR code to try again.', null],
  ])('a link that cannot be made, "%s": it says "%s", and the next tap asks again', async (label, title, line, lost) => {
    if (lost) mockApi.mintShareLink.mockRejectedValue(lost()); else mockApi.mintShareLink.mockResolvedValue({ data: { shareToken: '../up' } });
    const view = await LIST(NEW);
    await fireEvent.press(await view.findByLabelText(label));
    expect(alerts()).toEqual([[title, line]]);
    expect(sheet()).not.toHaveBeenCalled();
    expect(view.queryByTestId('package-code-page')).toBeNull();
    await fireEvent.press(view.getByLabelText(label));
    expect(mockApi.mintShareLink).toHaveBeenCalledTimes(2);
  });

  // The page stays drawn under the one that covers it: a code or a share sheet of its own may not come up over that one.
  it.each([[SHARE], [CODE]])('"%s", and the coach goes on before the link is made: nothing opens over the other page, and the link is kept', async (label) => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await LIST(NEW);
    await fireEvent.press(await view.findByLabelText(label));
    await away();
    await act(async () => { answer({ data: { shareToken: 'tok_new' } }); });
    expect(sheet()).not.toHaveBeenCalled();
    expect(view.queryByTestId('package-code-page', { includeHiddenElements: true })).toBeNull();
    mockApi.list.mockImplementation(never);
    await back();
    await fireEvent.press(view.getByLabelText(SHARE));
    expect(mockApi.mintShareLink).toHaveBeenCalledTimes(1);
    expect(sheet()).toHaveBeenCalledTimes(1);
  });

  // A gym with a weak signal: one link that takes half a minute holds its own card, no other one.
  describe('two packages, both without a link', () => {
    const TWO = 'Nutrition coaching';
    const answers: Record<string, { ok: (token: string) => void; fail: () => void }> = {};
    const answer = (id: string) => act(async () => { answers[id].ok(`tok_${id}_new`); });
    const both = async () => {
      mockApi.mintShareLink.mockImplementation((id: string) => new Promise((ok, no) => { answers[id] = { ok: (shareToken) => ok({ data: { shareToken } }), fail: () => no(offline()) }; }));
      const view = await LIST(NEW, pkg({ id: 'p9', title: TWO, shareToken: null }));
      await fireEvent.press(await view.findByLabelText(CODE));
      await fireEvent.press(view.getByLabelText(`QR code for ${TWO}`));
      return view;
    };
    const busy = (view: RenderResult) => [CODE, `Share ${TWO}`].map((l) => (view.getByLabelText(l).props.accessibilityState as { busy: boolean }).busy);

    it('each card waits for its own; the one tapped last opens, the late one is kept and opens nothing', async () => {
      const view = await both();
      expect(busy(view)).toEqual([true, true]);
      expect(mockApi.mintShareLink.mock.calls).toEqual([['p1'], ['p9']]);
      await answer('p1');
      expect(busy(view)).toEqual([false, true]);
      expect(view.queryByTestId('package-code-page')).toBeNull();
      await answer('p9');
      expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(codeOf('tok_p9_new'));
      await fireEvent.press(view.getByLabelText('Close'));
      await fireEvent.press(view.getByLabelText(CODE));
      expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(codeOf('tok_p1_new'));
      expect(mockApi.mintShareLink).toHaveBeenCalledTimes(2);
    });

    it('a late link that fails says nothing over the code of the other one; the one tapped last does', async () => {
      const view = await both();
      await act(async () => { answers.p1.fail(); });
      expect(alerts()).toEqual([]);
      await act(async () => { answers.p9.fail(); });
      expect(alerts().map(([title]) => title)).toEqual(['Could not show the code']);
      expect(busy(view)).toEqual([false, false]);
    });
  });
});

// The web page of a package's own link takes a card, so nobody gets a free package there. A coach code that carries it does.
describe('a free package is shared with the coach code that gives it', () => {
  const FREE = pkg({ title: 'First week', priceCents: 0, billingInterval: 'one_time' }); // its own link is there, and is not used
  const JOIN = 'https://app.trygrowthproject.com/join/TGP-AAA1111';
  const code = (over: object = {}) => ({ code: { id: 'k1', code: 'TGP-AAA1111', status: 'active', package: { id: 'p1', name: 'First week' }, grant_mode: 'free', ...over }, replayed: false });
  const qr = (url: string) => qrPath(qrMatrix(url), 4);
  const asked = () => mockCode.mock.calls.map(([, key]) => key);

  it('Share sends the link of the code and QR code shows the same one; two quick taps ask once, and every tap has the same key', async () => {
    mockCode.mockResolvedValue(code());
    const view = await LIST(FREE);
    await twice(await view.findByLabelText('Share First week'));
    expect(mockCode.mock.calls).toEqual([[{ label: 'First week', package_id: 'p1', grant_mode: 'free' }, 'free-package-p1']]);
    expect(sheet().mock.calls).toEqual([[{ message: `Join my coaching package: First week\n${JOIN}`, url: JOIN }]]);
    await fireEvent.press(view.getByLabelText('QR code for First week'));
    const page = within(view.getByTestId('package-code-page'));
    expect(page.getByText('Free')).toBeTruthy();
    expect(drawnCode(page.getByTestId('coach-code-qr'))).toBe(qr(JOIN));
    await fireEvent.press(page.getByLabelText('Share First week'));
    expect(sheet().mock.calls.map(([m]) => m.url)).toEqual([JOIN, JOIN]);
    expect(asked()).toEqual(['free-package-p1', 'free-package-p1']);
    expect(mockApi.mintShareLink).not.toHaveBeenCalled();
  });

  it.each([
    ['the coach turned off', { status: 'revoked' }],
    ['lost the package when it had a price for a while', { package: null, grant_mode: 'none' }],
  ])('a code that %s is followed by one new code', async (_n, over) => {
    mockCode.mockResolvedValueOnce(code({ id: 'k0', code: 'TGP-OLD0000', ...over })).mockResolvedValueOnce(code());
    const view = await LIST(FREE);
    await fireEvent.press(await view.findByLabelText('Share First week'));
    expect(asked()).toEqual(['free-package-p1', 'free-package-k0']);
    expect(sheet().mock.calls.map(([m]) => m.url)).toEqual([JOIN]);
  });

  it('a code that cannot be made: the words of today, and the next tap asks again', async () => {
    mockCode.mockRejectedValue(offline());
    const view = await LIST(FREE);
    await fireEvent.press(await view.findByLabelText('Share First week'));
    expect(alerts()).toEqual([['Could not share', 'The share link could not be made. Tap Share to try again.']]);
    expect(sheet()).not.toHaveBeenCalled();
    await fireEvent.press(view.getByLabelText('Share First week'));
    expect(asked()).toEqual(['free-package-p1', 'free-package-p1']);
  });

  it('a name longer than a code may have is left out, so the code is made all the same', async () => {
    mockCode.mockResolvedValue(code());
    const view = await LIST(pkg({ ...FREE, title: 'A'.repeat(61) }));
    await fireEvent.press(await view.findByLabelText(/^Share A/));
    expect(mockCode.mock.calls[0][0]).toEqual({ label: undefined, package_id: 'p1', grant_mode: 'free' });
  });

  it('the coach puts a price on it while the page with its code is open: the page shows the link that sells it', async () => {
    mockCode.mockResolvedValue(code());
    const view = await LIST(FREE);
    await fireEvent.press(await view.findByLabelText('QR code for First week'));
    await fireEvent.press(view.getByLabelText('Close'));
    let read: (v: unknown) => void = () => undefined;
    mockApi.list.mockImplementation(() => new Promise((ok) => { read = ok; }));
    await away();
    await back();
    await fireEvent.press(view.getByLabelText('QR code for First week'));
    expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(qr(JOIN));
    await act(async () => { read({ data: [pkg({ title: 'First week', priceCents: 4900, billingInterval: 'one_time' })] }); });
    expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(codeOf('tok_1'));
    await fireEvent.press(within(view.getByTestId('package-code-page')).getByLabelText('Share First week'));
    expect(sheet().mock.calls.map(([m]) => m.url)).toEqual([buildPackageShareUrl('tok_1')]);
  });
});

describe('Get paid, asked once for the whole list', () => {
  it.each(['not_started', 'details_needed', 'pending_verification', 'restricted', 'deauthorized'])('%s: one card over the packages, no Share and no QR code on any, and its button opens Get paid', async (state) => {
    mockConnect.mockResolvedValue({ state });
    const view = await LIST(pkg(), pkg({ id: 'p9', title: 'Nutrition coaching' }));
    expect(await view.findAllByText(NOT_READY)).toHaveLength(1);
    expect(labels(view).filter((l) => /^(Share|QR)/.test(l))).toEqual([]);
    expect(labels(view).indexOf('Get paid')).toBeLessThan(labels(view).indexOf('Edit Strength, 12 weeks'));
    await fireEvent.press(view.getByLabelText('Get paid'));
    expect(nav.getCurrentRoute()).toMatchObject({ name: 'CoachSetup', params: { section: 'get_paid' } });
  });

  it('a check that failed says so in the same one card, and Try again asks again', async () => {
    mockConnect.mockRejectedValue(offline());
    const view = await LIST(pkg(), pkg({ id: 'p9', title: 'Nutrition coaching' }));
    expect(await view.findAllByText(NOT_CHECKED)).toHaveLength(1);
    expect(labels(view).filter((l) => /^(Share|QR|Get paid)/.test(l))).toEqual([]);
    mockConnect.mockReset().mockResolvedValue({ state: 'active' });
    await fireEvent.press(view.getByLabelText('Try again'));
    expect(await view.findByLabelText(SHARE)).toBeTruthy();
    expect(view.queryByText(NOT_CHECKED)).toBeNull();
    expect(mockConnect).toHaveBeenCalledTimes(1);
  });

  it('a member of a team sees no button, no sentence and no Try again', async () => {
    mockConnect.mockRejectedValue(teamMember());
    const view = await LIST(pkg());
    await view.findByLabelText('Edit Strength, 12 weeks');
    expect(labels(view).filter((l) => /^(Share|QR|Get paid|Try again)/.test(l))).toEqual([]);
    expect([view.queryByText(NOT_READY), view.queryByText(NOT_CHECKED)]).toEqual([null, null]);
    expect(still(view)).toHaveLength(0);
  });

  it('while it is asked the two buttons keep their place, empty, on the packages that will have them, and a screen reader hears nothing of them', async () => {
    mockConnect.mockImplementation(never);
    const view = await LIST(pkg(), DRAFT, OLD, POUNDS);
    await view.findByLabelText('Edit Strength, 12 weeks');
    expect(still(view)).toHaveLength(2);
    for (const one of still(view)) {
      expect(one.props).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
      expect(style(one)).toMatchObject({ minHeight: 44, backgroundColor: lightTokens.data.trackLight });
    }
    expect(labels(view).filter((l) => /^(Share|QR)/.test(l))).toEqual([]);
    expect(view.queryByText(NOT_READY)).toBeNull();
  });

  it.each([['no package', []], ['drafts only', [DRAFT]], ['none in US dollars, none on sale', [DRAFT, OLD, POUNDS]]] as [string, CoachPackage[]][])(
    '%s: it is not asked, and no card stands over the list', async (_n, items) => {
      mockConnect.mockResolvedValue({ state: 'not_started' });
      const view = await LIST(...items);
      await act(async () => undefined);
      await away();
      await back();
      expect(mockConnect).not.toHaveBeenCalled();
      expect(view.queryByText(NOT_READY)).toBeNull();
      expect(still(view)).toHaveLength(0);
    });

  it('packages not set up on the server: not asked either', async () => {
    mockApi.list.mockRejectedValue(Object.assign(new Error('gone'), { response: { status: 404, data: { error: 'PACKAGES_DISABLED' } } }));
    const view = await open('CoachPackagesList');
    await view.findByText('Packages unavailable');
    expect(mockConnect).not.toHaveBeenCalled();
  });

  it('it is asked again on each return: finished in between, the buttons are there, and a lost answer takes nothing away', async () => {
    mockConnect.mockResolvedValue({ state: 'details_needed' });
    const view = await LIST(pkg());
    await view.findByText(NOT_READY);
    expect(mockConnect).toHaveBeenCalledTimes(1);
    mockConnect.mockResolvedValue({ state: 'active' });
    await away();
    await back();
    expect(view.getByLabelText(SHARE)).toBeTruthy();
    expect(view.queryByText(NOT_READY)).toBeNull();
    mockConnect.mockRejectedValue(offline());
    await away();
    await back();
    expect(mockConnect).toHaveBeenCalledTimes(3);
    expect(view.getByLabelText(SHARE)).toBeTruthy();
    expect(view.queryByText(NOT_CHECKED)).toBeNull();
  });
});

describe('the page with the code', () => {
  it('a white page over all: Close, the name, the price in the words of the card, the code of the very address Share sends, Share', async () => {
    const view = await LIST(pkg({ billingInterval: 'quarterly', intervalCount: 2 }));
    await fireEvent.press(await view.findByLabelText(CODE));
    const page = within(view.getByTestId('package-code-page'));
    expect(page.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Close', SHARE]);
    expect(style(page.getByRole('header', { name: 'Strength, 12 weeks' }))).toMatchObject({ fontFamily: 'CormorantGaramond_500Medium', fontSize: 31, lineHeight: 39 });
    expect(style(page.getByText('$180.00 / 2 qtr')).fontSize).toBe(18);
    expect(style(view.getByTestId('package-code-page'))).toMatchObject({ backgroundColor: lightTokens.bgPrimary, paddingTop: INSETS.top });
    const code = page.getByTestId('coach-code-qr');
    expect(code.props.accessibilityLabel).toBe(CODE);
    await fireEvent.press(page.getByLabelText(SHARE));
    const url = buildPackageShareUrl('tok_1');
    expect(sheet().mock.calls).toEqual([[{ message: `Join my coaching package: Strength, 12 weeks\n${url}`, url }]]);
    expect(drawnCode(code)).toBe(codeOf('tok_1'));
    expect(track).toHaveBeenCalledWith('coach_package_shared', { package_id: 'p1' });
    expect(mockApi.mintShareLink).not.toHaveBeenCalled();
  });

  it('clock and battery are dark on it, and light again on the green after Close; Android\'s Back closes it too', async () => {
    const view = await LIST(pkg());
    expect((await view.findAllByText(/^icons-/)).map(words)).toEqual(['icons-light']);
    await fireEvent.press(view.getByLabelText(CODE));
    expect(view.getAllByText(/^icons-/).map(words)).toEqual(['icons-dark', 'icons-light']); // of two, the one that came last counts: the page's
    await fireEvent.press(view.getByLabelText('Close'));
    expect(view.queryByTestId('package-code')).toBeNull();
    expect(view.getAllByText(/^icons-/).map(words)).toEqual(['icons-light']);
    await fireEvent.press(view.getByLabelText(CODE));
    await fireEvent(view.getByTestId('package-code'), 'requestClose');
    expect(view.queryByTestId('package-code')).toBeNull();
  });

  // react-native ReactModalHostView.updateSystemAppearance: light figures would stay on the white page for good.
  it('Android: the window takes the clock of the page under it as it opens, so the dark clock is there before it', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const view = await LIST(pkg());
    const frames: FrameRequestCallback[] = [];
    await view.findByLabelText(CODE);
    jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb));
    await fireEvent.press(view.getByLabelText(CODE));
    expect(view.getByText('icons-dark')).toBeTruthy();
    expect(view.queryByTestId('package-code')).toBeNull();
    await act(async () => { frames.splice(0).forEach((cb) => cb(0)); });
    expect(view.getByTestId('package-code-page')).toBeTruthy();
  });

  it.each([[440, 320], [412, 320], [393, 304], [390, 304], [360, 288], [320, 264]])('%i wide: the code is %i, black on white', async (width, size) => {
    Dimensions.set({ window: { width, height: 800, scale: 2, fontScale: 1 } });
    const view = await LIST(pkg());
    await fireEvent.press(await view.findByLabelText(CODE));
    const svg = (view.getByTestId('coach-code-qr') as unknown as { queryAll: (is: (n: Node) => boolean) => Node[] }).queryAll((n) => n.type === 'RNSVGSvgView')[0];
    expect([svg.props.bbWidth, svg.props.bbHeight]).toEqual([size, size]);
  });

  it('without a signal a link made before still shows its code', async () => {
    const view = await LIST(pkg());
    await view.findByLabelText(CODE);
    for (const call of [mockApi.list, mockApi.mintShareLink, mockConnect]) call.mockRejectedValue(offline());
    await away();
    await back();
    await fireEvent.press(view.getByLabelText(CODE));
    expect(drawnCode(view.getByTestId('coach-code-qr'))).toBe(codeOf('tok_1'));
    expect(alerts()).toEqual([]);
  });

  it('the picture says whose code it is; the coach\'s invite code is called as before', async () => {
    const view = await render(<><CodeQr value="https://example.com/a" size={200} code="LEE42" /><CodeQr value="https://example.com/b" size={200} label="QR code for Strength" /></>);
    expect(view.getAllByRole('image').map((n) => n.props.accessibilityLabel)).toEqual(['QR code for invite code LEE42', 'QR code for Strength']);
  });
});

describe('the code page shows the package as it is now', () => {
  let read: (...items: CoachPackage[]) => Promise<void>;
  /** The coach was on Edit and is back: the code is open before the list has been read again. */
  const stale = async () => {
    const view = await LIST(pkg());
    await fireEvent.press(await view.findByLabelText('Edit Strength, 12 weeks'));
    mockApi.list.mockImplementation(() => new Promise((ok) => { read = (...items) => act(async () => { ok({ data: items }); }); }));
    await act(async () => { nav.goBack(); });
    await fireEvent.press(view.getByLabelText(CODE));
    expect(within(view.getByTestId('package-code-page')).getByText('$180.00 / mo')).toBeTruthy();
    return view;
  };

  it('a new name, price and link: the page and its Share have them', async () => {
    const view = await stale();
    await read(pkg({ title: 'Strength', priceCents: 25000, shareToken: 'tok_1b' }));
    const page = within(view.getByTestId('package-code-page'));
    expect(page.getByRole('header', { name: 'Strength' })).toBeTruthy();
    expect(page.getByText('$250.00 / mo')).toBeTruthy();
    expect(drawnCode(page.getByTestId('coach-code-qr'))).toBe(codeOf('tok_1b'));
    await fireEvent.press(page.getByLabelText('Share Strength'));
    const url = buildPackageShareUrl('tok_1b');
    expect(sheet().mock.calls).toEqual([[{ message: `Join my coaching package: Strength\n${url}`, url }]]);
  });

  it.each([['off sale', [DRAFT, pkg({ status: 'draft', publishedAt: null })]], ['archived', [OLD, pkg({ status: 'archived', archivedAt: DAY })]], ['gone from the list', [DRAFT]]] as [string, CoachPackage[]][])(
    '%s: the page goes, and no code is left', async (_n, items) => {
      const view = await stale();
      await read(...items);
      expect(view.queryByTestId('package-code')).toBeNull();
      expect(view.queryByLabelText(CODE)).toBeNull();
    });

  it.each([['closed', true], ['failed', false]])('off sale under its open share sheet: the page waits, and goes by itself when the sheet has %s', async (_n, good) => {
    const view = await stale();
    let end: () => void = () => undefined;
    sheet().mockImplementation(() => new Promise((ok, no) => { end = () => (good ? ok({ action: Share.dismissedAction }) : no(new Error('no sheet'))); }));
    await fireEvent.press(within(view.getByTestId('package-code-page')).getByLabelText(SHARE));
    await read(DRAFT);
    expect(view.getByTestId('package-code-page')).toBeTruthy();
    await act(async () => { end(); });
    expect(view.queryByTestId('package-code')).toBeNull();
  });

  it('a list that cannot be read takes nothing away: the page stays', async () => {
    const view = await LIST(pkg());
    await fireEvent.press(await view.findByLabelText('Edit Strength, 12 weeks'));
    mockApi.list.mockRejectedValue(offline());
    await act(async () => { nav.goBack(); });
    await fireEvent.press(view.getByLabelText(CODE));
    expect(view.getByTestId('package-code-page')).toBeTruthy();
  });

  it('Edit: Unpublish, and QR code before its answer: the page goes with the answer', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.unpublish.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await EDIT();
    await view.findByLabelText(CODE);
    await fireEvent.press(view.getByLabelText('Unpublish package'));
    await fireEvent.press(view.getByLabelText(CODE));
    expect(view.getByTestId('package-code-page')).toBeTruthy();
    await act(async () => { answer({ data: pkg({ status: 'draft', publishedAt: null }) }); });
    expect(view.queryByTestId('package-code')).toBeNull();
  });

  it('Share, a slow link, and the package goes off sale meanwhile: no share sheet and no alert about it', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    mockApi.unpublish.mockResolvedValue({ data: pkg({ status: 'draft', publishedAt: null, shareToken: null }) });
    const view = await EDIT({ shareToken: null });
    await fireEvent.press(await view.findByLabelText('Share package link'));
    await fireEvent.press(view.getByLabelText('Unpublish package'));
    await act(async () => { answer({ data: { shareToken: 'tok_new' } }); });
    expect(sheet()).not.toHaveBeenCalled();
    expect(alerts().map(([title]) => title)).toEqual(['Package unpublished']);
  });
});

describe('Edit package', () => {
  it('Share and QR code come first on the page, over the note about the price, and only once', async () => {
    const view = await EDIT({ pricingLocked: true });
    await view.findByLabelText('Share package link');
    expect(labels(view).slice(0, 3)).toEqual(['Go back', 'Share package link', CODE]);
    expect(view.getAllByText('Share')).toHaveLength(1);
    expect(view.queryByText('Share link')).toBeNull();
    const page = words(view.getByTestId('coach-package-edit'));
    expect(page.indexOf('ShareQR code')).toBeGreaterThan(-1);
    expect(page.indexOf('ShareQR code')).toBeLessThan(page.indexOf('Pricing is locked'));
    const share = view.getByLabelText('Share package link');
    expect(style(share)).toMatchObject({ minHeight: 54, borderColor: lightTokens.accent });
    expect(style(within(share).getByText('Share')).fontSize).toBe(16);
  });

  it.each([['not_started', 'Finish Get paid setup to share this package.', 'Get paid'], [null, NOT_CHECKED, 'Try again']])('Get paid %s: the sentence and its button stand there instead', async (state, line, button) => {
    if (state) mockConnect.mockResolvedValue({ state }); else mockConnect.mockRejectedValue(offline());
    const view = await EDIT();
    await view.findByText(line);
    expect(labels(view).slice(0, 2)).toEqual(['Go back', button]);
    expect(view.queryByLabelText(CODE)).toBeNull();
  });

  it('the code shows the package as it is on sale, not what is being typed, and its link is kept for Share', async () => {
    mockApi.mintShareLink.mockResolvedValue({ data: { shareToken: 'tok_new' } });
    const view = await EDIT({ shareToken: null });
    await fireEvent.changeText(view.getByPlaceholderText('e.g. 12-week transformation'), 'Renamed');
    await fireEvent.changeText(view.getByPlaceholderText('199.00'), '250');
    await fireEvent.press(await view.findByLabelText(CODE));
    const page = within(view.getByTestId('package-code-page'));
    expect(page.getByRole('header', { name: 'Strength, 12 weeks' })).toBeTruthy();
    expect(page.getByText('$180.00 / mo')).toBeTruthy();
    expect(drawnCode(page.getByTestId('coach-code-qr'))).toBe(codeOf('tok_new'));
    await fireEvent.press(page.getByLabelText('Close'));
    await fireEvent.press(view.getByLabelText('Share package link'));
    expect(sheet().mock.calls.map(([m]) => m.url)).toEqual([buildPackageShareUrl('tok_new')]);
    expect(mockApi.mintShareLink).toHaveBeenCalledTimes(1);
  });

  it('the client preview opened before the link is made: no code comes up behind it', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await EDIT({ shareToken: null });
    await fireEvent.press(await view.findByLabelText(CODE));
    await fireEvent.press(view.getByLabelText('Preview as client'));
    await act(async () => { answer({ data: { shareToken: 'tok_new' } }); });
    expect(view.queryByTestId('package-code')).toBeNull();
    await fireEvent.press(view.getByLabelText('Close preview'));
    await fireEvent.press(view.getByLabelText(CODE));
    expect(view.getByTestId('package-code-page')).toBeTruthy();
  });

  it.each([
    ['worked', { data: pkg() }, 'Package is live', [{ y: 0, animated: true }]],
    ['was not confirmed', { data: pkg({ status: 'draft', publishedAt: null }) }, 'Still a draft', []],
  ] as [string, object, string, object[]][])('"Make live" %s; only a package that is live brings the page to its top, where Share and QR code stand', async (_n, answer, title, scrolls) => {
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined).mockClear();
    mockApi.publish.mockResolvedValue(answer);
    const view = await EDIT({ status: 'draft', publishedAt: null });
    await fireEvent.press(view.getByLabelText('Make Strength, 12 weeks live'));
    expect(alerts().map(([said]) => said)).toEqual([title]);
    expect(to.mock.calls.flat()).toEqual(scrolls);
    expect(view.queryByLabelText('Share package link') !== null).toBe(scrolls.length > 0);
  });

  it('less motion: the page stands at its top at once', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined).mockClear();
    mockApi.publish.mockResolvedValue({ data: pkg() });
    const view = await EDIT({ status: 'draft', publishedAt: null });
    await fireEvent.press(view.getByLabelText('Make Strength, 12 weeks live'));
    expect(to.mock.calls.flat()).toEqual([{ y: 0, animated: false }]);
  });

  // Unpublish acts at once. The block over the rows grows when the answer on Get paid comes in and pushes them down.
  it('the rows themselves say that they have moved, and a tap on Unpublish in the next half second does nothing', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(50_000);
    mockConnect.mockResolvedValue({ state: 'not_started' });
    const view = await EDIT();
    await view.findByText('Finish Get paid setup to share this package.');
    let rows = view.getByLabelText('Unpublish package') as unknown as Node;
    while (!rows.props.onLayout) rows = rows.parent!;
    expect(within(rows as never).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Preview as client', 'Manage content', 'View subscribers', 'Unpublish package', 'Archive package']);
    await fireEvent(rows as never, 'layout', { nativeEvent: { layout: { x: 0, y: 1300, width: 342, height: 400 } } });
    now.mockReturnValue(50_400);
    await fireEvent.press(view.getByLabelText('Unpublish package'));
    expect(mockApi.unpublish).not.toHaveBeenCalled();
    now.mockReturnValue(50_600);
    await fireEvent.press(view.getByLabelText('Unpublish package'));
    expect(mockApi.unpublish).toHaveBeenCalledTimes(1);
  });
});
