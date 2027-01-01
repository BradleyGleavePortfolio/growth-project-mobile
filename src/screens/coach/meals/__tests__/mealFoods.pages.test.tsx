/**
 * MEAL-FOODS-M, points 1 to 13: a coach builds a meal from foods, and the numbers add up. The real Programs stack with the
 * real meal page and food page; only the server, the phone's signal and what the phone itself sends (an iPhone's swipe,
 * Android's Back) are made up. The server keeps a list as its database does (keys in another order) and counts its notices
 * by the server's own rule (real-meal-plans.service.ts): a list that came and differs from the one before, null included.
 */
import React from 'react';
import { AccessibilityInfo, Alert, BackHandler, type AlertButton } from 'react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { MealTemplateItem } from '../../../../api/mealTemplatesApi';
import { mealLine } from '../../../../utils/log/mealFoods';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';

type Row = Record<string, any>;
const mockDb = { meals: [] as Row[], recipes: [] as Row[], sent: [] as { key: string; body: Row }[], asked: [] as string[], fail: {} as Record<string, unknown>,
  hold: {} as Record<string, Promise<void>>, notices: 0, search: (async () => ({ data: { results: [] } })) as (q: string) => Promise<unknown> };
/** As the database hands JSON back: the same values, the keys in an order of its own. */
const mockStored = (value: unknown): any => (Array.isArray(value) ? value.map(mockStored) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => b.length - a.length || (a < b ? 1 : -1)).map(([k, v]) => [k, mockStored(v)])) : value);
const mockSame = (a: unknown, b: unknown) => { const { isDeepStrictEqual } = require('util'); return isDeepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b ?? null))); };
async function mockRoute(method: string, url: string, body: Row = {}): Promise<{ data: unknown }> {
  const key = `${method} ${url}`;
  mockDb.asked.push(key);
  await mockDb.hold[key];
  if (method !== 'GET') mockDb.sent.push({ key, body });
  if (key in mockDb.fail) throw mockDb.fail[key];
  if (url === '/recipes') return { data: mockDb.recipes };
  if (!url.startsWith('/coach/meal-templates')) return { data: url === '/v1/coach/programs' ? { items: [], next_cursor: null, goal_tags: [] } : [] };
  const id = url.split('/')[3];
  const meal = mockDb.meals.find((m) => m.id === id && !m.archived_at);
  if (method === 'GET') return { data: mockDb.meals.filter((m) => !m.archived_at).map((m) => ({ ...m })) };
  if (method === 'POST') { const made = { id: `new${mockDb.meals.length}`, archived_at: null, items: null, created_at: '2026-12-24T00:00:00.000Z', ...mockStored(body) }; mockDb.meals.push(made); return { data: made }; }
  if (!meal) throw { response: { status: 404, data: { message: 'Meal template not found' } } };
  if (['name', 'description', 'calories_kcal', 'protein_g', 'carbs_g', 'fats_g', 'items'].some((f) => body[f] !== undefined && !mockSame(body[f], meal[f]))) mockDb.notices += 1;
  return { data: Object.assign(meal, mockStored(body)) };
}
jest.mock('../../../../services/api', () => ({ __esModule: true, coachApi: { getClients: async () => ({ data: [] }) }, recipesApi: { list: () => mockRoute('GET', '/recipes') },
  foodApi: { search: (q: string) => { mockDb.asked.push(`search ${q}`); return mockDb.search(q); } }, logApi: {},
  default: { get: (u: string) => mockRoute('GET', u), post: (u: string, b: Row) => mockRoute('POST', u, b), patch: (u: string, b: Row) => mockRoute('PATCH', u, b), delete: (u: string) => mockRoute('DELETE', u) } }));
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, mealPlansV2: true, coachLessons: false } };
});
let mockOnline = true;
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach' }) }));
jest.mock('../../../../components/coach/ai-entry/useAiEntryStatus', () => ({ useAiEntryStatus: () => ({ visible: false }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

/** What the portion page was given last: on a phone it still stands there, and can be tapped, while it slides away. */
const mockAmount: { last?: Row } = {};
jest.mock('../../../../components/log/QuantityPickerModal', () => {
  const actual = jest.requireActual('../../../../components/log/QuantityPickerModal');
  return { ...actual, __esModule: true, default: (props: Row) => { if (props.visible || mockAmount.last?.confirmLabel === props.confirmLabel) mockAmount.last = props; return require('react').createElement(actual.default, props); } };
});

import ProgramsStackNavigator from '../../../../navigation/ProgramsStackNavigator';

const raw = (id: string, name: string, [calories, protein_g, carbs_g, fat_g]: number[], words: string, grams: number, more: Row = {}) => ({
  id, name, calories, protein_g, carbs_g, fat_g, serving_description: words, serving_size_grams: grams, nutrient_basis: 'PER_100G' as const, supports_volume_units: false, ...more });
const CHICKEN = raw('chicken', 'Chicken breast, grilled', [165, 31, 0, 3.6], '1 breast (172g)', 172);
const RICE = raw('rice', 'White rice, cooked', [130, 2.7, 28.2, 0.4], '1 cup', 158, { supports_volume_units: true, cup_grams: 158, tbsp_grams: 10, tsp_grams: 3 });
const AVOCADO = raw('avocado', 'Avocado', [160, 2, 8.5, 14.7], '1 avocado', 150);
const BROCCOLI = raw('broccoli', 'Broccoli, steamed', [35, 2.4, 7.2, 0.4], '1 cup', 156, { supports_volume_units: true, cup_grams: 156, tbsp_grams: 10, tsp_grams: 3 });
const BAR = raw('off_1', 'Protein bar', [360, 33, 36, 11], '1 bar (60 g)', 60, { label_serving: true, brand_or_restaurant: 'Kirkland Signature' });
/** 100 kcal and 1 g of each in 100 g. */
const PLAIN = raw('plain', 'Plain', [100, 1, 1, 1], '100 g', 100);
const line = (food: ReturnType<typeof raw>, quantity: number, unit: string) => mealLine(mapFoodItem(food), quantity, unit);
const FOUR = () => [line(CHICKEN, 150, 'g'), line(RICE, 1, 'cup'), line(AVOCADO, 70, 'g'), line(BROCCOLI, 1, 'cup')];
const OATS: MealTemplateItem = { name: 'Oats', portion: '1 bowl' };
const meal = (id: string, name: string, numbers: number[], items: MealTemplateItem[] | null, more: Row = {}) => ({ id, coach_id: 'coach', name, description: '', calories_kcal: numbers[0],
  protein_g: numbers[1], carbs_g: numbers[2], fats_g: numbers[3], fiber_g: null, items: mockStored(items), created_at: '2026-11-01T00:00:00.000Z', archived_at: null, swap_template_ids: [], recipe_id: null, ...more });
const EMPTY = 'Add foods and the numbers add up by themselves.';
const LIMIT = 'Up to 2,000 kcal, 300 g protein, 400 g carbs and 200 g fat.';
const BOXES = ['Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)'];

const nav = createNavigationContainerRef<ParamListBase>();
let client: QueryClient;
let androidBack: (() => boolean | null | undefined)[] = [];
const wait = async (ms = 500) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = async (node: unknown) => { await act(async () => { await fireEvent.press(node as never); }); await wait(100); };
const type = (label: string, text: string) => act(async () => { await fireEvent.changeText(screen.getByLabelText(label), text); });
const here = () => nav.getCurrentRoute()?.name;
const hidden = { includeHiddenElements: true };
/** The page in front: the stack keeps the one under it drawn. */
const drawnTop = () => words(screen.getAllByRole('header').find((h) => text(h as never) === 'Add foods')?.parent as never);
const foodsTop = () => drawnTop().map((w) => w.replace(/\u00a0/g, ' '));
/** The numbers in the green top of the meal page. */
const counted = () => top().find((w) => / kcal · /.test(w));
const front = () => within(screen.getAllByTestId(/^(meal-scroll|foods-page)$/, hidden).at(-1) as never);
const card = () => within(screen.getByTestId('meal-foods', hidden));
const text = (node: { children: unknown[] }): string => node.children.map((c) => (typeof c === 'string' ? c : text(c as never))).join('');
const words = (node: { queryAll: (m: (n: any) => boolean) => any[] }) => node.queryAll((n) => n.type === 'Text' && typeof n.parent?.type === 'string' && n.parent.type !== 'Text').map((n) => text(n)).filter(Boolean);
const cardWords = () => words(screen.getByTestId('meal-foods', hidden) as never);
const rows = () => card().queryAllByTestId(/^meal-food-\d+$/, hidden);
const strip = () => words(screen.getByTestId('meal-strip', hidden) as never).join('');
const top = () => words(screen.getByTestId('meal-masthead', hidden) as never);
const boxes = () => BOXES.map((l) => screen.queryByLabelText(l, hidden)?.props.value);
const search = () => screen.getByPlaceholderText('Search foods...');
const listed = () => screen.queryAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel.split(',')[0]);
const amount = () => [screen.getByLabelText('Food quantity').props.value, screen.getAllByRole('tab').find((t) => /^Portion unit/.test(t.props.accessibilityLabel) && t.props.accessibilityState.selected)?.props.accessibilityLabel.slice(13)];
const saveButton = () => screen.getByTestId('meal-save', hidden);
const save = async () => { await press(saveButton()); await wait(); };
const bodies = () => mockDb.sent.map((s) => s.body);

async function open(params?: Row) {
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'ProgramsLibrary' }, { name: 'MealEditor', params }] }}><ProgramsStackNavigator /></NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait();
}
const openFoods = async () => { await press(card().getByLabelText('Add a food', hidden)); await wait(); expect(here()).toBe('MealFoods'); };
const find = async (q: string) => { await act(async () => { await fireEvent.changeText(search(), q); }); await wait(800); };
/** Types a food, taps it and adds it, with another amount if one is given. */
async function add(q: string, quantity?: string, unit?: string) {
  await find(q);
  await press(screen.getAllByLabelText(/ kcal$/)[0]);
  if (unit) await press(screen.getByLabelText(`Portion unit ${unit}`));
  if (quantity) await type('Food quantity', quantity);
  await press(screen.getByTestId('quantity-log-food'));
  await wait();
}
/** The native screen in front, as react-native-screens has it. */
async function swipe() {
  const key = nav.getCurrentRoute()?.key;
  const [{ props }] = (screen.root as any).queryAll((n: any) => n.props?.screenId === key && typeof n.props?.onDismissed === 'function');
  const held = props.preventNativeDismiss === true;
  await act(async () => { (held ? props.onNativeDismissCancelled : props.onDismissed)({ nativeEvent: { dismissCount: 1 } }); });
  await wait();
}
const done = async () => { await press(screen.getByTestId('foods-done')); await wait(); };
const back = async () => { await press(front().getAllByLabelText('Back')[0]); await wait(); };
/** What a tap on the tab Programs asks of the stack in it. */
const programsTab = async () => { await act(async () => { nav.dispatch(StackActions.popToTop()); }); await wait(); };
const androidsBack = async () => { await act(async () => { [...androidBack].reverse().some((take) => take()); }); await wait(); };

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-25T09:00:00Z') });
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  mockOnline = true;
  mockAmount.last = undefined;
  androidBack = [];
  const found = [CHICKEN, RICE, AVOCADO, BROCCOLI, BAR, PLAIN];
  Object.assign(mockDb, { fail: {}, hold: {}, sent: [], asked: [], notices: 0, recipes: [],
    search: async (q: string) => ({ data: { results: found.filter((f) => f.name.toLowerCase().includes(q.replace(/^[\d.]+ ?g? /, '').toLowerCase())), ...(/^150 ?g /.test(q) ? { parsed_quantity: 150, parsed_unit: 'g' } : {}) } }) });
  mockDb.meals = [
    meal('typed', 'Chicken rice bowl', [620, 55, 60, 17], null),
    meal('foods', 'Dinner bowl', [620, 56, 62, 17], FOUR(), { created_at: '2026-11-03T00:00:00.000Z' }),
    meal('rice2', 'Rice and chicken', [370, 35, 45, 5], [line(RICE, 1, 'cup'), line(CHICKEN, 100, 'g')], { created_at: '2026-11-02T00:00:00.000Z' }),
  ];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, take) => {
    androidBack.push(take);
    return { remove: () => { androidBack = androidBack.filter((f) => f !== take); } };
  });
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('1: the Foods card', () => {
  it.each([['a new meal', undefined], ['a meal with typed numbers', 'typed'], ['a meal with foods', 'foods']])('1: is the first card on %s', async (_, mealId) => {
    await open({ mealId });
    expect(front().getAllByRole('header').map((h) => text(h as never)).slice(1)).toEqual(['Foods', 'Options for clients', 'Details']);
  });

  it('1: without foods it says what foods are for and has one button', async () => {
    await open({ mealId: 'typed' });
    expect(cardWords()).toEqual(['Foods', EMPTY, 'Add a food']);
    expect(card().getAllByRole('button')).toHaveLength(1);
  });

  it('1: with foods: Add in its head, a row for each with its amount, its numbers and its calories, one button that says all of it', async () => {
    await open({ mealId: 'foods' });
    expect(cardWords()).toEqual(['Foods', 'Add', 'Chicken breast, grilled', '150 g · P 47 · C 0 · F 5', '248 kcal', 'White rice, cooked', '1 cup · P 4 · C 45 · F 1', '205 kcal',
      'Avocado', '70 g · P 1 · C 6 · F 10', '112 kcal', 'Broccoli, steamed', '1 cup · P 4 · C 11 · F 1', '55 kcal']);
    expect(card().getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Add a food',
      'Chicken breast, grilled, 150 g, 248 kcal, P 47, C 0, F 5, opens the amount', 'White rice, cooked, 1 cup, 205 kcal, P 4, C 45, F 1, opens the amount',
      'Avocado, 70 g, 112 kcal, P 1, C 6, F 10, opens the amount', 'Broccoli, steamed, 1 cup, 55 kcal, P 4, C 11, F 1, opens the amount']);
  });

  it.each([[19, false], [20, true]])('1: with %i foods Add is off: %s', async (many, full) => {
    mockDb.meals = [meal('m', 'Many', [0, 0, 0, 0], Array.from({ length: many }, () => line(PLAIN, 10, 'g')))];
    await open({ mealId: 'm' });
    expect(rows()).toHaveLength(many);
    expect(card().getByLabelText('Add a food').props.accessibilityState.disabled).toBe(full);
    expect(!!card().queryByText('Up to 20 foods. Remove one to add another.')).toBe(full);
    await press(card().getByLabelText('Add a food'));
    expect(here()).toBe(full ? 'MealEditor' : 'MealFoods');
  });
});

