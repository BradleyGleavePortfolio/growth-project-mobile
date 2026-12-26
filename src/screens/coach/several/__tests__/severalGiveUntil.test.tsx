/** LO review of growth-project-mobile#1280, round 1, B1: who has the plan only for a part of the asked days. The stand is that of severalGive.test.tsx. */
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
const on = (id: string, starts_on = '2026-10-01', ends_on: string | null = null) => ({ id: `a-${id}`, client_id: id, starts_on: `${starts_on}T00:00:00.000Z`, ends_on: ends_on && `${ends_on}T00:00:00.000Z` });
/** What the server sends for a fault of its own (backend main, give-to-several.ts:81, program-library.service.ts:1454). */
const FAULT = { status: 'failed', code: 'assign_failed', message: 'This client was not assigned because of a server problem. Try again, or contact support with reference 0b0c5a52-1f4e-4a7e-9a53-6d1f4c0c8d11.' };
const network = () => Object.assign(new Error('Network Error'), { isAxiosError: true });

let db: { clients: Row[]; plans: Row[]; runs: Record<string, Row[]>; programs: Row[]; broadcasts: boolean; fail: string };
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
  db = { clients: [MAYA, BEN, ANA, OMAR, NINA], plans: [plan('lean', 'Lean week'), plan('cut', 'Cutting')], runs: {}, programs: [program('p1', 'Strength foundations')], broadcasts: true, fail: '' };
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

describe('LO-1280 B1: who has this plan already, but not for all the days it is given for', () => {
  it('B1a: Ana has it until tomorrow, it is given from today without an end: the row says until when', async () => {
    db.runs = { lean: [on('ana', '2026-10-01', plus(1))] };
    await openMeal(['maya', 'ana']);
    expect(line('ana')).toContain(until(plus(1)));
  });

  it('B1b: everyone picked is on its last week: beside "Everyone has it already." each row says until when', async () => {
    db.runs = { lean: [on('ana', plus(-6), today), on('ben', plus(-6), today)] };
    await openMeal(['ana', 'ben']);
    expect([line('ana'), line('ben')]).toEqual([expect.stringContaining(until(today)), expect.stringContaining(until(today))]);
  });

  it('B1c: the server says the days it is held (backend#1390): the result says until when', async () => {
    mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'ana', status: 'already_assigned', assignment_id: 'a', also_on: null, held: { starts_on: '2026-10-01', ends_on: plus(1) } }] } });
    await openMeal(['ana']);
    await press('give-submit');
    await settle();
    expect(line('ana')).toContain(until(plus(1)));
  });

  it('stays as it is: who has it for every asked day reads "Has it already"', async () => {
    db.runs = { lean: [on('ana'), on('ben', '2026-10-01', plus(6))] };
    await openMeal(['ana', 'ben']);
    await fireEvent.press(within(screen.getByLabelText('Ends')).getByText('1 week'));
    expect([line('ana'), line('ben')]).toEqual(['Ana Lopez, Has it already', 'Ben Carter, Has it already']);
  });
});
