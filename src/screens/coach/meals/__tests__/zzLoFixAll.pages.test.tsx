jest.mock('../MealPickerScreen', () => jest.requireActual('../zzFixAll.MealPickerScreen'));
jest.mock('../planSlots', () => jest.requireActual('../zzFixAll.planSlots'));
jest.mock('../DayPlanBuilderScreen', () => jest.requireActual('../zzFixAll.DayPlanBuilderScreen'));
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

describe('1: a new meal from the plan', () => {
  it.each([['Add', async () => addPage()], ['Swap', async () => press(top().getByLabelText('Swap lunch'))]])('1: "New meal" stands on the %s page over "Your meals", also with nothing typed and with a search that finds none', async (_, go) => {
    await open();
    await go();
    const order = () => top().getAllByText(/^(New meal|Your meals|Food bank)$/).map((n) => text(n as never));
    expect(order()).toEqual(['New meal', 'Your meals', 'Food bank']);
    await find('meal', 'zzz');
    expect(order()).toEqual(['New meal', 'Food bank']);
  });

  it('1: a coach without one meal has one "New meal", and its first meal goes into the plan', async () => {
    mockDb.meals = [];
    plan().slots = [];
    await open();
    await addPage();
    expect(top().getAllByText('New meal')).toHaveLength(1);
    await newMeal();
    await numbers('First meal');
    await save();
    expect([here(), places()]).toEqual(['DayPlanBuilder', ['row2 breakfast#0 new1']]);
  });

  it('1: Save meal puts it at the kind that was picked, after every other meal; the coach is back on the day plan and the sum has counted on', async () => {
    await open();
    expect(daySum()).toBe('1,260');
    await addPage('Dinner');
    await newMeal();
    await addFood('avocado');
    await save();
    expect([here(), stack(), daySum()]).toEqual(['DayPlanBuilder', ['DayPlanBuilder'], '1,372']);
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 's2 lunch#1 bowl 12:30', 's3 snack#3 yogurt', 'row2 dinner#4 new1']);
    expect([sentKeys(), alerts()]).toEqual([[POST, PLAN], []]);
  });

  it('1: from the Swap page it takes that one place: its row, its order and its time stay', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await newMeal();
    await numbers('Tuna salad');
    await save();
    expect([here(), places()]).toEqual(['DayPlanBuilder', ['s1 breakfast#0 oats 07:30', 's2 lunch#1 new1 12:30', 's3 snack#3 yogurt']]);
  });

  it('1: Back without saving leads to the page before, nothing is added; the next Back to the day plan', async () => {
    await open();
    await addPage();
    await newMeal();
    await numbers('Half a thought');
    await back();
    expect(here()).toBe('MealPicker');
    await back();
    expect([here(), mockDb.sent]).toEqual(['DayPlanBuilder', []]);
  });

  it('1: the plan is still known after the food page, the options page and the recipe page, each left by its button and by Back', async () => {
    await open();
    await addPage('Dinner');
    await newMeal();
    const came = { planId: 'p1', kind: 'dinner' };
    const seen: unknown[] = [from()];
    await addFood('avocado');
    seen.push(from());
    await press(top().getByLabelText('Add a food'));
    await back();
    seen.push(from());
    await press(top().getByLabelText('Add an option'));
    await press(top().getByTestId('option-oats'));
    await press(top().getByTestId('options-done'));
    seen.push(from());
    await press(top().getByLabelText('Add an option'));
    await back();
    seen.push(from());
    await press(top().getByText('Link a recipe'));
    await press(top().getByTestId('recipe-r1'));
    seen.push(from());
    expect([here(), seen]).toEqual(['MealEditor', Array(6).fill(came)]);
    await save();
    expect([here(), places().at(-1), mockDb.sent[0].body]).toMatchObject(['DayPlanBuilder', 'row2 dinner#4 new1', { name: 'Avocado', swap_template_ids: ['oats'], recipe_id: 'r1' }]);
  });

  it('1: the foods handed over are not kept in the params of the page', async () => {
    await open([{ name: 'MealEditor' }]);
    await addFood('avocado');
    expect((nav.getCurrentRoute()?.params as Row)?.picked).toBeUndefined();
    expect(top().getAllByTestId(/^meal-food-\d+$/)).toHaveLength(1);
  });

  it('1: a new meal made under Programs, Meals goes into no plan and back to Programs', async () => {
    await open([{ name: 'MealEditor' }]);
    await numbers('Loose meal');
    await save();
    expect([here(), sentKeys()]).toEqual(['ProgramsLibrary', [POST]]);
  });
});

describe('2: a tap on a meal of the day plan', () => {
  it('2: its row is one button that says all of it, Swap is another; its foods stand under its numbers, only when it has some', async () => {
    await open();
    expect(mealRows().map((r) => [r.props.accessibilityRole, r.props.accessibilityLabel])).toEqual([['button', 'Breakfast, Oats and berries, 420 kcal, opens the meal'],
      ['button', 'Lunch, Chicken rice bowl, 620 kcal, opens the meal'], ['button', 'Snack, Greek yogurt, 220 kcal, opens the meal']]);
    expect(mealRows().map((r) => words(r as never))).toEqual([['Oats and berries', '420 kcal · P 24 · C 62 · F 9'],
      ['Chicken rice bowl', '620 kcal · P 56 · C 62 · F 17', 'Chicken breast, white rice, avocado, broccoli'], ['Greek yogurt', '220 kcal · P 20 · C 18 · F 6']]);
    for (const r of mealRows()) expect(within(r).queryByLabelText(/^Swap/)).toBeNull();
    expect(top().getAllByLabelText(/^Swap /).map((b) => b.props.accessibilityLabel)).toEqual(['Swap breakfast', 'Swap lunch', 'Swap snack']);
  });

  it('2: it opens the page of that meal; a change saved there is counted on the day plan, and the plan itself is not sent', async () => {
    await open();
    await press(mealRows()[1]);
    expect([here(), from(), top().getByLabelText('Name').props.value]).toEqual(['MealEditor', { planId: 'p1', kind: 'lunch', slotId: 's2' }, 'Chicken rice bowl']);
    await press(top().getByTestId('meal-food-3'));
    await press(top().getByText('Remove'));
    await save();
    expect([here(), daySum(), sentKeys()]).toEqual(['DayPlanBuilder', '1,205', ['PATCH /coach/meal-templates/bowl']]);
    await press(mealRows()[1]);
    await back();
    expect(here()).toBe('DayPlanBuilder');
  });

  it('2: an archived meal opens the Swap page of its place; the row says so', async () => {
    mockDb.meals[1].archived_at = '2026-12-01T00:00:00.000Z';
    await open();
    expect([mealRows()[1].props.accessibilityLabel, words(mealRows()[1] as never)]).toEqual(['Lunch, Chicken rice bowl, archived, opens Swap lunch', ['Chicken rice bowl', 'Archived meal. Clients see it until you swap it.']]);
    await press(mealRows()[1]);
    expect([here(), !!top().queryByText('Swap lunch')]).toEqual(['MealPicker', true]);
    await press(top().getByTestId('pick-yogurt'));
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 's2 lunch#1 yogurt 12:30', 's3 snack#3 yogurt']);
  });

  it('2: a plan name typed and not saved yet is saved when a meal is opened', async () => {
    await open();
    await type('Day plan name', 'Leg day');
    await press(mealRows()[0]);
    expect([here(), mockDb.sent]).toEqual(['MealEditor', [{ key: PLAN, body: { name: 'Leg day' } }]]);
  });

  it('2: the meal is swapped out of the plan on another phone while its page is open: its own change is saved, the plan stays as that phone left it', async () => {
    await open();
    await press(mealRows()[1]);
    plan().slots[1].meal_template_id = 'oats';
    await type('Name', 'Chicken bowl');
    await save();
    expect([here(), sentKeys(), mockDb.meals[1].name, places()]).toEqual(['DayPlanBuilder', ['PATCH /coach/meal-templates/bowl'], 'Chicken bowl', ['s1 breakfast#0 oats 07:30', 's2 lunch#1 oats 12:30', 's3 snack#3 yogurt']]);
    expect(mealRows()[1].props.accessibilityLabel).toBe('Lunch, Oats and berries, 420 kcal, opens the meal');
  });
});

