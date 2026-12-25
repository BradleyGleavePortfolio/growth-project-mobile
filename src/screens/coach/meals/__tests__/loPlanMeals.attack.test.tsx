/**
 * MEAL-FOODS-PLAN-M: a coach makes, opens and changes a meal from the day plan. The real Programs stack with the real day
 * plan, Add, Swap, meal, food, options and recipe pages; only the server, the phone's signal and an iPhone's swipe are made
 * up. The server keeps a plan's rows by its own rule (real-meal-plans.service.ts, updatePlan): a row stays while its kind and
 * order are sent again, a time that is not sent is cleared, and every meal must be the coach's own and live, or in the plan.
 */
import React from 'react';
import { AccessibilityInfo, Alert, type AlertButton } from 'react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { mealLine } from '../../../../utils/log/mealFoods';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';
import { SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';

type Row = Record<string, any>;
const mockDb = { meals: [] as Row[], plans: [] as Row[], clients: [] as Row[], recipes: [] as Row[], on: {} as Record<string, string[]>, sent: [] as { key: string; body: Row }[],
  asked: [] as string[], fail: {} as Record<string, unknown>, hold: {} as Record<string, Promise<void>>, foods: [] as Row[], news: 0, lost: false };
const mockNo = (status: number, message: string, code?: string) => ({ response: { status, data: { message, error: code } } });
/** The server's rule for a meal's options and recipe (assertTemplateLinks): live and the coach's own, or on the meal already. */
const mockLinks = (body: Row, had: Row = {}) => {
  if ((body.swap_template_ids ?? []).some((x: string) => !(had.swap_template_ids ?? []).includes(x) && !mockDb.meals.some((m) => m.id === x && !m.archived_at))) throw mockNo(400, 'x', 'MEAL_SWAP_INVALID');
  if (body.recipe_id && body.recipe_id !== had.recipe_id && !mockDb.recipes.some((r) => r.id === body.recipe_id)) throw mockNo(400, 'x', 'MEAL_RECIPE_INVALID');
};
/** The plan as the server answers it: its rows by kind, then order, each with its meal. */
const mockPlan = (p: Row) => ({ ...p, slots: [...p.slots].sort((a, b) => a.slot_label.localeCompare(b.slot_label) || a.order - b.order)
  .map((s: Row) => ({ ...s, daily_meal_plan_id: p.id, meal_template: { ...mockDb.meals.find((m) => m.id === s.meal_template_id) } })) });
async function mockRoute(method: string, url: string, body: Row = {}): Promise<{ data: unknown }> {
  const key = `${method} ${url}`;
  mockDb.asked.push(key);
  await mockDb.hold[key];
  if (method !== 'GET') mockDb.sent.push({ key, body: JSON.parse(JSON.stringify(body)) });
  if (key in mockDb.fail) throw mockDb.fail[key];
  const [, , kind, id, sub] = url.split('/');
  const live = (rows: Row[]) => rows.filter((r) => !r.archived_at);
  if (url === '/recipes') return { data: mockDb.recipes };
  if (kind === 'meal-templates') {
    if (method === 'GET') return { data: live(mockDb.meals).map((m) => ({ ...m })) };
    if (method === 'POST') { mockLinks(body); const made = { id: `new${++mockDb.news}`, archived_at: null, items: null, swap_template_ids: [], recipe_id: null, created_at: '2026-12-25T09:00:00.000Z', ...body }; mockDb.meals.push(made); return { data: made }; }
    const meal = live(mockDb.meals).find((m) => m.id === id);
    if (!meal) throw mockNo(404, 'Meal template not found');
    if (method === 'PATCH') mockLinks(body, meal);
    return { data: Object.assign(meal, method === 'DELETE' ? { archived_at: '2026-12-25T09:00:00.000Z' } : body) };
  }
  if (kind !== 'daily-meal-plans') return { data: url === '/v1/coach/programs' ? { items: [], next_cursor: null, goal_tags: [] } : [] };
  if (!id) return { data: live(mockDb.plans).map(mockPlan) };
  const plan = live(mockDb.plans).find((p) => p.id === id);
  if (!plan) throw mockNo(404, 'Daily meal plan not found');
  if (sub === 'assignments') return { data: (mockDb.on[id] ?? []).map((c) => ({ id: c, daily_meal_plan_id: id, client_id: c, starts_on: '2026-10-01T00:00:00.000Z', ends_on: null })) };
  if (method === 'PATCH') {
    const { slots, ...words } = body;
    if (slots) {
      if (slots.length > 40 || slots.some((s: Row) => !(Number.isInteger(s.order) && s.order >= 0 && s.order <= 20))) throw mockNo(400, 'Bad Request');
      if (slots.some((s: Row) => !live(mockDb.meals).some((m) => m.id === s.meal_template_id) && !plan.slots.some((x: Row) => x.meal_template_id === s.meal_template_id))) throw mockNo(400, 'Meal template(s) not owned by coach');
      const at = (s: Row) => `${s.slot_label}#${s.order}`;
      if (new Set(slots.map(at)).size < slots.length) throw mockNo(500, 'Unique constraint failed');
      plan.slots = slots.map((s: Row) => ({ id: plan.slots.find((x: Row) => at(x) === at(s))?.id ?? `row${++mockDb.news}`, meal_template_id: s.meal_template_id, slot_label: s.slot_label, order: s.order, time_of_day: s.time_of_day ?? null }));
    }
    Object.assign(plan, words);
  }
  return { data: mockPlan(plan) };
}
jest.mock('../../../../services/api', () => ({ __esModule: true, recipesApi: { list: () => mockRoute('GET', '/recipes') }, logApi: {},
  coachApi: { getClients: async (_: string, after?: string) => ({ data: after ? [] : mockDb.clients }) },
  foodApi: { search: async (q: string) => { mockDb.asked.push(`search ${q}`); if ('search' in mockDb.fail) throw mockDb.fail.search; return { data: { results: mockDb.foods.filter((f) => f.name.toLowerCase().includes(q.toLowerCase())) } }; } },
  default: { get: (u: string) => mockRoute('GET', u), post: (u: string, b: Row) => mockRoute('POST', u, b), patch: (u: string, b: Row) => mockRoute('PATCH', u, b).then((answer) => { if (mockDb.lost) throw Object.assign(new Error('Network Error'), { isAxiosError: true }); return answer; }), delete: (u: string) => mockRoute('DELETE', u) } }));
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, mealPlansV2: true, coachLessons: false } };
});
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach' }) }));
jest.mock('../../../../config/recipesAvailability', () => ({ ...jest.requireActual('../../../../config/recipesAvailability'), RECIPES_READY: true }));
jest.mock('../../../../components/coach/ai-entry/useAiEntryStatus', () => ({ useAiEntryStatus: () => ({ visible: false }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import ProgramsStackNavigator from '../../../../navigation/ProgramsStackNavigator';

const raw = (id: string, name: string, [calories, protein_g, carbs_g, fat_g]: number[], words: string, grams: number, more: Row = {}) => ({
  id, name, calories, protein_g, carbs_g, fat_g, serving_description: words, serving_size_grams: grams, nutrient_basis: 'PER_100G' as const, supports_volume_units: false, ...more });
const CHICKEN = raw('chicken', 'Chicken breast, grilled', [165, 31, 0, 3.6], '1 breast (172g)', 172);
const RICE = raw('rice', 'White rice, cooked', [130, 2.7, 28.2, 0.4], '1 cup', 158, { supports_volume_units: true, cup_grams: 158, tbsp_grams: 10, tsp_grams: 3 });
const AVOCADO = raw('avocado', 'Avocado', [160, 2, 8.5, 14.7], '1 avocado', 150);
const BROCCOLI = raw('broccoli', 'Broccoli, steamed', [35, 2.4, 7.2, 0.4], '1 cup', 156, { supports_volume_units: true, cup_grams: 156, tbsp_grams: 10, tsp_grams: 3 });
const BAR = raw('off_1', 'Protein bar', [360, 33, 36, 11], '1 bar (60 g)', 60, { label_serving: true, brand_or_restaurant: 'Kirkland Signature', from_open_food_facts: true, source: 'open_food_facts' });
const SKIN = raw('skin', 'Chicken skin', [900, 10, 0, 98], '1 piece', 300);
const line = (food: ReturnType<typeof raw>, quantity: number, unit: string) => mealLine(mapFoodItem(food), quantity, unit);
const FOUR = () => [line(CHICKEN, 150, 'g'), line(RICE, 1, 'cup'), line(AVOCADO, 70, 'g'), line(BROCCOLI, 1, 'cup')];
const meal = (id: string, name: string, numbers: number[], items: unknown = null, more: Row = {}) => ({ id, coach_id: 'coach', name, description: '', calories_kcal: numbers[0], protein_g: numbers[1], carbs_g: numbers[2],
  fats_g: numbers[3], fiber_g: null, items, created_at: '2026-11-01T00:00:00.000Z', archived_at: null, swap_template_ids: [], recipe_id: null, ...more });
const row = (id: string, meal_template_id: string, slot_label: string, order: number, time_of_day: string | null = null) => ({ id, meal_template_id, slot_label, order, time_of_day });
const client1 = (id: string, name: string, dietary_restrictions: unknown[]) => ({ id, name, email: `${id}@example.com`, archived_at: null, profile: { ...SIGNED_UP, dietary_restrictions } });
const KINDS = ['breakfast', 'lunch', 'dinner', 'snack', 'preworkout', 'postworkout'];

const POST = 'POST /coach/meal-templates';
const PLAN = 'PATCH /coach/daily-meal-plans/p1';
const READ = 'GET /coach/daily-meal-plans/p1';
const NO_SIGNAL = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const NOT_IN = 'The meal is saved, but it is not in the day plan yet. ';
const PLANS = 'GET /coach/daily-meal-plans';
const MEALS = 'GET /coach/meal-templates';
const BOWL = 'PATCH /coach/meal-templates/bowl';

const nav = createNavigationContainerRef<ParamListBase>();
let client: QueryClient;
const wait = async (ms = 500) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = async (node: unknown) => { await act(async () => { await fireEvent.press(node as never); }); await wait(300); };
const type = (label: string, text: string) => act(async () => { await fireEvent.changeText(top().getByLabelText(label), text); });
const here = () => nav.getCurrentRoute()?.name;
/** The page in front and nothing under it: the stack keeps those drawn. */
const top = () => { const key = nav.getCurrentRoute()?.key; return within((screen.root as any).queryAll((n: any) => n.props?.screenId === key)[0]); };
const stack = () => nav.getRootState().routes.map((r) => r.name).slice(1);
const from = () => (nav.getRootState().routes.filter((r) => r.name === 'MealEditor').at(-1)?.params as Row)?.from;
const text = (node: { children: unknown[] }): string => node.children.map((c) => (typeof c === 'string' ? c : text(c as never))).join('').replace(/\u00a0/g, ' ');
const words = (node: { queryAll: (m: (n: any) => boolean) => any[] }) => node.queryAll((n) => n.type === 'Text' && typeof n.parent?.type === 'string' && n.parent.type !== 'Text').map((n) => text(n)).filter(Boolean);
const said = (id: string) => (top().queryAllByTestId(id).length ? words(top().getByTestId(id) as never).filter((w) => w.length > 1) : []);
const saveButton = () => top().getByTestId('meal-save');
const save = async () => { await press(saveButton()); await wait(); };
const alerts = () => jest.mocked(Alert.alert).mock.calls;
const sentKeys = () => mockDb.sent.map((s) => s.key);
const plan = (id = 'p1') => mockDb.plans.find((p) => p.id === id) as Row;
/** Every place of the plan as "row, kind#order, meal, time". */
const places = (id = 'p1') => plan(id).slots.map((s: Row) => [s.id, `${s.slot_label}#${s.order}`, s.meal_template_id, s.time_of_day].filter(Boolean).join(' '));
const mealRows = () => top().queryAllByTestId(/^plan-meal-\d+$/);
const daySum = () => text(top().getByTestId('plan-kcal') as never);

async function open(routes: { name: string; params?: Row }[] = [{ name: 'DayPlanBuilder', params: { planId: 'p1' } }]) {
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: routes.length, routes: [{ name: 'ProgramsLibrary' }, ...routes] }}><ProgramsStackNavigator /></NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(800);
}
const back = async () => { await press(top().getAllByLabelText('Back')[0]); await wait(); };
async function swipe() {
  const key = nav.getCurrentRoute()?.key;
  const [{ props }] = (screen.root as any).queryAll((n: any) => n.props?.screenId === key && typeof n.props?.onDismissed === 'function');
  await act(async () => { (props.preventNativeDismiss === true ? props.onNativeDismissCancelled : props.onDismissed)({ nativeEvent: { dismissCount: 1 } }); });
  await wait();
}
const programsTab = async () => { await act(async () => { nav.dispatch(StackActions.popToTop()); }); await wait(); };
const addPage = async (kind?: string) => { await press(top().getByTestId('plan-add')); if (kind) await press(top().getByLabelText(kind)); };
const newMeal = async () => { await press(top().getByText('New meal')); expect(here()).toBe('MealEditor'); };
const numbers = async (name: string, values = ['300', '20', '30', '10']) => {
  await type('Name', name);
  for (const [i, label] of ['Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)'].entries()) await type(label, values[i]);
};
const find = async (label: string, q: string) => { await act(async () => { await fireEvent.changeText(label === 'food' ? top().getByPlaceholderText('Search foods...') : top().getByTestId('pick-search'), q); }); await wait(800); };
/** A food put into the meal that is open, over the food page. */
const addFood = async (q: string) => {
  await press(top().getByLabelText('Add a food'));
  await find('food', q);
  await press(top().getAllByLabelText(/ kcal$/)[0]);
  await press(top().getByTestId('quantity-log-food'));
  await press(top().getByTestId('foods-done'));
};
const hold = (key: string) => { let land = () => {}; mockDb.hold[key] = new Promise<void>((ok) => { land = ok; }); return async () => { delete mockDb.hold[key]; await act(async () => land()); await wait(); }; };

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-25T09:00:00Z') });
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  Object.assign(mockDb, { fail: {}, hold: {}, lost: false, sent: [], asked: [], news: 0, on: {}, clients: [], foods: [CHICKEN, RICE, AVOCADO, BROCCOLI, BAR, SKIN],
    recipes: [{ id: 'r1', title: 'Rice bowl', servings: 1, calories: 900, protein: 1, carbs: 1, fat: 1, is_public: true, created_by_id: 'coach', allergens: [], allergens_declared: true }] });
  mockDb.meals = [meal('oats', 'Oats and berries', [420, 24, 62, 9]), meal('bowl', 'Chicken rice bowl', [620, 56, 62, 17], FOUR()), meal('yogurt', 'Greek yogurt', [220, 20, 18, 6])];
  mockDb.plans = [
    { id: 'p1', coach_id: 'coach', name: 'Training day', notes: null, archived_at: null, slots: [row('s1', 'oats', 'breakfast', 0, '07:30'), row('s2', 'bowl', 'lunch', 1, '12:30'), row('s3', 'yogurt', 'snack', 3)] },
    { id: 'p2', coach_id: 'coach', name: 'Rest day', notes: null, archived_at: null, slots: [row('t1', 'yogurt', 'snack', 0)] },
  ];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

import { buildPlanDay } from '../../../../utils/log/foodDay';

const buttons = () => alerts().at(-1)?.[2] as AlertButton[];
const question = () => [alerts().at(-1)?.[0], alerts().at(-1)?.[1], buttons()?.map((b) => b.text)];
const tap = async (label: string) => { await act(async () => { buttons().find((b) => b.text === label)?.onPress?.(); }); await wait(); };
const ONLY = 'Only in Training day';
const inThree = () => {
  plan('p2').slots.push(row('t2', 'bowl', 'lunch', 1));
  mockDb.plans.push({ id: 'p3', coach_id: 'coach', name: 'Long run', notes: null, archived_at: null, slots: [row('u1', 'bowl', 'dinner', 0)] });
};
const openBowl = async () => { await open(); await press(mealRows()[1]); };
const takeOut = async (i: number) => { await press(top().getByTestId(`meal-food-${i}`)); await press(top().getByText('Remove')); };
const day = (id: string, logs: Row[] = []) => buildPlanDay([mockPlan(plan(id)) as never], logs as never).slots.map((s) => [s.label, s.name, s.kcal, s.foods.length, s.status]);

describe('LO A: the numbers a client is given to eat', () => {
  const ate = { id: 'log1', foodName: 'Chicken rice bowl', calories: 620, protein: 56, carbs: 62, fat: 17, quantity: 1, unit: 'serving', mealType: 'lunch', planSlotId: 's2' };
  it('LO A1: only here: 565 on this plan with three foods, 620 on the others; lunch logged before stays linked, with the numbers it was logged with', async () => {
    inThree();
    await openBowl();
    await takeOut(3);
    await save();
    await tap(ONLY);
    expect([day('p1', [ate])[1], day('p2')[1], day('p3')[0]]).toEqual([['Lunch', 'Chicken rice bowl', 565, 3, 'Logged as planned'], ['Lunch', 'Chicken rice bowl', 620, 4, null], ['Dinner', 'Chicken rice bowl', 620, 4, null]]);
    expect(ate.calories).toBe(620);
  });
  it('LO A2: in all: 565 on all three, the row of lunch stays', async () => {
    inThree();
    await openBowl();
    await takeOut(3);
    await save();
    await tap('In all 3 plans');
    expect([day('p1', [ate])[1], day('p2')[1], day('p3')[0], places()[1]]).toEqual([['Lunch', 'Chicken rice bowl', 565, 3, 'Logged as planned'], ['Lunch', 'Chicken rice bowl', 565, 3, null], ['Dinner', 'Chicken rice bowl', 565, 3, null], 's2 lunch#1 bowl 12:30']);
  });
  it('LO A3: a meal whose stored numbers are not the sum of its foods: what the page shows is what the new meal has', async () => {
    inThree();
    Object.assign(mockDb.meals[1], { calories_kcal: 700, protein_g: 1 });
    await openBowl();
    await type('Your note, clients see it', 'Add lemon');
    const shown = words(top().getByTestId('meal-masthead') as never).find((w) => / kcal/.test(w));
    await save();
    await tap(ONLY);
    expect([shown, mockDb.meals.at(-1)]).toMatchObject(['620 kcal · P 56 · C 62 · F 17', { calories_kcal: 620, protein_g: 56 }]);
  });
  it('LO A4: a food without numbers: the typed numbers and every food go into the new meal, with what the phone does not know of a line', async () => {
    inThree();
    const lines = [{ name: 'Soup of the house', portion: '1 bowl', from_the_web: 'x' }, ...FOUR()];
    mockDb.meals[1].items = lines;
    await openBowl();
    await type('Calories (kcal)', '640');
    await save();
    await tap(ONLY);
    expect(mockDb.meals.at(-1)).toMatchObject({ calories_kcal: 640, protein_g: 56, items: JSON.parse(JSON.stringify(lines)) });
  });
});

describe('LO B: options and recipe on the copy', () => {
  it('LO B1: options keep their order; an option added and one moved go along, the recipe too; the old meal keeps its own', async () => {
    inThree();
    mockDb.meals.push(meal('soup', 'Soup', [100, 1, 1, 1]), meal('stew', 'Stew', [100, 1, 1, 1]));
    Object.assign(mockDb.meals[1], { swap_template_ids: ['yogurt', 'oats', 'soup'], recipe_id: 'r1' });
    await openBowl();
    await press(top().getByLabelText('Add an option'));
    await press(top().getByTestId('option-stew'));
    await press(top().getByTestId('options-done'));
    await save();
    await tap(ONLY);
    expect([mockDb.meals.at(-1), mockDb.meals[1]]).toMatchObject([{ id: 'new1', swap_template_ids: ['yogurt', 'oats', 'soup', 'stew'], recipe_id: 'r1' }, { swap_template_ids: ['yogurt', 'oats', 'soup'], recipe_id: 'r1' }]);
  });
  it('LO B2: a meal as an older server row holds it (no note, no options, no recipe): nothing changed, no question', async () => {
    inThree();
    Object.assign(mockDb.meals[1], { description: null, swap_template_ids: undefined, recipe_id: undefined });
    await openBowl();
    await save();
    expect([here(), alerts()]).toEqual(['DayPlanBuilder', []]);
  });
});

describe('LO C: lost connection and second taps', () => {
  it('LO C1: "In all" fails without signal, then "Only here" makes the meal and the plan is archived: the page says what went wrong last', async () => {
    inThree();
    await openBowl();
    await type('Name', 'Chicken bowl');
    mockDb.fail[BOWL] = NO_SIGNAL();
    await save();
    await tap('In all 3 plans');
    expect(!!top().queryByText('That did not save. Check your connection, then try again.')).toBe(true);
    mockDb.fail = { [PLAN]: mockNo(404, 'Daily meal plan not found') };
    await save();
    await tap(ONLY);
    expect([here(), mockDb.meals.length, words(top().getByTestId('meal-footer') as never)[0]]).toEqual(['MealEditor', 4, `${NOT_IN}The plan may have been archived on another device.`]);
  });
  it('LO C2: the meal twice in this plan, the answer for the second place is lost: once more and only that place has the new meal', async () => {
    inThree();
    plan().slots.push(row('s4', 'bowl', 'dinner', 4));
    await open();
    await press(mealRows()[3]);
    await type('Name', 'Chicken bowl');
    await save();
    const land = hold(PLAN);
    await tap(ONLY);
    mockDb.lost = true;
    await land();
    mockDb.lost = false;
    expect(here()).toBe('MealEditor');
    await save();
    expect([here(), mockDb.meals.length, places()]).toEqual(['DayPlanBuilder', 4, ['s1 breakfast#0 oats 07:30', 's2 lunch#1 bowl 12:30', 's3 snack#3 yogurt', 's4 dinner#4 new1']]);
  });
  it.each([['Add', async () => addPage('Dinner')], ['Swap', async () => press(top().getByLabelText('Swap lunch'))]])('LO C3: Back on the %s page while a meal of the list is on its way: the coach is on the day plan, and stays there', async (_, go) => {
    await open();
    await go();
    const land = hold(PLAN);
    await press(top().getByTestId('pick-oats'));
    await back();
    const at = here();
    await land();
    expect([at, here()]).toEqual([expect.stringMatching(/^(DayPlanBuilder|MealPicker)$/), 'DayPlanBuilder']);
  });
  it('LO C4: the question is answered twice, two fast taps: one new meal, one place', async () => {
    inThree();
    await openBowl();
    await type('Name', 'Chicken bowl');
    await save();
    const only = buttons().find((b) => b.text === ONLY);
    await act(async () => { only?.onPress?.(); only?.onPress?.(); });
    await wait();
    expect([here(), stack(), mockDb.meals.length, sentKeys()]).toEqual(['DayPlanBuilder', ['DayPlanBuilder'], 4, [POST, PLAN]]);
  });
  it('LO C5: the plans were read a minute ago and another phone swapped lunch since: what "Only in Training day" does', async () => {
    inThree();
    await openBowl();
    await type('Name', 'Chicken bowl');
    plan().slots[1].meal_template_id = 'oats';
    await save();
    await tap(ONLY);
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 's2 lunch#1 oats 12:30', 's3 snack#3 yogurt', expect.stringMatching(/ lunch#4 new1$/)]);
  });
  it('LO C6: the copy is made and the plan fails; one more food, then Back asks before it is lost', async () => {
    inThree();
    await openBowl();
    await type('Name', 'Chicken bowl');
    await save();
    mockDb.fail[PLAN] = NO_SIGNAL();
    await tap(ONLY);
    await addFood('protein bar');
    await back();
    expect([here(), alerts().at(-1)?.[0]]).toEqual(['MealEditor', 'Leave without saving?']);
    await tap('Stay');
    mockDb.fail = {};
    await save();
    expect([here(), mockDb.meals.length, mockDb.meals.at(-1)?.items.length, places()[1]]).toEqual(['DayPlanBuilder', 4, 5, 's2 lunch#1 new1 12:30']);
  });
});

describe('LO D: a Sunday evening', () => {
  let taps = 0;
  const go = async (node: unknown) => { taps += 1; await press(node); };
  const food = async (q: string) => { await find('food', q); await go(top().getAllByLabelText(/ kcal$/)[0]); await go(top().getByTestId('quantity-log-food')); };
  it('LO D1: one whole day from nothing, each meal new and from foods; then a second plan with less rice at lunch', async () => {
    Object.assign(mockDb, { plans: [], meals: [] });
    await open([{ name: 'DayPlanBuilder' }]);
    const post = 'POST /coach/daily-meal-plans';
    const api = jest.requireMock('../../../../services/api').default;
    const was = api.post;
    api.post = async (u: string, b: Row) => { if (`POST ${u}` !== post) return was(u, b); const made = { id: `p${mockDb.plans.length + 1}`, coach_id: 'coach', notes: null, archived_at: null, ...b, slots: [] }; mockDb.plans.push(made); return { data: mockPlan(made) }; };
    await type('Day plan name', 'Training day');
    await go(top().getByTestId('plan-create'));
    const between: number[] = [];
    const kinds: string[] = [];
    for (const foods of [['protein bar', 'avocado'], ['chicken breast', 'white rice', 'broccoli'], ['chicken breast', 'avocado'], ['protein bar']]) {
      const from0 = taps;
      await go(top().getByTestId('plan-add'));
      await go(top().getByText('New meal'));
      await go(top().getByLabelText('Add a food'));
      between.push(taps - from0);
      for (const q of foods) await food(q);
      await go(top().getByTestId('foods-done'));
      kinds.push(from().kind);
      await go(saveButton());
      await wait();
      expect(here()).toBe('DayPlanBuilder');
    }
    const kcal = () => mockDb.plans.map((p) => mockPlan(p).slots.reduce((t: number, s: Row) => t + s.meal_template.calories_kcal, 0));
    expect([between, kinds, alerts(), daySum().replace(',', '')]).toEqual([[3, 3, 3, 3], ['breakfast', 'lunch', 'dinner', 'snack'], [], String(kcal()[0])]);
    process.stdout.write(`\nLO D1 taps for a day of four meals: ${taps}; ${JSON.stringify(mealRows().map((r) => words(r as never)))}\n`);

    await back();
    await act(async () => { nav.dispatch(StackActions.push('DayPlanBuilder')); });
    await wait();
    taps = 0;
    await type('Day plan name', 'Training day, less rice');
    await go(top().getByTestId('plan-create'));
    for (const m of ['new1', 'new2', 'new3', 'new4']) { await go(top().getByTestId('plan-add')); await go(top().getByTestId(`pick-${m}`)); await wait(); }
    const first = JSON.stringify(places('p1'));
    expect(places('p2')).toHaveLength(4);
    await go(mealRows()[1]);
    await go(top().getByTestId('meal-food-1'));
    await type('Food quantity', '0.5');
    await go(top().getByTestId('quantity-log-food'));
    await go(saveButton());
    await wait();
    expect(question()).toEqual(['This meal is in 2 day plans', 'Save the change in both, or only in Training day, less rice?', ['In both plans', 'Only in this plan', 'Cancel']]);
    taps += 1;
    await tap('Only in this plan');
    process.stdout.write(`\nLO D1 taps for the second plan: ${taps}; ${JSON.stringify(mealRows().map((r) => words(r as never)))}\n`);
    expect([here(), JSON.stringify(places('p1')) === first, places('p2').map((x: string) => x.split(' ').slice(1).join(' ')), kcal()[1] < kcal()[0]]).toEqual(['DayPlanBuilder', true, ['breakfast#0 new1', 'lunch#1 new5', 'dinner#2 new3', 'snack#3 new4'], true]);
    await back();
    expect(stack()).toEqual([]);
  });

  it('LO D2: the plan is still read after the first meal was saved, and the coach is fast: the second new meal goes to lunch', async () => {
    plan().slots = [];
    await open();
    await addPage();
    await newMeal();
    await numbers('Eggs');
    const land = hold(PLAN);
    await press(saveButton());
    const read = hold(READ);
    await land();
    expect(here()).toBe('DayPlanBuilder');
    await press(top().getByTestId('plan-add'));
    await press(top().getByText('New meal'));
    const kind = from().kind;
    await read();
    expect(kind).toBe('lunch');
  });

  it('LO D3: after Save meal, Back leads to Programs, not to the Add page or an empty meal page', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await newMeal();
    await numbers('Tuna salad');
    await save();
    await back();
    expect([here(), stack(), alerts()]).toEqual(['ProgramsLibrary', [], []]);
  });
});

describe('LO E: the food limits on the new way in', () => {
  const MAYA = client1('c1', 'Maya Chen', ['nuts', 'dairy']);
  const RUNS = 'GET /coach/daily-meal-plans/p1/assignments';
  it('LO E1: who follows the plan could not be read: both pages say so and Try again brings the limits', async () => {
    Object.assign(mockDb, { clients: [MAYA], on: { p1: ['c1'] } });
    mockDb.fail[RUNS] = NO_SIGNAL();
    await openBowl();
    const page = said('food-limits');
    await press(top().getByLabelText('Add a food'));
    await wait();
    const foods = said('food-limits');
    expect([page, foods]).toEqual([['The food limits could not be read.', 'Try again'], ['The food limits could not be read.', 'Try again']]);
    mockDb.fail = {};
    await press(within(top().getByTestId('food-limits')).getByText('Try again'));
    await wait(1000);
    expect(said('food-limits')).toEqual(['Maya: nut allergy, dairy allergy.']);
    await back();
    expect(said('food-limits')).toEqual(['Maya: nut allergy, dairy allergy.']);
  });
  it('LO E2: a client who did not say, and one with a wish in own words, read as on the Add page', async () => {
    Object.assign(mockDb, { clients: [client1('c1', 'Maya Chen', []), client1('c2', 'Omar Reyes', ['nuts'])], on: { p1: ['c1', 'c2'] } });
    await open();
    await addPage();
    const add = said('food-limits');
    await newMeal();
    await wait();
    expect([add.length > 0, said('food-limits')]).toEqual([true, add]);
  });
});
