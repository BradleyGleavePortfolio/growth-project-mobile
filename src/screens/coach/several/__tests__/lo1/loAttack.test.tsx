/**
 * SEVERAL-GIVE-M on the app's own pages in one stack: what to do, which one, the page that gives it, who got it, and back
 * on the client list. Only the server and native parts are stood in for. The number in a case's name is the point of the
 * order it holds.
 */
import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { ALL_THREE, NEVER_ASKED, SIGNED_UP } from '../../../../../lib/__fixtures__/savedProfileRows';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, mwbPrograms: true, mealPlansV2: true } };
});
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockClients = jest.fn();
jest.mock('../../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getClients: (...a: unknown[]) => mockClients(...a), getUnreadCounts: async () => ({ data: { total: 0, by_client: {}, closed_client_ids: [] } }) },
}));
jest.mock('../../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: async () => ({ data: { blocked: [] } }) } }));
jest.mock('../../../home-v11/planEndedData', () => ({ ...jest.requireActual('../../../home-v11/planEndedData'), readPlanEnded: async () => null }));
jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import { toIsoDate, nextMonday } from '../../../../../api/programsApi';
import { appQueryClient } from '../../../../../lib/blockSync';
import type { ClientsStackParamList } from '../../../../../navigation/CoachNavigator';
import { useCoachStore } from '../../../../../store/coachStore';
import { useGiving } from '../../../../../store/givingStore';
import ClientLookupScreen from '../../../lookup/ClientLookupScreen';
import MealPlanAssignScreen from '../../../meals/MealPlanAssignScreen';
import ProgramAssignScreen from '../../../programs/ProgramAssignScreen';
import GiveWorkoutScreen from '../../GiveWorkoutScreen';
import SeveralActionsScreen from '../../SeveralActionsScreen';
import SeveralChooseScreen from '../../SeveralChooseScreen';
import SeveralGivenScreen from '../../SeveralGivenScreen';

type Row = Record<string, any>;
const today = toIsoDate(new Date());
const plus = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return toIsoDate(d); };
const said = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const client = (id: string, name: string, profile: unknown = { ...SIGNED_UP, ...ALL_THREE, dietary_restrictions: [] }) =>
  ({ id, name, email: `${id}@example.com`, created_at: '2026-01-01T10:00:00.000Z', archived_at: null, activity: { last_active_on: today, check_ins_to_review: 0 }, profile });
const MAYA = client('maya', 'Maya Chen', { ...SIGNED_UP, dietary_restrictions: ['nuts', 'dairy'] });
const BEN = client('ben', 'Ben Carter');
const ANA = client('ana', 'Ana Lopez');
const OMAR = client('omar', 'Omar Reyes', { ...NEVER_ASKED, dietary_restrictions: [] });
const NINA = client('nina', 'Nina Shah');
const FOUR = ['maya', 'ben', 'ana', 'omar'];
const slot = (kcal: number) => ({ id: `s${kcal}`, meal_template_id: 'm', slot_label: 'lunch', order: 0, meal_template: { id: 'm', name: 'Bowl', calories_kcal: kcal, protein_g: 1, carbs_g: 1, fats_g: 1 } });
const plan = (id: string, name: string, slots = [slot(2050)]) => ({ id, coach_id: 'k', name, notes: null, created_at: '2026-10-01', archived_at: null, slots });
const program = (id: string, name: string, filled_days = 4) => ({ id, name, description: null, goal_tag: null, weeks: 6, days_per_week: 4, filled_days, assigned_count: 0, package_count: 0, is_regime: false, regime_display_name: null, version: 1, can_edit: true, updated_at: '2026-10-01', archived_at: null });
const workout = (id: string, name: string, exercise_count = 5) => ({ id, name, type: 'strength', duration_estimate_minutes: exercise_count ? 45 : null, exercise_count, updated_at: '2026-10-01' });
const on = (id: string, starts_on = '2026-10-01', ends_on: string | null = null) => ({ id: `a-${id}`, client_id: id, starts_on: `${starts_on}T00:00:00.000Z`, ends_on: ends_on && `${ends_on}T00:00:00.000Z` });
/** What the server sends for a fault of its own (backend main, give-to-several.ts:81, program-library.service.ts:1454). */
const FAULT = { status: 'failed', code: 'assign_failed', message: 'This client was not assigned because of a server problem. Try again, or contact support with reference 0b0c5a52-1f4e-4a7e-9a53-6d1f4c0c8d11.' };
const network = () => Object.assign(new Error('Network Error'), { isAxiosError: true });

