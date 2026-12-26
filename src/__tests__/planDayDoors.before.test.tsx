/**
 * PLAN-DAY-DOORS-M: the two ways from a client's file into the page of the client's own days: a day of the week strip, and
 * "Edit" beside a program or a workout in "On Maya's plan now". The real file, the real page and a real navigator; only the
 * server's answers and the signed-in coach are made up.
 */
jest.mock('../screens/coach/ClientDetailScreen', () => jest.requireActual('../screens/coach/ClientDetailScreen.before'));
jest.mock('../screens/coach/client-detail/useThisWeek', () => jest.requireActual('../screens/coach/client-detail/useThisWeek.before'));
jest.mock('../screens/coach/client-detail/StyleCFile', () => jest.requireActual('../screens/coach/client-detail/StyleCFile.before'));
jest.mock('../screens/coach/client-detail/ClientPlanNow', () => jest.requireActual('../screens/coach/client-detail/ClientPlanNow.before'));
jest.mock('../screens/coach/client-detail/thisWeek', () => jest.requireActual('../screens/coach/client-detail/thisWeek.before'));
jest.mock('../screens/coach/client-plan/ClientPlanScreen', () => jest.requireActual('../screens/coach/client-plan/ClientPlanScreen.before'));
jest.mock('../screens/coach/client-plan/planWeek', () => jest.requireActual('../screens/coach/client-plan/planWeek.before'));
jest.mock('../screens/coach/client-plan/planSend', () => jest.requireActual('../screens/coach/client-plan/planSend.before'));
jest.mock('../screens/coach/client-plan/PlanExercisePage', () => jest.requireActual('../screens/coach/client-plan/PlanExercisePage.before'));
jest.mock('../screens/coach/programs/ProgramUi', () => jest.requireActual('../screens/coach/programs/ProgramUi.before'));
import { readFileSync } from 'fs';
import { join } from 'path';
import React from 'react';
import { Alert, AppState, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import { FileHead } from '../screens/coach/client-detail/StyleCFile';
import { workoutWeek } from '../screens/coach/client-detail/thisWeek';
import ClientPlanScreen from '../screens/coach/client-plan/ClientPlanScreen';
import type { ClientsStackParamList } from '../navigation/CoachNavigator';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

const mockFlags = { coachTabsV2: true };
const mockPlan = jest.fn(), mockPost = jest.fn(), mockWeek = jest.fn(), mockDays = jest.fn(), mockSummary = jest.fn();
jest.mock('../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default, semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-test', name: 'Sam Carter' }) }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false, bodyWeight: {} }) }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string, config?: { params?: { week?: string } }) => (/planned-workouts$/.test(url) ? mockPlan(url)
      : /plan-days$/.test(url) ? { data: await mockDays(url.split('/')[3], config?.params?.week ?? 'now') } : { data: [] }),
    post: (...a: unknown[]) => mockPost(...a),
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

const SPOKEN = ['Mon 28 missed', 'Tue 29 today', 'Wed 30', 'Thu 31', 'Fri 1', 'Sat 2 planned', 'Sun 3'];
const AS_BEFORE = { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 };

