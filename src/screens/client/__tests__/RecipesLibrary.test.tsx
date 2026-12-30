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
import { drawn } from '../../../testSupport/answers';
import { lightTokens } from '../../../theme/tokens';
import { clearUserCache, patchUserCache, setUserCache } from '../../../lib/userCache';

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
const mockApi = { list: jest.fn(), saved: jest.fn(), allergens: jest.fn(), coach: jest.fn(), update: jest.fn(), me: jest.fn() };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (url: string) => (url === '/v1/clients/me/coach' ? mockApi.coach() : Promise.resolve({ data: [] })) },
  recipesApi: { list: () => mockApi.list(), listSaved: () => mockApi.saved(), allergens: () => mockApi.allergens() },
  profileApi: { update: (body: unknown) => mockApi.update(body) },
  authApi: { me: () => mockApi.me() },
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
/** GET /auth/me: what the server holds for this client. */
const row = (saved: string[], id = 'jordan') => ({ data: { id, profile: { dietary_restrictions: saved } } });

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
  await drawn(client);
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
  mockApi.me.mockReset().mockResolvedValue(row([]));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

describe('1 and 2: rows and chips', () => {
  it('1: a row opens its recipe by its id alone, and says its four numbers, no description and no tag', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Salmon from Sam, 30 min, 400 kcal, 30 g protein, 41 g carbs, 12 g fat, Lists none of the 9 common allergens.' }));
    expect(mockNav.navigate.mock.calls).toEqual([['RecipeDetail', { recipeId: 'Salmon from Sam' }]]);
    expect(allWords()).not.toMatch(/About|servings/);
  });
  it.each([['No dairy listed', 'dairy-free'], ['No gluten listed', 'gluten-free']])('RECIPES-READY-M: "%s" leaves out a recipe of the coach whose list says nothing, whatever its tag', async (name, tag) => {
    const sams = (title: string, more: object) => recipe(title, ['dinner', tag], { library_key: null, created_by_id: 'sam', ...more });
    await open(answered, 'sam', [sams('Says none', {}), sams('Says nothing', { allergens_declared: false }), recipe('Of the app', ['dinner', tag])]);
    expect(recipesShown()).toEqual(['Says none', 'Says nothing', 'Of the app']);
    await chip(name);
    expect(recipesShown()).toEqual(['Says none', 'Of the app']);
    await chip('All');
    await search(name);
    expect(recipesShown()).toEqual(['Says none', 'Of the app']);
  });
  it('2: the chips stand in their order, one is chosen and filled forest, and no raw tag is seen', async () => {
    await open();
    const names = ['All', 'Saved', 'Breakfast', 'Lunch', 'Dinner', 'Snacks', 'High protein', 'Low carb', 'Quick', 'Cook ahead', 'Vegetarian', 'Vegan', 'No dairy listed', 'No gluten listed'];
    const chips = screen.getAllByRole('button').filter((b) => names.includes(String(b.props.accessibilityLabel)));
    expect(chips.map((b) => b.props.accessibilityLabel)).toEqual(names);
    const chosen = () => names.filter((name) => button(name)!.props.accessibilityState.selected);
    expect(chosen()).toEqual(['All']);
    await chip('Cook ahead');
    expect(chosen()).toEqual(['Cook ahead']);
    expect(StyleSheet.flatten(button('Cook ahead')!.props.style)).toMatchObject({ backgroundColor: lightTokens.accent, borderColor: lightTokens.accent, minHeight: 44 });
    expect(StyleSheet.flatten(screen.getByText('Cook ahead').props.style).color).toBe(lightTokens.textOnAccent);
    expect(StyleSheet.flatten(button('All')!.props.style).backgroundColor).not.toBe(lightTokens.accent);
    expect(lines()).toEqual(['Overnight oats', 'Slow cooker chicken']);
    expect(allWords()).not.toMatch(/meal-prep|high-protein|has-pork|overnight\b|Sunday special/);
  });
});

