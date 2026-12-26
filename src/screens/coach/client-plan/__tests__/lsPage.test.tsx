/**
 * PLAN-DAY-LATER-M: one change for later days too, on the real page, exercise page, draft and navigator. Only the server,
 * the names of the exercises and the signed-in coach are made up.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, ScrollView, StyleSheet, Text } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import ClientPlanScreen from '../ClientPlanScreen';
import type { PlanDay, PlanRow, PlanWeek } from '../planTypes';
import { authEvents } from '../../../../utils/authEvents';

const mockNames: Record<string, string> = {};
let mockCoach = { id: 'sam', name: 'Sam Carter' };
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn() } }));
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: async () => ({ data: { items: [{ id: 'press', name: 'leg press', bodyPart: 'legs' }], nextCursor: null, total: 1 } }), getById: jest.fn() } }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ ...jest.requireActual('../../../../hooks/useExerciseNames'), useExerciseNames: (ids: string[]) => ({ names: Object.fromEntries(ids.filter((id) => mockNames[id]).map((id) => [id, mockNames[id]])), loading: false, bodyWeight: {} }) }));
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => mockCoach, onUserCacheChange: () => () => undefined }));

const row = (order: number, id: string, more: Partial<PlanRow> = {}): PlanRow => ({
  order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more,
});
const day = (id: string, date: string, name: string, more: Partial<PlanDay> = {}): PlanDay => ({
  id, day: date, name, type: 'strength', program: { id: 'p', name: 'Strength foundations', week: 3, weeks: 6 }, program_day: 2, state: 'open', can_change: true, version: 'v1', note: null,
  kept_earlier: false, exercises: [row(1, 'squat'), row(2, 'bench')], removed: [], ...more,
});
const TUE = day('tue', '2026-10-13', 'Full body A');
const THU = day('thu', '2026-10-15', 'Lower body', { program_day: 4 });
const NEXT = day('tue2', '2026-10-20', 'Full body A');
const ahead = (id: string, date: string, program_day: number, keys = ['squat', 'bench']) => ({ id, day: date, program_id: 'p', program_day, keys });
const AHEAD = [ahead('tue', '2026-10-13', 2), ahead('thu', '2026-10-15', 4, ['squat']), ahead('tue2', '2026-10-20', 2), ahead('tue3', '2026-10-27', 2), ahead('tue4', '2026-11-03', 2), ahead('sat', '2026-11-07', 6, ['squat'])];
const week = (days: PlanDay[] = [TUE, THU], more: Partial<PlanWeek> = {}): PlanWeek => ({ week_start: '2026-10-12', today: '2026-10-13', can: ['save', 'later'], days, ahead: AHEAD, ahead_complete: true, ...more });
const SAVED = { ...TUE, version: 'v2', exercises: [row(3, 'squat', { reps_or_duration_seconds: 11, was: { reps_or_duration_seconds: 10 } }), row(4, 'bench')] };
const answer = (changed: string[] = ['tue'], stayed: string[] = [], d: PlanDay = SAVED) => ({ data: { change_id: 'c', day: d, changed, stayed } });
const refusal = (status: number, code?: string) => Object.assign(new Error('refused'), { response: { status, data: { code } } });
const LOST = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });
const TUESDAYS = ['tue2', 'tue3', 'tue4'];
const SQUATS = ['sat', 'thu', 'tue2', 'tue3', 'tue4'];

const get = api.get as jest.Mock;
const put = api.put as jest.Mock;
let read: (asked: string, client: string) => unknown;
let client: QueryClient;
let nav: ReturnType<typeof createNavigationContainerRef>;
let toTop: jest.SpyInstance;
let foreground: Array<(s: string) => void>;
const Stack = createNativeStackNavigator();
const Elsewhere = () => <Text>Elsewhere</Text>;
const titled = (words: string) => waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent(words));
const show = async (params: object = {}) => {
  nav = createNavigationContainerRef();
  await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={nav} initialState={{ routes: [{ name: 'Clients' }, { name: 'ClientPlan', params: { clientId: 'c1', clientName: 'Jordan Reyes', ...params } }] }}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Clients" component={Elsewhere} /><Stack.Screen name="ClientPlan" component={ClientPlanScreen as React.ComponentType} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await titled('Full body A');
};
const tap = (label: string | RegExp) => fireEvent.press(screen.getByLabelText(label));
const there = (words: string | RegExp) => screen.queryAllByText(words).length;
const done = () => fireEvent.press(screen.getByTestId('plan-exercise-done'));
const more = async (name = 'Back squat') => { await tap(new RegExp(`^${name}, 3 sets of`)); await tap('Increase reps'); await done(); };
const send = () => fireEvent.press(screen.getByTestId('plan-send'));
const card = () => screen.queryByTestId('plan-send-card');
const which = () => screen.queryByTestId('plan-which-days');
const radios = () => screen.queryAllByRole('radio');
/** The rows as they are read aloud, the one that is set with a star. */
const rows = () => radios().map((r) => `${r.props.accessibilityState.checked && r.props.accessibilityState.selected ? '* ' : ''}${r.props.accessibilityLabel}`);
const pick = (kind: 'day' | 'program' | 'exercise') => fireEvent.press(screen.getByTestId(`plan-days-${kind}`));
const sent = () => put.mock.calls.map(([, body, config]) => ({ body, key: config.headers['Idempotency-Key'] }));
const also = () => sent().map((s) => s.body.also);
const later = () => { const it: { come: (a: unknown) => Promise<void> } = {} as never; const p = new Promise((yes) => { it.come = (a) => act(async () => yes(a)); }); return Object.assign(it, { p }); };
const tick = (ms = 100) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const reread = async () => { await tick(6_000); await act(async () => { foreground.forEach((f) => f('active')); }); await tick(); };
const kept = () => client.getQueryCache().findAll({ queryKey: ['coach-client-plan', 'c1'] }).map((q) => q.queryKey[2]);
const spoken = () => (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.flat();

const DAY = 'Just this day';
const WEEKLY = 'Every Tuesday from now on. 3 later workouts, until Nov 3';
const EVERY = 'Every workout with Back squat. 5 later workouts, until Nov 7';

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2031-02-03T04:05:06Z') });
  Object.assign(mockNames, { squat: 'Back squat', bench: 'Bench press', press: 'Leg press' });
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } }); // as the app's own
  read = (asked) => (asked === '2026-10-19' ? week([NEXT], { week_start: asked }) : week());
  get.mockReset().mockImplementation(async (url: string, config?: { params?: { week?: string } }) => ({ data: await read(config?.params?.week ?? 'now', url.split('/')[3]) }));
  put.mockReset().mockResolvedValue(answer());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  foreground = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, cb) => { foreground.push(cb as never); return { remove: () => { foreground = foreground.filter((f) => f !== cb); } } as never; });
  toTop = jest.spyOn((ScrollView as unknown as { prototype: Record<string, jest.Mock> }).prototype, 'scrollTo');
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