describe('who gets the doors', () => {
  it('the server says that this coach may change the days: seven days to tap, and Edit on each row before Remove', async () => {
    await open();
    expect(strip().map((p) => [p?.accessibilityLabel, p?.accessibilityRole, p?.accessibilityHint])).toEqual(SPOKEN.map((l) => [l, 'button', "Opens this day on Maya's plan"]));
    expect(edits()).toEqual(['Edit Strength foundations', 'Edit Hypertrophy', 'Edit Push day']);
    const part = within(screen.getByTestId('client-plan-now'));
    expect(part.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Edit Strength foundations', 'Remove', 'Edit Hypertrophy', 'Remove', 'Edit Push day', 'Remove']);
    expect(part.getAllByText('Edit').length).toBe(3); // the word on the button is short
    const look = (b: { props: Record<string, unknown> }) => { const { minHeight, borderWidth, paddingHorizontal, borderColor, backgroundColor } = StyleSheet.flatten(b.props.style as object) as Record<string, unknown>; return { minHeight, borderWidth, paddingHorizontal, borderColor, backgroundColor }; };
    expect(look(part.getAllByLabelText(/^Edit /)[0])).toEqual(look(part.getAllByLabelText('Remove')[0])); // the same button, in the quiet colour
  });
  it.each<[string, () => unknown, number]>([
    ['no', () => week({ can_edit_days: false }), 0], ['nothing: a server from before', () => week({ can_edit_days: undefined }), 3], ['a word', () => week({ can_edit_days: 'true' }), 3],
    ['a number', () => week({ can_edit_days: 1 }), 3], ['null', () => week({ can_edit_days: null }), 3],
  ])('the week says %s: the file as it was, no button and no word of it', async (_, answer, removes) => {
    mockWeek.mockResolvedValue(answer());
    await open();
    expect(strip().map((p) => [p?.accessibilityLabel, p?.accessibilityRole, p?.accessibilityHint])).toEqual(SPOKEN.map((l) => [l, 'text', undefined]));
    expect([edits(), screen.queryAllByText('Edit').length, screen.queryAllByLabelText('Remove').length]).toEqual([[], 0, removes]);
    const holder = day(0)!.parent!.parent!;
    expect(StyleSheet.flatten(holder.props.style)).toEqual(AS_BEFORE);
    await fireEvent.press(day(1)!);
    expect(pages()).toEqual(['ClientsList', 'ClientDetail']);
  });
  it('the week is still on its way, or could not be read: no strip and no Edit; the plan stands with Remove', async () => {
    mockWeek.mockReturnValue(new Promise(() => undefined));
    await open({}, 'This week');
    expect([day(0), edits()]).toEqual([null, []]);
    await cleanup();
    mockWeek.mockRejectedValue(new Error('Network Error'));
    await open();
    expect([day(0), edits(), screen.getAllByLabelText('Remove').length]).toEqual([null, [], 3]);
  });
  it('the older file, without the coach tabs, has no door', async () => {
    mockFlags.coachTabsV2 = false;
    await open();
    expect([day(0), edits(), screen.getAllByLabelText('Remove').length, mockWeek.mock.calls.length]).toEqual([null, [], 3, 0]);
  });
  it('a client with nothing planned this week and a program next month: no strip, and Edit leads in', async () => {
    mockWeek.mockResolvedValue(week({ assignments: [] }));
    mockPlan.mockResolvedValue(plan([OTHER]));
    rows = rows.filter((r) => r.program?.id === 'p2');
    await open();
    expect([day(0), edits()]).toEqual([null, ['Edit Hypertrophy']]);
    await press('Edit Hypertrophy');
    expect(inside()).toMatchObject({ title: 'Chest and back', chosen: ['Tuesday 2, planned, Chest and back'] });
  });
});

describe('the strip', () => {
  it.each([[1, TODAY, 'Full body A', 'Tuesday 29, today, Full body A'], [2, '2026-12-30', 'Rest day', 'Wednesday 30, rest day'], [4, '2027-01-01', 'Rest day', 'Friday 1, rest day'], [5, '2027-01-02', 'Push day', 'Saturday 2, planned, Push day']])(
    'day %i opens the page on that day of the client, a rest day and one of the next year too: %s', async (d, on, title, chosen) => {
      await open({}, 'This week');
      await settle(() => fireEvent.press(day(d)!));
      expect(inside()).toEqual({ params: { clientId: 'client-a', clientName: 'Maya Lopez', day: on }, title, chosen: [chosen] });
      expect(mockDays.mock.calls).toEqual([['client-a', MONDAY]]);
    });
  it('a file without any name says "the plan"', async () => {
    const parts = await render(<FileHead name="" onBack={() => undefined} onDay={() => undefined} week={workoutWeek(week().data, true)} />);
    expect(parts.getByTestId('file-day-3').props.accessibilityHint).toBe('Opens this day on the plan');
  });
  it('a pressed day gives way as the round buttons of the app do, and says itself once', async () => {
    await open();
    const flat = () => StyleSheet.flatten(day(1)!.props.style) as { opacity?: number };
    expect(flat().opacity).toBeUndefined();
    await act(async () => { day(1)!.props.onResponderGrant({ persist: () => undefined, dispatchConfig: {}, nativeEvent: { timestamp: 0, touches: [], changedTouches: [] }, currentTarget: 1 }); await jest.advanceTimersByTimeAsync(200); });
    expect(flat().opacity).toBe(0.6);
    expect(screen.getAllByLabelText('Tue 29 today')).toHaveLength(1); // the mark inside is hidden
  });
  it('a screen reader comes from the name through the week to the tabs', async () => {
    await open();
    const heard = [...screen.getAllByRole(/^(header|button|tab)$/)].map((n) => n.props.accessibilityLabel ?? n.children.join(''));
    expect(heard.slice(0, 13)).toEqual(['Back', 'More', 'Maya Lopez', ...SPOKEN, 'This week', 'Summary', 'Logs']);
  });

  const phone = (width: number, fontScale: number, onDay?: (d: string) => void) => {
    const say = (p: Placed) => p.part.props.testID as string | undefined;
    return render(<FileHead name="Maya Lopez" onBack={() => undefined} onDay={onDay} week={workoutWeek(week().data, true)} />).then((v) => {
      const all = onPhone([v.toJSON() as unknown as Part], { width, height: 844, fontScale });
      const days = all.filter((p) => /^file-day-\d$/.test(say(p) ?? ''));
      const marks = all.filter((p) => p.part.props.accessibilityRole === 'text' && SPOKEN.includes(String(p.part.props.accessibilityLabel)));
      const letters = all.filter((p) => p.part.type === 'Text' && /^[MTWFS]$/.test(String(p.part.children?.[0])));
      return { days, marks, letters, end: Math.max(...all.map((p) => p.y + p.height)) };
    });
  };
  it.each([320, 360, 390].flatMap((w) => [1, 1.3, 2].map((f) => [w, f])))('on a phone %i wide, text times %d: each button is a seventh of the strip and 44 high at least; the marks stand where they stood', async (width, fontScale) => {
    const [now, before] = [await phone(width, fontScale, () => undefined), await phone(width, fontScale)];
    const strip_ = width - 48 + 10;
    expect(now.days).toHaveLength(7);
    for (const [i, d] of now.days.entries()) {
      expect([d.width > strip_ / 7 - 0.5, d.height >= 44, d.x >= 0, d.x + d.width <= width]).toEqual([true, true, true, true]);
      if (i) expect(Math.abs(d.x - now.days[i - 1].x - now.days[i - 1].width)).toBeLessThan(0.5); // no gap between two days
    }
    const centres = (at: Placed[]) => at.map((p) => p.x + p.width / 2);
    expect([now.marks.length, before.marks.length, now.letters.length]).toEqual([7, 7, 7]);
    // At 320 the strip of before hung 8 points into the right margin; now it stands even.
    const moved = Math.max(...centres(now.marks).map((x, i) => Math.abs(x - centres(before.marks)[i])));
    expect(moved).toBeLessThan(width === 390 ? 0.7 : width === 360 ? 2.5 : 5.5);
    expect(now.marks.map((p) => p.y)).toEqual(before.marks.map((p) => p.y));
    expect(now.letters.map((p) => p.y)).toEqual(before.letters.map((p) => p.y));
    expect(now.end).toBe(before.end);
  });
});

describe('Edit', () => {
  const at = (name: string) => press(`Edit ${name}`);
  it('a program opens on its next open day, with that workout: this week', async () => {
    await open();
    await at('Strength foundations');
    expect(inside()).toEqual({ params: { clientId: 'client-a', clientName: 'Maya Lopez', programId: 'p1', day: '2027-02-04' }, title: 'Full body A', chosen: ['Tuesday 29, today, Full body A'] });
  });
  it('in whatever week it lies, and the other program that stands beside it is left alone', async () => {
    await open();
    await at('Hypertrophy');
    expect(inside()).toMatchObject({ title: 'Chest and back', chosen: ['Tuesday 2, planned, Chest and back'] });
    expect(mockDays.mock.calls.map(([, w]) => w)).toEqual(['now', '2027-02-01']);
  });
  it('two workouts on that day: the one of the program is open', async () => {
    rows = [row('extra', TODAY, 'Mobility', null), ...rows];
    await open();
    await at('Strength foundations');
    expect(inside()).toMatchObject({ title: 'Full body A', chosen: ['Tuesday 29, today, 2 workouts'] });
  });
  it.each<[string, Row[], string, string]>([
    ['the last one of that week that can still be changed', [row('a', '2026-12-14', 'Upper body', 'p1'), row('b', '2026-12-16', 'Lower body', 'p1'), row('c', '2026-12-18', 'Full body A', 'p1', 'left_out')], '2026-12-18', 'Lower body'],
    ['this week', [row('mon', '2026-12-28', 'Upper body', 'p1'), row('x', TODAY, 'Mobility', null)], '2026-12-28', 'Upper body'],
    ['none can be changed: its last day', [row('c', '2026-12-18', 'Full body A', 'p1', 'left_out')], '2026-12-18', 'Full body A'],
  ])('only missed ones are left: %s', async (_, all, last_on, title) => {
    rows = all;
    mockPlan.mockResolvedValue(plan([program({ last_on, left: 1 })]));
    await open();
    await at('Strength foundations');
    expect(inside().title).toBe(title);
  });
  it('more workouts are planned than the server names: the week of its last day', async () => {
    rows = [row('tue', TODAY, 'Mobility', null), row('far', '2027-02-02', 'beyond the 200', 'p1')];
    aheadComplete = false;
    mockPlan.mockResolvedValue(plan([program({ last_on: '2027-02-02' })]));
    await open();
    await at('Strength foundations');
    expect(inside()).toMatchObject({ title: 'beyond the 200', chosen: ['Tuesday 2, planned, beyond the 200'] });
  });
  it('a program taken off on another phone a moment ago: its last day, which is a rest day now', async () => {
    await open();
    rows = rows.filter((r) => r.program?.id !== 'p2');
    await at('Hypertrophy');
    expect(inside()).toMatchObject({ title: 'Rest day', chosen: ['Thursday 11, rest day'] });
  });
  it('a slow answer, or none: never a rest day in between', async () => {
    await open();
    let come: (w: unknown) => void = () => undefined;
    mockDays.mockImplementation((id: string, asked: string) => (asked === 'now' ? daysOf(id, asked) : new Promise((yes) => { come = yes; })));
    await at('Hypertrophy');
    expect([screen.queryByText('Rest day'), !!screen.getByLabelText('Loading'), !!screen.getByLabelText('Tuesday 2')]).toEqual([null, true, true]);
    await settle(() => come(daysOf('client-a', '2027-02-01')));
    expect(inside().title).toBe('Chest and back');
    await back();
    client.clear();
    mockDays.mockRejectedValue(new Error('Network Error'));
    await at('Hypertrophy');
    for (let i = 0; i < 6; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(1_000); });
    expect([screen.queryByText('Rest day'), !!screen.getByText('The plan did not load.')]).toEqual([null, true]);
  });
  it('a single workout opens on its day, that one open; moved by the client meanwhile, where it stands now', async () => {
    await open();
    await at('Push day');
    expect(inside()).toEqual({ params: { clientId: 'client-a', clientName: 'Maya Lopez', day: '2027-01-02', workoutId: 'push' }, title: 'Push day', chosen: ['Saturday 2, planned, Push day'] });
    await back();
    client.clear();
    rows = rows.map((r) => (r.id === 'push' ? { ...r, day: '2027-01-06' } : r));
    await at('Push day');
    expect(inside()).toMatchObject({ title: 'Push day', chosen: ['Wednesday 6, planned, Push day'] });
  });
  it('waits while a removal runs, and stands beside "Try again" after one that failed', async () => {
    await open();
    let fail: (e: unknown) => void = () => undefined;
    mockPost.mockReturnValue(new Promise((_, no) => { fail = no; }));
    await fireEvent.press(screen.getAllByLabelText('Remove')[0]);
    await settle((Alert.alert as jest.Mock).mock.calls[0][2][1].onPress);
    const off = () => screen.getAllByLabelText(/^Edit /).map((b) => b.props.accessibilityState.disabled);
    expect(off()).toEqual([true, true, true]);
    await at('Push day');
    expect(pages()).toEqual(['ClientsList', 'ClientDetail']);
    await settle(() => fail(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })));
    expect([off(), screen.getAllByText('Try again').length]).toEqual([[false, false, false], 1]);
  });
  it('"Show all 12" and "Remove all 12" stand as they stood, with no Edit of their own', async () => {
    mockPlan.mockResolvedValue(plan([], Array.from({ length: 12 }, (_, i) => ({ ...PUSH, id: `s${i}`, name: `Workout ${i + 1}` }))));
    await open();
    expect(edits()).toHaveLength(5);
    await press('Show all 12');
    expect([edits().length, screen.getAllByLabelText(/^Remove/).length, !!screen.getByLabelText('Remove all 12')]).toEqual([12, 13, true]);
  });
});

