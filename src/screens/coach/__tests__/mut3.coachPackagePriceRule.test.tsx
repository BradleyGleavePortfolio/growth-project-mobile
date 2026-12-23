jest.mock('../../../ui/layout/keepInView', () => jest.requireActual('../../../ui/layout/Mut3keepInView'));
/**
 * COACH-PACKAGES-C-M round 1, B1: while a coach types a price on an iPhone, its forest line and the rule under it (red when
 * the price is too low) end above the number pad, as they did before the page got its green top. The two cases of the audits
 * of growth-project-mobile#1170, each as its seat wrote it: the first with places measured in the page's own web render, the
 * second with places added up from the drawn styles. Every phone and text size: coachPackagesOnPhone.test.tsx.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '../../../theme/tokens';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', name: 'Casey Lee', email: 'casey@example.test' }) }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }));

import CoachPackageEditScreen from '../payments/CoachPackageEditScreen';

type Done = (x: number, y: number, w: number, h: number) => void;
type Node = { type: string; props: Record<string, unknown>; parent: Node | null; children: (Node | string)[] };
const RULE = 'Recurring packages start at $19.99.';
const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
const nav = { goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => jest.fn()) };
beforeEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' }));
afterEach(() => {
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  Dimensions.set({ window: realWindow });
});

describe('measured in the render: the price and what is said about it, with the keyboard up', () => {
  it.each([[390, 844, 47, 291, 510], [375, 667, 20, 216, 483]])('iPhone %i by %i: the line and the rule under the price end above the keyboard', async (width, height, clock, keyboard, top) => {
    Dimensions.set({ window: { width, height, scale: 2, fontScale: 1 } });
    const view = await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: clock, bottom: 0, left: 0, right: 0 } }}>
        <CoachPackageEditScreen navigation={nav as never} route={{ key: 'k', name: 'CoachPackageEdit', params: { packageId: null } } as never} />
      </SafeAreaProvider>,
    );
    const field = view.getByPlaceholderText('199.00');
    let area = field as unknown as Node;
    while (!/ScrollView/.test(String(area.type))) area = area.parent as Node;
    const room = height - keyboard;
    const look = StyleSheet.flatten(field.props.style as never) as { minHeight?: number; paddingBottom?: number; borderBottomWidth?: number };
    const box = { top, height: Number(look.minHeight ?? 64) + Number(look.paddingBottom ?? 0) + Number(look.borderBottomWidth ?? 0) };
    const end = top + 96;
    // The field answers with its own place; any other part of the page that is asked answers with the whole price block.
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: Done) => done(24, box.top, width - 48, box.height) } as never);
    jest.spyOn(View.prototype as unknown as { measureLayout: (to: unknown, done: Done) => void }, 'measureLayout').mockImplementation((_to, done) => done(24, top, width - 48, 96));
    const scrolled = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);

    await act(async () => { view.getByTestId('coach-package-edit').props.onLayout({ persist: () => undefined, nativeEvent: { layout: { x: 0, y: 0, width, height } } }); });
    await fireEvent(field, 'focus', { nativeEvent: {} });
    const e = { endCoordinates: { screenX: 0, screenY: room, width, height: keyboard }, duration: 0, easing: 'keyboard' };
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', e); DeviceEventEmitter.emit('keyboardWillChangeFrame', e); });
    await act(async () => { (area.props.onLayout as (l: object) => void)({ nativeEvent: { layout: { x: 0, y: 0, width, height: room } } }); });
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', e); });
    await fireEvent.changeText(field, '12');

    expect((StyleSheet.flatten(view.getByText(RULE).props.style) as { color?: string }).color).toBe(colors.error);
    const y = Number((scrolled.mock.calls.at(-1)?.[0] as { y?: number } | undefined)?.y ?? 0);
    expect(top - y).toBeGreaterThanOrEqual(clock); // the digits are still under the clock
    expect(end - y).toBeLessThanOrEqual(room); // the line and the rule are over the keyboard
  });
});

const flat = (n: Node) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, number | string | undefined>;
const num = (v: unknown) => (typeof v === 'number' ? v : 0);
const kids = (n: Node) => n.children.filter((c): c is Node => typeof c === 'object' && c !== null);
/** How tall a part is drawn, its margins left out: a line of words, a box, or a column (a row is as tall as its tallest). */
function tall(n: Node): number {
  const s = flat(n);
  if (typeof s.height === 'number') return s.height;
  const inside = kids(n).filter((k) => flat(k).position !== 'absolute');
  const parts = n.type === 'Text' ? [num(s.lineHeight)] : inside.map(outer);
  const gaps = num(s.gap) * Math.max(0, inside.length - 1);
  const sum = s.flexDirection === 'row' ? Math.max(0, ...parts) : parts.reduce((a, b) => a + b, 0) + (n.type === 'Text' ? 0 : gaps);
  return Math.max(num(s.minHeight), sum + num(s.paddingTop) + num(s.paddingBottom) + num(s.borderBottomWidth) * (n.type === 'TextInput' ? 0 : 1));
}
const outer = (n: Node): number => tall(n) + num(flat(n).marginTop) + num(flat(n).marginBottom);

it.each([
  [390, 844, 47, 291],
  [375, 667, 20, 216],
])('added up from the styles, iPhone %i by %i: the line and the rule under a price end above the number pad', async (width, height, notch, keys) => {
  Dimensions.set({ window: { width, height, scale: 2, fontScale: 1 } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: notch, bottom: 0, left: 0, right: 0 } }}>
      <CoachPackageEditScreen navigation={nav as never} route={{ key: 'k', name: 'CoachPackageEdit', params: { packageId: null } } as never} />
    </SafeAreaProvider>,
  );
  await fireEvent.changeText(view.getByPlaceholderText('199.00'), '15');
  const box = view.getByPlaceholderText('199.00') as unknown as Node;
  const rule = view.getByTestId('package-price-helper') as unknown as Node;
  expect(rule.children.join('')).toBe(RULE);

  // Where the box and its rule stand on the page.
  const page = rule.parent!;
  let line = box;
  while (line.parent !== page) line = line.parent!;
  const parts = kids(page);
  const upTo = (n: Node) => parts.slice(0, parts.indexOf(n)).reduce((a, k) => a + outer(k), 0);
  const top = upTo(line) + num(flat(line).marginTop);
  const ruleEnds = upTo(rule) + num(flat(rule).marginTop) + tall(rule);
  expect(ruleEnds).toBeGreaterThan(top + tall(box));

  // The coach taps the price: the number pad comes, the page gets shorter, the box in use is brought up.
  let area = page;
  while (!/ScrollView/.test(String(area.type))) area = area.parent!;
  const room = height - keys;
  let y = 0;
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { y = (to as { y: number }).y; });
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({
    measureLayout: (_to: unknown, done: Done) => done(24, top, width - 48, tall(box)),
  } as never);
  await act(async () => { (area.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 0, y: 0, width, height: room } } }); });
  await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: room, width, height: keys }, duration: 0, easing: 'keyboard' }); });

  expect(ruleEnds - y).toBeLessThanOrEqual(room);
});
