/**
 * RECIPE-PAGE-M on a phone, laid out by the installed React Native's own engine (testSupport/phoneScreen.ts) between the
 * phone's edges and the tab bar: a recipe with 16 ingredients and 8 steps on three phones with text at 100, 130 and 200
 * percent. Nothing is cut or passes the edge, what can be tapped is 44 high, and the answer to a press is in sight.
 */
import React from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { allAnswered } from '../../../testSupport/answers';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const LINE = { name: 'reduced sodium Worcestershire sauce with roasted garlic', amount: '1 1/2 cups', note: 'cut into 1/2-inch pieces, then drained and rinsed', size: null, grams: 1240, quantity: 1.5, unit: 'cup' };
const RAW = '1 1/2 cups reduced sodium Worcestershire sauce with roasted garlic (1240 g), cut into 1/2-inch pieces, then drained and rinsed';
const mockRecipe = { id: 'r1', title: 'Slow Cooker Butter Chicken with Basmati Rice and Green Beans', library_key: 'tgp/x', description: 'One pan.', prep_time_min: 20, cook_time_min: 175, servings: 12, tags: ['dinner'], isSaved: false,
  calories: 1511, protein: 135.9, carbs: 143.4, fat: 122.4, fiber: 110, ingredients: Array.from({ length: 16 }, (_, i) => (i < 15 ? RAW : 'a line of eighty three letters that nobody could take apart, it stands here whole now')),
  ingredient_lines: Array.from({ length: 16 }, (_, i) => (i < 15 ? LINE : { name: 'a line of eighty three letters that nobody could take apart', amount: null, note: 'it stands here whole now' })),
  instructions: Array(8).fill('Heat the oil in a large pan over medium-high heat. Cook the onion for 7 to 10 minutes.'), allergens: ['peanuts', 'tree_nuts', 'dairy', 'eggs', 'fish', 'shellfish', 'soy', 'sesame', 'gluten'],
  allergens_may_contain: ['sesame', 'gluten', 'soy'], allergens_declared: true, source_name: 'One-Pot Meals, November 2022, US Department of Veterans Affairs' };
/** The words that take the most room among the 92 recipes of the library, all in one. */
const LONGEST = { title: 'White Fish with Cucumber and Capers', description: 'Crisp under the broiler, cauliflower hidden inside.', allergens: ['peanuts', 'tree_nuts', 'dairy', 'eggs', 'fish', 'soy', 'sesame', 'gluten'], allergens_may_contain: ['peanuts', 'soy', 'sesame'] };
let mockNow: object = mockRecipe;
let mockOnList = false;
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, recipesApi: { getById: async () => ({ data: mockNow }) }, listsApi: { getOneList: async () => ({ data: { date: '2026-12-04', meals: [], recipes: mockOnList ? [{ id: 'r1', title: null, servings: 4, foods: 1, open: 1 }] : [], items: mockOnList ? [{ id: 'a', name: 'onion', quantity: 1, unit: '', size: null, grams: null, words: null, is_checked: false, meal_id: null, recipe_id: 'r1', added_at: null }] : [] } }) }, foodApi: { create: async () => ({ data: { id: 'f' } }) }, logApi: { logFood: async () => { throw new Error('down'); } } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: () => undefined }), useRoute: () => ({ params: { recipeId: 'r1' } }), useFocusEffect: () => undefined, useIsFocused: () => true }));

import RecipeDetailScreen from '../RecipeDetailScreen';

