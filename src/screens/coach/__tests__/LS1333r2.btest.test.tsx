/**
 * LS seat, growth-project-mobile#1333 round 2: the step after round 1, at a bad moment.
 * React Native's own Modal in the real pages; the phone behind it is testSupport/phoneWindows. The share sheet here is an
 * iPhone's: refused while a window leaves (RCTPresentedViewController), and then its promise never comes back.
 */
import React from 'react';
import { Alert, Share, Text } from 'react-native';
import { act, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CoachPackage } from '../../../api/packagesApi';
import { as, freshPhone, HOST, later, phone } from '../../../testSupport/phoneWindows';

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
const seen = (view: RenderResult) => (phone.up?.props.testID === 'package-code' ? view.getByTestId('coach-code-qr', HID).props.accessibilityLabel : phone.up ? phone.up.props.testID ?? 'another window' : 'the page');

const sheets: { message: string; done: () => void }[] = [];
const alerts = () => (Alert.alert as jest.Mock).mock.calls.map((c) => c[0]);
beforeEach(() => {
  jest.clearAllMocks(); freshPhone(); phone.slide = 500;
  for (const k of ['list', 'mintShareLink', 'unpublish']) mockApi[k] = jest.fn(() => new Promise(() => undefined));
  mockApi.list.mockResolvedValue({ data: [pkg('p1', 'Strength'), pkg('p2', 'Nutrition'), pkg('p3', 'Running')] });
  jest.spyOn(Alert, 'alert').mockReset().mockImplementation(() => undefined);
  sheets.length = 0;
  jest.spyOn(Share, 'share').mockReset().mockImplementation(((c: { message: string }) => new Promise((ok) => {
    const up = phone.up as unknown as { leaving: boolean } | null;
    if (up?.leaving) return; // refused: no sheet, no word
    const Any = HOST.default as unknown as new (p: object) => object;
    const sheet = Object.assign(new Any({ visible: true, testID: 'share-sheet' }), { under: phone.up, asked: true });
    phone.up = sheet as never;
    sheets.push({ message: c.message, done: () => { if (phone.up === (sheet as never)) phone.up = (sheet as unknown as { under: never }).under; ok({ action: 'dismissedAction' }); } });
  })) as never);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

/** The code of Strength was open and Close was tapped 200 ms ago: on an iPhone it still leaves for 300 ms. */
const leaving = async () => {
  const view = await open('CoachPackagesList');
  await tap(view, 'QR code for Strength'); await later(600);
  await tap(view, 'Close'); await later(200);
  return view;
};

/** In small steps, each one drawn, as a phone does it. */
const pass = async (ms: number) => { for (let i = 0; i < ms; i += 50) await later(50); };
const sheetGone = (i = sheets.length - 1) => act(async () => { sheets[i].done(); });

describe('Share, at the moment QR code is mended for', () => {
  it('S1 list, iPhone: Close, and Share of another package while the page leaves; seconds later Share and QR code still work', async () => {
    const view = await leaving();
    await tap(view, 'Share Nutrition'); await pass(3000);
    const first = sheets.length;
    if (!first) { await tap(view, 'Share Nutrition'); await pass(600); }
    const share = sheets.length;
    if (share) await sheetGone();
    await tap(view, 'QR code for Running'); await pass(1500);
    expect([share > 0, seen(view)]).toEqual([true, 'QR code for Running']);
  });
  it('S2 Edit, iPhone: the slow link of Share comes while the client preview leaves; the buttons still work', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const view = await open('CoachPackageEdit', { packageId: 'p1', initialPackage: pkg('p1', 'Strength', null) });
    await tap(view, 'Share package link');
    await tap(view, 'Preview as client'); await pass(800);
    await tap(view, 'Close preview'); await later(200);
    await act(async () => { answer({ data: { shareToken: 'tok_new' } }); }); await pass(3000);
    if (sheets.length) await sheetGone();
    await tap(view, 'QR code for Strength'); await pass(1500);
    expect(seen(view)).toBe('QR code for Strength');
  });
});

describe('a page that goes by itself', () => {
  const stale = async () => {
    const view = await open('CoachPackagesList');
    await tap(view, 'Edit Strength'); await later(100);
    let list: (v: unknown) => void = () => undefined; let lost: (v: unknown) => void = () => undefined;
    mockApi.list.mockImplementation(() => new Promise((ok, no) => { list = ok; lost = no; }));
    await act(async () => { nav.goBack(); }); await later(50);
    await tap(view, 'QR code for Strength'); await pass(600);
    return { view, list: (...items: CoachPackage[]) => act(async () => { list({ data: items }); }), lost: (e: unknown) => act(async () => { lost(e); }) };
  };
  it('G1 iPhone: the package goes off sale while the share sheet stands over the page: nothing is left that cannot be closed', async () => {
    const { view, list } = await stale();
    await tap(view, 'Share Strength'); await pass(600);
    expect(seen(view)).toBe('share-sheet');
    await list({ ...pkg('p1', 'Strength'), status: 'draft', publishedAt: null } as CoachPackage, pkg('p2', 'Nutrition')); await pass(1000);
    if (seen(view) === 'share-sheet') await sheetGone();
    await pass(1000);
    if (phone.up?.props.testID === 'package-code' && view.queryAllByLabelText('Close', HID).length) { await tap(view, 'Close'); await pass(1000); }
    expect(phone.up?.props.testID ?? 'the page').toBe('the page');
  });
  it('G2 the list is not set up any more (404): the page goes', async () => {
    const { view, lost } = await stale();
    await lost({ response: { status: 404, data: { code: 'PACKAGES_NOT_CONFIGURED' } } }); await pass(1000);
    expect(seen(view)).toBe('the page');
  });
  it('G3 the list cannot be read: the page stays; and again after it, another one opens', async () => {
    const { view, lost } = await stale();
    await lost({ response: { status: 500 } }); await pass(1000);
    expect(seen(view)).toBe('QR code for Strength');
    await tap(view, 'Close'); await pass(600);
    await tap(view, 'QR code for Nutrition'); await pass(600);
    expect(seen(view)).toBe('QR code for Nutrition');
  });
  it('G4 the page goes by itself, then another package opens at the next tap', async () => {
    const { view, list } = await stale();
    await list(pkg('p2', 'Nutrition')); await pass(1000);
    expect(seen(view)).toBe('the page');
    await tap(view, 'QR code for Nutrition'); await pass(600);
    expect(seen(view)).toBe('QR code for Nutrition');
  });
});

describe('a code that waits', () => {
  it('W1 the package goes off sale before the word: no code of it is left, and the next one opens', async () => {
    let list: (v: unknown) => void = () => undefined;
    const view = await open('CoachPackagesList');
    await tap(view, 'Edit Strength'); await later(100);
    mockApi.list.mockImplementation(() => new Promise((ok) => { list = ok; }));
    await act(async () => { nav.goBack(); }); await later(50);
    await tap(view, 'QR code for Strength'); await pass(600);
    await tap(view, 'Close'); await later(200);
    await tap(view, 'QR code for Nutrition'); await later(50);
    await act(async () => { list({ data: [pkg('p1', 'Strength'), pkg('p3', 'Running')] }); });
    await pass(1500);
    expect(seen(view)).toBe('the page');
    await tap(view, 'QR code for Running'); await pass(600);
    expect(seen(view)).toBe('QR code for Running');
  });
  it('W2 Edit: the preview is opened again while the code waits: the code does not come over it, nor by itself after it; a tap brings it', async () => {
    const view = await open('CoachPackageEdit', { packageId: 'p1', initialPackage: pkg('p1', 'Strength') });
    await tap(view, 'Preview as client'); await pass(800);
    await tap(view, 'Close preview'); await later(100);
    await tap(view, 'QR code for Strength'); await later(100);
    await tap(view, 'Preview as client'); await pass(2000);
    if (seen(view) === 'another window') { await tap(view, 'Close preview'); await pass(2000); }
    expect(seen(view)).toBe('the page');
    await tap(view, 'QR code for Strength'); await pass(600);
    expect(seen(view)).toBe('QR code for Strength');
  });
  it('W3 three rounds of close and next, one tap each', async () => {
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Strength'); await pass(600);
    const got: unknown[] = [];
    for (const n of ['Nutrition', 'Running', 'Strength']) {
      await tap(view, 'Close'); await later(200);
      await tap(view, `QR code for ${n}`); await pass(1500);
      got.push(seen(view));
    }
    expect(got).toEqual(['QR code for Nutrition', 'QR code for Running', 'QR code for Strength']);
  });
  it('W4 the same package again, tapped twice fast while its page leaves', async () => {
    const view = await leaving();
    await tap(view, 'QR code for Strength'); await later(80); await tap(view, 'QR code for Strength'); await pass(1500);
    expect(seen(view)).toBe('QR code for Strength');
    await tap(view, 'Close'); await pass(1500);
    expect(seen(view)).toBe('the page');
  });
  it('W5 a slow link of one package comes while the page of another one leaves: nothing opens by itself', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.mintShareLink.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    mockApi.list.mockResolvedValue({ data: [pkg('p1', 'Strength'), pkg('p2', 'Nutrition', null)] });
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Nutrition'); await pass(1000);
    await tap(view, 'QR code for Strength'); await pass(600);
    await tap(view, 'Close'); await later(200);
    await act(async () => { answer({ data: { shareToken: 'tok_new' } }); }); await pass(1500);
    expect(seen(view)).toBe('the page');
    await tap(view, 'QR code for Nutrition'); await pass(600);
    expect([seen(view), mockApi.mintShareLink.mock.calls.length, alerts()]).toEqual(['QR code for Nutrition', 1, []]);
  });
});

describe('two cards, Share and QR code mixed', () => {
  it('M1 Share on one, QR code on the other, both slow: the last tapped opens, the other one opens nothing', async () => {
    const ok: Record<string, () => void> = {};
    mockApi.mintShareLink.mockImplementation((id: string) => new Promise((yes) => { ok[id] = () => yes({ data: { shareToken: `tok_${id}` } }); }));
    mockApi.list.mockResolvedValue({ data: [pkg('p1', 'Strength', null), pkg('p2', 'Nutrition', null)] });
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Strength'); await tap(view, 'Share Nutrition'); await later(100);
    await act(async () => { ok.p2(); }); await later(100);
    expect(sheets.map((s) => s.message.includes('Nutrition'))).toEqual([true]);
    await act(async () => { ok.p1(); }); await later(100);
    expect(seen(view)).toBe('share-sheet');
    await sheetGone(); await pass(1500);
    expect(seen(view)).toBe('the page');
    await tap(view, 'QR code for Strength'); await pass(600);
    expect([seen(view), mockApi.mintShareLink.mock.calls.length]).toEqual(['QR code for Strength', 2]);
  });
});
