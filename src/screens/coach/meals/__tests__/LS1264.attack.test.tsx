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

const inThree = () => {
  plan('p2').slots.push(row('t2', 'bowl', 'lunch', 1));
  mockDb.plans.push({ id: 'p3', coach_id: 'coach', name: 'Long run', notes: null, archived_at: null, slots: [row('u1', 'bowl', 'dinner', 0)] });
  Object.assign(mockDb.meals[1], { description: 'Weigh the rice cooked.', swap_template_ids: ['oats'], recipe_id: 'r1' });
};
const openChanged = async () => { await open(); await press(mealRows()[1]); await type('Name', 'Chicken bowl'); };
const buttons = () => alerts().at(-1)?.[2] as AlertButton[];
const tap = async (label: string) => { await act(async () => { buttons().find((b) => b.text === label)?.onPress?.(); }); await wait(); };
const ONLY = 'Only in Training day';

describe('LS part 2: only here', () => {
  it('A1: the meal was archived on another phone: after "Only in" the coach is back on the day plan', async () => {
    inThree();
    await openChanged();
    mockDb.meals[1].archived_at = '2026-12-25T08:59:00.000Z';
    await save();
    await tap(ONLY);
    expect(places()[1]).toBe('s2 lunch#1 new1 12:30');
    expect([here(), !!top().queryByText(/^This meal is not in your list/)]).toEqual(['DayPlanBuilder', false]);
  });

  it('A1b: the same, and the save of the plan fails: the page keeps everything and says so', async () => {
    inThree();
    await openChanged();
    mockDb.meals[1].archived_at = '2026-12-25T08:59:00.000Z';
    mockDb.fail[PLAN] = NO_SIGNAL();
    await save();
    await tap(ONLY);
    expect([here(), !!top().queryByText(`${NOT_IN}Check your connection, then try again.`), !!top().queryByTestId('meal-save')]).toEqual(['MealEditor', true, true]);
  });

  it('A2: lunch was swapped on another phone two minutes ago: "Only in" adds no second lunch', async () => {
    inThree();
    await openChanged();
    plan().slots[1].meal_template_id = 'oats';
    await save();
    await tap(ONLY);
    expect(places().filter((p: string) => / lunch#/.test(p))).toHaveLength(1);
  });

  it('A3: "In all" fails, then "Only in" makes the meal and the plan fails: the page says the meal is saved and not in the plan', async () => {
    inThree();
    await openChanged();
    mockDb.fail[BOWL] = mockNo(500, 'x');
    await save();
    await tap('In all 3 plans');
    expect(!!top().queryByText('That did not save. Try again in a moment.')).toBe(true);
    delete mockDb.fail[BOWL];
    mockDb.fail[PLAN] = NO_SIGNAL();
    await save();
    await tap(ONLY);
    expect(sentKeys()).toEqual([BOWL, POST, PLAN]);
    expect(!!top().queryByText(`${NOT_IN}Check your connection, then try again.`)).toBe(true);
  });

  it('A4: a food added over the food page is in the new meal, with the place still known; its numbers are those of the page', async () => {
    inThree();
    await open();
    await press(mealRows()[1]);
    await press(top().getByLabelText('Add a food'));
    await find('food', 'avocado');
    await press(top().getAllByLabelText(/ kcal$/)[0]);
    await press(top().getByTestId('quantity-log-food'));
    await press(top().getByTestId('foods-done'));
    expect(from()).toEqual({ planId: 'p1', kind: 'lunch', slotId: 's2' });
    const shown = words(top().getByTestId('meal-masthead') as never).find((w) => /kcal/.test(w));
    await save();
    await tap(ONLY);
    const made = mockDb.meals.at(-1) as Row;
    expect([`${made.calories_kcal} kcal · P ${made.protein_g} · C ${made.carbs_g} · F ${made.fats_g}`, made.items.length]).toEqual([shown, 5]);
    expect(['calories_kcal', 'protein_g', 'carbs_g', 'fats_g'].map((k) => made.items.reduce((t: number, f: Row) => t + f[k === 'calories_kcal' ? 'kcal' : k], 0))).toEqual([made.calories_kcal, made.protein_g, made.carbs_g, made.fats_g]);
    expect(mockDb.meals[1]).toMatchObject({ calories_kcal: 620, name: 'Chicken rice bowl' });
    expect(mockDb.meals[1].items).toHaveLength(4);
  });

  it('A5: foods without numbers: the new meal keeps the typed numbers and every food', async () => {
    inThree();
    Object.assign(mockDb.meals[1], { items: [{ name: 'Chicken', grams: 150 }, { name: 'Rice' }], calories_kcal: 611 });
    await openChanged();
    await save();
    await tap(ONLY);
    expect(mockDb.meals.at(-1)).toMatchObject({ calories_kcal: 611, protein_g: 56, carbs_g: 62, fats_g: 17, items: [{ name: 'Chicken', grams: 150 }, { name: 'Rice' }] });
  });

  it('A6: 20 meals with times, the bowl at three of them: the tapped one changes and no other row', async () => {
    inThree();
    plan().slots = Array.from({ length: 20 }, (_, n) => row(`x${n}`, n % 7 === 3 ? 'bowl' : 'oats', KINDS[n % 6], n, `${String(n).padStart(2, '0')}:15`));
    const before = places();
    await open();
    await press(mealRows()[10]);
    await type('Name', 'Chicken bowl');
    await save();
    await tap(ONLY);
    expect(places()).toEqual(before.map((p: string, i: number) => (i === 10 ? p.replace('bowl', 'new1') : p)));
  });

  it('A7: Cancel, more changes, then "Only in": the new meal has the last of them, options in their order', async () => {
    inThree();
    mockDb.meals.push(meal('soup', 'Soup', [100, 5, 10, 2]), meal('salad', 'Salad', [90, 3, 8, 4]));
    mockDb.meals[1].swap_template_ids = ['yogurt', 'gone', 'oats', 'soup'];
    await openChanged();
    await save();
    await tap('Cancel');
    await type('Name', 'Bowl three');
    await type('Your note, clients see it', 'New note');
    await save();
    await tap(ONLY);
    expect(mockDb.meals.at(-1)).toMatchObject({ name: 'Bowl three', description: 'New note', swap_template_ids: ['yogurt', 'oats', 'soup'], recipe_id: 'r1' });
  });

  it('A8: a plan name typed just before is the one in the question', async () => {
    inThree();
    await open();
    await type('Day plan name', 'Leg day');
    await press(mealRows()[1]);
    await type('Name', 'Chicken bowl');
    await save();
    expect(buttons().map((b) => b.text)).toEqual(['In all 3 plans', 'Only in Leg day', 'Cancel']);
  });

  it('A9: what is typed while the plans are read is in what is saved', async () => {
    inThree();
    const land = hold(PLANS);
    await openChanged();
    await press(saveButton());
    await type('Name', 'Chicken bowl, large');
    await land();
    await tap(ONLY);
    expect(mockDb.meals.at(-1)?.name).toBe('Chicken bowl, large');
  });

  it('A10: both answers of one question, tapped one after the other: one save', async () => {
    inThree();
    await openChanged();
    await save();
    const [all, only] = buttons();
    await act(async () => { only.onPress?.(); all.onPress?.(); only.onPress?.(); });
    await wait();
    expect(sentKeys()).toEqual([POST, PLAN]);
  });

  it('A11: only here, on the plan of today: what the client sees elsewhere stays; the row, its kind, order and time stay', async () => {
    inThree();
    const p2 = JSON.stringify([places('p2'), places('p3'), mockDb.meals[1]]);
    await openChanged();
    await save();
    await tap(ONLY);
    expect([JSON.stringify([places('p2'), places('p3'), mockDb.meals[1]]), places()[1]]).toEqual([p2, 's2 lunch#1 new1 12:30']);
    expect(daySum()).toBe('1,260');
  });
});

describe('LS part 1: the Add and the Swap page while a save runs', () => {
  it('B1: Back while a picked meal is being saved: the day plan stays open when the save lands', async () => {
    await open();
    await addPage('Dinner');
    const land = hold(PLAN);
    await press(top().getByTestId('pick-yogurt'));
    await back();
    await land();
    expect(here()).toBe('DayPlanBuilder');
  });

  it('B2: Back while a picked meal is being saved, then a meal opened: the page of that meal stays open', async () => {
    await open();
    await addPage('Dinner');
    const land = hold(PLAN);
    await press(top().getByTestId('pick-yogurt'));
    await back();
    if (here() === 'DayPlanBuilder') await press(mealRows()[1]);
    await land();
    expect(['MealEditor', 'MealPicker', 'DayPlanBuilder']).toContain(here());
    expect(stack()).toEqual(['DayPlanBuilder', 'MealEditor']);
  });

  it('B3: Back while a picked meal is being saved and the save fails: the coach is told', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    const land = hold(PLAN);
    await press(top().getByTestId('pick-yogurt'));
    await back();
    mockDb.fail[PLAN] = NO_SIGNAL();
    await land();
    expect(!!top().queryByText(/did not save/)).toBe(true);
  });

  it('B4: two swaps, the second begun while the first is on its way: both stand', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    const first = hold(PLAN);
    await press(top().getByTestId('pick-yogurt'));
    await back();
    const at = here();
    if (at === 'DayPlanBuilder') { await press(top().getByLabelText('Swap breakfast')); await press(top().getByTestId('pick-bowl')); }
    await first();
    await wait();
    expect(places().map((p: string) => p.split(' ')[2])).toEqual(at === 'DayPlanBuilder' ? ['bowl', 'yogurt', 'yogurt'] : ['oats', 'yogurt', 'yogurt']);
  });

  it('B5: a new meal from Swap whose kind was changed takes the place, at the new kind; nothing else moves', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await press(top().getByLabelText('Snack'));
    await newMeal();
    await numbers('Tuna salad');
    await save();
    expect(places()).toEqual(['s1 breakfast#0 oats 07:30', 'row2 snack#1 new1', 's3 snack#3 yogurt']);
  });

  it('B6: "1,200" typed in the calories of a new meal from the plan is twelve hundred', async () => {
    await open();
    await addPage('Dinner');
    await newMeal();
    await numbers('Big dinner', ['1,200', '80', '100', '40']);
    await save();
    expect(mockDb.meals.at(-1)?.calories_kcal).toBe(1200);
    expect(daySum()).toBe('2,460');
  });

  it('B7: the food limits stay on the meal page and the food page when a meal is opened, a food swapped, and after a failed save', async () => {
    mockDb.on = { p1: ['c1'] };
    mockDb.clients = [client1('c1', 'Maya Chen', ['nuts', 'dairy'])];
    await open();
    await press(mealRows()[1]);
    const line1 = said('food-limits');
    expect(line1.join(' ')).toMatch(/Maya/);
    await press(top().getByTestId('meal-food-0'));
    await press(top().getByText('Swap for another food'));
    expect([here(), said('food-limits')]).toEqual(['MealFoods', line1]);
    await find('food', 'avocado');
    await press(top().getAllByLabelText(/ kcal$/)[0]);
    await press(top().getByTestId('quantity-log-food'));
    await wait();
    mockDb.fail[BOWL] = NO_SIGNAL();
    await save();
    expect([here(), said('food-limits')]).toEqual(['MealEditor', line1]);
  });
});