describe('2: two states of a meal', () => {
  it('2: with foods the numbers are counted: in the top and the strip, and the four boxes are gone; a new name goes alone', async () => {
    await open({ mealId: 'foods' });
    expect(top()).toContain('620 kcal · P 56 · C 62 · F 17');
    expect(strip()).toBe('Dinner bowl · 620 kcal · P 56 · C 62 · F 17');
    expect([boxes(), !!screen.queryByText('Macros')]).toEqual([[undefined, undefined, undefined, undefined], false]);
    await type('Name', 'Lunch bowl');
    await save();
    // The foods are the ones the page was opened with: neither they nor their numbers go.
    expect(mockDb.sent).toEqual([{ key: 'PATCH /coach/meal-templates/foods', body: { name: 'Lunch bowl', description: '', swap_template_ids: [], recipe_id: null } }]);
  });

  it.each([null, []])('2: a meal of today (items %j) opens with its four boxes and the same numbers, and sends the request of today, without items', async (items) => {
    mockDb.meals[0].items = items;
    await open({ mealId: 'typed' });
    expect([boxes(), top(), strip()]).toEqual([['620', '55', '60', '17'], ['Edit details', 'Chicken rice bowl', '620 kcal · P 55 · C 60 · F 17'], 'Chicken rice bowl · 620 kcal · P 55 · C 60 · F 17']);
    await type('Name', 'Chicken bowl');
    await save();
    expect(mockDb.sent).toEqual([{ key: 'PATCH /coach/meal-templates/typed', body: { name: 'Chicken bowl', description: '', calories_kcal: 620, protein_g: 55, carbs_g: 60, fats_g: 17, swap_template_ids: [], recipe_id: null } }]);
    expect(here()).toBe('ProgramsLibrary');
  });

  it('2: a new meal with typed numbers is made as today, without items', async () => {
    await open();
    await type('Name', 'Toast');
    for (const [i, value] of ['300', '10', '40', '9'].entries()) await type(BOXES[i], value);
    await save();
    expect(mockDb.sent).toEqual([{ key: 'POST /coach/meal-templates', body: { name: 'Toast', description: '', calories_kcal: 300, protein_g: 10, carbs_g: 40, fats_g: 9, swap_template_ids: [], recipe_id: null } }]);
  });
});

