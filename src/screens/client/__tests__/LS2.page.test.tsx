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


jest.setTimeout(60000);
const LIB80 = require('../../../lib/ls2/library.json') as Recipe[];
const say = (line: string) => process.stdout.write(`LS2|${line}\n`);
const ASK = 'Any food allergies? Add them and those recipes stay out.';
const answer = async (...names: string[]) => {
  await fireEvent.press(button(ASK)!);
  for (const name of names) await fireEvent.press(screen.getAllByRole('button', { name }).slice(-1)[0]);
  await fireEvent.press(screen.getByRole('button', { name: 'Save restrictions' }));
};
const tick = (ms = 30) => act(async () => { await new Promise((done) => { setTimeout(done, ms); }); });
const holding = (code: string) => (screen.getByTestId('recipes-list').props.data as Array<{ recipe?: Recipe }>).filter((r) => (r.recipe?.allergens as string[] | undefined)?.includes(code)).length;
const COACHS = recipe('Satay from Sam', ['dinner'], { library_key: null, created_by_id: 'sam', allergens: ['peanuts'] });

it('LS2 P1: the old list of 80 and a coach recipe with peanuts, the new names: every chip, searches, Saved, suggestions, Show all', async () => {
  mockApi.allergens.mockResolvedValue(guide(NUTS));
  mockApi.saved.mockResolvedValue({ data: LIB80 });
  await open({ diet_restrictions: ['Nut Allergy', 'Vegetarian'] }, 'sam', [COACHS, ...LIB80]);
  await screen.findByText('Recipes that list peanuts or tree nuts are hidden.');
  let n = 0;
  for (const label of ['All', 'Saved', 'Breakfast', 'Lunch', 'Dinner', 'Snacks', 'High protein', 'Quick', 'Cook ahead', 'Vegetarian', 'Vegan', 'Dairy free', 'Gluten free']) {
    await chip(label); await tick(5);
    for (const q of ['', 'peanut', 'peanut butter', 'nuts', 'almond', 'satay', 'snacks', 'dairy free', 'no nuts']) { await search(q); expect([label, q, holding('peanuts'), holding('tree_nuts')]).toEqual([label, q, 0, 0]); n += recipesShown().length; }
    await search('');
  }
  await chip('All'); await fireEvent.press(button('Vegetarian only, as on your profile. Show all')!);
  expect([holding('peanuts'), holding('tree_nuts')]).toEqual([0, 0]);
  say(`P1 rows looked at ${n}, none lists a nut; headings ${headings().join(' ')}`);
});
it('LS2 P2: the save went through, then both reads fail: what stands on the page', async () => {
  await open({ dietary_restrictions: [] }, 'sam', [COACHS, ...LIB80]);
  mockApi.list.mockRejectedValue(new Error('offline')); mockApi.allergens.mockRejectedValue(new Error('offline'));
  await answer('Nut Allergy'); await tick(100);
  say(`P2 sent ${JSON.stringify(mockApi.update.mock.calls)}; rows that list peanuts ${holding('peanuts')}, tree nuts ${holding('tree_nuts')}; ask ${!!button(ASK)}; hidden line ${!!screen.queryByText(/are hidden\.$/)}; could not save ${!!screen.queryByText("Couldn't save")}; first rows ${lines().slice(0, 4).join(' / ')}`);
});
it('LS2 P3: the answer to the save is lost, the server kept it: what the page says after coming back', async () => {
  await open({ dietary_restrictions: [] }, 'sam', LIB80);
  mockApi.update.mockRejectedValue(new Error('timeout'));
  await answer('Nut Allergy'); await screen.findByText("Couldn't save");
  mockApi.allergens.mockResolvedValue(guide(NUTS)); await leave(); await comeBack(); await tick(50);
  say(`P3 could not save ${!!screen.queryByText("Couldn't save")}; hidden line ${!!screen.queryByText(/are hidden\.$/)}; rows that list peanuts ${holding('peanuts')}`);
});
it.each<[string, string[], string[]]>([['a second one', ['nuts'], ['Dairy Allergy']], ['the same one', ['nuts'], ['Nut Allergy']], ['None over nuts', ['nuts'], ['None']], ['None over nothing', [], ['None']], ['None over the word nothing', ['nothing'], ['None']], ['a food over the word nothing', ['nothing'], ['Fish']], ['a food over None', ['None'], ['Fish']], ['over something else', ['other'], ['Fish']], ['None over something else', ['other'], ['None']], ['a peanut beside nuts', ['nuts'], ['Peanut Allergy']], ['all twelve over all of sign-up', ['dairy', 'gluten', 'nuts', 'shellfish', 'eggs', 'soy', 'sesame', 'fish', 'pork', 'halal', 'kosher', 'other'], ['Nut Allergy', 'Peanut Allergy', 'Vegan']], ['an unknown word', ['Mustard'], ['Soy']]])(
  'LS2 P4: %s', async (_, saved, picks) => {
    mockApi.me.mockResolvedValue(row(saved));
    await open({ dietary_restrictions: null }, 'sam', LIB80);
    await answer(...picks); await tick();
    const sent = (mockApi.update.mock.calls[0]?.[0] as { diet_restrictions: string[] }).diet_restrictions;
    say(`P4 ${_}: saved ${JSON.stringify(saved)} + ${JSON.stringify(picks)} -> ${JSON.stringify(sent)}; ask after ${!!button(ASK)}`);
    for (const word of saved) if (!['nothing', 'None'].includes(word)) expect(sent).toContain(word);
  });
it('LS2 P5: no net while saving, tried twice, then the net is back; nothing lost, the choice still there', async () => {
  mockApi.me.mockRejectedValue(new Error('offline'));
  await open({ dietary_restrictions: null }, 'sam', LIB80);
  await answer('Sesame'); await screen.findByText("Couldn't save"); await answer(); await tick();
  expect(mockApi.update).not.toHaveBeenCalled(); expect(screen.getByText("Couldn't save")).toBeTruthy();
  mockApi.me.mockResolvedValue(row(['shellfish'])); await answer('Fish'); await tick();
  say(`P5 sent ${JSON.stringify(mockApi.update.mock.calls)}; could not save ${!!screen.queryByText("Couldn't save")}`);
});
it.each<[string, object]>([['something else alone', { dietary_restrictions: ['other'], onboardingCompleted: true, dietary_pattern: 'omnivore', equipment_access: ['full_gym'] }], ['something else and nuts', { dietary_restrictions: ['nuts', 'other'] }], ['None', { diet_restrictions: ['None'] }]])('LS2 P6: %s: every word over the list', async (who, profile) => {
  if (who.endsWith('nuts')) mockApi.allergens.mockResolvedValue(guide(NUTS));
  await open(profile, 'sam', LIB80); await tick();
  say(`P6 ${who}: ${allWords().split(' | ').filter((w) => /allerg|hidden|profile|free of/i.test(w)).slice(0, 6).join(' || ')}; sheet ${!!button('Save restrictions')}`);
});
