/** Scratch of review seat LS, round 2: own numbers for the page to make or change a package. Never merged. */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CoachPackage } from '../../../api/packagesApi';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreenNew';

jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ size, name }: { size: number; name: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').View, { testID: `sign-${name}`, style: { width: size, height: size } }) }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', name: 'Casey Lee', email: 'casey@example.test' }) }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
const mockApi: Record<string, jest.Mock> = {};
jest.mock('../../../api/packagesApi', () => ({
  ...jest.requireActual('../../../api/packagesApi'),
  coachPackagesApi: new Proxy({}, { get: (_t, k: string) => (...a: unknown[]) => mockApi[k](...a) }),
}));
const mockConnect = jest.fn();
jest.mock('../../../api/coachSetupApi', () => ({ coachSetupApi: { connectStatus: () => mockConnect() } }));

import HeadEdit from '../payments/CoachPackageEditScreen';
import MainEdit from '../payments/MainEditScreen';
import MidEdit from '../payments/MidEditScreen';
import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';
import CoachPackageSubscribersScreen from '../payments/CoachPackageSubscribersScreen';

jest.setTimeout(600000);
const say = (s: string) => process.stdout.write(`LS| ${s}\n`);
const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
const nav = { goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => jest.fn()) };
const pkg = (over: Partial<CoachPackage> = {}): CoachPackage => ({
  id: 'p1', coachUserId: 'c1', title: '12-week transformation', description: 'Three days a week.', priceCents: 18000, currency: 'usd',
  billingInterval: 'monthly', intervalCount: 1, trialDays: null, features: [], status: 'active', shareToken: 'tok_1', subscriberCount: 3,
  monthlyRevenueCents: 54000, statsAvailable: true, pricingLocked: false, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z',
  archivedAt: null, publishedAt: '2026-10-01T00:00:00Z', ...over,
});
type Size = { width: number; height: number; fontScale: number };
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const ends = (p: Placed) => p.y + p.height;
const styleOf = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as Record<string, number | string | undefined>;
/** An icon view keeps the size it is given; a pull sign takes no room. */
const clean = (p: Part): Part => ({ ...p, children: p.children && p.children.filter((c) => typeof c === 'string' || !/RefreshControl/.test(c.type)).map((c) => (typeof c === 'string' ? c : clean(c))) });
const layOut = (view: RenderResult, size: Size) => onPhone([clean(view.toJSON() as unknown as Part)], { ...size, insets: { top: 0, bottom: 0, left: 0, right: 0 } });
async function show(page: React.ReactElement, { width, height, fontScale }: Size, clock = 47): Promise<RenderResult> {
  Dimensions.set({ window: { width, height, scale: 3, fontScale } });
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: clock, bottom: 0, left: 0, right: 0 } }}>{page}</SafeAreaProvider>);
  await act(async () => undefined);
  return view;
}
const emit = (name: string, e: object = {}) => act(async () => { DeviceEventEmitter.emit(name, e); });
beforeEach(() => {
  for (const k of ['list', 'subscribers', 'update', 'create', 'publish', 'unpublish', 'archive', 'mintShareLink']) mockApi[k] = jest.fn(() => new Promise(() => undefined));
  mockConnect.mockReset().mockResolvedValue({ state: 'active' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});
afterEach(async () => {
  await emit('keyboardDidHide');
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  Dimensions.set({ window: realWindow });
});

type Phone = [string, 'ios' | 'android', number, number, number, number];
const PHONES: Phone[] = [
  ['SE zoomed 320x568', 'ios', 320, 568, 20, 216], ['SE 375x667', 'ios', 375, 667, 20, 216], ['mini 375x812', 'ios', 375, 812, 50, 291], ['14 390x844', 'ios', 390, 844, 47, 291],
  ['15 393x852', 'ios', 393, 852, 59, 291], ['16Pro 402x874', 'ios', 402, 874, 62, 291], ['16ProMax 440x956', 'ios', 440, 956, 62, 300],
  ['A 320x640', 'android', 320, 640, 24, 250], ['A 360x640', 'android', 360, 640, 24, 250], ['A 360x640 tall keys', 'android', 360, 640, 24, 300], ['A 360x800', 'android', 360, 800, 24, 280], ['A 412x915', 'android', 412, 915, 32, 290],
];
const HINT = { name: 'e.g. 12-week transformation', description: "What's included? Who is this for?", price: '199.00', trial: 'Days, 1 to 30' } as const;
type Field = keyof typeof HINT;
type Screen = typeof HeadEdit;

/** The page as this version draws it, with a phone that scrolls: Android brings the box itself, an iPhone nothing. */
async function onKeys(Page: Screen, [, os, width, height, clock, keys]: Phone, fontScale: number, set: Partial<Record<Field, string>>, route: Partial<CoachPackage> | null = null) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  const size = { width, height, fontScale };
  const view = await show(<Page navigation={nav as never} route={{ key: 'k', name: 'CoachPackageEdit', params: route ? { packageId: 'p1', initialPackage: pkg(route) } : { packageId: null } } as never} />, size, clock);
  for (const [f, v] of Object.entries(set)) await fireEvent.changeText(view.getByPlaceholderText(HINT[f as Field]), v!);
  const state = { y: 0, all: layOut(view, size) };
  const box = (f: Field) => state.all.find((a) => a.part.type === 'TextInput' && a.part.props.placeholder === HINT[f])!;
  const id = (t: string) => state.all.find((a) => a.part.props.testID === t);
  const text = (t: string) => state.all.find((a) => a.part.type === 'Text' && said(a.part) === t);
  const inner = () => Math.max(...state.all.map((a) => (a.y < 100000 && a.x > -500 ? ends(a) : 0))) + 60; // the content's foot
  let room = height;
  const clamp = (to: number) => Math.max(0, Math.min(to, Math.max(0, inner() - room)));
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { state.y = clamp((to as { y: number }).y); });
  const scroller = view.getByPlaceholderText(HINT.price);
  const tell = () => fireEvent(scroller, 'scroll', { nativeEvent: { contentOffset: { x: 0, y: state.y } } });
  const use = (f: Field) => { const it = box(f); jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_t: unknown, d: (x: number, y: number, w: number, h: number) => void) => d(it.x, it.y, it.width, it.height) } as never); return it; };
  const android = async (f: Field) => { const it = box(f); if (os === 'android' && ends(it) - state.y > room) { state.y = clamp(it.height > room ? it.y : ends(it) - room); await tell(); } };
  const page = async (h: number) => { room = h; await fireEvent(scroller, 'layout', { persist: () => undefined, nativeEvent: { layout: { x: 0, y: 0, width, height: h } } }); };
  await page(height);
  const e = (h: number) => ({ endCoordinates: { screenX: 0, screenY: height - h, width, height: h }, duration: 0, easing: 'keyboard' });
  return { view, state, box, id, text, clock, roomNow: () => room, tell,
    async tap(f: Field, opts: { keys?: number; up?: boolean; didShow?: boolean } = {}) {
      const h = opts.keys ?? keys;
      use(f);
      if (opts.up) { await android(f); await fireEvent(view.getByPlaceholderText(HINT[f]), 'focus', { nativeEvent: {} }); await tell(); }
      else await fireEvent(view.getByPlaceholderText(HINT[f]), 'focus', { nativeEvent: {} });
      if (!opts.up || opts.keys !== undefined) {
        if (os === 'android') { if (!opts.up) await emit('keyboardDidShow', e(h)); room = opts.up ? room : height - h; await android(f); await page(room); }
        else { await page(height - h); if (opts.didShow !== false) await emit('keyboardDidShow', e(h)); }
      }
      await tell();
    },
    async type(f: Field, v: string) {
      await fireEvent.changeText(view.getByPlaceholderText(HINT[f]), v);
      state.all = layOut(view, size); use(f);
      await fireEvent(scroller, 'contentSizeChange', width, inner());
      await tell();
    },
    close: async () => { await view.unmount(); await emit('keyboardDidHide'); },
  };
}
const RULE = 'package-price-helper';
/** Under the keyboard's edge (minus: behind it) for the box, the line, the first line of the rule, all of the rule. */
const edges = (p: Awaited<ReturnType<typeof onKeys>>) => {
  const [b, r, room] = [p.box('price'), p.id(RULE)!, p.roomNow() + p.state.y];
  const one = r.height / Math.max(1, Math.round(r.height / (22 * Dimensions.get('window').fontScale)));
  return { top: b.y - p.state.y - p.clock, box: room - ends(b), first: room - r.y - one, all: room - ends(r), lines: Math.round(r.height / one) };
};

