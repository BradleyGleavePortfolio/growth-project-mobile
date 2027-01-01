/**
 * BUILDER-PICKER-M: "Add exercise" opens a page that adds several exercises at once (K3 C_picker, C_offline). The real builder in
 * the real stack, with demo answers in place of the server; the list of exercises is the one in the phone. What a web picture
 * cannot show is laid out by the phone's own engine (phoneScreen.ts). Names of people and programs are made up.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { queryClient as appClient } from '../../../services/queryClient';
import { builderRows } from '../../../testSupport/builderRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { lightTokens } from '../../../theme/tokens';
import { authEvents } from '../../../utils/authEvents';
import { exerciseById, PICKER_ROWS, pickExercises } from '../../../utils/workout/exerciseSearch';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const { addExercises, openPicker, openRow, rowsOf, tick } = builderRows({ act, fireEvent, within });

const [SQUAT, BENCH, RDL, PULL] = ['seed:legs-001', 'seed:push-001', 'seed:legs-003', 'seed:pull-001'];
const rowOf = (ex: string, i = 0) => ({
  id: `10000000-0000-4000-8000-00000000000${i}`, workout_plan_id: 'p1', exercise_external_id: ex, order: i + 1, sets: 4, reps_or_duration_seconds: 5,
  unit: 'reps', rest_seconds: 150, weight_lbs: 185, superset_group_id: null, notes: 'Pause one second.',
});
const mockEnv = { rows: [] as object[], name: 'Full body A', program: 'program-1' as string | null, autosave: true, head: 0, puts: [] as unknown[], hold: undefined as Promise<void> | undefined, read: undefined as Promise<void> | undefined };
const mockTok = () => (0xabc000 + mockEnv.head).toString(16).padStart(16, '0');
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS); // BUILDER-TOP-M: support opens once this page has gone
jest.mock('../../../services/api', () => {
  const plan = () => ({ id: 'p1', coach_id: 'c', name: mockEnv.name, type: 'strength', duration_estimate_minutes: 55, created_at: '', updated_at: '', archived_at: null, program_id: mockEnv.program, exercises: JSON.parse(JSON.stringify(mockEnv.rows)) });
  return { __esModule: true, default: {
    get: async (url: string) => { await mockEnv.read; return { data: url.endsWith('/revisions') ? { revisions: [] } : plan() }; },
    patch: async (url: string, body: { lock_token: string }) => {
      if (url.endsWith('/autosave') && body.lock_token !== mockTok()) throw Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { code: 'autosave_lock_stale', head_revision_index: mockEnv.head, lock_token: mockTok() }, headers: {} } });
      mockEnv.head += 1;
      return { data: { head_revision_index: mockEnv.head, lock_token: mockTok(), saved_at: '2026-12-25T00:00:00.000Z' } };
    },
    post: async () => ({ data: plan() }),
    put: async (_url: string, body: { rows: unknown[] }) => { mockEnv.puts.push(body.rows); await mockEnv.hold; return { data: [] }; },
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: () => new Promise(() => undefined), search: () => { throw new Error('the page asks no server'); } } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => null } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { get mwbAutosave() { return mockEnv.autosave; } }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => {
  const { Text: Sign } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) => <Sign testID={`sign-${name}`} accessible={false} style={{ fontFamily: 'ionicons', fontSize: size, lineHeight: size, color }} allowFontScaling={false}>{'\ue900'}</Sign> };
});

type Node = { type: string; props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
type View = Awaited<ReturnType<typeof render>>;
type Phone = { width: number; height: number; top: number; bottom: number };
const IPHONE: Phone = { width: 390, height: 844, top: 47, bottom: 34 };
const SMALL: Phone = { width: 375, height: 667, top: 20, bottom: 0 };
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style) ?? {}) as Record<string, any>;
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });

const Stack = createNativeStackNavigator<Record<'Programs' | 'CoachWorkoutBuilder' | 'SupportInbox', object | undefined>>();
const nav = createNavigationContainerRef<Record<'Programs' | 'CoachWorkoutBuilder' | 'SupportInbox', object | undefined>>();
let client: QueryClient;
async function open(planId: 'p1' | 'new' = 'p1', phone: Phone = IPHONE): Promise<View> {
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Programs' }, { name: 'CoachWorkoutBuilder', params: planId === 'new' ? {} : { planId } }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Programs">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
            <Stack.Screen name="SupportInbox">{() => <Text>The support inbox</Text>}</Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(500);
  return v;
}
/** The builder with its page to add from open. */
const openIt = async (planId?: 'p1' | 'new', phone?: Phone) => { const v = await open(planId, phone); await openPicker(v); await wait(100); return v; };
const box = (v: View) => v.getByLabelText('Search exercise catalog');
const type = (v: View, text: string) => act(async () => { await fireEvent.changeText(box(v), text); });
const pillsOf = (v: View) => ['picker-muscle', 'picker-equipment'].map((id) => v.getByTestId(id).props.accessibilityLabel);
const foot = (v: View) => { const { accessibilityLabel, accessibilityState } = v.getByTestId('picker-add').props; return [accessibilityLabel, !accessibilityState.disabled]; };
const heads = (v: View) => within(v.getByTestId('picker-list')).getAllByRole('header').map((h) => h.props.children);
const spoken = (v: View) => within(v.getByTestId('picker-list')).queryAllByTestId(/^pick-/).map((r) => r.props.accessibilityLabel as string);
const ticked = (v: View) => v.queryAllByRole('checkbox', { checked: true }).map((r) => r.props.testID);
const recents = (v: View) => v.queryAllByTestId(/^recent-/).map((r) => exerciseById(r.props.testID.slice(7))!.name);
const isOpen = (v: View) => !!v.queryByTestId('exercise-picker');
const choose = async (v: View, pill: 'muscle' | 'equipment', choice: string) => { await press(v.getByTestId(`picker-${pill}`)); await press(v.getByRole('radio', { name: choice })); };
const NEW = '3 \u00d7 8 \u00b7 rest 1:30';
const line = (on: boolean) => act(async () => { (NetInfo as unknown as { __setState: (s: object) => void }).__setState({ isConnected: on, isInternetReachable: on }); });
const signIn = (id: string) => act(async () => { await setUserCache({ id } as CurrentUser); });

