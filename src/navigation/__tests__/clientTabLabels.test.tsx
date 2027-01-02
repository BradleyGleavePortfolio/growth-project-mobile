import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform, StyleSheet, Text } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';
import { lightTokens, colors, typography } from '../../theme/tokens';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, communityTab: true },
}));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens }),
}));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client' }) }));
let mockUnread = 0;
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: mockUnread }) }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => () => null);
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, color }: { name: string; color: string }) =>
    require('react').createElement(require('react-native').Text, { testID: name, style: { color } }, name),
}));

// Shallow only leaf screens; keep the real tab/stack routers and their registrations.
const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  jest.doMock(`../${modulePath}`, () => ({
    __esModule: true, default: function Screen() { return <Text testID="destination">{modulePath}</Text>; },
  }));
}
jest.doMock('../CommunityNavigator', () => ({
  __esModule: true, default: function Screen() { return <Text testID="destination">CommunityNavigator</Text>; },
}));
const ClientNavigator = require('../ClientNavigator').default;

it('keeps six labelled outline tabs and their original stack destinations', async () => {
  const view = await render(<NavigationContainer><ClientNavigator /></NavigationContainer>);
  const tabs = [
    ['Home', 'Home', 'home-outline', '../screens/client/HomeScreen'],
    ['Train', 'Train', 'fitness-outline', '../screens/client/WorkoutScreen'],
    ['Food', 'Log food', 'restaurant-outline', '../screens/client/LogScreen'],
    ['Calendar', 'Calendar', 'calendar-outline', '../screens/client/calendar/CalendarHomeScreen'],
    ['You', 'Profile and more', 'person-outline', '../screens/client/MoreScreen'],
    ['Community', 'Community', 'chatbubbles-outline', 'CommunityNavigator'],
  ];
  for (const [label, accessibility, icon, destination] of tabs) {
    expect(view.getByText(label)).toBeTruthy();
    await fireEvent.press(view.getByLabelText(accessibility));
    expect(await view.findByText(destination)).toBeTruthy();
    expect(view.getAllByTestId(icon).some((glyph) => glyph.props.style.color === colors.forest)).toBe(true);
    const text = view.getByText(label);
    expect(StyleSheet.flatten(text.props.style)).toMatchObject({ ...typography.tabLabelActive });
    // B26: one line, never wrapping ("Communi / ty" on a 360 pt Android phone), at a size the app works out (FitText).
    expect([text.props.numberOfLines, text.props.adjustsFontSizeToFit]).toEqual([1, undefined]);
    // SHOTS-134B 3: the label reaches over the tab button's 5 pt padding.
    expect(StyleSheet.flatten(text.props.style)).toMatchObject({ textAlign: 'center' });
    expect(StyleSheet.flatten((text as unknown as Node).parent!.props.style as never)).toMatchObject({ marginHorizontal: -5 });
  }
  const inactive = view.getByText('Home');
  expect(StyleSheet.flatten(inactive.props.style)).toMatchObject({ ...typography.tabLabel, color: lightTokens.textMuted });
});

type Node = { props: { style?: unknown }; parent: Node | null };
/** How wide each tab is, in the order of the bar: the shares the bar hands out. */
const tabWidths = (view: Awaited<ReturnType<typeof render>>, width: number): number[] => {
  const shares = ['Home', 'Train', 'Log food', 'Calendar', 'Profile and more', 'Community'].map((name) => {
    for (let n = view.getByLabelText(name) as unknown as Node | null; n; n = n.parent) {
      const { flex, paddingHorizontal } = (StyleSheet.flatten(n.props.style as never) ?? {}) as { flex?: number; paddingHorizontal?: number };
      if (paddingHorizontal === 0) return flex ?? 1;
    }
    return 0;
  });
  return shares.map((share) => (share / shares.reduce((a, b) => a + b, 0)) * width);
};
// Inter Medium: what the letters of each word take of their size, in the order of the bar.
const EMS = { Home: 2.824, Train: 2.461, Food: 2.416, Calendar: 4.315, You: 1.902, Community: 5.484 };

// HOME-NUMBERS-M: the app works the size out, so each word stays whole on its part of the bar. ROMAN-CHAT (the owner's
// Samsung, 01-01): in six equal tabs "Community" touched the right edge; it keeps 8 points to it, at the size it has.
it.each([320, 360, 390, 412])('every label is whole on a phone %i wide, at every text size, and "Community" stands clear of the edge', async (width) => {
  for (const fontScale of [1, 1.3, 3.1]) {
    const dims = jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 844, scale: 3, fontScale });
    const view = await render(<NavigationContainer><ClientNavigator /></NavigationContainer>);
    const tabs = tabWidths(view, width);
    expect(tabs.map(Math.round)).not.toContain(0);
    for (const [i, [word, em]] of Object.entries(EMS).entries()) {
      const tab = tabs[i];
      const { fontSize, letterSpacing } = StyleSheet.flatten(view.getByText(word).props.style);
      const drawn = (em * fontSize + word.length * letterSpacing) * Math.min(fontScale, 1.3);
      expect({ word, whole: drawn <= tab }).toEqual({ word, whole: true });
      if (fontScale === 1) expect(fontSize).toBe(typography.tabLabel.fontSize);
      if (fontScale === 1 && width >= 360 && word === 'Community') expect((tab - drawn) / 2).toBeGreaterThanOrEqual(8);
      if (width >= 360 && word === 'Community') expect((tab - drawn) / 2).toBeGreaterThanOrEqual(5);
    }
    await view.unmount();
    dims.mockRestore();
  }
});