it('A. the price block over the keyboard: main, round 1, head', async () => {
  const wrong: string[] = [];
  for (const phone of PHONES) for (const fontScale of [1, 1.15, 1.3, 1.5, 2, ...(phone[1] === 'ios' ? [3.1] : [])]) for (const typed of ['12', '0', '1.2.3', '']) {
    const row: string[] = [];
    for (const [who, Page] of [['main', MainEdit], ['mid', MidEdit], ['head', HeadEdit]] as const) {
      const p = await onKeys(Page as Screen, phone, fontScale, { price: typed });
      await p.tap('price');
      const e = edges(p);
      row.push(`${who} top ${Math.round(e.top)} box ${Math.round(e.box)} first ${Math.round(e.first)} all ${Math.round(e.all)} (${e.lines})`);
      if (who === 'head') {
        if (e.top < 0) wrong.push(`${phone[0]} ${fontScale} "${typed}": digits ${Math.round(e.top)} under the clock`);
        if (e.first < -0.5) wrong.push(`${phone[0]} ${fontScale} "${typed}": first line of the rule ${Math.round(e.first)}`);
        if (e.lines <= 2 && e.all < -0.5) wrong.push(`${phone[0]} ${fontScale} "${typed}": the rule ${Math.round(e.all)}`);
      }
      await p.close();
    }
    say(`A ${phone[0]} x${fontScale} "${typed}" | ${row.join(' | ')}`);
  }
  expect(wrong).toEqual([]);
});

