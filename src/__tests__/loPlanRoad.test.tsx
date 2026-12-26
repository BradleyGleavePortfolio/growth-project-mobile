/**
 * LO-1292 round 1: a coach's whole road, from the client's file to a sent change and back, seen from outside.
 */
import React from 'react';
import { Alert, AppState, View } from 'react-native';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import { ClientPlanNow } from '../screens/coach/client-detail/ClientPlanNow';
import ClientPlanScreen from '../screens/coach/client-plan/ClientPlanScreen';
import type { ClientsStackParamList } from '../navigation/CoachNavigator';
import { onPhone, type Part } from '../testSupport/phoneScreen';

const mockFlags = { coachTabsV2: true };
const mockPlan = jest.fn(), mockPost = jest.fn(), mockWeek = jest.fn(), mockDays = jest.fn(), mockSummary = jest.fn(), mockPut = jest.fn();
jest.mock('../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default, semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-test', name: 'Sam Carter' }) }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../hooks/useExerciseNames', () => ({ ...jest.requireActual('../hooks/useExerciseNames'), useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false, bodyWeight: {} }) }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string, config?: { params?: { week?: string } }) => (/planned-workouts$/.test(url) ? mockPlan(url)
      : /plan-days$/.test(url) ? { data: await mockDays(url.split('/')[3], config?.params?.week ?? 'now') } : { data: [] }),
    post: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPut(...a),
  },
  coachApi: {
    getClientWeek: (...a: unknown[]) => mockWeek(...a),
    getClientSummary: (id: string) => mockSummary(id),
    getClientTimeline: async () => ({ data: { meals: [], checkIns: [], weights: [] } }),
    getClients: async () => ({ data: ['client-a', 'client-b'].map((id) => ({ id, name: id, role: 'student', archived_at: null })) }),
  },
}));
jest.mock('../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForClient: async () => ({ data: null }) } }));
jest.mock('../components/coach/ai-entry/AdjustForClient', () => ({ AdjustForClientEntry: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

/** The client's week, Monday Dec 28 to Sunday Jan 3; today is Tuesday the 29th. Two programs side by side, one workout by itself. */
const MONDAY = '2026-12-28', TODAY = '2026-12-29';
const row = (id: string, day: string, name: string, program: string | null, state = day < TODAY ? 'missed' : 'open') => ({
  id, day, name, type: 'strength', program: program ? { id: program, name: program === 'p1' ? 'Strength foundations' : 'Hypertrophy', week: 3, weeks: 8 } : null, program_day: 1, state,
  can_change: state === 'open' || state === 'missed', version: 'v1', note: null, kept_earlier: false, removed: [],
  exercises: [{ order: 1, exercise_external_id: 'squat', key: 'squat', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false }],
});
type Row = ReturnType<typeof row>;
const monday = (day: string) => { const d = new Date(`${day}T00:00:00Z`); return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10); };
let rows: Row[];
let aheadComplete: boolean;
/** As the server: the asked week, and every open day from today on, in order. */
const daysOf = (_client: string, asked: string) => {
  const week = asked === 'now' ? MONDAY : monday(asked);
  return {
    week_start: week, today: TODAY, can: ['save', 'later'], days: rows.filter((r) => monday(r.day) === week), ahead_complete: aheadComplete,
    ahead: rows.filter((r) => r.state === 'open' && r.name !== 'beyond the 200').map((r) => ({ id: r.id, day: r.day, program_id: r.program?.id ?? null, program_day: 1, keys: ['squat'] })),
  };
};
const program = (extra: object = {}) => ({ id: 'p1', name: 'Strength foundations', from: 'you', first_on: '2026-12-07', last_on: '2027-02-04', workouts: 24, done: 9, left: 15, missed: 1, ...extra });
const OTHER = program({ id: 'p2', name: 'Hypertrophy', first_on: '2027-02-02', last_on: '2027-03-11' });
const PUSH = { id: 'push', name: 'Push day', from: 'you', planned_on: '2027-01-02' };
const plan = (programs: object[], single_workouts: object[] = []) => ({ data: { programs, single_workouts, single_workouts_total: single_workouts.length, programs_on_same_days: 0 } });
const week = (extra: object = {}) => ({ data: { week_start: MONDAY, today: TODAY, assignments: [{ day: '2026-12-28' }, { day: TODAY }, { day: '2027-01-02' }], can_edit_days: true, ...extra } });
const refusal = (status: number) => Object.assign(new Error(String(status)), { response: { status, data: {} } });

const Stack = createNativeStackNavigator<ClientsStackParamList>();
let ref: ReturnType<typeof createNavigationContainerRef<ClientsStackParamList>>;
let client: QueryClient;
let front: Set<(s: string) => void>;
const settle = (what: () => unknown = () => undefined) => act(async () => { await what(); for (let i = 0; i < 20; i += 1) await Promise.resolve(); await jest.advanceTimersByTimeAsync(50); });
const open = async (params: object = {}, tab: 'Workouts' | 'This week' = 'Workouts') => {
  ref = createNavigationContainerRef<ClientsStackParamList>();
  const v = await render(
    <QueryClientProvider client={client}>
      <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
        <NavigationContainer ref={ref} initialState={{ routes: [{ name: 'ClientsList' }, { name: 'ClientDetail', params: { clientId: 'client-a', clientName: 'Maya Lopez', ...params } }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="ClientsList" component={() => null} />
            <Stack.Screen name="ClientDetail" component={ClientDetailScreen} />
            <Stack.Screen name="ClientPlan" component={ClientPlanScreen as React.ComponentType} />
            <Stack.Screen name="ClientMessages" component={() => null} />
          </Stack.Navigator>
        </NavigationContainer>
      </SafeAreaInsetsContext.Provider>
    </QueryClientProvider>,
  );
  await settle();
  if (tab === 'Workouts') { await fireEvent.press(v.getByLabelText('Workouts')); await settle(); }
  return v;
};
const day = (d: number) => screen.queryByTestId(`file-day-${d}`);
const strip = () => [0, 1, 2, 3, 4, 5, 6].map((d) => day(d)?.props);
const edits = () => screen.queryAllByLabelText(/^Edit /).map((b) => b.props.accessibilityLabel);
const press = async (label: string | RegExp) => { await fireEvent.press(screen.getByLabelText(label)); await settle(); };
const pages = () => ref.getRootState().routes.map((r) => r.name);
/** The page of the days that is open: what the way in told it, and what it shows. */
const inside = () => {
  const route = ref.getCurrentRoute()!;
  const page = within(screen.getByTestId('plan-day'));
  return { params: route.params, title: page.getByTestId('plan-day-title').props.children, chosen: page.getAllByRole('button').filter((b) => b.props.accessibilityState?.selected).map((b) => b.props.accessibilityLabel) };
};
const back = () => settle(() => ref.goBack());

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-30T05:30:00Z') }); // for the coach it is another day already
  mockFlags.coachTabsV2 = true;
  rows = [
    row('mon', '2026-12-28', 'Upper body', 'p1'), row('tue', TODAY, 'Full body A', 'p1'), row('push', '2027-01-02', 'Push day', null),
    row('next', '2027-01-05', 'Full body B', 'p1'), row('h1', '2027-02-02', 'Chest and back', 'p2'), row('last', '2027-02-04', 'Lower body', 'p1'), row('h2', '2027-03-11', 'Legs', 'p2'),
  ];
  aheadComplete = true;
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } }); // as the app's own
  mockPlan.mockReset().mockResolvedValue(plan([program(), OTHER], [PUSH]));
  mockPost.mockReset().mockResolvedValue({ data: { removed: 15, kept: 9 } });
  mockWeek.mockReset().mockResolvedValue(week());
  mockSummary.mockReset().mockImplementation(async (id: string) => ({ data: { client_name: id === 'client-a' ? 'Maya Lopez' : 'Noah Kim', profile: {}, today: {}, open_safety_alert: null } }));
  mockDays.mockReset().mockImplementation(async (id: string, asked: string) => daysOf(id, asked));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  front = new Set();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => { front.add(cb); return { remove: () => front.delete(cb) }; }) as never);
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });



/** A server that keeps what it was sent: every read is made from `rows`, by the rules of server main (planned-workouts-read, plan-days, getClientWeek). */
const doneNow = new Set<string>();
const keepsIt = () => {
  doneNow.clear();
  mockDays.mockImplementation(async (_: string, asked: string) => { const w = daysOf('', asked); return { ...w, days: w.days.map((d) => (doneNow.has(d.id) ? { ...d, state: 'done', can_change: false } : d)), ahead: w.ahead.filter((d) => !doneNow.has(d.id)) }; });
  mockWeek.mockImplementation(async () => week({ assignments: rows.filter((r) => monday(r.day) === MONDAY).map((r) => ({ day: r.day, completed_at: doneNow.has(r.id) || r.state === 'done' ? `${r.day}T18:00:00.000Z` : null, skipped_at: null })) }));
  mockPlan.mockImplementation(async () => {
    const isDone = (r: Row) => doneNow.has(r.id) || r.state === 'done';
    const programs = ['p1', 'p2'].flatMap((id) => { const all = rows.filter((r) => r.program?.id === id); const left = all.filter((r) => !isDone(r)); return left.length ? [{ id, name: all[0].program!.name, from: 'you', first_on: all[0].day, last_on: all[all.length - 1].day, workouts: all.length, done: all.length - left.length, left: left.length, missed: left.filter((r) => r.day < TODAY).length }] : []; });
    return plan(programs, rows.filter((r) => !r.program && !isDone(r)).map((r) => ({ id: r.id, name: r.name, from: 'you', planned_on: r.day })));
  });
  mockPut.mockReset().mockImplementation(async (url: string, sent: { version: string; exercises?: Array<{ from: number; reps_or_duration_seconds?: number }> }) => {
    const id = url.split('/').pop();
    const now = rows.find((r) => r.id === id)!;
    if (now.version !== sent.version) throw Object.assign(new Error('409'), { response: { status: 409, data: { code: 'day_changed' } } });
    const next = { ...now, version: `${now.version}+`, exercises: now.exercises.map((e, i) => { const reps = sent.exercises?.[i]?.reps_or_duration_seconds ?? e.reps_or_duration_seconds; return { ...e, reps_or_duration_seconds: reps, was: (reps === 10 ? null : { reps_or_duration_seconds: 10 }) as null }; }) };
    rows = rows.map((r) => (r.id === id ? next : r));
    return { data: { change_id: 'c', day: next, changed: [id], stayed: [] } };
  });
};
const fewer = async (times: number) => {
  await press(/^Back squat, 3 sets of/);
  for (let i = 0; i < times; i += 1) await press('Decrease reps');
  await fireEvent.press(screen.getByTestId('plan-exercise-done'));
  await settle();
};
const send = async () => { await fireEvent.press(screen.getByTestId('plan-send')); await settle(); };