describe('3: the first food on a typed meal', () => {
  const SAID = 'Counted from the foods now. You had typed 620 kcal · P 55 · C 60 · F 17.';
  it('3: the counted numbers take over and one line says what was typed; taken out again, the boxes are back with what they held and nothing is sent', async () => {
    await open({ mealId: 'typed' });
    await type('Carbs (g)', '61');
    await openFoods();
    await add('white rice', '1', 'cup');
    await done();
    expect(cardWords()).toEqual(['Foods', 'Add', SAID.replace('C 60', 'C 61'), 'White rice, cooked', '1 cup · P 4 · C 45 · F 1', '205 kcal']);
    expect([counted(), boxes()[0]]).toEqual(['205 kcal · P 4 · C 45 · F 1', undefined]);
    await press(rows()[0]);
    await press(screen.getByText('Remove'));
    await wait();
    expect([cardWords(), boxes(), counted()]).toEqual([['Foods', EMPTY, 'Add a food'], ['620', '55', '61', '17'], '620 kcal · P 55 · C 61 · F 17']);
    await type('Carbs (g)', '60');
    await save();
    expect([bodies()[0].calories_kcal, 'items' in bodies()[0], mockDb.notices]).toEqual([620, false, 0]);
  });

  it('3: the line goes with the save, and a meal that opens with foods never has one', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('white rice', '1', 'cup');
    await done();
    expect(card().getByText(SAID)).toBeTruthy();
    await save();
    expect([bodies()[0].calories_kcal, bodies()[0].items.length, mockDb.notices]).toEqual([205, 1, 1]);
    await act(async () => { nav.navigate('MealEditor', { mealId: 'typed' }); });
    await wait();
    expect(cardWords()).toEqual(['Foods', 'Add', 'White rice, cooked', '1 cup · P 4 · C 45 · F 1', '205 kcal']);
  });

  it('3: only what was typed is said: a new meal with one number, and one with none', async () => {
    await open();
    await openFoods();
    await add('white rice', '1', 'cup');
    await done();
    expect(card().queryByText(/You had typed/)).toBeNull();
    await press(rows()[0]);
    await press(screen.getByText('Remove'));
    await wait();
    expect(boxes()).toEqual(['', '', '', '']);
    await type('Calories (kcal)', '500');
    await openFoods();
    await add('white rice', '1', 'cup');
    await done();
    expect(card().getByText('Counted from the foods now. You had typed 500 kcal.')).toBeTruthy();
  });

  it('3: a meal opened with foods whose last food goes has the four boxes with its numbers, and sends an empty list, never null', async () => {
    mockDb.meals[1] = meal('foods', 'Rice', [205, 4, 45, 1], [line(RICE, 1, 'cup')]);
    await open({ mealId: 'foods' });
    await press(rows()[0]);
    await press(screen.getByText('Remove'));
    await wait();
    expect(boxes()).toEqual(['205', '4', '45', '1']);
    await openFoods();
    await add('avocado');
    await done();
    expect(card().queryByText(/You had typed/)).toBeNull(); // nobody typed those
    await press(rows()[0]);
    await press(screen.getByText('Remove'));
    await wait();
    await save();
    expect([bodies()[0].items, mockDb.notices]).toEqual([[], 1]);
  });
});

describe('4: the food page', () => {
  it('4: the name and the numbers so far, and first the foods of the coach\'s own meals, with no new request', async () => {
    await open({ mealId: 'foods' });
    await type('Name', 'Late dinner');
    const before = mockDb.asked.length;
    await openFoods();
    expect(foodsTop()).toEqual(['Add foods', 'Late dinner · 620 kcal · P 56 · C 62 · F 17']);
    expect(drawnTop()[1].split(' ')).toEqual(['Late', 'dinner\u00a0·', '620\u00a0kcal\u00a0·', 'P\u00a056\u00a0·', 'C\u00a062\u00a0·', 'F\u00a017']); // where a line can turn: never between a letter and its number
    expect(listed()).toEqual(['Broccoli', 'Avocado', 'White rice', 'Chicken breast']); // the newest meal first, its last food first
    await press(screen.getByText('Frequent'));
    expect(listed()).toEqual(['White rice', 'Chicken breast', 'Broccoli', 'Avocado']); // in two meals before in one
    expect(mockDb.asked).toHaveLength(before);
    expect([!!screen.queryByTestId('foods-done'), !!screen.queryByText('Enter manually'), !!screen.queryByText('Not found? Enter manually')]).toEqual([false, true, false]);
  });

  it('4: a new meal without a name has no line under the title', async () => {
    await open();
    await openFoods();
    expect(foodsTop()).toEqual(['Add foods']);
  });

  it('4: while the meals are read it waits quietly and never says that there are none; when they come, they stand there', async () => {
    let come = () => {};
    mockDb.hold['GET /coach/meal-templates'] = new Promise<void>((ok) => { come = ok; });
    await open();
    await openFoods();
    expect([!!screen.queryByTestId('food-browse-loading'), !!screen.queryByText('No foods yet')]).toEqual([true, false]);
    await act(async () => come());
    await wait();
    expect([!!screen.queryByTestId('food-browse-loading'), listed().length]).toEqual([false, 4]);
  });

  it('4: meals that did not load are said so, and the search still works', async () => {
    mockDb.fail['GET /coach/meal-templates'] = new Error('Network Error');
    await open();
    await openFoods();
    expect([!!screen.queryByText('Recent foods could not load'), !!screen.queryByText('No foods yet')]).toEqual([true, false]);
    await find('avocado');
    expect(listed()).toEqual(['Avocado']);
  });

  it('4: nothing there yet, after a finished read, in both lists', async () => {
    mockDb.meals = [];
    await open();
    await openFoods();
    for (const tab of ['Recent', 'Frequent']) {
      await press(screen.getByText(tab));
      expect([!!screen.queryByText('No foods yet'), !!screen.queryByText('Search above. Foods you use in meals will stand here.')]).toEqual([true, true]);
    }
  });

  it('4: the search: from two letters, own foods first, the corrected words, the credit line; what is near; a failed one with Try again', async () => {
    await open({ mealId: 'foods' });
    await openFoods();
    await find('r');
    expect(mockDb.asked.filter((a) => a.startsWith('search'))).toEqual([]);
    mockDb.search = async () => ({ data: { results: [raw('wild', 'Wild rice', [101, 4, 21, 0.3], '1 cup', 164), RICE, BAR], corrected_query: 'rice' } });
    await find('riice rice');
    expect(screen.getByText('Showing results for "rice"')).toBeTruthy();
    await find('rice');
    expect(listed()).toEqual(['White rice', 'Wild rice', 'Protein bar']);
    expect(screen.getByText(/^Contains information from Open Food Facts/)).toBeTruthy();
    expect(screen.getByText('Not found? Enter manually')).toBeTruthy();
    mockDb.search = async () => ({ data: { results: [], suggestions: [AVOCADO] } });
    await find('avokado');
    expect([!!screen.queryByText('Did you mean'), listed()]).toEqual([true, ['Avocado']]);
    mockDb.search = async () => { throw new Error('Network Error'); };
    await find('zzz');
    expect(screen.getByText('Search unavailable. Check your connection.')).toBeTruthy();
    mockDb.search = async () => ({ data: { results: [AVOCADO] } });
    await press(screen.getByText('Try again'));
    await wait(800);
    expect(listed()).toEqual(['Avocado']);
  });

  it('4: a food whose numbers changed in the food database, beside another of the same name: a new line takes the new ones, the line in the meal keeps its own, also one food later', async () => {
    await open({ mealId: 'foods' });
    await openFoods();
    mockDb.search = async () => ({ data: { results: [{ ...RICE, calories: 100 }, { ...RICE, id: 'rice2', calories: 200 }] } });
    await find('white rice');
    expect(listed()).toEqual(['White rice', 'White rice']);
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    expect(amount()).toEqual(['1', 'cup']); // the amount used last stays
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    await done();
    const kcal = () => rows().filter((r) => r.props.accessibilityLabel.startsWith('White rice')).map((r) => /(\d+) kcal/.exec(r.props.accessibilityLabel)?.[1]);
    expect(kcal()).toEqual(['205', '158']);
    await press(rows()[1]);
    await type('Food quantity', '2');
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    expect(kcal()).toEqual(['411', '158']);
  });
});

