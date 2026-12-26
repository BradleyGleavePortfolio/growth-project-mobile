/**
 * LO round 1 on #1267, B1: "Recipes that list ... are hidden." is true over the list it stands on, also while the list is still
 * read after a new allergy, when that read fails, on Saved, and with the list of before from the phone's store.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { refreshRecipeReads } from '../../../lib/recipeAllergens';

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
  authApi: { me: async () => ({ data: { id: 'jordan', profile: { dietary_restrictions: [] } } }) }, // the sheet reads the saved list first (FIX ROUND 1, point 4)
  listsApi: { getList: async () => ({ data: [] }) },
  logApi: { getDaily: async () => ({ data: { entries: [] } }) },
}));


import RecipesScreen from '../RecipesScreenLo2p1';

const recipe = (title: string, tags: string[], more: object = {}) => ({ id: title, title, tags, library_key: `tgp/${title}`, created_by_id: null, ingredients: [], prep_time_min: 10, cook_time_min: 20, servings: 4,
  calories: 400, protein: 30, allergens: [], allergens_may_contain: [], allergens_declared: true, ...more });
const SATAY = recipe('Peanut satay', ['dinner'], { allergens: ['peanuts'] });
const PORK = recipe('Pulled pork', ['dinner', 'has-pork']);
const SHRIMP = recipe('Shrimp tacos', ['dinner', 'pescatarian'], { allergens: ['shellfish'] });
const BEANS = recipe('Bean bowl', ['dinner', 'vegan', 'vegetarian', 'pescatarian']);
const LIST = [SATAY, PORK, SHRIMP, BEANS];
const guide = (yours: string[]) => ({ data: { allergens: [], your_allergens: yours } });
const ASK = 'Any food allergies? Add them and those recipes stay out.', HIDDEN = 'Recipes that list peanuts or tree nuts are hidden.';
let client: QueryClient;
const shown = () => (screen.getByTestId('recipes-list').props.data as Array<{ recipe?: { title: string } }>).flatMap((row) => (row.recipe ? [row.recipe.title] : []));
const button = (name: string) => screen.queryByRole('button', { name });
const tick = () => act(async () => { await new Promise((done) => { setTimeout(done, 20); }); });
const signIn = (profile: object, id = 'jordan') => setUserCache({ id, email: 'client@example.test', coach_id: null, profile } as never);
const draw = async () => { await render(<QueryClientProvider client={client}><RecipesScreen /></QueryClientProvider>); await waitFor(() => expect(screen.queryByText(/^Loading recipes/)).toBeNull()); await tick(); };
const answer = async (...names: string[]) => {
  await fireEvent.press(button(ASK)!);
  for (const name of names) await fireEvent.press(screen.getAllByRole('button', { name }).slice(-1)[0]);
  await fireEvent.press(screen.getByRole('button', { name: 'Save restrictions' }));
  await tick();
};
const never = () => new Promise(() => undefined);

beforeEach(async () => {
  await AsyncStorage.clear();
  await clearUserCache();
  Object.keys(mockListeners).forEach((key) => delete mockListeners[key]);
  mockApi.list.mockReset().mockResolvedValue({ data: LIST });
  mockApi.saved.mockReset().mockResolvedValue({ data: [] });
  mockApi.allergens.mockReset().mockResolvedValue(guide([]));
  mockApi.coach.mockReset().mockResolvedValue({ data: { name: 'Sam Rivera' } });
  mockApi.update.mockReset().mockResolvedValue({});
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

describe('B1: the line about an allergy is true over the list it stands on', () => {
  it('B1a: right after the sheet is saved, while the list is still read', async () => {
    await signIn({ dietary_restrictions: [] });
    await draw();
    mockApi.list.mockImplementation(never);
    mockApi.allergens.mockResolvedValue(guide(['peanuts', 'tree_nuts']));
    await answer('Nut Allergy');
    expect(await screen.findByText(HIDDEN)).toBeTruthy();
    expect(shown()).toEqual(['Pulled pork', 'Shrimp tacos', 'Bean bowl']);
  });
  it('B1b: after the sheet is saved and the read of the list fails', async () => {
    await signIn({ dietary_restrictions: [] });
    await draw();
    mockApi.list.mockRejectedValue(new Error('offline'));
    mockApi.allergens.mockResolvedValue(guide(['peanuts', 'tree_nuts']));
    await answer('Nut Allergy');
    expect(await screen.findByText(HIDDEN)).toBeTruthy();
    await waitFor(() => expect(client.getQueryState(['recipes'])?.status).toBe('error'));
    expect(screen.queryByText("Couldn't load recipes")).toBeNull(); // the page says nothing of the failed read
    expect(shown()).not.toContain('Peanut satay');
  });
  it('B1c: Saved, opened again after the allergy was saved', async () => {
    mockApi.saved.mockResolvedValue({ data: [SATAY, BEANS] });
    await signIn({ dietary_restrictions: [] });
    await draw();
    await fireEvent.press(button('Saved')!);
    await waitFor(() => expect(shown()).toEqual(['Peanut satay', 'Bean bowl']));
    await fireEvent.press(button('All')!);
    mockApi.list.mockResolvedValue({ data: [PORK, SHRIMP, BEANS] });
    mockApi.saved.mockImplementation(never);
    mockApi.allergens.mockResolvedValue(guide(['peanuts', 'tree_nuts']));
    await answer('Nut Allergy');
    await fireEvent.press(button('Saved')!);
    await tick();
    expect(screen.getByText(HIDDEN)).toBeTruthy();
    expect(shown()).toEqual(['Bean bowl']);
  });
  it('B1d: saved on Edit profile, then Recipes opened with the list of before', async () => {
    await signIn({ diet_restrictions: ['Nut Allergy'] });
    client.setQueryData(['recipes'], LIST);
    client.setQueryData(['recipes', 'allergens'], guide([]).data);
    refreshRecipeReads(client);
    mockApi.list.mockImplementation(never);
    mockApi.allergens.mockResolvedValue(guide(['peanuts', 'tree_nuts']));
    await draw();
    expect(await screen.findByText(HIDDEN)).toBeTruthy();
    expect(shown()).not.toContain('Peanut satay');
  });
});