it('B. one-time, weekly, locked, archived: the price block', async () => {
  const wrong: string[] = [];
  for (const phone of [PHONES[1], PHONES[3], PHONES[8], PHONES[10]]) for (const fontScale of [1, 1.3, 2])
    for (const [name, over] of [['one-time', { billingInterval: 'one_time' }], ['weekly', { billingInterval: 'weekly' }], ['locked', { pricingLocked: true }], ['archived', { status: 'archived' }], ['long description', { description: 'x '.repeat(400) }]] as [string, Partial<CoachPackage>][]) {
      const p = await onKeys(HeadEdit, phone, fontScale, { price: '1' }, over);
      await p.tap('price');
      const e = edges(p);
      say(`B ${name} ${phone[0]} x${fontScale} top ${Math.round(e.top)} box ${Math.round(e.box)} first ${Math.round(e.first)} all ${Math.round(e.all)} (${e.lines})`);
      if (e.top < 0 || e.first < -0.5 || (e.lines <= 2 && e.all < -0.5)) wrong.push(`${name} ${phone[0]} ${fontScale}`);
      await p.close();
    }
  expect(wrong).toEqual([]);
});

it('C. the other fields: the end of the box over the keyboard, its start under the clock, main and round 1 beside it', async () => {
  const wrong: string[] = [];
  const NOTE: Record<Field, string | null> = { name: null, description: 'package-one-to-one-note', price: RULE, trial: null };
  for (const phone of PHONES) for (const fontScale of [1, 1.3, 2]) for (const f of ['name', 'description', 'trial'] as Field[]) for (const long of f === 'description' ? ['', 'Three days a week with me. '.repeat(12), 'Three days a week with me. '.repeat(24), 'Three days a week with me. '.repeat(37)] : ['']) {
    const row: string[] = [];
    for (const [who, Page] of [['main', MainEdit], ['mid', MidEdit], ['head', HeadEdit]] as const) {
      const p = await onKeys(Page as Screen, phone, fontScale, long ? { description: long } : {});
      await p.tap(f, { keys: f === 'name' || f === 'description' ? phone[5] + 45 : phone[5] });
      const b = p.box(f); const room = p.roomNow();
      const [top, end] = [b.y - p.state.y - p.clock, room - (ends(b) - p.state.y)];
      row.push(`${who} top ${Math.round(top)} end ${Math.round(end)}`);
      if (who === 'head' && b.height <= room - p.clock && (top < -0.5 || end < -0.5)) wrong.push(`${phone[0]} ${fontScale} ${f}(${long.length}): tall ${Math.round(b.height)} of ${room - p.clock}, top ${Math.round(top)} end ${Math.round(end)}`);
      void NOTE;
      await p.close();
    }
    say(`C ${phone[0]} x${fontScale} ${f}(${long.length}) | ${row.join(' | ')}`);
  }
  wrong.forEach((w) => say(`C-WRONG ${w}`));
  expect(wrong).toEqual([]);
});