describe('3: All, without a search', () => {
  it.each<[number, number, string, string]>([[10, 29, 'For breakfast', 'breakfast'], [10, 30, 'For lunch', 'lunch'], [14, 59, 'For lunch', 'lunch'], [16, 59, 'For a snack', 'snack'], [17, 0, 'For dinner', 'dinner'], [20, 59, 'For dinner', 'dinner'], [23, 0, 'For a snack', 'snack'], [0, 0, 'For breakfast', 'breakfast']])('3: at %i:%i the second part is "%s"', async (h, m, heading, meal) => {
    clock(h, m);
    await open();
    expect(headings()).toEqual(['[From Sam]', `[${heading}]`, '[More recipes]']);
    expect(under('From Sam')).toEqual(['Salmon from Sam']);
    const five = under(heading)!;
    expect(five).toHaveLength(5);
    expect(five.every((title) => LIBRARY.find((r) => r.title === title)!.tags!.includes(meal))).toBe(true);
    expect(five).not.toContain('Overnight oats');
    expect(five).not.toContain('Slow cooker chicken');
    expect(under('More recipes')).toEqual(LIBRARY.map((r) => r.title).filter((title) => !five.includes(title)));
  });
  it('3: headings are headers for VoiceOver, and the title of the page is one', async () => {
    await open();
    for (const name of ['Recipes', 'From Sam', 'For dinner']) expect(screen.getByRole('header', { name })).toBeTruthy();
  });
  it('3: no coach: no part for one and no read of one; a coach whose name does not come is "your coach"', async () => {
    await open(answered, null);
    expect(headings()).toEqual(['[For dinner]', '[More recipes]']);
    expect(under('More recipes')).toContain('Salmon from Sam');
    expect(mockApi.coach).not.toHaveBeenCalled();
    await screen.unmount();
    mockApi.coach.mockRejectedValue(new Error('offline'));
    await open();
    expect(headings()[0]).toBe('[From your coach]');
  });
  it('3: the hour is read on coming back, not while the page stands', async () => {
    clock(10, 29);
    await open();
    expect(under('For breakfast')).toHaveLength(5);
    clock(10, 30);
    await search('zzz');
    await search('');
    expect(headings()[1]).toBe('[For breakfast]');
    await leave();
    await comeBack();
    expect(headings()[1]).toBe('[For lunch]');
  });
  it('3: the app itself comes back after midnight on the first of January: the meal and the day are new', async () => {
    const active = jest.spyOn(AppState, 'addEventListener');
    clock(23, 59, 12, 31);
    await open();
    expect(headings()[1]).toBe('[For a snack]');
    jest.setSystemTime(new Date(2027, 0, 1, 0, 1));
    await act(async () => { active.mock.calls.filter(([event]) => event === 'change').forEach(([, run]) => (run as (state: string) => void)('active')); });
    // Day 1, six that fit (the oats of the night do not): from the second, one apart.
    expect(under('For breakfast')).toEqual(['breakfast 2', 'breakfast 3', 'breakfast 4', 'breakfast 5', 'breakfast 6']);
  });
});

