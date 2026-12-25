/**
 * MEAL-FOODS-M, points 1 to 9: a coach builds a meal from foods, and the numbers add up. The real Programs stack with the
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

import { Keyboard } from 'react-native';
import { buildPlanDay } from '../../../../utils/log/foodDay';
import { groceryItems, ingredientRows } from '../../../client/mealplan/planMeal';
import { dayTotals, macroLine } from '../mealUi';
const EGG = raw('egg', 'Egg, whole, boiled', [155, 12.6, 1.1, 10.6], '1 large (50g)', 50);
const PB = raw('off_pb', 'Peanut butter, smooth', [588, 25, 20, 50], '2 tbsp (32g)', 32, { label_serving: true, brand_or_restaurant: 'Skippy' });
const say = (...a: unknown[]) => process.stdout.write(`\nLOSAY ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);
const listedFull = () => screen.queryAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel);
const POOL = [CHICKEN, RICE, AVOCADO, BROCCOLI, BAR, PLAIN, EGG, PB];
beforeEach(() => { mockDb.search = async (q: string) => { const m = /^(\d+) ?g /.exec(q); const w = q.replace(/^\d+ ?g /, '').toLowerCase(); return { data: { results: POOL.filter((f) => f.name.toLowerCase().includes(w)), ...(m ? { parsed_quantity: Number(m[1]), parsed_unit: 'g' } : {}) } }; }; });

describe('LO1249 numbers', () => {
  it('LO: six foods and amounts: the row, the page behind the tap, the line, the meal, the day, both client pages, the grocery list; opened again the same', async () => {
    mockDb.meals = [];
    await open();
    await type('Name', 'Six');
    await openFoods();
    const plan: [string, string | undefined, string | undefined][] = [['chicken', '150', 'g'], ['white rice', '1.5', 'cup'], ['avocado', undefined, undefined], ['egg', '2', 'serving'], ['peanut', undefined, undefined], ['broccoli', '3', 'oz']];
    for (const [w, quantity, unit] of plan) {
      await find(w);
      say('ROW', listedFull()[0]);
      await press(screen.getAllByLabelText(/ kcal$/)[0]);
      if (unit) await press(screen.getByLabelText(`Portion unit ${unit}`));
      if (quantity) await type('Food quantity', quantity);
      say('PAGE', amount(), text(screen.getByTestId('portion-summary') as never));
      await press(screen.getByTestId('quantity-log-food'));
      await wait();
      say('TOP', foodsTop());
    }
    await done();
    say('CARD', cardWords());
    say('MEAL', counted() ?? '');
    const kcals = cardWords().filter((w) => /^[\d,]+ kcal$/.test(w)).map((w) => Number(w.replace(/\D/g, '')));
    expect(kcals.reduce((a, b) => a + b, 0)).toBe(Number(counted()?.split(' kcal')[0].replace(',', '')));
    await save();
    expect(here()).toBe('ProgramsLibrary');
    const saved = mockDb.meals[0];
    say('SENT', JSON.stringify(bodies()[0]).length, bodies()[0]);
    const slot = (i: number) => ({ id: `s${i}`, daily_meal_plan_id: 'p', meal_template_id: saved.id, slot_label: i ? 'dinner' : 'lunch', order: i, meal_template: saved });
    const day = buildPlanDay([{ id: 'p', coach_id: 'coach', name: 'Day', notes: null, slots: [slot(0), slot(1)] } as never], []);
    say('DAYPLAN', macroLine(dayTotals([slot(0), slot(1)] as never)));
    say('CLIENTDAY', day.slots[0].kcal, day.slots[0].foods);
    say('CLIENTMEAL', ingredientRows(null, saved.items as never));
    say('GROCERY', groceryItems(null, saved.items as never));
    const before = cardWords;
    await act(async () => { nav.navigate('MealEditor', { mealId: saved.id }); });
    await wait();
    say('AGAIN', before(), counted() ?? '');
    await save();
    expect('items' in bodies()[1]).toBe(false);
    expect(mockDb.notices).toBe(0);
  });

  it('LO: rice from one cup to one and a half, comma too; the avocado out', async () => {
    await open({ mealId: 'foods' });
    await press(rows()[1]);
    await type('Food quantity', '1,5');
    say('RICE', amount(), text(screen.getByTestId('portion-summary') as never));
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    await press(rows()[2]);
    await press(screen.getByText('Remove'));
    await wait();
    say('AFTER', cardWords(), counted() ?? '');
    await save();
    say('BODY', { ...bodies()[0], items: bodies()[0].items.map((x: Row) => [x.name, x.portion, x.kcal, x.quantity]) });
    expect(mockDb.notices).toBe(1);
  });
});

describe('LO1249 ways', () => {
  it('LO: a second meal from foods used before: taps', async () => {
    await open();
    await openFoods();
    for (const w of [/^White rice/, /^Broccoli/, /^Avocado/]) { await press(screen.getAllByLabelText(w)[0]); say('OPENS', amount()); await press(screen.getByTestId('quantity-log-food')); await wait(); }
    await done();
    say('SECOND', cardWords(), 'save disabled', saveButton().props.accessibilityState.disabled, 'alerts', screen.queryAllByRole('alert').length);
    expect(saveButton().props.accessibilityState.disabled).toBe(true);
  });

  it('LO: unsaved foods of a new meal live through the options picker, and more foods go after them', async () => {
    await open();
    await openFoods(); await add('avocado', '70', 'g'); await done();
    await press(screen.getByLabelText('Add an option')); await wait();
    expect(here()).toBe('MealOptionsPicker');
    await press(screen.getByTestId('option-typed'));
    await press(screen.getByTestId('options-done')); await wait();
    expect([here(), rows().length]).toEqual(['MealEditor', 1]);
    await openFoods(); await add('white rice', '1', 'cup'); await done();
    expect(rows().length).toBe(2);
    await type('Name', 'With option');
    await save();
    say('OPTIONS', bodies()[0].swap_template_ids, bodies()[0].items.map((x: Row) => x.name));
    expect([bodies()[0].swap_template_ids, bodies()[0].items.length]).toEqual([['typed'], 2]);
  });

  it('LO: a new meal opened over the options picker of another new meal: the foods go to the one in front', async () => {
    mockDb.meals = [];
    await open();
    await openFoods(); await add('avocado', '70', 'g'); await done();
    await press(screen.getByLabelText('Add an option')); await wait();
    await press(screen.getByLabelText('New meal')); await wait();
    const cards = () => screen.getAllByTestId('meal-foods', hidden).map((c) => within(c).queryAllByTestId(/^meal-food-\d+$/, hidden).length);
    expect(cards()).toEqual([1, 0]);
    await press(within(screen.getAllByTestId('meal-foods', hidden)[1]).getByLabelText('Add a food', hidden)); await wait();
    await add('white rice', '1', 'cup'); await done();
    expect(cards()).toEqual([1, 1]);
    expect(nav.getRootState().routes.map((r) => r.name)).toEqual(['ProgramsLibrary', 'MealEditor', 'MealOptionsPicker', 'MealEditor']);
  });

  it('LO: a line with numbers but without the copy of its food: what the row promises and what a tap does', async () => {
    mockDb.meals[0].items = [{ name: 'Granola', portion: '1 bowl', kcal: 300, protein_g: 20, carbs_g: 30, fats_g: 8 }];
    await open({ mealId: 'typed' });
    say('STRANGE', rows()[0].props.accessibilityLabel, counted() ?? '', cardWords());
    await press(rows()[0]);
    say('STRANGE TAP', jest.mocked(Alert.alert).mock.calls.at(-1)?.[0] ?? 'no question');
  });

  it('LO: a row tapped while the name still has the keyboard', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    await open({ mealId: 'foods' });
    await act(async () => { await fireEvent(screen.getByLabelText('Name'), 'focus'); });
    await press(rows()[0]);
    say('KEYBOARD PUT AWAY ON THE MEAL PAGE', dismiss.mock.calls.length);
    await press(screen.getByText('Cancel'));
    await openFoods();
    await find('avocado');
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    say('KEYBOARD PUT AWAY ON ADD FOODS', dismiss.mock.calls.length);
  });

  it('LO: the foods changed on a second device while the list here is still held: a new name alone', async () => {
    await open({ mealId: 'foods' });
    mockDb.meals[1] = { ...mockDb.meals[1], items: mockStored([line(RICE, 2, 'cup')]), calories_kcal: 411, protein_g: 9, carbs_g: 89, fats_g: 1 };
    await type('Name', 'Other name');
    await save();
    const m = mockDb.meals[1];
    say('TWO DEVICES, HELD', 'items' in bodies()[0], m.calories_kcal, m.items.map((x: Row) => [x.name, x.kcal]));
  });
  it('LO: the same, and the list was read again meanwhile', async () => {
    await open({ mealId: 'foods' });
    mockDb.meals[1] = { ...mockDb.meals[1], items: mockStored([line(RICE, 2, 'cup')]), calories_kcal: 411, protein_g: 9, carbs_g: 89, fats_g: 1 };
    await act(async () => { await client.refetchQueries(); });
    await wait();
    await type('Name', 'Other name');
    await save();
    const m = mockDb.meals[1];
    say('TWO DEVICES, READ AGAIN', 'items' in bodies()[0], m.calories_kcal, m.items.map((x: Row) => [x.name, x.kcal]));
  });

  it('LO: slow and old answers: the newest words win, the amount is of those words', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    let late: (v: unknown) => void = () => {};
    const quick = mockDb.search;
    mockDb.search = (q) => (q === 'white rice' ? new Promise((ok) => { late = ok; }) : quick(q));
    await act(async () => { await fireEvent.changeText(search(), 'white rice'); }); await wait(700);
    await find('150 g chicken');
    await act(async () => { late({ data: { results: [RICE], parsed_quantity: 9, parsed_unit: 'cup' } }); }); await wait();
    expect(listed()).toEqual(['Chicken breast']);
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    expect(amount()).toEqual(['150', 'g']);
  });

  it('LO: an answer that comes after the food was added does not fill the empty search', async () => {
    await open({ mealId: 'foods' });
    await openFoods();
    let late: (v: unknown) => void = () => {};
    mockDb.search = () => new Promise((ok) => { late = ok; });
    await act(async () => { await fireEvent.changeText(search(), 'rice'); }); await wait(700);
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    await press(screen.getByTestId('quantity-log-food')); await wait();
    await act(async () => { late({ data: { results: [AVOCADO] } }); }); await wait();
    expect([search().props.value, listed()[0], !!screen.queryByText('Added White rice, cooked.')]).toEqual(['', 'Broccoli', true]);
  });

  it('LO: a meal archived while its page and Add foods are open, and the list read again: the page of the meal lives and gets its foods', async () => {
    await open({ mealId: 'typed' });
    await openFoods(); await add('avocado', '70', 'g');
    mockDb.meals[0].archived_at = 'now';
    await act(async () => { await client.refetchQueries(); });
    await wait();
    await done();
    say('ARCHIVED MEANWHILE', here() ?? '', screen.queryAllByTestId('meal-foods', hidden).length, screen.queryAllByText(/not in your list/).length);
  });

  it('LO: a very small amount', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await add('avocado', '0.004', 'g');
    await done();
    say('SMALL', cardWords());
  });
});