it('D. from one field to the next with the keyboard up, and typing on', async () => {
  const wrong: string[] = [];
  for (const phone of PHONES) for (const fontScale of [1, 1.3, 2]) {
    const p = await onKeys(HeadEdit, phone, fontScale, {});
    await p.tap('name', { keys: phone[5] + 45 });
    await p.tap('price', { up: true, keys: phone[1] === 'ios' ? phone[5] : undefined });
    for (const v of ['1', '12', '120', '0', '', '1.2.3']) {
      await p.type('price', v);
      const e = edges(p);
      if (e.top < 0 || e.first < -0.5 || (e.lines <= 2 && e.all < -0.5)) wrong.push(`name to price ${phone[0]} ${fontScale} "${v}" top ${Math.round(e.top)} first ${Math.round(e.first)} all ${Math.round(e.all)} (${e.lines})`);
    }
    await p.tap('trial', { up: true });
    let b = p.box('trial');
    if (ends(b) - p.state.y > p.roomNow() + 0.5) wrong.push(`price to trial ${phone[0]} ${fontScale}`);
    // Back up to the description by a scroll of the thumb, the text keyboard comes.
    p.state.y = Math.max(0, p.box('description').y - p.clock - 20); await p.tell();
    await p.tap('description', { up: true, keys: phone[1] === 'ios' ? phone[5] + 45 : undefined });
    b = p.box('description');
    if (b.y - p.state.y < p.clock - 0.5 || ends(b) - p.state.y > p.roomNow() + 0.5) wrong.push(`trial to description ${phone[0]} ${fontScale}: ${Math.round(b.y - p.state.y - p.clock)} ${Math.round(p.roomNow() + p.state.y - ends(b))}`);
    for (const n of [2, 5, 8, 11]) {
      await p.type('description', 'Three days a week with me. '.repeat(n));
      b = p.box('description');
      if (ends(b) - p.state.y > p.roomNow() + 0.5) wrong.push(`typing ${n} in the description ${phone[0]} ${fontScale}: end ${Math.round(p.roomNow() + p.state.y - ends(b))}`);
    }
    await p.close();
  }
  wrong.forEach((w) => say(`D-WRONG ${w}`));
  expect(wrong).toEqual([]);
});

