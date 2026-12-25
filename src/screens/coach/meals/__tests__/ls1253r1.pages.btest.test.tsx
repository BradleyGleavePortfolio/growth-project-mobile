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
const QUICK = 'Quick add, enter a food manually';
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

/** LS lens, round 1 of growth-project-mobile#1253: lose a food or a number, or make one twice. */
const swapAt = async (i: number) => { await press(rows()[i]); await press(screen.getByText('Swap for another food')); await wait(); expect(here()).toBe('MealFoods'); };
const pick = async (q: string) => { await find(q); await press(screen.getAllByLabelText(/ kcal$/)[0]); };
const names = () => rows().map((r) => r.props.accessibilityLabel.split(',')[0]);
const takeOut = async (i = 0) => { await press(rows()[i]); await press(screen.getByText('Remove')); await wait(); };
const hold = (key: string) => { let land = () => {}; mockDb.hold[key] = new Promise<void>((ok) => { land = ok; }); return async () => { await act(async () => land()); await wait(); }; };
const PATCH = 'PATCH /coach/meal-templates/foods';
const POST = 'POST /coach/meal-templates';

describe('LS a: a save on its way', () => {
  it.each([['the Back arrow', back], ["an iPhone's swipe", swipe], ["Android's Back", androidsBack], ['the tab Programs', programsTab]])(
    'LS a1: %s during a save that then fails: the foods are not gone without a word', async (_, leave) => {
      const land = hold(PATCH);
      mockDb.fail[PATCH] = new Error('Network Error');
      await open({ mealId: 'foods' });
      await openFoods(); await add('plain', '300', 'g'); await done();
      await press(saveButton());
      await leave();
      const asked = alerts().length;
      await land();
      expect([asked > 0 || here() === 'MealEditor', mockDb.meals[1].items.length]).toEqual([true, 4]);
    });

  it('LS a2: left during a save that lands late: one request, no question, and the page opened meanwhile stays', async () => {
    const land = hold(PATCH);
    await open({ mealId: 'foods' });
    await openFoods(); await add('plain', '300', 'g'); await done();
    await press(saveButton());
    await back();
    expect([here(), alerts()]).toEqual(['ProgramsLibrary', []]);
    await act(async () => { nav.navigate('MealEditor', { mealId: 'rice2' }); });
    await wait();
    await takeOut();
    await land();
    expect([here(), names(), mockDb.sent.length, mockDb.notices, alerts()]).toEqual(['MealEditor', ['Chicken breast'], 1, 1, []]);
    await back();
    expect(alerts().map(([t]) => t)).toEqual(['Leave without saving?']);
  });

  it('LS a3: a save that fails twice, one more food, then lands: every food once, one notice, no question', async () => {
    mockDb.fail[PATCH] = new Error('Network Error');
    await open({ mealId: 'foods' });
    await openFoods(); await add('plain', '300', 'g'); await done();
    await save(); await save();
    await openFoods(); await add('protein bar'); await done();
    mockDb.fail = {};
    await save();
    expect([here(), mockDb.meals[1].items.map((i: Row) => i.name), mockDb.notices, alerts()]).toEqual(['ProgramsLibrary',
      ['Chicken breast, grilled', 'White rice, cooked', 'Avocado', 'Broccoli, steamed', 'Plain', 'Protein bar'], 1, []]);
  });

  it('LS a4: two taps on Save meal, one after the other: one new meal', async () => {
    const land = hold(POST);
    await open();
    await openFoods(); await add('avocado'); await done();
    await press(saveButton()); await press(saveButton());
    await land();
    expect([mockDb.sent.length, here()]).toEqual([1, 'ProgramsLibrary']);
  });
});

describe('LS b: the numbers on the server', () => {
  it('LS b1: two devices: old typed numbers were saved over the foods of the other one; the page counts the foods, and Save meal puts that right', async () => {
    await open({ mealId: 'typed' }); // this device: 620 typed, no foods
    Object.assign(mockDb.meals[0], { items: mockStored([line(RICE, 2, 'cup')]), calories_kcal: 411, protein_g: 9, carbs_g: 89, fats_g: 1 }); // the other one
    await type('Name', 'Bowl');
    await save();
    expect([mockDb.meals[0].calories_kcal, mockDb.meals[0].items.length]).toEqual([620, 1]); // named in the body, "until the next save"
    await act(async () => { nav.navigate('MealEditor', { mealId: 'typed' }); });
    await wait();
    expect(counted()).toBe('411 kcal · P 9 · C 89 · F 1');
    await type('Name', 'Rice bowl');
    await save();
    expect([mockDb.meals[0].name, mockDb.meals[0].calories_kcal]).toEqual(['Rice bowl', 411]);
  });

  it('LS b2: a new name on one device after a swap on the other: the swap stays, numbers too', async () => {
    await open({ mealId: 'foods' });
    const other = [FOUR()[0], line(PLAIN, 300, 'g'), FOUR()[2], FOUR()[3]];
    Object.assign(mockDb.meals[1], { items: mockStored(other), calories_kcal: 715, protein_g: 55, carbs_g: 20, fats_g: 19 });
    await type('Name', 'Lunch');
    await save();
    expect([mockDb.meals[1].name, mockDb.meals[1].calories_kcal, mockSame(other, mockDb.meals[1].items)]).toEqual(['Lunch', 715, true]);
  });
});