it('4: two spoons of a food on a day the food database has no spoons for it: the same weight and the same calories go into the next meal', async () => {
  const spread = raw('off_7', 'Peanut spread', [590, 22, 22, 48], '2 tbsp (32 g)', 32, { label_serving: true, supports_volume_units: true, cup_grams: 256, tbsp_grams: 16, tsp_grams: 5.3 });
  mockDb.meals[1].items = [line(spread, 2, 'tbsp')];
  mockDb.search = async () => ({ data: { results: [raw('off_7', 'Peanut spread', [590, 22, 22, 48], '100 g', 100)] } });
  await open({ mealId: 'typed' });
  await openFoods();
  await find('peanut');
  await press(screen.getAllByLabelText(/ kcal$/)[0]);
  expect(amount()).toEqual(['32', 'g']);
  await press(screen.getByTestId('quantity-log-food'));
  await wait();
  await done();
  expect(cardWords().slice(-3)).toEqual(['Peanut spread', '32 g · P 7 · C 7 · F 15', '189 kcal']);
});

describe('5: one food after another', () => {
  it('5: the amount opens at the typed words, then at the last amount, then at one serving; its button is "Add to meal"', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    for (const [q, want] of [['150 g chicken', ['150', 'g']], ['chicken', ['150', 'g']], ['protein bar', ['1', 'serving']]] as const) {
      await find(q);
      await press(screen.getAllByLabelText(/ kcal$/)[0]);
      expect(amount()).toEqual(want);
      expect(text(screen.getByTestId('quantity-log-food') as never)).toBe('Add to meal');
      expect(screen.getByText('For Chicken rice bowl')).toBeTruthy();
      await type('Food quantity', '');
      expect(screen.getByText('Enter a quantity greater than zero to use this food.')).toBeTruthy();
      expect(screen.getByTestId('quantity-log-food').props.accessibilityState.disabled).toBe(true);
      await press(screen.getByText('Cancel'));
    }
    expect(screen.queryByTestId('foods-done')).toBeNull();
  });

  it('5: after an added food the search is empty, the top has counted on, the food is named and said with the new sum, and Done stands there', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    const list = screen.getByTestId('food-search-line');
    await add('chicken', '150', 'g');
    expect(screen.getByTestId('food-search-line') === list).toBe(false); // the list starts anew, at its top, also when it was scrolled
    expect([search().props.value, foodsTop()[1], !!screen.queryByText('Added Chicken breast, grilled.')]).toEqual(['', 'Chicken rice bowl · 248 kcal · P 47 · C 0 · F 5', true]);
    await add('white rice', '1', 'cup');
    expect([foodsTop()[1], !!screen.queryByText('Added White rice, cooked.'), !!screen.queryByText('Added Chicken breast, grilled.')]).toEqual(['Chicken rice bowl · 453 kcal · P 51 · C 45 · F 6', true, false]);
    await wait(1000);
    const SPOKEN = ['Added Chicken breast, grilled. 248 kcal, P 47, C 0, F 5', 'Added White rice, cooked. 453 kcal, P 51, C 45, F 6'];
    expect(jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions).mock.calls.map(([said]) => said)).toEqual(SPOKEN);
    expect(screen.getByLabelText(SPOKEN[1]).props.accessibilityLiveRegion).toBe('polite'); // Android reads the line itself
    expect(text(screen.getByTestId('foods-done') as never)).toBe('Done');
  });

  it.each([['Done', done], ['the Back arrow', back], ["an iPhone's swipe", swipe], ["Android's Back", androidsBack], ['the tab Programs', programsTab]])('5: %s hands the added foods to the meal page, once, and nothing typed there is lost', async (_, leave) => {
    await open({ mealId: 'typed', planOfTheNextJob: 'p1' });
    await type('Name', 'Chicken bowl');
    await type('Your note, clients see it', 'Eat it warm.');
    await openFoods();
    await add('chicken', '150', 'g');
    await add('white rice', '1', 'cup');
    await leave();
    expect([here(), rows().length, boxes()[0]]).toEqual(['MealEditor', 2, undefined]);
    expect([screen.getByLabelText('Name').props.value, screen.getByLabelText('Your note, clients see it').props.value]).toEqual(['Chicken bowl', 'Eat it warm.']);
    expect(nav.getCurrentRoute()?.params).toMatchObject({ mealId: 'typed', planOfTheNextJob: 'p1' });
    await type('Name', 'Chicken bowl 2'); // drawn again: nothing is added twice
    expect(rows()).toHaveLength(2);
    await openFoods();
    await add('avocado', '70', 'g');
    await leave();
    expect([here(), rows().length, counted()]).toEqual(['MealEditor', 3, '565 kcal · P 52 · C 51 · F 16']);
    await save();
    expect(mockDb.sent).toEqual([{ key: 'PATCH /coach/meal-templates/typed', body: { name: 'Chicken bowl 2', description: 'Eat it warm.', calories_kcal: 565, protein_g: 52, carbs_g: 51, fats_g: 16,
      swap_template_ids: [], recipe_id: null, items: [line(CHICKEN, 150, 'g'), line(RICE, 1, 'cup'), line(AVOCADO, 70, 'g')] } }]);
  });

  it.each([['the Back arrow', back], ["an iPhone's swipe", swipe], ["Android's Back", androidsBack]])('5: %s with nothing added changes nothing', async (_, leave) => {
    await open({ mealId: 'typed' });
    await openFoods();
    await leave();
    expect([here(), cardWords(), boxes()]).toEqual(['MealEditor', ['Foods', EMPTY, 'Add a food'], ['620', '55', '60', '17']]);
  });

  it('5: Done pressed twice, and a page that hands back twice, add the foods once', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('avocado');
    const button = screen.getByTestId('foods-done');
    await act(async () => { await fireEvent.press(button); await fireEvent.press(button); });
    await wait();
    expect([here(), rows().length]).toEqual(['MealEditor', 1]);
    const { params } = nav.getCurrentRoute() as { params: object };
    await act(async () => { nav.setParams(JSON.parse(JSON.stringify(params))); });
    await wait();
    expect(rows()).toHaveLength(1);
  });

  it('5: "Add to meal" pressed again while its page slides away adds no second food', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('avocado');
    expect(mockAmount.last).toMatchObject({ visible: false, confirmLabel: 'Add to meal' });
    await act(async () => { mockAmount.last?.onConfirm(); });
    await done();
    expect(rows()).toHaveLength(1);
  });

  it('5: the twentieth food is taken, a further one is not: the amount says why and its button is off', async () => {
    mockDb.meals = [meal('m', 'Many', [0, 0, 0, 0], Array.from({ length: 19 }, () => line(PLAIN, 10, 'g')))];
    await open({ mealId: 'm' });
    await openFoods();
    await add('avocado');
    // On a phone the amount page still slides away here: it says nothing about twenty foods to the coach who added the last one.
    expect(mockAmount.last).toMatchObject({ visible: false, notice: null, blocked: false });
    await find('white rice');
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    expect(screen.getAllByText('Up to 20 foods. Remove one to add another.').length).toBeGreaterThan(0);
    expect(screen.getByTestId('quantity-log-food').props.accessibilityState.disabled).toBe(true);
    await press(screen.getByText('Cancel'));
    await done();
    expect(rows()).toHaveLength(20);
    await save();
    expect(bodies()[0].items).toHaveLength(20);
  });
});

