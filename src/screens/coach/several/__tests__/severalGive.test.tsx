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
import { drawn } from '../../../../testSupport/answers';
import ClientLookupScreen from '../../lookup/ClientLookupScreen';
import MealPlanAssignScreen from '../../meals/MealPlanAssignScreen';
import ProgramAssignScreen from '../../programs/ProgramAssignScreen';
import GiveWorkoutScreen from '../GiveWorkoutScreen';
import SeveralActionsScreen from '../SeveralActionsScreen';
import SeveralChooseScreen from '../SeveralChooseScreen';
import SeveralGivenScreen from '../SeveralGivenScreen';

type Row = Record<string, any>;
// One day for the whole suite: over midnight the app rightly turns to the new day, and what is worked out here is then yesterday.
// Only the date is played, and it goes on; every timer is real.
const oneDay = () => jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
oneDay();
beforeEach(() => { oneDay(); }); // a case with a clock of its own ends with the real one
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
const settle = () => drawn(qc);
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
        <Tabs.Screen name="CommandCenter">{() => <Text>home</Text>}</Tabs.Screen>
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

describe('1, 2: what to do and which one', () => {
  it('1: three more rows, in their words', async () => {
    await open('SeveralActions', { ids: FOUR });
    expect(['several-program', 'several-workout', 'several-meal-plan'].map(label)).toEqual(['Give a program. Each gets their own copy.', 'Give a workout. One saved workout, on one day.', 'Give a meal plan. From a day you choose.']);
  });

  it('1: a server without broadcasts: Select stands on the list all the same, and only what gives a plan is offered', async () => {
    db.broadcasts = false;
    await open('SeveralActions', { ids: FOUR });
    expect(screen.queryAllByTestId(/^several-(?!actions)/).map((r) => r.props.testID)).toEqual(['several-program', 'several-workout', 'several-meal-plan']);
    await act(async () => ref.goBack());
    expect(screen.getByTestId('lookup-select')).toBeTruthy();
  });

  it('2: a program: the order of the server, one without workouts cannot be given, and a tap opens its page for the picked', async () => {
    db.programs = [program('p2', 'New one', 0), program('p1', 'Strength foundations')];
    await open('SeveralActions', { ids: FOUR });
    await press('several-program');
    await waitFor(() => screen.getByTestId('choose-p1'));
    expect(screen.getAllByTestId(/^choose-/).map((r) => r.props.accessibilityLabel)).toEqual(['New one, No workouts yet', 'Strength foundations, 6 weeks x 4 days']);
    expect(screen.queryByTestId('choose-search')).toBeNull();
    await press('choose-p2');
    expect(pages().at(-1)).toBe('SeveralChoose');
    await press('choose-p1');
    expect([pages().at(-1), ref.getCurrentRoute()?.params]).toEqual(['ProgramAssign', { programId: 'p1', clientIds: FOUR }]);
  });

  it('LAST-MENDS 5: "Give program" from New clients: Back is the Home', async () => {
    await open('SeveralChoose', { kind: 'program', ids: ['c1'], from: 'home' });
    await act(async () => ref.goBack());
    expect([ref.getCurrentRoute()?.name, pages()]).toEqual(['CommandCenter', ['ClientsList']]);
  });

  it('2: every page of the programs is read', async () => {
    mockGet.mockImplementation(async (_url: string, more?: { params?: { cursor?: string } }) => ({ data: more?.params?.cursor ? { items: [program('p9', 'Older')], next_cursor: null, goal_tags: [] } : { items: [program('p1', 'Newest')], next_cursor: 'x', goal_tags: [] } }));
    await open('SeveralChoose', { kind: 'program', ids: FOUR });
    await waitFor(() => screen.getByTestId('choose-p9'));
    expect(screen.getAllByTestId(/^choose-/)).toHaveLength(2);
  });

  it('2: a day plan: from eight on there is a search', async () => {
    db.plans = [...Array.from({ length: 7 }, (_, i) => plan(`d${i}`, `Day ${i}`)), plan('lean', 'Lean week')];
    await open('SeveralActions', { ids: FOUR });
    await press('several-meal-plan');
    await waitFor(() => screen.getByTestId('choose-search'));
    expect(label('choose-lean')).toBe('Lean week, 1 meal · 2,050 kcal a day');
    await fireEvent.changeText(screen.getByTestId('choose-search'), 'lean');
    expect(screen.getAllByTestId(/^choose-(?!search)/)).toHaveLength(1);
    await press('choose-lean');
    expect([pages().at(-1), ref.getCurrentRoute()?.params]).toEqual(['MealPlanAssign', { planId: 'lean', clientIds: FOUR }]);
  });

  it.each([['program', 'No programs yet.', 'ProgramForm'], ['workout', 'No saved workouts yet.', 'CoachWorkoutBuilder'], ['meal', 'No day plans yet.', 'DayPlanBuilder']] as const)('2: no %s: it says so only after a finished read, and Make one leads to its page', async (kind, none, page) => {
    db.programs = []; db.plans = []; db.workouts = [];
    await open('SeveralChoose', { kind, ids: FOUR });
    expect(screen.getByText(none)).toBeTruthy();
    await press('choose-make');
    expect(ref.getRootState().routes[1]).toMatchObject({ name: 'Templates', params: { screen: page, initial: false } });
  });

  it('2: a list that did not load is not an empty one', async () => {
    db.fail = '/coach/daily-meal-plans';
    await open('SeveralChoose', { kind: 'meal', ids: FOUR });
    expect(screen.getByText('Your meal plans didn’t load.')).toBeTruthy();
    expect(screen.queryByTestId('choose-make')).toBeNull();
    db.fail = '';
    await fireEvent.press(screen.getByText('Try again'));
    await waitFor(() => screen.getByTestId('choose-lean'));
  });
});