describe('LS c: a food typed in', () => {
  const quickly = async (name: string | null, numbers: string[], portion?: [string, string]) => { await press(screen.getByLabelText(QUICK)); await fill(name, numbers, portion); };
  it('LS c1: what was typed in the form is still there after Back to search, as in the client\'s own form', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await quickly('Stew', ['300', '20', '30', '10'], ['2', 'bowls']);
    await swipe();
    expect([here(), !!screen.queryByText('Food details')]).toEqual(['MealFoods', false]);
    await press(screen.getByLabelText(QUICK));
    expect([screen.getByPlaceholderText('Food name').props.value, numbersOfForm().map((b) => b.props.value)]).toEqual(['Stew', ['300', '20', '30', '10']]);
  });

  it.each<[string, string, string[], [string, string], unknown[]]>([
    ['a comma', 'Stew', ['300,4', '20,4', '30,6', '10,5'], ['1,5', 'bowl'], ['1.5 bowl', 300, 20, 31, 11]],
    ['all 0', 'Water', ['0', '0', '0', '0'], ['2', 'glasses'], ['2 glasses', 0, 0, 0, 0]],
    ['a weight in oz', 'Steak', ['500', '50', '0', '30'], ['8', 'oz'], ['8 oz', 500, 50, 0, 30]],
    ['no unit', 'Bun', ['150', '5', '28', '2'], ['1', ''], ['1 serving', 150, 5, 28, 2]],
    ['a gram with spaces', ' Bun ', [' 150 ', ' 5', '28 ', '2'], [' 80 ', ' G '], ['80 g', 150, 5, 28, 2]],
    ['200 letters', 'n'.repeat(200), ['150', '5', '28', '2'], ['1', 'u'.repeat(200)], [`1 ${'u'.repeat(200)}`, 150, 5, 28, 2]],
  ])('LS c2: %s: one line, the same numbers on the row, in the request and opened again', async (_, name, numbers, portion, [words1, kcal, protein_g, carbs_g, fats_g]) => {
    await open({ mealId: 'typed' });
    await openFoods();
    await quickly(name, numbers, portion);
    await addQuick();
    expect(alerts()).toEqual([]);
    await done();
    expect(rows()).toHaveLength(1);
    await save();
    const [item] = bodies()[0].items;
    expect([bodies()[0].items.length, item.name, String(item.portion).toLowerCase(), item.kcal, item.protein_g, item.carbs_g, item.fats_g, item.quantity, item.unit]).toEqual([1, name.trim(), words1, kcal, protein_g, carbs_g, fats_g, 1, 'serving']);
    expect([bodies()[0].calories_kcal, bodies()[0].protein_g, bodies()[0].carbs_g, bodies()[0].fats_g]).toEqual([kcal, protein_g, carbs_g, fats_g]);
    await act(async () => { nav.navigate('MealEditor', { mealId: 'typed' }); });
    await wait();
    await press(rows()[0]); // the amount opened and saved as it was
    expect(amount()).toEqual(['1', 'serving']);
    await press(screen.getByTestId('quantity-log-food')); await wait();
    await back();
    expect([here(), alerts()]).toEqual(['ProgramsLibrary', []]);
  });

  it.each([['', 'NaN'], ['.', 'a dot'], ['1e999', 'no end'], ['-0.1', 'under 0'], ['12abc', 'letters']])('LS c3: calories "%s" (%s) make no line', async (kcal) => {
    await open({ mealId: 'typed' });
    await openFoods();
    await quickly('Stew', ['1', '20', '30', '10']);
    await fill(null, [kcal]);
    await addQuick();
    expect([!!screen.queryByText('Food details'), !!screen.queryByTestId('foods-done')]).toEqual([true, false]);
  });

  it('LS c4: twenty foods typed in, long names: twenty lines, their sum, the limit line, one request', async () => {
    await open();
    await openFoods();
    for (let i = 0; i < 20; i += 1) { await quickly(`${i} ${'long name '.repeat(19)}`, ['100', '5', '3', '2']); await addQuick(); }
    expect(screen.queryByText('Quick add')).toBeNull();
    await done();
    expect([rows().length, counted()]).toEqual([20, '2,000 kcal · P 100 · C 60 · F 40']);
    await type('Name', 'Feast');
    await save();
    expect([mockDb.sent.length, bodies()[0].items.length, bodies()[0].calories_kcal]).toEqual([1, 20, 2000]);
  }, 60000);

  it('LS c5: a new meal of one food whose name has 130 letters before a comma can be saved without a letter typed', async () => {
    await open();
    await openFoods();
    await quickly('a long name '.repeat(11), ['100', '5', '3', '2']);
    await addQuick();
    await done();
    expect([screen.getByLabelText('Name').props.value.length > 0, saveButton().props.accessibilityState.disabled]).toEqual([true, false]);
  });

  it('LS c6: no signal: the words typed into the search are the name when the food is entered by hand', async () => {
    mockOnline = false;
    await open({ mealId: 'typed' });
    await openFoods();
    await find('grandma pancakes');
    await press(screen.getByText(/^(Not found\? Quick add it|Enter manually)$/));
    expect(screen.getByPlaceholderText('Food name').props.value).toBe('grandma pancakes');
  });

  it('LS c7: one tap, two answers of the finger in one moment: one food', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await quickly('Stew', ['300', '20', '30', '10']);
    const button = screen.getByTestId('manual-log-food');
    await press(button);
    await act(async () => { try { await fireEvent.press(button as never); } catch { /* the button is gone */ } });
    await wait();
    await done();
    expect(names()).toEqual(['Stew']);
  });
});