describe('6: one food later', () => {
  it('6: a tap opens the amount at the saved one; "Save amount" counts on; it holds with Save meal, with the notice of today, once', async () => {
    await open({ mealId: 'foods' });
    await press(rows()[1]);
    expect(amount()).toEqual(['1', 'cup']);
    expect(['Save amount', 'Remove', 'Cancel'].map((w) => !!screen.queryByText(w))).toEqual([true, true, true]);
    await type('Food quantity', '2');
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    expect([cardWords().slice(5, 8), counted(), mockDb.sent]).toEqual([['White rice, cooked', '2 cup · P 9 · C 89 · F 1', '411 kcal'], '826 kcal · P 61 · C 106 · F 17', []]);
    await save();
    expect(mockDb.sent).toHaveLength(1);
    expect(bodies()[0]).toMatchObject({ calories_kcal: 826, protein_g: 61, carbs_g: 106, fats_g: 17 });
    expect(bodies()[0].items).toEqual([FOUR()[0], line(RICE, 2, 'cup'), FOUR()[2], FOUR()[3]]);
    expect(mockDb.notices).toBe(1);
  });

  it('6: an amount changed and changed back sends no items, and no client is told', async () => {
    await open({ mealId: 'foods' });
    for (const quantity of ['200', '150']) {
      await press(rows()[0]);
      await type('Food quantity', quantity);
      await press(screen.getByTestId('quantity-log-food'));
      await wait();
    }
    await save();
    expect(['items' in bodies()[0], mockDb.notices]).toEqual([false, 0]);
  });

  it('6: Cancel changes nothing; the same food twice: only the tapped one goes, also when Remove is pressed twice', async () => {
    mockDb.meals = [meal('m', 'Rice', [0, 0, 0, 0], [line(RICE, 1, 'cup'), line(RICE, 1, 'cup'), line(RICE, 2, 'cup')])];
    await open({ mealId: 'm' });
    await press(rows()[1]);
    await type('Food quantity', '9');
    await press(screen.getByText('Cancel'));
    expect(counted()).toBe('821 kcal · P 17 · C 179 · F 3');
    await press(rows()[0]);
    const remove = screen.getByText('Remove');
    await act(async () => { await fireEvent.press(remove); await fireEvent.press(remove); });
    await wait();
    expect(screen.queryByTestId('quantity-log-food')).toBeNull();
    expect(cardWords().filter((w) => / kcal$/.test(w))).toEqual(['205 kcal', '411 kcal']);
  });
});

describe('7: a line without numbers', () => {
  const buttons = () => jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] as AlertButton[];
  it('7: says so, keeps the four boxes, and a tap asks before it goes; without it the foods count', async () => {
    mockDb.meals[0].items = [OATS, line(RICE, 1, 'cup')];
    await open({ mealId: 'typed' });
    expect(cardWords()).toEqual(['Foods', 'Add', 'One food has no numbers, so the numbers you typed count.', 'Oats', '1 bowl · No numbers', 'White rice, cooked', '1 cup · P 4 · C 45 · F 1', '205 kcal']);
    expect([boxes(), counted()]).toEqual([['620', '55', '60', '17'], '620 kcal · P 55 · C 60 · F 17']);
    await press(rows()[0]);
    expect(screen.queryByTestId('quantity-log-food')).toBeNull();
    expect(jest.mocked(Alert.alert).mock.calls[0][0]).toBe('Remove Oats?');
    expect(buttons().map((b) => b.text).sort()).toEqual(['Keep it', 'Remove', 'Swap for another food']);
    await act(async () => { buttons().find((b) => b.text === 'Keep it')?.onPress?.(); });
    expect(rows()).toHaveLength(2);
    await act(async () => { buttons().find((b) => b.text === 'Remove')?.onPress?.(); });
    await wait();
    expect([rows().length, boxes()[0], counted()]).toEqual([1, undefined, '205 kcal · P 4 · C 45 · F 1']);
    expect(card().getByText('Counted from the foods now. You had typed 620 kcal · P 55 · C 60 · F 17.')).toBeTruthy();
  });

  it('7: saved with one, the typed numbers go and no items; two are said as two', async () => {
    mockDb.meals[0].items = [OATS, { name: 'Honey', grams: 10 }];
    await open({ mealId: 'typed' });
    expect(cardWords().slice(2)).toEqual(['2 foods have no numbers, so the numbers you typed count.', 'Oats', '1 bowl · No numbers', 'Honey', '10 g · No numbers']);
    await save();
    expect([bodies()[0].calories_kcal, 'items' in bodies()[0]]).toEqual([620, false]);
  });
});

describe('8: the limits', () => {
  it.each([[2000, false], [2001, true]])('8: foods of %i kcal together: Save meal off is %s', async (kcal, over) => {
    mockDb.meals = [meal('m', 'Big', [0, 0, 0, 0], [line(PLAIN, 1000, 'g'), line(PLAIN, kcal - 1000, 'g')])];
    await open({ mealId: 'm' });
    expect([!!card().queryByText(LIMIT), saveButton().props.accessibilityState.disabled, counted()?.split(' kcal')[0], rows().length]).toEqual([over, over, over ? '2,001' : '2,000', 2]);
    expect(screen.queryAllByText(LIMIT)).toHaveLength(over ? 1 : 0);
  });

  it('8: over the limit what was typed and added stays, and one food less can be saved', async () => {
    await open({ mealId: 'typed' });
    await type('Name', 'Feast');
    await openFoods();
    await add('plain', '1500', 'g');
    await add('plain', '700', 'g');
    await done();
    expect([!!card().queryByText(LIMIT), saveButton().props.accessibilityState.disabled, screen.getByLabelText('Name').props.value]).toEqual([true, true, 'Feast']);
    await press(rows()[1]);
    await press(screen.getByText('Remove'));
    await wait();
    await save();
    expect(bodies()[0]).toMatchObject({ name: 'Feast', calories_kcal: 1500 });
  });
});

it('9: beside a recipe the foods decide the numbers; taking the link off changes none of them and sends no items', async () => {
  mockDb.recipes = [{ id: 'r1', title: 'Rice bowl', servings: 1, calories: 900, protein: 1, carbs: 1, fat: 1, is_public: true, created_by_id: 'coach', allergens: [], allergens_declared: true }];
  mockDb.meals[1].recipe_id = 'r1';
  await open({ mealId: 'foods' });
  expect([!!screen.queryByText('Rice bowl'), counted()]).toEqual([true, '620 kcal · P 56 · C 62 · F 17']);
  await press(screen.getByLabelText('Remove link'));
  expect(counted()).toBe('620 kcal · P 56 · C 62 · F 17');
  await act(async () => { nav.navigate('MealRecipePicker', { mealId: 'foods', mealName: '', recipeId: null }); });
  await wait();
  await press(screen.getByTestId('recipe-r1'));
  await wait();
  expect([here(), counted(), rows().length]).toEqual(['MealEditor', '620 kcal · P 56 · C 62 · F 17', 4]);
  await save();
  expect([bodies()[0].recipe_id, 'calories_kcal' in bodies()[0], 'items' in bodies()[0], mockDb.meals[1].calories_kcal]).toEqual(['r1', false, false, 620]);
});

const QUICK = 'Enter manually';
/** The boxes of the client's own form: its number boxes stand in the order calories, protein, carbs, fat. */
const numbersOfForm = () => screen.getAllByPlaceholderText('0');
const fill = async (name: string | null, numbers: string[], portion?: [string, string]) => {
  if (name !== null) await act(async () => { await fireEvent.changeText(screen.getByPlaceholderText('Food name'), name); });
  for (const [i, value] of numbers.entries()) await act(async () => { await fireEvent.changeText(numbersOfForm()[i], value); });
  if (portion) {
    await act(async () => { await fireEvent.changeText(screen.getByPlaceholderText('1'), portion[0]); });
    await act(async () => { await fireEvent.changeText(screen.getByPlaceholderText('serving'), portion[1]); });
  }
};
const addQuick = async () => { await press(screen.getByTestId('manual-log-food')); await wait(); };
const alerts = () => jest.mocked(Alert.alert).mock.calls;
const answer = async (label: string) => { const button = (alerts().at(-1)?.[2] as AlertButton[]).find((b) => b.text === label); expect(button).toBeDefined(); await act(async () => { button?.onPress?.(); }); await wait(); };