const ROWS = ['Preview as buyer', 'Manage content', 'View subscribers', 'Unpublish package', 'Archive package'];
it('E. where the rows stand while Stripe is asked and after each answer', async () => {
  const wrong: string[] = [];
  for (const [width, fontScale] of [[320, 1], [320, 1.3], [320, 2], [320, 3.1], [360, 1], [360, 2], [375, 1.15], [375, 3.1], [390, 1], [390, 2.6], [390, 3.1], [412, 2], [440, 3.1]]) for (const how of ['ready', 'not_ready', 'error', 'head_coach']) {
    let answer: (v: unknown) => void = () => undefined; let refuse: (v: unknown) => void = () => undefined;
    mockConnect.mockImplementation(() => new Promise((ok, no) => { answer = ok; refuse = no; }));
    const size = { width, height: 844, fontScale };
    const view = await show(<HeadEdit navigation={nav as never} route={{ key: 'k', name: 'CoachPackageEdit', params: { packageId: 'p1', initialPackage: pkg() } } as never} />, size);
    const rows = () => { const all = layOut(view, size); return ROWS.map((r) => all.find((a) => a.part.props.accessibilityLabel === r)!.y); };
    const before = rows();
    await act(async () => { if (how === 'ready') answer({ state: 'active' }); else if (how === 'not_ready') answer({ state: 'pending' }); else refuse(Object.assign(new Error('x'), { response: how === 'error' ? { status: 500, data: {} } : { status: 403, data: { error: 'sub_coach_billing_blocked', code: 'sub_coach_billing_blocked' } } })); });
    const moved = Math.round(rows()[0] - before[0]);
    say(`E ${width} x${fontScale} ${how}: rows move by ${moved}`);
    if (how === 'ready' && moved !== 0) wrong.push(`${width} ${fontScale}: ${moved}`);
    await view.unmount();
  }
  wrong.forEach((w) => say(`E-WRONG ${w}`));
  expect(wrong).toEqual([]);
});

const press = (n: unknown, times: number) => act(async () => { const { onClick } = (n as { props: { onClick: () => void } }).props; for (let i = 0; i < times; i++) onClick(); });
it('F. taps before the next draw: Save, Create, Unpublish, Make live, Share, Try again, Archive', async () => {
  const size = { width: 390, height: 844, fontScale: 1 };
  const go = async (over: Partial<CoachPackage> | null) => show(<HeadEdit navigation={nav as never} route={{ key: 'k', name: 'CoachPackageEdit', params: over ? { packageId: 'p1', initialPackage: pkg(over) } : { packageId: null } } as never} />, size);
  const out: string[] = [];
  jest.spyOn(Date, 'now').mockImplementation(() => 9e12);
  let view = await go({});
  await press(view.getByLabelText('Save changes'), 3); out.push(`update ${mockApi.update.mock.calls.length}`);
  await press(view.getByLabelText('Unpublish package'), 3); out.push(`unpublish ${mockApi.unpublish.mock.calls.length}`);
  await view.unmount();
  view = await go({ status: 'draft', publishedAt: null });
  await press(view.getByLabelText('Make 12-week transformation live'), 3); out.push(`publish ${mockApi.publish.mock.calls.length}`);
  await fireEvent.changeText(view.getByPlaceholderText(HINT.price), '250');
  await view.unmount();
  mockApi.publish.mockClear();
  view = await go({ status: 'draft', publishedAt: null });
  await fireEvent.changeText(view.getByPlaceholderText(HINT.price), '250');
  await press(view.getByLabelText('Make 12-week transformation live'), 2); out.push(`publish with an unsaved price ${mockApi.publish.mock.calls.length}`);
  await view.unmount();
  view = await go({ shareToken: null });
  await press(view.getByLabelText('Share package link'), 3); out.push(`mint ${mockApi.mintShareLink.mock.calls.length}`);
  await view.unmount();
  mockConnect.mockReset().mockRejectedValueOnce(new Error('x')).mockImplementation(() => new Promise(() => undefined));
  view = await go({});
  const n = mockConnect.mock.calls.length;
  await press(view.getByLabelText('Try again'), 3); out.push(`check ${mockConnect.mock.calls.length - n}`);
  await view.unmount();
  view = await go(null);
  await fireEvent.changeText(view.getByPlaceholderText(HINT.name), 'Run');
  await fireEvent.changeText(view.getByPlaceholderText(HINT.price), '25');
  await press(view.getByLabelText('Create package'), 3);
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  out.push(`create ${mockApi.create.mock.calls.length}`);
  say(`F ${out.join(', ')}`);
  expect(out).toEqual(['update 1', 'unpublish 1', 'publish 1', 'publish with an unsaved price 0', 'mint 1', 'check 1', 'create 1']);
});

