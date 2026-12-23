/**
 * LOOK-1094 (owner #ALM-E160: "make boradcast button a non green or creme color that still passes the color overlay
 * eligibility text test?", then "broadcasts - soft gold"). The Broadcasts button is a full pill filled with gold[300],
 * with no edge and ink words and icon, as high and as round as the Invite pill beside it on the Clients tab.
 *
 * Reads the drawn styles on the real client list (ClientLookupScreen) with the real theme, light and dark. The app
 * launches light (ThemeProvider), so dark here is the app theme with the dark tokens, and its word colour is the dark
 * one too: a button whose words follow the theme turns near-white on the gold and fails.
 */
import React from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockClients = [{ id: 'c1', name: 'Maya Brooks', email: 'maya@example.org', created_at: '2026-10-01T10:00:00.000Z' }];
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: async () => ({ data: { items: [], next_cursor: null } }) }, // GET /coach/broadcasts: the server has them on
  coachApi: {
    getClients: async (status: string) => ({ data: status === 'archived' ? [] : mockClients }),
    getUnreadCounts: async () => ({ data: { total: 0, by_client: {}, closed_client_ids: [] } }),
  },
}));
jest.mock('../../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: async () => ({ data: { blocked: [] } }) } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
const mockHaptic = { softImpact: jest.fn(), selection: jest.fn() };
jest.mock('../../../../ui/haptics/haptics.service', () => ({ get HapticService() { return mockHaptic; } }));
jest.mock('../../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));
// An icon draws its name, with the size and colour it was given.
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) =>
    require('react').createElement(require('react-native').Text, { testID: name, style: { fontSize: size, color } }, name),
}));

import ClientLookupScreen from '../../lookup/ClientLookupScreen';
import { featureFlags } from '../../../../config/featureFlags';
import { ThemeContext, useTheme, type Theme } from '../../../../theme/ThemeProvider';
import { colors, darkTokens, gold, typography } from '../../../../theme/tokens';

// The store build's switches: Messages opens Community, so the button is on the Clients tab (chatOpensSpaces).
for (const flag of ['coachTabsV2', 'coachCommunity', 'communityHomeV2', 'communitySpaceChat'] as const) jest.replaceProperty(featureFlags, flag, true);

/** WCAG 2.x contrast, worked out from the two drawn colours. */
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

type Drawn = { backgroundColor?: string; color?: string; borderRadius?: number; borderWidth?: number; minHeight?: number; fontSize?: number };
type Node = { props: Record<string, unknown> };
const drawn = (node: Node) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Drawn;

let phone: Theme;
const Grab = () => { phone = useTheme(); return null; };
const nav = { navigate: mockNavigate, setParams: jest.fn(), isFocused: () => true, addListener: () => () => undefined, getParent: () => undefined } as never;
let qc: QueryClient;

/** The Clients tab with its Broadcasts button and Invite pill, in the phone's light or dark theme. */
async function clients(scheme: 'light' | 'dark') {
  await render(<Grab />);
  const theme: Theme = scheme === 'light' ? phone
    : { ...phone, colorScheme: 'dark', semanticColors: darkTokens, colors: { ...phone.colors, textPrimary: darkTokens.textPrimary, border: darkTokens.border } };
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={qc}>
      <ThemeContext.Provider value={theme}><ClientLookupScreen navigation={nav} /></ThemeContext.Provider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('messages-broadcasts-entry')).toBeTruthy());
  await waitFor(() => expect(screen.getByTestId('lookup-count')).toBeTruthy());
  const button = screen.getByTestId('messages-broadcasts-entry');
  return { button, invite: screen.getByTestId('lookup-invite'), words: within(button).getByText('Broadcasts'), icon: within(button).getByTestId('megaphone-outline') };
}

afterEach(() => { qc?.clear(); jest.clearAllMocks(); });

