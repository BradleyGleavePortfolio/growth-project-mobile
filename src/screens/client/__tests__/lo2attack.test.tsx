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
  mockApi.me.mockReset().mockResolvedValue(row([]));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });


const ASK = 'Any food allergies? Add them and those recipes stay out.', HIDDEN = 'Recipes that list peanuts or tree nuts are hidden.';
const SATAY = recipe('Peanut satay', ['dinner', 'quick'], { allergens: ['soy', 'peanuts'] });
const TRACE = recipe('Oat bake', ['dinner'], { allergens: ['gluten', 'tree_nuts'], allergens_may_contain: ['tree_nuts'] });
const save = async (...names: string[]) => {
  for (const name of names) await fireEvent.press(screen.getAllByRole('button', { name }).slice(-1)[0]);
  await fireEvent.press(screen.getByRole('button', { name: 'Save restrictions' }));
};
const wait = (ms: number) => act(async () => { await new Promise((done) => { setTimeout(done, ms); }); });

describe('LO2 the sheet', () => {
  it('S1: a second allergy, the sheet open by itself on a phone that does not know the first: both are sent', async () => {
    await AsyncStorage.setItem('lean_onboarding_done', 'true');
    mockApi.me.mockResolvedValue(row(['nuts', 'other']));
    await open({ dietary_restrictions: null });
    await screen.findByRole('button', { name: 'Set this up later' });
    await save('Soy', 'Nut Allergy');
    await waitFor(() => expect(mockApi.update.mock.calls).toEqual([[{ diet_restrictions: ['nuts', 'other', 'Soy'] }]]));
  });
  it('S2: the write gets no answer though it arrived; another choice then goes on top of it', async () => {
    await open({ dietary_restrictions: [] });
    mockApi.update.mockImplementationOnce(async () => { mockApi.me.mockResolvedValue(row(['Nut Allergy'])); throw new Error('timeout'); });
    await fireEvent.press(button(ASK)!);
    await save('Nut Allergy');
    expect(await screen.findByText("Couldn't save")).toBeTruthy();
    await fireEvent.press(button(ASK)!);
    await save('Nut Allergy', 'Soy'); // Nut Allergy tapped off, Soy on
    await waitFor(() => expect(mockApi.update).toHaveBeenCalledTimes(2));
    expect(mockApi.update.mock.calls[1]).toEqual([{ diet_restrictions: ['Nut Allergy', 'Soy'] }]);
  });
  it('S3: None after "something else" at sign-up keeps it; None after None stays None', async () => {
    mockApi.me.mockResolvedValue(row(['other']));
    await open({ dietary_restrictions: null });
    await fireEvent.press(button(ASK)!);
    await save('None');
    await waitFor(() => expect(mockApi.update.mock.calls).toEqual([[{ diet_restrictions: ['other'] }]]));
    await screen.unmount();
    mockApi.update.mockClear();
    mockApi.me.mockResolvedValue(row(['None']));
    await clearUserCache();
    await open({ dietary_restrictions: null });
    await fireEvent.press(button(ASK)!);
    await save('None');
    await waitFor(() => expect(mockApi.update.mock.calls).toEqual([[{ diet_restrictions: ['None'] }]]));
  });
  it('S4: the read of the saved list never answers: after its four seconds the page says so, nothing is sent', async () => {
    await open({ dietary_restrictions: null });
    mockApi.me.mockReturnValue(new Promise(() => undefined));
    await fireEvent.press(button(ASK)!);
    await fireEvent.press(screen.getByRole('button', { name: 'Nut Allergy' }));
    await act(async () => { void fireEvent.press(screen.getByRole('button', { name: 'Save restrictions' })); });
    await wait(4300);
    expect(await screen.findByText("Couldn't save")).toBeTruthy();
    expect(mockApi.update).not.toHaveBeenCalled();
    expect(button(ASK)).toBeTruthy();
  }, 20000);
});

describe('LO2 the allergy', () => {
  it('A1: a list from before: gone from the part of the hour, all chips, searches in own words, after Show all, and what may be in it too', async () => {
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await open({ dietary_restrictions: ['nuts', 'halal'] }, 'sam', [SATAY, TRACE, SALMON, ...LIBRARY]);
    const none = (where: string) => expect([where, recipesShown().filter((title) => [SATAY.title, TRACE.title].includes(title))]).toEqual([where, []]);
    none('All');
    await fireEvent.press(button('Recipes with pork are left out, as on your profile. Show all')!);
    none('Show all');
    for (const label of ['Dinner', 'Quick', 'High protein', 'All']) { await chip(label); none(label); }
    for (const words of ['peanut', 'satay', 'nuts', 'oat', 'dinner', 'quick dinner', 'bake']) { await search(words); none(words); }
    expect(screen.getByText(HIDDEN)).toBeTruthy();
  });
  it('A2: saved on Edit profile, then no net: the kept list of before holds no recipe that lists it', async () => {
    await signIn({ diet_restrictions: ['Nut Allergy'] });
    client.setQueryData(['recipes'], [SATAY, SALMON, ...LIBRARY]);
    client.setQueryData(['recipes', 'allergens'], guide([]).data);
    void client.invalidateQueries({ queryKey: ['recipes'] });
    mockApi.list.mockRejectedValue(new Error('offline'));
    mockApi.allergens.mockRejectedValue(new Error('offline'));
    await render(page());
    await wait(30);
    expect(screen.queryByText(HIDDEN)).toBeNull();
    expect(recipesShown()).not.toContain('Peanut satay');
  });
  it('A3: "something else" alone: the page says nothing about it (what stands today)', async () => {
    await open({ dietary_restrictions: ['other'], dietary_pattern: 'none', equipment_access: ['full_gym'], onboardingCompleted: true });
    expect(allWords()).not.toMatch(/something else|are hidden|allerg(y|ies)|as on your profile/i);
    expect(button(ASK)).toBeNull();
  });
  it('A4: "something else" beside nuts: the line names the nuts alone (what stands today)', async () => {
    mockApi.allergens.mockResolvedValue(guide(NUTS));
    await open({ dietary_restrictions: ['nuts', 'other'] });
    expect(screen.getByText(HIDDEN)).toBeTruthy();
    expect(allWords()).not.toMatch(/something else/i);
  });
});

describe('LO2 the search', () => {
  const WALNUT = recipe('Walnut oatmeal', ['breakfast', 'dairy-free'], { allergens: ['tree_nuts'], ingredients: ['1/4 cup walnuts'] });
  it.each(['no dairy, walnuts', 'no dairy or walnuts', 'without dairy, walnuts', 'dairy and walnut free'])('Q1: "%s" is not answered with walnuts', async (words) => {
    await open(answered, null, [WALNUT, ...LIBRARY]);
    await search(words);
    expect(recipesShown()).toEqual([]);
  });
  it.each([['eggs gluten free', 0], ['gluten free eggs', 1], ['omelet gluten free', 1]])('Q2: "%s" finds %i', async (words, n) => {
    await open(answered, null, [recipe('Cheesy omelet', ['breakfast', 'gluten-free'], { allergens: ['eggs'], ingredients: ['3 large eggs'] }), ...LIBRARY]);
    await search(words);
    expect(recipesShown()).toHaveLength(n);
  });
});
