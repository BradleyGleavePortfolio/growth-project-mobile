/**
 * SHOP-V1-M on the real pages (the owner's drawing, frames 4 to 9): the one list beside the recipes. The server is a small one in
 * memory that keeps the list as GET, PATCH and PUT /me/shopping-list of growth-project-backend do, with the recipes' own amounts.
 */
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { listsApi, prepGuideApi } from '../../../services/api';
import { allAnswered } from '../../../testSupport/answers';
import { signOutQueues } from '../../../services/signOutQueues';
import { authEvents } from '../../../utils/authEvents';
import '../../../hooks/useGroceryChangesSync';
import PrepGuideScreen from '../PrepGuideScreen';
import ShopTabs from '../ShopTabs';
import { FoodDayMenu } from '../kitchen/KitchenMenu';
import { mealDoor } from '../mealplan/planMeal';
import { oneListHere } from '../grocery/oneList';
import type { OneList, PlannedMeal, ShopItem } from '../grocery/oneList';

const mockNav = { goBack: jest.fn(), navigate: jest.fn(), isFocused: () => true, addListener: () => () => undefined };
let mockRoute = 'GroceryList';
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ name: mockRoute }) }));
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'maya', profile: {} }) }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => ({ id: 'maya' }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: {}, profileApi: {},
  prepGuideApi: { getWeeklyGuide: jest.fn() },
  listsApi: { getOneList: jest.fn(), changeOneList: jest.fn(), putRecipeOnOneList: jest.fn(), getList: jest.fn(), addItem: jest.fn(), bulkAdd: jest.fn() },
  recipesApi: { list: async () => ({ data: [{ id: 'skillet', title: 'Turkey Sweet Potato Skillet', calories: 511, protein: 36, carbs: 43, fat: 22, tags: ['dinner'], allergens: [], library_key: 'a' }] }), listSaved: async () => ({ data: [] }), allergens: async () => ({ data: {} }) },
}));

const food = (id: string, name: string, more: Partial<ShopItem> = {}): ShopItem => ({ id, name, quantity: null, unit: '', size: null, grams: null, words: null, is_checked: false, meal_id: null, recipe_id: null, added_at: null, ...more });
const meal = (id: string, day: string, slot_label: string, name: string): PlannedMeal => ({ id, day, slot_label, name, recipe_id: null, servings: 1, off: false });
/** Chili on two days and muffins on one, a chosen skillet, two typed items. */
const week = (): Omit<OneList, 'began'> => ({
  date: '2027-01-27',
  meals: [meal('m1', '2027-01-28', 'lunch', 'Beef and Bean Chili'), meal('m2', '2027-01-29', 'lunch', 'Beef and Bean Chili'), meal('m3', '2027-01-31', 'breakfast', 'Egg Muffins')],
  recipes: [{ id: 'skillet', title: 'Turkey Sweet Potato Skillet', servings: 4, foods: 3, open: 3 }],
  items: [
    food('t1', 'Paper towels, 2 rolls', { quantity: 1 }), food('t2', 'Coffee', { quantity: 1 }),
    food('a1', 'kidney beans', { quantity: 0.75, unit: 'can', size: '15 oz', meal_id: 'm1' }), food('a2', 'kidney beans', { quantity: 1, unit: 'can', size: '15 oz', meal_id: 'm2' }),
    food('b1', 'onion', { quantity: 0.5, unit: 'cup', grams: 80, meal_id: 'm1' }), food('b2', 'onion', { quantity: 0.5, unit: 'cup', grams: 80, meal_id: 'm2' }), food('b3', 'onion', { quantity: 1, unit: 'cup', grams: 160, recipe_id: 'skillet' }),
    food('c1', 'eggs', { quantity: 2, grams: 100, meal_id: 'm3' }), food('d1', 'lean ground turkey', { quantity: 1, unit: 'lb', grams: 454, recipe_id: 'skillet' }),
    food('o1', 'olive oil', { quantity: 1, unit: 'tbsp', meal_id: 'm1' }), food('o2', 'olive oil', { quantity: 2, unit: 'tbsp', recipe_id: 'skillet' }), food('s1', 'salt', { meal_id: 'm2' }),
  ],
});