describe('4: any other chip, or a search', () => {
  it('4: one plain list, the words in title, tags and ingredients, and each change starts at the top', async () => {
    const top = jest.spyOn(FlatList.prototype, 'scrollToOffset');
    await open();
    top.mockClear();
    await chip('Lunch');
    expect(lines()).toEqual([1, 2, 3, 4, 5, 6].map((i) => `lunch ${i}`).concat('Bean bowl'));
    expect(top).toHaveBeenLastCalledWith({ offset: 0, animated: false });
    await search('  BEAN ');
    expect(lines()).toEqual(['Bean bowl']);
    expect(top).toHaveBeenCalledTimes(2);
    await chip('All');
    expect(lines()).toEqual(['Bean bowl']);
    await search('tacos cup');
    expect(lines()).toEqual(['Shrimp tacos']);
    expect(headings()).toEqual([]);
  });
  it.each(['(', 'x'.repeat(200)])('4: a search of "%s" finds nothing and says so', async (words) => {
    await open();
    await search(words);
    expect(screen.getByText('No matches')).toBeTruthy();
    expect(screen.getByText('Try a different search or filter.')).toBeTruthy();
  });
  it('8: "No matches" has a way out: Show all empties the search and goes back to All', async () => {
    await open();
    await chip('High protein');
    await search('zzz');
    expect(screen.getByText('No matches')).toBeTruthy();
    await fireEvent.press(button('Show all')!);
    expect(screen.getByLabelText('Search recipes').props.value).toBe('');
    expect(button('All')!.props.accessibilityState.selected).toBe(true);
    expect(headings()).toEqual(['[From Sam]', '[For dinner]', '[More recipes]']);
    expect(button('Show all')).toBeNull();
  });
  it.each<[string, object, string, (() => Promise<unknown>) | null]>([
    ['vegan, as on the profile', { diet_type: 'vegan', ...answered }, 'Vegan only, as on your profile. Show all', null],
    ['vegan, let go of on this page', { diet_type: 'vegan', ...answered }, 'Showing all recipes. Vegan only', () => fireEvent.press(button('Vegan only, as on your profile. Show all')!)],
    ['no pork', { diet_restrictions: ['No Pork'] }, 'Recipes with pork are left out, as on your profile. Show all', null],
  ])('RECIPES-READY-M: nothing found with a diet on the profile (%s): one "Show all", and the line of the diet is back with the list', async (_, profile, line, before) => {
    await open(profile);
    await before?.();
    expect(button(line)).toBeTruthy();
    await search('zzz');
    expect(screen.getByText('No matches')).toBeTruthy();
    expect(screen.getAllByRole('button').filter((b) => /Show all$/.test(String(b.props.accessibilityLabel)))).toHaveLength(1);
    expect(allWords()).not.toMatch(/as on your profile|Showing all recipes/);
    await fireEvent.press(button('Show all')!);
    expect([screen.getByLabelText('Search recipes').props.value, !!button(line)]).toEqual(['', true]); // the diet as it was
  });
  it('8: without a single recipe there is nothing to show, so no button says so', async () => {
    await open(answered, 'sam', []);
    await search('zzz');
    expect([!!screen.queryByText('No recipes yet'), !!screen.queryByText('No matches'), !!button('Show all')]).toEqual([true, false, false]);
  });
  it('4: Clear search empties the field and brings the list back; without words there is no such button', async () => {
    await open();
    expect(button('Clear search')).toBeNull();
    await search('bean');
    await fireEvent.press(button('Clear search')!);
    expect(screen.getByLabelText('Search recipes').props.value).toBe('');
    expect(headings()).toHaveLength(3);
    expect(button('Clear search')).toBeNull();
  });
});

describe('RECIPE-LIST-M: "Per serving" is said once, over the first numbers', () => {
  const said = () => screen.queryAllByText('Per serving').length;
  it('beside the first heading, over a plain list, on Saved, and never where no numbers stand', async () => {
    mockApi.saved.mockResolvedValue({ data: [SALMON] });
    await open();
    expect([headings().length, said()]).toEqual([3, 1]);
    await chip('Lunch');
    expect([headings().length, said()]).toEqual([0, 1]);
    await chip('Saved');
    await waitFor(() => expect(lines()).toEqual(['Salmon from Sam']));
    expect(said()).toBe(1);
    await search('zzz');
    expect(said()).toBe(0);
  });
  it('not while the list is read, nor when the read failed', async () => {
    await signIn(answered);
    let fail: (error: Error) => void = () => undefined;
    mockApi.list.mockReturnValue(new Promise((_, no) => { fail = no; }));
    await render(page());
    expect([screen.getByText(/^Loading recipes/) !== null, said()]).toEqual([true, 0]);
    await act(async () => fail(new Error('offline')));
    expect(await screen.findByText("Couldn't load recipes")).toBeTruthy();
    expect(said()).toBe(0);
  });
});

