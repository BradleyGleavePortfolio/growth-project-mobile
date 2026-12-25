/** LS lens, round 1 of growth-project-mobile#1249: attacks on the numbers and the foods of a meal. The harness is that of mealFoods.pages.test.tsx. */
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
const foodsTop = () => words(screen.getAllByRole('header').find((h) => text(h as never) === 'Add foods')?.parent as never);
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

import { buildPlanDay } from '../../../../utils/log/foodDay';
import { groceryItems, ingredientRows } from '../../../client/mealplan/planMeal';

const NUMBERS = /([\d,]+)\D+kcal, ([\d,]+)\D+g protein, ([\d,]+)\D+g carbs, ([\d,]+)\D+g fat\./;
/** The four numbers the amount page says. */
const page = () => NUMBERS.exec(text(screen.getByTestId('portion-summary') as never))!.slice(1).map((n) => Number(n.replace(',', '')));
/** The four numbers a row of the card says. */
const rowSays = (i: number) => /([\d,]+) kcal, P ([\d,]+), C ([\d,]+), F ([\d,]+)/.exec(rows()[i].props.accessibilityLabel)!.slice(1).map((n) => Number(n.replace(',', '')));
const topSays = () => /([\d,]+) kcal · P ([\d,]+) · C ([\d,]+) · F ([\d,]+)/.exec(counted()!)!.slice(1).map((n) => Number(n.replace(',', '')));
const sums = (all: number[][]) => all.reduce((a, b) => a.map((n, i) => n + b[i]), [0, 0, 0, 0]);
const body4 = (b: Row) => [b.calories_kcal, b.protein_g, b.carbs_g, b.fats_g];
const found = (...foods: Row[]) => { mockDb.search = async (q: string) => ({ data: { results: foods.filter((f) => f.name.toLowerCase().includes(q.replace(/^[\d.]+ /, '').toLowerCase())), ...(foods.find((f) => f.reply)?.reply ?? {}) } }); };

const EGG = raw('egg', 'Egg, whole', [143, 12.6, 0.7, 9.5], '1 large (50g)', 50);
const NOPORTION = { id: 'np', name: 'Turkey mince', calories: 148, protein_g: 19.7, carbs_g: 0, fat_g: 7.7, nutrient_basis: 'PER_100G', supports_volume_units: false };
const SCOOP = { id: 'scoop', name: 'Whey scoop', calories: 121, protein_g: 24.5, carbs_g: 2.5, fat_g: 1.5, nutrient_basis: 'PER_SERVING', serving_description: '1 scoop' };
const OIL = raw('oil', 'Olive oil', [884, 0, 0, 100], '1 tbsp', 14, { supports_volume_units: true, cup_grams: 218, tbsp_grams: 14, tsp_grams: 5 });
const WATER = raw('water', 'Black coffee', [0, 0, 0, 0], '1 mug', 240);