let server: Omit<OneList, 'began'>;
let gone: Set<string>;
let signal: boolean;
let client: QueryClient;
const answer = async <T,>(data: () => T): Promise<never> => { if (!signal) throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }); return { data: data() } as never; };
const openPage = async (Page: React.ComponentType = ShopTabs) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  await allAnswered(client);
  return view;
};
beforeEach(async () => {
  jest.clearAllMocks();
  authEvents.emit('logout'); // what the phone held for the case before this one
  await AsyncStorage.clear();
  AppState.currentState = 'active';
  mockRoute = 'GroceryList';
  signal = true;
  server = week();
  gone = new Set();
  jest.mocked(listsApi.getOneList).mockImplementation(() => answer(() => {
    const items = server.items.filter((item) => !gone.has(item.id) && !gone.has(item.meal_id ?? ''));
    return { ...server, meals: server.meals.map((one) => ({ ...one, off: gone.has(one.id) })), items: items.map((item) => ({ ...item })) };
  }));
  jest.mocked(listsApi.changeOneList).mockImplementation(({ ids, is_checked: checked, off }) => answer(() => {
    if (checked !== undefined) server.items = server.items.map((item) => (ids.includes(item.id) ? { ...item, is_checked: checked } : item));
    for (const id of ids) if (off) gone.add(id); else if (off === false) gone.delete(id);
    return { changed: ids.length };
  }));
  jest.mocked(listsApi.addItem).mockImplementation((_type, { name }) => answer(() => { server.items = [food('new', name, { quantity: 1 }), ...server.items]; }));
  jest.mocked(listsApi.bulkAdd).mockImplementation((_type, [{ name }]) => answer(() => { server.items = [food('new', name, { quantity: 1 }), ...server.items]; return { added: 1 }; }));
});
afterEach(() => { jest.useRealTimers(); });

/** Each line as it stands: "Onion | 3 | 2 planned meals and Turkey Sweet Potato Skillet". */
const lines = () => screen.queryAllByRole('checkbox').map((ring) => {
  const texts = (ring.parent as unknown as { children: { children: { children: unknown[] }[] }[] }).children[1].children;
  return texts.map((text) => text.children.join('')).join(' | ');
});
const heads = () => screen.getAllByRole('header').map((head) => (head.children as unknown[]).join('')).slice(1);
const press = (label: string) => fireEvent.press(screen.getByLabelText(label));

describe('the list fills itself', () => {
  it('the planned meals, a chosen recipe and what was typed are one line for one food, each with what to buy and why', async () => {
    await openPage();
    expect(screen.getByRole('header', { name: 'Shopping list' })).toBeTruthy();
    expect(lines()).toEqual(['Paper towels, 2 rolls', 'Coffee', 'Eggs | 2 | Egg Muffins on Sun', 'Kidney beans | 2 cans (15 oz) | Beef and Bean Chili on Thu and Fri',
      'Lean ground turkey | 1 lb | Turkey Sweet Potato Skillet', 'Onions | 3 | 2 planned meals and Turkey Sweet Potato Skillet']);
    expect(screen.getByText('6 to get.')).toBeTruthy();
    expect(screen.getAllByRole('tab').map((tab) => tab.props.accessibilityLabel)).toEqual(['Recipes', 'Shopping, 6 to get']);
  });

  it('what most kitchens have is offered, not counted; a tap moves it into the list, the cross moves it back', async () => {
    await openPage();
    expect([screen.getByText('You may have these at home (2)'), screen.getByText('Tap what you need to buy.'), screen.getByText('3 tbsp')]).toHaveLength(3);
    await press('Add Olive oil');
    expect(lines()).toContain('Olive oil | 3 tbsp | 1 planned meal and Turkey Sweet Potato Skillet');
    expect([screen.getByText('7 to get.'), screen.getByText('You may have these at home (1)')]).toHaveLength(2);
    await press('Remove Olive oil');
    expect([screen.getByText('6 to get.'), screen.getByText('You may have these at home (2)')]).toHaveLength(2);
    expect(listsApi.changeOneList).not.toHaveBeenCalled();
  });

  it('a food of the cupboard that is needed is still needed after the app was closed', async () => {
    const view = await openPage();
    await press('Add Olive oil');
    await waitFor(async () => expect(await AsyncStorage.getItem('grocery_changes_maya_needed')).toBe('["olive oil"]'));
    await view.unmount();
    const kept = await AsyncStorage.getItem('grocery_changes_maya_needed');
    authEvents.emit('logout');
    await AsyncStorage.setItem('grocery_changes_maya_needed', kept!);
    await openPage();
    await waitFor(() => expect(screen.getByText('7 to get.')).toBeTruthy());
  });

  it('where it comes from: one line that opens, a dish of the plan once with its days; "Take off" takes its food off, the plan stays', async () => {
    await openPage();
    await fireEvent.press(screen.getByText('From 1 recipe and 3 days of your plan'));
    expect([screen.getByText('4 servings'), screen.getByText('Your plan, Thu, Jan 28 to Sun, Jan 31'), screen.getByText('Lunch on Thu and Fri'), screen.getByText('Breakfast on Sun')]).toHaveLength(4);
    await press('Take off Beef and Bean Chili');
    expect(screen.getByText('Beef and Bean Chili is off the list.')).toBeTruthy();
    expect([screen.getByText('5 to get.'), screen.getByText('From 1 recipe and 1 day of your plan')]).toHaveLength(2);
    await fireEvent.press(screen.getByText('Undo'));
    expect(screen.getByText('6 to get.')).toBeTruthy();
    await press('Take off Beef and Bean Chili');
    await press('Take off Turkey Sweet Potato Skillet'); // the next one sends the first
    await waitFor(() => expect(listsApi.changeOneList).toHaveBeenCalledWith({ ids: ['m1', 'm2'], off: true }));
  });
});

