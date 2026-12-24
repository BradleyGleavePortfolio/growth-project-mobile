/**
 * SETTINGS-C-M (owner #ALM-E182): Profile in the green Style C (MOCKUP3/C9/style-c C_profile on the You page's
 * masthead). The look only: rows, routes, words and reads are held by the Profile suites that were here before.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { StatusBarBand } from '../../../components/StatusBarBand';
import { colors, lightTokens, radius } from '../../../theme/tokens';
import ProfileScreen from '../ProfileScreen_c1';

const mockGoBack = jest.fn();
let mockUser: Record<string, unknown>;
let mockMilestones: { data?: unknown[]; isLoading: boolean };
const mockTargets = jest.fn();
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, color }: { name: string; color: string }) =>
    require('react').createElement(require('react-native').Text, { testID: `icon-${name}`, style: { color } }),
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext({}),
  useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => (url.startsWith('/consent')
    ? { data: { coach_id: 'coach', owner_access: false, consents: [{ scope: 'fitness.workouts', granted: true }, { scope: 'fitness.food_macros', granted: true }] } }
    : { data: { id: 'coach', name: 'Sam Carter' } })) },
  profileApi: { get: jest.fn(async () => ({ data: { current_weight_lbs: 175 } })) },
}));
jest.mock('../../../api/macrosApi', () => ({ macrosApi: { currentForSelf: () => mockTargets() } }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../../../hooks/useApi', () => ({ useMilestones: () => mockMilestones }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

let mockScale = 1;
let mockWidth = 390;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true, default: () => ({ width: mockWidth, height: 844, scale: 3, fontScale: mockScale }),
}));

const show = async () => {
  const ui = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}><ProfileScreen /><StatusBarBand /></SafeAreaInsetsContext.Provider>,
  );
  await act(async () => { await Promise.resolve(); });
  return ui;
};
type Node = { props: { style?: unknown }; parent: Node | null };
const flat = (node: unknown) => (StyleSheet.flatten((node as Node).props.style as never) ?? {}) as Record<string, unknown>;
const up = (node: unknown): Node[] => { const p = (node as Node).parent; return p ? [p, ...up(p)] : []; };
const card = (node: unknown) => [node as Node, ...up(node)].map(flat)
  .find((st) => st.backgroundColor === lightTokens.bgSurface && st.borderRadius === radius.card);
const onGreen = (node: unknown) => up(node).map(flat).some((st) => st.backgroundColor === lightTokens.surface.masthead);

beforeEach(() => {
  jest.clearAllMocks();
  mockScale = 1;
  mockWidth = 390;
  mockUser = { id: 'client', name: 'Avery Stone', email: 'avery@example.com', coach_id: 'coach', profile: {} };
  mockMilestones = { data: [], isLoading: false };
  mockTargets.mockResolvedValue({ data: { calories_kcal: 2200, protein_g: 145, carbs_g: 260, fats_g: 65 } });
});

it('has the green top of the You page: the round initial, Profile, the serif name, the email and the sharing line', async () => {
  const ui = await show();
  const name = ui.getByRole('header', { name: 'Avery Stone' });
  expect(flat(name)).toMatchObject({ color: lightTokens.textOnAccent, fontSize: 32 });
  expect(flat(name).fontFamily).toMatch(/^CormorantGaramond/);
  const shared = await ui.findByText('Workouts and meals are shared with Sam Carter.');
  for (const words of [name, ui.getByText('Profile'), ui.getAllByText('avery@example.com')[0], shared]) expect(onGreen(words)).toBe(true);
  const initial = ui.getByText('A', { includeHiddenElements: true });
  expect(flat(initial).color).toBe(lightTokens.textOnAccent);
  expect(flat(up(initial)[0])).toMatchObject({ width: 64, height: 64, borderRadius: radius.chip, backgroundColor: lightTokens.surface.forestBand });
  expect(flat(ui.getByTestId('status-bar-band')).backgroundColor).toBe(lightTokens.surface.masthead);
  await fireEvent.press(ui.getByLabelText('Back'));
  expect(mockGoBack).toHaveBeenCalledTimes(1);
});

it('draws the three tiles as white cards with a forest icon', async () => {
  const ui = await show();
  for (const [label, icon] of [['Settings', 'settings-outline'], ['My report', 'document-text-outline'], ['Shortcuts', 'apps-outline']]) {
    expect(card(ui.getByLabelText(label))).toMatchObject({ borderColor: lightTokens.surface.sageLine });
    expect(flat(ui.getByTestId(`icon-${icon}`)).color).toBe(lightTokens.accentText);
  }
});

it('stands the saved answers and the daily targets in white cards, small words in graphite, each under a heading', async () => {
  const ui = await show();
  await waitFor(() => expect(ui.getByText('2200 kcal')).toBeTruthy());
  for (const words of ['Current weight', '175 lbs', 'Calories', '2200 kcal']) expect(card(ui.getByText(words))).toBeTruthy();
  for (const label of ['Current weight', 'Calories']) expect(flat(ui.getByText(label)).color).toBe(colors.graphite);
  expect(flat(ui.getByText(/% complete/)).color).toBe(colors.graphite);
  for (const title of ['Personal info', 'Daily targets']) expect(ui.getByRole('header', { name: title })).toBeTruthy();
  const edit = flat(ui.getByLabelText('Edit personal info'));
  expect([edit.minHeight, edit.minWidth]).toEqual([44, 44]);
});

const rowOf = (words: unknown) => up(words).map(flat).find((st) => Number(st.minHeight) >= 56);

it('an answer that would break by letters goes under its label; the others stay beside', async () => {
  mockUser.email = 'riley.hartwell@example.com';
  const ui = await show();
  expect(rowOf(ui.getByText('Email'))).toMatchObject({ flexDirection: 'column' });
  for (const label of ['Name', 'Current weight', 'Allergies and restrictions']) expect(rowOf(ui.getByText(label))).toMatchObject({ flexDirection: 'row' });
});

it('a name with wide letters (m, w) goes under its label before its last letter breaks off', async () => {
  mockUser.name = 'Anna Zimmermann';
  mockWidth = 320; mockScale = 1.35;
  const ui = await show();
  expect(rowOf(ui.getByText('Name'))).toMatchObject({ flexDirection: 'column' });
  expect(rowOf(ui.getByText('Sex'))).toMatchObject({ flexDirection: 'row' });
});

it('with text at 150 percent every answer stands under its label', async () => {
  mockScale = 1.5;
  const ui = await show();
  for (const label of ['Name', 'Email', 'Current weight']) expect(rowOf(ui.getByText(label))).toMatchObject({ flexDirection: 'column' });
  // As wide as the card, so a long answer turns to the next line and is not cut.
  expect(flat(ui.getByText('175 lbs')).alignSelf).toBe('stretch');
});

it('a tile takes the whole row when half of it is too narrow for its word', async () => {
  const width = async () => flat(up((await show()).getByLabelText('Shortcuts'))[0]).width;
  expect(await width()).toBe('48%');
  mockScale = 2;
  expect(await width()).toBe('100%');
});

it('an address too wide for its line turns after the at sign, in the row and on the green, and is read out unchanged', async () => {
  mockUser = { ...mockUser, email: 'riley.hartwell@example.com' };
  mockScale = 2;
  const ui = await show();
  expect(ui.getAllByText('riley.\u200Bhartwell@\u200Bexample.com')).toHaveLength(2);
  expect(ui.getByLabelText('riley.hartwell@example.com')).toBeTruthy();
  expect(ui.getByLabelText('Email: riley.hartwell@example.com. Tap to edit.')).toBeTruthy();
});

it('the email under the name keeps its small size, so it fits a 320 pt phone at 130 percent', async () => {
  const ui = await show();
  expect(flat(ui.getAllByText('avery@example.com')[0])).toMatchObject({ fontSize: 14, color: lightTokens.textOnMastheadMuted });
});

it('says how the targets stand on a white card, in graphite', async () => {
  mockTargets.mockRejectedValue(new Error('offline'));
  const ui = await show();
  const line = await ui.findByText('Daily targets did not load. Reopen Profile to try again.');
  expect(card(line)).toBeTruthy();
  expect(flat(line).color).toBe(colors.graphite);
});

it.each([
  ['none yet', { data: [], isLoading: false }, /^Keep training/],
  ['on the way', { isLoading: true }, /^Loading/],
  ['reached', { data: [{ slug: 'first', label: 'First workout', reachedAt: '2026-04-03T12:00:00Z' }], isLoading: false }, 'First workout'],
])('milestones, %s: words on a white card', async (_state, milestones, words) => {
  mockMilestones = milestones;
  const ui = await show();
  const found = ui.getAllByText(words as string | RegExp).filter((n) => !/targets/.test(String((n as { props: { children?: unknown } }).props.children)));
  expect(card(found[0])).toBeTruthy();
});

it('reads every colour from the theme', () => {
  expect(fs.readFileSync(path.join(__dirname, '..', 'ProfileScreen.tsx'), 'utf8')).not.toMatch(/#[0-9A-Fa-f]{3,8}\b(?!-)/);
});
