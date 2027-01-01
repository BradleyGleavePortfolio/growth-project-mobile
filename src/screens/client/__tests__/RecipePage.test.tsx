/** RECIPE-PAGE-M and SHOP-V1-M: a recipe's own page. Its food goes on the shopping list with one tap, a serving of it is logged, its allergens are said truly. */
import React from 'react';
import { Alert, AppState, Dimensions } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import RecipeDetailScreen from '../RecipeDetailScreen';
import { tick } from '../grocery/changes';
import { allAnswered } from '../../../testSupport/answers';

const mockOn: Record<string, (() => void)[]> = { blur: [], focus: [] };
const mockNav = { goBack: jest.fn(), navigate: jest.fn(), isFocused: () => true, addListener: (event: string, run: () => void) => { mockOn[event].push(run); return () => { mockOn[event] = mockOn[event].filter((own) => own !== run); }; } };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: { recipeId: 'r1' } }), useFocusEffect: () => undefined, useIsFocused: () => true }));
const mockApi = { recipe: jest.fn(), bulk: jest.fn(), create: jest.fn(), log: jest.fn(), list: jest.fn(), put: jest.fn(), change: jest.fn(), lists: jest.fn(), remove: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, recipesApi: { getById: () => mockApi.recipe(), save: jest.fn(), unsave: jest.fn() }, listsApi: { bulkAdd: (...a: unknown[]) => mockApi.bulk(...a),
    getOneList: () => mockApi.list(), putRecipeOnOneList: (id: string) => mockApi.put(id), changeOneList: (body: unknown) => mockApi.change(body), getList: (type: string) => mockApi.lists(type), deleteItem: (id: string) => mockApi.remove(id) },
  foodApi: { create: (...a: unknown[]) => mockApi.create(...a) }, logApi: { logFood: (...a: unknown[]) => mockApi.log(...a), deleteEntry: async () => ({ data: {} }) } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.useFakeTimers({ now: new Date(2026, 11, 4, 17, 42), doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] }); // only Date is faked
afterAll(() => jest.useRealTimers());

const SOURCE = 'One-Pot Meals, November 2022, US Department of Veterans Affairs';
const LINES = [
  { name: 'olive oil', amount: '2 tbsp', note: null, size: null, grams: 27, quantity: 2, unit: 'tbsp' }, { name: 'onion', amount: '1/2 cup', note: 'diced', size: null, grams: 80, quantity: 0.5, unit: 'cup' },
  { name: 'black beans', amount: '1 can', note: '15 oz, drained', size: '15 oz', grams: 250, quantity: 1, unit: 'can' }, { name: 'water', amount: '1/2 cup', note: null, size: null, grams: 120, quantity: 0.5, unit: 'cup' },
];
/** As an older server sends a recipe a coach wrote. */
const coachs = { id: 'r1', title: 'Skillet', description: 'One pan.', prep_time_min: 20, cook_time_min: 25, servings: 4, calories: 511, protein: 35.9, carbs: 43.4, fat: 22.4, tags: ['dinner', 'high-protein'], isSaved: false,
  ingredients: ['2 tbsp olive oil (27 g)', '1/2 cup onion (80 g), diced', '1 can black beans (250 g), 15 oz, drained', '1/2 cup water (120 g)'], instructions: ['Heat the oil.'], allergens: ['dairy'], allergens_declared: true, created_by_id: 'sam' };
const apps = { ...coachs, library_key: 'tgp/skillet', created_by_id: null, fiber: 10, source_name: SOURCE, allergens: ['dairy', 'gluten'], allergens_may_contain: ['gluten'], ingredient_lines: LINES };

let client: QueryClient;
async function open(recipe: object | null = apps) {
  if (recipe) mockApi.recipe.mockResolvedValue({ data: recipe });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider>);
  if (recipe) await screen.findByRole('header', { name: 'Skillet' });
}
const clock = (hour: number, minute = 0, day = 4) => jest.setSystemTime(new Date(2026, 11, day, hour, minute));
const come = async () => act(async () => { [...mockOn.blur, ...mockOn.focus].forEach((run) => run()); });
const mockFront = new Set<(state: 'active') => void>();
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((event: string, run: () => void) => { if (event === 'change') mockFront.add(run); return { remove: () => mockFront.delete(run) }; }) as never);
  clock(17, 42);
  mockApi.create.mockResolvedValue({ data: { id: 'food-1' } });
  mockApi.log.mockResolvedValue({ data: { id: 'entry-1' } });
  // A server with the one list, and nothing on it.
  onList = []; bought = [];
  mockApi.list.mockImplementation(async () => ({ data: { date: '2026-12-04', meals: [], recipes: onList.length ? [{ id: 'r1', title: 'Skillet', servings: 4, foods: 2, open: onList.filter((id) => !bought.includes(id)).length }] : [], items: onList.map((id) => ({ ...FOOD, id, is_checked: bought.includes(id) })) } }));
  mockApi.put.mockImplementation(async () => { onList = ['a', 'b']; bought = []; return { data: { added: 2 } }; });
  mockApi.change.mockImplementation(async ({ ids, off, is_checked }: { ids: string[]; off?: boolean; is_checked?: boolean }) => {
    if (off) onList = onList.filter((id) => !ids.includes(id));
    if (is_checked !== undefined) bought = [...bought.filter((id) => !ids.includes(id)), ...(is_checked ? ids : [])]; // the server remembers a tick
    return { data: { changed: ids.length } };
  });
});
let onList: string[] = [];
let bought: string[] = [];
const FOOD = { name: 'onion', quantity: 1, unit: 'cup', size: null, grams: null, words: null, is_checked: false, meal_id: null, recipe_id: 'r1', added_at: null };
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
/** The link, the sheet and its button: one tap more than before (the owner, #CABO-E15). */
const logs = async (meal: string) => { await press('Log a serving'); await fireEvent.press(screen.getByText(`Log to ${meal}`)); };

