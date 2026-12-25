/** AUDIT LO round 1 on growth-project-mobile#1253: cases of the review. The harness is that of mealFoods.pages.test.tsx. */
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

const label = (r: any) => r.props.accessibilityLabel.split(',')[0];
const sumOf = (items: MealTemplateItem[]) => ['kcal', 'protein_g', 'carbs_g', 'fats_g'].map((k) => items.reduce((t, i) => t + Number((i as any)[k]), 0));
const numbersOf = (b: Row) => [b.calories_kcal, b.protein_g, b.carbs_g, b.fats_g];
const again = async (params?: Row) => { await act(async () => { nav.navigate('MealEditor', params); }); await wait(); };

describe('LO story: an evening of meals', () => {
  it('six new meals from Recent without a letter typed, one with an own food, a swap in a saved meal: each request once, each number the sum of its foods', async () => {
    await open();
    for (let i = 0; i < 6; i += 1) {
      if (i) await again();
      await openFoods();
      for (const at of [i % listed().length, (i + 1) % 4]) {
        await press(screen.getAllByLabelText(/ kcal$/)[at]);
        await press(screen.getByTestId('quantity-log-food'));
        await wait();
      }
      if (i === 2) { await press(screen.getByLabelText(QUICK)); await fill('Protein pancakes', ['280', '30.4', '40', '0'], ['2', 'pieces']); await addQuick(); }
      await done();
      await save();
      expect(here()).toBe('ProgramsLibrary');
    }
    const posts = mockDb.sent.filter((s) => s.key.startsWith('POST'));
    expect(posts).toHaveLength(6);
    for (const { body } of posts) expect([body.name.length > 0, numbersOf(body)]).toEqual([true, sumOf(body.items)]);
    expect(posts[2].body.items.map((l: MealTemplateItem) => l.name)).toContain('Protein pancakes');
    await again({ mealId: 'foods' });
    await press(rows()[1]);
    await press(screen.getByText('Swap for another food'));
    await wait();
    await press(screen.getAllByLabelText(/^Protein pancakes.* kcal$/)[0]);
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    expect(rows().map(label)).toEqual(['Chicken breast', 'Protein pancakes', 'Avocado', 'Broccoli']);
    await save();
    const last = mockDb.sent.at(-1)!;
    expect([last.key, last.body.name, numbersOf(last.body)]).toEqual(['PATCH /coach/meal-templates/foods', 'Dinner bowl', sumOf(last.body.items)]);
    expect([mockDb.notices, alerts()]).toEqual([1, []]);
  });
});

describe('LO 4: two devices', () => {
  const others = [line(RICE, 2, 'cup')];
  const [kcal, p, c, f] = sumOf(others);
  const other = (i: number) => Object.assign(mockDb.meals[i], { items: mockStored(others), calories_kcal: kcal, protein_g: p, carbs_g: c, fats_g: f });
  it('LO 4a: opened without foods, the other device gives it foods, only a name typed here: the numbers of the other device stay', async () => {
    await open({ mealId: 'typed' });
    other(0);
    await type('Name', 'Lunch bowl');
    await save();
    expect(numbersOf(mockDb.meals[0])).toEqual([kcal, p, c, f]);
  });
  it('LO 4b: a meal whose saved numbers are not those of its foods: Save meal sends what the page counts', async () => {
    mockDb.meals[1].calories_kcal = 999;
    await open({ mealId: 'foods' });
    expect(counted()).toBe('620 kcal · P 56 · C 62 · F 17'); // what the coach reads
    await type('Name', 'Lunch bowl');
    await save();
    expect(numbersOf(mockDb.meals[1])).toEqual([620, 56, 62, 17]); // what a client reads
  });
});

