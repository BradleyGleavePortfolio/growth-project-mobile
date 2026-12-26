/**
 * MEAL-FOODS-PLAN-M: a coach makes, opens and changes a meal from the day plan. The real Programs stack with the real day
 * plan, Add, Swap, meal, food, options and recipe pages; only the server, the phone's signal and an iPhone's swipe are made
 * up. The server keeps a plan's rows by its own rule (real-meal-plans.service.ts, updatePlan): a row stays while its kind and
 * order are sent again, a time that is not sent is cleared, and every meal must be the coach's own and live, or in the plan.
 */
import React from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { mealLine } from '../../../../utils/log/mealFoods';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';

type Row = Record<string, any>;
const mockDb = { meals: [] as Row[], plans: [] as Row[], clients: [] as Row[], recipes: [] as Row[], on: {} as Record<string, string[]>, sent: [] as { key: string; body: Row }[],
  asked: [] as string[], fail: {} as Record<string, unknown>, hold: {} as Record<string, Promise<void>>, foods: [] as Row[], news: 0, lost: false, late: false, pending: [] as (() => Promise<unknown>)[] };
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
  default: { get: (u: string) => mockRoute('GET', u), post: (u: string, b: Row) => mockRoute('POST', u, b), patch: (u: string, b: Row) => mockDb.late ? (mockDb.pending.push(() => mockRoute('PATCH', u, b)), Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true }))) : mockRoute('PATCH', u, b).then((answer) => { if (mockDb.lost) throw Object.assign(new Error('Network Error'), { isAxiosError: true }); return answer; }), delete: (u: string) => mockRoute('DELETE', u) } }));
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
const KINDS = ['breakfast', 'lunch', 'dinner', 'snack', 'preworkout', 'postworkout'];

const PLAN = 'PATCH /coach/daily-meal-plans/p1';
const READ = 'GET /coach/daily-meal-plans/p1';
const NO_SIGNAL = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const NOT_IN = 'The meal is saved, but it is not in the day plan yet. ';

const nav = createNavigationContainerRef<ParamListBase>();
let client: QueryClient;
const wait = async (ms = 500) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = async (node: unknown) => { await act(async () => { await fireEvent.press(node as never); }); await wait(300); };
const type = (label: string, text: string) => act(async () => { await fireEvent.changeText(top().getByLabelText(label), text); });
const here = () => nav.getCurrentRoute()?.name;
/** The page in front and nothing under it: the stack keeps those drawn. */
const top = () => { const key = nav.getCurrentRoute()?.key; return within((screen.root as any).queryAll((n: any) => n.props?.screenId === key)[0]); };
const saveButton = () => top().getByTestId('meal-save');
const plan = (id = 'p1') => mockDb.plans.find((p) => p.id === id) as Row;
/** Every place of the plan as "row, kind#order, meal, time". */
const places = (id = 'p1') => plan(id).slots.map((s: Row) => [s.id, `${s.slot_label}#${s.order}`, s.meal_template_id, s.time_of_day].filter(Boolean).join(' '));
const mealRows = () => top().queryAllByTestId(/^plan-meal-\d+$/);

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
const addPage = async (kind?: string) => { await press(top().getByTestId('plan-add')); if (kind) await press(top().getByLabelText(kind)); };
const newMeal = async () => { await press(top().getByText('New meal')); expect(here()).toBe('MealEditor'); };
const numbers = async (name: string, values = ['300', '20', '30', '10']) => {
  await type('Name', name);
  for (const [i, label] of ['Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)'].entries()) await type(label, values[i]);
};
const hold = (key: string) => { let land = () => {}; mockDb.hold[key] = new Promise<void>((ok) => { land = ok; }); return async () => { delete mockDb.hold[key]; await act(async () => land()); await wait(); }; };

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-25T09:00:00Z') });
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  Object.assign(mockDb, { fail: {}, hold: {}, lost: false, late: false, pending: [], sent: [], asked: [], news: 0, on: {}, clients: [], foods: [CHICKEN, RICE, AVOCADO, BROCCOLI, BAR, SKIN],
    recipes: [{ id: 'r1', title: 'Rice bowl', servings: 1, calories: 900, protein: 1, carbs: 1, fat: 1, is_public: true, created_by_id: 'coach', allergens: [], allergens_declared: true }] });
  mockDb.meals = [meal('oats', 'Oats and berries', [420, 24, 62, 9]), meal('bowl', 'Chicken rice bowl', [620, 56, 62, 17], FOUR()), meal('yogurt', 'Greek yogurt', [220, 20, 18, 6]), meal('salad', 'Tuna salad', [350, 30, 12, 14])];
  mockDb.plans = [
    { id: 'p1', coach_id: 'coach', name: 'Training day', notes: null, archived_at: null, slots: [row('s1', 'oats', 'breakfast', 0, '07:30'), row('s2', 'bowl', 'lunch', 1, '12:30'), row('s3', 'yogurt', 'snack', 3)] },
    { id: 'p2', coach_id: 'coach', name: 'Rest day', notes: null, archived_at: null, slots: [row('t1', 'yogurt', 'snack', 0)] },
  ];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

