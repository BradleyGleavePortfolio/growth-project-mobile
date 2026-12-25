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
import MainRecipes from '../LS1267MainRecipes';
import { patchUserCache } from '../../../lib/userCache';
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
let Page: React.ComponentType = RecipesScreen;
const page = () => <QueryClientProvider client={client}><Page /></QueryClientProvider>;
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
  Page = RecipesScreen;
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


const ASK = 'Any food allergies? Add them and those recipes stay out.';
const HIDDEN = 'Recipes that list peanuts or tree nuts are hidden.';
const SATAY = recipe('Satay noodles', ['dinner'], { allergens: ['peanuts'] });
const answer = async (...names: string[]) => {
  await fireEvent.press(button(ASK)!);
  for (const name of names) await fireEvent.press(screen.getAllByRole('button', { name }).slice(-1)[0]);
  await fireEvent.press(screen.getByRole('button', { name: 'Save restrictions' }));
};
const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 20); }); });
/** What an eater reads: the line says hidden while a row that lists it stands under it. */
const untrue = () => (screen.queryByText(HIDDEN) !== null && lines().includes('Satay noodles') ? 'the line says hidden, the recipe stands' : 'true');

describe('W1: the line about an allergy over a list that still shows such a recipe', () => {
  it('W1a: saved on the sheet, the list read after it fails', async () => {
    await open({ dietary_restrictions: [] }, 'sam', [SALMON, SATAY, ...LIBRARY]);
    mockApi.list.mockRejectedValue(new Error('timeout'));
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await answer('Nut Allergy');
    await settle();
    expect(untrue()).toBe('true');
  });
  it('W1b: saved on the sheet, the list read after it is slow', async () => {
    await open({ dietary_restrictions: [] }, 'sam', [SALMON, SATAY, ...LIBRARY]);
    mockApi.list.mockReturnValue(new Promise(() => undefined));
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await answer('Nut Allergy');
    await settle();
    expect(untrue()).toBe('true');
  });
  it('W1c: saved on another phone, back on the page, the list read fails', async () => {
    await open({ dietary_restrictions: [] }, 'sam', [SALMON, SATAY, ...LIBRARY]);
    mockApi.list.mockRejectedValue(new Error('timeout'));
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await leave(); await comeBack(); await settle();
    expect(untrue()).toBe('true');
  });
  it('W1d: opened again from the phone\'s store (a list from before the answer), the list read fails', async () => {
    client.setQueryData(['recipes'], [SALMON, SATAY, ...LIBRARY], { updatedAt: Date.now() - 3_600_000 });
    await signIn({ diet_restrictions: ['Nut Allergy'] });
    mockApi.list.mockRejectedValue(new Error('timeout'));
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await render(page()); await settle();
    expect(untrue()).toBe('true');
  });
  it('W1e: Saved, the same', async () => {
    mockApi.saved.mockResolvedValue({ data: [SATAY] });
    await open({ dietary_restrictions: [] }, 'sam', [SALMON, SATAY, ...LIBRARY]);
    await chip('Saved'); await settle();
    mockApi.saved.mockRejectedValue(new Error('timeout'));
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await answer('Nut Allergy');
    await settle();
    expect(untrue()).toBe('true');
  });
  it('W1f: the page of main, the case of W1c (is it older than this change?)', async () => {
    Page = MainRecipes;
    const old = [SALMON, SATAY, ...LIBRARY];
    await signIn({ dietary_restrictions: ['nuts'] });
    mockApi.list.mockResolvedValue({ data: old });
    await render(page()); await settle();
    mockApi.list.mockRejectedValue(new Error('timeout'));
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await act(async () => { await client.invalidateQueries({ queryKey: ['recipes'] }); }); await settle();
    const rows = (screen.getByTestId('recipes-list').props.data as Recipe[]).map((r) => r.title);
    expect([screen.queryByText(HIDDEN) !== null, rows.includes('Satay noodles')]).toEqual([true, true]);
  });
  it('W1g: the PUT was kept by the server but its answer was lost: no line that says hidden', async () => {
    await open({ dietary_restrictions: [] }, 'sam', [SALMON, SATAY, ...LIBRARY]);
    mockApi.update.mockRejectedValue(new Error('timeout'));
    await answer('Nut Allergy'); await settle();
    expect(untrue()).toBe('true');
    expect(screen.getByText("Couldn't save")).toBeTruthy();
  });
});

describe('W2: None, then a new sign-in', () => {
  const again = async (row: object) => { await screen.unmount(); client.clear(); await clearUserCache(); await open(row); };
  it('W2a: None on the sheet: what was sent comes back from the server; nobody is asked again', async () => {
    await open({ dietary_restrictions: [], dietary_pattern: null });
    await answer('None');
    const sent = mockApi.update.mock.calls[0][0].diet_restrictions;
    console.log('LS sent for None', JSON.stringify(sent));
    await again({ dietary_restrictions: sent, dietary_pattern: null });
    expect(button(ASK)).toBeNull();
  });
  it('W2b: the word Edit profile sends for None: nobody is asked again, nothing is hidden or narrowed', async () => {
    await again({ dietary_restrictions: ['None'], dietary_pattern: null }).catch(() => undefined);
    expect(button(ASK)).toBeNull();
    expect(recipesShown()).toHaveLength(1 + LIBRARY.length);
  });
});