const TAB_BAR = 64;
type Size = [width: number, height: number, top: number, bottom: number, fontScale: number];
const SIZES = ([[320, 568, 20, 0], [375, 667, 20, 0], [390, 844, 47, 34]] as const).flatMap((phone) => [1, 1.3, 2].map((text): Size => [...phone, text]));
async function open([width, height, top, bottom, fontScale]: Size) {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true); // the page stands still, as after its fade
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
    <QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider></SafeAreaProvider>);
  await screen.findByTestId('recipe-foot');
  await allAnswered(client);
}
const end = (p: Placed) => p.y + p.height;
const words = (p: Placed): string => { const own = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : own(c))).join(''); return own(p.part); };
const laid = ([width, height, , bottom, fontScale]: Size) => onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height: height - TAB_BAR - bottom, fontScale });
const inside = (all: Placed[], box: Placed) => { const own = new Set<unknown>(); const walk = (p: Part) => { own.add(p); (p.children ?? []).forEach((c) => typeof c !== 'string' && walk(c)); }; walk(box.part); return all.filter((p) => own.has(p.part)); };
const byId = (all: Placed[], id: string) => all.find((p) => p.part.props.testID === id)!;
/** Words past the edge, cut or over each other, and buttons lower than a finger. */
function faults(all: Placed[], width: number) { // the green button's own label takes two lines at most, which is enough for its four words
  const texts = all.filter((p) => p.part.type === 'Text' && [...words(p)].length > 1); // an icon is one letter
  return [
    ...texts.filter((p) => p.x + p.width > width - 23.5 || p.x < 23.5).map((p) => `${words(p)} passes the edge`),
    ...texts.filter((p) => p.part.props.numberOfLines && words(p) !== 'Add to shopping list').map((p) => `${words(p)} can be cut`),
    ...all.filter((p) => p.part.props.accessibilityRole === 'button' && p.height < 43.9).map((p) => `${String(p.part.props.accessibilityLabel)} is ${p.height} high`),
    ...texts.flatMap((a, i) => texts.slice(i + 1).filter((b) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < end(b) - 1 && b.y < end(a) - 1).map((b) => `${words(a)} over ${words(b)}`)),
  ];
}

describe.each(SIZES)('%i by %i (edges %i and %i), text %f', (...size) => {
  const [width, height, , bottom, fontScale] = size;
  const floor = height - TAB_BAR - bottom;
  it('5 and 6: every number, ingredient and step stands whole, and the foot is all in sight under the page', async () => {
    await open(size);
    const all = laid(size);
    const foot = byId(all, 'recipe-foot');
    const page = inside(all, byId(all, 'recipe-page'));
    expect(faults(page, width)).toEqual([]);
    expect(faults(inside(all, foot), width)).toEqual([]);
    expect(end(foot)).toBeLessThanOrEqual(floor + 0.5);
    expect(end(byId(all, 'recipe-page'))).toBeLessThanOrEqual(foot.y + 0.5);
    // The tab bar under the foot already stands clear of the phone's edge: the foot adds no second room for it.
    expect(end(foot) - Math.max(...inside(all, foot).filter((p) => p.part.props.accessibilityRole === 'button').map(end))).toBeLessThanOrEqual(12.5);
    expect(byId(all, 'recipe-page').height).toBeGreaterThan(fontScale < 2 ? 200 : 120);
    const tops = new Set(['1,511', '136 g', '143 g', '122 g', '110 g'].map((n) => Math.round(page.find((p) => words(p) === n)!.y)));
    if (fontScale === 1 && width === 390) expect(tops.size).toBe(1);
    if (fontScale > 1 || width === 320) expect(tops.size).toBeGreaterThan(1);
  });
  it('SHOP-V1-M: "On your list" with "Take off" stands whole where the button stood, and so does what "Take off" says', async () => {
    mockOnList = true;
    await open(size);
    const top = () => byId(laid(size), 'recipe-foot').y;
    const [stood, all] = [top(), laid(size)];
    expect(faults(inside(all, byId(all, 'recipe-foot')), width)).toEqual([]);
    expect(end(byId(all, 'recipe-foot'))).toBeLessThanOrEqual(floor + 0.5);
    await fireEvent.press(screen.getByRole('button', { name: `Take off ${mockRecipe.title}` }));
    const after = laid(size);
    expect(byId(after, 'recipe-add')).toBeTruthy();
    if (fontScale < 2 && width > 320) expect(top()).toBeCloseTo(stood, 0); // nothing jumps
    expect(end(byId(after, 'taken-off'))).toBeLessThanOrEqual(top() + 0.5);
    mockOnList = false;
  });
  it('2: the servings row stands whole in the sheet, minus and plus 44 by 44 with the count between them', async () => {
    await open(size);
    await fireEvent.press(screen.getByText('Log a serving'));
    await fireEvent.press(screen.getByRole('button', { name: 'More servings' }));
    const all = onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height, fontScale });
    const row = inside(all, byId(all, 'meal-servings-row'));
    const [less, count, more] = [row.find((p) => p.part.props.accessibilityLabel === 'Fewer servings')!, row.find((p) => words(p) === '1 1/2')!, row.find((p) => p.part.props.accessibilityLabel === 'More servings')!];
    expect(faults(row, width)).toEqual([]);
    expect([less, more].every((b) => b.width >= 44 && b.height >= 44)).toBe(true);
    expect(count.x).toBeGreaterThanOrEqual(less.x + less.width);
    expect(more.x).toBeGreaterThanOrEqual(count.x + count.width);
  });
});