/** LS lens, round 2 of growth-project-mobile#1286: a second phone changes the plan between every two presses. */
const LABELS = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Pre-workout', 'Post-workout'];
const kindIs = () => KINDS.filter((_, i) => top().getByLabelText(LABELS[i]).props.accessibilityState?.checked).join();
const lost = async (go: () => Promise<unknown>) => { mockDb.lost = true; await go(); mockDb.lost = false; };
const pick = (id: string) => press(top().getByTestId(`pick-${id}`));
const says = (words: string) => top().queryAllByText(words).length > 0;
const stack = () => nav.getRootState().routes.map((r) => r.name).slice(1);
const snap = (): Row[] => plan().slots.map((s: Row) => ({ ...s }));
const show = (rows: Row[]) => rows.map((s) => [s.id, `${s.slot_label}#${s.order}`, s.meal_template_id, s.time_of_day].filter(Boolean).join(' ')).sort();
const again = async () => { await act(async () => { void client.invalidateQueries({ queryKey: ['daily-meal-plans'] }); }); await wait(); };
const topOrder = () => Math.max(-1, ...plan().slots.map((s: Row) => s.order)) + 1;
let born = 0;
const b = {
  addDinner: () => { plan().slots.push(row(`b${++born}`, 'bowl', 'dinner', topOrder())); },
  addSame: () => { plan().slots.push(row(`b${++born}`, 'salad', 'dinner', topOrder())); },
  addPre: () => { plan().slots.push(row(`b${++born}`, 'oats', 'preworkout', topOrder())); },
  swapBreakfast: () => { const s = plan().slots.find((x: Row) => x.id === 's1'); if (s) s.meal_template_id = 'yogurt'; },
  removeSnack: () => { plan().slots = plan().slots.filter((x: Row) => x.id !== 's3'); },
  rename: () => { plan().name = `Day ${++born}`; },
  swapLunch: () => { const s = plan().slots.find((x: Row) => x.id === 's2'); if (s) s.meal_template_id = 'oats'; },
  moveLunch: () => { const s = plan().slots.find((x: Row) => x.id === 's2'); if (s) { s.id = `b${++born}`; s.slot_label = 'postworkout'; s.time_of_day = null; } },
  removeLunch: () => { plan().slots = plan().slots.filter((x: Row) => x.id !== 's2'); },
};
type Act = keyof typeof b;
const other = async (what: Act, read = true) => { b[what](); if (read) await again(); };

type Way = 'lands' | 'lost' | 'refused' | 'lost, Back';
const WAYS: Way[] = ['lands', 'lost', 'refused', 'lost, Back'];

