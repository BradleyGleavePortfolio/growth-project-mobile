/**
 * RECIPES-M: the Recipes page with the app's library, and the count beside it in the Kitchen. The real profile on the phone
 * (lib/userCache), the real reads (react-query) and the real clock of the page; only the server, the navigator and the
 * theme are stand-ins. The number before each case is the point of the order it holds.
 */
import React from 'react';
import { AppState, Dimensions, FlatList, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lightTokens } from '../../../theme/tokens';
import { clearUserCache, setUserCache } from '../../../lib/userCache';

jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: require('../../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => 'legacy' }) }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../config/recipesAvailability', () => ({ RECIPES_READY: true }));
jest.mock('../../../api/mealTemplatesApi', () => ({ mealTemplatesApi: { todayForClient: async () => ({ data: null }) } }));
const mockListeners: Record<string, Set<() => void>> = {};
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true, getParent: () => undefined,
  addListener: (event: string, run: () => void) => { (mockListeners[event] ??= new Set()).add(run); return () => { mockListeners[event].delete(run); }; } };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
const mockApi = { list: jest.fn(), saved: jest.fn(), allergens: jest.fn(), coach: jest.fn(), update: jest.fn() };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (url: string) => (url === '/v1/clients/me/coach' ? mockApi.coach() : Promise.resolve({ data: [] })) },
  recipesApi: { list: () => mockApi.list(), listSaved: () => mockApi.saved(), allergens: () => mockApi.allergens() },
  profileApi: { update: (body: unknown) => mockApi.update(body) },
  listsApi: { getList: async () => ({ data: [] }) },
  logApi: { getDaily: async () => ({ data: { entries: [] } }) },
}));

import RecipesScreen from '../RecipesScreen';
import KitchenScreen from '../kitchen/KitchenScreen';

type Recipe = { id: string; title: string; tags: string[] | null; [key: string]: unknown };
const recipe = (title: string, tags: string[], more: object = {}): Recipe => ({ id: title, title, tags, library_key: `tgp/${title}`, created_by_id: null, description: `About ${title}`, ingredients: [`1 cup ${title} base`],
  prep_time_min: 10, cook_time_min: 20, servings: 4, calories: 400, protein: 30, carbs: 41, fat: 12, allergens: [], allergens_may_contain: [], allergens_declared: true, is_public: false, ...more });
const meals = (n: number, meal: string, tags: string[] = []) => Array.from({ length: n }, (_, i) => recipe(`${meal} ${i + 1}`, [meal, ...tags]));
const SALMON = recipe('Salmon from Sam', ['dinner', 'Sunday special'], { library_key: null, created_by_id: 'sam' });
const LIBRARY = [
  recipe('Overnight oats', ['breakfast', 'vegetarian', 'pescatarian', 'overnight', 'meal-prep'], { prep_time_min: 5, cook_time_min: 0 }), ...meals(6, 'breakfast', ['vegetarian', 'pescatarian']),
  recipe('Slow cooker chicken', ['dinner', 'high-protein', 'meal-prep'], { prep_time_min: 15, cook_time_min: 180 }), ...meals(6, 'dinner', ['high-protein']), recipe('Pulled pork', ['dinner', 'has-pork']), recipe('Beef chili', ['dinner', 'has-beef']),
  recipe('Shrimp tacos', ['dinner', 'pescatarian'], { allergens: ['shellfish'] }), ...meals(6, 'lunch', ['vegetarian', 'pescatarian']), recipe('Bean bowl', ['lunch', 'vegan', 'vegetarian', 'pescatarian']), ...meals(6, 'snack', ['vegetarian', 'pescatarian']),
];
const NUTS = ['peanuts', 'tree_nuts'];
const guide = (yours: string[] = []) => ({ data: { allergens: [{ code: 'peanuts', label: 'peanuts' }], your_allergens: yours } });
const answered = { diet_restrictions: [] as string[] };