describe.each(['light', 'dark'] as const)('the Broadcasts button, %s', (scheme) => {
  it('is filled with soft gold, gold[300], and has no edge', async () => {
    const { button } = await clients(scheme);
    expect(drawn(button).backgroundColor).toBe(gold[300]);
    expect(drawn(button).borderWidth ?? 0).toBe(0);
  });

  it('has ink words and an ink icon, at least 4.5 to 1 on the fill they are drawn on', async () => {
    const { button, words, icon } = await clients(scheme);
    for (const part of [words, icon]) {
      expect(drawn(part).color).toBe(colors.ink);
      expect(contrast(String(drawn(part).color), String(drawn(button).backgroundColor))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('is as round and as high as the Invite pill beside it', async () => {
    const { button, invite } = await clients(scheme);
    expect(drawn(invite).borderRadius).toBeGreaterThanOrEqual(22); // a full pill at 44 high
    expect(drawn(button).borderRadius).toBe(drawn(invite).borderRadius);
    expect(drawn(button).minHeight).toBe(drawn(invite).minHeight);
  });

  // COACH-CLIENTS-C-M: the title's pills are on the forest top. Invite is filled, At risk is an outline on the green itself.
  it('leaves Invite and At risk readable on the green, and a pull shows green above it with a light spinner', async () => {
    const { invite } = await clients(scheme);
    const forest = String((scheme === 'light' ? phone.semanticColors : darkTokens).surface.masthead);
    const risk = screen.getByTestId('lookup-risk');
    expect(drawn(within(screen.getByTestId('lookup-masthead')).getByRole('header').parent?.parent as unknown as Node).backgroundColor).toBe(forest);
    expect(contrast(String(drawn(within(invite).getByText('Invite')).color), String(drawn(invite).backgroundColor))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(String(drawn(within(risk).getByText('At risk')).color), String(drawn(risk).backgroundColor ?? forest))).toBeGreaterThanOrEqual(4.5);
    expect(drawn(screen.getByTestId('lookup-pull', { includeHiddenElements: true }))).toMatchObject({ backgroundColor: forest, position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 });
    expect(contrast(String(screen.getByTestId('lookup-scroll').props.refreshControl.props.tintColor), forest)).toBeGreaterThanOrEqual(4.5);
  });

  it('writes the count at least 4.5 to 1 on the green', async () => {
    await clients(scheme);
    const forest = String((scheme === 'light' ? phone.semanticColors : darkTokens).surface.masthead);
    expect(contrast(String(drawn(within(screen.getByTestId('lookup-masthead')).getByTestId('lookup-count')).color), forest)).toBeGreaterThanOrEqual(4.5);
  });
});

it('presses as the Invite pill does: the same shrink, fade and light tap', async () => {
  const { button, invite } = await clients('light');
  const done = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() } as never;
  const moves: unknown[] = [];
  const log = (kind: string) => (_: unknown, to: object) => { moves.push([kind, to]); return done; };
  const spies = [jest.spyOn(Animated, 'spring').mockImplementation(log('spring')), jest.spyOn(Animated, 'timing').mockImplementation(log('timing')),
    jest.spyOn(Animated, 'parallel').mockReturnValue(done)];
  const press = async (node: Parameters<typeof fireEvent>[0]) => {
    moves.length = 0;
    mockHaptic.softImpact.mockClear();
    await fireEvent(node, 'pressIn', {});
    await fireEvent(node, 'pressOut', {});
    await fireEvent.press(node);
    return { moves: [...moves], taps: mockHaptic.softImpact.mock.calls.length };
  };
  const asInvite = await press(invite);
  const asButton = await press(button);
  spies.forEach((s) => s.mockRestore());
  expect(asInvite.moves.length).toBeGreaterThan(0);
  expect(asButton).toEqual(asInvite);
});

it('keeps its words, icon, sizes, screen reader label and target', async () => {
  const { button, words, icon } = await clients('light');
  expect(button.props.accessibilityRole).toBe('button');
  expect(button.props.accessibilityLabel).toBe('Open broadcasts');
  expect(drawn(words)).toMatchObject(typography.bodySmall);
  expect(drawn(icon).fontSize).toBe(16);
  await fireEvent.press(button);
  expect(mockNavigate).toHaveBeenCalledWith('CoachBroadcasts'); // over the page it is on (coachInbox.ts, openInboxScreen)
});