const window0 = Dimensions.get('window');
let said: jest.SpyInstance;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  await setUserCache({ id: 'coach-1' } as CurrentUser);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockClear().mockImplementation(() => undefined);
  Object.assign(mockEnv, { rows: [rowOf(SQUAT)], name: 'Full body A', program: 'program-1', autosave: true, head: 0, puts: [], hold: undefined, read: undefined });
});
afterEach(async () => {
  await line(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});

describe('the page as it opens', () => {
  it('on the muscle of the last exercise, with the name of the workout, every row of that muscle, nothing ticked and nothing lately', async () => {
    const v = await openIt();
    expect(v.getByText('Add to Full body A').props.accessibilityRole).toBe('header');
    const legs = pickExercises(PICKER_ROWS, '', 'legs');
    expect([pillsOf(v), foot(v), heads(v), v.queryByText('Recent')]).toEqual([['Muscle: Legs', 'Equipment'], ['Add exercises', false], [`${legs.length} results`], null]);
    expect(spoken(v)[0]).toBe('Bodyweight Squat, legs, body weight');
    expect(flat(v.getByTestId('picker-mast')).backgroundColor).toBe(lightTokens.surface.masthead);
  });
  it.each([
    ['a workout with no exercise', 'Muscle: All', []], ['an old id from outside the list', 'Muscle: All', [rowOf(SQUAT), rowOf('10234', 1)]],
    ['forearms, which no choice names', 'Muscle: All', [rowOf(PICKER_ROWS.find((r) => r.muscle === 'forearms')!.id)]], ['the words of an older plan', 'Muscle: Chest', [rowOf('bench press')]],
  ])('%s: it opens on "%s"', async (_what, pill, rows) => {
    mockEnv.rows = rows;
    expect(pillsOf(await openIt())[0]).toBe(pill);
  });
  it.each([['goes to the muscle of its last exercise', null, 'Muscle: Legs'], ['stays on the muscle the coach has chosen', 'Back', 'Muscle: Back'], ['stays on all of them when the coach has chosen that', 'All muscles', 'Muscle: All']])(
    'opened before the workout has been read, it %s', async (_what, choice, pill) => {
      let read: () => void = () => undefined;
      mockEnv.read = new Promise((done) => { read = done; });
      const v = await openIt();
      expect(pillsOf(v)[0]).toBe('Muscle: All');
      if (choice) await choose(v, 'muscle', choice);
      await act(async () => { read(); });
      await wait(500);
      expect([!!v.queryByText('Add to Full body A'), pillsOf(v)[0]]).toEqual([true, pill]);
    });
  it('an exercise that an older plan keeps by its words, "bench press", is in this day too', async () => {
    mockEnv.rows = [rowOf('bench press')];
    const v = await openIt();
    await type(v, 'barbell bench press');
    expect(spoken(v)[0]).toBe('Barbell Bench Press, chest, barbell, already in this day');
  });
  it('a workout without a name is "this workout"', async () => {
    const v = await openIt('new');
    expect([!!v.queryByText('Add to this workout'), pillsOf(v)[0]]).toEqual([true, 'Muscle: All']);
  });
  it.each([['a day of a program', 'program-1', 'day'], ['a saved workout', null, 'workout']])('%s: what it holds says so, in bold and aloud, and can be ticked too', async (_what, program, word) => {
    mockEnv.program = program;
    const v = await openIt();
    await type(v, 'back squat');
    const row = v.getByTestId(`pick-${SQUAT}`);
    expect([row.props.accessibilityLabel, row.props.accessibilityRole, row.props.accessibilityState]).toEqual([`Back Squat, legs, barbell, already in this ${word}`, 'checkbox', { checked: false }]);
    expect(flat(within(row).getByText(`In this ${word}`))).toMatchObject({ fontFamily: 'Inter_600SemiBold', color: lightTokens.accentText });
    await press(row);
    await press(v.getByTestId('picker-add'));
    expect(rowsOf(v)).toHaveLength(2);
  });
});

describe('find', () => {
  it('"bench press" on a page that opened on Legs: every other muscle answers under its own heading, the bench press first', async () => {
    const v = await openIt();
    await type(v, 'bench press');
    expect([pillsOf(v)[0], heads(v), spoken(v)[0]]).toEqual(['Muscle: Legs', ['Other muscles'], 'Barbell Bench Press, chest, barbell']);
    await type(v, 'pull');
    expect([heads(v), spoken(v).slice(0, 3)]).toEqual([['2 results', 'Other muscles'], ['Cable Pull Through, legs, cable', 'Sled Pull, legs, sled', 'Pull Up, back, body weight']]);
    await type(v, 'back squat');
    expect(heads(v)[0]).toBe(`${pickExercises(PICKER_ROWS, 'back squat', 'legs').length} results`.replace(/^1 results$/, '1 result'));
  });
  it.each([['deadlift', 'Deadlift, back, barbell'], ['chin up', 'Chin Up, back, pull up bar'], ['curl', 'Dumbbell Curl, biceps, dumbbell']])(
    '"%s" on Legs: what is called just that stands first, over the rows of the muscle, and once', async (text, first) => {
      const v = await openIt();
      await type(v, text);
      const legs = pickExercises(PICKER_ROWS, text, 'legs').length;
      expect([spoken(v)[0], spoken(v)[1].split(', ')[1], heads(v)[0], spoken(v).filter((words) => words === first).length]).toEqual([first, 'legs', `${legs + 1} results`, 1]);
    });
  it('one letter answers, and "Clear search" empties the box', async () => {
    const v = await openIt();
    expect(v.queryByLabelText('Clear search')).toBeNull();
    await type(v, 'b');
    expect(spoken(v).length).toBeGreaterThan(0);
    await press(v.getByLabelText('Clear search'));
    expect([box(v).props.value, heads(v)]).toEqual(['', [`${pickExercises(PICKER_ROWS, '', 'legs').length} results`]]);
  });
  it('an equipment that hides the answer is named, and one tap lifts it; it holds for both groups', async () => {
    const v = await openIt();
    await choose(v, 'equipment', 'Kettlebell');
    expect([pillsOf(v), spoken(v)]).toEqual([['Muscle: Legs', 'Equipment: Kettlebell'], pickExercises(PICKER_ROWS, '', 'legs').filter((r) => r.equipment === 'kettlebell').map((r) => `${r.name}, legs, kettlebell`)]);
    await type(v, 'swing');
    expect(spoken(v).filter((words) => !words.endsWith('kettlebell'))).toEqual([]);
    await type(v, 'bench press');
    expect([v.getByText('No Kettlebell exercise matches “bench press”.').props.accessibilityLiveRegion, spoken(v)]).toEqual(['polite', []]);
    await press(v.getByRole('button', { name: 'All equipment' }));
    expect([pillsOf(v)[1], spoken(v)[0], box(v).props.value]).toEqual(['Equipment', 'Barbell Bench Press, chest, barbell', 'bench press']);
  });
  it('a word nobody knows: it says so and offers no way that leads nowhere; support is asked from there too', async () => {
    const v = await openIt();
    await choose(v, 'equipment', 'Kettlebell');
    await type(v, 'bensh');
    expect([!!v.getByText('No exercise matches “bensh”. Try a shorter word.'), v.queryByText('All equipment'), !!v.getByTestId('picker-support')]).toEqual([true, null, true]);
    await type(v, '');
    await choose(v, 'muscle', 'Cardio');
    expect([!!v.getByText('No Kettlebell exercise for cardio.'), !!v.getByText('All equipment')]).toEqual([true, true]);
  });
  it.each(['?', '   ', '\u{1F3CB}'])('"%s" asks for nothing: the rows of the muscle stay', async (signs) => {
    const v = await openIt();
    const before = [heads(v), spoken(v)];
    await type(v, signs);
    expect([heads(v), spoken(v)]).toEqual(before);
  });
  it('the box takes a hundred letters', async () => { expect(box(await openIt()).props.maxLength).toBe(100); });
  it('the choices: every muscle of the list, every kind of equipment, the frequent ones first; Back puts them away first', async () => {
    const v = await openIt();
    await press(v.getByTestId('picker-muscle'));
    const names = () => v.getAllByRole('radio').map((r) => r.props.accessibilityLabel);
    expect([names().slice(0, 4), v.getAllByRole('radio', { checked: true }).map((r) => r.props.accessibilityLabel)]).toEqual([['All muscles', 'Chest', 'Back', 'Shoulders'], ['Legs']]);
    expect(v.getByTestId('picker-muscle').props.accessibilityState).toEqual({ expanded: true });
    await press(v.getByTestId('picker-equipment'));
    expect(names().slice(0, 5)).toEqual(['All equipment', 'Body weight', 'Dumbbell', 'Barbell', 'Machine']);
    await fireEvent(v.getByTestId('exercise-picker'), 'requestClose');
    expect([isOpen(v), v.queryAllByRole('radio')]).toEqual([true, []]);
    await choose(v, 'muscle', 'All muscles');
    expect([pillsOf(v)[0], heads(v)]).toEqual(['Muscle: All', ['392 results']]);
  });
});

describe('tick and add', () => {
  it('ticks stay through a search and a new pill; they are added at the end in the order they were ticked, 3 sets of 8 with a rest of 1:30, and what stands there keeps what it has', async () => {
    const v = await openIt();
    await tick(v, RDL);
    expect(foot(v)).toEqual(['Add 1 exercise', true]);
    await type(v, 'pull');
    await press(v.getByTestId(`pick-${PULL}`));
    await type(v, '');
    await choose(v, 'muscle', 'Back');
    expect([foot(v), ticked(v)]).toEqual([['Add 2 exercises', true], [`pick-${PULL}`]]);
    await press(v.getByTestId('picker-add'));
    expect(isOpen(v)).toBe(false);
    expect(rowsOf(v).map((r) => [r.name, r.numbers, r.note])).toEqual([['Back Squat', '4 \u00d7 5 \u00b7 185 lb \u00b7 rest 2:30', 'Pause one second.'], ['Romanian Deadlift', NEW, ''], ['Pull Up', NEW.replace(' \u00b7', ' \u00b7 body weight \u00b7'), '']]);
    expect(said.mock.calls).toEqual([['2 exercises added', { queue: true }]]);
  });
  it('COACH-BUILDS: a hold starts in seconds, a walk as one set of 20 minutes, a lift at 3 by 8, and the client\'s words say the same', async () => {
    const v = await open();
    await addExercises(v, 'seed:core-001', 'seed:cardio-018', BENCH);
    expect(rowsOf(v).slice(1).map((r) => [r.name, r.numbers.split(' \u00b7 ')[0]])).toEqual([['Plank', '3 \u00d7 30 sec'], ['Incline Treadmill Walk', '1 \u00d7 1200 sec'], ['Barbell Bench Press', '3 \u00d7 8']]);
    await openRow(v, 1);
    expect(v.getByTestId('builder-exercise-sees').props.accessibilityLabel).toBe('Your client sees, B, Plank, 3 sets of 30 seconds');
    await wait(2_000);
    expect(mockEnv.head).toBe(1); // one save, so one step for Undo
  });
  it('COACH-BUILDS: in a new workout they are saved at once, a lift without a unit as before', async () => {
    const v = await open('new');
    await addExercises(v, 'seed:core-001', 'seed:cardio-018', BENCH);
    await wait(500);
    expect(mockEnv.puts).toEqual([[
      expect.objectContaining({ exercise_external_id: 'seed:core-001', sets: 3, reps_or_duration_seconds: 30, unit: 'seconds', rest_seconds: 90 }),
      expect.objectContaining({ exercise_external_id: 'seed:cardio-018', sets: 1, reps_or_duration_seconds: 1200, unit: 'seconds', rest_seconds: 90 }),
      expect.not.objectContaining({ unit: expect.anything() }),
    ]]);
  });
  it('a second tap takes a tick back, and the order is that of the ticks that stand', async () => {
    const v = await openIt();
    for (const id of [BENCH, PULL, RDL, BENCH, BENCH]) await tick(v, id);
    await press(v.getByTestId('picker-add'));
    expect(rowsOf(v).slice(1).map((r) => r.name)).toEqual(['Pull Up', 'Romanian Deadlift', 'Barbell Bench Press']);
  });
  it('two taps at once on the foot add once', async () => {
    const v = await openIt();
    await tick(v, PULL);
    const button = v.getByTestId('picker-add');
    await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
    expect([rowsOf(v).length, said.mock.calls.length]).toEqual([2, 1]);
  });
  it('a tap in the same moment as "Try again" of a first save that failed, before the button turns grey: not taken, the page stays with its ticks, and once the save has its answer it adds', async () => {
    const refused = () => Object.assign(new Error('400'), { isAxiosError: true, response: { status: 400, data: {}, headers: {} } });
    let refuse: () => void = () => undefined;
    const answer = () => new Promise<void>((_done, no) => { refuse = () => no(refused()); });
    mockEnv.hold = answer();
    const v = await open('new');
    await addExercises(v, SQUAT);
    await act(async () => { refuse(); });
    await wait(500);
    mockEnv.hold = answer();
    await openPicker(v); await wait(100);
    await tick(v, PULL);
    const [again, add] = [v.getByLabelText('Try again'), v.getByTestId('picker-add')];
    await act(async () => { void fireEvent.press(again); void fireEvent.press(add); });
    await wait(50);
    expect([isOpen(v), rowsOf(v).length, foot(v), said.mock.calls.length, mockEnv.puts.length]).toEqual([true, 1, ['Add 1 exercise', false], 1, 2]);
    await act(async () => { refuse(); });
    await wait(500);
    expect(foot(v)).toEqual(['Add 1 exercise', true]);
    mockEnv.hold = undefined;
    await press(v.getByTestId('picker-add'));
    expect([isOpen(v), (mockEnv.puts.at(-1) as unknown[]).length]).toEqual([false, 2]); // both are in the save it leads to
  });
  it.each([['Back', (v: View) => press(within(v.getByTestId('exercise-picker')).getByLabelText('Back'))], ['the Back of an Android phone', (v: View) => act(async () => { await fireEvent(v.getByTestId('exercise-picker'), 'requestClose'); })]])(
    '%s: nothing is added, and opened again nothing is ticked', async (_way, back) => {
      const v = await openIt();
      await tick(v, PULL);
      await back(v);
      expect([isOpen(v), rowsOf(v).length]).toEqual([false, 1]);
      await openPicker(v);
      expect([foot(v), recents(v)]).toEqual([['Add exercises', false], []]);
    });
  it('the same exercise added on two visits is two rows, each with a place of its own', async () => {
    const v = await open();
    await addExercises(v, PULL);
    await addExercises(v, PULL);
    await openRow(v, 1);
    await press(v.getByText('Remove from this day'));
    expect(rowsOf(v).map((r) => r.name)).toEqual(['Back Squat', 'Pull Up']);
  });
  it('forty at once, on a workout that held a hundred and ninety', async () => {
    mockEnv.rows = Array.from({ length: 190 }, (_, i) => ({ ...rowOf(SQUAT), id: `${i}`.padStart(8, '0') }));
    const v = await openIt();
    const forty = pickExercises(PICKER_ROWS, '', 'back').slice(0, 40).map((r) => r.id);
    for (const id of forty) await tick(v, id);
    expect(foot(v)[0]).toBe('Add 40 exercises');
    await press(v.getByTestId('picker-add'));
    expect(rowsOf(v)).toHaveLength(230);
  });
  it('the first new row is brought into sight once it is drawn', async () => {
    const v = await open();
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
    await act(async () => { await fireEvent(v.getByTestId('builder-list'), 'layout', { nativeEvent: { layout: { x: 24, y: 400, width: 342, height: 600 } } }); });
    await addExercises(v, PULL, RDL);
    const mine = to.mock.contexts.findIndex((c) => (c as unknown as ScrollView).props.testID === 'builder-page');
    expect(to.mock.calls[mine]).toEqual([{ y: 1_000 - 54, animated: false }]);
  });
  it('a new workout that is on no server yet: adding them saves it with them', async () => {
    const v = await open('new');
    expect(v.getByText('No exercises yet. Add the first one below.')).toBeTruthy();
    await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Leg day'); });
    await addExercises(v, SQUAT, PULL);
    await wait(500);
    expect(mockEnv.puts).toEqual([[SQUAT, PULL].map((id, i) => expect.objectContaining({ exercise_external_id: id, order: i + 1, sets: 3, reps_or_duration_seconds: 8, rest_seconds: 90 }))]);
  });
});

describe('Recent', () => {
  it('the ones added last, the newest first; a tap ticks, also while something is typed; another account on the phone sees none', async () => {
    const v = await openIt();
    for (const id of [RDL, PULL]) await tick(v, id);
    await press(v.getByTestId('picker-add'));
    await wait(100);
    await openPicker(v);
    await wait(100);
    expect([recents(v), v.getByText('Recent').props.accessibilityRole]).toEqual([['Pull Up', 'Romanian Deadlift'], 'header']);
    await type(v, 'squat');
    await press(v.getByTestId(`recent-${PULL}`));
    expect([ticked(v), foot(v), flat(v.getByTestId(`recent-${PULL}`)).backgroundColor]).toEqual([[`recent-${PULL}`], ['Add 1 exercise', true], lightTokens.accent]);
    await press(v.getByTestId('picker-add'));
    await wait(100);
    await signIn('coach-2');
    await openPicker(v);
    await wait(100);
    expect(recents(v)).toEqual([]);
    await fireEvent(v.getByTestId('exercise-picker'), 'requestClose');
    await signIn('coach-1');
    await openPicker(v);
    await wait(100);
    expect(recents(v)).toEqual(['Pull Up', 'Romanian Deadlift']);
  });
  it('eight are kept; an id the list no longer has is left out; two lines of them stand there and no third', async () => {
    const nine = PICKER_ROWS.slice(0, 9).map((r) => r.id);
    const v = await open();
    await addExercises(v, ...nine);
    await wait(100);
    const key = (await AsyncStorage.getAllKeys()).find((one) => /recent_exercises/.test(one))!;
    const kept = await AsyncStorage.getItem(key);
    expect([key.endsWith(':coach-1'), JSON.parse(kept!)]).toEqual([true, [...nine].reverse().slice(0, 8)]);
    await AsyncStorage.setItem(key, JSON.stringify(['seed:gone', 7, ...JSON.parse(kept!).slice(0, 6)]));
    await openPicker(v);
    await wait(100);
    expect(recents(v)).toHaveLength(6);
    // The phone says where each stands: three on the first line, two on the second.
    for (const [i, y] of [[5, 104], [0, 0], [1, 0], [2, 0], [3, 52], [4, 52]]) {
      const pill = v.queryAllByTestId(/^recent-/)[i];
      if (pill) await act(async () => { await fireEvent((pill.parent as unknown as Node).parent as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 90, height: 44 } } }); });
    }
    expect(recents(v)).toHaveLength(5);
  });
  it('no room on the phone to keep them: they are in the workout all the same', async () => {
    const v = await open();
    const { setItem } = AsyncStorage;
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation((key, value) => (/recent_exercises/.test(key) ? Promise.reject(new Error('no room')) : setItem(key, value)));
    await addExercises(v, PULL);
    await wait(100);
    expect(rowsOf(v)).toHaveLength(2);
  });
});

