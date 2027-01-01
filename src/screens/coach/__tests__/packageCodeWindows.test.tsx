/**
 * PACKAGE-SHARE-M round 1: the page with a package's code, asked for while another window of the page still leaves. An iPhone
 * refuses it then and nobody asks again, so it waits for the word that the other one is gone and comes up by itself.
 * React Native's own Modal in the real pages; the phone behind it is testSupport/phoneWindows.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CoachPackage } from '../../../api/packagesApi';
import { as, freshPhone, later, phone } from '../../../testSupport/phoneWindows';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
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
jest.mock('../../../api/coachSetupApi', () => ({ coachSetupApi: { connectStatus: async () => ({ state: 'active' }) } }));

import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';
import CoachPackageEditScreen from '../payments/CoachPackageEditScreen';

const DAY = '2026-10-01T00:00:00Z';
const pkg = (id: string, title: string, shareToken: string | null = `tok_${id}`): CoachPackage => ({
  id, coachUserId: 'c1', title, description: 'x', priceCents: 18000, currency: 'usd', billingInterval: 'monthly', intervalCount: 1,
  trialDays: null, features: [], status: 'active', shareToken, subscriberCount: 0, monthlyRevenueCents: 0, statsAvailable: true,
  pricingLocked: false, createdAt: DAY, updatedAt: DAY, archivedAt: null, publishedAt: DAY,
});
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Under = () => <Text>another page</Text>;
async function open(name: string, params?: object): Promise<RenderResult> {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
          <Stack.Screen name="Under" component={Under} />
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
const tap = async (view: RenderResult, label: string) => {
  await act(async () => { (view.getAllByLabelText(label, HID).filter((n) => n.props.onClick).pop()!.props.onClick as (e: object) => void)({ stopPropagation: () => undefined }); });
  await later(1);
};
/** The window that stands on the phone, and whose code it shows. */
const seen = (view: RenderResult) => (phone.up?.props.testID === 'package-code' ? view.getByTestId('coach-code-qr', HID).props.accessibilityLabel : phone.up ? 'another window' : 'the page');

beforeEach(() => {
  jest.clearAllMocks(); freshPhone(); phone.slide = 500;
  for (const k of ['list', 'mintShareLink']) mockApi[k] = jest.fn(() => new Promise(() => undefined));
  mockApi.list.mockResolvedValue({ data: [pkg('p1', 'Strength'), pkg('p2', 'Nutrition'), pkg('p3', 'Running')] });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

/** The code of Strength was open and Close was tapped 200 ms ago: on an iPhone it still leaves for 300 ms. */
const leaving = async () => {
  const view = await open('CoachPackagesList');
  await tap(view, 'QR code for Strength'); await later(600);
  await tap(view, 'Close'); await later(200);
  return view;
};

describe('the list', () => {
  it('iPhone: one tap is enough, the next code comes up when the last page is gone', async () => {
    const view = await leaving();
    await tap(view, 'QR code for Nutrition'); await later(100);
    expect(seen(view)).not.toBe('QR code for Nutrition');
    await later(300);
    expect(seen(view)).toBe('QR code for Nutrition');
    await tap(view, 'Close'); await later(600);
    expect(seen(view)).toBe('the page');
  });

  it('of two taps meanwhile the last one counts', async () => {
    const view = await leaving();
    await tap(view, 'QR code for Nutrition'); await later(100);
    await tap(view, 'QR code for Running'); await later(600);
    expect(seen(view)).toBe('QR code for Running');
  });

  it('the coach leaves the list meanwhile: nothing opens over the other page', async () => {
    const view = await leaving();
    await tap(view, 'QR code for Nutrition');
    await tap(view, 'Edit Nutrition'); await later(1000);
    expect(nav.getCurrentRoute()?.name).toBe('CoachPackageEdit');
    expect(seen(view)).toBe('the page');
  });

  it('the package goes off sale meanwhile: its code does not come up, not for a moment', async () => {
    const view = await open('CoachPackagesList');
    await tap(view, 'Edit Strength'); await later(100);
    let list: (v: unknown) => void = () => undefined;
    mockApi.list.mockImplementation(() => new Promise((ok) => { list = ok; }));
    await act(async () => { nav.goBack(); }); await later(50);
    await tap(view, 'QR code for Strength'); await later(600);
    await tap(view, 'Close'); await later(200);
    await tap(view, 'QR code for Nutrition');
    await act(async () => { list({ data: [pkg('p1', 'Strength'), pkg('p3', 'Running')] }); });
    const all: unknown[] = [];
    for (let ms = 0; ms < 1500; ms += 50) { await later(50); all.push(seen(view)); }
    expect(all).not.toContain('QR code for Nutrition');
    expect(all.pop()).toBe('the page');
  });

  it('the word that it is gone gets lost: a second later the next tap opens at once', async () => {
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Strength'); await later(600);
    phone.slide = null;
    await tap(view, 'Close'); await later(500);
    phone.up = null;
    await tap(view, 'QR code for Nutrition'); await later(1100);
    expect(seen(view)).toBe('the page');
    await tap(view, 'QR code for Nutrition'); await later(50);
    expect(seen(view)).toBe('QR code for Nutrition');
  });

  it('Android: no wait, the next code opens at once', async () => {
    as('android');
    const view = await leaving();
    await tap(view, 'QR code for Nutrition'); await later(50);
    expect(seen(view)).toBe('QR code for Nutrition');
  });
});

describe('Edit package, over the client preview', () => {
  it.each([['the link comes', null], ['QR code is tapped', 'tok_p1']])('iPhone: %s while the preview leaves, and the code comes up after it', async (_n, token) => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await open('CoachPackageEdit', { packageId: 'p1', initialPackage: pkg('p1', 'Strength', token) });
    if (!token) await tap(view, 'QR code for Strength');
    await tap(view, 'Preview as client'); await later(800);
    expect(seen(view)).toBe('another window');
    await tap(view, 'Close preview'); await later(200);
    if (token) await tap(view, 'QR code for Strength');
    else await act(async () => { answer({ data: { shareToken: 'tok_new' } }); });
    await later(600);
    expect(seen(view)).toBe('QR code for Strength');
    await tap(view, 'Close'); await later(600);
    await tap(view, 'Preview as client'); await later(50);
    expect(seen(view)).toBe('another window');
  });

  // SHEET-CLOSE-M: both counted from 1 and stood side by side under that number. React may then keep a window that is gone (it did in Who has access).
  it.each(['ios', 'android'])('%s: the preview and the code go by a name of their own, and each opens and closes after the other', async (os) => {
    as(os);
    const said = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await open('CoachPackageEdit', { packageId: 'p1', initialPackage: pkg('p1', 'Strength') });
    for (let i = 0; i < 2; i += 1) {
      await tap(view, 'Preview as client'); await later(800);
      expect(seen(view)).toBe('another window');
      await tap(view, 'Close preview'); await later(800);
      await tap(view, 'QR code for Strength'); await later(800);
      expect(seen(view)).toBe('QR code for Strength');
      await tap(view, 'Close'); await later(800);
      expect([seen(view), view.queryByTestId('coach-code-qr', HID)]).toEqual(['the page', null]);
    }
    expect(said.mock.calls.filter(([words]) => /same key/.test(String(words)))).toEqual([]);
    said.mockRestore();
  });
});