const NOT_SAVED = 'That did not save. Check your connection, then try again.';
describe('LS: refusals with picked days', () => {
  it.each<[string, unknown]>([['400', refusal(400)], ['403', refusal(403)], ['500', refusal(500)], ['409 without a known word', refusal(409, 'other')], ['an answer without the day', { data: { change_id: 'c', changed: ['tue'] } }]])('%s: says it did not save, keeps the pick, and the same tap is the same request letter by letter', async (_, how) => {
    if (how instanceof Error) put.mockRejectedValue(how); else put.mockResolvedValue(how);
    await show();
    await more();
    await pick('program');
    await send();
    expect(card()).toHaveTextContent(NOT_SAVED);
    expect(rows()).toEqual([DAY, `* ${WEEKLY}`, EVERY]);
    await send();
    expect(sent()).toHaveLength(2);
    expect(JSON.stringify(sent()[1])).toBe(JSON.stringify(sent()[0]));
    expect(sent()[0].body.also).toEqual(TUESDAYS);
  });
  it.each(['day_done', 'day_left_out', 'day_changed'])('409 %s: the pick and the change are gone, nothing is sent again', async (code) => {
    put.mockRejectedValue(refusal(409, code));
    await show();
    await more();
    await pick('exercise');
    await send();
    expect([which(), screen.queryByTestId('plan-send'), sent().length, there(NOT_SAVED)]).toEqual([null, null, 1, 0]);
    await more();
    expect(rows()[0]).toBe(`* ${DAY}`);
  });
});