it.each([[320, 568, 20, 0, 1], [375, 667, 20, 0, 1], [360, 780, 28, 24, 1], [390, 844, 47, 34, 1], [412, 915, 28, 24, 1], [360, 780, 28, 24, 1.3], [390, 844, 47, 34, 1.3], [412, 915, 28, 24, 1.3]] as const)('the allergens stand in the first view at %i by %i (edges %i and %i), text %f, with the longest words of the library', async (...phone) => {
  mockNow = { ...mockRecipe, ...LONGEST };
  await open([...phone]);
  const all = laid([...phone]);
  const said = all.filter((p) => ['Contains tree nuts, dairy, eggs, fish and gluten. May contain peanuts, soy and sesame.', 'Brands differ. Read the labels before you cook.'].includes(words(p)));
  expect(said).toHaveLength(2);
  // On the smallest phone the sentence that names them; its line about brands may wait for a scroll.
  expect(Math.max(...said.slice(0, phone[0] === 320 ? 1 : 2).map(end))).toBeLessThanOrEqual(byId(all, 'recipe-foot').y);
  mockNow = mockRecipe;
});

/** The two recipes of the library whose allergens stand lowest on a phone 360 wide (the seats of #1357). */
const TUNA = { title: 'Rosemary Tuna Sandwich', description: 'Tuna salad with herbs and crunchy almonds.', servings: 2, prep_time_min: 15, cook_time_min: 0, calories: 354, protein: 27, carbs: 34, fat: 13, fiber: 6,
  allergens: ['tree_nuts', 'dairy', 'eggs', 'fish', 'gluten', 'peanuts', 'soy', 'sesame'], allergens_may_contain: ['peanuts', 'soy', 'sesame'] };
const TOAST = { title: 'Peanut Butter Apple Toast', description: 'Crisp toast, creamy peanut butter, cold apple.', servings: 1, prep_time_min: 5, cook_time_min: 0, calories: 351, protein: 16, carbs: 49, fat: 12, fiber: 7,
  allergens: ['peanuts', 'dairy', 'gluten', 'tree_nuts', 'soy', 'sesame'], allergens_may_contain: ['tree_nuts', 'soy', 'sesame'] };
describe.each([['tuna', TUNA], ['toast', TOAST]])('the lowest allergens of the library, %s', (_, recipe) => {
  afterEach(() => { mockNow = mockRecipe; });
  // [phone, whether the allergens come first]: as drawn from 780 high with text under 112 percent (360 wide: 100 percent), first on every other phone.
  it.each<[...Size, boolean]>([
    [360, 780, 33, 48, 1, false], [375, 812, 50, 34, 1.118, false], [384, 854, 33, 48, 1.1, false], [412, 780, 33, 48, 1.1, false], [360, 780, 38, 48, 1.1, true], [360, 800, 33, 48, 1.1, true],
    [360, 780, 33, 48, 1.12, true], [360, 780, 33, 48, 1.15, true], [360, 800, 33, 48, 1.15, true], [360, 779, 33, 48, 1, true], [360, 760, 33, 48, 1.1, true], [360, 740, 24, 48, 1.15, true],
    [320, 711, 28, 48, 1, true], [320, 711, 28, 48, 1.1, true], [412, 732, 24, 48, 1.15, true], [412, 860, 33, 48, 1.12, true], [412, 860, 33, 48, 1.15, true],
  ])('at %i by %i (edges %i and %i), text %f, the sentence that names them ends above the foot', async (...of) => {
    const phone = of.slice(0, 5) as Size;
    mockNow = { ...mockRecipe, ...recipe };
    await open(phone);
    const all = laid(phone);
    const said = all.find((p) => p.part.type === 'Text' && /^Contains .* May contain .*\.$/.test(words(p)))!;
    expect(end(said)).toBeLessThanOrEqual(byId(all, 'recipe-foot').y);
    expect(said.y < byId(all, 'recipe-numbers').y).toBe(of[5]);
  });
});