describe('Add: the other phone acts before every press', () => {
  const ORDER: Act[] = ['addPre', 'swapBreakfast', 'removeSnack', 'rename', 'removeLunch', 'addDinner'];
  const turns = ORDER.map((_, i) => i);
  it.each(WAYS.flatMap((way) => turns.map((turn): [Way, number] => [way, turn])))('A %s, turn %i', async (way, turn) => {
    let at = turn;
    const next = async (read = true) => other(ORDER[at++ % ORDER.length], read);
    await open();
    await next();
    await addPage();
    const opened = kindIs();
    await next();
    const stood = kindIs();
    let mineBefore: string | undefined;
    if (way !== 'lands') {
      if (way === 'refused') { mockDb.fail[PLAN] = NO_SIGNAL(); await pick('salad'); mockDb.fail = {}; } else {
        const land = hold(PLAN);
        await pick('salad');
        if (way === 'lost, Back') mockDb.fail[READ] = NO_SIGNAL();
        await lost(land);
      }
      mineBefore = plan().slots.find((s: Row) => s.meal_template_id === 'salad')?.id;
      expect(says('That did not save. Check your connection, then try again.')).toBe(true);
      if (way === 'lost, Back') {
        await back();
        await next(false);
        mockDb.fail = {};
        await addPage();
        await wait(1000);
      } else await next();
    }
    const last = kindIs();
    const rest = snap().filter((s) => s.id !== mineBefore);
    await pick('salad');
    const mine = snap().filter((s) => s.meal_template_id === 'salad');
    expect({ stood, last, mine: mine.map((s) => s.slot_label), rest: show(snap().filter((s) => s.meal_template_id !== 'salad')), stack: stack() })
      .toEqual({ stood: opened, last: opened, mine: [last], rest: show(rest), stack: ['DayPlanBuilder'] });
  });
});

describe('Swap and Remove lunch: the other phone acts on the page, after a failed save, and after Back', () => {
  const ACTS: Act[] = ['addDinner', 'addSame', 'swapBreakfast', 'removeSnack', 'rename', 'swapLunch', 'moveLunch', 'removeLunch'];
  it.each(WAYS.flatMap((way) => ACTS.map((what): [Way, Act] => [way, what])))('S %s, %s', async (way, what) => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    if (way === 'lands') await other(what);
    else {
      if (way === 'refused') { mockDb.fail[PLAN] = NO_SIGNAL(); await pick('salad'); mockDb.fail = {}; } else {
        const land = hold(PLAN);
        await pick('salad');
        if (way === 'lost, Back') mockDb.fail[READ] = NO_SIGNAL();
        await lost(land);
      }
      if (way === 'lost, Back') { await back(); b[what](); mockDb.fail = {}; await press(top().getByLabelText('Swap lunch')); await wait(1000); } else await other(what);
    }
    const last = kindIs();
    const rest = snap().filter((s) => s.id !== 's2');
    await pick('salad');
    const left = snap().filter((s) => !rest.some((r) => r.id === s.id));
    expect({ last, mine: left.map((s) => `${s.slot_label} ${s.meal_template_id}`), rest: show(snap().filter((s) => rest.some((r) => r.id === s.id))), stack: stack() })
      .toEqual({ last: 'lunch', mine: ['lunch salad'], rest: show(rest), stack: ['DayPlanBuilder'] });
  });

  const REMOVE = ['lands', 'lost', 'a swap to dinner refused', 'a swap to dinner refused, Back', 'a swap to dinner lost, Back'] as const;
  it.each(REMOVE.flatMap((way) => ACTS.map((what): [typeof REMOVE[number], Act] => [way, what])))('R %s, %s', async (way, what) => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    const remove = () => press(top().getByText('Remove lunch'));
    let mine: string | undefined;
    if (way === 'lands') await other(what, false);
    else if (way === 'lost') { await lost(remove); await other(what); } else {
      await press(top().getByLabelText('Dinner'));
      if (way === 'a swap to dinner lost, Back') { const land = hold(PLAN); await pick('salad'); mockDb.fail[READ] = NO_SIGNAL(); await lost(land); } else { mockDb.fail[PLAN] = NO_SIGNAL(); await pick('salad'); mockDb.fail = {}; }
      mine = plan().slots.find((s: Row) => s.meal_template_id === 'salad')?.id;
      if (way !== 'a swap to dinner refused') { await back(); await press(top().getByLabelText('Swap lunch')); }
      b[what]();
      mockDb.fail = {};
    }
    const rest = snap().filter((s) => s.id !== 's2' && s.id !== mine);
    await remove();
    expect({ rows: show(snap()), stack: stack() }).toEqual({ rows: show(rest), stack: ['DayPlanBuilder'] });
  });
});