/** Each word of a text laid out alone; one that is wider than the text's room is cut. */
const cut = (t: Placed, size: Size) => said(t.part).split(' ').filter((w) => {
  const a = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ ...t.part, props: { ...t.part.props, numberOfLines: undefined, style: { ...styleOf(t.part), flex: undefined, flexShrink: 0 } }, children: [w] }] }], { ...size, width: 9000 });
  return a.at(-1)!.width > t.width + 0.5;
});
it('G. list and clients, every text at 320 to 430 and 100 to 310 percent: no word is cut, nothing runs out of the page', async () => {
  const wrong: string[] = [];
  for (const width of [320, 360, 375, 390, 430]) for (const fontScale of [1, 1.05, 1.15, 1.3, 1.5, 1.7, 2]) {
    const size = { width, height: 800, fontScale };
    const names = ['12-week transformation', 'Photoshoot preparation', 'Run', 'Strength and conditioning for beginners'];
    mockApi.list = jest.fn().mockResolvedValue({ data: names.flatMap((title, i) => (['active', 'draft', 'archived'] as const).map((status) => pkg({ id: `${i}${status}`, title, status, priceCents: 129900, monthlyRevenueCents: 1299000, subscriberCount: 45 }))) });
    mockApi.subscribers = jest.fn().mockResolvedValue({ data: { subscribers: ['active', 'past_due', 'payment_failed', 'expired', 'granted'].map((status, i) => ({ id: String(i), userId: 'u', name: ['Riley Hart', 'Alexandria Montgomery', 'Christopher Featherstonehaugh', '', 'Jo'][i], email: 'long.address.of.a.client@example.test', startedAt: '2026-10-01T12:00:00Z', status, rawStatus: status, nextRenewalAt: '2026-11-01T12:00:00Z', amountCents: 18000, currency: 'usd', entitlementActive: true, hadAccess: true, cancelAtPeriodEnd: false })), totalActive: 1234, monthlyRecurringRevenueCents: 123456789, currency: 'usd', nextOffset: 50 } });
    for (const [name, page] of [['list', <CoachPackagesListScreen key="l" navigation={nav as never} />], ['clients', <CoachPackageSubscribersScreen key="c" navigation={nav as never} route={{ key: 'k', name: 'x', params: { packageId: 'p1', title: 'Photoshoot Transformation' } } as never} />]] as const) {
      const view = await show(page, size);
      const all = layOut(view, size);
      for (const t of all.filter((a) => a.part.type === 'Text' && said(a.part).trim())) {
        const words = cut(t, size);
        if (words.length) wrong.push(`${name} ${width} x${fontScale} "${said(t.part).slice(0, 30)}": ${words} (room ${Math.round(t.width)})`);
        if (t.x < 23 || t.x + t.width > width - 23) wrong.push(`${name} ${width} x${fontScale} "${said(t.part).slice(0, 30)}" from ${Math.round(t.x)} to ${Math.round(t.x + t.width)}`);
      }
      await view.unmount();
    }
  }
  [...new Set(wrong)].forEach((w) => say(`G-WRONG ${w}`));
  expect(wrong).toEqual([]);
});
void View;