describe('LS: the plan took it, only the answer was lost, and the coach leaves the page', () => {
  it('C1: Add page: Back to the day plan shows what stands in the plan', async () => {
    await open();
    await addPage('Dinner');
    mockDb.lost = true;
    await press(top().getByTestId('pick-yogurt'));
    mockDb.lost = false;
    await back();
    await wait(1000);
    expect(places()).toHaveLength(4);
    expect(mealRows()).toHaveLength(4);
  });

  it('C1b: Add page: Back, and the same meal added once more stands there once', async () => {
    await open();
    await addPage('Dinner');
    mockDb.lost = true;
    await press(top().getByTestId('pick-yogurt'));
    mockDb.lost = false;
    await back();
    await addPage('Dinner');
    await press(top().getByTestId('pick-yogurt'));
    expect(places().filter((p: string) => / dinner#/.test(p))).toHaveLength(1);
  });

  it('C2: new meal: Back to the Add page, and the meal tapped there under "Your meals" stands in the plan once', async () => {
    await open();
    await addPage('Dinner');
    await newMeal();
    await numbers('Tuna salad');
    mockDb.lost = true;
    await save();
    mockDb.lost = false;
    expect(!!top().queryByText(`${NOT_IN}Check your connection, then try again.`)).toBe(true);
    await back();
    expect(here()).toBe('MealPicker');
    await press(top().getByTestId('pick-new1'));
    expect(places().filter((p: string) => /new1/.test(p))).toHaveLength(1);
  });

  it('C3: only here: Back, the row opened, changed and "Only in" once more: one lunch', async () => {
    inThree();
    await openChanged();
    mockDb.lost = true;
    await save();
    // The meal is made with its answer; only the plan's answer is lost (mockDb.lost touches PATCH alone).
    await tap(ONLY);
    mockDb.lost = false;
    await back();
    expect(here()).toBe('DayPlanBuilder');
    await press(mealRows()[1]);
    await type('Name', 'Bowl again');
    await save();
    if (alerts().length > 1) await tap(ONLY);
    expect(places().filter((p: string) => / lunch#/.test(p))).toHaveLength(1);
  });
});

describe('LS part 2: more', () => {
  it('D1: after "Only in" a tap on the row opens the new meal, and its next change asks nothing', async () => {
    inThree();
    await openChanged();
    await save();
    await tap(ONLY);
    await press(mealRows()[1]);
    expect([here(), top().getByLabelText('Name').props.value, from()]).toEqual(['MealEditor', 'Chicken bowl', { planId: 'p1', kind: 'lunch', slotId: 's2' }]);
    await type('Name', 'Chicken bowl two');
    await save();
    expect([here(), alerts().length, mockDb.meals.length, mockDb.meals.at(-1)?.name]).toEqual(['DayPlanBuilder', 1, 4, 'Chicken bowl two']);
  });

  it('D2: no signal at the first request of "Only in": nothing is made, it is said, and the page keeps all', async () => {
    inThree();
    await openChanged();
    await save();
    mockDb.fail[MEALS] = NO_SIGNAL();
    await tap(ONLY);
    expect([here(), mockDb.sent, !!top().queryByText('That did not save. Check your connection, then try again.'), top().getByLabelText('Name').props.value]).toEqual(['MealEditor', [], true, 'Chicken bowl']);
  });

  it('D3: a note, an option and the recipe changed between the two saves are in the same new meal', async () => {
    inThree();
    await openChanged();
    await save();
    mockDb.fail[PLAN] = NO_SIGNAL();
    await tap(ONLY);
    mockDb.fail = {};
    await press(top().getByLabelText('More for Oats and berries'));
    await press(top().getByLabelText('Remove Oats and berries'));
    await press(top().getByLabelText('Remove link'));
    await save();
    expect([here(), mockDb.meals.length, mockDb.meals.at(-1), places()[1]]).toMatchObject(['DayPlanBuilder', 4, { id: 'new1', swap_template_ids: [], recipe_id: null, calories_kcal: 620 }, 's2 lunch#1 new1 12:30']);
    expect(mockDb.meals.at(-1)?.items).toHaveLength(4);
  });
});
