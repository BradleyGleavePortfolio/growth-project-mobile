/**
 * LS seat, growth-project-mobile#1333 round 1: Share and QR code of a package, asked for at a bad moment.
 * Five cases are red at 4c62a1c9 (C1 twice, C2 twice, C3), the others are green and stay so.
 */
import React from 'react';
import { Alert, Dimensions, Share, Text } from 'react-native';
import { act, fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CoachPackage } from '../../../api/packagesApi';
import { as, freshPhone, later, phone } from '../../../testSupport/phoneWindows';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, `icons-${style}`) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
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
  id: 'p1', coachUserId: 'c1', title: 'Strength', description: 'x', priceCents: 18000, currency: 'usd',
  billingInterval: 'monthly', intervalCount: 1, trialDays: null, features: [], status: 'active', shareToken: 'tok_1', subscriberCount: 0,
  monthlyRevenueCents: 0, statsAvailable: true, pricingLocked: false, createdAt: DAY, updatedAt: DAY, archivedAt: null, publishedAt: DAY, ...over,
});
const B = pkg({ id: 'p9', title: 'Nutrition', shareToken: 'tok_9' });
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Other = () => <Text>another page</Text>;
async function open(name: string, params?: object): Promise<RenderResult> {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
          <Stack.Screen name="Under" component={Other} />
          <Stack.Screen name="CoachPackagesList" component={CoachPackagesListScreen as never} />
          <Stack.Screen name="CoachPackageEdit" component={CoachPackageEditScreen as never} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>,
  );
  await act(async () => { nav.navigate(name, params); });
  await later(50);
  return view;
}
const HID = { includeHiddenElements: true };
const tap = async (view: RenderResult, label: string) => { await act(async () => { const all = view.getAllByLabelText(label, HID).filter((n) => n.props.onClick); (all[all.length - 1].props.onClick as (e: object) => void)({ stopPropagation: () => undefined }); }); await later(1); };
const seen = () => phone.up?.props.testID ?? 'the page';
const alerts = () => (Alert.alert as jest.Mock).mock.calls.map((c) => c[0]);

beforeEach(() => {
  jest.clearAllMocks(); freshPhone(); phone.slide = 500;
  for (const k of ['list', 'update', 'publish', 'unpublish', 'archive', 'mintShareLink']) mockApi[k] = jest.fn(() => new Promise(() => undefined));
  mockConnect.mockReset().mockResolvedValue({ state: 'active' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(Share, 'share').mockReset().mockResolvedValue({ action: Share.sharedAction } as never);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 1 } });
});

describe('one window after another', () => {
  it.each(['ios', 'android'])('C1 %s: Close, and the next package\'s QR code while the first page still leaves; then again, seconds later', async (os) => {
    as(os);
    mockApi.list.mockResolvedValue({ data: [pkg(), B] });
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Strength'); await later(600);
    expect(seen()).toBe('package-code');
    await tap(view, 'Close'); await later(200);
    await tap(view, 'QR code for Nutrition'); await later(2000);
    // An iPhone may refuse this one; the next tap, two seconds later, must bring it.
    await tap(view, 'QR code for Nutrition'); await later(2000);
    const next = seen();
    await tap(view, 'Close'); await later(2000);
    await tap(view, 'QR code for Strength'); await later(2000);
    expect([next, seen()]).toEqual(['package-code', 'package-code']);
  });
  it.each(['ios', 'android'])('%s: two fast taps on QR code open it once', async (os) => {
    as(os);
    mockApi.list.mockResolvedValue({ data: [pkg(), B] });
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Strength'); await later(120); await tap(view, 'QR code for Strength'); await later(1500);
    expect(seen()).toBe('package-code');
  });
  it('ios: the slow way round (one second between) works', async () => {
    mockApi.list.mockResolvedValue({ data: [pkg(), B] });
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Strength'); await later(600); await tap(view, 'Close'); await later(1000);
    await tap(view, 'QR code for Nutrition'); await later(1000);
    expect(seen()).toBe('package-code');
  });
  it('C1 ios, Edit: the link comes while the client preview still leaves', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await open('CoachPackageEdit', { packageId: 'p1', initialPackage: pkg({ shareToken: null }) });
    await tap(view, 'QR code for Strength'); await tap(view, 'Preview as client'); await later(800);
    await tap(view, 'Close preview'); await later(200);
    await act(async () => { answer({ data: { shareToken: 'tok_new' } }); }); await later(2000);
    await tap(view, 'QR code for Strength'); await later(2000); // the next tap must bring it
    expect(seen()).toBe('package-code');
  });
});

describe('a package that changes meanwhile', () => {
  it('C2 Edit: the link is slow, the coach unpublishes, then the link comes: no code for a package that is off sale', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    mockApi.unpublish.mockResolvedValue({ data: pkg({ shareToken: null, status: 'draft', publishedAt: null }) });
    const view = await open('CoachPackageEdit', { packageId: 'p1', initialPackage: pkg({ shareToken: null }) });
    await tap(view, 'QR code for Strength'); await later(1000);
    await tap(view, 'Unpublish package'); await later(100);
    expect(alerts()).toEqual(['Package unpublished']);
    await act(async () => { answer({ data: { shareToken: 'tok_new' } }); }); await later(600);
    expect(seen()).toBe('the page');
  });
  it('C2 list: the price was changed, the coach comes back and shows the code before the list is read: the page takes the new price', async () => {
    mockApi.list.mockResolvedValue({ data: [pkg()] });
    const view = await open('CoachPackagesList');
    await tap(view, 'Edit Strength'); await later(100);
    let list: (v: unknown) => void = () => undefined;
    mockApi.list.mockImplementation(() => new Promise((ok) => { list = ok; }));
    await act(async () => { nav.goBack(); }); await later(50);
    await tap(view, 'QR code for Strength'); await later(600);
    await act(async () => { list({ data: [pkg({ priceCents: 25000 })] }); }); await later(100);
    const page = within(view.getByTestId('package-code-page', HID));
    expect([!!page.queryByText('$250.00 / mo', HID), !!page.queryByText('$180.00 / mo', HID)]).toEqual([true, false]);
  });
});

describe('an answer that does not come', () => {
  it('C3 the link of one package hangs: another package, whose link is there, still shows its code', async () => {
    mockApi.list.mockResolvedValue({ data: [pkg({ shareToken: null }), B] });
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Strength'); await later(3000);
    await tap(view, 'QR code for Nutrition'); await later(600);
    expect(seen()).toBe('package-code');
  });
});

describe('odd rows', () => {
  it('no name, a very long one, a price of nothing, 12 digits: a code, and nothing falls over', async () => {
    const long = 'W'.repeat(120);
    mockApi.list.mockResolvedValue({ data: [pkg({ title: '' }), pkg({ id: 'p2', title: long, priceCents: 99999999999, shareToken: 'x'.repeat(128) }), pkg({ id: 'p3', title: 'First week', priceCents: 0, billingInterval: 'one_time' })] });
    const view = await open('CoachPackagesList');
    for (const [label, price] of [['QR code for ', '$180.00 / mo'], [`QR code for ${long}`, '$999,999,999.99 / mo'], ['QR code for First week', 'Free']]) {
      await tap(view, label); await later(600);
      expect(within(view.getByTestId('package-code-page', HID)).getByText(price, HID)).toBeTruthy();
      await tap(view, 'Close'); await later(1000);
    }
  });
});