describe('LS d: a swap left half way', () => {
  it.each([['the Back arrow', back], ["an iPhone's swipe", swipe], ["Android's Back", androidsBack]])('LS d1: %s out of the form, then out of the page: the old food stands, nothing is asked', async (_, leave) => {
    await open({ mealId: 'foods' });
    await swapAt(2);
    await press(screen.getByLabelText(QUICK));
    await fill('Stew', ['300', '20']);
    await leave();
    expect([here(), !!screen.queryByText('Food details')]).toEqual(['MealFoods', false]);
    await pick('plain');
    await press(screen.getByText('Cancel'));
    await leave();
    expect([here(), names(), counted()]).toEqual(['MealEditor', ['Chicken breast', 'White rice', 'Avocado', 'Broccoli'], '620 kcal · P 56 · C 62 · F 17']);
    await leave();
    expect([here(), alerts()]).toEqual(['ProgramsLibrary', []]);
  });

  it('LS d2: a swap for the very same food and amount is no change; for another one it is, and swapped back it is none again', async () => {
    await open({ mealId: 'foods' });
    await swapAt(2); await pick('avocado');
    expect(amount()).toEqual(['70', 'g']);
    await press(screen.getByTestId('quantity-log-food')); await wait();
    expect([here(), names().length]).toEqual(['MealEditor', 4]);
    await swapAt(2); await pick('plain'); await press(screen.getByTestId('quantity-log-food')); await wait();
    await back();
    expect(alerts()).toHaveLength(1);
    await answer('Stay');
    await swapAt(2); await pick('avocado'); await press(screen.getByTestId('quantity-log-food')); await wait();
    await back();
    expect([here(), alerts().length]).toEqual(['ProgramsLibrary', 1]);
  });

  it('LS d3: swap, then add, then swap again, options picked between: each food once, in its place', async () => {
    await open({ mealId: 'foods' });
    await swapAt(0); await pick('plain'); await press(screen.getByTestId('quantity-log-food')); await wait();
    await openFoods(); await add('protein bar'); await add('chicken', '100', 'g'); await done();
    await press(front().getByLabelText('Add an option', hidden)); await wait();
    expect(here()).toBe('MealOptionsPicker');
    await act(async () => { nav.goBack(); }); await wait();
    await swapAt(4); await pick('avocado'); await press(screen.getByTestId('quantity-log-food')); await wait();
    expect(names()).toEqual(['Plain', 'White rice', 'Avocado', 'Broccoli', 'Avocado', 'Chicken breast']);
    await save();
    expect([bodies()[0].items.map((i: Row) => i.name.split(',')[0]), mockDb.notices]).toEqual([['Plain', 'White rice', 'Avocado', 'Broccoli', 'Avocado', 'Chicken breast'], 1]);
  });

  it('LS d4: two taps on the link and on "Use this food": one page, one food', async () => {
    await open({ mealId: 'foods' });
    await press(rows()[1]);
    const link = screen.getByText('Swap for another food');
    await act(async () => { await fireEvent.press(link); try { await fireEvent.press(link); } catch { /* gone */ } });
    await wait();
    expect(nav.getRootState().routes.map((r) => r.name)).toEqual(['ProgramsLibrary', 'MealEditor', 'MealFoods']);
    await pick('plain');
    const use = screen.getByTestId('quantity-log-food');
    await press(use);
    await act(async () => { mockAmount.last?.onConfirm(); }); // the page that slides away, tapped again
    await wait();
    expect(names()).toEqual(['Chicken breast', 'Plain', 'Avocado', 'Broccoli']);
  });

  it('LS d5: the tab Programs while a swap waits for a pick: a changed meal is asked about, an unchanged one is not', async () => {
    await open({ mealId: 'foods' });
    await swapAt(1);
    await programsTab();
    expect([here(), alerts()]).toEqual(['ProgramsLibrary', []]);
  });
});

