/**
 * LS-1170-r1 B1: while a coach types a price on an iPhone, the price's own forest line and the rule under it (the sentence
 * that turns red at a price that is too low) are in sight, as they are today (never to merge).
 *
 * The page's green top and larger parts move the price down by 140 pt, so the number pad now covers it. useFieldInView
 * then brings the end of the text box itself, and nothing more, to the top of the keyboard: the 2 pt line and the rule
 * are drawn under the box, so they stay behind the keys. Before, the rule ended at 434 of 553 (390 by 844) and at 407 of
 * 451 (375 by 667) with no scroll at all.
 *
 * The places come from the drawn styles (one line each at these widths; the app's own web render gives the same: the box
 * 510 to 574 and the rule 584 to 606 at 390 by 844, the box 483 to 547 and the rule 557 to 579 at 375 by 667). A fix that
 * asks another part for its place gives that part's place here too.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', name: 'Casey Lee' }) }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../api/coachSetupApi', () => ({ coachSetupApi: { connectStatus: jest.fn(async () => ({ state: 'active' })) } }));

import CoachPackageEditScreen from '../payments/CoachPackageEditScreen';

type Node = { type: string; props: Record<string, unknown>; parent: Node | null; children: (Node | string)[] };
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

const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
afterEach(() => {
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  Dimensions.set({ window: realWindow });
});

it.each([
  [390, 844, 47, 291],
  [375, 667, 20, 216],
])('iPhone %i by %i: the line and the rule under a price end above the number pad', async (width, height, notch, keys) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  Dimensions.set({ window: { width, height, scale: 2, fontScale: 1 } });
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: jest.fn(() => jest.fn()), dispatch: jest.fn() };
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: notch, bottom: 0, left: 0, right: 0 } }}>
      <CoachPackageEditScreen navigation={navigation as never} route={{ key: 'k', name: 'CoachPackageEdit', params: { packageId: null } } as never} />
    </SafeAreaProvider>,
  );
  await fireEvent.changeText(view.getByPlaceholderText('199.00'), '15');
  const box = view.getByPlaceholderText('199.00') as unknown as Node;
  const rule = view.getByTestId('package-price-helper') as unknown as Node;
  expect(rule.children.join('')).toBe('Recurring packages start at $19.99.');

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
    measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(24, top, width - 48, tall(box)),
  } as never);
  await act(async () => { (area.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 0, y: 0, width, height: room } } }); });
  await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: room, width, height: keys }, duration: 0, easing: 'keyboard' }); });

  expect(ruleEnds - y).toBeLessThanOrEqual(room);
});