it('LS: the client has moved the edited day to the next week: the page goes there, and the next choices are counted from there', async () => {
  const moved = { ...SAVED, day: '2026-10-21' };
  put.mockResolvedValue(answer(['tue', ...TUESDAYS], [], moved));
  await show();
  await more();
  await pick('program');
  read = (asked) => week(asked === '2026-10-19' ? [NEXT, moved] : [THU], { week_start: asked === '2026-10-19' ? asked : '2026-10-12', ahead: AHEAD.map((d) => (d.id === 'tue' ? { ...d, day: '2026-10-21' } : d)) });
  await send();
  await tick();
  expect(there('Wed, Oct 21')).toBe(1);
  await more();
  expect(rows()).toEqual([`* ${DAY}`, 'This workout in later weeks. 2 later workouts, until Nov 3', 'Every workout with Back squat. 3 later workouts, until Nov 7']);
});

it('LS: another coach signs in while the request with picked days runs: nothing of it is left, and the late answer says nothing', async () => {
  const it = later();
  put.mockReturnValue(it.p);
  await show();
  await more();
  await pick('program');
  await send();
  mockCoach = { id: 'kim', name: 'Kim Park' };
  await act(async () => { authEvents.emit('login'); });
  expect([which(), screen.queryByTestId('plan-send')]).toEqual([null, null]);
  await it.come(answer(['tue', ...TUESDAYS]));
  expect([card(), which(), spoken()]).toEqual([null, null, []]);
  mockCoach = { id: 'sam', name: 'Sam Carter' };
});

it('LS: the same days with one on another weekday: the pick stays, the words change, the same ids are sent', async () => {
  await show();
  await more();
  await pick('program');
  read = () => week([TUE, THU], { ahead: AHEAD.map((d) => (d.id === 'tue3' ? { ...d, day: '2026-10-28' } : d)) });
  await reread();
  expect(rows()[1]).toBe('* This workout in later weeks. 3 later workouts, until Nov 3');
  await send();
  expect(also()).toEqual([TUESDAYS]);
});

it('LS: no answer though the server did it, then "Just this day": what is said', async () => {
  put.mockRejectedValueOnce(LOST).mockRejectedValueOnce(refusal(409, 'day_changed'));
  await show();
  await more();
  await pick('program');
  await send();
  await pick('day');
  read = () => week([SAVED, THU]);
  await send();
  console.log(`LSSAID ${JSON.stringify([also(), spoken()])}`);
  expect(sent()[1].key).not.toBe(sent()[0].key);
});

it('LS C1: a read behind the page that fails, with nothing sent, takes no pick away', async () => {
  await show();
  await more();
  await pick('program');
  read = () => { throw refusal(500); };
  await reread();
  await tick(20_000);
  const before = rows();
  await send();
  console.log(`LSFAILEDREAD ${JSON.stringify([before, also()])}`);
  expect(before[1]).toBe(`* ${WEEKLY}`);
});