it.each([[10, 29, 'breakfast', 'breakfast'], [10, 30, 'lunch', 'lunch'], [15, 0, 'snacks', 'snack'], [17, 0, 'dinner', 'dinner'], [21, 0, 'snacks', 'snack']])(
  '1: at %i:%i "Log a serving" opens at %s, and that is what is logged', async (hour, minute, words, meal) => {
    clock(hour, minute);
    await open();
    await logs(words);
    await screen.findByText(`Added to today's ${words}.`);
    expect(mockApi.create.mock.calls[0][0]).toMatchObject({ name: 'Skillet', calories: 511, protein_g: 35.9, carbs_g: 43.4, fat_g: 22.4 });
    expect(mockApi.log.mock.calls[0][0]).toMatchObject({ date: '2026-12-04', meal_type: meal, original_quantity: 1, original_unit: 'serving' });
  });
it('1: back in view the page reads the clock again, and logs to the meal and the day of now', async () => {
  await open();
  clock(8, 0, 5);
  await act(async () => { [...mockFront].forEach((run) => run('active')); });
  await logs('breakfast');
  await screen.findByText("Added to today's breakfast.");
  expect(mockApi.log.mock.calls[0][0]).toMatchObject({ date: '2026-12-05', meal_type: 'breakfast' });
});
it('1: the page stands open over midnight: what was logged before it is no longer called today', async () => {
  jest.setSystemTime(new Date(2026, 11, 4, 23, 59, 59, 900));
  await open();
  await logs('snacks');
  await screen.findByText("Added to today's snacks.");
  clock(0, 0, 5);
  await screen.findByText("Added to yesterday's snacks.");
  await fireEvent.press(screen.getByText('Undo'));
  expect(await screen.findByText("Removed from yesterday's snacks.")).toBeTruthy();
});
it('2: "Log a serving" opens the sheet with the servings, and logs nothing by itself', async () => {
  await open();
  await press('Log a serving');
  expect(mockApi.create).not.toHaveBeenCalled();
  expect(screen.getByText("Adds one entry to today's food log. The numbers follow the servings; change any that differ.")).toBeTruthy();
  expect(screen.getByText('Servings')).toBeTruthy();
});