describe('5: the diet', () => {
  const ONLY = 'Vegetarian only, as on your profile. Show all';
  const LET_GO = 'Showing all recipes. Vegetarian only';

  it('5: a vegetarian sees vegetarian recipes and what the coach chose; one line says it, lets go and takes it back', async () => {
    await open({ diet_type: 'vegetarian', ...answered });
    expect(button(ONLY)).toBeTruthy();
    expect(recipesShown()).toEqual(expect.arrayContaining(['Salmon from Sam', 'Bean bowl', 'Overnight oats']));
    expect(recipesShown()).toHaveLength(1 + LIBRARY.filter((r) => r.tags!.includes('vegetarian')).length);
    expect(under('For dinner')).toBeNull();
    await fireEvent.press(button(ONLY)!);
    expect(recipesShown()).toHaveLength(1 + LIBRARY.length);
    expect(button(ONLY)).toBeNull();
    // It holds over another chip, a search, a recipe and back.
    await chip('Dinner');
    expect(lines()).toContain('Pulled pork');
    await leave();
    await comeBack();
    await chip('All');
    expect(recipesShown()).toHaveLength(1 + LIBRARY.length);
    await fireEvent.press(button(LET_GO)!);
    expect(button(ONLY)).toBeTruthy();
    expect(recipesShown()).not.toContain('Pulled pork');
  });
  it('5: "Show all" is not kept: the page opened again is narrowed again', async () => {
    await open({ diet_type: 'vegetarian', ...answered });
    await fireEvent.press(button(ONLY)!);
    await screen.unmount();
    await open({ diet_type: 'vegetarian', ...answered });
    expect(button(ONLY)).toBeTruthy();
  });
  it.each<[string, object, string, string, string[]]>([
    ['halal, from sign-up', { dietary_restrictions: ['halal'], dietary_pattern: 'none' }, 'Recipes with pork are left out, as on your profile. Show all', 'Showing all recipes. Leave out pork', ['Pulled pork']],
    ['kosher, from sign-up', { dietary_restrictions: ['kosher'] }, 'Recipes with pork, shellfish, or meat with dairy are left out, as on your profile. Show all', 'Showing all recipes. Leave out pork, shellfish, and meat with dairy', ['Pulled pork', 'Shrimp tacos']],
    ['No Beef and No Pork', { diet_restrictions: ['No Beef', 'No Pork'] }, 'Recipes with pork or beef are left out, as on your profile. Show all', 'Showing all recipes. Leave out pork and beef', ['Pulled pork', 'Beef chili']],
  ])('5: %s', async (_, profile, line, undo, gone) => {
    await open(profile);
    expect(LIBRARY.map((r) => r.title).filter((title) => !recipesShown().includes(title))).toEqual(gone);
    expect(allWords()).not.toMatch(/halal|kosher/i);
    await fireEvent.press(button(line)!);
    expect(button(undo)).toBeTruthy();
    expect(recipesShown()).toHaveLength(1 + LIBRARY.length);
  });
  it('5: a saved recipe was chosen by the client: nothing is left out of Saved and no line says so', async () => {
    mockApi.saved.mockResolvedValue({ data: [LIBRARY.find((r) => r.title === 'Pulled pork')] });
    await open({ diet_type: 'vegan', ...answered });
    await chip('Saved');
    await waitFor(() => expect(lines()).toEqual(['Pulled pork']));
    expect(allWords()).not.toMatch(/as on your profile|Showing all/);
  });
});