describe('LO: the whole road, with a server that keeps what it was sent', () => {
  it('file, Edit, two reps fewer, Send, back, and again: the truth stands at every step, the reads are counted', async () => {
    keepsIt();
    await open();
    await press('Edit Strength foundations');
    await fewer(2);
    await send();
    expect(mockPut.mock.calls.map(([url, sent]) => [url, sent])).toEqual([['/coach/clients/client-a/plan-days/tue', { version: 'v1', exercises: [{ from: 1, reps_or_duration_seconds: 8 }] }]]);
    expect([!!screen.getByText('Changed for Maya'), !!screen.getByLabelText(/^Back squat, 3 sets of 8/)]).toEqual([true, true]);
    await back();
    expect([pages(), screen.getByLabelText('Workouts').props.accessibilityState, mockWeek.mock.calls.length, mockPlan.mock.calls.length, edits().length]).toEqual([['ClientsList', 'ClientDetail'], { selected: true }, 2, 2, 3]);
    await press('Tue 29 today');
    expect([inside().title, !!screen.getByLabelText(/^Back squat, 3 sets of 8/), screen.queryByText('Changed for Maya')]).toEqual(['Full body A', true, null]);
    doneNow.add('tue'); // the client trains it meanwhile
    await back();
    expect([day(1)!.props.accessibilityLabel, !!screen.getByText('1 of 4 workouts done, 3 left, 1 of them missed')]).toEqual(['Tue 29 done', true]);
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
    await press('Edit Strength foundations');
    expect(inside().title).toBe('Full body B'); // the next one that is open, a week later
  });
  it('a change that is not sent: Back asks once, Discard leads to the file, nothing went out', async () => {
    keepsIt();
    await open();
    await press('Tue 29 today');
    await fewer(1);
    await fireEvent.press(screen.getByTestId('plan-back'));
    await settle();
    expect([(Alert.alert as jest.Mock).mock.calls.map(([t]) => t), pages().length]).toEqual([['Discard changes?'], 3]);
    await settle((Alert.alert as jest.Mock).mock.calls[0][2][1].onPress);
    expect([pages(), mockPut.mock.calls.length, mockWeek.mock.calls.length]).toEqual([['ClientsList', 'ClientDetail'], 0, 2]);
  });
  it('back, and into the next day before the week has come: the page opens, and the week that comes late is taken', async () => {
    await open();
    await press('Tue 29 today');
    let come: (w: unknown) => void = () => undefined;
    mockWeek.mockReturnValueOnce(new Promise((yes) => { come = yes; }));
    await back();
    await press('Sat 2 planned');
    expect(inside().title).toBe('Push day');
    await settle(() => come(week({ assignments: [{ day: TODAY, completed_at: '2026-12-30T01:00:00.000Z' }] })));
    mockWeek.mockRejectedValue(new Error('Network Error'));
    await back();
    expect([day(1)!.props.accessibilityLabel, mockWeek.mock.calls.length]).toEqual(['Tue 29 done', 3]);
  });
});

