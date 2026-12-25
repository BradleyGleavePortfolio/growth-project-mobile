/** LO round 1 on #1267: attacks on the line about allergies, the sheet, "Show all", two diets, and the real 80 by hour and day. */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { recipeRows, forDiet, dietOf, type LibraryRecipe } from '../../../lib/recipeLibrary';
import { refreshRecipeReads } from '../../../lib/recipeAllergens';
import { mealOfHour } from '../kitchen/kitchen';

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


import Shipped from '../RecipesScreen';
import Fixed from '../RecipesScreenLoFix';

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
const draw = async (Page: React.ComponentType) => { await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>); await waitFor(() => expect(screen.queryByText(/^Loading recipes/)).toBeNull()); await tick(); };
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

describe.each<[string, React.ComponentType]>([['SHIPPED', Shipped], ['WITH THE FIX', Fixed]])('%s: the line about an allergy is true over the list it stands on', (_, Page) => {
  it('W1a: right after the sheet is saved, while the list is still read', async () => {
    await signIn({ dietary_restrictions: [] });
    await draw(Page);
    mockApi.list.mockImplementation(never);
    mockApi.allergens.mockResolvedValue(guide(['peanuts', 'tree_nuts']));
    await answer('Nut Allergy');
    expect(await screen.findByText(HIDDEN)).toBeTruthy();
    expect(shown()).toEqual(['Pulled pork', 'Shrimp tacos', 'Bean bowl']);
  });
  it('W1b: after the sheet is saved and the read of the list fails', async () => {
    await signIn({ dietary_restrictions: [] });
    await draw(Page);
    mockApi.list.mockRejectedValue(new Error('offline'));
    mockApi.allergens.mockResolvedValue(guide(['peanuts', 'tree_nuts']));
    await answer('Nut Allergy');
    expect(await screen.findByText(HIDDEN)).toBeTruthy();
    await waitFor(() => expect(client.getQueryState(['recipes'])?.status).toBe('error'));
    expect(screen.queryByText("Couldn't load recipes")).toBeNull(); // the page says nothing of the failed read
    expect(shown()).not.toContain('Peanut satay');
  });
  it('W1c: Saved, opened again after the allergy was saved', async () => {
    mockApi.saved.mockResolvedValue({ data: [SATAY, BEANS] });
    await signIn({ dietary_restrictions: [] });
    await draw(Page);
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
  it('W1d: saved on Edit profile, then Recipes opened with the list of before', async () => {
    await signIn({ diet_restrictions: ['Nut Allergy'] });
    client.setQueryData(['recipes'], LIST);
    client.setQueryData(['recipes', 'allergens'], guide([]).data);
    refreshRecipeReads(client);
    mockApi.list.mockImplementation(never);
    mockApi.allergens.mockResolvedValue(guide(['peanuts', 'tree_nuts']));
    await draw(Page);
    expect(await screen.findByText(HIDDEN)).toBeTruthy();
    expect(shown()).not.toContain('Peanut satay');
  });
});

it('W2: "None" on the sheet, then a new sign-in with the empty list of the server: asked again by the line, not by the sheet', async () => {
  await AsyncStorage.setItem('lean_onboarding_done', 'true');
  await AsyncStorage.setItem('allergy_prompt_shown', 'true');
  await signIn({ dietary_restrictions: [] });
  await draw(Shipped);
  await answer('None');
  expect(button(ASK)).toBeNull();
  await screen.unmount();
  await signIn({ dietary_restrictions: [] });
  await draw(Shipped);
  expect(button(ASK)).toBeTruthy();
  expect(button('Set this up later')).toBeNull();
  expect(shown()).toHaveLength(4);
});

it('W3: "Show all" with an allergy and two diets: the diet goes, the line about the allergy stays and nothing is asked of the server', async () => {
  mockApi.list.mockResolvedValue({ data: [PORK, SHRIMP, BEANS] });
  mockApi.allergens.mockResolvedValue(guide(['peanuts', 'tree_nuts']));
  await signIn({ diet_type: 'vegetarian', diet_restrictions: ['Nut Allergy', 'kosher'] });
  await draw(Shipped);
  expect(shown()).toEqual(['Bean bowl']);
  await fireEvent.press(button('Vegetarian only, as on your profile. Show all')!);
  expect(shown()).toEqual(['Pulled pork', 'Shrimp tacos', 'Bean bowl']);
  expect(screen.getByText(HIDDEN)).toBeTruthy();
  expect(mockApi.list).toHaveBeenCalledTimes(1);
  expect(mockApi.update).not.toHaveBeenCalled();
});

it('W4: fish and kosher: one line, shellfish and pork out; after "Show all" both are there', async () => {
  await signIn({ diet_type: 'pescatarian', dietary_restrictions: ['kosher'] });
  await draw(Shipped);
  expect(shown()).toEqual(['Bean bowl']);
  await fireEvent.press(button('Fish, no meat, as on your profile. Show all')!);
  expect(shown()).toEqual(expect.arrayContaining(['Shrimp tacos', 'Pulled pork']));
});

it('X1: a sign-up answer the phone did not get (its last read failed) is not lost by the sheet', async () => {
  // ConsultationOnboardingNavigator writes null; the server's row holds halal. The guide has no allergen to name.
  await signIn({ onboardingCompleted: true, dietary_restrictions: null });
  await draw(Shipped);
  await answer('Nut Allergy');
  expect(JSON.stringify(mockApi.update.mock.calls)).toMatch(/halal|Halal/);
});

it('X2: a failed save, then "Set this up later": the notice goes', async () => {
  mockApi.update.mockRejectedValue(new Error('offline'));
  await signIn({ dietary_restrictions: [] });
  await draw(Shipped);
  await answer('Nut Allergy');
  expect(await screen.findByText("Couldn't save")).toBeTruthy();
  await fireEvent.press(button(ASK)!);
  await fireEvent.press(button('Set this up later')!);
  await tick();
  expect(screen.queryByText("Couldn't save")).toBeNull();
});

it.each(['snacks', 'cook ahead', 'Breakfast', 'high protein', 'gluten free', 'dairy free'])('X3: the words of a chip typed in the search find what the chip finds: %s', async (words) => {
  mockApi.list.mockResolvedValue({ data: [recipe('One', ['snack', 'meal-prep', 'breakfast', 'high-protein', 'gluten-free', 'dairy-free'])] });
  await signIn({ diet_restrictions: [] });
  await draw(Shipped);
  await fireEvent.changeText(screen.getByLabelText('Search recipes'), words);
  expect(shown()).toEqual(['One']);
});

describe('the real 80, tags and minutes alone', () => {
  const ROWS = [[["breakfast","vegetarian","pescatarian","gluten-free","quick"],5,0,["peanuts","dairy","tree_nuts","soy"],["tree_nuts","soy"]],[["breakfast","vegetarian","pescatarian"],10,15,["dairy","eggs","gluten","tree_nuts","soy","sesame"],["tree_nuts","soy","sesame"]],[["breakfast","vegetarian","pescatarian","meal-prep","overnight"],10,0,["dairy","gluten"],["gluten"]],[["breakfast","vegetarian","pescatarian","dairy-free","quick"],5,5,["eggs","gluten"],["gluten"]],[["lunch","high-protein","quick"],5,10,["dairy","fish","soy","gluten"],["fish","soy","gluten"]],[["lunch","dairy-free","high-protein","meal-prep","has-beef"],10,15,["soy","gluten"],[]],[["dinner","high-protein","meal-prep","has-beef"],5,25,["eggs","gluten","dairy","soy"],["dairy","soy"]],[["breakfast","vegetarian","pescatarian","meal-prep","overnight"],5,0,["dairy","gluten"],["gluten"]],[["breakfast","vegetarian","pescatarian","gluten-free","high-protein","quick","meal-prep"],10,0,["dairy"],[]],[["lunch","vegetarian","pescatarian","quick","meal-prep"],5,5,["dairy","gluten","soy","sesame"],["soy","sesame"]],[["lunch","vegetarian","vegan","pescatarian","dairy-free","gluten-free","meal-prep"],10,20,[],[]],[["breakfast","vegetarian","vegan","pescatarian","dairy-free","quick"],5,5,["tree_nuts","soy","peanuts","gluten"],["peanuts","gluten"]],[["breakfast","high-protein","quick","has-pork"],5,5,["dairy","eggs","gluten","soy","sesame"],["soy","sesame"]],[["breakfast","vegetarian","pescatarian","gluten-free","meal-prep"],20,15,["dairy","eggs","soy"],["soy"]],[["dinner","high-protein"],15,20,["dairy","gluten","soy","sesame"],["soy","sesame"]],[["dinner","meal-prep","has-pork"],5,25,["dairy","soy","gluten"],["dairy","soy","gluten"]],[["breakfast","vegetarian","pescatarian","gluten-free","high-protein","quick"],5,5,["dairy","eggs","soy"],["soy"]],[["dinner","high-protein","meal-prep"],15,20,["gluten","dairy","soy"],["dairy","soy"]],[["dinner","meal-prep"],5,25,["dairy","soy","gluten"],["soy","gluten"]],[["dinner","high-protein","meal-prep"],10,15,["dairy","soy","gluten"],["dairy","soy","gluten"]],[["lunch","high-protein","quick"],5,5,["dairy","soy","gluten"],["dairy","soy","gluten"]],[["dinner","dairy-free","high-protein","meal-prep"],15,15,["soy","gluten"],[]],[["snack","vegetarian","pescatarian","dairy-free","gluten-free","quick","meal-prep"],15,0,["eggs","soy"],["soy"]],[["dinner","vegetarian","pescatarian"],15,15,["dairy","gluten"],["gluten"]],[["dinner","vegetarian","pescatarian","meal-prep"],5,20,["dairy","gluten","eggs","fish","soy"],["eggs","fish","soy"]],[["breakfast","vegetarian","vegan","pescatarian","dairy-free","meal-prep","overnight"],10,0,["tree_nuts","soy","peanuts","gluten"],["peanuts","gluten"]],[["lunch","vegetarian","vegan","pescatarian","dairy-free","meal-prep"],20,10,["sesame","gluten"],[]],[["lunch","pescatarian","dairy-free","gluten-free","quick"],20,0,["fish","soy"],["soy"]],[["lunch","gluten-free","meal-prep"],20,10,["dairy","eggs","soy"],["soy"]],[["dinner","pescatarian","high-protein"],20,10,["dairy","eggs","fish","soy","gluten"],["soy","gluten"]],[["snack","vegetarian","pescatarian","quick"],5,0,["dairy","peanuts","tree_nuts","soy","sesame","gluten"],["peanuts","tree_nuts","soy","sesame","gluten"]],[["snack","vegetarian","pescatarian","quick"],5,10,["dairy","soy","gluten"],[]],[["breakfast","vegetarian","pescatarian","gluten-free","quick"],5,5,["dairy","eggs"],[]],[["breakfast","vegetarian","vegan","pescatarian","dairy-free","gluten-free","quick"],5,0,["soy"],[]],[["lunch","meal-prep"],10,15,["dairy","soy","gluten"],["dairy","soy","gluten"]],[["lunch","quick","has-pork"],5,5,["dairy","soy","gluten"],["soy","gluten"]],[["dinner","pescatarian","dairy-free","high-protein"],20,15,["fish","soy","sesame","gluten"],[]],[["snack","vegetarian","vegan","pescatarian","dairy-free","gluten-free","quick","meal-prep"],15,5,[],[]],[["lunch","pescatarian","dairy-free","gluten-free","quick"],15,0,["fish","soy"],["soy"]],[["breakfast","vegetarian","pescatarian","gluten-free","high-protein","quick"],10,10,["dairy","eggs","soy"],["soy"]],[["snack","vegetarian","pescatarian","gluten-free","quick"],5,0,["dairy"],[]],[["lunch","vegetarian","vegan","pescatarian","dairy-free","gluten-free","meal-prep"],20,30,[],[]],[["dinner","high-protein","meal-prep","has-beef"],15,10,["eggs","gluten","dairy","soy","sesame"],["dairy","soy","sesame"]],[["dinner","high-protein","meal-prep","has-beef"],15,25,["eggs","fish","gluten","dairy","soy","sesame"],["dairy","soy","sesame"]],[["breakfast","vegetarian","pescatarian","quick"],5,5,["dairy","gluten"],["gluten"]],[["snack","vegetarian","pescatarian","quick"],10,5,["peanuts","dairy","gluten","tree_nuts","soy","sesame"],["tree_nuts","soy","sesame"]],[["snack","vegetarian","pescatarian","gluten-free","quick","meal-prep"],10,0,["peanuts","dairy","tree_nuts","soy"],["tree_nuts","soy"]],[["snack","vegetarian","vegan","pescatarian","dairy-free","gluten-free","quick"],5,0,["peanuts","soy","tree_nuts"],["tree_nuts"]],[["breakfast","vegetarian","pescatarian","meal-prep","overnight"],5,0,["peanuts","dairy","tree_nuts","soy","gluten"],["tree_nuts","soy","gluten"]],[["dinner","dairy-free","high-protein","meal-prep","has-pork"],20,15,["eggs","soy","sesame","gluten"],[]],[["breakfast","vegetarian","pescatarian","gluten-free","quick"],5,15,["dairy","eggs"],[]],[["snack","vegetarian","pescatarian"],5,35,["dairy","eggs","soy","gluten"],["eggs","soy","gluten"]],[["dinner","vegetarian","vegan","pescatarian","meal-prep"],20,25,["dairy","soy","gluten"],["dairy","soy","gluten"]],[["dinner","dairy-free","gluten-free","meal-prep","has-pork"],5,30,[],[]],[["lunch","pescatarian","high-protein"],10,0,["tree_nuts","dairy","eggs","fish","gluten","peanuts","soy","sesame"],["peanuts","soy","sesame"]],[["lunch","pescatarian","quick"],5,0,["eggs","fish","gluten","dairy","soy","sesame"],["dairy","soy","sesame"]],[["dinner","pescatarian","high-protein"],15,20,["shellfish","gluten","dairy","soy","sesame"],["dairy","soy","sesame"]],[["dinner","meal-prep","has-beef"],10,20,["dairy","fish","gluten","soy"],["soy"]],[["dinner","dairy-free","high-protein","meal-prep"],15,130,["gluten","tree_nuts"],["tree_nuts"]],[["dinner","dairy-free","gluten-free","high-protein","meal-prep"],15,180,[],[]],[["dinner","high-protein","meal-prep"],20,30,["dairy","soy","gluten"],["dairy","soy","gluten"]],[["dinner","pescatarian","dairy-free","gluten-free","high-protein","quick"],5,5,["eggs","fish","soy"],["soy"]],[["dinner","gluten-free","high-protein","meal-prep"],15,25,["dairy","eggs","soy"],["soy"]],[["dinner","vegetarian","vegan","pescatarian","dairy-free","quick","meal-prep"],5,10,["soy","gluten"],[]],[["dinner","dairy-free","high-protein","quick","meal-prep","has-pork"],5,10,["soy","gluten"],["soy","gluten"]],[["lunch","vegetarian","vegan","pescatarian","dairy-free","gluten-free","quick","meal-prep"],5,5,[],[]],[["dinner","vegetarian","vegan","pescatarian","dairy-free","gluten-free","meal-prep"],10,35,[],[]],[["breakfast","vegetarian","vegan","pescatarian","dairy-free","quick"],5,15,["soy","gluten"],["gluten"]],[["snack","vegetarian","pescatarian","gluten-free","quick"],5,0,["dairy"],[]],[["dinner","vegetarian","pescatarian","meal-prep"],10,25,["dairy","gluten","eggs","soy"],["eggs","soy"]],[["lunch","pescatarian","dairy-free","gluten-free","quick","meal-prep"],10,0,["eggs","fish","soy"],["soy"]],[["lunch","pescatarian","quick"],5,5,["dairy","eggs","fish","gluten","soy","sesame"],["soy","sesame"]],[["lunch","pescatarian","dairy-free","high-protein","quick"],15,0,["fish","soy","sesame","gluten","shellfish"],["shellfish"]],[["lunch","high-protein","quick"],10,0,["dairy","gluten","soy","sesame"],["soy","sesame"]],[["dinner","gluten-free","high-protein","meal-prep"],20,25,["dairy"],[]],[["dinner","high-protein","meal-prep","has-beef"],10,30,["dairy","soy","gluten"],["soy","gluten"]],[["breakfast","vegetarian","pescatarian","gluten-free","meal-prep"],20,30,["dairy","eggs","soy"],["soy"]],[["breakfast","vegetarian","pescatarian","dairy-free","gluten-free","quick"],5,5,["eggs","soy"],["soy"]],[["lunch","high-protein","quick","meal-prep"],5,15,["dairy","soy","gluten"],["dairy","soy","gluten"]],[["dinner","pescatarian","dairy-free","gluten-free","high-protein"],10,15,["fish","soy"],["soy"]]] as [string[], number, number, string[], string[]][];
  const eighty: LibraryRecipe[] = ROWS.map(([tags, prep, cook, allergens, may], i) => ({ id: `r${i}`, title: `r${i}`, library_key: `tgp/r${String(i).padStart(2, '0')}`, created_by_id: null, tags, prep_time_min: prep, cook_time_min: cook, allergens, allergens_may_contain: may, allergens_declared: true }));
  const sams = [1, 2].map((i): LibraryRecipe => ({ id: `s${i}`, title: `s${i}`, library_key: null, created_by_id: 'sam', tags: ['dinner', 'has-pork'] }));
  const HOURS = [7 * 60, 10 * 60 + 29, 12 * 60, 16 * 60, 17 * 60 + 30, 22 * 60];
  const PEOPLE: [string, Parameters<typeof dietOf>[0], string[]][] = [['Jordan', {}, []], ['Ana', { diet_type: 'vegetarian', diet_restrictions: ['Nut Allergy'] }, ['peanuts', 'tree_nuts']], ['kosher', { dietary_restrictions: ['kosher'] }, []]];
  it.each(PEOPLE)('80: %s: six hours, with and without a coach, five days: each stands once, the five can be eaten within the hour and change', (name, profile, avoid) => {
    const fits = forDiet([...sams, ...eighty.filter((r) => !r.allergens!.some((a) => avoid.includes(a)))], dietOf(profile));
    for (const minute of HOURS) for (const coachId of ['sam', null]) {
      const meal = mealOfHour(minute);
      const can = fits.filter((r) => r.library_key && r.tags!.includes(meal) && !r.tags!.includes('overnight') && r.prep_time_min! + r.cook_time_min! <= 60);
      let before = '';
      for (let day = 359; day < 364; day++) {
        const rows = recipeRows(fits, { coachId, coachHeading: 'From Sam', meal, day });
        const ids = rows.flatMap((row) => ('recipe' in row ? [row.recipe.id] : []));
        expect([...ids].sort()).toEqual(fits.map((r) => r.id).sort());
        const from = rows.findIndex((row) => 'heading' in row && row.heading.startsWith('For '));
        const five = rows.slice(from + 1, from + 1 + Math.min(5, can.length)).map((row) => ('recipe' in row ? row.recipe : null)!);
        expect(five.every((r) => can.includes(r))).toBe(true);
        expect(new Set(five).size).toBe(Math.min(5, can.length));
        const places = five.map((r) => can.indexOf(r));
        if (can.length >= 10) expect(places.every((p) => !places.includes(p + 1))).toBe(true);
        if (can.length > 5) expect(places.join()).not.toBe(before);
        before = places.join();
      }
    }
    expect(fits.length).toBeGreaterThan(name === 'Ana' ? 30 : 60);
  });
});