describe('the button of the builder', () => {
  const button = (v: View) => v.getByTestId('builder-add');
  it('is the one filled button', async () => {
    const v = await open();
    expect(flat(button(v))).toMatchObject({ backgroundColor: lightTokens.accent, minHeight: 54, borderRadius: 12 });
    expect([v.queryByTestId('builder-save'), v.queryByTestId('builder-add-line'), v.queryByLabelText('Search exercise catalog')]).toEqual([null, null, null]);
  });
  it.each([
    ['a workout that saves itself', 'p1', true, 'Adding exercises needs a connection. Changes to sets, reps and load still save.'],
    ['a new workout', 'new', true, 'Adding exercises needs a connection.'],
    ['a build without autosave', 'p1', false, 'Adding exercises needs a connection.'],
  ] as const)('without a connection, %s: it is grey, opens nothing, and the line says what is true', async (_what, planId, autosave, words) => {
    mockEnv.autosave = autosave;
    const v = await open(planId);
    await line(false);
    expect([v.getByTestId('builder-add-line').props.children, flat(button(v)).backgroundColor, button(v).props.accessibilityState.disabled]).toEqual([words, lightTokens.disabledBg, true]);
    await press(button(v));
    expect(isOpen(v)).toBe(false);
    await line(true);
    expect([v.queryByTestId('builder-add-line'), button(v).props.accessibilityState.disabled]).toEqual([null, false]);
  });
  it('the line goes while the page is open: the ticks stand, and they are added', async () => {
    const v = await openIt();
    await tick(v, PULL);
    await line(false);
    await press(v.getByTestId('picker-add'));
    expect(rowsOf(v)).toHaveLength(2);
  });
  it('"Not here? Ask support to add it." opens the support inbox; Back is the workout, with nothing added', async () => {
    const v = await openIt();
    await tick(v, PULL);
    await press(v.getByRole('button', { name: 'Not here? Ask support to add it.' }));
    await wait(500);
    expect([v.getByText('The support inbox') !== null, isOpen(v)]).toEqual([true, false]);
    await act(async () => { nav.goBack(); });
    await wait(500);
    expect([nav.getCurrentRoute()?.name, rowsOf(v).length]).toEqual(['CoachWorkoutBuilder', 1]);
  });
});