describe('LS a: every unit, from the amount page to the row, the sum, the request, the same meal opened again and the client', () => {
  it.each<[string, Row, string | undefined, string | undefined, string]>([
    ['grams', CHICKEN, '150', 'g', '150 g'], ['grams with a comma', CHICKEN, '62,5', 'g', '62.5 g'], ['ounces', CHICKEN, '5', 'oz', '5 oz'], ['a cup', RICE, '1.5', 'cup', '1.5 cup'],
    ['a third of a cup', RICE, '0.333', 'cup', '0.33 cup'], ['tablespoons', OIL, '2', 'tbsp', '2 tbsp'], ['teaspoons', OIL, '1', 'tsp', '1 tsp'], ['its own portion', EGG, '1', 'serving', '1 large (50g)'],
    ['two of its own portion', EGG, '2', 'serving', '2 x 1 large (50g)'], ['no portion', NOPORTION, '1', 'serving', '100 g'], ['no portion, two and a half', NOPORTION, '2.5', 'serving', '250 g'],
    ['a label', BAR, '1', 'serving', '1 bar (60 g)'], ['per serving, no weight', SCOOP, '2', 'serving', '2 x 1 scoop'], ['no calories at all', WATER, '1', 'serving', '1 mug'],
  ])('%s', async (_, food, quantity, unit, portion) => {
    found(food, AVOCADO);
    await open({ mealId: 'typed' });
    await openFoods();
    await find(food.name.toLowerCase());
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    await press(screen.getByLabelText(`Portion unit ${unit}`));
    await type('Food quantity', quantity!);
    const said = page();
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    await add('avocado', '70', 'g');
    await done();
    expect([rowSays(0), topSays()]).toEqual([said, sums([said, rowSays(1)])]);
    expect(rows()[0].props.accessibilityLabel).toContain(`, ${portion}, `);
    await save();
    const sent = bodies()[0];
    expect([body4(sent), sent.items.length]).toEqual([sums([said, [112, 1, 6, 10]]), 2]);
    // The server's own limits: whole numbers.
    expect(body4(sent).every(Number.isInteger)).toBe(true);
    // Opened again from the server's answer.
    await act(async () => { nav.navigate('MealEditor', { mealId: 'typed' }); });
    await wait();
    expect([rowSays(0), topSays()]).toEqual([said, body4(sent)]);
    await press(rows()[0]);
    expect([amount(), page()]).toEqual([[String(Number(quantity!.replace(',', '.'))), unit], said]);
    await press(screen.getByTestId('quantity-log-food')); // the same amount saved again
    await wait();
    mockDb.notices = 0;
    await save();
    expect(['items' in bodies()[1], body4(bodies()[1]), mockDb.notices]).toEqual([false, body4(sent), 0]);
    // The client: the Food day, the meal's page, the grocery list.
    const stored = mockDb.meals[0] as any;
    const [slot] = buildPlanDay([{ id: 'p', name: 'Plan', slots: [{ id: 's', slot_label: 'lunch', order: 0, meal_template: stored, meal_template_id: 'typed' }] } as any], []).slots;
    expect([slot.foods[0], [slot.kcal, slot.protein, slot.carbs, slot.fat]]).toEqual([{ name: food.name, portion }, body4(sent)]);
    expect(ingredientRows(null, stored.items)[0]).toEqual({ name: food.name, amount: portion });
    expect(groceryItems(null, stored.items)[0]).toEqual(unit === 'g' ? { name: food.name, quantity: Number(quantity!.replace(',', '.')), unit: 'g' } : { name: food.name, unit: portion });
  });

  it('"2 eggs": the amount opens at two of the portion, and both the row and the sum count two', async () => {
    found({ ...EGG, typed_servings: 2, reply: { parsed_quantity: 2, parsed_unit: null } });
    mockDb.search = async () => ({ data: { results: [{ ...EGG, typed_servings: 2 }], parsed_quantity: 2 } });
    await open({ mealId: 'typed' });
    await openFoods();
    await find('2 eggs');
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    expect([amount(), page()]).toEqual([['2', 'serving'], [143, 13, 1, 10]]);
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    await done();
    expect([rowSays(0), topSays(), rows()[0].props.accessibilityLabel]).toEqual([[143, 13, 1, 10], [143, 13, 1, 10], expect.stringContaining('2 x 1 large (50g)')]);
  });
});

