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

/** The answer of the server for one client (backend main, real-meal-plans.service.ts assignPlanToSeveral): the run that ends last first, no end before all. */
const server = async (_url: string, body: { client_ids: string[]; starts_on: string; ends_on?: string }) => ({ data: { results: body.client_ids.map((client_id) => {
  const held = truth.filter((r) => r.client_id === client_id && (!body.ends_on || r.starts_on.slice(0, 10) <= body.ends_on) && (!r.ends_on || r.ends_on.slice(0, 10) >= body.starts_on))
    .sort((a, b) => (a.ends_on === b.ends_on ? 0 : !a.ends_on ? -1 : !b.ends_on ? 1 : a.ends_on < b.ends_on ? 1 : -1))[0];
  return held ? { client_id, status: 'already_assigned', assignment_id: 'a', also_on: null, held: { starts_on: held.starts_on.slice(0, 10), ends_on: held.ends_on ? held.ends_on.slice(0, 10) : null } } : { client_id, status: 'assigned', assignment_id: 'n', also_on: null };
}) } });
let truth: Row[] = [];
const days = (...of: [number, number | null][]) => of.map(([a, b]) => on('ana', plus(a), b === null ? null : plus(b)));
const it_ = (n: number) => `Ana Lopez, Has it until ${until(plus(n))}`;
const already = 'Ana Lopez, Has it already';

describe(`LO r2, until when, in ${process.env.TZ ?? 'the zone of the machine'}`, () => {
  it.each([
    ['one that ends in three days, no end asked', days([-20, 3]), 0, 'No end date', it_(3)],
    ['one that ends today', days([-20, 0]), 0, 'No end date', it_(0)],
    ['two without a gap', days([-7, 0], [1, 7]), 0, 'No end date', it_(7)],
    ['two with a gap', days([-7, 1], [5, 9]), 0, 'No end date', it_(9)],
    ['one with an end, then one without', days([-7, 3], [4, null]), 0, 'No end date', already],
    ['one without an end', days([-7, null]), 0, 'No end date', already],
    ['a week asked, it ends on the last day of it', days([-7, 6]), 0, '1 week', already],
    ['a week asked, it ends the day before', days([-7, 5]), 0, '1 week', it_(5)],
    ['a week asked, it ends later', days([-7, 20]), 0, '1 week', already],
    ['it starts later than asked', days([5, 9]), 0, 'No end date', it_(9)],
    ['a start on its last day', days([-7, 3]), 3, 'No end date', it_(3)],
  ] as const)('%s: the page and the answer of the server say the same', async (_n, runs, start, length, words) => {
    truth = [...runs];
    mockPost.mockImplementation(server);
    const choose = async () => {
      await fireEvent.press(within(screen.getByLabelText('Starts')).getAllByRole('radio')[start]);
      await fireEvent.press(within(screen.getByLabelText('Ends')).getByText(length));
    };
    db.runs = { lean: [...runs] };
    await openMeal(['ana', 'ben']);
    await choose();
    const before = line('ana');
    expect(label('give-submit')).toBe('Give to 1 client');
    await press('give-submit'); await settle();
    expect(gives()[0][1].client_ids).toEqual(['ben']);
    const held = line('ana');
    await cleanup(); mockPost.mockClear();
    db.runs = {}; // the page did not know: given meanwhile on another phone
    await openMeal(['ana', 'ben']);
    await choose();
    await press('give-submit'); await settle();
    expect(gives()[0][1].client_ids).toEqual(['ana', 'ben']);
    expect([before, held, line('ana')]).toEqual([words, words, words]);
  });

  it.each([['a start on the day after its last day', days([-7, 3]), 4], ['taken back yesterday', days([-7, -1]), 0], ['taken back whole', [], 0]] as const)('%s: counted in, sent, given', async (_n, runs, start) => {
    truth = [...runs]; db.runs = { lean: [...runs] };
    mockPost.mockImplementation(server);
    await openMeal(['ana', 'ben']);
    await fireEvent.press(within(screen.getByLabelText('Starts')).getAllByRole('radio')[start]);
    expect(label('give-submit')).toBe('Give to 2 clients');
    await press('give-submit'); await settle();
    expect([gives()[0][1].client_ids, gives()[0][1].starts_on]).toEqual([['ana', 'ben'], plus(start)]);
    expect(line('ana')).toBe(`Ana Lopez, From ${said(plus(start))}`);
  });

  it('the answer is lost, once more: who got it for the asked days reads "Has it already"', async () => {
    truth = [];
    mockPost.mockImplementationOnce(async (_u: string, b: Row) => { truth = [on('ana', b.starts_on, b.ends_on)]; throw network(); }).mockImplementation(server);
    await openMeal(['ana']);
    await fireEvent.press(within(screen.getByLabelText('Ends')).getByText('1 week'));
    await press('give-submit'); await settle();
    await press('given-again-ana'); await settle();
    expect([title(), line('ana')]).toEqual(['1 has it', already]);
  });
});
