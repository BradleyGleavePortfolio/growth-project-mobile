/**
 * LO-1170-r1 B1: a coach who types a price sees its forest line and its rule ("Recurring packages start at $19.99.", red
 * when the price is too low) over the keyboard, as on main, where the rule stood in sight on these two iPhones.
 *
 * The places are measured from the page's own web render at 072431e6: the price field begins at 510 (390 by 844,
 * clock 47) and 483 (375 by 667, clock 20); under its 64 stand the line (2) and, 8 lower, the rule (22): 96 in all.
 * The keyboard is the iPhone's number pad: 291 high with the home bar, 216 without. The page scrolls by itself no further
 * than the end of the box in use (useFieldInView), so the line and the rule end 32 under the keyboard's top edge.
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
type Node = { type: string; props: Record<string, unknown>; parent: Node | null };
const RULE = 'Recurring packages start at $19.99.';
const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
const nav = { goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => jest.fn()) };

beforeEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' }));
afterEach(() => {
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  Dimensions.set({ window: realWindow });
});

describe('B1: the price and what is said about it, with the keyboard up', () => {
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