describe('in the shop', () => {
  it('a tap ticks without a signal: crossed out in its place for three seconds, then among the checked; it is sent when the signal is back', async () => {
    await openPage();
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    signal = false;
    await fireEvent.press(screen.getByText('Kidney beans'));
    expect([screen.getByText('5 to get.'), screen.getByLabelText('Uncheck Kidney beans')]).toHaveLength(2);
    expect(heads()).toEqual(['To get (6)']);
    await act(async () => { await jest.advanceTimersByTimeAsync(2900); });
    expect(lines()[3]).toContain('Kidney beans');
    await act(async () => { await jest.advanceTimersByTimeAsync(100); });
    expect(heads()).toEqual(['To get (5)', 'Checked (1)']);
    expect(screen.getByText('Your changes are saved on this phone and sync when you reconnect.')).toBeTruthy();
    expect(screen.queryByText('Tap what you need to buy.')).toBeNull(); // from the first tick on one line
    signal = true;
    await act(async () => { await jest.advanceTimersByTimeAsync(20_000); });
    expect(server.items.filter((item) => item.is_checked).map(({ id }) => id)).toEqual(['a1', 'a2']);
    expect(screen.queryByText(/saved on this phone/)).toBeNull();
  });

  it('bought food stays off when the coach changes the plan; when more is needed only the difference stands there', async () => {
    server.items = server.items.map((item) => (item.meal_id === 'm1' || item.meal_id === 'm2' ? { ...item, is_checked: true } : item))
      .concat(food('a3', 'kidney beans', { quantity: 0.5, unit: 'can', size: '15 oz', meal_id: 'm2' }));
    await openPage();
    expect(lines().filter((line) => line.startsWith('Kidney beans'))).toEqual(['Kidney beans | 1 can (15 oz) | Beef and Bean Chili on Fri', 'Kidney beans | 2 cans (15 oz) | Beef and Bean Chili on Thu and Fri']);
  });

  it('everything bought: one button clears the page at once, Undo brings it back, and it is sent when Undo is gone', async () => {
    server.items = server.items.map((item) => (['olive oil', 'salt'].includes(item.name) ? item : { ...item, is_checked: true }));
    await openPage();
    expect([screen.getByText('Everything is bought'), screen.getByText('All items checked.')]).toHaveLength(2);
    expect(screen.queryByText(/^From /)).toBeNull();
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    await fireEvent.press(screen.getByText('Clear checked'));
    expect([screen.getByText('Checked items are off the list.'), screen.getByText('Your shopping list is empty')]).toHaveLength(2);
    await fireEvent.press(screen.getByText('Undo'));
    expect(screen.getByText('Everything is bought')).toBeTruthy();
    await fireEvent.press(screen.getByText('Clear checked'));
    expect(listsApi.changeOneList).not.toHaveBeenCalled();
    await act(async () => { await jest.advanceTimersByTimeAsync(8000); });
    expect(jest.mocked(listsApi.changeOneList).mock.calls).toEqual([[{ ids: ['t1', 't2', 'c1', 'a1', 'a2', 'd1', 'b1', 'b2', 'b3'], off: true }]]);
  });
});