describe('10: an own food', () => {
  it('10: Enter manually opens the form with one button; the food goes into the meal as one serving of the portion typed, and none is made on the server', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('avocado', '70', 'g');
    await press(screen.getByLabelText(QUICK));
    expect([!!screen.queryByText('Food details'), text(screen.getByTestId('manual-log-food') as never), !!screen.queryByTestId('foods-done'), !!screen.queryByText('Add foods')]).toEqual([true, 'Add to meal', false, false]);
    await fill('Protein pancakes', ['280', '30.4', '40', '0'], ['2', 'pieces']);
    await addQuick();
    expect([!!screen.queryByText('Food details'), !!screen.queryByText('Added Protein pancakes.'), !!screen.queryByTestId('foods-done'), foodsTop()[1]]).toEqual([false, true, true, 'Chicken rice bowl · 392 kcal · P 31 · C 46 · F 10']);
    await done();
    expect(cardWords().slice(-3)).toEqual(['Protein pancakes', '2 pieces · P 30 · C 40 · F 0', '280 kcal']);
    await save();
    expect(bodies()[0].items[1]).toEqual({ name: 'Protein pancakes', portion: '2 pieces', kcal: 280, protein_g: 30, carbs_g: 40, fats_g: 0, quantity: 1, unit: 'serving',
      food: { name: 'Protein pancakes', calories: 280, protein: 30.4, carbs: 40, fat: 0, nutrient_basis: 'PER_SERVING', serving_size: '2 pieces' } });
    expect(mockDb.asked.filter((a) => a.includes('foods'))).toEqual([]);
    await act(async () => { nav.navigate('MealEditor', undefined); });
    await wait();
    await openFoods();
    expect(listed()).toContain('Protein pancakes'); // from now on one of the coach's own
  });

  it('10: "Not found? Enter manually" takes the typed words as the name; Back to search has them still', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await find('grandma pancakes');
    await press(screen.getByText('Not found? Enter manually'));
    expect(screen.getByPlaceholderText('Food name').props.value).toBe('grandma pancakes');
    await press(screen.getByText('Back to search'));
    expect([search().props.value, !!screen.queryByText('Food details')]).toEqual(['grandma pancakes', false]);
  });

  it('10: 0 is a number, an empty box is not; what cannot be counted is said, and nothing is added', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await press(screen.getByLabelText(QUICK));
    await fill('Water', ['0', '0', '0']);
    expect(screen.getByTestId('manual-log-food').props.accessibilityState.disabled).toBe(true);
    await fill('', ['0', '0', '0', '0']);
    for (const [name, numbers, portion, said] of [['', ['0'], ['1', 'cup'], 'A food name is required.'], ['Water', ['0'], ['0', 'cup'], 'Enter a portion quantity greater than zero.'],
      ['Water', ['-5'], ['1', 'cup'], 'Calories must be zero or a positive number.'], ['Water', ['0', 'a lot'], ['1', 'cup'], 'Protein must be zero or a positive number.']] as [string, string[], [string, string], string][]) {
      await fill(name, numbers, portion);
      await addQuick();
      expect([alerts().at(-1)?.slice(0, 2), !!screen.queryByText('Food details')]).toEqual([['Missing info', said], true]);
    }
    await fill('Water', ['0', '0', '0', '0'], ['1', 'cup']);
    await addQuick();
    await done();
    expect(cardWords().slice(-3)).toEqual(['Water', '1 cup · P 0 · C 0 · F 0', '0 kcal']);
  });

  it('10: a portion typed in grams can be weighed later', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await press(screen.getByLabelText(QUICK));
    await fill('Stew', ['300', '20', '30', '10,5'], ['200', 'g']);
    await addQuick();
    await done();
    expect(cardWords().slice(-3)).toEqual(['Stew', '200 g · P 20 · C 30 · F 11', '300 kcal']);
    await press(rows()[0]);
    await press(screen.getByLabelText('Portion unit g'));
    await type('Food quantity', '100');
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    expect(cardWords().slice(-3)).toEqual(['Stew', '100 g · P 10 · C 15 · F 5', '150 kcal']);
  });

  it.each([['the Back arrow', back], ["an iPhone's swipe", swipe], ["Android's Back", androidsBack]])('10: %s in the form goes back to the search first, then hands the added foods over', async (_, leave) => {
    await open({ mealId: 'typed' });
    await openFoods();
    await press(screen.getByLabelText(QUICK));
    await leave();
    expect([here(), !!screen.queryByText('Food details')]).toEqual(['MealFoods', false]); // also with nothing added yet
    await add('avocado');
    await press(screen.getByLabelText(QUICK));
    await leave();
    expect([here(), !!screen.queryByText('Food details'), !!screen.queryByText('Added Avocado.')]).toEqual(['MealFoods', false, true]);
    await leave();
    expect([here(), rows().length]).toEqual(['MealEditor', 1]);
  });

  it.each([['Back to search', async () => press(screen.getByText('Back to search'))], ['the Back arrow', back], ["an iPhone's swipe", swipe], ["Android's Back", androidsBack]])(
    '10: %s in a half-typed form, then Enter manually again: what was typed stands there still, as in the form of the client', async (_, leave) => {
      const typedIn = () => [screen.getByPlaceholderText('Food name').props.value, ...numbersOfForm().map((b) => b.props.value), screen.getByPlaceholderText('1').props.value, screen.getByPlaceholderText('serving').props.value];
      await open({ mealId: 'typed' });
      await openFoods();
      await press(screen.getByLabelText(QUICK));
      await fill('Protein pancakes', ['280', '30', '40'], ['2', 'pieces']);
      await leave();
      await press(screen.getByLabelText(QUICK));
      expect(typedIn()).toEqual(['Protein pancakes', '280', '30', '40', '', '2', 'pieces']);
      // The words of a search that found nothing are the name now; the numbers stay.
      await leave();
      await find('grandma pancakes');
      await press(screen.getByText('Not found? Enter manually'));
      expect(typedIn()).toEqual(['grandma pancakes', '280', '30', '40', '', '2', 'pieces']);
      await fill(null, ['280', '30', '40', '5']);
      await addQuick();
      await press(screen.getByLabelText(QUICK));
      expect(typedIn()).toEqual(['', '', '', '', '', '1', 'serving']); // that food is in the meal: the next one starts empty
    });

  it.each([['1,200', '1,200 kcal'], ['1,200.5', '1,201 kcal'], ['10,5', '11 kcal'], ['0,375', '0 kcal']])('10: %s typed as calories is %s', async (typed, kcal) => {
    await open({ mealId: 'typed' });
    await openFoods();
    await press(screen.getByLabelText(QUICK));
    await fill('Stew', [typed, '20', '30', '10']);
    await addQuick();
    await done();
    expect(cardWords().at(-1)).toBe(kcal);
  });

  it.each(['12,34,5', '1,2000', '1.200,5'])('10: %s is no number anybody can read: the form says so and adds nothing', async (typed) => {
    await open({ mealId: 'typed' });
    await openFoods();
    await press(screen.getByLabelText(QUICK));
    await fill('Stew', [typed, '20', '30', '10']);
    await addQuick();
    expect([alerts().at(-1)?.slice(0, 2), !!screen.queryByText('Food details')]).toEqual([['Missing info', 'Calories must be zero or a positive number.'], true]);
  });

  it('10: with 20 foods neither link is there', async () => {
    mockDb.meals = [meal('m', 'Many', [0, 0, 0, 0], Array.from({ length: 19 }, () => line(PLAIN, 10, 'g')))];
    await open({ mealId: 'm' });
    await openFoods();
    expect(screen.getByText('Enter manually')).toBeTruthy();
    await add('avocado');
    expect(screen.queryByText('Enter manually')).toBeNull();
    await find('zzz');
    expect(screen.queryByText(/Enter manually/)).toBeNull();
  });
});

describe('11: swap for another food', () => {
  const swap = async (i: number) => { await press(rows()[i]); await press(screen.getByText('Swap for another food')); await wait(); expect(here()).toBe('MealFoods'); };
  it('11: from the amount: the page says what goes; the food tapped there, with its amount, takes its place and the coach is back', async () => {
    await open({ mealId: 'foods' });
    await swap(1);
    expect(words(screen.getAllByRole('header').find((h) => text(h as never) === 'Swap for another food')?.parent as never)).toEqual(['Swap for another food', 'Instead of White rice, cooked']);
    await find('plain');
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    expect(text(screen.getByTestId('quantity-log-food') as never)).toBe('Use this food');
    await press(screen.getByLabelText('Portion unit g'));
    await type('Food quantity', '300');
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    expect([here(), cardWords().filter((w) => /^(Chicken|White|Plain|Avocado|Broccoli)/.test(w)), counted()]).toEqual(['MealEditor', ['Chicken breast, grilled', 'Plain', 'Avocado', 'Broccoli, steamed'], '715 kcal · P 55 · C 20 · F 19']);
    await save();
    expect(bodies()[0].items).toEqual([FOUR()[0], line(PLAIN, 300, 'g'), FOUR()[2], FOUR()[3]]);
    expect(mockDb.notices).toBe(1);
  });

  it.each([['the Back arrow', back], ["an iPhone's swipe", swipe], ["Android's Back", androidsBack]])('11: %s without a pick changes nothing', async (_, leave) => {
    await open({ mealId: 'foods' });
    await swap(1);
    await find('plain');
    await leave();
    expect([here(), rows().length, counted(), !!screen.queryByTestId('quantity-log-food')]).toEqual(['MealEditor', 4, '620 kcal · P 56 · C 62 · F 17', false]);
    await save();
    expect('items' in bodies()[0]).toBe(false);
  });

  it('11: of two of one food only the tapped one goes, also with 20 foods; Enter manually can take its place too', async () => {
    mockDb.meals = [meal('m', 'Many', [0, 0, 0, 0], Array.from({ length: 20 }, () => line(PLAIN, 10, 'g')))];
    await open({ mealId: 'm' });
    await swap(4);
    await press(screen.getByLabelText(QUICK));
    expect(text(screen.getByTestId('manual-log-food') as never)).toBe('Use this food');
    await fill('Stew', ['300', '20', '30', '10']);
    await addQuick();
    expect([here(), rows().length, rows().map((r) => r.props.accessibilityLabel.split(',')[0]).indexOf('Stew')]).toEqual(['MealEditor', 20, 4]);
  });

  it('11: a food without numbers can be swapped from its question', async () => {
    mockDb.meals[0].items = [OATS, line(RICE, 1, 'cup')];
    await open({ mealId: 'typed' });
    await press(rows()[0]);
    await answer('Swap for another food');
    expect(screen.getByText('Instead of Oats')).toBeTruthy();
    await find('avocado');
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    expect([here(), rows().map((r) => r.props.accessibilityLabel.split(',')[0]), counted()?.split(' · ')[0]]).toEqual(['MealEditor', ['Avocado', 'White rice'], '317 kcal']);
  });
});