describe('LS b: twenty lines', () => {
  it('what stands on the page always adds up: twenty lines that each round', async () => {
    const odd = Array.from({ length: 20 }, (_, i) => line(raw(`o${i}`, `Odd ${i}`, [33.3 + i * 0.7, 1.45, 2.55, 0.49], '1 bit', 37), i / 4 + 0.5, i % 2 ? 'serving' : 'oz'));
    mockDb.meals = [meal('m', 'Many', [0, 0, 0, 0], odd)];
    await open({ mealId: 'm' });
    const all = rows().map((_, i) => rowSays(i));
    expect([all.length, topSays()]).toEqual([20, sums(all)]);
    await type('Name', 'Many bits');
    await save();
    expect([body4(bodies()[0]), 'items' in bodies()[0]]).toEqual([sums(all), false]);
  });

  it('remove at each place, the same food three times: the tapped one goes, the others keep their amounts and order', async () => {
    const start = () => [line(RICE, 1, 'cup'), line(CHICKEN, 100, 'g'), line(RICE, 1, 'cup'), line(AVOCADO, 70, 'g'), line(RICE, 2, 'cup')];
    for (let at = 0; at < 5; at++) {
      mockDb.sent = [];
      mockDb.meals = [meal('m', 'Five', [0, 0, 0, 0], start())];
      client.clear();
      await open({ mealId: 'm' });
      const before = rows().map((r) => r.props.accessibilityLabel);
      await press(rows()[at]);
      await press(screen.getByText('Remove'));
      await wait();
      expect(rows().map((r) => r.props.accessibilityLabel)).toEqual(before.filter((_, i) => i !== at));
      await save();
      expect(bodies()[0].items).toEqual(start().filter((_, i) => i !== at));
      await screen.unmount();
    }
  });

  it('remove every one from the first to the last, then from the last: the boxes come back only at the end', async () => {
    for (const from of [0, -1]) {
      mockDb.sent = [];
      mockDb.meals = [meal('m', 'Four', [620, 56, 62, 17], FOUR())];
      client.clear();
      await open({ mealId: 'm' });
      for (let left = 4; left > 0; left--) {
        expect([rows().length, boxes()[0]]).toEqual([left, undefined]);
        await press(rows().at(from));
        await press(screen.getByText('Remove'));
        await wait();
      }
      expect([rows().length, boxes()]).toEqual([0, ['620', '56', '62', '17']]);
      await save();
      expect(bodies()[0].items).toEqual([]);
      await screen.unmount();
    }
  });
});

describe('LS c: Save meal and another page at the same time', () => {
  /** Save meal is pressed, and before the server answers the coach goes on to the next page. */
  const during = async (method: string, go: () => Promise<void>) => {
    let land = () => {};
    mockDb.hold[method] = new Promise<void>((ok) => { land = ok; });
    await press(saveButton());
    await go();
    await act(async () => land());
    await wait();
    mockDb.hold = {};
  };

  it('a saved meal: the save lands while a food is being added: the food is on the page and can be saved, and nothing is doubled', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('chicken', '150', 'g');
    await done();
    await during('PATCH /coach/meal-templates/typed', async () => { await press(card().getByLabelText('Add a food', hidden)); await wait(); await add('avocado', '70', 'g'); });
    if (here() === 'MealFoods') await done();
    expect([here(), rows().length]).toEqual(['MealEditor', 2]);
    await save();
    expect(mockDb.sent.map((s) => [s.key, s.body.items.length])).toEqual([['PATCH /coach/meal-templates/typed', 1], ['PATCH /coach/meal-templates/typed', 2]]);
  });

  it('a NEW meal: the save lands while a food is being added: Save meal pressed again makes no second meal', async () => {
    await open();
    await type('Name', 'Bowl');
    await openFoods();
    await add('chicken', '150', 'g');
    await done();
    await during('POST /coach/meal-templates', async () => { await press(card().getByLabelText('Add a food', hidden)); await wait(); if (here() === 'MealFoods') await add('avocado', '70', 'g'); });
    if (here() === 'MealFoods') await done();
    if (here() === 'MealEditor') await save();
    expect(mockDb.sent.filter((s) => s.key.startsWith('POST'))).toHaveLength(1);
  });

  it('for comparison, the same through "Add an option", which main has today', async () => {
    await open();
    await type('Name', 'Bowl');
    for (const [i, value] of ['300', '10', '40', '9'].entries()) await type(BOXES[i], value);
    await during('POST /coach/meal-templates', async () => { await press(screen.getByLabelText('Add an option')); await wait(); });
    const after = here();
    if (after === 'MealEditor') await save();
    console.log(JSON.stringify({ option: after, posts: mockDb.sent.filter((s) => s.key.startsWith('POST')).length }));
  });
});