describe('LO: where Edit of a program leads', () => {
  it('the program is over and one workout of an earlier week was missed (the server names the last day of all, done ones too): Edit opens a workout that can still be changed', async () => {
    rows = [row('missed', '2026-12-09', 'Upper body', 'p1'), { ...row('end', '2026-12-22', 'Lower body', 'p1', 'done') }, row('push', '2027-01-02', 'Push day', null)];
    keepsIt();
    await open();
    expect(screen.getByText('1 of 2 workouts done, 1 left, missed')).toBeTruthy();
    await press('Edit Strength foundations');
    expect(inside().title).toBe('Upper body');
  });
  it('a program that ends inside this week, its last day today: that day', async () => {
    rows = [row('mon', '2026-12-28', 'Upper body', 'p1'), row('tue', TODAY, 'Full body A', 'p1'), row('push', '2027-01-02', 'Push day', null)];
    keepsIt();
    await open();
    await press('Edit Strength foundations');
    expect(inside()).toMatchObject({ title: 'Full body A', chosen: ['Tuesday 29, today, Full body A'] });
    doneNow.add('tue');
    await back();
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
    await press('Edit Strength foundations');
    expect(inside()).toMatchObject({ title: 'Upper body', chosen: ['Monday 28, missed, Upper body'] }); // only Monday is left of it
  });
});

it.each([320, 360].flatMap((w) => [1, 1.3, 2].map((f) => [w, f])))('LO: while a removal runs Edit and Removing stand on one line and whole: %d wide, text %d', async (width, fontScale) => {
  mockPost.mockReturnValue(new Promise(() => undefined));
  const look = { heading: { fontSize: 28, lineHeight: 34 }, body: { fontSize: 16, lineHeight: 24 }, meta: { fontSize: 14, lineHeight: 20 }, rule: {} };
  const v = await render(
    <QueryClientProvider client={client}><View style={{ flex: 1, paddingHorizontal: 24 }}>
      <ClientPlanNow clientId="client-a" today={TODAY} reload={0} first="Maya" look={look} onChanged={() => undefined} onEdit={() => undefined} />
    </View></QueryClientProvider>,
  );
  await settle();
  await fireEvent.press(screen.getAllByLabelText('Remove')[0]);
  await settle((Alert.alert as jest.Mock).mock.calls[0][2][1].onPress);
  const placed = onPhone(v.container.children as unknown as Part[], { width, height: 844, fontScale });
  const at = (label: string) => placed.filter(({ part }) => part.props.accessibilityLabel === label)[0];
  const [e, r] = [at('Edit Strength foundations'), at('Removing')];
  expect([Math.abs(e.y - r.y) < 0.5, e.x >= 24, r.x + r.width <= width - 23.5, r.x - e.x - e.width >= 7.5]).toEqual([true, true, true, true]);
});