// LAST-MENDS-4: a one-line text is never wider than what it stands in, without its own side margins (a browser holds it to
// that). The label stood in the tab button's inside, 10 points less than the tab: "Calen..." at 360 with letters at 130%.
it.each([1, 1.3])('no word of the bar is wider than the box it stands in, 360 wide, letters x %s', async (fontScale) => {
  const dims = jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 360, height: 640, scale: 3, fontScale });
  const view = await render(<NavigationContainer><ClientNavigator /></NavigationContainer>);
  const tabs = tabWidths(view, 360);
  for (const [i, [word, em]] of Object.entries(EMS).entries()) {
    const text = view.getByText(word);
    const { fontSize, letterSpacing } = StyleSheet.flatten(text.props.style);
    const { marginHorizontal = 0 } = (StyleSheet.flatten((text as unknown as Node).parent!.props.style as never) ?? {}) as { marginHorizontal?: number };
    expect({ word, whole: (em * fontSize + word.length * letterSpacing) * fontScale <= tabs[i] - 10 - 2 * marginHorizontal }).toEqual({ word, whole: true });
  }
  await view.unmount();
  dims.mockRestore();
});

// KEYBOARD-FOLLOWUP-M fix round 1 (LS-1106 B1). On an iPhone the bar stays where it is, behind the keyboard: a bar that
// steps aside makes the page grow after React Native has worked out its room for the keyboard (keyboardTabBar.test.tsx).
it.each([
  ['ios', 'keyboardWillShow', 'keyboardWillHide', false],
  ['android', 'keyboardDidShow', 'keyboardDidHide', true],
] as const)('with the keyboard up on %s the bar keeps its place on an iPhone and steps aside on Android', async (os, show, hide, aside) => {
  const real = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  try {
    const view = await render(<NavigationContainer><ClientNavigator /></NavigationContainer>);
    const steppedAside = () => {
      for (let n = view.getByLabelText('Profile and more') as unknown as Node | null; n; n = n.parent) {
        if ((StyleSheet.flatten(n.props.style as never) as { position?: string } | undefined)?.position === 'absolute') return true;
      }
      return false;
    };
    const keyboard = (name: string, screenY: number, height: number) => act(async () => {
      DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY, width: 390, height }, duration: 0, easing: 'keyboard' });
    });
    expect(steppedAside()).toBe(false);
    await keyboard(show, 508, 336);
    expect(steppedAside()).toBe(aside);
    await keyboard(hide, 844, 0);
    await view.unmount();
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => real });
  }
});

it('fits "Community" inside one of six tabs on a 360 pt wide phone (B26)', () => {
  // Advance width of "Community" measured from @expo-google-fonts/inter 0.4
  // Inter_500Medium.ttf (hmtx / unitsPerEm): 5.484 em; Regular is 5.396 em.
  const COMMUNITY_EM = 5.484;
  const t = typography.tabLabelActive;
  const width = COMMUNITY_EM * t.fontSize + t.letterSpacing * 'Community'.length;
  // The tab item keeps no side padding, and the label reaches back over the
  // tab button's own padding (read from the installed bottom-tabs), so the
  // whole tab is the label's even where text cannot shrink (SHOTS-134B 3).
  expect(navSource).toContain('tabBarItemStyle: { paddingHorizontal: 0, flex: tabShare(route.name) }');
  const item = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'node_modules',
    '@react-navigation', 'bottom-tabs', 'src', 'views', 'BottomTabItem.tsx'), 'utf8');
  const pad = Number(/tabVerticalUiKit: \{[^}]*?padding: (\d+)/.exec(item)?.[1]);
  expect(navSource).toContain(`const TAB_BUTTON_PADDING = ${pad};`);
  expect(navSource).toContain('marginHorizontal: -TAB_BUTTON_PADDING');
  expect(width).toBeLessThanOrEqual(360 / 6);
  // Without reaching over the padding the label had 50 pt and clipped.
  expect(width).toBeGreaterThan(360 / 6 - 2 * pad);
});

it.each([[11, 'Community, 11'], [140, 'Community, 99+']])('SPEAK-13: the Community tab says its count of %i, as the coach\'s Messages tab does', async (unread, name) => {
  mockUnread = unread;
  const view = await render(<NavigationContainer><ClientNavigator /></NavigationContainer>);
  expect(await view.findByLabelText(name)).toBeTruthy();
  mockUnread = 0;
});
