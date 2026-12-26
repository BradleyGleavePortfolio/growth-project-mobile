jest.mock('../../programs/ProgramAssignScreen', () => jest.requireActual('../../programs/lsP2'));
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
import { ALL_THREE, NEVER_ASKED, SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, mwbPrograms: true, mealPlansV2: true } };
});
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockClients = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getClients: (...a: unknown[]) => mockClients(...a), getUnreadCounts: async () => ({ data: { total: 0, by_client: {}, closed_client_ids: [] } }) },
}));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: async () => ({ data: { blocked: [] } }) } }));
jest.mock('../../home-v11/planEndedData', () => ({ ...jest.requireActual('../../home-v11/planEndedData'), readPlanEnded: async () => null }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import { toIsoDate, nextMonday } from '../../../../api/programsApi';
import { appQueryClient } from '../../../../lib/blockSync';
import type { ClientsStackParamList } from '../../../../navigation/CoachNavigator';
import { useCoachStore } from '../../../../store/coachStore';
import { useGiving } from '../../../../store/givingStore';
import ClientLookupScreen from '../../lookup/ClientLookupScreen';
import MealPlanAssignScreen from '../../meals/MealPlanAssignScreen';
import ProgramAssignScreen from '../../programs/ProgramAssignScreen';
import GiveWorkoutScreen from '../GiveWorkoutScreen';
import SeveralActionsScreen from '../SeveralActionsScreen';
import SeveralChooseScreen from '../SeveralChooseScreen';
import SeveralGivenScreen from '../SeveralGivenScreen';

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

/** The server as it is on backend main 8cded604: once for each (plan, client), and coach_id is all it asks of a client. */
const got = new Map<string, number>();
const remembers = async (_url: string, body: { client_ids: string[] }) => ({ data: { results: body.client_ids.map((client_id) => {
  if (got.has(client_id)) return { client_id, status: 'already_assigned' };
  got.set(client_id, 1);
  return { client_id, status: 'assigned' };
}) } });
const title = () => screen.getByTestId('given-title').props.children;
const line = (id: string) => people().find(([p]) => p === id)?.[1];
beforeEach(() => { got.clear(); mockPost.mockImplementation(remembers); });

it('LSA: what comes back for a client whose coaching was ended between the look and the press: a meal plan', async () => {
  await open('SeveralActions', { ids: FOUR });
  db.clients = [MAYA, ANA, OMAR]; // Ben is archived: off the active list, still this coach's on the server
  await act(async () => ref.navigate('ClientsStack', { screen: 'MealPlanAssign', params: { planId: 'lean', clientIds: FOUR } }));
  await settle();
  expect([line('ben'), label('give-submit')]).toEqual(['Ben, Not on your list any more', 'Give to 4 clients']);
  await press('give-submit'); await settle();
  expect([got.has('ben'), title(), line('ben')]).toEqual([true, 'Given to 4 clients', `Ben, From ${said(today)}`]);
});

it('LSB: the same for a program: the page does not show that client and gives it all the same', async () => {
  await open('SeveralActions', { ids: FOUR });
  db.clients = [MAYA, ANA, OMAR];
  await act(async () => ref.navigate('ClientsStack', { screen: 'ProgramAssign', params: { programId: 'p1', clientIds: FOUR } }));
  await settle();
  expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  await fireEvent.press(screen.getByLabelText('Assign to 4 clients')); await settle();
  expect([got.has('ben'), title()]).toEqual([true, 'Given to 4 clients']);
});

it('LSC: a plan that ends in two days, given again from today without an end: what is said and sent', async () => {
  db.runs = { lean: [on('ana', '2026-10-01', plus(2))] };
  await openMeal(['ana', 'ben']);
  expect([line('ana'), label('give-submit')]).toEqual(['Ana Lopez, Has it already', 'Give to 1 client']);
  await press('give-submit'); await settle();
  expect([gives()[0][1], line('ana'), title()]).toEqual([{ client_ids: ['ben'], starts_on: today }, 'Ana Lopez, Has it already', 'Given to 1 client']);
});

it('LSD: a run read a minute ago and gone on the server since: is it asked for?', async () => {
  db.runs = { lean: [on('ana')] };
  await open('SeveralChoose', { kind: 'meal', ids: ['ana', 'ben'] });
  await act(async () => { await qc.prefetchQuery({ queryKey: ['daily-meal-plans', 'lean', 'assignments'], queryFn: async () => [on('ana')] }); await qc.prefetchQuery({ queryKey: ['daily-meal-plans', 'cut', 'assignments'], queryFn: async () => [] }); });
  db.runs = {};
  await press('choose-lean'); await settle();
  await press('give-submit'); await settle();
  expect([gives()[0][1].client_ids, line('ana')]).toEqual([['ben'], 'Ana Lopez, Has it already']);
});

it('LSE: two picked clients of one name are told apart on the page that gives and on the result', async () => {
  db.clients = [client('m1', 'Maya Chen'), client('m2', 'Maya Chen')];
  mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'm1', status: 'assigned' }, { client_id: 'm2', status: 'failed', code: 'not_your_client', message: 'Not on your client list.' }] } });
  await openMeal(['m1', 'm2']);
  await press('give-submit'); await settle();
  expect(people().map(([, w]) => w.split(',')[0])).toEqual(['Maya Chen', 'Maya Chen']);
});