describe('6: allergies', () => {
  const ASK = 'Any food allergies? Add them and those recipes stay out.';

  it('6: the hidden allergens stand over the diet, and nobody who answered is asked', async () => {
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await open({ dietary_restrictions: ['nuts'], dietary_pattern: 'vegetarian' });
    const hidden = 'Recipes that list peanuts or tree nuts are hidden.', diet = 'Vegetarian only, as on your profile. Show all';
    expect(screen.getByText(hidden)).toBeTruthy();
    expect(allWords().indexOf(hidden)).toBeLessThan(allWords().indexOf(diet));
    expect(button(ASK)).toBeNull();
  });
  it('6: a client without an answer has one line that opens the sheet; answered there, the line goes', async () => {
    await open({ dietary_restrictions: [], dietary_pattern: null });
    await fireEvent.press(button(ASK)!);
    await fireEvent.press(screen.getByRole('button', { name: 'None' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save restrictions' }));
    await waitFor(() => expect(button(ASK)).toBeNull());
    expect(mockApi.update.mock.calls).toEqual([[{ diet_restrictions: ['None'] }]]);
  });
  it.each<[string, () => void, object]>([
    ['the server has no rule', () => mockApi.allergens.mockRejectedValue({ response: { status: 404 } }), {}],
    ['the rule is not known', () => mockApi.allergens.mockRejectedValue(new Error('offline')), {}],
    ['"Nothing" was said at sign-up', () => undefined, { dietary_restrictions: [], dietary_pattern: 'none', equipment_access: ['full_gym'], onboardingCompleted: true }],
    ['the answer came from another phone', () => mockApi.allergens.mockResolvedValue(guide(NUTS)), { dietary_restrictions: [] }],
  ])('6: no question where %s', async (_, set, profile) => {
    set();
    await open(profile);
    expect(button(ASK)).toBeNull();
  });
  it('6: the sheet opens by itself once for a client without an answer, and never for one who answered at sign-up', async () => {
    await AsyncStorage.setItem('lean_onboarding_done', 'true');
    await open({ dietary_restrictions: ['nuts'], dietary_pattern: 'none' });
    expect(button('Set this up later')).toBeNull();
    await screen.unmount();
    await open({ dietary_restrictions: [] });
    await fireEvent.press(await screen.findByRole('button', { name: 'Set this up later' }));
    await waitFor(async () => expect(await AsyncStorage.getItem('allergy_prompt_shown')).toBe('true'));
    await screen.unmount();
    await open({ dietary_restrictions: [] });
    expect(button('Set this up later')).toBeNull();
    expect(button(ASK)).toBeTruthy();
  });
  it('6: an allergy saved on another phone is in the list on coming back', async () => {
    await open({ dietary_restrictions: ['nuts'] });
    mockApi.list.mockResolvedValue({ data: LIBRARY.slice(1) });
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await leave();
    await comeBack();
    await waitFor(() => expect(recipesShown()).not.toContain('Overnight oats'));
    expect(screen.getByText('Recipes that list peanuts or tree nuts are hidden.')).toBeTruthy();
  });
  it('6: what the line names stands on no chip, in no search and not on Saved, though the list still holds it; the client\'s own stays', async () => {
    const SATAY = recipe('Peanut satay', ['dinner', 'quick'], { allergens: ['soy', 'peanuts'] });
    const FROM_SAM = recipe('Walnut bread', ['dinner'], { library_key: null, created_by_id: 'sam', allergens: ['tree_nuts'] });
    const MINE = recipe('My peanut bars', ['snack'], { library_key: null, created_by_id: 'jordan', allergens: ['peanuts'] });
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    mockApi.saved.mockResolvedValue({ data: [SATAY, FROM_SAM, MINE, SALMON] });
    await open({ dietary_restrictions: ['nuts'] }, 'sam', [SATAY, FROM_SAM, MINE, SALMON, ...LIBRARY]);
    expect(screen.getByText('Recipes that list peanuts or tree nuts are hidden.')).toBeTruthy();
    expect(under('From Sam')).toEqual(['Salmon from Sam']);
    expect(recipesShown()).toHaveLength(2 + LIBRARY.length);
    expect(recipesShown()).toContain('My peanut bars');
    await chip('Quick');
    expect(screen.getByText('No matches')).toBeTruthy();
    await chip('Dinner');
    expect(lines()).not.toEqual(expect.arrayContaining(['Peanut satay']));
    expect(lines()).not.toEqual(expect.arrayContaining(['Walnut bread']));
    await chip('All');
    await search('peanut');
    expect(lines()).toEqual(['My peanut bars']);
    await search('');
    await chip('Saved');
    await waitFor(() => expect(lines()).toEqual(['My peanut bars', 'Salmon from Sam']));
  });
});

describe('7: the answer on the sheet', () => {
  const answer = async (...names: string[]) => {
    await fireEvent.press(button('Any food allergies? Add them and those recipes stay out.')!);
    for (const name of names) await fireEvent.press(screen.getAllByRole('button', { name }).slice(-1)[0]);
    await fireEvent.press(screen.getByRole('button', { name: 'Save restrictions' }));
  };
  it('7: is at once in the list, diet and allergy', async () => {
    await open({ dietary_restrictions: [] });
    mockApi.list.mockResolvedValue({ data: [SALMON, ...LIBRARY.slice(1)] });
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await answer('Nut Allergy', 'Vegetarian');
    await waitFor(() => expect(button('Vegetarian only, as on your profile. Show all')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('Recipes that list peanuts or tree nuts are hidden.')).toBeTruthy());
    expect(recipesShown()).not.toContain('Overnight oats');
    expect(recipesShown()).not.toContain('Pulled pork');
  });
  it('7: that could not be saved is said on the page and stays, and so does the question; the next answer takes it away', async () => {
    mockApi.update.mockRejectedValueOnce(new Error('offline'));
    await open({ dietary_restrictions: [] });
    await answer('Nut Allergy');
    expect(await screen.findByText("Couldn't save")).toBeTruthy();
    expect(screen.getByText('Profile changes were not saved. Check the connection and try again.')).toBeTruthy();
    expect(button('Set this up later')).toBeNull();
    await answer(); // the sheet still holds what was chosen
    await waitFor(() => expect(screen.queryByText("Couldn't save")).toBeNull());
    expect(button('Any food allergies? Add them and those recipes stay out.')).toBeNull();
  });
  const ASK = 'Any food allergies? Add them and those recipes stay out.';
  it('7: goes on top of what the server holds, read first: an answer of sign-up this phone does not know stays', async () => {
    mockApi.me.mockResolvedValue(row(['halal']));
    await open({ dietary_restrictions: null });
    await answer('Nut Allergy');
    await waitFor(() => expect(mockApi.update.mock.calls).toEqual([[{ diet_restrictions: ['halal', 'Nut Allergy'] }]]));
    expect(await screen.findByRole('button', { name: 'Recipes with pork are left out, as on your profile. Show all' })).toBeTruthy();
  });
  it('7: None takes out no answer the sheet has not shown', async () => {
    mockApi.me.mockResolvedValue(row(['nuts', 'halal']));
    await open({ dietary_restrictions: null });
    await answer('None');
    await waitFor(() => expect(mockApi.update.mock.calls).toEqual([[{ diet_restrictions: ['nuts', 'halal'] }]]));
    await waitFor(() => expect(button(ASK)).toBeNull());
  });
  it.each<[string, () => void]>([['no answer', () => mockApi.me.mockRejectedValue(new Error('offline'))], ['the answer of another account', () => mockApi.me.mockResolvedValue(row([], 'ana'))]])(
    '7: %s to that read: nothing is sent and the page says so', async (_, set) => {
      set();
      await open({ dietary_restrictions: null });
      await answer('Nut Allergy');
      expect(await screen.findByText("Couldn't save")).toBeTruthy();
      expect(mockApi.update).not.toHaveBeenCalled();
      expect(button(ASK)).toBeTruthy();
      mockApi.me.mockResolvedValue(row(['halal']));
      await answer(); // the sheet still holds what was chosen
      await waitFor(() => expect(mockApi.update.mock.calls).toEqual([[{ diet_restrictions: ['halal', 'Nut Allergy'] }]]));
      await waitFor(() => expect(screen.queryByText("Couldn't save")).toBeNull());
    });
  it('7: signed out while that read is on its way: nothing is sent and nothing is said', async () => {
    let come: (value: unknown) => void = () => undefined;
    await open({ dietary_restrictions: [] });
    mockApi.me.mockReturnValue(new Promise((done) => { come = done; }));
    await fireEvent.press(button(ASK)!);
    await fireEvent.press(screen.getByRole('button', { name: 'Soy' }));
    await act(async () => { void fireEvent.press(screen.getByRole('button', { name: 'Save restrictions' })); });
    expect(mockApi.me).toHaveBeenCalledTimes(1);
    await act(async () => { await clearUserCache(); come(row(['halal'])); });
    expect(mockApi.update).not.toHaveBeenCalled();
    expect(screen.queryByText("Couldn't save")).toBeNull();
    expect(await AsyncStorage.getItem('allergy_prompt_shown')).toBeNull();
  });
  it('7: "Couldn\'t save" goes with "Set this up later", and the question stays', async () => {
    mockApi.update.mockRejectedValue(new Error('offline'));
    await open({ dietary_restrictions: [] });
    await answer('Nut Allergy');
    expect(await screen.findByText("Couldn't save")).toBeTruthy();
    await fireEvent.press(button(ASK)!);
    await fireEvent.press(screen.getByRole('button', { name: 'Set this up later' }));
    await waitFor(() => expect(screen.queryByText("Couldn't save")).toBeNull());
    expect(button(ASK)).toBeTruthy();
  });
  it('7: "Couldn\'t save" goes when the answer is there, from Edit profile', async () => {
    mockApi.update.mockRejectedValue(new Error('offline'));
    await open({ dietary_restrictions: [] });
    await answer('Nut Allergy');
    expect(await screen.findByText("Couldn't save")).toBeTruthy();
    await leave();
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await act(async () => { await patchUserCache({ profile: { diet_restrictions: ['Nut Allergy'] } }); });
    await comeBack();
    expect(await screen.findByText('Recipes that list peanuts or tree nuts are hidden.')).toBeTruthy();
    expect(screen.queryByText("Couldn't save")).toBeNull();
  });
});

describe('8 and 9: loading, failed, empty, and coming back', () => {
  it('8: nothing is called empty before a read has ended', async () => {
    await signIn(answered);
    mockApi.list.mockReturnValue(new Promise(() => undefined));
    await render(page());
    expect(screen.getByText('Loading recipes\u2026')).toBeTruthy();
    expect(allWords()).not.toMatch(/No recipes yet|No matches|Nothing here/);
  });
  it('8: failed, tried again; then a good list stays when the next read fails', async () => {
    await signIn(answered);
    mockApi.list.mockRejectedValue(new Error('offline'));
    await render(page());
    expect(await screen.findByText("Couldn't load recipes")).toBeTruthy();
    expect(allWords()).not.toMatch(/No recipes yet|No matches/);
    mockApi.list.mockResolvedValue({ data: [SALMON, ...LIBRARY] });
    await fireEvent.press(button('Try again')!);
    await waitFor(() => expect(recipesShown()).toHaveLength(1 + LIBRARY.length));
    mockApi.list.mockRejectedValue(new Error('offline'));
    await leave();
    await comeBack();
    await waitFor(() => expect(client.getQueryState(['recipes'])?.status).toBe('error'));
    expect(recipesShown()).toHaveLength(1 + LIBRARY.length);
    expect(screen.queryByText("Couldn't load recipes")).toBeNull();
    // Still a list: a chip with nothing has no matches, and has not failed.
    await search('zzz');
    expect(screen.getByText('No matches')).toBeTruthy();
  });
  it('8: a vegan on High protein: the diet is the reason, said once, with a way out', async () => {
    await open({ diet_type: 'vegan', ...answered });
    expect(button('Vegan only, as on your profile. Show all')).toBeTruthy();
    await chip('High protein');
    expect(screen.getByText('Nothing here fits your profile.')).toBeTruthy();
    expect(allWords().match(/Vegan only, as on your profile\./g)).toHaveLength(1);
    await fireEvent.press(button('Show all')!);
    expect(lines()).toContain('Slow cooker chicken');
    expect(button('Showing all recipes. Vegan only')).toBeTruthy();
    // What nobody has is no matter of the diet.
    await fireEvent.press(button('Showing all recipes. Vegan only')!);
    await search('zzz');
    expect(screen.getByText('No matches')).toBeTruthy();
    expect(screen.queryByText('Nothing here fits your profile.')).toBeNull();
  });
  it('8: an empty library keeps the words of today, and is read again on coming back', async () => {
    await open(answered, null, []);
    expect(screen.getByText('No recipes yet')).toBeTruthy();
    expect(screen.getByText('Recipes available to this account appear here.')).toBeTruthy();
    // RECIPES-ON-M: a chip or typed words change nothing about that; "Try a different search" would lead nowhere.
    await chip('Dinner');
    await search('chicken');
    expect(screen.getByText('No recipes yet')).toBeTruthy();
    expect(allWords()).not.toMatch(/No matches|Try a different|Show all/);
    await search('');
    await chip('All');
    mockApi.list.mockResolvedValue({ data: LIBRARY });
    await leave();
    await comeBack();
    await waitFor(() => expect(recipesShown()).toHaveLength(LIBRARY.length));
  });
  it('9: a recipe opened and closed: chip, search and place stay', async () => {
    const top = jest.spyOn(FlatList.prototype, 'scrollToOffset');
    await open();
    await chip('Dinner');
    await search('dinner');
    const before = lines();
    top.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: /^dinner 1,/ }));
    await leave();
    clock(23, 0);
    await comeBack();
    expect(lines()).toEqual(before);
    expect(button('Dinner')!.props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Search recipes').props.value).toBe('dinner');
    expect(top).not.toHaveBeenCalled();
  });
  it('9: another person on the same phone starts with a page of their own', async () => {
    await open({ diet_type: 'vegetarian', ...answered });
    await fireEvent.press(button('Vegetarian only, as on your profile. Show all')!);
    await screen.unmount();
    client.clear();
    await clearUserCache();
    mockApi.list.mockResolvedValue({ data: LIBRARY });
    await signIn({ diet_type: 'vegan', ...answered }, null, 'ana');
    await render(page());
    expect(await screen.findByRole('button', { name: 'Vegan only, as on your profile. Show all' })).toBeTruthy();
    expect(lines()).toEqual(['Bean bowl']);
  });
  it('9: the coach leaves while the page stands: the part goes, the page stays', async () => {
    await open();
    expect(headings()[0]).toBe('[From Sam]');
    mockApi.list.mockResolvedValue({ data: LIBRARY });
    await act(async () => { await signIn(answered, null); });
    await leave();
    await comeBack();
    await waitFor(() => expect(recipesShown()).not.toContain('Salmon from Sam'));
    expect(headings()).toEqual(['[For dinner]', '[More recipes]']);
  });
});

describe('attacks', () => {
  it('3: 200 recipes: the rows in sight are drawn, the rest wait; a search over all of them answers', async () => {
    await open(answered, 'sam', [SALMON, ...Array.from({ length: 200 }, (_, i) => recipe(`Dish ${i}`, i % 3 ? ['dinner', 'quick'] : ['lunch'], { ingredients: [i === 199 ? 'saffron' : 'salt'] }))]);
    expect(recipesShown()).toHaveLength(201);
    expect(new Set(recipesShown()).size).toBe(201);
    expect(screen.getAllByRole('button', { name: /kcal/ }).length).toBeLessThan(20);
    await search('SAFFRON');
    expect(lines()).toEqual(['Dish 199']);
  });
  it('3 and 5: the own account of a coach: the recipes stand, no part from a coach, no read of one, nothing asked twice', async () => {
    await setUserCache({ id: 'sam', email: 'coach@example.test', role: 'coach', profile: null } as never);
    mockApi.list.mockResolvedValue({ data: [SALMON, ...LIBRARY] });
    await render(page());
    await waitFor(() => expect(screen.queryByText(/^Loading recipes/)).toBeNull());
    expect(headings()).toEqual(['[For dinner]', '[More recipes]']);
    expect(under('More recipes')![0]).toBe('Salmon from Sam');
    expect(mockApi.coach).not.toHaveBeenCalled();
    expect(mockApi.list).toHaveBeenCalledTimes(1);
  });
});

describe('10: the count in the Kitchen', () => {
  it.each<[string, object, string | null]>([['everything', answered, 'sam'], ['a vegetarian', { dietary_pattern: 'vegetarian', dietary_restrictions: ['nuts'] }, 'sam'], ['no pork, no coach', { diet_restrictions: ['No Pork'] }, null]])('10: %s: the number is what the page shows on All', async (_, profile, coach) => {
    await open(profile, coach);
    const count = recipesShown().length;
    await screen.unmount();
    await render(<QueryClientProvider client={client}><KitchenScreen /></QueryClientProvider>);
    expect(await screen.findByLabelText(coach ? `Recipes, ${count}, 1 from Sam` : `Recipes, ${count}`)).toBeTruthy();
    expect(count).toBeGreaterThan(10);
  });
});

describe('11: a server of today', () => {
  const old = (title: string, tags: string[], by: string, more: object = {}) => { const { library_key: _key, allergens_may_contain: _may, ...rest } = recipe(title, tags, { created_by_id: by, ...more }); return rest; };
  it('11: rows, chips and search work; no part for the meal, no line of a diet that narrows nothing', async () => {
    await open({ diet_type: 'vegan', ...answered }, 'sam', [old('Pork pie', ['dinner', 'has-pork'], 'someone'), old('Salmon', ['dinner'], 'sam')]);
    expect(lines()).toEqual(['[From Sam]', 'Salmon', '[More recipes]', 'Pork pie']);
    expect(allWords()).not.toMatch(/as on your profile|For dinner/);
    await chip('Dinner');
    expect(lines()).toEqual(['Pork pie', 'Salmon']);
    await chip('Vegan');
    expect(screen.getByText('No matches')).toBeTruthy();
  });
});