describe('11: the amount page still slides away', () => {
  /** What a finger still finds on it: its two links. */
  const link = (label: string) => (mockAmount.last?.under.props.children as React.ReactElement<Row>[]).find((l) => l.props.label === label)?.props.onPress as () => void;
  it('11: "Swap for another food" tapped after "Save amount" opens nothing, and foods added next are all there', async () => {
    await open({ mealId: 'foods' });
    await press(rows()[1]);
    await type('Food quantity', '2');
    await press(screen.getByTestId('quantity-log-food'));
    expect(mockAmount.last).toMatchObject({ visible: false });
    await act(async () => link('Swap for another food')());
    await wait();
    if (here() === 'MealEditor') await openFoods();
    await add('plain', '300', 'g');
    if (here() === 'MealFoods') { await add('protein bar'); await done(); }
    expect(rows().map((r) => r.props.accessibilityLabel.split(',')[0])).toEqual(['Chicken breast', 'White rice', 'Avocado', 'Broccoli', 'Plain', 'Protein bar']);
  });

  it('11: "Remove" tapped after "Save amount" or "Cancel" takes no food out', async () => {
    await open({ mealId: 'foods' });
    await press(rows()[1]);
    await press(screen.getByText('Cancel'));
    await act(async () => link('Remove')());
    await wait();
    expect(rows()).toHaveLength(4);
  });
});

describe('12: the name of a new meal', () => {
  it('12: it follows the foods, so a meal is saved with not one letter typed', async () => {
    await open();
    await openFoods();
    expect(foodsTop()).toEqual(['Add foods']);
    await add('chicken', '150', 'g');
    await add('white rice', '1', 'cup');
    expect(foodsTop()[1]).toBe('Chicken breast and white rice · 453 kcal · P 51 · C 45 · F 6');
    await done();
    expect(screen.getByLabelText('Name').props.value).toBe('Chicken breast and white rice');
    await openFoods();
    await add('avocado', '70', 'g');
    await done();
    expect([screen.getByLabelText('Name').props.value, saveButton().props.accessibilityState.disabled]).toEqual(['Chicken breast, white rice and avocado', false]);
    await save();
    expect(mockDb.sent.map((s) => [s.key, s.body.name, s.body.items.length])).toEqual([['POST /coach/meal-templates', 'Chicken breast, white rice and avocado', 3]]);
  });

  it('12: a typed name stays; a box left empty follows the foods again', async () => {
    await open();
    await openFoods();
    await add('avocado');
    await done();
    await type('Name', '');
    expect(screen.getByLabelText('Name').props.value).toBe(''); // while the coach types it stays empty
    await type('Name', 'Snack');
    await press(rows()[0]);
    await press(screen.getByText('Remove'));
    expect(screen.getByLabelText('Name').props.value).toBe('Snack');
    await openFoods();
    expect(foodsTop()[1]).toBe('Snack');
    await add('white rice');
    await done();
    expect(screen.getByLabelText('Name').props.value).toBe('Snack');
    await type('Name', ' ');
    await act(async () => { await fireEvent(screen.getByLabelText('Name'), 'blur'); });
    expect(screen.getByLabelText('Name').props.value).toBe('White rice');
  });

  it('12: a food with more than 120 letters before its first comma names its meal too, cut at a word: it is saved with not one letter typed', async () => {
    const long = `Mediterranean ${'very '.repeat(38)}long`;
    mockDb.search = async () => ({ data: { results: [raw('long', `${long}, cooked`, [100, 1, 1, 1], '100 g', 100)] } });
    await open();
    await openFoods();
    await add('mediterranean');
    await done();
    const name = `Mediterranean ${'very '.repeat(21)}`.trim();
    expect([name.length <= 120, `${name} very`.length > 120, screen.getByLabelText('Name').props.value, saveButton().props.accessibilityState.disabled]).toEqual([true, true, name, false]);
    await save();
    expect([bodies()[0].name, bodies()[0].items[0].name]).toEqual([name, `${long}, cooked`]);
  });

  it('12: the name of a saved meal is never touched', async () => {
    await open({ mealId: 'foods' });
    await press(rows()[0]);
    await press(screen.getByText('Remove'));
    await wait();
    expect(screen.getByLabelText('Name').props.value).toBe('Dinner bowl');
    await type('Name', '');
    await act(async () => { await fireEvent(screen.getByLabelText('Name'), 'blur'); });
    expect(screen.getByLabelText('Name').props.value).toBe('');
  });
});

describe('13: leaving', () => {
  const WAYS: [string, () => Promise<void>][] = [['the Back arrow', back], ["an iPhone's swipe", swipe], ["Android's Back", androidsBack], ['the tab Programs', programsTab]];
  const change: Record<string, () => Promise<void>> = {
    added: async () => { await openFoods(); await add('avocado'); await done(); },
    changed: async () => { await press(rows()[0]); await type('Food quantity', '200'); await press(screen.getByTestId('quantity-log-food')); await wait(); },
    'taken out': async () => { await press(rows()[0]); await press(screen.getByText('Remove')); await wait(); },
  };
  it.each(WAYS.flatMap(([name, leave]) => Object.keys(change).map((what) => [name, what, leave] as const)))('13: %s with a food %s asks once; Stay keeps everything, Leave goes and sends nothing', async (_, what, leave) => {
    await open({ mealId: 'foods' });
    await change[what]();
    const before = cardWords();
    await leave();
    expect([here(), alerts().map(([title, line, buttons]) => [title, line, (buttons as AlertButton[]).map((b) => b.text)])]).toEqual(['MealEditor', [['Leave without saving?', undefined, ['Stay', 'Leave']]]]);
    await answer('Stay');
    expect([here(), cardWords()]).toEqual(['MealEditor', before]);
    await leave();
    await answer('Leave');
    expect([here(), alerts().length, mockDb.sent]).toEqual(['ProgramsLibrary', 2, []]);
  });

  it('13: two taps on Back ask one question', async () => {
    await open({ mealId: 'foods' });
    await change.added();
    await back();
    await back();
    expect(alerts()).toHaveLength(1);
  });

  it.each(WAYS)('13: %s asks nothing when nothing about the foods is new: not for a name, nor for an amount changed and changed back', async (_, leave) => {
    await open({ mealId: 'foods' });
    await type('Name', 'Late dinner');
    for (const quantity of ['200', '150']) { await press(rows()[0]); await type('Food quantity', quantity); await press(screen.getByTestId('quantity-log-food')); await wait(); }
    await leave();
    expect([here(), alerts()]).toEqual(['ProgramsLibrary', []]);
  });

  it('13: saved or archived, nothing is asked; after a save that failed it is', async () => {
    mockDb.fail['PATCH /coach/meal-templates/foods'] = new Error('Network Error');
    await open({ mealId: 'foods' });
    await change.added();
    await save();
    await back();
    expect([here(), alerts().map(([title]) => title)]).toEqual(['MealEditor', ['Leave without saving?']]);
    await answer('Stay');
    mockDb.fail = {};
    await save();
    expect([here(), alerts().length]).toEqual(['ProgramsLibrary', 1]);
    await act(async () => { nav.navigate('MealEditor', { mealId: 'rice2' }); });
    await wait();
    await change.added();
    await press(screen.getByText('Archive this meal'));
    await answer('Archive');
    expect([here(), alerts().length]).toEqual(['ProgramsLibrary', 2]);
  });

  describe('while a save is on its way', () => {
    const PATCH = 'PATCH /coach/meal-templates/foods';
    const held = async (what: string) => {
      let land = () => {};
      mockDb.hold[PATCH] = new Promise<void>((ok) => { land = ok; });
      await open({ mealId: 'foods' });
      await change[what]?.();
      await press(saveButton());
      return async () => { await act(async () => land()); await wait(); };
    };
    it.each(WAYS.flatMap(([name, leave]) => Object.keys(change).map((what) => [name, what, leave] as const)))('13: %s with a food %s holds the page without a word; the save fails, and the foods are there', async (_, what, leave) => {
      mockDb.fail[PATCH] = new Error('Network Error');
      const land = await held(what);
      const before = cardWords();
      await leave();
      expect([here(), alerts()]).toEqual(['MealEditor', []]);
      await land();
      expect([here(), cardWords(), !!screen.queryByText('That did not save. Check your connection, then try again.')]).toEqual(['MealEditor', before, true]);
      await leave();
      expect(alerts().map(([title]) => title)).toEqual(['Leave without saving?']);
    });

    it.each(WAYS)('13: %s, and the save goes through: this page closes and no other, nothing is asked', async (_, leave) => {
      const land = await held('added');
      await leave();
      await land();
      expect([here(), alerts(), mockDb.sent.length, mockDb.notices]).toEqual(['ProgramsLibrary', [], 1, 1]);
    });

    it('13: with no food changed the page is not held: there is nothing on it that asks today', async () => {
      const land = await held('none');
      await back();
      expect(here()).toBe('ProgramsLibrary');
      await land();
      expect([here(), alerts()]).toEqual(['ProgramsLibrary', []]);
    });
  });

  it('13: a tap on the tab from Add foods with nothing added asks for the foods that wait on the meal page', async () => {
    await open({ mealId: 'foods' });
    await change['taken out']();
    await openFoods();
    await programsTab();
    expect([here(), alerts().map(([title]) => title)]).toEqual(['MealFoods', ['Leave without saving?']]);
    await answer('Leave');
    expect(here()).toBe('ProgramsLibrary');
  });
});

