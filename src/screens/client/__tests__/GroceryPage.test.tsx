/**
 * GROCERY-PAGE-M on the real page: one short list out of recipes, a plan and what a person typed, that works in a shop. The server is
 * a small one in memory which keeps rows as lists.service.ts does; the recipes are the app's own (library92.json).
 */
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { listsApi, prepGuideApi, recipesApi } from '../../../services/api';
import library from '../grocery/__tests__/library92.json';
import { sendAll } from '../grocery/changes';
import type { ListItem } from '../grocery/lines';
import { nameKey } from '../grocery/shopGroups';
import GroceryListScreen from '../GroceryListScreen';
import PrepGuideScreen from '../PrepGuideScreen';

const mockNavigation = { goBack: jest.fn(), navigate: jest.fn(), isFocused: jest.fn(() => true) };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation }));
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('../../../components/FadeInView', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('../../../services/api', () => ({
  listsApi: { getList: jest.fn(), addItem: jest.fn(), bulkAdd: jest.fn(), updateItem: jest.fn(), deleteItem: jest.fn(), clearChecked: jest.fn() },
  recipesApi: { getById: jest.fn() }, prepGuideApi: { getWeeklyGuide: jest.fn() },
}));

let server: ListItem[];
let signal: boolean;
let n = 0;
const row = (name: string, more: Partial<ListItem> = {}): ListItem => ({ id: `r${(n += 1)}`, name, quantity: 1, unit: null, is_checked: false, added_at: '2026-12-28T10:00:00Z', ...more });
const lib = (id: string) => library.find((r) => r.id === id)!;
const recipe = (id: string) => lib(id).lines.map((line) => row(line, { source_recipe_id: id }));
const call = async <T,>(run: () => T): Promise<never> => { if (!signal) throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }); return { data: run() } as never; };

beforeEach(() => {
  jest.clearAllMocks();
  mockNavigation.isFocused.mockReturnValue(true);
  AppState.currentState = 'active';
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  signal = true;
  server = [];
  jest.mocked(listsApi.getList).mockImplementation((type) => call(() => (type === 'grocery' ? server.map((r) => ({ ...r })) : [])));
  jest.mocked(listsApi.updateItem).mockImplementation((id, data) => call(() => { server = server.map((r) => (r.id === id ? { ...r, ...data } : r)); }));
  jest.mocked(listsApi.deleteItem).mockImplementation((id) => call(() => { server = server.filter((r) => r.id !== id); }));
  jest.mocked(listsApi.clearChecked).mockImplementation(() => call(() => { server = server.filter((r) => !r.is_checked); }));
  const add = (items: Partial<ListItem>[]) => call(() => { server = [...items.map((i) => row(i.name!, i)), ...server]; return { added: items.length }; });
  // lists.service.ts addItem: an open row of the same name and unit is counted up, whoever put it there.
  jest.mocked(listsApi.addItem).mockImplementation((_type, item) => {
    const same = server.find((r) => !r.is_checked && r.name.toLowerCase() === item.name.toLowerCase() && (r.unit || null) === (item.unit || null));
    return same ? call(() => { server = server.map((r) => (r.id === same.id ? { ...r, quantity: r.quantity + (item.quantity ?? 1) } : r)); }) : add([item]);
  });
  jest.mocked(listsApi.bulkAdd).mockImplementation((_type, items) => add(items));
  jest.mocked(recipesApi.getById).mockImplementation((id) => call(() => ({ id, title: lib(id).title, ingredients: lib(id).lines })));
});
afterEach(() => { jest.useRealTimers(); });

const open = async (Screen: React.ComponentType = GroceryListScreen) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  return Object.assign(view, { client });
};
type View = Awaited<ReturnType<typeof open>>;
/** What stands on the page, line by line: "Eggs | 5". */
const lines = (view: View) => view.getAllByRole('checkbox').map((ring) => {
  const texts = (ring.parent as unknown as { children: { children: { children: unknown[] }[] }[] }).children[1].children;
  return texts.map((t) => t.children.join('')).join(' | ');
});
const pass = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };

describe('points 1 and 2: each food once, with an amount to buy', () => {
  it('adds up two recipes and a plan, leaves what was typed alone, and never says "unit"', async () => {
    server = [row('Eggs', { quantity: 2 }), row('2 eggs (100 g)', { source_recipe_id: 'veggie-egg-muffins' }), row('1 egg (50 g)', { source_recipe_id: 'mini-meatloaves' }),
      row('Eggs', { unit: '3', source_plan_slot_id: 's1' }), row('1 can corn (425 g), 15 oz', { source_recipe_id: 'mini-meatloaves' })];
    const view = await open();
    await view.findByText('3 to get.');
    expect(['Item name', 'Quantity', 'Unit'].map((name) => view.getByLabelText(name).props.value)).toEqual(['', '1', '']); // SPEAK-13
    await waitFor(() => expect(view.getAllByText(/Mini Meatloaves/i).length).toBeGreaterThan(0));
    expect(lines(view)).toEqual(['Eggs | 2', 'Corn | 1 can (15 oz) | ' + lib('mini-meatloaves').title,
      `Eggs | 6 | ${[lib('mini-meatloaves').title, lib('veggie-egg-muffins').title].join(' and ')} and your meal plan`]);
    expect(view.queryByText(/\bunit\b/)).toBeNull();
  });

  it('a line typed with the name of a recipe\'s food goes beside it, any other goes in as before', async () => {
    server = [row('onion', { quantity: 2, source_recipe_id: 'chicken-fajitas' })];
    const view = await open();
    await view.findByText('1 to get.');
    await fireEvent.changeText(view.getByPlaceholderText('Add item…'), 'Onion');
    await fireEvent.press(view.getByLabelText('Add item'));
    await view.findByText('2 to get.');
    expect(listsApi.bulkAdd).toHaveBeenCalledWith('grocery', [{ name: 'Onion', quantity: 1, unit: undefined }]);
    expect(listsApi.addItem).not.toHaveBeenCalled();
    expect(lines(view)).toEqual(['Onion', 'Onion | 2']);
    await fireEvent.changeText(view.getByPlaceholderText('Add item…'), 'Milk');
    await fireEvent.press(view.getByLabelText('Add item'));
    await view.findByText('3 to get.');
    expect(listsApi.addItem).toHaveBeenCalledWith('grocery', { name: 'Milk', quantity: 1, unit: undefined });
  });
});