describe('one tap, one page, and the way back', () => {
  const twice = (label: string) => act(async () => { const { onClick } = screen.getByLabelText(label).props; for (let i = 0; i < 3; i += 1) onClick({ stopPropagation: () => undefined }); });
  it.each(['Edit Strength foundations', 'Tue 29 today'])('%s tapped three times in one moment opens one page', async (label) => {
    await open();
    await twice(label);
    await settle();
    expect(pages()).toEqual(['ClientsList', 'ClientDetail', 'ClientPlan']);
  });
  it('two doors in one moment: the first one counts', async () => {
    await open();
    const [a, b] = ['Edit Push day', 'Wed 30'].map((l) => screen.getByLabelText(l).props.onClick);
    await act(async () => { a({ stopPropagation: () => undefined }); b({ stopPropagation: () => undefined }); });
    await settle();
    expect([pages().length, inside().title]).toEqual([3, 'Push day']);
  });
  it('back on the file: the same tab, the week and the plan read again behind what stands', async () => {
    await open();
    await press('Edit Push day');
    expect([mockWeek.mock.calls.length, mockPlan.mock.calls.length]).toEqual([1, 1]);
    let come: (w: unknown) => void = () => undefined;
    mockWeek.mockReturnValue(new Promise((yes) => { come = yes; }));
    await back();
    expect([pages(), mockWeek.mock.calls.length, mockPlan.mock.calls.length]).toEqual([['ClientsList', 'ClientDetail'], 2, 2]);
    expect([!!day(0), edits().length, screen.getByLabelText('Workouts').props.accessibilityState]).toEqual([true, 3, { selected: true }]); // nothing goes while it is read
    await settle(() => come(week({ assignments: [{ day: TODAY, completed_at: '2026-12-30T01:00:00.000Z' }] })));
    expect(day(1)!.props.accessibilityLabel).toBe('Tue 29 done');
  });
  it('no other return, and not the app coming back to the front, reads the week', async () => {
    await open();
    await settle(() => ref.navigate('ClientMessages', { clientId: 'client-a', clientName: 'Maya Lopez' }));
    await back();
    await settle(() => front.forEach((cb) => cb('active')));
    expect([mockWeek.mock.calls.length, mockPlan.mock.calls.length]).toEqual([1, 3]);
    await press('Edit Push day');
    await back();
    await settle(() => ref.navigate('ClientMessages', { clientId: 'client-a', clientName: 'Maya Lopez' }));
    await back();
    expect(mockWeek.mock.calls.length).toBe(2); // once for the page, not again after it
  });
  it('that read fails: what stood stays, the doors too; the client is gone: it goes', async () => {
    await open();
    await press('Edit Push day');
    mockWeek.mockRejectedValue(new Error('Network Error'));
    await back();
    expect([!!day(0), edits().length]).toEqual([true, 3]);
    await press('Edit Push day');
    mockWeek.mockRejectedValue(refusal(403));
    await back();
    expect([day(0), edits()]).toEqual([null, []]);
  });
  it('access ends between the file and the page: the page says that the plan did not load', async () => {
    await open();
    mockDays.mockRejectedValue(refusal(403));
    await press('Edit Push day');
    expect([!!screen.getByText('The plan did not load.'), screen.queryByTestId('plan-day-title')]).toEqual([true, null]);
  });
  it('a file opened from a notice without a name gives the page the name it shows itself', async () => {
    await open({ clientName: undefined });
    expect(day(1)!.props.accessibilityHint).toBe("Opens this day on Maya's plan");
    await press('Edit Push day');
    expect(inside().params).toMatchObject({ clientName: 'Maya Lopez' });
  });
  it('three files one after the other: each opens the days of its own client', async () => {
    await open();
    for (const [clientId, clientName] of [['client-b', 'Noah Kim'], ['client-a', 'Maya Lopez'], ['client-b', 'Noah Kim']]) {
      await settle(() => ref.navigate({ name: 'ClientDetail', params: { clientId, clientName }, merge: false } as never));
      await settle(() => fireEvent.press(day(1)!));
      expect(inside().params).toEqual({ clientId, clientName, day: TODAY });
      expect(within(screen.getByTestId('plan-top')).getByText(clientName)).toBeTruthy();
      await back();
    }
    expect(mockDays.mock.calls.map(([id]) => id)).toEqual(['client-b', 'client-a']); // the third time a moment later: kept, by client
  });
});

it('the route stands beside the file in the clients\' stack, and no link from outside leads to it', () => {
  const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
  const stack = read('navigation/CoachNavigator.tsx');
  expect(stack).toMatch(/ {2}ClientDetail: .*\n(?: {2}\/\*\*.*\n)?(?: {3}\*.*\n)* {2}ClientPlan: ClientPlanParamList\['ClientPlan'\];/);
  expect(stack).toMatch(/<ClientsStack\.Screen name="ClientDetail" .*\n\s*<ClientsStack\.Screen name="ClientPlan" +component=\{ClientPlanScreen\} \/>/);
  expect(read('navigation/incomingLinks.ts')).not.toMatch(/ClientPlan\b/);
});
