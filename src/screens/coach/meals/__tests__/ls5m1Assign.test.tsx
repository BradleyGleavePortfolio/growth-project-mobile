/** MEALBUILD: Programs > Meal plans, Meals, the meal editor, the day-plan builder and Assign, real hooks against a fake of backend main's routes. */
import React from 'react';
import { Alert } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

type Row = Record<string, any>;
const mockDb = { meals: [] as Row[], plans: [] as Row[], assignments: [] as Row[], clients: [] as Row[], foods: [] as Row[], fail: {} as Record<string, unknown>, log: [] as string[] };
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), setParams: jest.fn(), popTo: jest.fn(), dispatch: jest.fn() };
let mockFlag = true;
let mockFood = false;
let mockGuard: ((e: { data: { action: unknown } }) => void) | undefined;
let mockPick = new Date();

/** Backend main's coach meal routes: own rows only, archived rows hidden, DTO limits enforced; a plan keeps the archived meals it has (MEALBUILD-BE). */
function mockRoute(method: string, url: string, body: Row = {}): Promise<{ data: unknown }> {
  const key = `${method} ${url}`; mockDb.log.push(key);
  if (key in mockDb.fail) return mockDb.fail[key] === 'hang' ? new Promise(() => {}) : Promise.reject(mockDb.fail[key]);
  if (url.startsWith('/foods/')) return Promise.resolve({ data: { results: mockDb.foods.filter((f) => f.name.toLowerCase().includes(new URLSearchParams(url.split('?')[1]).get('q'))) } });
  const [, , kind, id, sub] = url.split('/');
  const live = (rows: Row[]) => rows.filter((r) => !r.archived_at);
  const meal = live(mockDb.meals).find((m) => m.id === id);
  const bad = ['calories_kcal', 'protein_g', 'carbs_g', 'fats_g'].some((k, i) => body[k] > [2000, 300, 400, 200][i]);
  const plan = (p: Row) => ({ ...p, slots: p.slots.map((s: Row) => ({ ...s, meal_template: mockDb.meals.find((m) => m.id === s.meal_template_id) })) });
  const no = (status: number, message: string) => Promise.reject({ response: { status, data: { message } } });
  const p = live(mockDb.plans).find((x) => x.id === id);
  const deadMeal = (body.slots ?? []).some((x: Row) => ![...live(mockDb.meals), ...(p?.slots ?? []).map((y: Row) => ({ id: y.meal_template_id }))].some((m) => m.id === x.meal_template_id));
  if (body.slots) body = { ...body, slots: body.slots.map((x: Row, i: number) => ({ id: `n${i}`, ...x })) };
  let data: unknown;
  if (kind === 'meal-plan') data = { assignments: mockDb.assignments.filter((a) => a.client_id === 'c1' && a.starts_on.slice(0, 10) <= toIsoDate(new Date()) // Maya's /me/meal-plan/today: every covering
    && (!a.ends_on || a.ends_on.slice(0, 10) >= toIsoDate(new Date()))).sort((a, b) => b.starts_on.localeCompare(a.starts_on)).map((a) => ({ ...a, daily_meal_plan: plan(mockDb.plans.find((x) => x.id === a.daily_meal_plan_id) as Row) })) };
  else if (kind === 'clients') data = { calories_kcal: 2100, protein_g: 160, carbs_g: 220, fats_g: 70 };
  else if (kind === 'meal-templates') {
    if (method === 'GET') data = live(mockDb.meals);
    else if (bad) return no(400, 'Bad Request');
    else if (method === 'POST') mockDb.meals.push((data = { id: `m${mockDb.meals.length + 1}`, archived_at: null, ...body }) as Row);
    else if (!meal) return no(404, 'Meal template not found');
    else data = Object.assign(meal, method === 'DELETE' ? { archived_at: '2026-10-16T00:00:00.000Z' } : body);
  } else if (sub === 'assignments' && method === 'GET') data = mockDb.assignments.filter((a) => a.daily_meal_plan_id === id);
  else if (id && !p) return no(404, 'Daily meal plan not found');
  else if (sub === 'assignments') {
    if (!mockDb.clients.some((c) => c.id === body.client_id)) return no(404, 'Client not found');
    mockDb.assignments.push((data = { id: `a${mockDb.assignments.length}`, daily_meal_plan_id: id, ends_on: null, ...body }) as Row);
  } else if (method === 'GET') data = p ? plan(p) : live(mockDb.plans).map(plan);
  else if (deadMeal) return no(400, 'Meal template(s) not owned by coach');
  else if (method === 'POST') mockDb.plans.push((data = { id: `p${mockDb.plans.length + 1}`, coach_id: 'coach', notes: null, archived_at: null, ...body }) as Row);
  else data = plan(Object.assign(p as Row, body));
  return Promise.resolve({ data });
}
jest.mock('../../../../services/api', () => ({ __esModule: true, coachApi: { getClients: () => Promise.resolve({ data: mockDb.clients }) },
  foodApi: { search: (q: string, n: number) => mockRoute('GET', `/foods/search?q=${encodeURIComponent(q)}&limit=${n}`) }, default: { get: (u: string) => mockRoute('GET', u),
  post: (u: string, b: Row) => mockRoute('POST', u, b), patch: (u: string, b: Row) => mockRoute('PATCH', u, b), delete: (u: string) => mockRoute('DELETE', u) } }));
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: Object.defineProperties({ ...actual.featureFlags }, { mealPlansV2: { get: () => mockFlag }, foodPlanChecklist: { get: () => mockFood } }) };
});
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: require('../../../../constants/colors').default,
  tokens: require('../../../../theme/tokens').default, semanticColors: require('../../../../theme/tokens').lightTokens }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({}), useFocusEffect: jest.fn(), usePreventRemove: (on: boolean, cb: typeof mockGuard) => { mockGuard = on ? cb : undefined; } }));