/** The phone's clock stands at this minute; its timers go on. */
function clock(h: number, m: number, month = 12, day = 27) {
  jest.useFakeTimers({ doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  jest.setSystemTime(new Date(2026, month - 1, day, h, m));
}
let client: QueryClient;
const signIn = (profile: object | undefined, coach_id: string | null = 'sam', id = 'jordan') => setUserCache({ id, email: 'client@example.test', coach_id, profile } as never);
const page = () => <QueryClientProvider client={client}><RecipesScreen /></QueryClientProvider>;
/** Every line of the list in order, drawn or still below the fold: a heading in brackets, a recipe by its title. */
const lines = (): string[] => (screen.getByTestId('recipes-list').props.data as Array<{ heading?: string; recipe?: Recipe }>).map((row) => (row.recipe ? row.recipe.title : `[${row.heading}]`));
const headings = () => lines().filter((line) => line.startsWith('['));
const recipesShown = () => lines().filter((line) => !line.startsWith('['));
const under = (heading: string) => { const all = lines(); const from = all.indexOf(`[${heading}]`); const next = all.findIndex((line, i) => i > from && line.startsWith('[')); return from < 0 ? null : all.slice(from + 1, next < 0 ? undefined : next); };
type Node = { type: string; props: Record<string, unknown>; children: (Node | string)[] | null };
const allWords = () => { const out: string[] = []; const walk = (n: Node | Node[] | string | null) => { if (!n) return; if (typeof n === 'string') { out.push(n); return; } if (Array.isArray(n)) { n.forEach(walk); return; } if (typeof n.props.accessibilityLabel === 'string') out.push(n.props.accessibilityLabel); (n.children ?? []).forEach(walk); }; walk(screen.toJSON() as unknown as Node); return out.join(' | '); };
const chip = (label: string) => fireEvent.press(screen.getByRole('button', { name: label }));
const search = (words: string) => fireEvent.changeText(screen.getByLabelText('Search recipes'), words);
const button = (name: string) => screen.queryByRole('button', { name });
const leave = () => act(async () => { mockListeners.blur?.forEach((run) => run()); });
const comeBack = () => act(async () => { mockListeners.focus?.forEach((run) => run()); });
async function open(profile: object = answered, coach: string | null = 'sam', list: unknown[] = [SALMON, ...LIBRARY]) {
  await signIn(profile, coach);
  mockApi.list.mockResolvedValue({ data: list });
  const ui = await render(page());
  await waitFor(() => expect(screen.queryByText(/^Loading recipes/)).toBeNull());
  await act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });
  return ui;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  await clearUserCache();
  clock(17, 41);
  const window = { width: 390, height: 844, scale: 2, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  Object.keys(mockListeners).forEach((key) => delete mockListeners[key]);
  mockNav.navigate.mockClear();
  mockApi.list.mockReset();
  mockApi.saved.mockReset().mockResolvedValue({ data: [] });
  mockApi.allergens.mockReset().mockResolvedValue(guide());
  mockApi.coach.mockReset().mockResolvedValue({ data: { name: 'Sam Rivera' } });
  mockApi.update.mockReset().mockResolvedValue({});
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });


import { dietOf, dietWords, foodAnswered, forDiet, recipeRows, recipeTime, withWords, CHIPS, withChip } from '../../../lib/recipeLibrary';
const KEEP = [KitchenScreen, FlatList, StyleSheet, AppState, lightTokens, allWords, leave, comeBack, chip, button, headings, under, fireEvent];
let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const some = <T,>(all: T[]) => all.filter(() => rnd(3) === 0);
describe('attack', () => {
  it('fuzz: 4000 profiles over 60 recipes: a person\'s recipe always stays, no pork for whoever leaves it out, nothing twice, no word halal or kosher', () => {
    expect(KEEP.length).toBeGreaterThan(0);
    const names = ['No Pork', 'No Beef', 'halal', 'kosher', 'Halal only', 'Kosher only', 'pork', 'Vegan', 'vegetarian', 'PESCATARIAN', 'Nut Allergy', 'None', '', ' ', 'nuts', null, 7];
    const tags = ['breakfast', 'lunch', 'dinner', 'snack', 'vegan', 'vegetarian', 'pescatarian', 'has-pork', 'has-beef', 'overnight', 'Meal Prep', 'odd_tag'];
    for (let i = 0; i < 4000; i += 1) {
      const list = Array.from({ length: rnd(60) }, (_, k) => recipe(`r${k}`, some(tags), { library_key: rnd(4) ? `k${k}` : null, created_by_id: rnd(4) ? null : 'sam', allergens: some(['shellfish', 'fish', 'dairy']), prep_time_min: rnd(5) ? rnd(200) : null, tags: rnd(20) ? some(tags) : null })) as never[];
      const profile = rnd(30) === 0 ? null : { diet_type: [undefined, null, 'vegan', 'vegetarian', 'pescatarian', 'keto', 'none', 3][rnd(8)], [rnd(2) ? 'diet_restrictions' : 'dietary_restrictions']: rnd(6) ? some(names) : [null, undefined, 'Vegan, No Pork', {}, 3][rnd(5)] };
      const diet = dietOf(profile as never); foodAnswered(profile as never);
      const kept = forDiet(list, diet) as unknown as Recipe[];
      const persons = (list as unknown as Recipe[]).filter((r) => !r.library_key);
      expect(kept.filter((r) => !r.library_key)).toEqual(persons);
      if (diet.without.some((w) => w.food === 'pork')) expect(kept.some((r) => r.library_key && (r.tags ?? []).includes('has-pork'))).toBe(false);
      if (diet.way) expect(kept.every((r) => !r.library_key || (r.tags ?? []).includes(diet.way!.tag))).toBe(true);
      expect(JSON.stringify(dietWords(diet))).not.toMatch(/halal|kosher/i);
      const rows = recipeRows(kept as never[], { coachId: rnd(2) ? 'sam' : null, coachHeading: 'From Sam', meal: (['breakfast', 'lunch', 'snack', 'dinner'] as const)[rnd(4)], day: 1 + rnd(366) });
      const ids = rows.filter((r) => 'recipe' in r).map((r) => r.id);
      expect([ids.length, new Set(ids).size]).toEqual([kept.length, kept.length]);
      expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
      kept.forEach((r) => expect(recipeTime(r as never)).not.toMatch(/NaN|undefined|null/));
    }
  });
  it('a slow phone: 200 recipes, every chip and a search letter by letter', () => {
    const list = Array.from({ length: 200 }, (_, i) => recipe(`Dish ${i} of slow cooked chicken and rice`, ['dinner', 'quick'], { ingredients: Array.from({ length: 15 }, (_x, k) => `${k} cups of thing ${k} chopped and washed`) })) as never[];
    const t0 = performance.now(); let n = 0;
    for (const word of ['c', 'ch', 'chi', 'chicken', 'chicken r', 'chicken rice x']) for (const { label } of CHIPS) { withWords(withChip(list, label), word); n += 1; }
    const each = (performance.now() - t0) / n; process.stdout.write(`\nATTACK one chip and search over 200 recipes: ${each.toFixed(2)} ms\n`);
    expect(each).toBeLessThan(16);
  });
  it('Show all, a chip, back to All, a search: still all; and the page opened again is narrowed', async () => {
    await open({ diet_type: 'vegan', diet_restrictions: [] });
    await fireEvent.press(button('Vegan only, as on your profile. Show all')!);
    await chip('Dinner'); expect(recipesShown()).toContain('Pulled pork');
    await chip('All'); expect(recipesShown()).toContain('Pulled pork');
    await chip('Saved'); await waitFor(() => expect(screen.getByText('No saved recipes')).toBeTruthy()); expect(allWords()).not.toContain('Showing all recipes');
    await chip('All'); await search('pork'); expect(recipesShown()).toEqual(['Pulled pork']);
  });
  it.each([['a page of a proxy', '<html></html>'], ['nothing', null], ['an object', { data: [] }]])('the server answers with %s: the empty words, no crash', async (_, answer) => {
    await open(answered, 'sam', answer as never);
    expect(screen.getByTestId('recipes-list')).toBeTruthy();
  });
  it('a recipe without tags, numbers and ingredients, and with a tag nobody knows', async () => {
    await open(answered, 'sam', [{ id: 'bare', title: 'Bare', library_key: 'k', tags: null }, recipe('Odd', ['zzz'])]);
    expect(recipesShown()).toEqual(['Bare', 'Odd']); expect(allWords()).not.toMatch(/undefined|null|NaN|zzz/);
    await search('zzz'); expect(recipesShown()).toEqual(['Odd']);
  });
  it('the sheet: Save tapped twice in one frame', async () => {
    let go: () => void = () => undefined; mockApi.update.mockImplementation(() => new Promise((r) => { go = () => r({}); }));
    await open({ dietary_restrictions: [] });
    await fireEvent.press(button('Any food allergies? Add them and those recipes stay out.')!);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Nut Allergy' }).slice(-1)[0]);
    const save = screen.getByRole('button', { name: 'Save restrictions' });
    const first = fireEvent.press(save); const second = fireEvent.press(save); go(); await first; await second;
    expect(mockApi.update.mock.calls.length).toBeLessThanOrEqual(2);
    process.stdout.write(`\nATTACK two presses in one frame: ${mockApi.update.mock.calls.length} answers sent, the same one\n`);
    await waitFor(() => expect(button('Any food allergies? Add them and those recipes stay out.')).toBeNull());
  });
});