describe('LS d: other lines and answers', () => {
  it('a line with its four numbers and no copy of the food (written another way) says what its tap does', async () => {
    mockDb.meals[0].items = [{ name: 'Soup', portion: '1 bowl', kcal: 200, protein_g: 10, carbs_g: 20, fats_g: 5 }];
    await open({ mealId: 'typed' });
    const label = rows()[0].props.accessibilityLabel;
    await press(rows()[0]);
    console.log(JSON.stringify({ label, sheet: !!screen.queryByTestId('quantity-log-food'), alert: jest.mocked(Alert.alert).mock.calls[0]?.[0] }));
    expect(topSays()).toEqual([200, 10, 20, 5]);
  });

  it('an old meal with a note of null, a list of null and no recipe, saved untouched: what goes and whether a client is told', async () => {
    mockDb.meals[0].description = null;
    await open({ mealId: 'typed' });
    await save();
    console.log(JSON.stringify({ body: bodies()[0], notices: mockDb.notices }));
    expect('items' in bodies()[0]).toBe(false);
  });

  it('a meal with foods opened and saved untouched tells nobody', async () => {
    await open({ mealId: 'foods' });
    await save();
    expect(['items' in bodies()[0], mockDb.notices]).toEqual([false, 0]);
  });

  it('a second meal begun from "Add an option" gets its own foods; the first one keeps its own', async () => {
    mockDb.meals = [mockDb.meals[1]];
    await open({ mealId: 'foods' });
    await act(async () => { nav.dispatch(StackActions.push('MealEditor')); });
    await wait();
    await press(within(screen.getAllByTestId('meal-foods', hidden).at(-1) as never).getByLabelText('Add a food', hidden));
    await wait();
    await add('protein bar');
    await done();
    const cards = screen.getAllByTestId('meal-foods', hidden).map((c) => within(c as never).queryAllByTestId(/^meal-food-\d+$/, hidden).length);
    expect([here(), cards, nav.getCurrentRoute()?.params]).toEqual(['MealEditor', [4, 1], { picked: expect.anything() }]);
  });

  it('options and foods picked one after the other: neither loses the other, also after a second round', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('chicken', '150', 'g');
    await done();
    await act(async () => { nav.navigate('MealOptionsPicker', { mealId: 'typed', mealName: '', chosen: [] }); });
    await wait();
    await press(screen.getByTestId('option-foods'));
    await press(screen.getByTestId('options-done'));
    await wait();
    expect([here(), rows().length]).toEqual(['MealEditor', 1]);
    await openFoods();
    await add('avocado', '70', 'g');
    await swipe();
    expect([here(), rows().length]).toEqual(['MealEditor', 2]);
    await save();
    expect([bodies()[0].swap_template_ids, bodies()[0].items.map((i: Row) => i.name)]).toEqual([['foods'], ['Chicken breast, grilled', 'Avocado']]);
  });

  it('the list is read again under the open page: changed foods stay, and the same foods in another order of keys send nothing', async () => {
    await open({ mealId: 'foods' });
    mockDb.meals[1].items = mockDb.meals[1].items.map((l: Row) => Object.fromEntries(Object.entries(l).reverse()));
    await act(async () => { await client.refetchQueries({ queryKey: ['meal-templates'] }); });
    await wait();
    await type('Name', 'Dinner bowl 2');
    await save();
    expect('items' in bodies()[0]).toBe(false);
  });

  it('two fast taps on a food, and on "Add to meal"', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await find('avocado');
    const row = screen.getAllByLabelText(/ kcal$/)[0];
    await act(async () => { await fireEvent.press(row); });
    await act(async () => { await fireEvent.press(row); });
    const button = screen.getByTestId('quantity-log-food');
    await act(async () => { await fireEvent.press(button); });
    const again = screen.queryByTestId('quantity-log-food');
    if (again) await act(async () => { await fireEvent.press(again); });
    await wait();
    await done();
    expect(rows()).toHaveLength(1);
  });

  it('an amount of nothing: 0, a dot, a minus and letters never add a food', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await find('avocado');
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    for (const bad of ['0', '.', '-', 'abc', ' ', '0,0', '-5']) {
      await type('Food quantity', bad);
      await press(screen.getByTestId('quantity-log-food'));
      expect([bad, screen.getByTestId('quantity-log-food').props.accessibilityState.disabled]).toEqual([bad, true]);
    }
    expect(screen.queryByTestId('foods-done')).toBeNull();
  });

  it('an amount that is far too big is said and cannot be saved; its numbers never go as they are', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('chicken', '999999', 'g');
    await done();
    expect([!!card().queryByText(LIMIT), saveButton().props.accessibilityState.disabled]).toEqual([true, true]);
    await press(saveButton());
    expect(mockDb.sent).toEqual([]);
  });

  it.each<[string, number[], boolean]>([['300 g protein', [0, 300, 0, 0], false], ['301 g protein', [0, 301, 0, 0], true], ['400 g carbs', [0, 0, 400, 0], false], ['401 g carbs', [0, 0, 401, 0], true],
    ['200 g fat', [0, 0, 0, 200], false], ['201 g fat', [0, 0, 0, 201], true]])('the limit of each number, in two lines: %s', async (_, [k, p, c, f], over) => {
    const half = (n: number, first: boolean) => (first ? Math.floor(n / 2) : Math.ceil(n / 2));
    mockDb.meals = [meal('m', 'Edge', [0, 0, 0, 0], [true, false].map((first) => line(raw(`e${first}`, 'Edge', [half(k, first), half(p, first), half(c, first), half(f, first)], '100 g', 100), 100, 'g')))];
    await open({ mealId: 'm' });
    expect([topSays(), !!card().queryByText(LIMIT), saveButton().props.accessibilityState.disabled]).toEqual([[k, p, c, f], over, over]);
  });

  it('an old answer that comes after the food was added changes nothing, and the amount typed before does not stick to the next food', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    let answer = () => {};
    mockDb.search = () => new Promise((ok) => { answer = () => ok({ data: { results: [CHICKEN], parsed_quantity: 300, parsed_unit: 'g' } }); });
    await act(async () => { await fireEvent.changeText(search(), '300 g chicken'); });
    await wait(800);
    await press(screen.getAllByLabelText(/ kcal$/)[0]); // the own food, before the answer
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    await act(async () => answer());
    await wait();
    expect([search().props.value, listed()]).toEqual(['', ['Broccoli', 'Avocado', 'White rice', 'Chicken breast']]);
    await press(screen.getAllByLabelText(/ kcal$/)[1]);
    expect(amount()).toEqual(['70', 'g']);
    await press(screen.getByText('Cancel'));
    await done();
    expect(rows()).toHaveLength(1);
  });

  it('a save that fails, one more food, and again: all foods and their sum go once', async () => {
    mockDb.fail['PATCH /coach/meal-templates/typed'] = Object.assign(new Error('Network Error'), { isAxiosError: true });
    await open({ mealId: 'typed' });
    await openFoods();
    await add('chicken', '150', 'g');
    await done();
    await save();
    mockDb.fail = {};
    await openFoods();
    await add('avocado', '70', 'g');
    await androidsBack();
    await save();
    expect([mockDb.sent.map((s) => s.body.items.length), body4(bodies()[1]), mockDb.meals[0].items.length, mockDb.notices]).toEqual([[1, 2], [360, 48, 6, 15], 2, 1]);
  });

  it('a food without numbers among counted ones: the typed numbers go until it is out, whatever is added', async () => {
    mockDb.meals[0].items = [OATS];
    await open({ mealId: 'typed' });
    await openFoods();
    await add('chicken', '150', 'g');
    await done();
    expect([topSays(), rows().length, boxes()[0]]).toEqual([[620, 55, 60, 17], 2, '620']);
    await type('Calories (kcal)', '700');
    await save();
    expect([body4(bodies()[0]), bodies()[0].items.length]).toEqual([[700, 55, 60, 17], 2]);
  });

  it('the meal leaves the list for one read and comes back: the foods handed over once are not put in a second time after a save', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('chicken', '150', 'g');
    await done();
    const all = mockDb.meals;
    mockDb.meals = all.slice(1);
    await act(async () => { await client.refetchQueries({ queryKey: ['meal-templates'] }); });
    await wait();
    mockDb.meals = all;
    mockDb.meals[0].items = mockStored([line(CHICKEN, 150, 'g')]);
    await act(async () => { await client.refetchQueries({ queryKey: ['meal-templates'] }); });
    await wait();
    console.log(JSON.stringify({ remount: rows().map((r) => r.props.accessibilityLabel) }));
  });
});