jest.mock('../../../../components/mealplan/LogPlannedMealButton', () => ({ __esModule: true, default: () => null, plannedMealFromSlot: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual('react-native-safe-area-context'), SafeAreaView: require('react-native').View }));
jest.mock('../../../../components/coach/ai-entry/useAiEntryStatus', () => ({ useAiEntryStatus: () => ({ visible: false }) }));
jest.mock('../../../../hooks/usePrograms', () => ({
  ...jest.requireActual('../../../../hooks/usePrograms'),
  useProgramList: () => ({ data: { pages: [{ items: [], goal_tags: [] }] }, isLoading: false, isRefetching: false, error: null, refetch: jest.fn() }),
  useSavedWorkouts: () => ({ data: { pages: [{ items: [] }] }, isLoading: false, isRefetching: false, error: null, refetch: jest.fn() }),
}));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: ({ testID, onChange }: Row) =>
  require('react').createElement(require('react-native').Pressable, { testID, onPress: () => onChange({ type: 'set' }, mockPick) }) }));

import ProgramsLibraryScreen from '../../programs/ProgramsLibraryScreen';
import MealEditor from '../../CoachMealTemplatesScreen';
import DayPlanBuilder from '../DayPlanBuilderScreen';
import MealPicker from '../MealPickerScreen';
import MealPlanAssign from '../MealPlanAssignScreen';
import ClientDailyMealPlanScreen from '../../../client/ClientDailyMealPlanScreen';
import { toIsoDate } from '../../../../api/programsApi';
import api from '../../../../services/api';
import { EATS_EVERYTHING, SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';
import { HapticService } from '../../../../ui/haptics/haptics.service';

const meal = (id: string, name: string, k: number, p: number, c: number, f: number) =>
  ({ id, coach_id: 'coach', name, description: null, calories_kcal: k, protein_g: p, carbs_g: c, fats_g: f, archived_at: null });
const slot = (id: string, meal_template_id: string, slot_label: string, order: number) => ({ id, meal_template_id, slot_label, order });
const assign = (plan: string, client: string, ends_on: string | null = null) =>
  ({ id: `${plan}-${client}`, daily_meal_plan_id: plan, client_id: client, starts_on: '2026-10-01T00:00:00.000Z', ends_on });
const slots = () => mockDb.plans[0].slots.map((x: Row) => `${x.meal_template_id} ${x.slot_label} ${x.order}`);
const archive = (...ids: string[]) => mockDb.meals.filter((m) => ids.includes(m.id)).forEach((m) => { m.archived_at = '2026-10-16T00:00:00.000Z'; });
const haptic = (k: 'selection' | 'success' | 'error' | 'mediumImpact') => HapticService[k] as jest.Mock;
const mount = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{ui}</QueryClientProvider>);
const editor = (mealId?: string, also?: React.ReactElement) => mount(<>{also}<MealEditor {...({ route: { params: { mealId } }, navigation: mockNav } as any)} /></>);
const open = (C: React.ComponentType<any>, params?: Row) => mount(<C route={{ params }} navigation={mockNav} />);
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const chip = (n: number) => `${day(n).toLocaleDateString('en-US', { weekday: 'short' })} ${day(n).getDate()}`;
const long = (n: number) => day(n).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

beforeEach(() => {
  jest.clearAllMocks();
  mockFlag = true;
  mockFood = false;
  for (const k of ['selection', 'success', 'error', 'mediumImpact'] as const) jest.spyOn(HapticService, k).mockResolvedValue();
  mockDb.meals = [meal('m1', 'Overnight oats', 420, 24, 62, 9), meal('m2', 'Chicken rice bowl', 680, 52, 78, 14), meal('m3', 'Greek yogurt', 220, 20, 18, 6)];
  mockDb.plans = [
    { id: 'p1', coach_id: 'coach', name: 'Training day', notes: 'Eat the bigger lunch on lifting days.', archived_at: null, slots: [slot('s1', 'm1', 'breakfast', 0), slot('s2', 'm2', 'lunch', 1)] },
    { id: 'p2', coach_id: 'coach', name: 'Rest day', notes: null, archived_at: null, slots: [slot('s3', 'm3', 'snack', 0)] },
  ];
  mockDb.assignments = [assign('p1', 'c1'), assign('p1', 'c3'), assign('p1', 'c2', '2020-01-31T00:00:00.000Z'), { ...assign('p2', 'c1'), starts_on: toIsoDate(day(3)) }];
  mockDb.foods = [['f1', 'Chicken breast, grilled', 165, 31, 0, 3.6], ['f2', 'Chicken soup'], ['f3', 'Chicken skin', 900, 10, 0, 98]]
    .map(([id, name, calories, protein_g, carbs_g, fat_g]) => ({ id, name, calories, protein_g, carbs_g, fat_g, nutrient_basis: 'PER_100G' }));
  mockDb.clients = [['c1', 'Maya Chen'], ['c2', 'Jordan Lee'], ['c3', 'Leo Park'], ['c4', 'Nina Shah']].map(([id, name]) => ({ id, name, email: `${id}@x.test`, profile: { ...SIGNED_UP, ...EATS_EVERYTHING } })); // FOOD-LIMITS-M: nobody has a food limit
  Object.assign(mockDb, { fail: {}, log: [] });
});
afterEach(() => require('@react-native-community/netinfo').__reset());