describe('3: a program', () => {
  const start = nextMonday(new Date());
  it('3: only the picked, ticked; Show all clients brings the rest; the request field by field; then the result', async () => {
    await open('ProgramAssign', { programId: 'p1', clientIds: ['maya', 'ben'] });
    expect(screen.getAllByRole('checkbox').map((r) => [r.props.accessibilityLabel, r.props.accessibilityState.checked])).toEqual([['Ben Carter', true], ['Maya Chen', true]]);
    await fireEvent.press(screen.getByText('Show all clients'));
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);
    expect(screen.queryByText('Show all clients')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Ana Lopez'));
    await fireEvent.press(screen.getByLabelText('Assign to 3 clients'));
    await settle();
    expect(gives()).toEqual([['/v1/coach/programs/p1/assign', { client_ids: ['maya', 'ben', 'ana'], start_date: toIsoDate(start), allow_repeat: undefined }, { headers: { 'Idempotency-Key': expect.any(String) } }]]);
    expect(pages()).toEqual(['ClientsList', 'SeveralGiven']);
    expect(screen.getByTestId('given-title').props.children).toBe('Given to 3 clients');
    expect(people()[0]).toEqual(['maya', `Maya Chen, From ${said(toIsoDate(start))}`]);
  });

  it('3, 7: a fault of the server: its reference is not read out, and Try again sends that one under the same key', async () => {
    mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'maya', status: 'assigned' }, { client_id: 'ben', ...FAULT }] } });
    await open('ProgramAssign', { programId: 'p1', clientIds: ['maya', 'ben'] });
    await fireEvent.press(screen.getByLabelText('Assign to 2 clients'));
    await settle();
    expect(people()).toEqual([['ben', 'Ben Carter, Something went wrong. Not given.'], ['maya', expect.stringContaining('Maya Chen, From ')]]);
    await press('given-again-ben');
    await settle();
    const [first, second] = gives();
    expect(second[1].client_ids).toEqual(['ben']);
    expect(second[2]).toEqual(first[2]);
    expect(screen.getByTestId('given-title').props.children).toBe('Given to 2 clients');
  });

  it('8: ten presses in one moment send a program once', async () => {
    await open('ProgramAssign', { programId: 'p1', clientIds: ['maya', 'ben'] });
    const button = screen.getByLabelText('Assign to 2 clients');
    await act(async () => { for (let i = 0; i < 10; i += 1) button.props.onClick?.({ stopPropagation: () => undefined }); });
    await settle();
    expect(gives()).toHaveLength(1);
  });

  it('9: who left the list since the picking is named, not counted and not asked for', async () => {
    await open('SeveralActions', { ids: FOUR });
    db.clients = [MAYA, ANA, OMAR];
    await act(async () => ref.navigate('ClientsStack', { screen: 'ProgramAssign', params: { programId: 'p1', clientIds: FOUR } }));
    await settle();
    expect(read(screen.getByTestId('assign-left'))).toBe('Ben CarterNot on your list any more');
    expect(screen.getByText('3 selected')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Assign to 3 clients'));
    await settle();
    expect(gives()[0][1].client_ids).toEqual(['maya', 'ana', 'omar']);
    expect([screen.getByTestId('given-title').props.children, people().at(-1)]).toEqual(['Given to 3 clients', ['ben', 'Ben Carter, Not on your list any more']]);
  });

  it('3: without the picked it is the page it was: everybody, nobody ticked, its own results', async () => {
    await open('ProgramAssign', { programId: 'p1' });
    expect(screen.getAllByRole('checkbox').filter((r) => r.props.accessibilityState.checked)).toEqual([]);
    expect(screen.queryByText('Show all clients')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Maya Chen'));
    await fireEvent.press(screen.getByLabelText('Assign to 1 client'));
    await settle();
    expect(pages().at(-1)).toBe('ProgramAssign');
    expect(screen.getAllByText('1 assigned')).toHaveLength(2); // the heading and the foot
  });

  it.each([['not_your_client', 'This person is not on your client list, so the program was not assigned.'], ['client_not_found', 'This client account no longer exists.']])('GIVE-REASON-M 5: opened from Programs, %s reads the sentence of the server', async (code, message) => {
    mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'maya', status: 'failed', code, message }] } });
    await open('ProgramAssign', { programId: 'p1' });
    await fireEvent.press(screen.getByLabelText('Maya Chen'));
    await fireEvent.press(screen.getByLabelText('Assign to 1 client'));
    await settle();
    expect([screen.getAllByText(message).length, screen.getByLabelText(`Maya Chen, ${message}`).props.accessibilityRole]).toEqual([1, 'checkbox']);
  });
});

