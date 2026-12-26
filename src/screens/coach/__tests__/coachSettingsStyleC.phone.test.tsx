/**
 * COACH-SETTINGS-C-M, point 14: where the parts of the two sheets of coach Settings stand on a phone with the keyboard up,
 * laid out by the phone's own layout engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import api from '../../../services/api';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import SettingsScreen from '../SettingsScreen';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size }: { size: number }) => require('react').createElement(require('react-native').View, { style: { width: size, height: size } }),
}));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }; // one for the whole suite: a new one at each draw reads again without end
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useIsFocused: () => true, useNavigation: () => mockNav }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', role: 'coach', name: 'Marcus Bell', email: 'marcus.bell-coaching@example.org' }) }));
jest.mock('../../../hooks/useAIBudget', () => ({ useAIBudget: () => ({ isError: true }) }));
jest.mock('../../../hooks/useCalendar', () => ({ useBookingOptions: () => ({ isError: false }) }));
jest.mock('../../../hooks/useBiometricGate', () => ({ isBiometricSupportedOnDevice: async () => true, getBiometricOptIn: async () => false }));

jest.setTimeout(300000);
const EPS = 0.5;
const TEXT = [1, 1.3, 2, 3.1];
type Phone = [width: number, height: number, top: number, bottom: number];
const realWindow = Dimensions.get('window');
const emit = (name: string, screenY: number, height: number) => act(async () => {
  DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY, width: 375, height }, duration: 0, easing: 'keyboard' });
});
async function show([width, height, top, bottom]: Phone, fontScale: number) {
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><SettingsScreen /></SafeAreaProvider>);
  await act(async () => { for (let i = 0; i < 5; i += 1) await new Promise((done) => { setImmediate(done); }); });
  return () => onPhone([screen.toJSON() as unknown as Part].flat(), { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
}
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join('')).replace(/\u200B/g, '');
const words = (all: Placed[], text: string) => all.filter((p) => p.part.type === 'Text' && said(p.part) === text);
const foot = (p: Placed) => p.y + p.height;

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.spyOn(api, 'get').mockImplementation((async (url: string) => ({ data: url === '/coach/card' ? { bio: 'Strength coach since 2012.' } : {} })) as never);
  jest.spyOn(api, 'patch').mockImplementation((async () => { throw new Error('Network Error'); }) as never);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(async () => { await emit('keyboardWillHide', 844, 0); Dimensions.set({ window: realWindow }); jest.restoreAllMocks(); });

const SHEETS = [
  ['Edit bio', 'Bio', 'Tell your clients about yourself...', 'Save bio', 'The bio was not saved. Check the connection and try again.'],
  ['Change password', 'Change password', 'Confirm new password', 'Update password', 'New password must be at least 8 characters.'],
] as const;
const SMALL: Phone[] = [[375, 667, 20, 0], [360, 640, 24, 0]];
it.each(SMALL.flatMap((g) => TEXT.flatMap((t) => SHEETS.map((s) => [s[0], g, t, s] as const))))(
  '14: %s on %j, text at %f, the keyboard up: title, box, error and button can each be reached, and the title stays', async (title, glass, text, [, row, place, action, why]) => {
    const lay = await show(glass, text);
    const [, height, top] = glass;
    const keys = 260;
    await act(async () => { await fireEvent.press(screen.getAllByText(row).at(-1)!); });
    await act(async () => { await fireEvent.changeText(screen.getByPlaceholderText(place), 'New words'); });
    await act(async () => { await fireEvent.press(screen.getByLabelText(action)); });
    expect(screen.getByText(why)).toBeTruthy();
    // The keyboard view hears its place as the phone tells it: it fills the window of the sheet.
    for (let n = screen.getByPlaceholderText(place).parent; n; n = n.parent) {
      if (n.type === 'View' && n.props.onLayout) await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: glass[0], height } }, persist: () => undefined });
    }
    await emit('keyboardWillShow', height - keys, keys);
    const all = lay();
    const own = all.slice(all.findIndex((p) => p.part.type === 'Modal'));
    const at = own.findIndex((p) => /ScrollView/.test(p.part.type));
    const [list, inner] = [own[at], own[at + 1]];
    const head = words(own, title)[0];
    expect(own.indexOf(head)).toBeLessThan(at); // it does not scroll
    expect(own.find((p) => p.part.props.testID === 'settings-sheet-grab')!.y).toBeGreaterThanOrEqual(top + 10 - EPS); // the sheet itself begins under the status bar
    expect(foot(head)).toBeLessThanOrEqual(list.y + EPS);
    expect(foot(list)).toBeLessThanOrEqual(height - keys + EPS);
    const furthest = Math.max(0, foot(inner) - foot(list));
    const label = (p: Placed) => String(p.part.props.accessibilityLabel);
    const box = own.find((p) => p.part.props.placeholder === place)!;
    const button = own.find((p) => label(p) === action)!;
    const cancel = own.find((p) => label(p) === 'Cancel')!;
    for (const p of [box, words(own, why)[0], button, cancel]) {
      const what = label(p) + String(p.part.props.placeholder);
      expect([what, own.indexOf(p) > at, p.y >= list.y - EPS, foot(p) - furthest <= foot(list) + EPS]).toEqual([what, true, true, true]);
    }
    // Each of these is seen whole; a long error at the largest text is read in two looks.
    for (const p of [box, button, cancel]) expect(p.height).toBeLessThanOrEqual(list.height + EPS);
    // Nothing is squeezed: a foot that shrinks would lose the lower half of the button.
    expect(button.height).toBeGreaterThanOrEqual(54 - EPS);
  });