describe('3: one food as a meal', () => {
  it('3: the rows and the first amount are those of the food page; no row says "Per 100g"', async () => {
    const labels = () => top().getAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel).filter((l) => !/ · /.test(l));
    const first = () => [top().getByLabelText('Food quantity').props.value, top().getAllByRole('tab').find((t) => /^Portion unit/.test(t.props.accessibilityLabel) && t.props.accessibilityState.selected)?.props.accessibilityLabel];
    await open();
    await addPage('Dinner');
    await find('meal', 'chicken');
    const here1 = labels();
    // The coach's own chicken comes with the amount used last, the skin with the portion the food bank has for it.
    expect(here1).toEqual(['Chicken breast, grilled, 150 g, 47 g protein, 248 kcal', expect.stringMatching(/^Chicken skin, /)]);
    expect(said('food-0')).toEqual(['Chicken breast, grilled', '150 g, 47 g protein', '248 kcal']);
    expect(top().queryByText(/Per (100|portion)/)).toBeNull();
    await press(top().getByTestId('food-0'));
    const amount1 = first();
    expect(amount1).toEqual(['150', 'Portion unit g']);
    await press(top().getByText('Cancel'));
    await newMeal();
    await press(top().getByLabelText('Add a food'));
    await find('food', 'chicken');
    expect(labels()).toEqual(here1);
    await press(top().getAllByLabelText(/ kcal$/)[0]);
    expect(first()).toEqual(amount1);
  });

  it('3: the meal carries its food as a line and no note; it fills the place', async () => {
    await open();
    await addPage('Dinner');
    await find('meal', 'chicken');
    await press(top().getByTestId('food-0'));
    await press(top().getByLabelText('Portion unit g'));
    await type('Food quantity', '200');
    await press(top().getByTestId('quantity-log-food'));
    await wait();
    expect(mockDb.sent[0]).toEqual({ key: POST, body: { name: 'Chicken breast, grilled', calories_kcal: 330, protein_g: 62, carbs_g: 0, fats_g: 7, items: JSON.parse(JSON.stringify([line(CHICKEN, 200, 'g')])) } });
    expect([here(), places().at(-1), words(mealRows()[3] as never)]).toEqual(['DayPlanBuilder', 'row2 dinner#4 new1', ['Chicken breast, grilled', '330 kcal · P 62 · C 0 · F 7', 'Chicken breast']]);
    // Its amount can be changed later, and one more food counts on.
    await press(mealRows()[3]);
    await addFood('white rice');
    expect(top().queryByText(/You had typed/)).toBeNull();
    await save();
    expect(mockDb.meals.at(-1)).toMatchObject({ calories_kcal: 535, items: [{ name: 'Chicken breast, grilled' }, { name: 'White rice, cooked' }] });
  });

  it('3: over what one meal may have the amount says so and its button is off; the credit of Open Food Facts stays under the rows', async () => {
    await open();
    await addPage();
    await find('meal', 'chicken skin');
    await press(top().getByTestId('food-0'));
    expect([top().getByTestId('quantity-log-food').props.accessibilityState.disabled, !!top().queryByText('Up to 2,000 kcal, 300 g protein, 400 g carbs and 200 g fat.')]).toEqual([true, true]);
    await press(top().getByText('Cancel'));
    expect(top().queryByText(/Open Food Facts/)).toBeNull();
    await find('meal', 'protein bar');
    expect(top().getByText(/Open Food Facts/)).toBeTruthy();
  });

  it('3: the food bank does not answer: it is said, the coach\'s own meals and foods stay, and Try again asks again', async () => {
    mockDb.fail.search = NO_SIGNAL();
    await open();
    await addPage();
    await find('meal', 'rice');
    expect([!!top().queryByText('Search unavailable. Check your connection.'), !!top().queryByTestId('pick-bowl'), top().getAllByTestId(/^food-\d+$/).length]).toEqual([true, true, 1]);
    mockDb.fail = {};
    await press(top().getByText('Try again'));
    await wait(800);
    expect([!!top().queryByText('Search unavailable. Check your connection.'), top().getAllByTestId(/^food-\d+$/).length]).toEqual([false, 1]);
  });
});

