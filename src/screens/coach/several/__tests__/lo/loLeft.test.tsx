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

const reload = (rows: Row[]) => act(async () => { db.clients = rows; await useCoachStore.getState().loadClients('coach-1', 'active', { silent: true }); });
const LEFT = 'Not on your list any more';
describe('LO r2, who left', () => {
  it('the workout: left, and the list was read again, before the page opened: said, not counted, not sent', async () => {
    await open('SeveralActions', { ids: FOUR });
    await reload([MAYA, ANA, NINA]);
    await act(async () => ref.navigate('ClientsStack', { screen: 'GiveWorkout', params: { planId: 'w1', name: 'Upper body', clientIds: FOUR } }));
    await settle();
    console.log('LEFT-W1', JSON.stringify(people()), label('give-submit'));
    expect(label('give-submit')).toBe('Give to 2 clients');
    await press('give-submit'); await settle();
    console.log('LEFT-W1 after', title(), JSON.stringify(people()));
    expect(gives()[0][1].client_ids).toEqual(['maya', 'ana']);
    expect(people().slice(2).every(([, w]) => String(w).endsWith(LEFT))).toBe(true);
  });
  it('the workout: gone and back while the page is open: counted again, by name', async () => {
    await open('GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: FOUR });
    await reload([MAYA, ANA, OMAR]);
    expect([label('give-submit'), line('ben')]).toEqual(['Give to 3 clients', `Ben Carter, ${LEFT}`]);
    await reload([MAYA, BEN, ANA, OMAR]);
    expect([label('give-submit'), line('ben')]).toEqual(['Give to 4 clients', 'Ben Carter']);
    await press('give-submit'); await settle();
    expect(gives()[0][1].client_ids).toEqual(FOUR);
  });
  it('the workout: the list could not be read again: nobody is said to have left', async () => {
    await open('GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: FOUR });
    mockClients.mockRejectedValue(network());
    await act(async () => { await useCoachStore.getState().loadClients('coach-1', 'active', { silent: true }); });
    expect(label('give-submit')).toBe('Give to 4 clients');
  });
  it('the meal plan: gone and back while the coach is on another tab', async () => {
    await openMeal();
    const away = async (rows: Row[]) => { await act(async () => ref.navigate('Templates')); db.clients = rows; await act(async () => ref.navigate('ClientsStack')); await settle(); };
    expect(label('give-submit')).toBe('Give to 4 clients');
    await away([MAYA, ANA, OMAR]);
    expect([label('give-submit'), line('ben')]).toEqual(['Give to 3 clients', `Ben Carter, ${LEFT}`]);
    await away([MAYA, BEN, ANA, OMAR]);
    expect([label('give-submit'), line('ben')]).toEqual(['Give to 4 clients', 'Ben Carter, No meal plan now']);
    await press('give-submit'); await settle();
    expect(gives()[0][1].client_ids.sort()).toEqual([...FOUR].sort());
  });
  it.each([['ProgramAssign', { programId: 'p1', clientIds: ['maya', 'ben'] }], ['MealPlanAssign', { planId: 'lean', clientIds: ['maya', 'ben'] }], ['GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: ['maya', 'ben'] }]] as const)('%s: leaves between the look and the press: the server says why, no "Try again"', async (page, params) => {
    await open(page, params);
    mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'maya', status: 'assigned' }, { client_id: 'ben', status: 'failed', code: 'not_your_client', message: 'This person is not on your client list, so nothing was given.' }] } });
    if (page === 'ProgramAssign') await fireEvent.press(screen.getByLabelText('Assign to 2 clients')); else await press('give-submit');
    await settle();
    expect([title(), people()[0]]).toEqual(['Given to 1 of 2', ['ben', 'Ben Carter, This person is not on your client list, so nothing was given.']]);
    expect(screen.queryAllByTestId(/^given-again/)).toEqual([]);
  });
  it('the program: the press before the list is read again asks for all, and who left is answered by the server', async () => {
    await openMeal(['maya', 'ben']); // the roster is in the cache now
    let go: (v: unknown) => void = () => undefined;
    const answers = mockClients.getMockImplementation()!;
    mockClients.mockImplementation((s: string, a: string | undefined, take: number) => (take === 20 ? new Promise((r) => { go = r; }) : answers(s, a, take)));
    await act(async () => ref.navigate('ClientsStack', { screen: 'ProgramAssign', params: { programId: 'p1', clientIds: ['maya', 'ben'] } }));
    await settle();
    expect(screen.getByLabelText('Assign to 2 clients')).toBeTruthy();
    await act(async () => go({ data: [MAYA] })); await settle();
    expect(screen.getByLabelText('Assign to 1 client')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Clear shown'));
    expect(screen.getByLabelText('Assign to 0 clients').props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByLabelText('Show all clients'));
    await fireEvent.press(screen.getAllByRole('checkbox')[0]);
    await fireEvent.press(screen.getByLabelText('Assign to 1 client')); await settle();
    expect(gives()[0][1].client_ids).toEqual(['maya']);
    expect(people()).toEqual([['maya', `Maya Chen, From ${said(toIsoDate(nextMonday(new Date())))}`], ['ben', `Ben Carter, ${LEFT}`]]);
  });
});
describe('LO r2, names', () => {
  it('no name at all: the email; one of two of one name left; upper and lower case', async () => {
    const none = client('none', '');
    db.clients = [client('a1', 'Ana Lopez'), client('a2', 'ana lopez'), none, BEN];
    await open('SeveralActions', { ids: ['a1', 'a2', 'none', 'ben'] });
    db.clients = [client('a1', 'Ana Lopez'), none, BEN];
    await act(async () => ref.navigate('ClientsStack', { screen: 'MealPlanAssign', params: { planId: 'lean', clientIds: ['a1', 'a2', 'none', 'ben'] } }));
    await settle();
    console.log('NAMES', JSON.stringify(people()), label('give-submit'), screen.queryByTestId('food-limits') ? read(screen.getByTestId('food-limits')) : '');
    await press('give-submit'); await settle();
    console.log('NAMES after', title(), JSON.stringify(people()));
    expect(new Set(people().map(([, w]) => String(w).split(', ')[0])).size).toBe(4);
    expect(gives()[0][1].client_ids.sort()).toEqual(['a1', 'ben', 'none']);
  });
});