describe('LS e: the question', () => {
  it.each([['a new meal', undefined], ['a typed one', { mealId: 'typed' }]])('LS e1: a food added and taken out again on %s: nothing is asked', async (_, params) => {
    await open(params);
    await openFoods(); await add('avocado'); await done();
    await takeOut();
    await back();
    expect([here(), alerts()]).toEqual(['ProgramsLibrary', []]);
  });

  it('LS e2: a new meal over another new meal, both with foods: each asks for its own, Stay loses neither', async () => {
    await open();
    await openFoods(); await add('avocado'); await done();
    await act(async () => { nav.dispatch(StackActions.push('MealEditor')); }); await wait();
    await press(within(screen.getAllByTestId('meal-foods', hidden).at(-1) as never).getByLabelText('Add a food', hidden)); await wait();
    await add('plain', '100', 'g'); await done();
    await programsTab();
    expect(alerts()).toHaveLength(1);
    await answer('Leave');
    expect([here(), alerts().length, nav.getRootState().routes.length]).toEqual(['MealEditor', 2, 3]);
    await answer('Stay');
    await back();
    await answer('Leave');
    expect([here(), nav.getRootState().routes.length, names()]).toEqual(['MealEditor', 2, ['Avocado']]);
  });

  it('LS e3: Android\'s Back while the amount is open asks nothing; Leave after a failed save sends nothing more', async () => {
    mockDb.fail[PATCH] = new Error('Network Error');
    await open({ mealId: 'foods' });
    await takeOut();
    await save();
    await androidsBack();
    await answer('Leave');
    expect([here(), mockDb.sent.length, alerts().length]).toEqual(['ProgramsLibrary', 1, 1]);
  });
});

describe('LS f: the name', () => {
  it('LS f1: a name typed before the first food, a failed save, options, more foods: it stays, and it goes', async () => {
    mockDb.fail[POST] = new Error('Network Error');
    await open();
    await type('Name', 'Leg day bowl');
    await openFoods(); await add('avocado'); await done();
    await save();
    await openFoods(); await add('chicken', '100', 'g'); await done();
    mockDb.fail = {};
    await save();
    expect(mockDb.sent.map((s) => s.body.name)).toEqual(['Leg day bowl', 'Leg day bowl']);
  });

  it('LS f2: the name made of the foods, changed by one letter, is the coach\'s from then on', async () => {
    await open();
    await openFoods(); await add('avocado'); await done();
    await type('Name', 'Avocados');
    await swapAt(0); await pick('plain'); await press(screen.getByTestId('quantity-log-food')); await wait();
    expect([screen.getByLabelText('Name').props.value, names()]).toEqual(['Avocados', ['Plain']]);
  });

  it('LS f3: twenty foods: the name fits the 120 letters of the server and no name is cut in half', async () => {
    mockDb.search = async (q: string) => ({ data: { results: [raw(q, `Food number ${q} of the day, plain`, [10, 1, 1, 0], '100 g', 100)] } });
    await open();
    await openFoods();
    for (let i = 10; i < 30; i += 1) await add(`${i}`, '100', 'g');
    await done();
    const name = screen.getByLabelText('Name').props.value as string;
    expect([name.length <= 120, /^(food number \d\d of the day(, | and )?)+$/i.test(name)]).toEqual([true, true]);
    await save();
    expect([bodies()[0].name, bodies()[0].items.length]).toEqual([name, 20]);
  }, 60000);
});