describe('5: between the two saves', () => {
  const makeOne = async () => { await addPage('Dinner'); await newMeal(); await addFood('avocado'); };

  it('5: the new meal is not made: nothing is in the plan, the words of today; pressed again, one meal and one place', async () => {
    mockDb.fail[POST] = NO_SIGNAL();
    await open();
    await makeOne();
    await save();
    expect([here(), !!top().queryByText('That did not save. Check your connection, then try again.'), sentKeys()]).toEqual(['MealEditor', true, [POST]]);
    mockDb.fail = {};
    await save();
    expect([here(), sentKeys(), mockDb.meals.length, places().length]).toEqual(['DayPlanBuilder', [POST, POST, PLAN], 4, 4]);
  });

  it.each([[PLAN, NO_SIGNAL(), 'Check your connection, then try again.'], [READ, NO_SIGNAL(), 'Check your connection, then try again.'], [PLAN, mockNo(500, 'x'), 'Try again in a moment.'],
    [PLAN, mockNo(400, 'x'), 'A meal in this plan was archived. Swap it, then try again.']])('5: the meal is made and then %s fails: the page says so and keeps everything; Save meal finishes with that same meal', async (key, error, why) => {
    await open();
    await makeOne();
    mockDb.fail[key] = error;
    await save();
    expect([here(), !!top().queryByText(NOT_IN + why), top().getByLabelText('Name').props.value, places().length]).toEqual(['MealEditor', true, 'Avocado', 3]);
    await save(); // and fails again
    mockDb.fail = {};
    await save();
    expect([here(), sentKeys().filter((k) => k === POST).length, sentKeys().filter((k) => k !== POST && k !== PLAN), mockDb.meals.length, places().at(-1)]).toEqual(['DayPlanBuilder', 1, [], 4, expect.stringMatching(/ dinner#4 new1$/)]);
  });

  it('5: what the coach changes in between goes into that same meal, the last food taken out too', async () => {
    await open();
    await makeOne();
    mockDb.fail[PLAN] = NO_SIGNAL();
    await save();
    await press(top().getByTestId('meal-food-0'));
    await press(top().getByText('Remove'));
    await numbers('Something small', ['90', '1', '2', '3']);
    mockDb.fail = {};
    await save();
    expect([here(), mockDb.meals.length, mockDb.meals[3]]).toMatchObject(['DayPlanBuilder', 4, { id: 'new1', name: 'Something small', calories_kcal: 90, items: [] }]);
    expect(sentKeys()).toEqual([POST, PLAN, 'PATCH /coach/meal-templates/new1', PLAN]);
  });

  it('5: Back after that asks nothing, for the meal is saved: it stands under "Your meals" and one tap puts it in', async () => {
    await open();
    await makeOne();
    mockDb.fail[PLAN] = NO_SIGNAL();
    await save();
    mockDb.fail = {};
    await back();
    expect([here(), alerts()]).toEqual(['MealPicker', []]);
    await press(top().getByTestId('pick-new1'));
    expect([here(), places().at(-1), mockDb.meals.length]).toEqual(['DayPlanBuilder', expect.stringMatching(/ dinner#4 new1$/), 4]);
  });

  it('5: the plan was archived on another phone meanwhile: said, with the meal kept', async () => {
    await open();
    await makeOne();
    plan().archived_at = '2026-12-25T09:00:00.000Z';
    await save();
    expect([here(), !!top().queryByText(`${NOT_IN}The plan may have been archived on another device.`), mockDb.meals.length]).toEqual(['MealEditor', true, 4]);
  });

  it.each([['the plan was archived', mockNo(404, 'Daily meal plan not found'), 'The plan may have been archived on another device.'], ['there is no signal', NO_SIGNAL(), 'Check your connection, then try again.']])('5: %s: said at once, though the app reads twice more after a read that failed', async (_, error, why) => {
    client.setDefaultOptions({ queries: { retry: 2, retryDelay: 1000 }, mutations: { retry: false } });
    await open();
    await makeOne();
    mockDb.fail[READ] = error;
    mockDb.asked = [];
    await save();
    expect([!!top().queryByText(NOT_IN + why), mockDb.asked.filter((k) => k === READ).length]).toEqual([true, 1]);
  });

  it('5: one food as a meal: its amount stays open and says so; "Use this food" again, with another amount too, makes no second copy', async () => {
    await open();
    await addPage('Dinner');
    await find('meal', 'avocado');
    await press(top().getByTestId('food-0'));
    mockDb.fail[PLAN] = NO_SIGNAL();
    await press(top().getByTestId('quantity-log-food'));
    expect([here(), top().getByLabelText('Food quantity').props.value, top().getAllByText(`${NOT_IN}Check your connection, then try again.`).length > 0]).toEqual(['MealPicker', '70', true]);
    await type('Food quantity', '100');
    mockDb.fail = {};
    await press(top().getByTestId('quantity-log-food'));
    await wait();
    expect([here(), sentKeys(), mockDb.meals.length, mockDb.meals[3]]).toMatchObject(['DayPlanBuilder', [POST, PLAN, 'PATCH /coach/meal-templates/new1', PLAN], 4, { calories_kcal: 160, items: [{ quantity: 100 }] }]);
  });

  it('5: another food after that is another meal', async () => {
    await open();
    await addPage('Dinner');
    await find('meal', 'avocado');
    await press(top().getByTestId('food-0'));
    mockDb.fail[PLAN] = NO_SIGNAL();
    await press(top().getByTestId('quantity-log-food'));
    await press(top().getByText('Cancel'));
    mockDb.fail = {};
    await find('meal', 'broccoli');
    await press(top().getByTestId('food-0'));
    await press(top().getByTestId('quantity-log-food'));
    await wait();
    expect([mockDb.meals.map((m) => m.name).slice(3), places().at(-1)]).toEqual([['Avocado', 'Broccoli, steamed'], expect.stringMatching(/ dinner#4 new2$/)]);
  });

  it('5: back to the first food after another one failed too: still no second copy of either', async () => {
    await open();
    await addPage('Dinner');
    mockDb.fail[PLAN] = NO_SIGNAL();
    for (const q of ['avocado', 'broccoli', 'avocado']) {
      if (q === 'avocado' && mockDb.meals.length > 3) mockDb.fail = {};
      await find('meal', q);
      await press(top().getByTestId('food-0'));
      await press(top().getByTestId('quantity-log-food'));
      if (here() === 'MealPicker') await press(top().getByText('Cancel'));
    }
    await wait();
    expect([here(), mockDb.meals.map((m) => m.name).slice(3), places().at(-1)]).toEqual(['DayPlanBuilder', ['Avocado', 'Broccoli, steamed'], expect.stringMatching(/ dinner#4 new1$/)]);
  });

  describe('the plan took it and only the answer was lost: tried again it stands there once', () => {
    const again = async (press1: () => Promise<unknown>) => { mockDb.lost = true; await press1(); mockDb.lost = false; await press1(); await wait(); };
    it('5: a new meal', async () => {
      await open();
      await makeOne();
      await again(save);
      expect([here(), mockDb.meals.length, places().slice(3)]).toEqual(['DayPlanBuilder', 4, [expect.stringMatching(/ dinner#4 new1$/)]]);
    });
    it('5: a meal of the list', async () => {
      await open();
      await addPage('Dinner');
      await again(() => press(top().getByTestId('pick-oats')));
      expect([here(), places().slice(3)]).toEqual(['DayPlanBuilder', [expect.stringMatching(/ dinner#4 oats$/)]]);
    });
    it('5: a swap to another kind', async () => {
      await open();
      await press(top().getByLabelText('Swap lunch'));
      await press(top().getByLabelText('Dinner'));
      await again(() => press(top().getByTestId('pick-oats')));
      expect([here(), places()]).toEqual(['DayPlanBuilder', ['s1 breakfast#0 oats 07:30', expect.stringMatching(/ dinner#1 oats$/), 's3 snack#3 yogurt']]);
    });
    it('5: then another meal is picked: it takes that place', async () => {
      await open();
      await addPage('Dinner');
      mockDb.lost = true;
      await press(top().getByTestId('pick-oats'));
      mockDb.lost = false;
      await press(top().getByTestId('pick-bowl'));
      expect([here(), places().slice(3)]).toEqual(['DayPlanBuilder', [expect.stringMatching(/ dinner#4 bowl$/)]]);
    });
  });

  it.each([['the Back arrow', back], ["an iPhone's swipe", swipe], ['the tab Programs', programsTab]])('5: %s between the two saves waits for them, also with no food in the meal', async (_, leave) => {
    await open();
    await addPage('Dinner');
    await newMeal();
    await numbers('Tuna salad');
    const land = hold(READ);
    await press(saveButton());
    await leave();
    expect([here(), sentKeys(), alerts()]).toEqual(['MealEditor', [POST], []]);
    await land();
    expect([here(), stack(), sentKeys(), alerts()]).toEqual(['DayPlanBuilder', ['DayPlanBuilder'], [POST, PLAN], []]);
  });

  it('5: two fast taps, on Save meal and on "Use this food", save once and close one page', async () => {
    const twice = async (node: unknown) => { await act(async () => { await Promise.all([fireEvent.press(node as never), fireEvent.press(node as never)]); }); await wait(); };
    await open();
    await makeOne();
    await twice(saveButton());
    expect([here(), sentKeys(), places().length]).toEqual(['DayPlanBuilder', [POST, PLAN], 4]);
    await addPage('Dinner');
    await find('meal', 'broccoli');
    await press(top().getByTestId('food-0'));
    await twice(top().getByTestId('quantity-log-food'));
    expect([here(), stack(), sentKeys().slice(2), places().length]).toEqual(['DayPlanBuilder', ['DayPlanBuilder'], [POST, PLAN], 5]);
    await addPage('Dinner');
    await twice(top().getByTestId('pick-oats'));
    expect([here(), stack(), sentKeys().slice(4), places().length]).toEqual(['DayPlanBuilder', ['DayPlanBuilder'], [PLAN], 6]);
  });
});

describe('4: a change for this plan alone', () => {
  /** The bowl stands in Training day, Rest day and Long run; it has an option and a recipe. */
  const inThree = () => {
    plan('p2').slots.push(row('t2', 'bowl', 'lunch', 1));
    mockDb.plans.push({ id: 'p3', coach_id: 'coach', name: 'Long run', notes: null, archived_at: null, slots: [row('u1', 'bowl', 'dinner', 0)] });
    Object.assign(mockDb.meals[1], { description: 'Weigh the rice cooked.', swap_template_ids: ['oats'], recipe_id: 'r1' });
  };
  const openBowl = async () => { await open(); await press(mealRows()[1]); };
  const openChanged = async () => { await openBowl(); await type('Name', 'Chicken bowl'); };
  const buttons = () => alerts().at(-1)?.[2] as AlertButton[];
  const question = () => [alerts().at(-1)?.[0], alerts().at(-1)?.[1], buttons()?.map((b) => b.text)];
  const tap = async (label: string) => { await act(async () => { buttons().find((b) => b.text === label)?.onPress?.(); }); await wait(); };
  const ONLY = 'Only in Training day';
  const others = () => JSON.stringify([places('p2'), places('p3'), mockDb.meals.find((m) => m.id === 'bowl')]);
  const TODAY = { name: 'Chicken bowl', description: 'Weigh the rice cooked.', swap_template_ids: ['oats'], recipe_id: 'r1' };

  it('4: Save meal asks, in these words, and sends nothing before the answer; Cancel keeps the page as it is', async () => {
    inThree();
    await openChanged();
    await save();
    expect(question()).toEqual(['This meal is in 3 day plans', 'Save the change in all 3, or only in Training day?', ['In all 3 plans', ONLY, 'Cancel']]);
    await tap('Cancel');
    expect([here(), top().getByLabelText('Name').props.value, mockDb.sent]).toEqual(['MealEditor', 'Chicken bowl', []]);
    await save();
    expect(alerts()).toHaveLength(2);
  });

  it('4: in all: the save of today, and no plan is sent', async () => {
    inThree();
    await openChanged();
    await save();
    await tap('In all 3 plans');
    expect([here(), mockDb.sent, mockDb.meals.length, places()[1]]).toEqual(['DayPlanBuilder', [{ key: BOWL, body: TODAY }], 3, 's2 lunch#1 bowl 12:30']);
  });

  it('4: only here: a new meal with everything on the page takes this one place; the old meal and the other plans stay as they are', async () => {
    inThree();
    const before = others();
    await openChanged();
    mockDb.asked = [];
    await save();
    await tap(ONLY);
    // Is the meal still in the plan; the coach's meals, the new one, the coach's meals with it, the plan as it stands now, the plan with it.
    expect(mockDb.asked.slice(0, 6)).toEqual([READ, MEALS, POST, MEALS, READ, PLAN]);
    expect(mockDb.sent).toEqual([
      { key: POST, body: { ...TODAY, calories_kcal: 620, protein_g: 56, carbs_g: 62, fats_g: 17, items: JSON.parse(JSON.stringify(FOUR())) } },
      { key: PLAN, body: { slots: [{ meal_template_id: 'oats', slot_label: 'breakfast', order: 0, time_of_day: '07:30' }, { meal_template_id: 'new1', slot_label: 'lunch', order: 1, time_of_day: '12:30' }, { meal_template_id: 'yogurt', slot_label: 'snack', order: 3 }] } },
    ]);
    expect([others(), places()]).toEqual([before, ['s1 breakfast#0 oats 07:30', 's2 lunch#1 new1 12:30', 's3 snack#3 yogurt']]);
    expect([here(), stack(), mealRows()[1].props.accessibilityLabel]).toEqual(['DayPlanBuilder', ['DayPlanBuilder'], 'Lunch, Chicken bowl, 620 kcal, opens the meal']);
  });

  it.each<[string, () => Promise<unknown>, Row]>([
    ['a note', () => type('Your note, clients see it', 'Add lemon'), { description: 'Add lemon' }],
    ['a food taken out', async () => { await press(top().getByTestId('meal-food-3')); await press(top().getByText('Remove')); }, { calories_kcal: 565 }],
    ['an option taken out', async () => { await press(top().getByLabelText('More for Oats and berries')); await press(top().getByLabelText('Remove Oats and berries')); }, { swap_template_ids: [] }],
    ['the recipe taken out', () => press(top().getByLabelText('Remove link')), { recipe_id: null }],
  ])('4: %s is a change too, and it is in the new meal', async (_, change, has) => {
    inThree();
    await openBowl();
    await change();
    await save();
    await tap(ONLY);
    expect([here(), mockDb.meals.at(-1), places()[1]]).toMatchObject(['DayPlanBuilder', { id: 'new1', name: 'Chicken rice bowl', ...has }, 's2 lunch#1 new1 12:30']);
  });

  it('4: a typed number of a meal without foods is a change too; the new meal has no foods either', async () => {
    await open();
    await press(mealRows()[2]);
    await type('Calories (kcal)', '240');
    await save();
    expect(question()).toEqual(['This meal is in 2 day plans', 'Save the change in both, or only in Training day?', ['In both plans', ONLY, 'Cancel']]);
    await tap(ONLY);
    expect([mockDb.sent[0].body, places()[2], places('p2')]).toEqual([{ name: 'Greek yogurt', description: '', calories_kcal: 240, protein_g: 20, carbs_g: 18, fats_g: 6, swap_template_ids: [], recipe_id: null }, 's3 snack#3 new1', ['t1 snack#0 yogurt']]);
  });

  it('4: no question when nothing changed, when it stands in this plan alone, twice too, or when it was opened from Meals', async () => {
    plan().slots.push(row('s4', 'bowl', 'dinner', 4));
    await openChanged();
    await save();
    expect([here(), sentKeys(), alerts()]).toEqual(['DayPlanBuilder', [BOWL], []]);
    inThree();
    await act(async () => { void client.invalidateQueries({ queryKey: ['daily-meal-plans'] }); });
    await wait();
    await press(mealRows()[1]);
    await type('Name', 'Bowl');
    await type('Name', 'Chicken bowl');
    await save();
    expect([here(), sentKeys(), alerts()]).toEqual(['DayPlanBuilder', [BOWL, BOWL], []]);
  });

  it('4: opened from Meals the save asks nothing', async () => {
    inThree();
    await open([{ name: 'MealEditor', params: { mealId: 'bowl' } }]);
    await type('Name', 'Chicken bowl');
    await save();
    expect([sentKeys(), alerts()]).toEqual([[BOWL], []]);
  });

  it('4: twice in this plan and in others: only the place that was tapped changes', async () => {
    inThree();
    plan().slots.push(row('s4', 'bowl', 'dinner', 4));
    await open();
    await press(mealRows()[3]);
    await type('Name', 'Chicken bowl');
    await save();
    await tap(ONLY);
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 's2 lunch#1 bowl 12:30', 's3 snack#3 yogurt', 's4 dinner#4 new1']);
  });

  it('4: a long plan name stands whole in the question, and its button says "Only in this plan"', async () => {
    inThree();
    plan().name = 'Training day of the second week, legs and back';
    await openChanged();
    await save();
    expect(question()).toEqual(['This meal is in 3 day plans', 'Save the change in all 3, or only in Training day of the second week, legs and back?', ['In all 3 plans', 'Only in this plan', 'Cancel']]);
  });

  it('4: an option that was archived and a recipe that is gone do not go into the new meal, and it is made', async () => {
    inThree();
    mockDb.meals[1].swap_template_ids = ['oats', 'yogurt', 'gone'];
    await openChanged();
    mockDb.meals[0].archived_at = '2026-12-25T08:59:00.000Z';
    Object.assign(mockDb, { recipes: [] });
    mockDb.meals[1].recipe_id = null; // the database clears it with the recipe
    await save();
    await tap(ONLY);
    expect([here(), mockDb.sent[0]]).toMatchObject(['DayPlanBuilder', { key: POST, body: { swap_template_ids: ['yogurt'], recipe_id: null } }]);
    expect(places()[1]).toBe('s2 lunch#1 new1 12:30');
  });

  it('4: on another phone the meal was moved to dinner: the new one takes that place, with its kind', async () => {
    inThree();
    await openChanged();
    plan().slots[1] = row('s9', 'bowl', 'dinner', 5, '19:00');
    await save();
    await tap(ONLY);
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 's3 snack#3 yogurt', 's9 dinner#5 new1 19:00']);
  });

  it('4: on another phone lunch was swapped and the meal put at dinner: the new one takes the place where the meal stands, lunch stays', async () => {
    inThree();
    await openChanged();
    plan().slots[1].meal_template_id = 'oats';
    plan().slots.push(row('s4', 'bowl', 'dinner', 4));
    await save();
    await tap(ONLY);
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 's2 lunch#1 oats 12:30', 's3 snack#3 yogurt', 's4 dinner#4 new1']);
  });

  it.each<[string, () => void]>([['swapped out of this plan', () => { plan().slots[1].meal_template_id = 'oats'; }], ['gone with this plan, which was archived', () => { plan().archived_at = '2026-12-25T08:59:00.000Z'; }]])('4: on another phone the meal is %s: the question names the plans that have it and offers no "Only"', async (_, happens) => {
    inThree();
    await openChanged();
    happens();
    await act(async () => { void client.invalidateQueries({ queryKey: ['daily-meal-plans'] }); });
    await wait();
    await save();
    expect(question()).toEqual(['This meal is in 2 day plans', 'Save the change in both?', ['In both plans', 'Cancel']]);
    await tap('In both plans');
    expect(sentKeys()).toEqual([BOWL]);
  });

  it('5: the new meal is not made: said, nothing is in the plan; Save meal asks again and makes one', async () => {
    inThree();
    await openChanged();
    mockDb.fail[POST] = NO_SIGNAL();
    await save();
    await tap(ONLY);
    expect([here(), !!top().queryByText('That did not save. Check your connection, then try again.'), places()[1]]).toEqual(['MealEditor', true, 's2 lunch#1 bowl 12:30']);
    mockDb.fail = {};
    await save();
    await tap(ONLY);
    expect([here(), alerts().length, mockDb.meals.length, places()[1]]).toEqual(['DayPlanBuilder', 2, 4, 's2 lunch#1 new1 12:30']);
  });

  it('5: the new meal was refused and then the save for all fails: the page says what went wrong last', async () => {
    inThree();
    await openChanged();
    Object.assign(mockDb.fail, { [POST]: mockNo(400, 'x', 'MEAL_RECIPE_INVALID'), [BOWL]: NO_SIGNAL() });
    await save();
    await tap(ONLY);
    expect(top().queryByText(/^The recipe must be one of your own recipes/)).toBeTruthy();
    await save();
    await tap('In all 3 plans');
    expect([here(), !!top().queryByText('That did not save. Check your connection, then try again.'), top().queryByText(/^The recipe must/)]).toEqual(['MealEditor', true, null]);
  });

  it.each([[PLAN, false], [READ, false], [PLAN, true]])('5: the new meal is made and %s fails (its answer alone lost: %s): said; Save meal finishes with that same meal and asks nothing', async (key, lost) => {
    inThree();
    await openChanged();
    await save();
    // The meal is made before the signal goes.
    const land = hold(READ);
    await tap(ONLY);
    if (lost) mockDb.lost = true; else mockDb.fail[key] = NO_SIGNAL();
    await land();
    expect([here(), !!top().queryByText(`${NOT_IN}Check your connection, then try again.`)]).toEqual(['MealEditor', true]);
    Object.assign(mockDb, { fail: {}, lost: false });
    await type('Your note, clients see it', 'Add lemon');
    await save();
    expect([here(), alerts().length, sentKeys().filter((k) => k === POST).length, mockDb.meals.length, mockDb.meals.at(-1)?.description]).toEqual(['DayPlanBuilder', 1, 1, 4, 'Add lemon']);
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 's2 lunch#1 new1 12:30', 's3 snack#3 yogurt']);
  });

  it('5: two fast taps ask once; Back between the two saves waits for them', async () => {
    inThree();
    await openChanged();
    await act(async () => { await Promise.all([fireEvent.press(saveButton() as never), fireEvent.press(saveButton() as never)]); });
    await wait();
    expect(alerts()).toHaveLength(1);
    const land = hold(PLAN);
    await tap(ONLY);
    await back();
    expect([here(), alerts().length]).toEqual(['MealEditor', 1]);
    await land();
    expect([here(), stack(), sentKeys()]).toEqual(['DayPlanBuilder', ['DayPlanBuilder'], [POST, PLAN]]);
  });

  it('8: the plans are not read yet: they are read first, the page waits, then the question has the number that is true', async () => {
    inThree();
    const land = hold(PLANS);
    await openChanged();
    await press(saveButton());
    await back();
    expect([here(), alerts(), mockDb.sent]).toEqual(['MealEditor', [], []]);
    await land();
    expect(question()[0]).toBe('This meal is in 3 day plans');
  });

  it('8: the question comes at once when the plans cannot be read, though the app reads twice more after a read that failed', async () => {
    inThree();
    await openChanged();
    client.setDefaultOptions({ queries: { retry: 2, retryDelay: 1000 }, mutations: { retry: false } });
    await act(async () => { await jest.advanceTimersByTimeAsync(5 * 60 * 1000); });
    mockDb.fail[PLANS] = NO_SIGNAL();
    mockDb.asked = [];
    await save();
    expect([question()[0], mockDb.asked]).toEqual(['This meal may be in other day plans', [PLANS]]);
  });

  it('4: the meal itself was archived on another phone: only here still puts the new one in its place', async () => {
    inThree();
    await openChanged();
    mockDb.meals[1].archived_at = '2026-12-25T08:59:00.000Z';
    await save();
    await tap(ONLY);
    expect([sentKeys(), places()[1], places('p2')[1], places('p3')]).toEqual([[POST, PLAN], 's2 lunch#1 new1 12:30', 't2 lunch#1 bowl', ['u1 dinner#0 bowl']]);
  });

  it('8: plans read more than five minutes ago are read again first; younger ones are not', async () => {
    inThree();
    await openChanged();
    mockDb.asked = [];
    await save();
    expect([question()[0], mockDb.asked]).toEqual(['This meal is in 3 day plans', []]);
    await tap('Cancel');
    plan('p2').slots.pop();
    await act(async () => { await jest.advanceTimersByTimeAsync(5 * 60 * 1000); });
    await save();
    expect([question()[0], mockDb.asked]).toEqual(['This meal is in 2 day plans', [PLANS]]);
  });

  it('8: the plans cannot be read: no number; the save goes on for all plans only after a tap on "In all plans"', async () => {
    inThree();
    mockDb.fail[PLANS] = NO_SIGNAL();
    await openChanged();
    await save();
    expect(top().queryByTestId('meal-reach')).toBeNull();
    expect(question()).toEqual(['This meal may be in other day plans', 'They could not be read. Save the change in all of them, or only in Training day?', ['In all plans', ONLY, 'Cancel']]);
    await tap('Cancel');
    expect([here(), mockDb.sent]).toEqual(['MealEditor', []]);
    await save();
    await tap('In all plans');
    expect([here(), sentKeys(), mockDb.meals[1].name]).toEqual(['DayPlanBuilder', [BOWL], 'Chicken bowl']);
  });
});

describe('6: how many plans a change reaches', () => {
  const three = () => mockDb.plans.push({ id: 'p3', coach_id: 'coach', name: 'Long run', notes: null, archived_at: null, slots: [row('u1', 'yogurt', 'snack', 0), row('u2', 'yogurt', 'dinner', 1)] });
  const reach = () => top().queryByTestId('meal-reach') && text(top().getByTestId('meal-reach') as never);
  it.each([['yogurt', 'In 3 day plans. A change reaches every client on them.'], ['bowl', 'In 1 day plan. A change reaches every client on it.'], ['spare', null], [undefined, null]])('6: %s, opened from Meals: %s', async (mealId, line) => {
    three();
    mockDb.meals.push(meal('spare', 'Spare', [1, 1, 1, 1]));
    await open([{ name: 'MealEditor', params: { mealId } }]);
    expect([reach(), alerts()]).toEqual([line, []]);
  });

  it('6: it stands under the foods, and an archived plan does not count', async () => {
    three();
    mockDb.plans[1].archived_at = '2026-12-01T00:00:00.000Z';
    await open([{ name: 'MealEditor', params: { mealId: 'yogurt' } }]);
    expect(words(top().getByTestId('meal-foods') as never).at(-1)).toBe('In 2 day plans. A change reaches every client on them.');
  });

  it('6: a meal opened from a day plan has no line, for Save meal asks there; it has one when that plan has the meal no more', async () => {
    three();
    await open();
    await press(mealRows()[2]);
    expect([here(), reach()]).toEqual(['MealEditor', null]);
    plan().slots.pop();
    await act(async () => { void client.invalidateQueries({ queryKey: ['daily-meal-plans'] }); });
    await wait();
    expect(reach()).toBe('In 2 day plans. A change reaches every client on them.');
  });

  it('6: while the plans are not read no number is said; when they cannot be read, that a change reaches clients is', async () => {
    const land = hold('GET /coach/daily-meal-plans');
    await open([{ name: 'MealEditor', params: { mealId: 'bowl' } }]);
    expect(reach()).toBeNull();
    mockDb.fail['GET /coach/daily-meal-plans'] = NO_SIGNAL();
    await land();
    expect(reach()).toBe('A change reaches every client on a day plan with this meal.');
  });
});

describe("7: the plan's other places", () => {
  it('7: each goes as it stands, with its time when it has one: Add, Swap, Remove', async () => {
    await open();
    await addPage('Dinner');
    await press(top().getByTestId('pick-oats'));
    expect(mockDb.sent[0].body).toEqual({ slots: [{ meal_template_id: 'oats', slot_label: 'breakfast', order: 0, time_of_day: '07:30' }, { meal_template_id: 'bowl', slot_label: 'lunch', order: 1, time_of_day: '12:30' },
      { meal_template_id: 'yogurt', slot_label: 'snack', order: 3 }, { meal_template_id: 'oats', slot_label: 'dinner', order: 4 }] });
    await press(top().getByLabelText('Swap breakfast'));
    await press(top().getByTestId('pick-yogurt'));
    expect(places()).toEqual(['s1 breakfast#0 yogurt 07:30', 's2 lunch#1 bowl 12:30', 's3 snack#3 yogurt', 'row1 dinner#4 oats']);
    await press(top().getByLabelText('Swap snack'));
    await press(top().getByText('Remove snack'));
    expect([here(), places()]).toEqual(['DayPlanBuilder', ['s1 breakfast#0 yogurt 07:30', 's2 lunch#1 bowl 12:30', 'row1 dinner#4 oats']]);
  });

  it('7: moved to another kind a meal leaves its time behind, for that was the time of the kind it had', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await press(top().getByLabelText('Dinner'));
    await press(top().getByTestId('pick-bowl'));
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 'row1 dinner#1 bowl', 's3 snack#3 yogurt']);
  });

  it('7: one meal twice in the plan: only the place that was tapped changes', async () => {
    plan().slots.push(row('s4', 'bowl', 'dinner', 4));
    await open();
    await press(top().getByLabelText('Swap dinner'));
    await newMeal();
    await numbers('Tuna salad');
    await save();
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 's2 lunch#1 bowl 12:30', 's3 snack#3 yogurt', 's4 dinner#4 new1']);
  });

  it.each([20, 21])('7: %i meals in the plan: a new one finds a place and no other moves', async (many) => {
    plan().slots = Array.from({ length: many }, (_, i) => row(`x${i}`, 'oats', KINDS[i % 6], i));
    const before = places();
    await open();
    await addPage('Dinner');
    await newMeal();
    await numbers('One more');
    await save();
    expect([here(), places().slice(0, many), places().length]).toEqual(['DayPlanBuilder', before, many + 1]);
    expect(places().at(-1)).toMatch(many === 20 ? / dinner#20 new1$/ : / dinner#0 new1$/);
  });

  it('7: what another phone changed in the plan meanwhile stays: a meal more, one gone, one swapped', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    plan().slots = [row('s2', 'yogurt', 'lunch', 1, '13:00'), row('s3', 'yogurt', 'snack', 3), row('o1', 'oats', 'dinner', 4, '19:00')];
    await press(top().getByTestId('pick-oats'));
    expect([here(), places()]).toEqual(['DayPlanBuilder', ['s2 lunch#1 oats 13:00', 's3 snack#3 yogurt', 'o1 dinner#4 oats 19:00']]);
  });

  it('7: the plan is read again under the Swap page and a meal before it is gone: the page stays with the meal that was tapped', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    plan().slots.shift();
    await act(async () => { void client.invalidateQueries({ queryKey: ['daily-meal-plans'] }); });
    await wait();
    expect(top().getByRole('header', { name: 'Swap lunch' })).toBeTruthy();
    await press(top().getByText('Remove lunch'));
    expect(places()).toEqual(['s3 snack#3 yogurt']);
  });

  it('7: the place that was tapped is gone on another phone: the meal is added at its kind, nothing else changes', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await newMeal();
    await numbers('Tuna salad');
    plan().slots.splice(1, 1);
    await save();
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 's3 snack#3 yogurt', 'row2 lunch#4 new1']);
  });
});

describe("9: the clients' food limits come along", () => {
  const MAYA = client1('c1', 'Maya Chen', ['nuts', 'dairy']);
  const FIVE = [MAYA, client1('c2', 'Omar Reyes', ['nuts']), client1('c3', 'Ana Lopez', ['gluten']), client1('c4', 'Ben Carter', ['eggs']), client1('c5', 'Nina Shah', ['soy'])];
  const onPages = async () => {
    const seen: string[][] = [];
    await open();
    await addPage();
    seen.push(said('food-limits'));
    await newMeal();
    await wait();
    seen.push(said('food-limits'));
    await press(top().getByLabelText('Add a food'));
    await wait();
    seen.push(said('food-limits'));
    return seen;
  };
  it('9: one client: the line of the Add page stands on the meal page and on the food page, a new meal and an opened one', async () => {
    Object.assign(mockDb, { clients: [MAYA], on: { p1: ['c1'] } });
    expect(await onPages()).toEqual(Array(3).fill(['Maya: nut allergy, dairy allergy.']));
    await back(); await back(); await back();
    await press(mealRows()[1]);
    expect(said('food-limits')).toEqual(['Maya: nut allergy, dairy allergy.']);
    await press(top().getByTestId('meal-food-0'));
    await press(top().getByText('Swap for another food'));
    expect([here(), said('food-limits')]).toEqual(['MealFoods', ['Maya: nut allergy, dairy allergy.']]);
  });

  it('9: five clients: the same count on the three pages', async () => {
    Object.assign(mockDb, { clients: FIVE, on: { p1: FIVE.map((c) => c.id) } });
    const [add, ...rest] = await onPages();
    expect(add).toEqual(['5 of 5 have food limits.']);
    expect(rest).toEqual([add, add]);
  });

  it('9: nobody on the plan, or nobody with a limit: nothing is added', async () => {
    Object.assign(mockDb, { clients: [MAYA], on: { p2: ['c1'] } });
    expect(await onPages()).toEqual([[], [], []]);
  });

  it('9: opened from Meals there is no line, on the food page neither', async () => {
    Object.assign(mockDb, { clients: [MAYA], on: { p1: ['c1'] } });
    await open([{ name: 'MealEditor', params: { mealId: 'bowl' } }]);
    expect(said('food-limits')).toEqual([]);
    await press(top().getByLabelText('Add a food'));
    expect([here(), said('food-limits')]).toEqual(['MealFoods', []]);
  });
});

it('the ways back: plan, Add page, meal page, food page, and each Back leads to the page before', async () => {
  await open();
  await addPage();
  await newMeal();
  await press(top().getByLabelText('Add a food'));
  const seen = [stack()];
  for (let i = 0; i < 4; i += 1) { await back(); seen.push(stack()); }
  expect(seen).toEqual([['DayPlanBuilder', 'MealPicker', 'MealEditor', 'MealFoods'], ['DayPlanBuilder', 'MealPicker', 'MealEditor'], ['DayPlanBuilder', 'MealPicker'], ['DayPlanBuilder'], []]);
  expect([alerts().map((a) => (a[2] as AlertButton[]).length), mockDb.sent]).toEqual([[], []]);
});

/**
 * MEAL-PLAN-SAFE-M: a coach never puts one meal into a plan twice by accident, and Back never closes a page the coach did not
 * mean to leave. "LS" and "LO" are the red cases of the two seats of growth-project-mobile#1264 and #1269, taken over.
 */
describe('MEAL-PLAN-SAFE-M', () => {
  const inThree = () => {
    plan('p2').slots.push(row('t2', 'bowl', 'lunch', 1));
    mockDb.plans.push({ id: 'p3', coach_id: 'coach', name: 'Long run', notes: null, archived_at: null, slots: [row('u1', 'bowl', 'dinner', 0)] });
    Object.assign(mockDb.meals[1], { description: 'Weigh the rice cooked.', swap_template_ids: ['oats'], recipe_id: 'r1' });
  };
  const openChanged = async () => { await open(); await press(mealRows()[1]); await type('Name', 'Chicken bowl'); };
  const buttons = () => alerts().at(-1)?.[2] as AlertButton[];
  const tap = async (label: string) => { await act(async () => { buttons().find((b) => b.text === label)?.onPress?.(); }); await wait(); };
  const ONLY = 'Only in Training day';
  const NO_LONGER = 'This meal is no longer in Training day. Nothing was changed.';
  const says = (line: string) => top().queryAllByText(line).length > 0;
  const count = (what: RegExp) => places().filter((p: string) => what.test(p)).length;
  const kindIs = () => KINDS.filter((_, i) => top().getByLabelText(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Pre-workout', 'Post-workout'][i]).props.accessibilityState?.checked);
  /** The plan takes it, and its answer never comes. */
  const lost = async (go: () => Promise<unknown>) => { mockDb.lost = true; await go(); mockDb.lost = false; };
  const pick = (id: string) => press(top().getByTestId(`pick-${id}`));

  describe('1: the plan took the meal and only the answer was lost', () => {
    it('LS C1: Add page: Back to the day plan shows what stands in the plan', async () => {
      await open();
      await addPage('Dinner');
      await lost(() => pick('yogurt'));
      await back();
      await wait(1000);
      expect([places().length, mealRows().length]).toEqual([4, 4]);
    });

    it('LS C1b: Back, and the same meal added once more stands there once; one more after that, on purpose, is a second one', async () => {
      await open();
      await addPage('Dinner');
      await lost(() => pick('yogurt'));
      await back();
      await addPage('Dinner');
      await pick('yogurt');
      expect([here(), count(/ dinner#/)]).toEqual(['DayPlanBuilder', 1]);
      await addPage('Dinner');
      await pick('yogurt');
      expect(count(/ dinner#\d yogurt$/)).toBe(2);
    });

    it.each<[string, string | undefined]>([['LS C2: the kind was picked', 'Dinner'], ['nobody picked a kind: the page keeps the one it had', undefined]])('%s: a new meal, Back to the Add page, and tapped there under "Your meals": once in the plan', async (_, kind) => {
      await open();
      await addPage(kind);
      await newMeal();
      await numbers('Tuna salad');
      await lost(save);
      expect(says(`${NOT_IN}Check your connection, then try again.`)).toBe(true);
      await back();
      expect([here(), kindIs()]).toEqual(['MealPicker', ['dinner']]);
      await pick('new1');
      expect(places().slice(3)).toEqual([expect.stringMatching(/ dinner#4 new1$/)]);
    });

    it('a meal of the list, no kind picked, tapped again on the same page: at the same place, once', async () => {
      await open();
      await addPage();
      await lost(() => pick('yogurt'));
      await wait(1000);
      expect(kindIs()).toEqual(['dinner']);
      await pick('yogurt');
      expect(places().slice(3)).toEqual([expect.stringMatching(/ dinner#4 yogurt$/)]);
    });

    it('LS C3: only here: Back, the row opened, changed and "Only in" once more: one lunch', async () => {
      inThree();
      await openChanged();
      await save();
      await lost(() => tap(ONLY));
      await back();
      expect(here()).toBe('DayPlanBuilder');
      await press(mealRows()[1]);
      await type('Name', 'Bowl again');
      await save();
      if (alerts().length > 1) await tap(ONLY);
      expect(places().filter((p: string) => / lunch#/.test(p))).toEqual([expect.stringMatching(/^s2 lunch#1 new1/)]);
    });

    it.each([['the same meal at the same kind', 'Dinner', 'oats', 'dinner#1 oats'], ['another meal and kind', undefined, 'yogurt', 'lunch#1 yogurt']])('the plan could not be read again either, and still shows the old lunch: swapped once more, %s, it has that one place', async (_, kind, id, at) => {
      await open();
      await press(top().getByLabelText('Swap lunch'));
      await press(top().getByLabelText('Dinner'));
      const land = hold(PLAN);
      await pick('oats');
      mockDb.fail[READ] = NO_SIGNAL();
      await lost(land);
      await back();
      expect(mealRows()[1].props.accessibilityLabel).toMatch(/^Lunch, Chicken rice bowl/);
      await press(top().getByLabelText('Swap lunch'));
      mockDb.fail = {};
      if (kind) await press(top().getByLabelText(kind));
      await pick(id);
      expect(places().map((p: string) => p.split(' ').slice(1, 3).join(' '))).toEqual(['breakfast#0 oats', at, 'snack#3 yogurt']);
    });

    it('lunch swapped for a new meal at dinner, Back to the Swap page, and another meal tapped there: it has that one place', async () => {
      await open();
      await press(top().getByLabelText('Swap lunch'));
      await press(top().getByLabelText('Dinner'));
      await newMeal();
      await numbers('Tuna salad');
      await lost(save);
      await back();
      await pick('yogurt');
      expect(places()).toEqual(['s1 breakfast#0 oats 07:30', expect.stringMatching(/ dinner#1 yogurt$/), 's3 snack#3 yogurt']);
    });

    it('the plan could not be read again either: once there is a signal, Back to the day plan reads it', async () => {
      await open();
      await addPage('Dinner');
      const land = hold(PLAN);
      await pick('yogurt');
      mockDb.fail[READ] = NO_SIGNAL();
      await lost(land);
      expect(places()).toHaveLength(4);
      mockDb.fail = {};
      await back();
      expect([here(), mealRows().length]).toEqual(['DayPlanBuilder', 4]);
    });

    it('a name typed on the day plan: it is there, so leaving sends nothing a second time', async () => {
      await open();
      await type('Day plan name', 'Leg day');
      await lost(back);
      await back();
      expect([here(), plan().name, sentKeys()]).toEqual(['ProgramsLibrary', 'Leg day', [PLAN]]);
    });
  });

  it('2, LO D2: the plan is still read after the first meal was saved, and the coach is fast: the second new meal goes to lunch', async () => {
    plan().slots = [];
    await open();
    await addPage();
    await newMeal();
    await numbers('Eggs');
    const land = hold(PLAN);
    await press(saveButton());
    const read = hold(READ);
    await land();
    expect([here(), mealRows().length]).toEqual(['DayPlanBuilder', 1]);
    await press(top().getByTestId('plan-add'));
    await press(top().getByText('New meal'));
    const kind = from().kind;
    await read();
    expect(kind).toBe('lunch');
  });

  describe('3: the Add and the Swap page while a save runs', () => {
    it.each([['LS B1, LO C3: Add', async () => addPage('Dinner')], ['LO C3: Swap', async () => press(top().getByLabelText('Swap lunch'))]])('%s: Back while a meal of the list is on its way: the day plan is open when the save lands', async (_, go) => {
      await open();
      await go();
      const land = hold(PLAN);
      await pick('oats');
      await back();
      const at = here();
      await land();
      expect([at, here(), stack()]).toEqual(['MealPicker', 'DayPlanBuilder', ['DayPlanBuilder']]);
    });

    it('LS B2: the same, and a meal opened at once: its page stays open', async () => {
      await open();
      await addPage('Dinner');
      const land = hold(PLAN);
      await pick('yogurt');
      await back();
      const free = here() === 'DayPlanBuilder';
      if (free) await press(mealRows()[1]);
      await land();
      if (!free) await press(mealRows()[1]); // the page was held: a meal can be opened only now
      expect(stack()).toEqual(['DayPlanBuilder', 'MealEditor']);
    });

    it('LS B3: Back while a picked meal is being saved and the save fails: the coach is told, and the page is free again', async () => {
      await open();
      await press(top().getByLabelText('Swap lunch'));
      const land = hold(PLAN);
      await pick('yogurt');
      await back();
      mockDb.fail[PLAN] = NO_SIGNAL();
      await land();
      expect([here(), says('That did not save. Check your connection, then try again.')]).toEqual(['MealPicker', true]);
      await back();
      expect(here()).toBe('DayPlanBuilder');
    });

    it('LS B4: two swaps, the second begun while the first is on its way: both stand', async () => {
      await open();
      await press(top().getByLabelText('Swap lunch'));
      const first = hold(PLAN);
      await pick('yogurt');
      await back();
      const at = here();
      if (at === 'DayPlanBuilder') { await press(top().getByLabelText('Swap breakfast')); await pick('bowl'); }
      await first();
      await wait();
      expect(places().map((p: string) => p.split(' ')[2])).toEqual(at === 'DayPlanBuilder' ? ['bowl', 'yogurt', 'yogurt'] : ['oats', 'yogurt', 'yogurt']);
    });

    const food = async () => { await find('meal', 'avocado'); await press(top().getByTestId('food-0')); await press(top().getByTestId('quantity-log-food')); };
    it.each<[string, () => Promise<unknown>, string, string[]]>([['a pick', () => pick('oats'), PLAN, [PLAN]], ['a food, between its two saves', food, READ, [POST, PLAN]], ['Remove', () => press(top().getByText('Remove lunch')), PLAN, [PLAN]]])('%s: the swipe, Back and the tab Programs do nothing, without a word; the save closes this page alone', async (_, start, key, sent) => {
      await open();
      await press(top().getByLabelText('Swap lunch'));
      const land = hold(key);
      await start();
      for (const leave of [swipe, back, programsTab]) { await leave(); expect([here(), alerts()]).toEqual(['MealPicker', []]); }
      await land();
      expect([here(), stack(), alerts(), sentKeys()]).toEqual(['DayPlanBuilder', ['DayPlanBuilder'], [], sent]);
    });

    it('what the page says does not change under a save: the plan is read and has that row no more', async () => {
      await open();
      await press(top().getByLabelText('Swap lunch'));
      const land = hold(PLAN);
      await press(top().getByText('Remove lunch'));
      plan().slots.splice(1, 1);
      await act(async () => { void client.invalidateQueries({ queryKey: ['daily-meal-plans'] }); });
      await wait();
      expect([!!top().queryByRole('header', { name: 'Swap lunch' }), says('Remove lunch')]).toEqual([true, true]);
      await land();
      expect([here(), places().length]).toEqual(['DayPlanBuilder', 2]);
    });

    it('a second pick and "New meal" beside the first, in one moment and while it runs, start nothing', async () => {
      await open();
      await addPage('Dinner');
      const land = hold(PLAN);
      const all = [top().getByTestId('pick-oats'), top().getByTestId('pick-bowl'), top().getByText('New meal')];
      await act(async () => { await Promise.all(all.map((node) => fireEvent.press(node as never))); });
      await wait();
      expect(here()).toBe('MealPicker');
      await pick('bowl');
      await land();
      expect([here(), stack(), sentKeys(), places().slice(3)]).toEqual(['DayPlanBuilder', ['DayPlanBuilder'], [PLAN], [expect.stringMatching(/ dinner#4 oats$/)]]);
    });
  });

  describe('4: "Only in" when that place has the meal no more', () => {
    it.each<[string, () => void, number]>([['LS A2: swapped', () => { plan().slots[1].meal_template_id = 'oats'; }, 1], ['taken out', () => { plan().slots.splice(1, 1); }, 0]])('%s on another phone two minutes ago: refused and said, nothing is made or changed; the next question knows it', async (_, happens, lunches) => {
      inThree();
      await openChanged();
      happens();
      const before = places();
      await save();
      await tap(ONLY);
      expect([here(), says(NO_LONGER), top().getByLabelText('Name').props.value]).toEqual(['MealEditor', true, 'Chicken bowl']);
      expect([mockDb.sent, places(), count(/ lunch#/), mockDb.meals.length]).toEqual([[], before, lunches, 3]);
      await save();
      expect([says(NO_LONGER), alerts().at(-1)?.[0], buttons().map((b) => b.text)]).toEqual([false, 'This meal is in 2 day plans', ['In both plans', 'Cancel']]);
    });

    it('swapped there while the new meal was being made: no second lunch, and only what is true is said', async () => {
      inThree();
      await openChanged();
      await save();
      const land = hold(POST);
      await tap(ONLY);
      plan().slots[1].meal_template_id = 'oats';
      await land();
      expect([here(), says(NOT_IN.trim()), sentKeys(), count(/ lunch#/), count(/new1/)]).toEqual(['MealEditor', true, [POST], 1, 0]);
    });
  });

  describe('5: the meal is archived on another device while its page is open', () => {
    it('LS A1b: "Only in", and the save of the plan fails: the page keeps everything and says so; Save meal goes on', async () => {
      inThree();
      await openChanged();
      mockDb.meals[1].archived_at = '2026-12-25T08:59:00.000Z';
      mockDb.fail[PLAN] = NO_SIGNAL();
      await save();
      await tap(ONLY);
      expect([here(), says(`${NOT_IN}Check your connection, then try again.`), !!top().queryByTestId('meal-save'), top().getByLabelText('Name').props.value]).toEqual(['MealEditor', true, true, 'Chicken bowl']);
      mockDb.fail = {};
      await save();
      expect([here(), places()[1], mockDb.meals.length]).toEqual(['DayPlanBuilder', 's2 lunch#1 new1 12:30', 4]);
    });

    it('the list is read again under it: the page stays; its save says that the meal is not in the list', async () => {
      await open([{ name: 'MealEditor', params: { mealId: 'bowl' } }]);
      await type('Name', 'Chicken bowl');
      mockDb.meals[1].archived_at = '2026-12-25T08:59:00.000Z';
      await act(async () => { void client.invalidateQueries({ queryKey: ['meal-templates'] }); });
      await wait();
      expect(top().getByLabelText('Name').props.value).toBe('Chicken bowl');
      await save();
      expect([here(), says('That did not save. This meal is not in your list. It may have been archived on another device.'), top().getByLabelText('Name').props.value]).toEqual(['MealEditor', true, 'Chicken bowl']);
    });
  });

  describe('6: an error belongs to the last try', () => {
    const footer = () => words(top().getByTestId('meal-footer') as never)[0];
    it('LS A3: "In all" fails, then "Only in" makes the meal and the plan fails: the meal is saved and not in the plan', async () => {
      inThree();
      await openChanged();
      mockDb.fail[BOWL] = mockNo(500, 'x');
      await save();
      await tap('In all 3 plans');
      expect(says('That did not save. Try again in a moment.')).toBe(true);
      mockDb.fail = { [PLAN]: NO_SIGNAL() };
      await save();
      expect(says('That did not save. Try again in a moment.')).toBe(false);
      await tap(ONLY);
      expect([sentKeys(), footer()]).toEqual([[BOWL, POST, PLAN], `${NOT_IN}Check your connection, then try again.`]);
    });

    it('LO C1: "In all" fails without signal, then "Only here" makes the meal and the plan is archived: what went wrong last', async () => {
      inThree();
      await openChanged();
      mockDb.fail[BOWL] = NO_SIGNAL();
      await save();
      await tap('In all 3 plans');
      expect(says('That did not save. Check your connection, then try again.')).toBe(true);
      mockDb.fail = { [PLAN]: mockNo(404, 'Daily meal plan not found') };
      await save();
      await tap(ONLY);
      expect([here(), mockDb.meals.length, footer()]).toEqual(['MealEditor', 4, `${NOT_IN}The plan may have been archived on another device.`]);
    });

    it('the plan fails, then an archive, then the plan again: each time the words of that one', async () => {
      inThree();
      await openChanged();
      mockDb.fail = { [PLAN]: NO_SIGNAL(), 'DELETE /coach/meal-templates/bowl': mockNo(500, 'x') };
      await save();
      await tap(ONLY);
      const seen = [footer()];
      await press(top().getByText('Archive this meal'));
      await tap('Archive');
      seen.push(footer());
      await save();
      seen.push(footer());
      expect(seen).toEqual([`${NOT_IN}Check your connection, then try again.`, 'That did not save. Try again in a moment.', `${NOT_IN}Check your connection, then try again.`]);
    });

    it('one food as a meal: a new try takes the words of the old one away at once', async () => {
      await open();
      await addPage('Dinner');
      await find('meal', 'avocado');
      await press(top().getByTestId('food-0'));
      mockDb.fail[PLAN] = NO_SIGNAL();
      await press(top().getByTestId('quantity-log-food'));
      expect(says(`${NOT_IN}Check your connection, then try again.`)).toBe(true);
      await type('Food quantity', '100');
      const land = hold('PATCH /coach/meal-templates/new1');
      await press(top().getByTestId('quantity-log-food'));
      expect(says(`${NOT_IN}Check your connection, then try again.`)).toBe(false);
      await land();
    });
  });

  it.each([['the day plan', [{ name: 'DayPlanBuilder', params: { planId: 'p1' } }], false], ['the day plan, the meals not read yet', [{ name: 'DayPlanBuilder', params: { planId: 'p1' } }], true], ['the list of meals', [], false]])('7: two rows of %s tapped before the first page is there: the page has the meal of its own row', async (_, routes, slow) => {
    await open(routes);
    if (!routes.length) await press(top().getByTestId('programs-tab-meals'));
    const rows = routes.length ? mealRows() : ['Oats and berries', 'Chicken rice bowl'].map((name) => top().getByText(name));
    const land = slow ? hold(MEALS) : async () => undefined;
    await press(rows[1]);
    await press(rows[0]);
    await land();
    expect([here(), top().getByLabelText('Name').props.value, top().getByLabelText('Calories (kcal)').props.value]).toEqual(['MealEditor', 'Oats and berries', '420']);
    await type('Calories (kcal)', '430');
    await save();
    expect([mockDb.sent, mockDb.meals[1].name]).toMatchObject([[{ key: 'PATCH /coach/meal-templates/oats', body: { name: 'Oats and berries', calories_kcal: 430 } }], 'Chicken rice bowl']);
  });
});

/** LO lens, round 1: Kim on a train. Every case below is on the real pages. */
describe('MEAL-PLAN-SAFE-M LOR1', () => {
  const show = (id: string, what: unknown) => process.stdout.write(`\nLOR ${id}: ${JSON.stringify(what)}\n`);
  const tuna = () => { mockDb.meals.push(meal('tuna', 'Tuna salad', [300, 30, 10, 12])); };
  const inThree = () => {
    plan('p2').slots.push(row('t2', 'bowl', 'lunch', 1));
    mockDb.plans.push({ id: 'p3', coach_id: 'coach', name: 'Long run', notes: null, archived_at: null, slots: [row('u1', 'bowl', 'dinner', 0)] });
  };
  const buttons = () => alerts().at(-1)?.[2] as AlertButton[];
  const tap = async (label: string) => { await act(async () => { buttons().find((b) => b.text === label)?.onPress?.(); }); await wait(); };
  const ONLY = 'Only in Training day';
  const NO_LONGER = 'This meal is no longer in Training day. Nothing was changed.';
  const OFF = 'That did not save. Check your connection, then try again.';
  const says = (line: string) => top().queryAllByText(line).length > 0;
  const all = () => { const key = nav.getCurrentRoute()?.key; return words((screen.root as any).queryAll((n: any) => n.props?.screenId === key)[0]).filter((w) => w.length > 1); };
  const kindIs = () => KINDS.filter((_, i) => top().getByLabelText(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Pre-workout', 'Post-workout'][i]).props.accessibilityState?.checked);
  const lost = async (go: () => Promise<unknown>) => { mockDb.lost = true; await go(); mockDb.lost = false; };
  const pick = (id: string) => press(top().getByTestId(`pick-${id}`));
  const of = (id: string) => places().filter((p: string) => p.split(' ')[2] === id);
  const title = (name: string) => !!top().queryByRole('header', { name });
  const openChanged = async () => { await open(); await press(mealRows()[1]); await type('Name', 'Chicken bowl'); };

  it('L1: lunch swapped to dinner, the answer lost, the plan read again: the page is still the Swap page of lunch', async () => {
    tuna();
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await press(top().getByLabelText('Dinner'));
    await lost(() => pick('tuna'));
    await wait(1000);
    show('L1', [all().slice(0, 12), places()]);
    expect([title('Swap lunch'), title('Add a meal')]).toEqual([true, false]);
  });

  it('L2: Remove lunch, the answer lost, the plan read again: the page says what is true and what to do next', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await lost(() => press(top().getByText('Remove lunch')));
    await wait(1000);
    show('L2', [all(), places()]);
    // Either it knows that lunch is gone, or the thing to try again is still there.
    expect(says(OFF) && !says('Remove lunch')).toBe(false);
  });

  it('L3: lunch swapped to dinner, answer and read lost, then Remove lunch on the same page: neither the old lunch nor the swapped one stays', async () => {
    tuna();
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await press(top().getByLabelText('Dinner'));
    const land = hold(PLAN);
    await pick('tuna');
    mockDb.fail[READ] = NO_SIGNAL();
    await lost(land);
    mockDb.fail = {};
    await press(top().getByText('Remove lunch'));
    await wait();
    show('L3', [here(), places()]);
    expect([here(), of('tuna')]).toEqual(['DayPlanBuilder', []]);
  });

  it('L4a: Add, no kind tapped, the answer lost; Back and Add at once while the plan is still read: tapped again it stands there once', async () => {
    tuna();
    await open();
    await addPage();
    const land = hold(PLAN);
    await pick('tuna');
    const read = hold(READ);
    await lost(land);
    expect([here(), says(OFF)]).toEqual(['MealPicker', true]);
    await back();
    const day = mealRows().length;
    await addPage();
    const first = kindIs();
    await read();
    const then = kindIs();
    await pick('tuna');
    await wait();
    show('L4a', { day, first, then, here: here(), places: places(), rows: mealRows().map((r) => r.props.accessibilityLabel) });
    expect(of('tuna')).toHaveLength(1);
  });

  it('L4b: a tunnel, with the app\'s own rules for reading again and reads of a second: the same', async () => {
    client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, gcTime: 600_000, refetchOnWindowFocus: false, retry: (n: number) => n < 2, retryDelay: (n: number) => Math.min(1000 * 2 ** n, 8000) }, mutations: { retry: false } } });
    tuna();
    await open();
    await addPage();
    const land = hold(PLAN);
    await pick('tuna');
    mockDb.fail[READ] = NO_SIGNAL(); // the tunnel: the plan has it, no answer and no read comes through
    await lost(land);
    await wait(1500);
    expect(says(OFF)).toBe(true);
    await back();
    const day = mealRows().length;
    await addPage();
    const first = kindIs();
    Object.defineProperty(mockDb.hold, READ, { configurable: true, enumerable: true, get: () => new Promise<void>((ok) => { setTimeout(ok, 1000); }) });
    mockDb.fail = {}; // out of it
    await wait(4000);
    const then = kindIs();
    await pick('tuna');
    await wait(3000);
    show('L4b', { day, first, then, here: here(), places: places(), rows: mealRows().map((r) => r.props.accessibilityLabel) });
    expect(of('tuna')).toHaveLength(1);
  });

  it('L4c: the same with a new meal: its page, the Add page, the day plan, Add again, tapped under "Your meals"', async () => {
    await open();
    await addPage();
    await newMeal();
    await numbers('Egg salad');
    const land = hold(PLAN);
    await press(saveButton());
    const read = hold(READ);
    await lost(land);
    expect(says(`${NOT_IN}Check your connection, then try again.`)).toBe(true);
    await back();
    await back();
    expect(here()).toBe('DayPlanBuilder');
    await addPage();
    const first = kindIs();
    await read();
    const then = kindIs();
    await pick('new1');
    await wait();
    show('L4c', { first, then, places: places() });
    expect(of('new1')).toHaveLength(1);
  });

  it('L4d: the same as L4a with the kind tapped by hand on both pages', async () => {
    tuna();
    await open();
    await addPage('Dinner');
    const land = hold(PLAN);
    await pick('tuna');
    const read = hold(READ);
    await lost(land);
    await back();
    await addPage('Dinner');
    await read();
    await pick('tuna');
    await wait();
    expect(of('tuna')).toHaveLength(1);
  });

  it('L5: Add, a pick whose answer is lost, then New meal on the same page instead: one dinner, as with a second pick', async () => {
    tuna();
    await open();
    await addPage('Dinner');
    await lost(() => pick('tuna'));
    await newMeal();
    await numbers('Egg salad');
    await save();
    show('L5', [here(), places()]);
    expect(places().filter((p: string) => / dinner#/.test(p))).toHaveLength(1);
  });

  it('L6: a name typed on the day plan, the answer lost, the plan read again with the name: the page does not say that it did not save', async () => {
    await open();
    await type('Day plan name', 'Leg day');
    await lost(back);
    await wait(1000);
    show('L6', [here(), all().filter((w) => /save|Leg/.test(w)), plan().name]);
    expect([here(), plan().name, says(OFF)]).toEqual(['DayPlanBuilder', 'Leg day', false]);
  });

  it('L7: "Only in" refused, then the other phone puts the meal back: asked again it goes in, once, and one meal is made', async () => {
    inThree();
    await openChanged();
    plan().slots[1].meal_template_id = 'oats';
    await save();
    await tap(ONLY);
    expect([says(NO_LONGER), mockDb.sent]).toEqual([true, []]);
    plan().slots[1].meal_template_id = 'bowl';
    await act(async () => { void client.invalidateQueries({ queryKey: ['daily-meal-plans'] }); });
    await wait();
    await save();
    await tap(ONLY);
    show('L7', [here(), sentKeys(), places()]);
    expect([here(), sentKeys(), of('new1').length, mockDb.meals.length]).toEqual(['DayPlanBuilder', [POST, PLAN], 1, 4]);
  });

  it('L8: "Only in" and the look gets no answer: the save goes on, says what is true, and is finished once', async () => {
    inThree();
    await openChanged();
    await save();
    mockDb.fail[READ] = NO_SIGNAL();
    await tap(ONLY);
    expect([here(), sentKeys(), says(`${NOT_IN}Check your connection, then try again.`)]).toEqual(['MealEditor', [POST], true]);
    mockDb.fail = {};
    await save();
    expect([here(), sentKeys(), of('new1').length, mockDb.meals.length]).toEqual(['DayPlanBuilder', [POST, PLAN], 1, 4]);
  });

  it('L9: "Only in" and the plan was archived on another phone a minute ago: what is made and said', async () => {
    inThree();
    await openChanged();
    plan().archived_at = '2026-12-25T08:59:00.000Z';
    await save();
    await tap(ONLY);
    show('L9', [here(), sentKeys(), mockDb.meals.length, words(top().getByTestId('meal-footer') as never)]);
    expect([sentKeys(), mockDb.meals.length]).toEqual([[], 3]);
  });

  it('L10: "In all" whose answer was lost, then "Only in" while another phone took the meal out: is "Nothing was changed." true', async () => {
    inThree();
    await openChanged();
    await save();
    await lost(() => tap('In all 3 plans'));
    plan().slots[1].meal_template_id = 'oats';
    await save();
    show('L10a', [alerts().length, buttons().map((b) => b.text)]);
    if (buttons().some((b) => b.text === ONLY)) await tap(ONLY);
    show('L10', [here(), says(NO_LONGER), mockDb.meals[1].name]);
    expect(says(NO_LONGER) && mockDb.meals[1].name !== 'Chicken rice bowl').toBe(false);
  });

  it('L11: the meal left the plan between the two saves of "Only in": Save meal again and again makes nothing more', async () => {
    inThree();
    await openChanged();
    await save();
    const land = hold(POST);
    await tap(ONLY);
    plan().slots.splice(1, 1);
    await land();
    await save();
    await save();
    show('L11', [here(), words(top().getByTestId('meal-footer') as never), sentKeys(), places()]);
    expect([sentKeys(), mockDb.meals.length, places().length]).toEqual([[POST], 4, 2]);
  });

  it('L12: Swap at the same kind, the answer lost, then Remove lunch on the same page: lunch is gone', async () => {
    tuna();
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await lost(() => pick('tuna'));
    await wait(1000);
    expect(title('Swap lunch')).toBe(true);
    await press(top().getByText('Remove lunch'));
    await wait();
    expect([here(), places().length, of('tuna')]).toEqual(['DayPlanBuilder', 2, []]);
  });

  it('L13: refused (a meal of the plan was archived): the page is free, says why, and Back leads to the day plan', async () => {
    await open();
    await addPage('Dinner');
    mockDb.fail[PLAN] = mockNo(400, 'x');
    await pick('oats');
    expect([here(), says('A meal in this plan was archived. Swap it, then try again.'), kindIs()]).toEqual(['MealPicker', true, ['dinner']]);
    await back();
    expect([here(), places().length]).toEqual(['DayPlanBuilder', 3]);
  });
});

/**
 * LO lens, round 1 of growth-project-mobile#1286. The plan took the meal and only the answer was lost. Kim goes Back and
 * taps "Add a meal" while the plan is still being read again, as it is on a slow connection. The second Add page opens with
 * Dinner on; the read lands under it, Dinner is taken now, and the page moves on to Pre-workout by itself. The same meal,
 * tapped there, then stands in the plan twice, and every client on it sees it twice.
 */
describe('LO r1 B1: the answer was lost, Back, Add a meal, the same meal: it stands in the plan once', () => {
  const OFF = 'That did not save. Check your connection, then try again.';
  const says = (line: string) => top().queryAllByText(line).length > 0;
  const kindIs = () => KINDS.filter((_, i) => top().getByLabelText(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Pre-workout', 'Post-workout'][i]).props.accessibilityState?.checked);
  const pick = (id: string) => press(top().getByTestId(`pick-${id}`));
  const tuna = () => places().filter((p: string) => p.split(' ')[2] === 'tuna').map((p: string) => p.split(' ')[1]);
  /** From now on each read of the plan takes this long. */
  const slow = (ms: number) => Object.defineProperty(mockDb.hold, READ, { configurable: true, enumerable: true, get: () => new Promise<void>((ok) => { setTimeout(ok, ms); }) });
  beforeEach(() => {
    // The app's own rules for reading again (services/queryClient.ts).
    client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, gcTime: 600_000, refetchOnWindowFocus: false, retry: (n: number) => n < 2, retryDelay: (n: number) => Math.min(1000 * 2 ** n, 8000) }, mutations: { retry: false } } });
    mockDb.meals.push(meal('tuna', 'Tuna salad', [300, 30, 10, 12]));
  });

  it.each([['no kind tapped', false], ['Dinner tapped by hand on both pages', true]])('a read of three seconds, %s', async (_, byHand) => {
    await open();
    await addPage(byHand ? 'Dinner' : undefined);
    slow(3000);
    mockDb.lost = true;
    await pick('tuna');
    await wait(3000);
    mockDb.lost = false;
    expect([here(), says(OFF), tuna()]).toEqual(['MealPicker', true, ['dinner#4']]);
    await back();
    expect([here(), mealRows().length]).toEqual(['DayPlanBuilder', 3]); // the plan as it was: Kim adds the meal again
    await addPage(byHand ? 'Dinner' : undefined);
    const first = kindIs();
    await wait(2500); // Kim looks for the meal in the list
    const then = kindIs();
    await pick('tuna');
    await wait(4000);
    expect({ here: here(), first, then, tuna: tuna() }).toEqual({ here: 'DayPlanBuilder', first: ['dinner'], then: ['dinner'], tuna: ['dinner#4'] });
  });

  it('a tunnel: no read comes through, and the signal is back a moment after the second Add page is open', async () => {
    await open();
    await addPage();
    const land = hold(PLAN);
    await pick('tuna');
    mockDb.fail[READ] = NO_SIGNAL();
    mockDb.lost = true;
    await land();
    mockDb.lost = false;
    expect([says(OFF), tuna()]).toEqual([true, ['dinner#4']]);
    await back();
    await addPage();
    const first = kindIs();
    mockDb.fail = {};
    slow(800);
    await wait(4000);
    const then = kindIs();
    await pick('tuna');
    await wait(2000);
    expect({ here: here(), first, then, tuna: tuna() }).toEqual({ here: 'DayPlanBuilder', first: ['dinner'], then: ['dinner'], tuna: ['dinner#4'] });
  });
});