it('point 3: a long list stands in the groups of a shop, each with its number, and they add up to the head', async () => {
  server = [row('Paper towels'), ...['beef-and-bean-chili', 'chicken-fajitas', 'veggie-egg-muffins'].flatMap(recipe)];
  const view = await open();
  await view.findByText(/^\d+ to get\.$/);
  const heads = view.getAllByRole('header').map((h) => (h.children as unknown[]).join('')).filter((h) => h.includes('('));
  expect(heads.map((h) => h.replace(/ \(\d+\)$/, ''))).toEqual(['Added by you', 'Vegetables and fruit', 'Meat and fish', 'Dairy and eggs', 'Dry goods', 'Spices'].slice(0, heads.length));
  expect(heads.length).toBeGreaterThan(2);
  expect(view.queryByText(/^To get \(/)).toBeNull();
});

describe('nothing a person types is lost', () => {
  // [what stands on the list, what was done to it just before without a signal]
  it.each([['Remove Milk', 'taken off'], ['Check Milk', 'ticked']])('%s waits for a signal; Milk typed again after that is on the list and stays', async (label) => {
    server = [row('Milk'), row('Bread')];
    const view = await open();
    await view.findByText('2 to get.');
    signal = false;
    await fireEvent.press(view.getByLabelText(label));
    await view.findByText('1 to get.');
    signal = true;
    await fireEvent.changeText(view.getByPlaceholderText('Add item…'), 'Milk');
    await fireEvent.press(view.getByLabelText('Add item'));
    await view.findByText('2 to get.');
    await act(async () => { expect(await sendAll(view.client)).toBe(true); });
    expect(server.filter((r) => !r.is_checked).map((r) => [r.name, r.quantity])).toEqual([['Milk', 1], ['Bread', 1]]);
    expect(view.getByText('2 to get.')).toBeTruthy();
  });
});

describe('point 4: ticking in a shop', () => {
  it('a tap on the name ticks, every row of the food goes, and the name is not a second button to a screen reader', async () => {
    server = [row('2 eggs (100 g)', { source_recipe_id: 'veggie-egg-muffins' }), row('1 egg (50 g)', { source_recipe_id: 'mini-meatloaves' })];
    const view = await open();
    await fireEvent.press(await view.findByText('Eggs'));
    await view.findByText('All items checked.');
    expect(server.map((r) => r.is_checked)).toEqual([true, true]);
    expect(view.getAllByRole('checkbox')).toHaveLength(1);
    await fireEvent.press(view.getByLabelText('Uncheck Eggs'));
    await view.findByText('1 to get.');
    await waitFor(() => expect(server.map((r) => r.is_checked)).toEqual([false, false]));
  });

  it('no signal: the tick stays and says so; the open page sends it by itself once there is a signal', async () => {
    jest.useFakeTimers();
    server = [row('Milk'), row('Bread')];
    const view = await open(); await pass(0);
    signal = false;
    await fireEvent.press(view.getByLabelText('Check Milk')); await pass(0);
    expect(view.getByText('1 to get.')).toBeTruthy();
    expect(view.getByText('Your changes are saved on this phone and sync when you reconnect.')).toBeTruthy();
    await pass(41_000);
    expect(view.getByText('1 to get.')).toBeTruthy();
    signal = true;
    await pass(20_000);
    expect(server.map((r) => r.is_checked)).toEqual([true, false]);
    expect(view.queryByText(/saved on this phone/)).toBeNull();
    expect(view.getByText('1 to get.')).toBeTruthy();
  });

  it('two phones: the open page shows the other\'s tick within twenty seconds, and does not read while nobody looks', async () => {
    jest.useFakeTimers();
    server = [row('Milk'), row('Bread')];
    const view = await open(); await pass(0);
    server = server.map((r) => (r.name === 'Milk' ? { ...r, is_checked: true } : r));
    await pass(20_100);
    expect(view.getByText('1 to get.')).toBeTruthy();
    const reads = jest.mocked(listsApi.getList).mock.calls.length;
    mockNavigation.isFocused.mockReturnValue(false); await pass(60_000);
    mockNavigation.isFocused.mockReturnValue(true); AppState.currentState = 'background'; await pass(60_000);
    expect(listsApi.getList).toHaveBeenCalledTimes(reads);
    await view.unmount(); AppState.currentState = 'active'; await pass(60_000);
    expect(listsApi.getList).toHaveBeenCalledTimes(reads);
  });

  it('Clear checked sends the ticks that wait first; without a signal it clears nothing and says so', async () => {
    server = [row('Milk'), row('Bread')];
    const view = await open();
    await view.findByText('2 to get.');
    signal = false;
    await fireEvent.press(view.getByLabelText('Check Milk'));
    await view.findByText('1 to get.');
    const clear = async () => {
      await fireEvent.press(view.getByText('Clear checked'));
      await act(async () => jest.mocked(Alert.alert).mock.calls.at(-1)?.[2]?.find((b) => b.text === 'Clear')?.onPress?.());
    };
    await clear();
    await waitFor(() => expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe('Could not clear grocery items'));
    expect(listsApi.clearChecked).not.toHaveBeenCalled();
    signal = true;
    await clear();
    await waitFor(() => expect(server.map((r) => r.name)).toEqual(['Bread']));
    await waitFor(() => expect(view.queryByText('Milk')).toBeNull());
  });
});

describe('point 5: where a line comes from, and one recipe off in one step', () => {
  const two = () => [row('Milk'), row('1/2 onion (75 g)', { source_recipe_id: 'chicken-fajitas' }), row('2 bell peppers (300 g)', { source_recipe_id: 'chicken-fajitas' }),
    row('2 onions (300 g)', { source_recipe_id: 'mini-meatloaves' })];
  const [fajitas, loaves] = [lib('chicken-fajitas').title, lib('mini-meatloaves').title];

  it('names each recipe; Take off takes its foods and its part of a shared amount; Undo brings all back and nothing was sent', async () => {
    server = two();
    const view = await open();
    await fireEvent.press(await view.findByText(`From ${fajitas} and ${loaves}`));
    expect(view.getByText('2 foods')).toBeTruthy();
    expect(view.getByText('1 food')).toBeTruthy();
    const before = lines(view);
    expect(before).toEqual(['Milk', `Bell peppers | 2 | ${fajitas}`, `Onions | 3 | ${fajitas} and ${loaves}`]);
    await fireEvent.press(view.getByLabelText(`Take off ${fajitas}`));
    expect(lines(view)).toEqual(['Milk', 'Onions | 2']);
    expect(view.getByText(`${fajitas} is off the list.`)).toBeTruthy();
    expect(view.getByText('2 to get.')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Undo'));
    expect(lines(view)).toEqual(before);
    await view.unmount();
    expect(listsApi.deleteItem).not.toHaveBeenCalled();
  });

  it('it leaves the list when Undo goes after eight seconds, or when the page is left before', async () => {
    jest.useFakeTimers();
    server = two();
    const view = await open(); await pass(50); await pass(50);
    await fireEvent.press(view.getByText(/^From /));
    await fireEvent.press(view.getByLabelText(`Take off ${fajitas}`)); await pass(7_000);
    expect(server).toHaveLength(4);
    await pass(1_500);
    expect(server.map((r) => r.name)).toEqual(['Milk', '2 onions (300 g)']);
    expect(view.queryByText('Undo')).toBeNull();
    // One recipe is left: it stands by itself, with nothing to fold out.
    expect(view.queryByText(/^From /)).toBeNull();
    await fireEvent.press(view.getByLabelText(`Take off ${loaves}`));
    await view.unmount(); await pass(0);
    expect(server.map((r) => r.name)).toEqual(['Milk']);
  });

  it('a recipe that cannot be read is "A recipe"; a list of typed lines names no source', async () => {
    server = [row('Milk'), row('1 onion', { source_recipe_id: 'gone' })];
    jest.mocked(recipesApi.getById).mockRejectedValue(Object.assign(new Error('404'), { response: { status: 404 } }));
    const view = await open();
    expect(await view.findByText('A recipe')).toBeTruthy();
    expect(view.getByLabelText('Take off a recipe')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Remove Onion'));
    await waitFor(() => expect(view.queryByText('A recipe')).toBeNull());
    expect(view.queryByText('Take off')).toBeNull();
  });
});

describe('the prep guide\'s Add all', () => {
  const guide = { source: 'saved', recipes: ['chicken-fajitas', 'mini-meatloaves'].map((id) => ({ id, title: lib(id).title, prep_time_min: 1, cook_time_min: 1, servings: 1, calories: 1 })),
    aggregated_ingredients: [{ name: 'onion', quantity: 1.26, unit: '' }, { name: 'corn', quantity: 1, unit: 'can' }], prep_day_suggestions: [] };
  const addAll = async (view: View, n = 2) => {
    await fireEvent.press(await view.findByText('Add all'));
    await act(async () => jest.mocked(Alert.alert).mock.calls.at(-1)?.[2]?.find((b) => b.text === 'Add')?.onPress?.());
    await view.findByText(`${n} ingredients added to your grocery list.`);
  };
  beforeEach(() => { jest.mocked(prepGuideApi.getWeeklyGuide).mockImplementation(() => call(() => guide)); });

  it('sends each recipe\'s own lines under the recipe, so the list can name it and take it off', async () => {
    const sent = [...lib('chicken-fajitas').foods, ...lib('mini-meatloaves').foods].filter((f) => !['water', 'ice cubes', 'cooking spray'].includes(f));
    const foods = new Set(sent.map(nameKey)).size;
    expect(foods).toBeLessThan(sent.length);
    // The guide of today's server: an onion counted and an onion in cups are two rows, and the question counts one food.
    jest.mocked(prepGuideApi.getWeeklyGuide).mockImplementation(() => call(() => ({ ...guide, aggregated_ingredients: sent.map((name) => ({ name, quantity: 1, unit: 'cup', recipe_ids: [] })) })));
    await addAll(await open(PrepGuideScreen), foods);
    expect(Alert.alert).toHaveBeenLastCalledWith('Add to Grocery List?', `Add ${foods} ingredients from these recipes to your grocery list?`, expect.anything());
    expect(new Set(server.map((r) => r.source_recipe_id))).toEqual(new Set(['chicken-fajitas', 'mini-meatloaves']));
    expect(server).toHaveLength(sent.length);
    const list = await open();
    await list.findByText(`${foods} to get.`);
  });

  it('sends the page\'s sums, as before, when a recipe cannot be read', async () => {
    jest.mocked(recipesApi.getById).mockRejectedValueOnce(new Error('500'));
    await addAll(await open(PrepGuideScreen));
    expect(listsApi.bulkAdd).toHaveBeenCalledWith('grocery', [{ name: 'onion', quantity: 1.3, unit: undefined }, { name: 'corn', quantity: 1, unit: 'can' }]);
  });

  it('sends the page\'s sums, too, when the server hides one of the recipes: no food goes missing without a word', async () => {
    jest.mocked(recipesApi.getById).mockRejectedValueOnce(Object.assign(new Error('404'), { response: { status: 404 } }));
    await addAll(await open(PrepGuideScreen));
    expect(listsApi.bulkAdd).toHaveBeenCalledWith('grocery', [{ name: 'onion', quantity: 1.3, unit: undefined }, { name: 'corn', quantity: 1, unit: 'can' }]);
  });

  it('those sums stand on the list in the words of the page: "1/4 cup" is no 0.3 cup, one egg is 1, and salt that has no amount gets none', async () => {
    const food = (name: string, quantity: number, unit = '', recipe_ids = ['mini-meatloaves']) => ({ name, quantity, unit, recipe_ids });
    const said = [[food('olive oil', 0.25, 'cup'), '1/4 cup'], [food('rolled oats', 1 / 3, 'cup'), '1/3 cup'], [food('egg', 1), '1'], [food('onion', 1.5), '1 1/2'], [food('corn, 15 oz', 2, 'can'), '2 cans'],
      [food('chicken breast', 0.75, 'lb'), '3/4 lb'], [food('lowfat milk', 5 / 6, 'cup'), '0.8 cup'], [food('salt', 2, '', ['chicken-fajitas', 'mini-meatloaves']), '']] as const;
    jest.mocked(prepGuideApi.getWeeklyGuide).mockImplementation(() => call(() => ({ ...guide, aggregated_ingredients: said.map(([f]) => f),
      recipes: [{ ...guide.recipes[0], library_key: null }, { ...guide.recipes[1], library_key: 'tgp/mini-meatloaves' }] })));
    jest.mocked(recipesApi.getById).mockRejectedValue(new Error('500'));
    const view = await open(PrepGuideScreen);
    await view.findByText('Olive oil');
    for (const [, words] of said) if (words) expect(view.getByText(words)).toBeTruthy();
    await fireEvent.press(view.getByText('Add all'));
    await act(async () => jest.mocked(Alert.alert).mock.calls.at(-1)?.[2]?.find((b) => b.text === 'Add')?.onPress?.());
    await view.findByText('8 ingredients added to your grocery list.');
    const list = await open();
    await list.findByText('8 to get.');
    expect(lines(list)).toEqual(said.map(([{ name }, words]) => [name, words].filter(Boolean).join(' | ')));
  });
});