let db: { clients: Row[]; plans: Row[]; runs: Record<string, Row[]>; programs: Row[]; workouts: Row[]; broadcasts: boolean; fail: string };
const ref = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator<ClientsStackParamList>();
const Tabs = createBottomTabNavigator();
let qc: QueryClient;
const Clients = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="ClientsList" component={ClientLookupScreen} />
    <Stack.Screen name="SeveralActions" component={SeveralActionsScreen} />
    <Stack.Screen name="SeveralChoose" component={SeveralChooseScreen} />
    <Stack.Screen name="ProgramAssign" component={ProgramAssignScreen} />
    <Stack.Screen name="MealPlanAssign" component={MealPlanAssignScreen} />
    <Stack.Screen name="GiveWorkout" component={GiveWorkoutScreen} />
    <Stack.Screen name="SeveralGiven" component={SeveralGivenScreen} />
  </Stack.Navigator>
);
type Node = { children: (Node | string)[] };
const read = (node: unknown): string => (typeof node === 'string' ? node : (node as Node).children.map(read).join(''));
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const pages = () => (ref.getRootState().routes[0].state?.routes ?? []).map((r) => r.name);
const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const label = (id: string) => String(screen.getByTestId(id).props.accessibilityLabel);
const people = () => screen.queryAllByTestId(/^person-/).map((p) => [String(p.props.testID).slice(7), within(p).queryAllByLabelText(/./)[0].props.accessibilityLabel]);
async function open(screenName: string, params: object) {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await render(
    <QueryClientProvider client={qc}><NavigationContainer ref={ref}>
      <Tabs.Navigator screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="ClientsStack" component={Clients} />
        <Tabs.Screen name="Templates">{() => <Text>programs tab</Text>}</Tabs.Screen>
      </Tabs.Navigator>
    </NavigationContainer></QueryClientProvider>,
  );
  await waitFor(() => screen.getByTestId('lookup-count'));
  await act(async () => ref.navigate('ClientsStack', { screen: screenName, params }));
  await settle();
}
const openMeal = async (clientIds = FOUR) => { await open('MealPlanAssign', { planId: 'lean', clientIds }); };
const gives = () => mockPost.mock.calls.filter(([url]) => /several$|assign$/.test(url));
const all = async (_url: string, body: { client_ids: string[] }) => ({ data: { results: body.client_ids.map((client_id) => ({ client_id, status: 'assigned' })) } });

beforeEach(() => {
  jest.clearAllMocks();
  useCoachStore.getState().reset();
  useGiving.setState({ runs: [] });
  appQueryClient()?.clear();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  db = { clients: [MAYA, BEN, ANA, OMAR, NINA], plans: [plan('lean', 'Lean week'), plan('cut', 'Cutting')], runs: {}, programs: [program('p1', 'Strength foundations')], workouts: [workout('w1', 'Upper body'), workout('w2', 'Empty one', 0)], broadcasts: true, fail: '' };
  mockClients.mockImplementation(async (status: string, after: string | undefined, take: number) => {
    if (db.fail === 'roster' && take === 20) throw network();
    const from = after ? db.clients.findIndex((c) => c.id === after) + 1 : 0;
    return { data: status === 'archived' ? [] : db.clients.slice(from, from + take) };
  });
  mockGet.mockImplementation(async (url: string) => {
    if (db.fail && url.startsWith(db.fail)) throw network();
    if (url.startsWith('/coach/broadcasts') && !db.broadcasts) throw { response: { status: 503, data: { code: 'broadcasts.disabled' } } };
    const runs = /daily-meal-plans\/(\w+)\/assignments$/.exec(url);
    if (runs) return { data: db.runs[runs[1]] ?? [] };
    if (url === '/coach/daily-meal-plans') return { data: db.plans };
    if (url.startsWith('/coach/daily-meal-plans/')) return { data: db.plans.find((p) => url.endsWith(`/${p.id}`)) };
    if (url.endsWith('/saved-workouts')) return { data: { items: db.workouts, next_cursor: null } };
    if (url === '/v1/coach/programs') return { data: { items: db.programs, next_cursor: null, goal_tags: [] } };
    if (url.endsWith('/assignees')) return { data: { items: [], next_cursor: null } };
    if (url.startsWith('/v1/coach/programs/')) return { data: { ...db.programs[0], days: [{ week_index: 0, day_index: 0, plan_id: 'w', name: 'Upper', type: 'strength' }], packages: [] } };
    return { data: { items: [], next_cursor: null } };
  });
  mockPost.mockImplementation(all);
});
afterEach(async () => { await cleanup(); qc?.clear(); jest.useRealTimers(); });