it('5, 6 and 9: the numbers, two metas and no tags; each ingredient in its row and as one sentence; the source at the end', async () => {
  const text = (fontScale: number) => { const window = { ...Dimensions.get('window'), fontScale }; Dimensions.set({ window, screen: window }); };
  text(1);
  await open();
  const numbers = within(screen.getByTestId('recipe-numbers'));
  for (const words of ['511', 'kcal', '36 g', 'Protein', '43 g', 'Carbs', '22 g', 'Fat', '10 g', 'Fiber']) expect(numbers.getByText(words)).toBeTruthy();
  for (const words of ['45 min', '4 servings', 'INGREDIENTS FOR 4 SERVINGS', 'Onion', '1/2 cup', 'diced', '80 g', '15 oz, drained', `From ${SOURCE}. The steps are written new for TGP. The agency does not endorse this app.`]) expect(screen.getAllByText(words).length).toBeGreaterThan(0);
  for (const words of [/min prep/, 'high-protein', 'dinner']) expect(screen.queryByText(words)).toBeNull();
  expect(screen.getByLabelText('Onion, 1/2 cup, 80 g, diced')).toBeTruthy();
  await act(async () => text(1.3)); // large text: one column, the grams beside the amount
  expect([screen.queryByText('1/2 cup') === null, screen.getByText('1/2 cup, 80 g') !== null]).toEqual([true, true]);
});
describe('SHOP-V1-M: one green button, and the same place once the recipe is on the list', () => {
  it('ten taps put it there once; "On your list" opens the list', async () => {
    await open();
    const add = screen.getByRole('button', { name: 'Add to shopping list' });
    await act(async () => { for (let i = 0; i < 10; i += 1) add.props.onClick({ stopPropagation: () => undefined, persist: () => undefined }); });
    await press((await screen.findByRole('button', { name: 'On your list' })).props.accessibilityLabel);
    expect(mockApi.put.mock.calls).toEqual([['r1']]);
    expect(mockNav.navigate).toHaveBeenCalledWith('GroceryList');
    expect(screen.queryByRole('button', { name: 'Add to shopping list' })).toBeNull();
    expect(mockApi.bulk).not.toHaveBeenCalled();
  });
  it('while some of its food is bought or gone it can be put on again; only with all of it there it is on the list', async () => {
    onList = ['b'];
    await open();
    await allAnswered(client);
    expect(screen.queryByRole('button', { name: 'On your list' })).toBeNull();
    await press('Add to shopping list');
    expect(await screen.findByRole('button', { name: 'On your list' })).toBeTruthy();
    await act(async () => tick(client, ['a'], true, true)); // bought on the list page, also without a signal
    expect(screen.getByRole('button', { name: 'Add to shopping list' })).toBeTruthy();
    await allAnswered(client); // and it stays so once the server has the tick and the list is read anew
    expect(screen.getByRole('button', { name: 'Add to shopping list' })).toBeTruthy();
    expect(mockApi.change.mock.calls).toEqual([[{ ids: ['a'], is_checked: true }]]);
  });
  it('"Take off" works at once, also without a signal; Undo brings it back and nothing was sent', async () => {
    onList = ['a', 'b'];
    await open();
    await screen.findByRole('button', { name: 'On your list' });
    mockApi.change.mockRejectedValue(new Error('Network Error'));
    await press('Take off Skillet');
    expect([screen.getByText('Skillet is off the list.'), screen.getByRole('button', { name: 'Add to shopping list' })]).toHaveLength(2);
    await press('Undo');
    expect(screen.getByRole('button', { name: 'On your list' })).toBeTruthy();
    expect(mockApi.change).not.toHaveBeenCalled();
  });
  it('put on again right after "Take off": the old food goes first, then it is there anew', async () => {
    onList = ['a', 'b'];
    await open();
    await screen.findByRole('button', { name: 'On your list' });
    await press('Take off Skillet');
    await press('Add to shopping list');
    await screen.findByRole('button', { name: 'On your list' });
    expect(mockApi.change.mock.calls).toEqual([[{ ids: ['a', 'b'], off: true }]]);
    expect(mockApi.change.mock.invocationCallOrder[0]).toBeLessThan(mockApi.put.mock.invocationCallOrder[0]);
  });
  it('without a signal it says that nothing was added, and the button works again', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockApi.put.mockRejectedValueOnce(new Error('Network Error'));
    await open();
    await press('Add to shopping list');
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not add the ingredients', 'Nothing was added to your shopping list. Try again.'));
    await press('Add to shopping list');
    expect(await screen.findByRole('button', { name: 'On your list' })).toBeTruthy();
  });
  it('a server without the one list (404): the food goes to the grocery list once, is seen there and comes off it', async () => {
    let rows: { id: string; name: string; source_recipe_id: string }[] = [];
    mockApi.list.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 404 } }));
    mockApi.lists.mockImplementation(async (type) => ({ data: type === 'grocery' ? rows : [] }));
    mockApi.bulk.mockImplementation(async (_type, items: { name: string; source_recipe_id: string }[]) => { rows = items.map((item, i) => ({ ...item, id: `g${i}` })); return { data: { added: items.length } }; });
    await open();
    await press('Add to shopping list');
    await screen.findByRole('button', { name: 'On your list' });
    expect(mockApi.bulk.mock.calls).toEqual([['grocery', [{ name: 'olive oil', quantity: 2, unit: 'tbsp', source_recipe_id: 'r1' }, { name: 'onion', quantity: 0.5, unit: 'cup', source_recipe_id: 'r1' },
      { name: 'black beans, 15 oz', quantity: 1, unit: 'can', source_recipe_id: 'r1' }]]]);
    await press('Take off Skillet');
    expect([screen.getByRole('button', { name: 'Add to shopping list' }), screen.getByText('Skillet is off the list.')]).toHaveLength(2);
    expect([mockApi.put.mock.calls.length, mockApi.remove.mock.calls.length]).toEqual([0, 0]);
  });
});
it("8: an app's recipe says what it contains and may contain; under every recipe stands to read the labels", async () => {
  await open();
  expect([screen.getByText('Contains dairy. May contain gluten.'), screen.getByText('Brands differ. Read the labels before you cook.')]).toHaveLength(2);
  expect(screen.queryByText('Check the ingredients below before you cook.')).toBeNull();
});
it('11: an older server: whole lines as written, no fiber, no source, and it logs all the same', async () => {
  await open(coachs);
  for (const line of coachs.ingredients) expect(screen.getByText(line)).toBeTruthy();
  expect([screen.getByText('Contains dairy.'), screen.getByText('Brands differ. Read the labels before you cook.')]).toHaveLength(2);
  expect([screen.queryByText('Fiber') === null, screen.queryByText(/^From /) === null]).toEqual([true, true]);
  await logs('dinner');
  expect(await screen.findByText("Added to today's dinner.")).toBeTruthy();
});

