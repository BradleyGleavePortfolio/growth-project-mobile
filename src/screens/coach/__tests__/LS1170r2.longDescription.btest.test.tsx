/**
 * Review seat LS, round 2 of growth-project-mobile#1170: a coach taps a longer Description. It has room between the clock and
 * the keyboard, so all of it can stand in sight, and at 072431e6 it did. The room now kept under the box pushes its first
 * line behind the clock.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', name: 'Casey Lee', email: 'casey@example.test' }) }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }));

import CoachPackageEditScreen from '../payments/CoachPackageEditScreen';

jest.setTimeout(120000);
const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
const nav = { goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => jest.fn()) };
const HINT = "What's included? Who is this for?";
const flat = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as Record<string, number | string | undefined>;
/** A text box as the phone draws it: its padding around its words, a line of 1.21 em. */
const drawn = (p: Part): Part => (p.type !== 'TextInput' ? { ...p, children: p.children && p.children.map((c) => (typeof c === 'string' ? c : drawn(c))) } : {
  type: 'View', props: { ...p.props, style: flat(p) }, children: [{ type: 'Text', props: { style: { fontFamily: flat(p).fontFamily, fontSize: flat(p).fontSize, lineHeight: Number(flat(p).fontSize) * 1.21 } }, children: [String(p.props.value || p.props.placeholder)] }],
});
const PLAN = 'Three days a week with me. ';
afterEach(async () => {
  await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', {}); });
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  Dimensions.set({ window: realWindow });
});

// The phone, its clock, its letter keyboard with the row of suggestions, the text size, and how often the sentence is said.
it.each([
  ['iPhone 13 mini', 'ios', 375, 812, 50, 336, 1, 24],
  ['iPhone SE', 'ios', 375, 667, 20, 261, 1.3, 12],
  ['iPhone 16 Pro Max', 'ios', 440, 956, 62, 345, 1.3, 24],
  ['Android', 'android', 360, 800, 24, 325, 1, 24],
] as const)('%s (%s) %i by %i, clock %i, keyboard %i, text at %f, %i sentences: a Description that fits between clock and keyboard is whole in sight', async (_name, os, width, height, clock, keys, fontScale, times) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  Dimensions.set({ window: { width, height, scale: 3, fontScale } });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: clock, bottom: 0, left: 0, right: 0 } }}>
      <CoachPackageEditScreen navigation={nav as never} route={{ key: 'k', name: 'CoachPackageEdit', params: { packageId: null } } as never} />
    </SafeAreaProvider>,
  );
  const field = () => view.getByPlaceholderText(HINT);
  await fireEvent.changeText(field(), PLAN.repeat(times).trim());
  const box = onPhone([drawn(view.toJSON() as unknown as Part)], { width, height, fontScale }).find((a) => a.part.props.placeholder === HINT)!;
  const room = height - keys;
  expect(box.height).toBeLessThanOrEqual(room - clock); // it has the room

  let y = 0;
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { y = (to as { y: number }).y; });
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, top: number, w: number, h: number) => void) => done(box.x, box.y, box.width, box.height) } as never);
  const e = { endCoordinates: { screenX: 0, screenY: room, width, height: keys }, duration: 0, easing: 'keyboard' };
  const page = async (h: number) => { await fireEvent(view.getByPlaceholderText('199.00'), 'layout', { persist: () => undefined, nativeEvent: { layout: { x: 0, y: 0, width, height: h } } }); };
  await page(height);
  await fireEvent(field(), 'focus', { nativeEvent: {} });
  if (os === 'android') await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', e); });
  if (os === 'android' && box.y + box.height > room) { // Android itself brings the end of the box up
    y = box.y + box.height - room;
    await fireEvent(view.getByPlaceholderText('199.00'), 'scroll', { nativeEvent: { contentOffset: { x: 0, y } } });
  }
  await page(room);
  if (os === 'ios') await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', e); });

  expect(box.y + box.height - y).toBeLessThanOrEqual(room + 0.5); // its end is over the keyboard
  expect(Math.round(box.y - y)).toBeGreaterThanOrEqual(clock); // its first line is under the clock, not behind it
});