const until = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const line = (id: string) => String(people().find(([who]) => who === id)?.[1]);
const title = () => screen.getByTestId('given-title').props.children;

describe('LO, a meal plan that ends in the middle', () => {
  it('LO-1a: Ana has Lean week until tomorrow, it is given from today without an end: the page says until when Ana has it', async () => {
    db.runs = { lean: [on('ana', '2026-10-01', plus(1))] };
    await openMeal(['maya', 'ana']);
    console.log('LO-1a', JSON.stringify(people()), label('give-submit'));
    expect(line('ana')).toContain(until(plus(1)));
  });
  it('LO-1b: the same for the only one picked: "Everyone has it already." is not the whole answer', async () => {
    db.runs = { lean: [on('ana', '2026-10-01', plus(1))] };
    await openMeal(['ana']);
    console.log('LO-1b', JSON.stringify(people()), read(screen.getByTestId('give-none')));
    expect(line('ana')).toContain(until(plus(1)));
  });
  it('LO-1c: the answer of the server says from when until when (held, backend#1390): so does the result', async () => {
    mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'ana', status: 'already_assigned', assignment_id: 'a', also_on: null, held: { starts_on: '2026-10-01', ends_on: plus(1) } }] } });
    await openMeal(['ana']);
    await press('give-submit');
    await settle();
    console.log('LO-1c', JSON.stringify(people()), title());
    expect(line('ana')).toContain(until(plus(1)));
  });
  it('LO-1d: another plan of the same client does say its last day', async () => {
    db.runs = { cut: [on('ana', '2026-10-01', plus(1))] };
    await openMeal(['ana']);
    expect(line('ana')).toContain(`On Cutting until ${until(plus(1))}`);
  });
});

describe('LO, two share a name', () => {
  const TWO = [client('ana1', 'Ana Lopez', { ...SIGNED_UP, dietary_restrictions: ['nuts'] }), client('ana2', 'Ana Lopez')];
  it('LO-2a: the meal plan, before the press', async () => {
    db.clients = [...TWO, BEN];
    await openMeal(['ana1', 'ana2']);
    console.log('LO-2a', read(screen.getByTestId('food-limits')), JSON.stringify(people()));
    expect(read(screen.getByTestId('person-ana1')).replace(/Nut allergy/, '')).not.toBe(read(screen.getByTestId('person-ana2')));
  });
  it.each([['MealPlanAssign', { planId: 'lean', clientIds: ['ana1', 'ana2'] }], ['GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: ['ana1', 'ana2'] }]])('LO-2b: %s, after the press: which of the two did not get it', async (page, params) => {
    db.clients = [...TWO, BEN];
    mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'ana1', status: 'assigned' }, { client_id: 'ana2', ...FAULT }] } });
    await open(page, params);
    await press('give-submit');
    await settle();
    const names = people().map(([, words]) => String(words).split(', ')[0]);
    console.log('LO-2b', page, JSON.stringify(people()));
    expect(new Set(names).size).toBe(2);
  });
});