describe('own lines', () => {
  const type = async (name: string) => { await fireEvent.changeText(screen.getByPlaceholderText('Add item…'), name); await press('Add item'); await allAnswered(client); };
  it('one field takes it as it is said; a name that stands there for a recipe goes beside it', async () => {
    await openPage();
    await type('Bananas, 6');
    expect(lines()[0]).toBe('Bananas, 6');
    expect(listsApi.addItem).toHaveBeenCalledWith('grocery', { name: 'Bananas, 6', quantity: 1 });
    await type('Onion');
    expect(listsApi.bulkAdd).toHaveBeenCalledWith('grocery', [{ name: 'Onion', quantity: 1 }]);
  });
  it('without a signal the words stay in the field, and the page says so', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await openPage();
    signal = false;
    await type('Tea');
    expect(alert).toHaveBeenCalledWith('Could not add shopping item', 'Your item is still in the form. Check your connection and tap Add again.');
    expect(screen.getByDisplayValue('Tea')).toBeTruthy();
  });
});

describe('the Prep guide puts its recipes on the one list', () => {
  /** The guide's rows: the onions and the olive oil stand in two, as the server of today sends them. The skillet stands on the list already. */
  const row = (name: string, unit: string, ...recipe_ids: string[]) => ({ name, quantity: 1, unit, recipe_ids });
  const foods = [row('onion', 'cup', 'skillet', 'fajitas'), row('Onions', '', 'fajitas'), row('lean ground turkey', 'lb', 'skillet'), row('chili powder', 'tsp', 'fajitas'),
    row('chicken breast', 'lb', 'fajitas'), row('olive oil', 'tsp', 'fajitas'), row('olive oil', 'tbsp', 'skillet')];
  const guide = (source: string) => jest.mocked(prepGuideApi.getWeeklyGuide).mockResolvedValue({ data: { week_start: '2027-01-25', source, week_filter_applied: false, prep_day_suggestions: [],
    recipes: [{ id: 'skillet', title: 'Turkey Sweet Potato Skillet', library_key: 'a' }, { id: 'fajitas', title: 'Chicken Fajitas', library_key: 'b' }], aggregated_ingredients: foods } } as never);
  /** The fajitas bring five lines of four foods: the list says one line for each, and offers the olive oil as what may be at home. */
  const fajitas = () => ['onion', 'chili powder', 'chicken breast', 'Onions', 'olive oil'].map((name, i) => food(`f${i}`, name, { quantity: 1, unit: 'cup', recipe_id: 'fajitas' }));
  const puts = () => jest.mocked(listsApi.putRecipeOnOneList).mockImplementation((id) => answer(() => {
    if (id === 'skillet') return { added: 0 };
    server.items = [...server.items, ...fajitas()];
    return { added: 5 };
  }));
  it('each as a whole, and the question and the sheet both say how many foods more there are to get, one food once', async () => {
    guide('saved');
    puts();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _words, buttons) => { void buttons?.[1].onPress?.(); });
    await openPage(PrepGuideScreen);
    await press('Add all ingredients');
    expect(alert).toHaveBeenCalledWith('Add to Shopping List?', 'Add 3 ingredients from these recipes to your shopping list?', expect.anything());
    expect(await screen.findByText('3 ingredients added to your shopping list.')).toBeTruthy();
    expect(jest.mocked(listsApi.putRecipeOnOneList).mock.calls).toEqual([['skillet'], ['fajitas']]);
    expect(listsApi.bulkAdd).not.toHaveBeenCalled();
  });
  it('the list cannot be read again: never more than the question said', async () => {
    guide('saved');
    puts();
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _words, buttons) => { void buttons?.[1].onPress?.(); });
    await openPage(PrepGuideScreen);
    jest.mocked(listsApi.getOneList).mockRejectedValue(new Error('500'));
    await press('Add all ingredients');
    expect(await screen.findByText('3 ingredients added to your shopping list.')).toBeTruthy();
  });
  it('a food that the client bought is asked for again, and one that stands there is not', async () => {
    guide('saved');
    server.items = [...server.items, ...fajitas().map((item) => ({ ...item, is_checked: item.name === 'chicken breast' }))];
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await openPage(PrepGuideScreen);
    await press('Add all ingredients');
    expect(alert).toHaveBeenCalledWith('Add to Shopping List?', 'Add 1 ingredient from these recipes to your shopping list?', expect.anything());
  });
  it('all of it stands there already: no question about 0 foods, the sheet says it', async () => {
    guide('saved');
    server.items = [...server.items, ...fajitas()];
    jest.mocked(listsApi.putRecipeOnOneList).mockImplementation(() => answer(() => ({ added: 0 })));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await openPage(PrepGuideScreen);
    await press('Add all ingredients');
    expect(await screen.findByText('Everything here is on your shopping list.')).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
  });
  it('the week of a plan is on the list by itself: there is nothing to add', async () => {
    guide('plan');
    await openPage(PrepGuideScreen);
    expect(screen.getByText('Chicken Fajitas')).toBeTruthy();
    expect(screen.queryByLabelText('Add all ingredients')).toBeNull();
  });
});