describe('4: a meal plan', () => {
  it('4: the title, the picked as a list, who has it already left out of the request and of the number', async () => {
    db.runs = { lean: [on('ana')], cut: [on('maya', '2026-10-01', plus(6))] };
    await openMeal();
    expect([screen.getByText('Give a meal plan'), screen.getByText('Lean week · 2,050 kcal a day')]).toHaveLength(2);
    expect(screen.queryAllByRole('radio').filter((r) => String(r.props.testID).startsWith('client-'))).toEqual([]);
    const until = new Date(`${plus(6)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const nuts = within(screen.getByTestId('person-maya')).getByText(/nut/i).props.children;
    expect(people()).toEqual([
      ['maya', `Maya Chen, food limits: ${String(nuts).toLowerCase()}, On Cutting until ${until}`],
      ['omar', 'Omar Reyes, has not said yet what to avoid, No meal plan now'],
      ['ben', 'Ben Carter, No meal plan now'],
      ['ana', 'Ana Lopez, Has it already'],
    ]);
    expect(label('give-submit')).toBe('Give to 3 clients');
    await press('give-submit');
    await settle();
    expect(gives()).toEqual([['/coach/daily-meal-plans/lean/assignments/several', { client_ids: ['maya', 'omar', 'ben'], starts_on: today }]]);
    expect(people().at(-1)).toEqual(['ana', 'Ana Lopez, Has it already']);
    expect(screen.getByTestId('given-title').props.children).toBe('Given to 3 clients');
  });

  it('4: a chosen start and length go along, and who has it on other days gets it', async () => {
    db.runs = { lean: [on('ana', '2026-10-01', plus(0))] };
    await openMeal(['ana']);
    expect(screen.getByText('Everyone has it already.')).toBeTruthy();
    expect(screen.queryByTestId('give-submit')).toBeNull();
    const chips = within(screen.getByLabelText('Starts')).getAllByRole('radio');
    await fireEvent.press(chips[2]);
    await fireEvent.press(within(screen.getByLabelText('Ends')).getByText('2 weeks'));
    expect(label('give-submit')).toBe('Give to 1 client');
    await press('give-submit');
    await settle();
    expect(gives()[0][1]).toEqual({ client_ids: ['ana'], starts_on: plus(2), ends_on: plus(15) });
  });

  it('4: the food limits of the picked are said before the press and never block it', async () => {
    await openMeal();
    const note = read(screen.getByTestId('food-limits'));
    expect(note).toMatch(/Maya: .*nut.*dairy.*\. Omar has not said yet\./);
    expect(note).not.toMatch(/Ben|Nina/);
    expect(screen.getByTestId('give-submit').props.accessibilityState.disabled).toBe(false);
  });

  it('4: past midnight between the look and the press: the day that was shown goes out, and the result says it', async () => {
    jest.useFakeTimers({ now: new Date(2027, 0, 11, 23, 58), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance', 'hrtime', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
    await openMeal(['ben']);
    expect(within(screen.getByLabelText('Starts')).getAllByRole('radio')[0].props.accessibilityState.checked).toBe(true);
    jest.setSystemTime(new Date(2027, 0, 12, 0, 3));
    await press('give-submit');
    await settle();
    expect(gives()[0][1]).toEqual({ client_ids: ['ben'], starts_on: '2027-01-11' });
    expect(people()[0][1]).toBe('Ben Carter, From Mon, Jan 11');
  });

  it('4: nobody has one: one quiet sentence', async () => {
    await openMeal(['ben', 'ana']);
    expect(screen.getByText('No food limits named.')).toBeTruthy();
  });

  it('4: from five on they are counted, and their rows stand first', async () => {
    const eaters = Array.from({ length: 6 }, (_, i) => client(`n${i}`, `Nut ${i}`, { ...SIGNED_UP, dietary_restrictions: ['nuts'] }));
    db.clients = [BEN, ANA, ...eaters];
    await openMeal(['ben', 'ana', ...eaters.map((c) => c.id)]);
    expect(screen.getByText(/6 of 8 have food limits\./)).toBeTruthy();
    expect(people().slice(0, 6).every(([id]) => id.startsWith('n'))).toBe(true);
  });

  it('4: a profile that is not there reads as not said, one that was not understood as not read', async () => {
    db.clients = [client('ana', 'Ana Lopez', null), client('ben', 'Ben Carter', { dietary_restrictions: 7 })];
    await openMeal(['ana', 'ben']);
    expect(people().map(([, words]) => words)).toEqual(expect.arrayContaining(['Ana Lopez, has not said yet what to avoid, No meal plan now', 'Ben Carter, food limits could not be read, No meal plan now']));
  });

  it('4: the food limits could not be read: it says so, and the press waits for Try again', async () => {
    db.fail = 'roster';
    await openMeal();
    expect(screen.getByText('The food limits could not be read.')).toBeTruthy();
    expect(screen.getByTestId('give-submit').props.accessibilityState.disabled).toBe(true);
    await press('give-submit');
    expect(gives()).toHaveLength(0);
    db.fail = '';
    await fireEvent.press(within(screen.getByTestId('food-limits')).getByText('Try again'));
    await settle();
    expect(screen.getByTestId('give-submit').props.accessibilityState.disabled).toBe(false);
  });

  it('9: who left the list since the picking is named before the press, not counted and not asked for; the others are given', async () => {
    await open('SeveralActions', { ids: FOUR });
    db.clients = [MAYA, ANA, OMAR];
    await act(async () => ref.navigate('ClientsStack', { screen: 'MealPlanAssign', params: { planId: 'lean', clientIds: FOUR } }));
    await settle();
    expect(people().at(-1)).toEqual(['ben', 'Ben Carter, Not on your list any more']);
    expect(label('give-submit')).toBe('Give to 3 clients');
    await press('give-submit');
    await settle();
    expect(gives()[0][1].client_ids).toEqual(['maya', 'omar', 'ana']);
    expect([screen.getByTestId('given-title').props.children, people().at(-1)]).toEqual(['Given to 3 clients', ['ben', 'Ben Carter, Not on your list any more']]);
  });

  it('9: only who left was picked: no button, and nothing untrue at the foot', async () => {
    await open('SeveralActions', { ids: ['ben'] });
    db.clients = [MAYA, ANA, OMAR];
    await act(async () => ref.navigate('ClientsStack', { screen: 'MealPlanAssign', params: { planId: 'lean', clientIds: ['ben'] } }));
    await settle();
    expect(people()).toEqual([['ben', 'Ben Carter, Not on your list any more']]);
    expect(screen.queryAllByTestId(/^give-/)).toEqual([]);
  });

  it('7: two clients with one whole name are told apart by their email, before the press and after it', async () => {
    db.clients = [ANA, client('ana2', 'Ana Lopez'), BEN];
    await openMeal(['ana', 'ana2', 'ben']);
    const names = () => people().map(([, words]) => words.split(',')[0]);
    expect(names()).toEqual(['Ana Lopez (ana@example.com)', 'Ana Lopez (ana2@example.com)', 'Ben Carter']);
    expect(within(screen.getByTestId('person-ana')).getByText('AL')).toBeTruthy();
    await press('give-submit');
    await settle();
    expect(names()).toEqual(['Ana Lopez (ana@example.com)', 'Ana Lopez (ana2@example.com)', 'Ben Carter']);
  });

  it('4: the press waits until the plans of everyone are read', async () => {
    const answers = mockGet.getMockImplementation()!;
    mockGet.mockImplementation((url: string) => (url.endsWith('/cut/assignments') ? new Promise(() => undefined) : answers(url)));
    await openMeal();
    expect(screen.getByTestId('give-submit').props.accessibilityState.disabled).toBe(true);
    await press('give-submit');
    expect(gives()).toHaveLength(0);
  });

  it('4: without the picked it is the page it was', async () => {
    await open('MealPlanAssign', { planId: 'lean' });
    expect(screen.getAllByText('Assign to a client').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId(/^client-/)).toHaveLength(5);
    expect(screen.queryAllByTestId(/^person-|^give-/)).toEqual([]);
  });
});

describe('5: a workout', () => {
  it('5: the list, then one day for the picked: the request field by field, and the result says that day', async () => {
    await open('SeveralActions', { ids: FOUR });
    await press('several-workout');
    await waitFor(() => screen.getByTestId('choose-w1'));
    expect(screen.getAllByTestId(/^choose-/).map((r) => r.props.accessibilityLabel)).toEqual(['Upper body, 5 exercises · about 45 min', 'Empty one, No exercises yet']);
    await press('choose-w1');
    expect(ref.getCurrentRoute()?.params).toEqual({ planId: 'w1', name: 'Upper body', clientIds: FOUR });
    expect(people().map(([, words]) => words)).toEqual(['Maya Chen', 'Ben Carter', 'Ana Lopez', 'Omar Reyes']);
    const chips = within(screen.getByLabelText('Day')).getAllByRole('radio');
    expect(chips.slice(0, 2).map((c) => c.props.accessibilityLabel)).toEqual(['Today', 'Tomorrow']);
    await fireEvent.press(chips[1]);
    expect(label('give-submit')).toBe('Give to 4 clients');
    await press('give-submit');
    await settle();
    expect(gives()).toEqual([['/workout-plans/w1/assignments/several', { client_ids: FOUR, scheduled_for: plus(1) }]]);
    expect(people()[0][1]).toBe(`Maya Chen, On ${said(plus(1))}`);
    expect(pages()).toEqual(['ClientsList', 'SeveralActions', 'SeveralChoose', 'SeveralGiven']);
  });

  it('5, 7: a fault of the server: its reference is not read out, and Try again sends that one', async () => {
    mockPost.mockResolvedValueOnce({ data: { results: [{ client_id: 'maya', status: 'assigned' }, { client_id: 'ben', ...FAULT }] } });
    await open('GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: ['maya', 'ben'] });
    await press('give-submit');
    await settle();
    expect(people()[0]).toEqual(['ben', 'Ben Carter, Something went wrong. Not given.']);
    await press('given-again-ben');
    await settle();
    expect(gives()[1][1]).toEqual({ client_ids: ['ben'], scheduled_for: today });
  });

  it('8, 9: ten presses in one moment send one request; who left the list keeps the name of the picking, two of one name show their email', async () => {
    db.clients = [ANA, client('ana2', 'Ana Lopez'), BEN];
    await open('GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: ['ana', 'ana2', 'ben'] });
    await act(async () => useCoachStore.setState({ clients: useCoachStore.getState().clients.filter((c) => c.id !== 'ben') }));
    expect(people().map(([, words]) => words)).toEqual(['Ana Lopez (ana@example.com)', 'Ana Lopez (ana2@example.com)', 'Ben Carter, Not on your list any more']);
    expect(label('give-submit')).toBe('Give to 2 clients');
    const button = screen.getByTestId('give-submit');
    await act(async () => { for (let i = 0; i < 10; i += 1) button.props.onClick?.({ stopPropagation: () => undefined }); });
    await settle();
    expect(gives().map((c) => c[1].client_ids)).toEqual([['ana', 'ana2']]);
    expect(people().at(-1)).toEqual(['ben', 'Ben Carter, Not on your list any more']);
  });

  it('5: archived meanwhile, each reads it', async () => {
    mockPost.mockRejectedValue({ response: { status: 404, data: { message: 'Workout plan not found' } } });
    await open('GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: ['ben'] });
    await press('give-submit');
    await settle();
    expect(people()).toEqual([['ben', 'Ben Carter, This workout was archived.']]);
  });
  it('5: GIVE-REASON-M: a 404 in other words is not told as archived', async () => {
    mockPost.mockRejectedValue({ response: { status: 404, data: { message: 'Cannot POST /v1/workout-plans/w1/assignments/several' } } });
    await open('GiveWorkout', { planId: 'w1', name: 'Upper body', clientIds: ['ben'] });
    await press('give-submit');
    await settle();
    expect(people()).toEqual([['ben', 'Ben Carter, Something went wrong. Not given.']]);
  });
});

describe('7 to 10: who got it', () => {
  const mixed = { data: { results: [
    { client_id: 'maya', status: 'assigned', also_on: { name: 'Cutting', ends_on: '2027-01-17' } },
    { client_id: 'omar', ...FAULT },
    { client_id: 'ben', ...FAULT },
    { client_id: 'ana', status: 'failed', code: 'not_your_client', message: 'This person is not on your client list, so nothing was given.' },
  ] } };

  it('7, 9: two of four could not be given: Try 2 again takes these alone; who left says so and has no button', async () => {
    mockPost.mockResolvedValueOnce(mixed);
    await openMeal();
    await press('give-submit');
    await settle();
    expect(screen.getByTestId('given-title').props.children).toBe('Given to 1 of 4');
    expect(people().slice(0, 3).map(([id]) => id).sort()).toEqual(['ana', 'ben', 'omar']);
    expect(people()[3][1]).toBe(`Maya Chen, From ${said(today)}. Also on Cutting until Jan 17.`);
    expect(screen.getAllByText('Something went wrong. Not given.')).toHaveLength(2);
    expect(screen.queryByText(/reference/)).toBeNull();
    expect(screen.getByText('This person is not on your client list, so nothing was given.')).toBeTruthy();
    expect(screen.queryByTestId('given-again-ana')).toBeNull();
    expect(label('given-again')).toBe('Try 2 again');
    await press('given-again');
    await settle();
    expect(gives()[1][1]).toEqual({ client_ids: ['omar', 'ben'], starts_on: today });
    expect([screen.getByTestId('given-title').props.children, screen.queryByTestId('given-again')]).toEqual(['Given to 3 of 4', null]);
    await press('given-done');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(screen.queryByTestId('lookup-given')).toBeNull(); // seen already
  });

  it('8: ten presses send once; after a lost answer it reads who has it', async () => {
    mockPost.mockRejectedValueOnce(network());
    await openMeal();
    const button = screen.getByTestId('give-submit');
    await act(async () => { for (let i = 0; i < 10; i += 1) button.props.onClick?.({ stopPropagation: () => undefined }); });
    await settle();
    expect(gives()).toHaveLength(1);
    expect(screen.getAllByText('No answer came back. Try again, nobody gets it twice.')).toHaveLength(4);
    mockPost.mockImplementationOnce(async (_u: string, body: { client_ids: string[] }) => ({ data: { results: body.client_ids.map((client_id) => ({ client_id, status: 'already_assigned' })) } }));
    await press('given-again');
    await settle();
    expect(screen.getByTestId('given-title').props.children).toBe('4 have it');
    expect(screen.getAllByText('Has it already')).toHaveLength(4);
  });

  it('a plan archived meanwhile: each reads it, and Back is the list to choose from', async () => {
    mockPost.mockRejectedValue({ response: { status: 404, data: { message: 'Daily meal plan not found' } } });
    await open('SeveralChoose', { kind: 'meal', ids: FOUR });
    await press('choose-lean');
    await settle();
    await press('give-submit');
    await settle();
    expect(screen.getAllByText('This day plan was archived.')).toHaveLength(4);
    await act(async () => ref.goBack());
    expect(pages().at(-1)).toBe('SeveralChoose');
  });

  it('10: Back in the middle: it goes on to its end, and the client list says so until What happened is opened', async () => {
    const many = Array.from({ length: 60 }, (_, i) => client(`m${i}`, `Client ${i}`));
    db.clients = many;
    const answer: ((v: unknown) => void)[] = [];
    mockPost.mockImplementation(() => new Promise((ok) => { answer.push(ok); }));
    await openMeal(many.map((c) => c.id));
    await press('give-submit');
    await settle();
    expect([screen.getByTestId('given-title').props.children, screen.getByTestId('given-done').props.accessibilityState.busy]).toEqual(['Giving 50 of 60', true]);
    await act(async () => ref.goBack());
    expect(pages()).toEqual(['ClientsList']);
    expect(screen.queryByTestId('lookup-given')).toBeNull();
    const ok = (ids: string[], bad: string[] = []) => ({ data: { results: ids.map((client_id) => (bad.includes(client_id) ? { client_id, status: 'failed', message: 'Try later.' } : { client_id, status: 'assigned' })) } });
    await act(async () => { answer[0](ok(gives()[0][1].client_ids, ['m1', 'm2'])); });
    await settle();
    await act(async () => { answer[1](ok(gives()[1][1].client_ids)); });
    await settle();
    expect(within(screen.getByTestId('lookup-given')).getByText('Given to 58 of 60 clients.')).toBeTruthy();
    await press('lookup-given-open');
    await settle();
    expect(people().slice(0, 2).map(([id]) => id)).toEqual(['m1', 'm2']);
    await press('given-done');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(screen.queryByTestId('lookup-given')).toBeNull();
  });

  it.each([['everyone got it: the quiet line goes after six seconds', 'assigned', 'Given to 1 client.', false], ['somebody did not: it stays', 'failed', 'Given to 0 of 1 client.', true]])('10: %s', async (_name, status, line, stays) => {
    let done: (v: unknown) => void = () => undefined;
    mockPost.mockImplementation(() => new Promise((ok) => { done = ok; }));
    await openMeal(['ben']);
    await press('give-submit');
    await act(async () => ref.goBack());
    await settle();
    jest.useFakeTimers({ now: Date.now() });
    await act(async () => { done({ data: { results: [{ client_id: 'ben', status }] } }); await jest.advanceTimersByTimeAsync(10); });
    expect(screen.getByText(line)).toBeTruthy();
    await act(async () => { await jest.advanceTimersByTimeAsync(6100); });
    expect(!!screen.queryByTestId('lookup-given')).toBe(stays);
  });
});
