/**
 * LS-MONEY-WHITE-M-1, growth-project-mobile#1344 round 1: the Share mend at a bad moment. The same real pages and the same
 * stand-in for an iPhone's windows and share sheet as LS1333r2. Red at 112def8c: A1 and A2, one finding (C1).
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


const slowLinks = () => {
  const ok: Record<string, () => void> = {};
  mockApi.mintShareLink.mockImplementation((id: string) => new Promise((yes) => { ok[id] = () => yes({ data: { shareToken: `tok_${id}` } }); }));
  return ok;
};
const names = () => sheets.map((s) => /package: (\w+)/.exec(s.message)![1]);
const LEAVE_WITH = async (list: CoachPackage[]) => {
  mockApi.list.mockResolvedValue({ data: list });
  const view = await open('CoachPackagesList');
  await tap(view, 'QR code for Strength'); await later(600);
  await tap(view, 'Close'); await later(150);
  return view;
};
const LIST3 = [pkg('p1', 'Strength'), pkg('p2', 'Nutrition'), pkg('p3', 'Running', null)];

describe('newest of two taps while a window leaves', () => {
  it('A1 Share waits, then QR code of a package whose link is slow: the older one does not open', async () => {
    const ok = slowLinks();
    const view = await LEAVE_WITH(LIST3);
    await tap(view, 'Share Nutrition'); await later(100);
    await tap(view, 'QR code for Running'); await pass(600);
    const older = names();
    await act(async () => { ok.p3(); }); await pass(600);
    const now = seen(view);
    if (now === 'share-sheet') await sheetGone();
    await pass(600);
    expect({ older, now, after: seen(view) }).toEqual({ older: [], now: 'QR code for Running', after: 'QR code for Running' });
  });
  it('A1b the same, then the buttons are not dead', async () => {
    const ok = slowLinks();
    const view = await LEAVE_WITH(LIST3);
    await tap(view, 'Share Nutrition'); await later(100);
    await tap(view, 'QR code for Running'); await pass(600);
    await act(async () => { ok.p3(); }); await pass(600);
    if (seen(view) === 'share-sheet') await sheetGone();
    await pass(600);
    if (seen(view) === 'the page') { await tap(view, 'QR code for Running'); await pass(600); } // a page that stands covers the button
    expect(seen(view)).toBe('QR code for Running');
    await tap(view, 'Share Running'); await pass(100);
    expect(seen(view)).toBe('share-sheet');
  });
  it('A2 a code waits, then Share of a package whose link is slow: the older one does not open', async () => {
    const ok = slowLinks();
    const view = await LEAVE_WITH(LIST3);
    await tap(view, 'QR code for Nutrition'); await later(100);
    await tap(view, 'Share Running'); await pass(600);
    const older = seen(view);
    await act(async () => { ok.p3(); }); await pass(600);
    expect({ older, sheets: names(), now: seen(view) }).toEqual({ older: 'the page', sheets: ['Running'], now: 'share-sheet' });
  });
  it('A5 Share twice fast while it leaves: one sheet', async () => {
    const view = await LEAVE_WITH(LIST3);
    await tap(view, 'Share Nutrition'); await later(80); await tap(view, 'Share Nutrition'); await pass(1500);
    expect(names()).toEqual(['Nutrition']);
  });
  it('A5b Share on one and Share on another: the last one, one sheet', async () => {
    const view = await LEAVE_WITH(LIST3);
    await tap(view, 'Share Nutrition'); await later(80); await tap(view, 'Share Strength'); await pass(1500);
    expect(names()).toEqual(['Strength']);
  });
  it('A5c QR code, then Share; Share, then QR code: the last one', async () => {
    const view = await LEAVE_WITH(LIST3);
    await tap(view, 'QR code for Nutrition'); await later(80); await tap(view, 'Share Strength'); await pass(1500);
    expect([names(), seen(view)]).toEqual([['Strength'], 'share-sheet']);
    await sheetGone();
    await tap(view, 'QR code for Strength'); await pass(600); await tap(view, 'Close'); await later(100);
    await tap(view, 'Share Strength'); await later(80); await tap(view, 'QR code for Nutrition'); await pass(1500);
    expect([names(), seen(view)]).toEqual([['Strength'], 'QR code for Nutrition']);
  });
});

describe('Share waits, and the coach goes on', () => {
  it('A3 Edit: the preview is opened again: no sheet over it nor after it; the next tap opens', async () => {
    const view = await open('CoachPackageEdit', { packageId: 'p1', initialPackage: pkg('p1', 'Strength') });
    await tap(view, 'Preview as client'); await pass(800);
    await tap(view, 'Close preview'); await later(100);
    await tap(view, 'Share package link'); await later(100);
    await tap(view, 'Preview as client'); await pass(2000);
    if (seen(view) === 'another window') { await tap(view, 'Close preview'); await pass(2000); }
    expect(names()).toEqual([]);
    await tap(view, 'Share package link'); await pass(100);
    expect([names(), seen(view)]).toEqual([['Strength'], 'share-sheet']);
  });
  it('A3b Edit: Share right after Close preview, one tap', async () => {
    const view = await open('CoachPackageEdit', { packageId: 'p1', initialPackage: pkg('p1', 'Strength') });
    await tap(view, 'Preview as client'); await pass(800);
    await tap(view, 'Close preview'); await later(100);
    await tap(view, 'Share package link'); await pass(1000);
    expect([names(), seen(view)]).toEqual([['Strength'], 'share-sheet']);
  });
  it('A4 list: another page is opened: no sheet over it; back, Share opens at the first tap', async () => {
    const view = await LEAVE_WITH(LIST3);
    await tap(view, 'Share Nutrition'); await later(50);
    await tap(view, 'Edit Nutrition'); await pass(1500);
    expect(names()).toEqual([]);
    await act(async () => { nav.goBack(); }); await pass(300);
    await tap(view, 'Share Nutrition'); await pass(100);
    expect(names()).toEqual(['Nutrition']);
  });
  it('A11 the page is left for good while Share waits', async () => {
    const view = await LEAVE_WITH(LIST3);
    await tap(view, 'Share Nutrition'); await later(50);
    await act(async () => { nav.goBack(); }); await pass(1500);
    expect([names(), seen(view)]).toEqual([[], 'the page']);
  });
  it('A10 the package goes off sale while Share waits: no sheet; another one works at the next tap', async () => {
    let list: (v: unknown) => void = () => undefined;
    const view = await open('CoachPackagesList');
    await tap(view, 'Edit Strength'); await later(100);
    mockApi.list.mockImplementation(() => new Promise((ok) => { list = ok; }));
    await act(async () => { nav.goBack(); }); await later(50);
    await tap(view, 'QR code for Strength'); await pass(600);
    await tap(view, 'Close'); await later(100);
    await tap(view, 'Share Nutrition'); await later(50);
    await act(async () => { list({ data: [pkg('p1', 'Strength'), pkg('p3', 'Running')] }); });
    await pass(1500);
    expect(names()).toEqual([]);
    await tap(view, 'Share Running'); await pass(100);
    expect(names()).toEqual(['Running']);
  });
});

describe('the word is lost or late', () => {
  it('A7 lost: how many taps until Share, then QR code, then Share again', async () => {
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Strength'); await later(600);
    phone.slide = null; await tap(view, 'Close'); await later(200);
    phone.up = null; phone.word = null; phone.slide = 500; // gone, without a word
    const until = async (label: string, want: () => boolean) => { let n = 0; while (!want() && n < 6) { n += 1; await tap(view, label); await pass(1200); } return n; };
    const a = await until('Share Nutrition', () => seen(view) === 'share-sheet'); await sheetGone();
    const b = await until('QR code for Running', () => seen(view) === 'QR code for Running');
    await tap(view, 'Close'); await pass(1000);
    const c = await until('Share Strength', () => seen(view) === 'share-sheet');
    expect([a <= 2, b <= 2, c]).toEqual([true, true, 1]);
  });
});

describe('the page and its own share sheet', () => {
  const stale = async () => {
    const view = await open('CoachPackagesList');
    await tap(view, 'Edit Strength'); await later(100);
    const lists: ((v: unknown) => void)[] = [];
    mockApi.list.mockImplementation(() => new Promise((ok) => { lists.push(ok); }));
    await act(async () => { nav.goBack(); }); await later(50);
    await tap(view, 'QR code for Strength'); await pass(600);
    return { view, list: (...items: CoachPackage[]) => act(async () => { lists.pop()!({ data: items }); }) };
  };
  it('A8 the sheet never answers: off sale the page stays, and Close still takes it away', async () => {
    const { view, list } = await stale();
    (Share.share as jest.Mock).mockImplementation(() => new Promise(() => undefined));
    await tap(view, 'Share Strength'); await pass(300);
    await list(pkg('p2', 'Nutrition')); await pass(1000);
    expect(seen(view)).toBe('QR code for Strength');
    await tap(view, 'Close'); await pass(1000);
    expect(seen(view)).toBe('the page');
  });
  it('A13 the page goes after its sheet; Share of another card while it leaves: opens by itself', async () => {
    const { view, list } = await stale();
    await tap(view, 'Share Strength'); await pass(300);
    await list(pkg('p2', 'Nutrition'));
    await sheetGone(); await later(100);
    await tap(view, 'Share Nutrition'); await pass(1000);
    expect([names(), seen(view)]).toEqual([['Strength', 'Nutrition'], 'share-sheet']);
  });
});

describe('Android', () => {
  it('A6 Share at once after Close, Share from the code, off sale under it', async () => {
    as('android');
    const view = await open('CoachPackagesList');
    await tap(view, 'QR code for Strength'); await later(600);
    (Share.share as jest.Mock).mockImplementation(async (c: { message: string }) => { sheets.push({ message: c.message, done: () => undefined }); return { action: 'sharedAction' }; });
    await tap(view, 'Share Strength'); await later(20);
    await tap(view, 'Close'); await later(1);
    await tap(view, 'Share Nutrition'); await later(1);
    expect(names()).toEqual(['Strength', 'Nutrition']);
    await tap(view, 'QR code for Running'); await later(1);
    expect(seen(view)).toBe('QR code for Running');
  });
});