describe('W3: Show all and an allergy', () => {
  it('W3: it lets go of the diet alone: the line stands, the reads and the profile stay as they are', async () => {
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await open({ dietary_restrictions: ['nuts', 'kosher'], dietary_pattern: 'vegetarian' });
    const reads = mockApi.list.mock.calls.length;
    await fireEvent.press(button('Vegetarian only, as on your profile. Show all')!); await settle();
    expect(screen.getByText(HIDDEN)).toBeTruthy();
    expect(recipesShown()).toHaveLength(1 + LIBRARY.length);
    expect(mockApi.list.mock.calls.length).toBe(reads);
    expect(mockApi.list.mock.calls.every((c) => c.length === 0)).toBe(true);
    expect(mockApi.update).not.toHaveBeenCalled();
  });
});

describe('more', () => {
  it('M1: a line that pork is left out over a pork recipe of the coach', async () => {
    const PORK = recipe('Pulled pork from Sam', ['dinner', 'has-pork'], { library_key: null, created_by_id: 'sam' });
    await open({ dietary_restrictions: ['halal'] }, 'sam', [PORK, ...LIBRARY]);
    await search('pork');
    expect([button('Recipes with pork are left out, as on your profile. Show all') !== null, lines()]).not.toEqual([true, ['Pulled pork from Sam']]);
  });
  it('M2: "Couldn\'t save" goes once the answer is saved on Edit profile', async () => {
    mockApi.update.mockRejectedValueOnce(new Error('offline'));
    await open({ dietary_restrictions: [] });
    await answer('Nut Allergy');
    expect(await screen.findByText("Couldn't save")).toBeTruthy();
    await leave();
    await act(async () => { await patchUserCache({ profile: { diet_restrictions: ['Nut Allergy'] } }); });
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await comeBack(); await settle();
    expect(screen.getByText(HIDDEN)).toBeTruthy();
    expect(screen.queryByText("Couldn't save")).toBeNull();
  });
  it('M3: what the sheet sends to a server that already holds words of a diet this phone does not know', async () => {
    await open({ dietary_restrictions: null, onboardingCompleted: true });
    await answer('Soy');
    console.log('LS sent over an unknown list', JSON.stringify(mockApi.update.mock.calls));
    expect(mockApi.update).toHaveBeenCalledTimes(1);
  });
  it('M4: a list with a recipe twice, an answer that is a page of text, an answer of null', async () => {
    for (const data of ['<html>', null, {}]) { mockApi.list.mockResolvedValue({ data }); await signIn(answered); await render(page()); await settle(); expect(screen.queryByText('No recipes yet') ?? screen.queryByText("Couldn't load recipes")).toBeTruthy(); await screen.unmount(); client.clear(); }
  });
  it('M5: search "egg free" on the page', async () => {
    await open({ dietary_restrictions: [] }, 'sam', [recipe('Cheese omelet', ['breakfast', 'gluten-free'], { allergens: ['eggs'], ingredients: ['3 large eggs'] }), ...LIBRARY]);
    await search('egg free');
    expect(lines()).toEqual([]);
    expect(screen.getByText('No matches')).toBeTruthy();
  });
  it('M5main: the same search on the page of main finds nothing', async () => {
    Page = MainRecipes;
    await signIn(answered);
    mockApi.list.mockResolvedValue({ data: [recipe('Cheese omelet', ['breakfast', 'gluten-free'], { allergens: ['eggs'], ingredients: ['3 large eggs'] }), ...LIBRARY] });
    await render(page()); await settle();
    await fireEvent.changeText(screen.getByPlaceholderText(/^Search recipes/), 'egg free');
    expect(screen.getByText('No matches')).toBeTruthy();
  });
  it('M6: the kitchen shows the page\'s number for halal, kosher and fish', async () => {
    for (const profile of [{ dietary_restrictions: ['halal'] }, { dietary_restrictions: ['kosher'], dietary_pattern: 'pescatarian' }]) {
      await open(profile);
      const count = recipesShown().length;
      await screen.unmount();
      await render(<QueryClientProvider client={client}><KitchenScreen /></QueryClientProvider>);
      expect(await screen.findByLabelText(`Recipes, ${count}, 1 from Sam`)).toBeTruthy();
      await screen.unmount(); client.clear();
    }
  });
  it('M7: a coach who has not declared: a recipe with peanuts in its text says "not declared", never "free of"', async () => {
    await open(answered, 'sam', [recipe('Sam satay', ['dinner'], { library_key: null, created_by_id: 'sam', allergens: [], allergens_declared: false, ingredients: ['peanut butter'] })]);
    expect(button('Sam satay, 30 min, 30 g protein, 400 kcal, Allergens not declared')).toBeTruthy();
  });
});