/** LS lens, SMALL-TRUTHS-5-M: a pick in the middle of a press. */
describe('LS lens: Assign', () => {
  const held = () => { let [ok, no]: [() => void, (e: object) => void] = [() => undefined, () => undefined];
    jest.spyOn(api, 'post').mockImplementationOnce(((u: string, b: Row) => new Promise((yes, not) => { ok = () => yes(mockRoute('POST', u, b)); no = not; })) as never);
    return { ok: () => act(async () => ok()), no: (e: object) => act(async () => no(e)) }; };
  const pick = async () => {
    const s = await open(MealPlanAssign, { planId: 'p2' });
    await fireEvent.press(await s.findByTestId('client-c2'));
    await waitFor(() => expect(s.getByTestId('assign-submit')).toBeEnabled());
    return s;
  };
  const checked = (s: Awaited<ReturnType<typeof pick>>) => ['c1', 'c2', 'c3', 'c4'].filter((c) => s.queryByTestId(`client-${c}`)?.props.accessibilityState.checked);
  it('S1: other rows tapped and searched for while it runs, and it works: one assignment, for the client it was for, named so', async () => {
    const s = await pick();
    const post = held();
    await fireEvent.press(s.getByTestId('assign-submit'));
    for (const c of ['c1', 'c3', 'c4']) await fireEvent.press(s.getByTestId(`client-${c}`));
    await fireEvent.changeText(s.getByLabelText('Search'), 'Nina');
    await fireEvent.press(s.getByTestId('client-c4'));
    await fireEvent.press(s.getByTestId('assign-submit'));
    await post.ok();
    await waitFor(() => expect(mockNav.popTo).toHaveBeenCalledTimes(1));
    expect(mockNav.popTo.mock.calls[0][1].assigned).toMatch(/^Assigned to Jordan from /);
    expect(mockDb.assignments.filter((a) => a.id.startsWith('a')).map((a) => a.client_id)).toEqual(['c2']);
  });
  it('S2: the list of clients is read again while it runs and the client is gone from it: the answer still has a name', async () => {
    const s = await pick();
    const post = held();
    await fireEvent.press(s.getByTestId('assign-submit'));
    mockDb.clients = mockDb.clients.filter((c) => c.id !== 'c2');
    const focus = new Set((jest.requireMock('@react-navigation/native').useFocusEffect as jest.Mock).mock.calls.map(([run]) => run as () => void));
    await act(async () => { focus.forEach((run) => { run(); run(); }); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await post.no({ response: { status: 404, data: { message: 'Client not found' } } });
    expect(await s.findByText(/no longer your client/)).toHaveTextContent('Jordan is no longer your client.');
  });
  it('S2b: the coach has read that the client is gone, leaves the app and comes back: the line still has the name', async () => {
    const s = await pick();
    mockDb.clients = mockDb.clients.filter((c) => c.id !== 'c2');
    await fireEvent.press(s.getByTestId('assign-submit'));
    expect(await s.findByText('Jordan is no longer your client.')).toBeTruthy();
    const focus = new Set((jest.requireMock('@react-navigation/native').useFocusEffect as jest.Mock).mock.calls.map(([run]) => run as () => void));
    await act(async () => { focus.forEach((run) => { run(); run(); }); });
    await waitFor(() => expect(s.queryByTestId('client-c2')).toBeNull());
    expect(s.queryByText(/no longer your client/)?.props.children ?? null).not.toBe(' is no longer your client.');
  });
  it('S3: it failed, another client is picked and assigned: named so, and the first one is not marked', async () => {
    const s = await pick();
    const post = held();
    await fireEvent.press(s.getByTestId('assign-submit'));
    await post.no(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    expect(await s.findByText(/did not save/)).toBeTruthy();
    await fireEvent.press(s.getByTestId('client-c4'));
    expect([checked(s), s.queryByText(/did not save/)]).toEqual([['c4'], null]);
    await fireEvent.press(s.getByTestId('assign-submit'));
    await waitFor(() => expect(mockNav.popTo).toHaveBeenCalledTimes(1));
    expect(mockNav.popTo.mock.calls[0][1].assigned).toMatch(/^Assigned to Nina from /);
  });
});