it('LS B1: the squat is taken out: the card does not say that a workout with its own numbers keeps them', async () => {
  await show();
  await tap(/^Back squat, 3 sets of/);
  await fireEvent.press(screen.getByText('Remove from this day'));
  expect(rows()).toEqual([`* ${DAY}`, WEEKLY, EVERY]);
  expect(which()).not.toHaveTextContent(/A workout with its own numbers keeps them\./);
});

describe('LS round 2: the mark of a week that is older than a sent change', () => {
  const FEWER = () => week([SAVED, THU], { ahead: AHEAD.filter((d) => d.id !== 'tue3') });
  const TWO = 'Every Tuesday from now on. 2 later workouts, until Nov 3';
  const marks = () => client.getQueryCache().findAll({ queryKey: ['coach-client-plan', 'c1'] }).map((q) => (q.state.data as PlanWeek | undefined)?.old ?? false);
  const open = (more_: object = {}) => act(async () => { nav.dispatch(StackActions.push('ClientPlan', { clientId: 'c1', clientName: 'Jordan Reyes', ...more_ })); });
  it.each([['this week', {}], ['its day', { day: '2026-10-13' }], ['its workout', { workoutId: 'tue' }]])('left before the read is in and opened again by %s: no old count at any moment, true ones after the read, no mark left', async (_, how) => {
    await show();
    await more();
    await pick('program');
    read = () => later().p;
    await send();
    expect(marks()).toEqual([true]);
    await act(async () => { nav.dispatch(StackActions.popToTop()); });
    const slow = later();
    read = () => slow.p;
    await open(how);
    if (screen.queryByTestId('plan-day-title')) { await more(); expect(which()).toBeNull(); }
    await slow.come(FEWER());
    await tick();
    await titled('Full body A');
    if (!screen.queryByTestId('plan-send')) await more();
    expect([rows().slice(0, 2), marks()]).toEqual([[`* ${DAY}`, TWO], [false]]);
  });
  it('the read after Send fails: nothing old stands, Send is open for this day, and the next good read brings the true counts', async () => {
    await show();
    await more();
    await pick('program');
    read = () => { throw refusal(500); };
    await send();
    await tick(20_000);
    await more();
    expect([which(), marks()]).toEqual([null, [true]]);
    read = FEWER;
    await reread();
    expect([rows().slice(0, 2), marks()]).toEqual([[`* ${DAY}`, TWO], [false]]);
  });
  it('a second Send before the first read is in goes out for its day alone, and the counts come with the read after it', async () => {
    await show();
    await more();
    await pick('program');
    read = () => later().p;
    await send();
    await more();
    expect(which()).toBeNull();
    put.mockResolvedValue(answer(['tue'], [], { ...SAVED, version: 'v3' }));
    read = FEWER;
    await send();
    await tick();
    expect([also(), sent()[1].body.version, marks()]).toEqual([[TUESDAYS, undefined], 'v2', [false]]);
    await more();
    expect(rows().slice(0, 2)).toEqual([`* ${DAY}`, TWO]);
  });
  it('refused, and the read after it fails: what stands and what goes', async () => {
    put.mockRejectedValue(refusal(409, 'day_changed'));
    await show();
    await more();
    await pick('program');
    read = () => { throw refusal(500); };
    await send();
    await tick(20_000);
    const before = rows();
    await send();
    console.log(`LSREFUSED ${JSON.stringify([before, also(), sent()[0].key === sent()[1]?.key, spoken()])}`);
    expect(there(NOT_SAVED)).toBe(1);
  });
  it('the read after Send failed, the page is left and opened again without a connection: what is seen', async () => {
    await show();
    await more();
    read = () => { throw refusal(400); };
    await send();
    await tick();
    await act(async () => { nav.dispatch(StackActions.popToTop()); });
    await open();
    await tick();
    console.log(`LSOFFLINE ${JSON.stringify([there('The plan did not load.'), !!screen.queryByTestId('plan-day-title')])}`);
    expect(which()).toBeNull();
  });
});