describe('what else can happen', () => {
  it('Save meal pressed twice makes one meal', async () => {
    await open();
    await type('Name', 'Bowl');
    await openFoods();
    await add('avocado');
    await done();
    let go = () => {};
    mockDb.hold['POST /coach/meal-templates'] = new Promise<void>((ok) => { go = ok; });
    await press(saveButton());
    await press(saveButton());
    await act(async () => go());
    await wait();
    expect(mockDb.sent.map((s) => [s.key, s.body.items.length])).toEqual([['POST /coach/meal-templates', 1]]);
  });

  it('while a save is on its way nothing leads to another page: a new meal is made once; after a save that failed all of it is back', async () => {
    await open();
    await openFoods();
    await add('avocado');
    await done();
    let land = () => {};
    mockDb.hold['POST /coach/meal-templates'] = new Promise<void>((ok) => { land = ok; });
    mockDb.fail['POST /coach/meal-templates'] = new Error('Network Error');
    await press(saveButton());
    const doors = () => [card().getByLabelText('Add a food', hidden), front().getByLabelText('Add an option', hidden), rows()[0]];
    const off = () => doors().map((door) => !!door.props.accessibilityState?.disabled);
    expect(off()).toEqual([true, true, true]);
    for (const i of [0, 1, 2]) {
      await press(doors()[i]);
      await wait();
      expect([here(), !!screen.queryByTestId('quantity-log-food')]).toEqual(['MealEditor', false]);
    }
    await act(async () => land());
    await wait();
    expect([here(), off()]).toEqual(['MealEditor', [false, false, false]]);
    mockDb.fail = {};
    await save();
    expect([here(), mockDb.meals.filter((m) => m.name === 'Avocado').length]).toEqual(['ProgramsLibrary', 1]);
  });

  describe('two devices of one coach: the other one saved other foods after this page was opened', () => {
    const other = async (readAgain: boolean) => {
      await open({ mealId: 'foods' });
      Object.assign(mockDb.meals[1], { items: mockStored([line(RICE, 2, 'cup')]), calories_kcal: 411, protein_g: 9, carbs_g: 89, fats_g: 1 });
      if (readAgain) { await act(async () => { void client.invalidateQueries({ queryKey: ['meal-templates'] }); }); await wait(); }
    };
    it.each([['as it was', false], ['read again meanwhile', true]])('a new name saved here, the list %s, leaves the foods and the numbers of the other one alone', async (_, readAgain) => {
      await other(readAgain);
      await type('Name', 'Late dinner');
      await save();
      expect(mockDb.sent).toEqual([{ key: 'PATCH /coach/meal-templates/foods', body: { name: 'Late dinner', description: '', swap_template_ids: [], recipe_id: null } }]);
      expect([mockDb.meals[1].name, mockDb.meals[1].calories_kcal, mockDb.meals[1].items.length]).toEqual(['Late dinner', 411, 1]);
    });
    it('foods this coach did not touch ask nothing on the way out', async () => {
      await other(true);
      await back();
      expect([here(), alerts()]).toEqual(['ProgramsLibrary', []]);
    });
    it('foods changed here go with their own numbers', async () => {
      await other(true);
      await press(rows()[3]);
      await press(screen.getByText('Remove'));
      await wait();
      await save();
      expect(bodies()[0]).toMatchObject({ calories_kcal: 565, protein_g: 52, carbs_g: 51, fats_g: 16, items: FOUR().slice(0, 3) });
    });
  });

  it('a save that fails keeps the foods and says so; pressed again it sends the same, numbers and foods in one request', async () => {
    mockDb.fail['PATCH /coach/meal-templates/foods'] = Object.assign(new Error('Network Error'), { isAxiosError: true });
    await open({ mealId: 'foods' });
    await press(rows()[3]);
    await press(screen.getByText('Remove'));
    await wait();
    await save();
    expect([here(), rows().length, !!screen.queryByText('That did not save. Check your connection, then try again.')]).toEqual(['MealEditor', 3, true]);
    mockDb.fail = {};
    await save();
    expect([here(), mockDb.sent.length, mockDb.sent[1]]).toEqual(['ProgramsLibrary', 2, mockDb.sent[0]]);
    expect(bodies()[1]).toMatchObject({ calories_kcal: 565, items: FOUR().slice(0, 3) });
  });

  it('a meal archived on another phone while its foods change: the save is refused, said, and the foods stay on the page', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('avocado');
    await done();
    mockDb.meals[0].archived_at = '2026-12-25T09:00:00.000Z';
    await save();
    expect([here(), rows().length, !!screen.queryByText('That did not save. Try again in a moment.')]).toEqual(['MealEditor', 1, true]);
  });

  it('the signal goes while a food is searched: it is said, own foods stay and can be added', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    mockOnline = false;
    await find('r'); // the phone tells the page
    await find('rice');
    expect([!!screen.queryByText('Search unavailable. Check your connection.'), listed()]).toEqual([true, ['White rice']]);
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    await press(screen.getByTestId('quantity-log-food'));
    await done();
    expect(rows()).toHaveLength(1);
  });

  it('300 meals of 20 foods: a coach\'s own foods are counted when the meals come, not with every letter and every added food', async () => {
    const many = Array.from({ length: 300 }, (_, i) => meal(`m${i}`, `Meal ${i}`, [0, 0, 0, 0], Array.from({ length: 20 }, (__, k) => line({ ...PLAIN, id: `f${(i * 7 + k) % 900}`, name: `Food ${(i * 7 + k) % 900}` }, 10, 'g'))));
    mockDb.meals = many;
    const count = jest.spyOn(require('../../../../utils/log/mealFoods'), 'foodsOfMeals');
    await open();
    await openFoods();
    await add('avocado');
    await find('foo');
    expect([count.mock.calls.length, listed().length]).toEqual([1, 5]);
  });

  it('two coaches on one phone: nothing of the first one\'s foods is left', async () => {
    await open({ mealId: 'foods' });
    await openFoods();
    await screen.unmount();
    client.clear(); // as a sign-out does
    mockDb.meals = [];
    await open();
    await openFoods();
    expect([listed(), !!screen.queryByText('No foods yet')]).toEqual([[], true]);
  });
});
