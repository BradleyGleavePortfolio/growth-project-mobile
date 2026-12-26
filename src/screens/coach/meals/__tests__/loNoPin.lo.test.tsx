/**
 * MEAL-FOODS-PLAN-M: a coach makes, opens and changes a meal from the day plan. The real Programs stack with the real day
 * plan, Add, Swap, meal, food, options and recipe pages; only the server, the phone's signal and an iPhone's swipe are made
 * up. The server keeps a plan's rows by its own rule (real-meal-plans.service.ts, updatePlan): a row stays while its kind and
 * order are sent again, a time that is not sent is cleared, and every meal must be the coach's own and live, or in the plan.
 */
jest.mock('../MealPickerScreen', () => jest.requireActual('../loNoPin'));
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