describe('LO: called away', () => {
  it('LO 5a: Save meal, then Back while it runs, and the save fails: the foods are still there or something was asked', async () => {
    mockDb.fail['PATCH /coach/meal-templates/foods'] = new Error('Network Error');
    await open({ mealId: 'foods' });
    await openFoods(); await add('avocado'); await done();
    let land = () => {};
    mockDb.hold['PATCH /coach/meal-templates/foods'] = new Promise<void>((ok) => { land = ok; });
    await press(saveButton());
    await back();
    await act(async () => land());
    await wait();
    expect([here() === 'MealEditor' || alerts().length > 0]).toEqual([true]);
  });
  it('LO 5b: the same with a save that goes through closes this page and no other, without a question', async () => {
    await open({ mealId: 'foods' });
    await openFoods(); await add('avocado'); await done();
    let land = () => {};
    mockDb.hold['PATCH /coach/meal-templates/foods'] = new Promise<void>((ok) => { land = ok; });
    await press(saveButton());
    await back();
    await act(async () => land());
    await wait();
    expect([here(), alerts(), mockDb.sent.length]).toEqual(['ProgramsLibrary', [], 1]);
  });
  it.each([['Back to search', async () => press(screen.getByText('Back to search'))], ["an iPhone's swipe", swipe], ["Android's Back", androidsBack]])('LO 5c: %s in a half-typed form, then Quick add again: what was typed stands there, as on the page of the client', async (_, leave) => {
    await open({ mealId: 'typed' });
    await openFoods();
    await press(screen.getByLabelText(QUICK));
    await fill('Protein pancakes', ['280', '30', '40', '5']);
    await leave();
    await press(screen.getByLabelText(QUICK));
    expect([screen.getByPlaceholderText('Food name').props.value, ...numbersOfForm().slice(0, 4).map((b) => b.props.value)]).toEqual(['Protein pancakes', '280', '30', '40', '5']);
  });
  it('LO 5d: two meal pages over each other, each with foods not saved, and a tap on the tab: nothing is lost without a word; Stay keeps the page', async () => {
    await open({ mealId: 'foods' });
    await press(rows()[0]); await press(screen.getByText('Remove')); await wait();
    await act(async () => { nav.dispatch(StackActions.push('MealEditor')); }); await wait();
    await act(async () => { nav.dispatch(StackActions.push('MealFoods', { foods: [] })); }); await wait();
    await add('avocado');
    await done();
    expect(here()).toBe('MealEditor');
    await programsTab();
    expect(alerts()).toHaveLength(1);
    await answer('Leave');
    expect([here(), alerts().length]).toEqual(['MealEditor', 2]);
    await answer('Stay');
    expect([here(), front().getAllByTestId(/^meal-food-\d+$/).map(label)]).toEqual(['MealEditor', ['Avocado']]);
  });
});

describe('LO: words and names, measured', () => {
  it('LO 6a: what stands on Add foods when nothing loads: the sentences of the client\'s page', async () => {
    mockDb.fail['GET /coach/meal-templates'] = new Error('Network Error');
    mockOnline = false;
    await open();
    await openFoods();
    const first = words(screen.getByTestId('foods-page', hidden) as never);
    expect(first).toContain('Check the connection, or tap Quick add to save this food now.');
    await find('grandma pancakes');
    const second = words(screen.getByTestId('foods-page', hidden) as never);
    expect(second).toEqual(expect.arrayContaining(['Check the connection and retry, or enter food details manually below.', 'Enter manually']));
    await press(screen.getByText('Enter manually'));
    expect(screen.getByPlaceholderText('Food name').props.value).toBe('');
  });
  it.skip('LO 6b: a new meal of one food with a name over 120 letters can be saved without typing', async () => {
    const long = raw('long', 'Organic '.repeat(16).trim(), [100, 1, 1, 1], '100 g', 100);
    mockDb.search = async () => ({ data: { results: [long] } });
    await open();
    await openFoods();
    await add('organic');
    await done();
    expect(saveButton().props.accessibilityState.disabled).toBe(false);
  });
  it('LO 6c: a typed food opened later, two of it, swapped into another meal: the numbers go with the amount', async () => {
    await open({ mealId: 'typed' });
    await openFoods();
    await press(screen.getByLabelText(QUICK));
    await fill('Stew', ['301', '20.4', '30', '0'], ['4', 'oz']);
    await addQuick();
    await done();
    await press(rows()[0]);
    await press(screen.getByLabelText('Portion unit oz'));
    await type('Food quantity', '8');
    await press(screen.getByTestId('quantity-log-food'));
    await wait();
    expect(cardWords().slice(-3)).toEqual(['Stew', '8 oz · P 41 · C 60 · F 0', '602 kcal']);
  });
  it('LO 6d: Quick add in a swap, then Back twice, changes nothing and asks nothing', async () => {
    await open({ mealId: 'foods' });
    await press(rows()[1]); await press(screen.getByText('Swap for another food')); await wait();
    await press(screen.getByLabelText(QUICK));
    await fill('Stew', ['300', '20', '30', '10']);
    await back();
    await back();
    expect([here(), rows().map(label), alerts()]).toEqual(['MealEditor', ['Chicken breast', 'White rice', 'Avocado', 'Broccoli'], []]);
    await back();
    expect([here(), alerts()]).toEqual(['ProgramsLibrary', []]);
  });
  it('LO 6e: "Use this food" pressed again while its page slides away puts one food there', async () => {
    await open({ mealId: 'foods' });
    await press(rows()[1]); await press(screen.getByText('Swap for another food')); await wait();
    await find('plain');
    await press(screen.getAllByLabelText(/ kcal$/)[0]);
    await press(screen.getByTestId('quantity-log-food'));
    await act(async () => { mockAmount.last?.onConfirm(); });
    await wait();
    expect(rows().map(label)).toEqual(['Chicken breast', 'Plain', 'Avocado', 'Broccoli']);
  });
});
