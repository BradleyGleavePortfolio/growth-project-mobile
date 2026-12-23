/**
 * PAYPAGES-C-M (owner's order "all the basic cream pages still left"): Your plans for a client with no coach
 * (MOCK-C5 C_locked) and while it loads (C_loading) stand on the pay pages' green masthead from the first moment.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

let mockCoachId: string | null = null;
let mockV2 = true;
const mockBand = jest.fn();
const mockGoBack = jest.fn();
const mockParentNavigate = jest.fn();
let mockFocus: (() => void) | null = null;
jest.mock('../components/StatusBarBand', () => ({
  useStatusBarBand: (c: string) => mockBand(c), useStatusBarBandWhile: jest.fn(), ForestStatusBar: () => null,
}));
jest.mock('../config/featureFlags', () => ({ featureFlags: { get clientBillingV2() { return mockV2; } } }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', coach_id: mockCoachId }) }));
jest.mock('../lib/userCache', () => ({ readUserCacheSync: () => null }));
jest.mock('../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../theme/tokens').default;
  return { useTheme: () => ({ colors: {}, semanticColors: tokens.lightTokens, tokens, colorScheme: 'light' }) };
});
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: jest.fn(async () => false) }) }));
jest.mock('../api/clientPaymentsApi', () => ({ clientPaymentsApi: {
  getEntitlement: () => new Promise(() => undefined), getPackages: () => new Promise(() => undefined), getPaymentStatus: () => new Promise(() => undefined),
} }));
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    NavigationContext: ReactLib.createContext({ isFocused: () => true }),
    useNavigation: () => ({ navigate: jest.fn(), canGoBack: () => true, goBack: mockGoBack, getParent: () => ({ navigate: mockParentNavigate }) }),
    useFocusEffect: (cb: () => void) => { mockFocus = cb; ReactLib.useEffect(cb, []); },
  };
});
jest.mock('../services/api', () => ({ __esModule: true, default: { get: () => new Promise(() => undefined) } }));
jest.mock('../hooks/usePackagePurchase', () => ({ usePackagePurchase: () => ({ state: { phase: 'idle', packageId: null }, busy: false, start: jest.fn(), reset: jest.fn() }) }));
jest.mock('../components/purchase/usePaymentSheetAppearance', () => ({ usePaymentSheetAppearance: () => ({ appearance: {}, colorScheme: 'light' }) }));
jest.mock('../components/purchase/YourPlansPanel', () => () => null);
jest.mock('../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../ui/skeletons/Skeleton', () => {
  const { View } = jest.requireActual('react-native');
  return { SkeletonScreen: () => jest.requireActual('react').createElement(View, { testID: 'plain-skeleton' }) };
});

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { colors, layout, lightTokens } from '../theme/tokens';

type Node = { props: Record<string, unknown>; parent: Node | null };
const css = (n: unknown) => (StyleSheet.flatten((n as Node).props.style as object) ?? {}) as Record<string, unknown>;
const greens = (n: unknown) => {
  const found: Node[] = [];
  for (let p = n as Node | null; p; p = p.parent) if (css(p).backgroundColor === lightTokens.surface.masthead) found.push(p);
  return found;
};
const onGreen = (n: unknown) => greens(n).length > 0;

beforeEach(() => {
  jest.clearAllMocks();
  mockCoachId = null;
  mockV2 = true;
});

it('no coach: the title stands on the green, the words in a card, one forest button that opens the coach code', async () => {
  const s = await render(<ClientPackagesScreen />);
  const title = s.getByText('This part comes with a coach');
  expect(title.props.accessibilityRole).toBe('header');
  expect(onGreen(title)).toBe(true);
  expect(mockBand).toHaveBeenLastCalledWith(lightTokens.surface.masthead);
  expect(css(s.getByTestId('client-packages-coachless'))).toMatchObject({ borderRadius: 16, backgroundColor: lightTokens.bgSurface });
  const join = s.getByLabelText('Join a coach');
  expect(css(join)).toMatchObject({ backgroundColor: lightTokens.accent, borderRadius: 12 });
  await fireEvent.press(join);
  expect(mockParentNavigate).toHaveBeenCalledWith('Home', { screen: 'Messages', params: { openCoachCode: true } });
  await fireEvent.press(s.getByTestId('client-packages-back'));
  expect(mockGoBack).toHaveBeenCalledTimes(1);
});

it('no coach, then one is joined on another tab: on the way back the page does not say it again while the plans are read', async () => {
  const s = await render(<ClientPackagesScreen />);
  expect(s.getByTestId('client-packages-coachless')).toBeTruthy();
  mockCoachId = 'coach-1';
  await act(async () => { mockFocus?.(); });
  expect(s.queryByTestId('client-packages-coachless')).toBeNull();
  expect(s.getAllByTestId('client-packages-loading')).toHaveLength(3);
});

it('loading: the title and Back are there from the first moment, over still cards with a gold left edge', async () => {
  mockCoachId = 'coach-1';
  const s = await render(<ClientPackagesScreen />);
  const green = greens(s.getByText(/1:1 coaching/));
  // The loaded page starts one status-bar gap down, so the title does not move when the plans arrive.
  expect(css(green[green.length - 1]).paddingTop).toBe(layout.statusBarGap);
  expect(mockBand).toHaveBeenLastCalledWith(lightTokens.surface.masthead);
  const cards = s.getAllByTestId('client-packages-loading');
  expect(cards).toHaveLength(3);
  for (const card of cards) expect(css(card).borderLeftColor).toBe(colors.camel);
  await fireEvent.press(s.getByLabelText('Back'));
  expect(mockGoBack).toHaveBeenCalledTimes(1);
});

it('loading with the new plan pages switched off keeps the old page', async () => {
  mockCoachId = 'coach-1';
  mockV2 = false;
  const s = await render(<ClientPackagesScreen />);
  expect(s.getByTestId('plain-skeleton')).toBeTruthy();
  expect(s.queryByTestId('client-packages-loading')).toBeNull();
});