// ─── On the phone ────────────────────────────────────────────────────────────

const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
const wordsOf = (part: Part | string): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : (part.children ?? []).map(wordsOf).join(''));
const end = (p: Placed) => p.y + p.height;
const wide = (p: Placed) => p.x + p.width;
describe('on the phone', () => {
  const size = async (phone: Phone, fontScale: number) => { const w = { width: phone.width, height: phone.height, scale: 3, fontScale }; await act(async () => { Dimensions.set({ window: w, screen: w }); }); };
  /** The page as it is drawn now, laid out; each part that asks for its place is told it, until nothing moves. */
  async function laid(v: View, phone: Phone, fontScale: number) {
    let all: Placed[] = [];
    for (let i = 0; i < 4; i += 1) {
      let page = [v.toJSON()].flat().find((p) => holds(p as unknown as Part, 'exercise-picker-page')) as unknown as Part;
      while (page.props.testID !== 'exercise-picker-page') page = page.children!.find((c): c is Part => typeof c !== 'string' && holds(c, 'exercise-picker-page'))!;
      all = onPhone([page], { ...phone, fontScale });
      const at = (id: string) => all.find((p) => p.part.props.testID === id)!;
      const pills = at('picker-recent');
      const tell = (n: unknown, y: number, height: number) => act(async () => { await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: phone.width, height } }, persist: () => undefined }); });
      for (const pill of v.queryAllByTestId(/^recent-/)) await tell((pill.parent as unknown as Node).parent, at(pill.props.testID).y - pills.y, 44);
      if (pills) await tell((v.getByTestId('picker-recent').parent as unknown as Node), 0, end(pills) - all[all.indexOf(at('picker-list')) + 1].y);
      await tell(v.getByTestId('picker-list'), 0, at('picker-list').height);
    }
    return { all, at: (id: string) => all.find((p) => p.part.props.testID === id)! };
  }
  const keyboardUp = async (v: View, phone: Phone, keyboard: number) => {
    await fireEvent(v.getByTestId('exercise-picker-page'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: phone.height } }, persist: () => undefined });
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
  };
  const lately = async (...ids: string[]) => { await AsyncStorage.setItem('prefs:coach.recent_exercises:coach-1', JSON.stringify(ids)); };
  /** The names of the rows in sight, whole, where the page has put its list. */
  const inSight = ({ all, at }: Awaited<ReturnType<typeof laid>>, to: jest.SpyInstance) => {
    const list = at('picker-list');
    const content = all[all.indexOf(list) + 1];
    const mine = to.mock.contexts.flatMap((c, i) => ((c as ScrollView).props.testID === 'picker-list' ? [(to.mock.calls[i][0] as { y: number }).y] : []));
    const by = Math.min(mine[mine.length - 1] ?? 0, Math.max(0, content.height - list.height)); // the phone stops at the end of the list
    return all.filter((p) => /^pick-/.test(String(p.part.props.testID)) && p.y - by >= list.y - 0.5 && end(p) - by <= end(list) + 0.5).map((p) => wordsOf((p.part.children![0] as Part).children![0]));
  };

  it.each([['390 by 844', IPHONE, 336, 3], ['375 by 667', SMALL, 260, 2]] as const)(
    'iPhone %s with the keyboard up: "bench press" on a day that ends with a squat has its first answers in sight, under a Recent of two lines, and the foot ends over the keyboard', async (_s, phone, keyboard, least) => {
      await size(phone, 1);
      await lately(BENCH, RDL, PULL, SQUAT);
      const v = await openIt('p1', phone);
      const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
      await keyboardUp(v, phone, keyboard);
      await laid(v, phone, 1);
      await type(v, 'bench press');
      const now = await laid(v, phone, 1);
      const names = inSight(now, to);
      expect([names[0], names.length >= least]).toEqual(['Barbell Bench Press', true]);
      expect(end(now.at('picker-add'))).toBeLessThanOrEqual(phone.height - keyboard);
      expect(end(now.at('picker-foot'))).toBeLessThanOrEqual(phone.height - keyboard + 0.5);
      expect(end(now.at('picker-list'))).toBeLessThanOrEqual(now.at('picker-foot').y + 0.5);
      await act(async () => { DeviceEventEmitter.emit('keyboardWillHide', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height, width: phone.width, height: 0 } }); });
      await laid(v, phone, 1);
      expect(to).toHaveBeenLastCalledWith(expect.objectContaining({ y: 0 })); // as drawn: Recent over the answers
    });
  it('a list the coach has moved stays where it is when the keyboard goes', async () => {
    await size(IPHONE, 1);
    await lately(BENCH);
    const v = await openIt();
    await keyboardUp(v, IPHONE, 336);
    await type(v, 'squat');
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
    await fireEvent(v.getByTestId('picker-list'), 'scrollBeginDrag', { nativeEvent: { contentOffset: { x: 0, y: 90 }, contentSize: { height: 2_000, width: 390 }, layoutMeasurement: { height: 200, width: 390 } } });
    await laid(v, IPHONE, 1);
    expect(to.mock.contexts.filter((c) => (c as unknown as ScrollView).props.testID === 'picker-list')).toEqual([]);
  });
  it.each([[320, 1.3, 'Full body', 'Stability ball', 2], [390, 1, 'Legs', 'Barbell', 1], [320, 2, 'Full body', 'Suspension straps', 2]] as const)(
    '%d wide, text times %d: "Muscle: %s" and "Equipment: %s" are whole, nothing leaves the page and every button takes a thumb', async (width, fontScale, muscle, equipment, rows) => {
      const phone = { ...IPHONE, width };
      await size(phone, fontScale);
      await lately(BENCH, RDL, PULL, SQUAT);
      const v = await openIt('p1', phone);
      await tick(v, PULL);
      await type(v, '');
      await choose(v, 'muscle', muscle);
      await choose(v, 'equipment', equipment);
      const { all, at } = await laid(v, phone, fontScale);
      const pills = [at('picker-muscle'), at('picker-equipment')];
      expect(new Set(pills.map((p) => Math.round(p.y))).size).toBe(rows);
      expect(pills.every((p) => p.x >= 23.5 && wide(p) <= width - 23.5)).toBe(true);
      if (fontScale < 2) expect(all.filter((p) => p.part.type === 'Text' && /^(Muscle|Equipment): /.test(wordsOf(p.part))).map((p) => Math.round(p.height / (22 * fontScale)))).toEqual([1, 1]);
      const buttons = all.filter((p) => /^(button|checkbox)$/.test(String(p.part.props.accessibilityRole)));
      expect(buttons.filter((p) => p.width < 43.5 || p.height < 43.5 || p.x < 0 || wide(p) > width).map((p) => p.part.props.testID ?? p.part.props.accessibilityLabel)).toEqual([]);
      const marks = all.filter((p) => p.part.type === 'View' && p.width === 26 && p.height === 26);
      expect([marks.length > 0, marks.filter((p) => Math.abs(wide(p) - (width - 24)) > 0.5)]).toEqual([equipment === 'Barbell', []]); // the two others leave no row
      expect(end(at('picker-add'))).toBeLessThanOrEqual(phone.height - phone.bottom);
    });
  it('drawn as C_picker: the green top ends at 217, a row is 56 high, the button 54, and with nothing lately no gap', async () => {
    await size(IPHONE, 1);
    const v = await openIt();
    const { all, at } = await laid(v, IPHONE, 1);
    const rows = all.filter((p) => /^pick-/.test(String(p.part.props.testID)));
    expect([Math.round(end(at('picker-mast'))), Math.round(rows[0].height), Math.round(rows[1].y - rows[0].y), Math.round(at('picker-add').height)]).toEqual([217, 56, 56, 54]);
    expect(rows[0].y - end(at('picker-mast'))).toBeLessThan(40);
  });
  it('392 rows: only those near the eye are drawn', async () => {
    const v = await openIt();
    await choose(v, 'muscle', 'All muscles');
    expect(spoken(v).length).toBeLessThan(60);
  });
});
