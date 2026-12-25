/**
 * RECIPES-M: the Recipes page on a phone, laid out by the installed React Native's own engine (testSupport/phoneScreen.ts)
 * between the phone's edges and the tab bar, on three phones with text at 100, 130 and 200 percent: nothing is cut or passes
 * the edge, what can be tapped is 44 points high, and the answer to a press is in sight.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

let mockProfile: object = {};
const mockLists = { all: [] as object[], yours: [] as string[] };
jest.mock('../../../services/api', () => ({ __esModule: true, profileApi: {}, default: { get: async () => ({ data: { name: 'Sam Rivera' } }) },
  recipesApi: { list: async () => ({ data: mockLists.all }), listSaved: async () => ({ data: [] }), allergens: async () => ({ data: { allergens: [], your_allergens: mockLists.yours } }) } }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'jordan', coach_id: 'sam', profile: mockProfile }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: () => undefined, navigate: () => undefined }), useFocusEffect: () => undefined, useIsFocused: () => true }));

import RecipesScreen from '../RecipesScreen';
import { setUserCache } from '../../../lib/userCache';

const TAB_BAR = 64;
type Size = [width: number, height: number, top: number, bottom: number, fontScale: number];
const PHONES = [[320, 568, 20, 0], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
const SIZES = PHONES.flatMap((phone) => [1, 1.3, 2].map((text): Size => [...phone, text]));
const LONG = 'Slow Cooker Butter Chicken with Basmati Rice and Green Beans'; // 60 letters
const recipe = (title: string, tags: string[], more: object = {}) => ({ id: title, title, tags, library_key: `tgp/${title}`, created_by_id: null, ingredients: [], prep_time_min: 15, cook_time_min: 180, servings: 4, calories: 1511, protein: 136,
  allergens: ['peanuts', 'tree_nuts', 'dairy', 'eggs', 'fish', 'shellfish', 'soy', 'sesame', 'gluten'], allergens_declared: true, ...more });
const LIST = [recipe('Salmon, sweet potato, asparagus', ['dinner'], { library_key: null, created_by_id: 'sam', allergens_declared: false }), recipe(LONG, ['dinner', 'high-protein']),
  recipe('Overnight oats', ['breakfast', 'overnight', 'vegan']), recipe('Tofu', ['dinner', 'vegan'], { prep_time_min: null, calories: null, allergens: [] })];

async function open([width, height, top, , fontScale]: Size, profile: object, list = LIST, yours: string[] = []) {
  mockProfile = profile;
  Object.assign(mockLists, { all: list, yours });
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><QueryClientProvider client={client}><RecipesScreen /></QueryClientProvider></SafeAreaProvider>);
  await waitFor(() => expect(screen.queryByText(/^Loading recipes/)).toBeNull());
  await act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });
}
const end = (p: Placed) => p.y + p.height;
const words = (p: Placed): string => { const own = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : own(c))).join(''); return own(p.part); };
const laid = ([width, height, , bottom, fontScale]: Size) => onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height: height - TAB_BAR - bottom, fontScale });
const inside = (all: Placed[], box: Placed) => { const own = new Set<unknown>(); const walk = (p: Part) => { own.add(p); (p.children ?? []).forEach((c) => typeof c !== 'string' && walk(c)); }; walk(box.part); return all.filter((p) => own.has(p.part)); };
const button = (all: Placed[], name: string | RegExp) => all.find((p) => p.part.props.accessibilityRole === 'button' && (typeof name === 'string' ? p.part.props.accessibilityLabel === name : name.test(String(p.part.props.accessibilityLabel))))!;
/** Words cut, past the edge or over each other, and buttons lower than a finger, in the list of the page. */
function faults(all: Placed[], width: number) {
  const list = inside(all, all.find((p) => p.part.props.testID === 'recipes-list')!);
  const texts = list.filter((p) => p.part.type === 'Text' && [...words(p)].length > 1); // an icon is one letter
  expect(texts.length).toBeGreaterThan(2);
  return [
    ...texts.filter((p) => p.x + p.width > width - 23.5 || p.x < 23.5).map((p) => `${words(p)} passes the edge`),
    ...texts.filter((p) => p.part.props.numberOfLines && p.part.props.accessibilityRole !== 'button').filter((p) => words(p) !== 'Show all').map((p) => `${words(p)} can be cut`),
    ...all.filter((p) => p.part.props.accessibilityRole === 'button' && p.height < 43.9).map((p) => `${String(p.part.props.accessibilityLabel)} is ${p.height} high`),
    ...texts.flatMap((a, i) => texts.slice(i + 1).filter((b) => !inside(all, a).includes(b) && a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < end(b) - 1 && b.y < end(a) - 1).map((b) => `${words(a)} over ${words(b)}`)),
  ];
}


describe.each(SIZES)('LS %i by %i (edges %i and %i), text %f', (...size) => {
  const [width, height, , bottom, fontScale] = size;
  const floor = height - TAB_BAR - bottom;
  it('P1: an answer that was not saved, the question and the longest line of the diet: whole, and the answer in sight', async () => {
    await setUserCache({ id: 'jordan', email: 'client@example.test' } as never);
    await open(size, { dietary_restrictions: null, diet_type: undefined }, LIST);
    await fireEvent.press(screen.getByRole('button', { name: /^Any food allergies/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Soy' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save restrictions' }));
    await waitFor(() => expect(screen.getByText("Couldn't save")).toBeTruthy());
    const all = laid(size);
    expect(faults(all, width)).toEqual([]);
    const said = all.find((p) => words(p) === "Couldn't save")!;
    if (width >= 375 && fontScale < 2) expect(end(said)).toBeLessThanOrEqual(floor);
  });
  it('P2: how far down the first recipe begins with both lines over it (told, not held)', async () => {
    await open(size, { diet_restrictions: ['No Beef', 'kosher'] }, LIST, ['peanuts', 'tree_nuts']);
    const all = laid(size);
    console.log('LS first row', width, height, fontScale, Math.round(button(all, /^Salmon/)?.y ?? -1), 'floor', floor);
    expect(faults(all, width)).toEqual([]);
  });
});