/** Opened from the list: its copy has no parts of the ingredients (GET /recipes sends none), and the page's own answer comes later. */
async function fromList(answer: Promise<{ data: object }>, copy: object = apps) {
  const { ingredient_lines: _lines, isSaved: _saved, ...listed } = copy as typeof apps;
  mockApi.recipe.mockReturnValue(answer);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(['recipes'], [listed]);
  await render(<QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider>);
}
describe('C2 of #1357: the ingredients do not change shape after the page has opened', () => {
  const whole = () => coachs.ingredients.filter((line) => screen.queryByText(line) !== null).length;
  it('quiet lines until the parts are there', async () => {
    let answer: (value: { data: object }) => void = () => undefined;
    await fromList(new Promise((done) => { answer = done; }));
    expect(screen.getByText('Contains dairy. May contain gluten.')).toBeTruthy(); // the rest of the page stands at once
    expect(screen.getByLabelText('Loading ingredients')).toBeTruthy();
    expect(whole()).toBe(0);
    await act(async () => answer({ data: apps }));
    expect(await screen.findByLabelText('Onion, 1/2 cup, 80 g, diced')).toBeTruthy();
    expect([whole(), !!screen.queryByLabelText('Loading ingredients')]).toEqual([0, false]);
  });
  it('SHOP-V1-M: on a server without the one list, a tap while they are coming waits and sends the parts, not the whole lines', async () => {
    mockApi.list.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 404 } }));
    mockApi.lists.mockResolvedValue({ data: [] });
    let answer: (value: { data: object }) => void = () => undefined;
    await fromList(new Promise((done) => { answer = done; }));
    await press('Add to shopping list');
    await act(async () => undefined);
    expect(mockApi.bulk).not.toHaveBeenCalled();
    await act(async () => answer({ data: apps }));
    await waitFor(() => expect(mockApi.bulk.mock.calls[0]?.[1][0]).toEqual({ name: 'olive oil', quantity: 2, unit: 'tbsp', source_recipe_id: 'r1' }));
  });
  it('without a connection the whole lines of the copy stand', async () => {
    await fromList(Promise.reject(new Error('down')));
    await waitFor(() => expect(whole()).toBe(4));
    expect(screen.queryByLabelText('Loading ingredients')).toBeNull();
  });
  it("a coach's recipe has no parts on any server: its lines stand at once", async () => {
    await fromList(new Promise(() => undefined), coachs);
    expect([whole(), !!screen.queryByLabelText('Loading ingredients')]).toEqual([4, false]);
  });
});

const refused = (code?: string) => Object.assign(new Error('x'), { response: { status: 404, data: { error: code } } });
it.each([
  ['gone', refused(), 'This recipe is no longer available.', false], ['hidden', refused('RECIPE_HIDDEN_FOR_ALLERGENS'), 'This recipe is hidden because it lists an allergen saved on your profile.', false],
  ['failed', new Error('Network Error'), 'Could not load this recipe. Check your connection and try again.', true],
])('11: %s: the words of today and nothing to log', async (_, error, words, again) => {
  mockApi.recipe.mockRejectedValue(error);
  await open(null);
  expect(await screen.findByText(words)).toBeTruthy();
  expect(screen.queryByText('Try again') !== null).toBe(again);
  expect([screen.queryByTestId('recipe-foot') === null, screen.queryByText(/Log a serving|Add to shopping list/) === null]).toEqual([true, true]);
});
it('11: loading: nothing to log yet', async () => {
  mockApi.recipe.mockReturnValue(new Promise(() => undefined));
  await open(null);
  expect(screen.getByLabelText('Loading')).toBeTruthy();
  expect(screen.queryByTestId('recipe-foot')).toBeNull();
});
it('11: an allergy saved elsewhere while the page is open: back in view the recipe and its button are gone', async () => {
  await open();
  mockApi.recipe.mockRejectedValue(refused('RECIPE_HIDDEN_FOR_ALLERGENS'));
  await come();
  expect(await screen.findByText('This recipe is hidden because it lists an allergen saved on your profile.')).toBeTruthy();
  expect([screen.queryByTestId('recipe-foot') === null, screen.queryByText('Skillet') === null]).toEqual([true, true]);
});