it('LSF: a program with a second run switched on, the answer lost, Try again twice: one key throughout', async () => {
  const keys = new Map<string, number>();
  mockPost.mockImplementationOnce(async (_u: string, b: { client_ids: string[] }, c: Row) => { b.client_ids.forEach((id) => keys.set(`${c.headers['Idempotency-Key']}:${id}`, 1)); throw network(); })
    .mockImplementation(async (_u: string, b: { client_ids: string[] }, c: Row) => ({ data: { results: b.client_ids.map((client_id) => { keys.set(`${c.headers['Idempotency-Key']}:${client_id}`, 1); return { client_id, status: 'assigned', replayed: true }; }) } }));
  await open('ProgramAssign', { programId: 'p1', clientIds: ['maya', 'ben'] });
  await fireEvent(screen.getByLabelText('Assign again to clients already on this program'), 'valueChange', true);
  await fireEvent.press(screen.getByLabelText('Assign to 2 clients')); await settle();
  await press('given-again'); await settle();
  expect([keys.size, gives().map(([, b]) => b.allow_repeat), title()]).toEqual([2, [true, true], 'Given to 2 clients']);
});

it('LSG: the press before the plans of everyone are read gives nothing', async () => {
  let answer: (v: unknown) => void = () => undefined;
  const real = mockGet.getMockImplementation()!;
  mockGet.mockImplementation((url: string, more: unknown) => (url.endsWith('/lean/assignments') ? new Promise((ok) => { answer = ok; }) : real(url, more)));
  await openMeal(['ana', 'ben']);
  expect(screen.getByTestId('give-submit').props.accessibilityState.disabled).toBe(true);
  await press('give-submit');
  expect(gives()).toHaveLength(0);
  await act(async () => { answer({ data: [on('ana')] }); }); await settle();
  expect(label('give-submit')).toBe('Give to 1 client');
});

it('LSH: ten presses in one moment for a program and for a workout send once', async () => {
  await open('GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: FOUR });
  const button = screen.getByTestId('give-submit');
  await act(async () => { for (let i = 0; i < 10; i += 1) button.props.onClick?.({ stopPropagation: () => undefined }); });
  await settle();
  expect(gives()).toHaveLength(1);
  await act(async () => ref.navigate('ClientsStack', { screen: 'ProgramAssign', params: { programId: 'p1', clientIds: FOUR } })); await settle();
  const assign = screen.getByLabelText('Assign to 4 clients');
  await act(async () => { for (let i = 0; i < 10; i += 1) assign.props.onClick?.({ stopPropagation: () => undefined }); });
  await settle();
  expect(gives()).toHaveLength(2);
});

it('LSI: past midnight on the page of a workout: the day that was chosen goes out and is said', async () => {
  jest.useFakeTimers({ now: new Date(2027, 0, 11, 23, 58), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance', 'hrtime', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
  await open('GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: ['ben'] });
  jest.setSystemTime(new Date(2027, 0, 12, 0, 3));
  await press('give-submit'); await settle();
  expect([gives()[0][1], line('ben')]).toEqual([{ client_ids: ['ben'], scheduled_for: '2027-01-11' }, 'Ben Carter, On Mon, Jan 11']);
});