describe('LO, one left an hour ago', () => {
  it('LO-3a: the program page counts three and says of each who it is', async () => {
    await open('SeveralActions', { ids: ['maya', 'ben', 'ana'] });
    db.clients = [MAYA, ANA, OMAR, NINA];
    await act(async () => ref.navigate('ClientsStack', { screen: 'ProgramAssign', params: { programId: 'p1', clientIds: ['maya', 'ben', 'ana'] } }));
    await settle();
    console.log('LO-3a', screen.getAllByRole('checkbox').map((r) => r.props.accessibilityLabel).join(' | '), '|', screen.queryAllByText(/selected|Assign to|not on your list/i).map(read).join(' | '));
    mockPost.mockImplementationOnce(async (_u: string, body: { client_ids: string[] }) => ({ data: { results: body.client_ids.map((client_id) => (client_id === 'ben' ? { client_id, status: 'failed', code: 'not_your_client', message: 'This person is not on your client list, so the program was not assigned.' } : { client_id, status: 'assigned' })) } }));
    const before = screen.queryAllByText(/Ben/).length;
    await fireEvent.press(screen.getByLabelText('Assign to 3 clients'));
    await settle();
    console.log('LO-3a after', title(), JSON.stringify(people()));
    expect(people()[0][1]).toContain('Ben');
    expect(before).toBeGreaterThan(0);
  });
  it('LO-3b: the workout page', async () => {
    await open('SeveralActions', { ids: ['maya', 'ben'] });
    db.clients = [MAYA];
    await act(async () => useCoachStore.setState({ clients: useCoachStore.getState().clients.filter((c) => c.id !== 'ben') }));
    await act(async () => ref.navigate('ClientsStack', { screen: 'GiveWorkout', params: { planId: 'w1', name: 'Upper body', clientIds: ['maya', 'ben'] } }));
    await settle();
    console.log('LO-3b', JSON.stringify(people()), label('give-submit'));
    expect(line('ben')).toContain('Ben');
  });
  it('LO-3c: everyone picked left: the program page does not say there are no clients', async () => {
    await open('SeveralActions', { ids: ['ben'] });
    db.clients = [MAYA, NINA];
    await act(async () => ref.navigate('ClientsStack', { screen: 'ProgramAssign', params: { programId: 'p1', clientIds: ['ben'] } }));
    await settle();
    expect(screen.queryByText(/No active clients yet/)).toBeNull();
  });
});

