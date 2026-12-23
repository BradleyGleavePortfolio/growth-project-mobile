/** LO seat, round 2: useFieldInView with nothing passed beside main's, a Description that grows after the reader moved the page a little, two presses, another coach. */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, Platform, ScrollView, TextInput } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { writeSync } from 'fs';
import { useFieldInView as now } from '../../../ui/layout/keepInView';
import { useFieldInView as mains } from '../../../ui/layout/OldKeepInView';
import type { CoachPackage } from '../../../api/packagesApi';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
let mockWho = { id: 'c1', name: 'Casey Lee', email: 'casey@example.test' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockWho }));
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

const say = (...a: unknown[]) => writeSync(2, `LO1170> ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);
const realOS = Platform.OS;
const os = (name: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => name });
const emit = (name: string) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 }, duration: 0, easing: 'keyboard' }); });
afterEach(async () => { await emit('keyboardDidHide'); jest.restoreAllMocks(); os(realOS); });
let draws = 0;
const Page = ({ hook, under }: { hook: typeof now; under?: number }) => { const f = under === undefined ? (hook as () => ReturnType<typeof now>)() : hook(under); draws += 1; return <ScrollView testID="page" {...f}><TextInput testID="box" /></ScrollView>; };

it.each(['ios', 'android'] as const)('%s: with nothing passed the hook tells the phone the same as main in 150 made-up runs, and draws as often', async (name) => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let moves = 0;
  for (let run = 0; run < 150; run += 1) {
    const plan = Array.from({ length: 14 }, () => [Math.floor(rnd() * 8), rnd(), rnd()] as const);
    const told: unknown[][] = [];
    for (const hook of [mains, now] as const) {
      os(name);
      draws = 0;
      const out: unknown[] = [];
      const box = { top: 300, height: 60, on: false };
      const asked = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockClear().mockResolvedValue(false);
      jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { out.push(to); });
      jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockImplementation(() => (box.on ? { measureLayout: (_t: unknown, done: (...n: number[]) => void) => done(24, box.top, 342, box.height) } : null) as never);
      const view = await render(<Page hook={hook as typeof now} />);
      const page = view.getByTestId('page');
      out.push(Object.keys(page.props).filter((k) => /^on[A-Z]/.test(k)).sort().join());
      for (const [what, a, b] of plan) {
        if (what === 0) await fireEvent(page, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 200 + Math.round(a * 600) } } });
        if (what === 1) { box.on = true; box.top = Math.round(a * 1500); box.height = 40 + Math.round(b * 500); await fireEvent(view.getByTestId('box'), 'focus', { nativeEvent: {} }); }
        if (what === 2) await emit('keyboardDidShow');
        if (what === 3) await emit('keyboardDidHide');
        if (what === 4) { box.height += Math.round(a * 60); await fireEvent(page, 'contentSizeChange', 390, 2000); }
        if (what === 5) await fireEvent(page, 'scroll', { nativeEvent: { contentOffset: { x: 0, y: Math.round(a * 900) } } });
        if (what === 6) await view.rerender(<Page hook={hook as typeof now} />);
        if (what === 7) box.on = a > 0.4;
      }
      out.push(draws, asked.mock.calls.length);
      moves += out.length - 3;
      told.push(out);
      await view.unmount();
      await emit('keyboardDidHide');
      jest.restoreAllMocks();
    }
    expect(told[1]).toEqual(told[0]);
  }
  say('HOOK', name, 'moves compared', moves);
  if (name === 'ios') expect(moves).toBeGreaterThan(50);
});

it.each([['main hook (0)', mains, undefined], ['this head, 54', now, 54]] as const)('GROW %s: the end of a Description that grows after the reader moved the page up a little', async (label, hook, under) => {
  for (const up of [0, 10, 30, 50, 60]) {
    os('ios');
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    let y = 0;
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { y = (to as { y: number }).y; });
    const box = { top: 338, height: 160 };
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_t: unknown, done: (...n: number[]) => void) => done(24, box.top, 342, box.height) } as never);
    const view = await render(<Page hook={hook as typeof now} under={under} />);
    const page = view.getByTestId('page');
    await fireEvent(page, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 451 } } });
    await emit('keyboardDidShow');
    const at = y;
    y = Math.max(0, y - up);
    await fireEvent(page, 'scroll', { nativeEvent: { contentOffset: { x: 0, y } } });
    const ends = [box.top + box.height - y - 451];
    for (let line = 0; line < 6; line += 1) { box.height += 20; await fireEvent(page, 'contentSizeChange', 390, 2000); ends.push(box.top + box.height - y - 451); }
    say('GROW', label, `brought to ${at}, reader up ${up}: end of the box against the keys, line by line (above 0 is behind them)`, ends);
    await view.unmount();
    await emit('keyboardDidHide');
    jest.restoreAllMocks();
  }
});

const nav = () => ({ goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => jest.fn()) });
const pkg = (over: Partial<CoachPackage> = {}): CoachPackage => ({
  id: 'p1', coachUserId: 'c1', title: 'Strength', description: 'x', priceCents: 18000, currency: 'usd', billingInterval: 'monthly', intervalCount: 1, trialDays: null, features: [], status: 'active',
  shareToken: 'tok_1', subscriberCount: 3, monthlyRevenueCents: 54000, statsAvailable: true, pricingLocked: false, createdAt: '', updatedAt: '', archivedAt: null, publishedAt: '2026-10-01T00:00:00Z', ...over,
});
const inside = (el: React.ReactElement) => <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 0, left: 0, right: 0 } }}>{el}</SafeAreaProvider>;
const edit = (over: Partial<CoachPackage> | null) => inside(<CoachPackageEditScreen navigation={nav() as never} route={{ key: 'k', name: 'CoachPackageEdit', params: over ? { packageId: 'p1', initialPackage: pkg(over) } : { packageId: null } } as never} />);
const twice = (n: unknown) => act(async () => { const { onClick } = (n as { props: { onClick: () => void } }).props; onClick(); onClick(); });
beforeEach(() => {
  mockWho = { id: 'c1', name: 'Casey Lee', email: 'casey@example.test' };
  for (const k of ['list', 'subscribers', 'update', 'create', 'publish', 'unpublish', 'archive', 'mintShareLink']) mockApi[k] = jest.fn(() => new Promise(() => undefined));
  mockConnect.mockReset().mockResolvedValue({ state: 'active' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

it('a double press saves once, makes once, shares once', async () => {
  const view = await render(edit({}));
  await twice(view.getByLabelText('Save changes'));
  expect(mockApi.update).toHaveBeenCalledTimes(1);
  await view.unmount();
  const made = await render(edit(null));
  await fireEvent.changeText(made.getByPlaceholderText('e.g. 12-week transformation'), 'A');
  await fireEvent.changeText(made.getByPlaceholderText('199.00'), '99');
  await twice(made.getByLabelText('Create package'));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(mockApi.create).toHaveBeenCalledTimes(1);
  await made.unmount();
  const share = await render(edit({ shareToken: null }));
  await twice(await share.findByLabelText('Share package link'));
  expect(mockApi.mintShareLink).toHaveBeenCalledTimes(1);
});

it('a sub-coach, whose money is the head coach\'s, never keeps an empty block', async () => {
  mockConnect.mockRejectedValue(Object.assign(new Error('no'), { response: { status: 403, data: { code: 'sub_coach_billing_blocked', error: 'sub_coach_billing_blocked' } } }));
  const view = await render(edit({}));
  await act(async () => undefined);
  expect(view.queryByTestId('package-share-checking', { includeHiddenElements: true })).toBeNull();
  expect(view.queryByText('Share link')).toBeNull();
});

it.each([['a draft', { status: 'draft', publishedAt: null }], ['archived', { status: 'archived' }], ['in euros', { currency: 'eur' }]] as const)('%s: no empty block, nothing is asked of Stripe', async (_n, over) => {
  mockConnect.mockImplementation(() => new Promise(() => undefined));
  const view = await render(edit(over as Partial<CoachPackage>));
  expect(view.queryByTestId('package-share-checking', { includeHiddenElements: true })).toBeNull();
  expect(mockConnect).not.toHaveBeenCalled();
});

it('Try again: the block, one read, then Share link; a second press on it does nothing more', async () => {
  mockConnect.mockRejectedValueOnce(new Error('net'));
  let ok: (v: unknown) => void = () => undefined;
  const view = await render(edit({}));
  const again = await view.findByLabelText('Try again');
  mockConnect.mockImplementation(() => new Promise((r) => { ok = r; }));
  await twice(again);
  expect(mockConnect).toHaveBeenCalledTimes(2);
  expect(view.getByTestId('package-share-checking', { includeHiddenElements: true })).toBeTruthy();
  await act(async () => { ok({ state: 'active' }); });
  expect(view.getByText('Share link')).toBeTruthy();
});

it('a failed Unpublish: Try again in its alert sends it once more, also within the half second', async () => {
  mockApi.unpublish.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 500, data: {} } }));
  const now0 = jest.spyOn(Date, 'now').mockReturnValue(90_000);
  const view = await render(edit({}));
  await act(async () => undefined);
  await fireEvent(view.getByTestId('package-edit-live'), 'layout', { nativeEvent: { layout: { x: 0, y: 1, width: 1, height: 1 } } });
  now0.mockReturnValue(90_700);
  await fireEvent.press(view.getByLabelText('Unpublish package'));
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2] as { text: string; onPress?: () => void }[];
  await act(async () => { buttons.find((b) => b.text === 'Try again')?.onPress?.(); });
  expect(mockApi.unpublish).toHaveBeenCalledTimes(2);
});

it('sign-out while a read runs, then another coach: only that coach\'s packages and clients', async () => {
  let first: (v: unknown) => void = () => undefined;
  mockApi.list.mockImplementationOnce(() => new Promise((r) => { first = r; })).mockResolvedValue({ data: [pkg({ id: 'z', title: 'Of the second coach' })] });
  const one = await render(inside(<CoachPackagesListScreen navigation={nav() as never} />));
  await one.unmount();
  mockWho = { id: 'c2', name: 'Jo Park', email: 'jo@example.test' };
  const two = await render(inside(<CoachPackagesListScreen navigation={nav() as never} />));
  await act(async () => { first({ data: [pkg({ title: 'Of the first coach' })] }); });
  expect(two.getByText('Of the second coach')).toBeTruthy();
  expect(two.queryByText('Of the first coach')).toBeNull();
  await two.unmount();
  let people: (v: unknown) => void = () => undefined;
  mockApi.subscribers.mockImplementationOnce(() => new Promise((r) => { people = r; })).mockResolvedValue({ data: { subscribers: [], totalActive: 0, monthlyRecurringRevenueCents: 0, currency: 'usd', nextOffset: null } });
  const subs = <CoachPackageSubscribersScreen navigation={nav() as never} route={{ key: 'k', name: 'CoachPackageSubscribers', params: { packageId: 'p1', title: 'T' } } as never} />;
  const a = await render(inside(subs));
  await a.unmount();
  const b = await render(inside(subs));
  await act(async () => { people({ data: { subscribers: [{ id: 's', name: 'Riley Hart' }], totalActive: 1, monthlyRecurringRevenueCents: 1, currency: 'usd', nextOffset: null } }); });
  expect(b.queryByText('Riley Hart')).toBeNull();
  expect(b.getByText('No subscribers yet')).toBeTruthy();
});