describe('single ways', () => {
  const swapToDinner = async () => { await press(top().getByLabelText('Swap lunch')); await press(top().getByLabelText('Dinner')); };
  const mine = () => snap().filter((s) => s.meal_template_id === 'salad').map((s) => `${s.slot_label}#${s.order}`);
  const oneMoment = async () => {
    const both = [top().getByText('New meal'), top().getByTestId('pick-salad')];
    await act(async () => { await Promise.all(both.map((node) => fireEvent.press(node as never))); });
    await wait();
  };

  it('P1: "New meal" and a row in one moment, and the new meal is saved while the save of the row still runs: the coach is back on the day plan when all is done', async () => {
    await open();
    await addPage();
    const land = hold(PLAN);
    await oneMoment();
    await numbers('Soup');
    delete mockDb.hold[PLAN];
    await press(saveButton());
    await wait(1000);
    const during = stack();
    await land();
    await wait(1000);
    expect({ during, after: stack(), meals: snap().map((s) => s.meal_template_id).sort() }).toEqual({ during: ['DayPlanBuilder'], after: ['DayPlanBuilder'], meals: expect.arrayContaining(['new1', 'salad']) });
  });

  it('P1b: the same; is there a way out by Back, and by Save meal once more', async () => {
    await open();
    await addPage();
    const land = hold(PLAN);
    await oneMoment();
    await numbers('Soup');
    delete mockDb.hold[PLAN];
    await press(saveButton());
    await wait(1000);
    await land();
    await wait(1000);
    const before = stack();
    if (before.length > 1) { await press(saveButton()); await wait(1000); }
    expect({ after: stack(), soups: snap().filter((s) => s.meal_template_id === 'new1').length }).toEqual({ after: ['DayPlanBuilder'], soups: 1 });
  });

  it('P2: the food page over the meal page over the Add page: the save of the row takes the Add page out and no other', async () => {
    await open();
    await addPage();
    const land = hold(PLAN);
    await oneMoment();
    await press(top().getByLabelText('Add a food'));
    await land();
    const then = stack();
    await back();
    const one = stack();
    await back();
    expect([then, one, stack(), mine().length]).toEqual([['DayPlanBuilder', 'MealEditor', 'MealFoods'], ['DayPlanBuilder', 'MealEditor'], ['DayPlanBuilder'], 1]);
  });

  it('P2b: the save of the row fails under the meal page: Back leads to the Add page, which says so and is free', async () => {
    await open();
    await addPage();
    mockDb.fail[PLAN] = NO_SIGNAL();
    await oneMoment();
    mockDb.fail = {};
    const over = stack();
    await back();
    const told = says('That did not save. Check your connection, then try again.');
    await pick('salad');
    expect([over, told, stack(), mine()]).toEqual([['DayPlanBuilder', 'MealPicker', 'MealEditor'], true, ['DayPlanBuilder'], ['dinner#4']]);
  });

  it('P3: another kind is tapped while the save runs and its answer is lost: the next pick moves the one meal there', async () => {
    await open();
    await addPage();
    const land = hold(PLAN);
    await pick('salad');
    await press(top().getByLabelText('Snack'));
    await lost(land);
    const on = kindIs();
    await pick('salad');
    expect([on, mine().map((x) => x.split('#')[0]), stack()]).toEqual(['snack', ['snack'], ['DayPlanBuilder']]);
  });

  it('P4: Snack picked by hand, answer and read lost, Back, the signal is back, Add a meal and the same meal with no kind tapped: once', async () => {
    await open();
    await addPage('Snack');
    const land = hold(PLAN);
    await pick('salad');
    mockDb.fail[READ] = NO_SIGNAL();
    await lost(land);
    await back();
    const shown = mealRows().length;
    mockDb.fail = {};
    await addPage();
    await wait(1000);
    const on = kindIs();
    await pick('salad');
    expect({ shown, on, mine: mine() }).toEqual({ shown: 3, on: 'dinner', mine: [expect.any(String)] });
  });

  it('P5: the first save comes to the server only after the second one landed: once, also with Back between', async () => {
    await open();
    await addPage();
    mockDb.late = true;
    await pick('salad');
    mockDb.late = false;
    await back();
    await addPage();
    await pick('salad');
    const second = mine();
    await act(async () => { await mockDb.pending[0](); });
    expect([mockDb.pending.length, second, mine(), stack()]).toEqual([1, ['dinner#4'], ['dinner#4'], ['DayPlanBuilder']]);
  });

  it('P6: a tap on Lunch, which is on already, on the Swap page: the pick keeps the row and its time', async () => {
    await open();
    await press(top().getByLabelText('Swap lunch'));
    await press(top().getByLabelText('Lunch'));
    await pick('salad');
    expect(show(snap())).toEqual(['s1 breakfast#0 oats 07:30', 's2 lunch#1 salad 12:30', 's3 snack#3 yogurt']);
  });

  it('P8: the plan shows the meal at dinner after the lost answer; the same meal at another kind on purpose: dinner stays', async () => {
    await open();
    await addPage();
    await lost(() => pick('salad'));
    await back();
    const shown = mealRows().length;
    await addPage('Post-workout');
    await pick('salad');
    expect([shown, mine().map((x) => x.split('#')[0]).sort()]).toEqual([4, ['dinner', 'postworkout']]);
  });

  it('P9: a swap to dinner refused, then the same meal added at dinner by "Add a meal", then Remove lunch: dinner stays', async () => {
    await open();
    await swapToDinner();
    mockDb.fail[PLAN] = NO_SIGNAL();
    await pick('salad');
    mockDb.fail = {};
    await back();
    await addPage('Dinner');
    await pick('salad');
    await press(top().getByLabelText('Swap lunch'));
    await press(top().getByText('Remove lunch'));
    expect(show(snap()).map((x) => x.split(' ').slice(1, 3).join(' '))).toEqual(expect.arrayContaining(['breakfast#0 oats', 'snack#3 yogurt', 'dinner#4 salad']));
    expect(snap()).toHaveLength(3);
  });

  it('P11: the same, and the answer of the added meal is lost: Remove lunch leaves it', async () => {
    await open();
    await swapToDinner();
    mockDb.fail[PLAN] = NO_SIGNAL();
    await pick('salad');
    mockDb.fail = {};
    await back();
    await addPage('Dinner');
    await lost(() => pick('salad'));
    await back();
    await press(top().getByLabelText('Swap lunch'));
    await press(top().getByText('Remove lunch'));
    expect([mine(), snap().length]).toEqual([['dinner#4'], 3]);
  });

  it('P10 (probe): the swap to dinner was refused and the other phone made the very same swap: Remove lunch on this page leaves the row of the other phone', async () => {
    await open();
    await swapToDinner();
    mockDb.fail[PLAN] = NO_SIGNAL();
    await pick('salad');
    mockDb.fail = {};
    const s = plan().slots.find((x: Row) => x.id === 's2');
    Object.assign(s, { id: 'bx', slot_label: 'dinner', meal_template_id: 'salad', time_of_day: null });
    await again();
    await press(top().getByText('Remove lunch'));
    expect(show(snap())).toContain('bx dinner#1 salad');
  });

  it('P12: a new day plan just made, "Add a meal" before it was read: the page stands on breakfast and stays there when it is read', async () => {
    const read = hold(READ);
    plan().slots = [];
    await open([{ name: 'MealPicker', params: { planId: 'p1' } }]);
    const first = kindIs();
    await read();
    const then = kindIs();
    await pick('salad');
    expect([first, then, mine()]).toEqual(['breakfast', 'breakfast', ['breakfast#0']]);
  });

  it('P13: two saves one after the other, each opened at once: after each the page under it is the day plan, and Back leaves the day plan', async () => {
    await open();
    for (const id of ['salad', 'oats']) { await addPage(); await pick(id); expect(stack()).toEqual(['DayPlanBuilder']); }
    await back();
    expect([stack(), snap().slice(3).map((s) => `${s.slot_label} ${s.meal_template_id}`)]).toEqual([[], ['dinner salad', 'preworkout oats']]);
  });
});