describe('LO, a Sunday evening', () => {
  it('LO-4: twelve get a program; two steps back the same twelve stand there for a meal plan; nothing goes twice', async () => {
    db.clients = Array.from({ length: 40 }, (_, i) => client(`k${i}`, `Client ${i}`));
    const twelve = db.clients.slice(5, 17).map((c) => c.id);
    await open('SeveralActions', { ids: twelve });
    await press('several-program'); await settle();
    await press('choose-p1'); await settle();
    await fireEvent.press(screen.getByLabelText('Assign to 12 clients')); await settle();
    expect(title()).toBe('Given to 12 clients');
    await act(async () => ref.goBack()); expect(pages().at(-1)).toBe('SeveralChoose');
    await act(async () => ref.goBack()); expect([pages().at(-1), ref.getCurrentRoute()?.params]).toEqual(['SeveralActions', { ids: twelve }]);
    await press('several-meal-plan'); await settle();
    await press('choose-lean'); await settle();
    expect(label('give-submit')).toBe('Give to 12 clients');
    await press('give-submit'); await settle();
    expect(gives().map(([url, body]) => [url, body.client_ids])).toEqual([['/v1/coach/programs/p1/assign', twelve], ['/coach/daily-meal-plans/lean/assignments/several', twelve]]);
    // The plan is asked for again: who has it since is not offered it again.
    db.runs = { lean: twelve.map((id) => on(id, today)) };
    await act(async () => ref.goBack()); await settle();
    await press('choose-lean'); await settle();
    expect(screen.getByText('Everyone has it already.')).toBeTruthy();
  });
  it('LO-5: 200 picked of 201: four requests, each of them once, nobody else', async () => {
    db.clients = Array.from({ length: 201 }, (_, i) => client(`k${i}`, `Client ${i}`));
    const ids = db.clients.slice(0, 200).map((c) => c.id);
    await openMeal(ids);
    expect(label('give-submit')).toBe('Give to 200 clients');
    await press('give-submit'); await settle(); await settle();
    const asked = gives().flatMap(([, body]) => body.client_ids);
    expect([gives().map(([, b]) => b.client_ids.length), asked.length, new Set(asked).size, asked.includes('k200'), title()]).toEqual([[50, 50, 50, 50], 200, 200, false, 'Given to 200 clients']);
  });
  it('LO-6: one picked: every page speaks of one', async () => {
    await openMeal(['ben']);
    expect(label('give-submit')).toBe('Give to 1 client');
    await press('give-submit'); await settle();
    expect(title()).toBe('Given to 1 client');
    await act(async () => ref.navigate('ClientsStack', { screen: 'GiveWorkout', params: { planId: 'w1', name: 'Upper body', clientIds: ['ben'] } })); await settle();
    expect(label('give-submit')).toBe('Give to 1 client');
  });
  it('LO-7: another tab in the middle and back: the page stands there with the answer, and no line is left over', async () => {
    let done: (v: unknown) => void = () => undefined;
    mockPost.mockImplementation(() => new Promise((ok) => { done = ok; }));
    await openMeal(['ben', 'ana']);
    await press('give-submit'); await settle();
    await act(async () => ref.navigate('Templates'));
    await act(async () => { done({ data: { results: [{ client_id: 'ben', status: 'assigned' }, { client_id: 'ana', ...FAULT }] } }); }); await settle();
    expect(useGiving.getState().runs[0].seen).toBe(false);
    await act(async () => ref.navigate('ClientsStack')); await settle();
    expect([title(), useGiving.getState().runs[0].seen]).toEqual(['Given to 1 of 2', true]);
    await press('given-done'); await settle();
    expect(screen.queryByTestId('lookup-given')).toBeNull();
  });
  it('LO-8: a call in the middle: the first block gets no answer, the second goes; once more asks for the first alone', async () => {
    db.clients = Array.from({ length: 60 }, (_, i) => client(`k${i}`, `Client ${i}`));
    mockPost.mockRejectedValueOnce(network());
    await openMeal(db.clients.map((c) => c.id));
    await press('give-submit'); await settle();
    expect([title(), label('given-again')]).toEqual(['Given to 10 of 60', 'Try 50 again']);
    await press('given-again'); await settle();
    expect(gives()[2][1].client_ids).toEqual(gives()[0][1].client_ids);
    expect(title()).toBe('Given to 60 clients');
  });
  it('LO-9: a day plan archived in the middle: the short sentence, then on Try again the reason; who had got it keeps it', async () => {
    mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'ben', status: 'assigned' }, { client_id: 'ana', ...FAULT }, { client_id: 'nina', ...FAULT }] } });
    await openMeal(['ben', 'ana', 'nina']);
    await press('give-submit'); await settle();
    const first = people();
    mockPost.mockRejectedValue({ response: { status: 404, data: { message: 'Daily meal plan not found' } } });
    await press('given-again'); await settle();
    console.log('LO-9', JSON.stringify(first), title(), JSON.stringify(people()));
    expect([title(), line('ana'), line('ben')]).toEqual(['Given to 1 of 3', 'Ana Lopez, This day plan was archived.', `Ben Carter, From ${said(today)}`]);
  });
  it('LO-10: a program: one has it already, the page says so before and after', async () => {
    mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'ben', status: 'assigned', workouts: 24 }, { client_id: 'ana', status: 'already_assigned', code: 'program_already_assigned', message: 'x' }] } });
    await open('ProgramAssign', { programId: 'p1', clientIds: ['ben', 'ana'] });
    await fireEvent.press(screen.getByLabelText('Assign to 2 clients')); await settle();
    console.log('LO-10', title(), JSON.stringify(people()));
    expect([title(), line('ana')]).toEqual(['2 have it', 'Ana Lopez, Has it already']);
  });
  it.each([['MealPlanAssign', { planId: 'lean', clientIds: ['ben'] }], ['GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: ['ben'] }]])('LO-11: %s, too many requests and a session that ended: the words', async (page, params) => {
    mockPost.mockRejectedValueOnce({ response: { status: 429, data: {} } }).mockRejectedValueOnce({ response: { status: 401, data: {} } });
    await open(page, params);
    await press('give-submit'); await settle();
    const busy = line('ben');
    await press('given-again-ben'); await settle();
    console.log('LO-11', page, '|', busy, '|', line('ben'));
    expect(busy).toMatch(/too many requests/);
  });
  it('LO-12: the workout: ten presses send once; the day of the chip goes out; signing out empties the page of names', async () => {
    await open('GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: ['maya', 'ben', 'ana'] });
    await fireEvent.press(within(screen.getByLabelText('Day')).getAllByRole('radio')[2]);
    const button = screen.getByTestId('give-submit');
    await act(async () => { for (let i = 0; i < 10; i += 1) button.props.onClick?.({ stopPropagation: () => undefined }); }); await settle();
    expect(gives()).toEqual([['/workout-plans/w1/assignments/several', { client_ids: ['maya', 'ben', 'ana'], scheduled_for: plus(2) }]]);
    expect(line('maya')).toBe(`Maya Chen, On ${said(plus(2))}`);
    await act(async () => useGiving.setState({ runs: [] }));
    expect(people()).toEqual([]);
  });
});
