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

const TAB_BAR = 64;
type Size = [width: number, height: number, top: number, bottom: number, fontScale: number];
const PHONES = [[320, 568, 20, 0], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
const SIZES = PHONES.flatMap((phone) => [1, 1.3, 2].map((text): Size => [...phone, text]));
const LONG = 'Slow Cooker Butter Chicken with Basmati Rice and Green Beans'; // 60 letters
const recipe = (title: string, tags: string[], more: object = {}) => ({ id: title, title, tags, library_key: `tgp/${title}`, created_by_id: null, ingredients: [], prep_time_min: 15, cook_time_min: 180, servings: 4, calories: 1511, protein: 136, carbs: 143.4, fat: 122.4,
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

describe.each(SIZES)('%i by %i (edges %i and %i), text %f', (...size) => {
  const [width, height, , bottom, fontScale] = size;
  const floor = height - TAB_BAR - bottom;

  it('1 and 3: headings and rows, a title of 60 letters and nine allergens', async () => {
    await open(size, { diet_restrictions: [] });
    const all = laid(size);
    expect(faults(all, width)).toEqual([]);
    const row = inside(all, button(all, new RegExp(`^${LONG}`)));
    const title = row.find((p) => words(p) === LONG)!;
    expect(title.width).toBeGreaterThan(120);
    if (fontScale === 1) { // the kcal stand at the right edge, beside the title
      const kcal = row.find((p) => words(p) === '1,511')!;
      expect(kcal.x + kcal.width).toBeCloseTo(width - 24, 0);
      expect(kcal.y).toBeLessThan(title.y + 26);
    }
  });
  it('2: the chips stand whole on their line, over the list', async () => {
    await open(size, { diet_restrictions: [] });
    const all = laid(size);
    for (const name of ['All', 'Saved', 'Breakfast', 'No gluten listed']) {
      const chip = button(all, name), label = inside(all, chip).find((p) => p.part.type === 'Text')!;
      expect([label.y >= chip.y - 0.5, end(label) <= end(chip) + 0.5, end(chip) <= all.find((p) => p.part.props.testID === 'recipes-list')!.y]).toEqual([true, true, true]);
    }
  });
  it('5 and 6: the longest lines over the list stand whole, one under the other, and Show all answers in sight', async () => {
    await open(size, { diet_restrictions: ['No Beef', 'kosher'] }, LIST, ['peanuts', 'tree_nuts', 'dairy', 'eggs', 'fish', 'shellfish', 'soy', 'sesame', 'gluten']);
    expect(faults(laid(size), width)).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: /left out, as on your profile. Show all$/ }));
    const all = laid(size);
    expect(faults(all, width)).toEqual([]);
    if (width >= 375 && fontScale < 2) expect(end(button(all, /^Showing all recipes\./))).toBeLessThanOrEqual(floor);
  });
  it('5: a line of the diet that is one line of words is still as high as a finger, before and after the tap', async () => {
    await open(size, { diet_type: 'vegan', diet_restrictions: [] });
    expect(faults(laid(size), width)).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Vegan only, as on your profile. Show all' }));
    expect(faults(laid(size), width)).toEqual([]);
  });
  it('6: the question about allergies is one button, whole and in sight', async () => {
    await open(size, {});
    const all = laid(size);
    expect(faults(all, width)).toEqual([]);
    if (width >= 375 && fontScale < 2) expect(end(button(all, /^Any food allergies/))).toBeLessThanOrEqual(floor);
  });
  it('8: nothing fits: the reason and the way out are in sight', async () => {
    await open(size, { diet_type: 'vegan', diet_restrictions: [] });
    await fireEvent.press(screen.getByRole('button', { name: 'High protein' }));
    const all = laid(size);
    expect(faults(all, width)).toEqual([]);
    if (width >= 375 && fontScale < 2) expect(end(button(all, 'Show all'))).toBeLessThanOrEqual(floor);
  });
  it('RECIPE-LIST-M: nothing found: the reason and Show all are in sight, and Clear search is a finger wide beside the words', async () => {
    await open(size, { diet_restrictions: [] });
    await fireEvent.changeText(screen.getByLabelText('Search recipes'), 'zzz');
    const all = laid(size);
    expect(faults(all, width)).toEqual([]);
    if (width >= 375 && fontScale < 2) expect(end(button(all, 'Show all'))).toBeLessThanOrEqual(floor);
    const clear = button(all, 'Clear search'), field = all.find((p) => p.part.props.accessibilityLabel === 'Search recipes')!;
    expect([clear.width, clear.height]).toEqual([44, 44]);
    expect([field.x + field.width <= clear.x + 0.5, clear.x + clear.width <= width]).toEqual([true, true]);
  });
  it('RECIPE-LIST-M: "Per serving" stands at the right edge, on the line of the first heading while both fit', async () => {
    await open(size, { diet_restrictions: [] });
    const all = laid(size);
    const heading = all.find((p) => words(p) === 'From Sam')!, per = all.find((p) => words(p) === 'Per serving')!;
    expect(per.x + per.width).toBeCloseTo(width - 24, 0);
    if (fontScale < 2) expect(Math.abs(end(per) - end(heading))).toBeLessThanOrEqual(1);
  });
});

/** One of the library's widest rows, "Turkey Sweet Potato Skillet": its three numbers stay on one line at 360 wide. */
it.each([[360, 780, 28, 24, 1], [390, 844, 47, 34, 1], [412, 915, 28, 24, 1]] as const)('RECIPE-LIST-M: protein, carbs and fat stand on one line at %i by %i', async (...phone) => {
  await open([...phone], { diet_restrictions: [] }, [recipe('Turkey Sweet Potato Skillet', ['dinner'], { calories: 511, protein: 35.9, carbs: 43.4, fat: 22.4, allergens: ['dairy'] })]);
  const all = laid([...phone]);
  const three = ['36 g protein', '43 g carbs', '22 g fat'].map((grams) => all.find((p) => p.part.type === 'Text' && words(p).replace(/\u00a0/g, ' ') === grams)!);
  expect(new Set(three.map((p) => p.y)).size).toBe(1);
  expect(three.map((p) => p.height < 21)).toEqual([true, true, true]);
});