describe('the two tabs, and a server without the list', () => {
  it('nothing on it: one way out, to the recipes, and back with the search kept', async () => {
    server = { ...week(), meals: [], recipes: [], items: [] };
    await openPage();
    expect([screen.getByText('Your shopping list is empty'), screen.getByText('Add food from a recipe, or type it above.')]).toHaveLength(2);
    await fireEvent.press(screen.getByText('See recipes'));
    await allAnswered(client);
    await fireEvent.changeText(screen.getByPlaceholderText('Search recipes'), 'turkey');
    await press('Shopping, 0 to get');
    expect(screen.queryByPlaceholderText('Search recipes')).toBeNull();
    await press('Recipes');
    expect(screen.getByDisplayValue('turkey')).toBeTruthy();
  });

  it.each(['GroceryList', 'Recipes'])('404, the server of today: %s is the page it was, without an error and without these tabs', async (name) => {
    mockRoute = name;
    jest.mocked(listsApi.getOneList).mockRejectedValue(Object.assign(new Error('x'), { response: { status: 404 } }));
    jest.mocked(listsApi.getList).mockImplementation((type) => answer(() => (type === 'grocery' ? [{ id: 'g1', name: 'Milk', quantity: 2, is_checked: false, added_at: '' }] : [])));
    await openPage();
    expect(screen.getByRole('header', { name: name === 'Recipes' ? 'Recipes' : 'Grocery list' })).toBeTruthy();
    expect(screen.queryAllByRole('tab').map((tab) => tab.props.accessibilityLabel)).toEqual(name === 'Recipes' ? [] : ['Grocery, 1 to get', 'Shopping, 0 to get']);
    expect(screen.queryByText('Shopping list')).toBeNull();
    expect(screen.queryByText(/Couldn't load/)).toBeNull();
  });

  it('not loaded: it says so, and Try again brings the list', async () => {
    signal = false;
    await openPage();
    expect(screen.getByText("Couldn't load shopping list.")).toBeTruthy();
    signal = true;
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('6 to get.')).toBeTruthy();
  });

  it.each([[true, 'Shopping list'], [false, 'Grocery list']])('the Food menu (one list: %s) opens it as "%s"', async (has, label) => {
    if (!has) jest.mocked(listsApi.getOneList).mockRejectedValue(Object.assign(new Error('x'), { response: { status: 404 } }));
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    await render(<QueryClientProvider client={client}><FoodDayMenu navigation={mockNav} profile={null as never} /></QueryClientProvider>);
    await allAnswered(client);
    await fireEvent.press(within(screen.getByTestId('food-day-menu')).getByLabelText(label));
    expect(mockNav.navigate).toHaveBeenCalledWith('GroceryList');
    // The meal plan page after it: its link names the grocery list only where the page behind it still adds to one.
    expect(signOutQueues().map(({ words }) => words?.[1])).toContain(has ? 'shopping list changes' : 'grocery list changes');
    expect([mealDoor('r1', [], oneListHere()), mealDoor(null, [{}], oneListHere())]).toEqual(has ? ['Recipe', 'Foods'] : ['Recipe and grocery list', 'Foods and grocery list']);
  });
});
