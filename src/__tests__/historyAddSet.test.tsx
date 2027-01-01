// LOGGER-ADD-SET-M: a set that was done and not ticked can be added to a saved workout. The real Edit workout page with the
// api pretended at its edge (the harness of setEditRemove.test.tsx); every case reads the body that is sent.
import React from 'react';
import { Alert, Dimensions, StyleSheet, type ViewStyle } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGoBack = jest.fn();
let mockRouteParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
  useRoute: () => ({ params: mockRouteParams }),
  useFocusEffect: () => undefined,
}));
const mockPut = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true, default: { put: (...a: unknown[]) => mockPut(...a) },
  workoutApi: { update: (id: string, b: unknown) => mockPut(`/workouts/${id}`, b) },
}));
jest.mock('../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), warning: jest.fn(), error: jest.fn(), success: jest.fn() },
}));

import WorkoutHistoryEditScreen from '../screens/client/WorkoutHistoryEditScreen';
import { loggedWorkoutEditPayload, loggedWorkoutExercises, type LoggedWorkout } from '../screens/client/active-workout/sessionQuality';
import { onPhone, type Part } from '../testSupport/phoneScreen';
import { lightTokens as sc } from '../theme/tokens';

type Saved = LoggedWorkout['exercises'][number];
type View = Awaited<ReturnType<typeof render>>;
type Sent = { exercises: Array<{ sets_completed: number; weight_per_set: number[]; reps_per_set: number[] }> };
const BENCH = {
  exercise_name: 'Bench Press', muscle_group: 'chest', sets_completed: 2, weight_per_set: [135, 140], reps_per_set: [8, 6],
  notes: 'a', rpe: 8, video_url: 'https://video.example/a', plan_assignment_id: 'asg-1', plan_order: 0,
} as Saved;
const ROW = {
  exercise_name: 'Seated Row', muscle_group: 'back', sets_completed: 1, weight_per_set: [80], reps_per_set: [12],
  notes: 'b', rpe: 7, video_url: 'https://video.example/b', plan_assignment_id: 'asg-1', plan_order: 1,
} as Saved;
const PLANK = { exercise_name: 'Plank', muscle_group: 'core', sets_completed: 2, weight_per_set: [0, 0], reps_per_set: [60, 45], notes: '', asked_unit: 'seconds' } as Saved;
const without = (e: Saved): Saved => ({ ...e, sets_completed: 0, weight_per_set: [], reps_per_set: [] });
const saved = (...exercises: Saved[]): LoggedWorkout => ({ id: 'w1', workout_name: 'Push A', notes: 'felt good', duration_minutes: 50, exercises });
/** What was saved, sent back; `sets`: the weights and counts that are others now, by the exercise's place. */
const body = (w: LoggedWorkout, sets: Record<number, Array<[number, number]>>) => {
  const as = loggedWorkoutEditPayload(w, loggedWorkoutExercises(w), w.notes ?? '');
  return { ...as, exercises: as.exercises.map((e, i) => (sets[i]
    ? { ...e, sets_completed: sets[i].length, weight_per_set: sets[i].map((s) => s[0]), reps_per_set: sets[i].map((s) => s[1]) } : e)) };
};

let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  mockPut.mockResolvedValue({ data: {} });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); });

const frame = { x: 0, y: 0, width: 390, height: 844 };
async function open(w: LoggedWorkout) {
  mockRouteParams = { workout: JSON.stringify(w) };
  const view = await render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider initialMetrics={{ frame, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}><WorkoutHistoryEditScreen /></SafeAreaProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(view.getByText(w.exercises[0].exercise_name)).toBeTruthy());
  return view;
}
const press = (view: View, label: string) => act(async () => { fireEvent.press(view.getByLabelText(label)); });
const add = (view: View, name = 'Bench Press') => press(view, `Add set to ${name}`);
const type = (view: View, id: string, text: string) => act(async () => { fireEvent.changeText(view.getByTestId(id), text); });
const field = (view: View, id: string) => view.getByTestId(id).props.value;
const sent = async (view: View): Promise<Sent> => {
  await press(view, 'Save workout changes');
  expect(mockPut.mock.calls.slice(-1)[0][0]).toBe('/workouts/w1');
  return mockPut.mock.calls.slice(-1)[0][1];
};
/** All words, fields and buttons of the page in the order they stand. */
const order = (view: View) => {
  const out: string[] = [];
  const walk = (n: Part | string) => {
    if (typeof n === 'string') return;
    const name = n.props.accessibilityLabel ?? (n.type === 'Text' ? (n.children ?? []).join('') : undefined);
    if (name) out.push(String(name));
    if (!n.props.accessibilityLabel) (n.children ?? []).forEach(walk);
  };
  walk(view.toJSON() as unknown as Part);
  return out;
};

describe('Add set', () => {
  it('stands under the sets of each exercise and over its notes, 44 high, with the exercise in its spoken name', async () => {
    const view = await open(saved(BENCH, without(ROW)));
    expect(view.getAllByText('Add set')).toHaveLength(2);
    const names = order(view);
    const at = (name: string) => names.indexOf(name);
    expect([at('Add set to Bench Press') - at('Remove set 2 from Bench Press'), at('Notes for Bench Press') - at('Add set to Bench Press')]).toEqual([1, 1]);
    expect([at('Add set to Seated Row') - at('No sets left'), at('Notes for Seated Row') - at('Add set to Seated Row')]).toEqual([1, 1]);
    const row = view.getByLabelText('Add set to Bench Press');
    expect((StyleSheet.flatten(row.props.style) as ViewStyle).minHeight).toBe(44);
    expect(row.props.accessibilityRole).toBe('button');
    expect(view.getByText('Correct saved sets, weights, reps and notes.')).toBeTruthy();
  });

  // [the exercises, on which one a set is added, what its fields then say, all its sets as they are sent]
  it.each<[string, Saved, string, [string, string], Array<[number, number]>]>([
    ['the numbers of the last set', BENCH, 'Bench Press', ['140', '6'], [[135, 8], [140, 6], [140, 6]]],
    ['half a pound', { ...BENCH, weight_per_set: [15, 17.5] }, 'Bench Press', ['17.5', '6'], [[15, 8], [17.5, 6], [17.5, 6]]],
    ['a body-weight exercise', { ...BENCH, exercise_name: 'Push-up', weight_per_set: [0, 0] }, 'Push-up', ['', '6'], [[0, 8], [0, 6], [0, 6]]],
    ['saved with no set: 10 repetitions, no weight', without(BENCH), 'Bench Press', ['', '10'], [[0, 10]]],
    ['a timed exercise: the last seconds', PLANK, 'Plank', ['', '45'], [[0, 60], [0, 45], [0, 45]]],
    ['a timed exercise with no set: nothing is made up', without(PLANK), 'Plank', ['', ''], [[0, 0]]],
  ])('%s; it is sent, and everything else goes back as it came', async (_what, exercise, name, shown, sets) => {
    const w = saved(exercise, ROW);
    const view = await open(w);
    await add(view, name);
    const last = sets.length - 1;
    expect([field(view, `set-weight-0-${last}`), field(view, `set-reps-0-${last}`)]).toEqual(shown);
    expect(view.queryByText('No sets left')).toBeNull();
    expect(JSON.stringify(await sent(view))).toBe(JSON.stringify(body(w, { 0: sets })));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('the new set is changed and removed like the others, and another one follows its numbers', async () => {
    const w = saved(BENCH, ROW);
    const view = await open(w);
    await add(view);
    await type(view, 'set-weight-0-2', '142.5');
    await add(view);
    expect(field(view, 'set-weight-0-3')).toBe('142.5');
    await press(view, 'Remove set 3 from Bench Press');
    await type(view, 'set-reps-0-2', '4');
    expect(await sent(view)).toEqual(body(w, { 0: [[135, 8], [140, 6], [142.5, 4]] }));
  });

  it('every set is removed, then one added: the exercise is back, on its own plan row', async () => {
    const w = saved(BENCH, ROW);
    const view = await open(w);
    await press(view, 'Remove set 2 from Bench Press');
    await press(view, 'Remove set 1 from Bench Press');
    expect(view.getByText('No sets left')).toBeTruthy();
    await add(view);
    expect([field(view, 'set-weight-0-0'), field(view, 'set-reps-0-0')]).toEqual(['', '10']);
    await type(view, 'set-weight-0-0', '95');
    const last = await sent(view);
    expect(last).toEqual(body(w, { 0: [[95, 10]] }));
    expect(last.exercises[0]).toMatchObject({ rpe: 8, video_url: 'https://video.example/a', plan_assignment_id: 'asg-1', plan_order: 0 });
  });

  it('to two exercises; what is being typed in another row stays as it is typed', async () => {
    const w = saved(BENCH, ROW);
    const view = await open(w);
    await type(view, 'set-weight-0-0', '17.');
    await add(view);
    await add(view, 'Seated Row');
    expect(field(view, 'set-weight-0-0')).toBe('17.');
    await type(view, 'set-weight-0-0', '17.5');
    expect(await sent(view)).toEqual(body(w, { 0: [[17.5, 8], [140, 6], [140, 6]], 1: [[80, 12], [80, 12]] }));
  });

  it('a workout of one set: its set can be removed once there are two', async () => {
    const w = saved(ROW);
    const view = await open(w);
    expect(view.queryByLabelText('Remove set 1 from Seated Row')).toBeNull();
    await add(view, 'Seated Row');
    await type(view, 'set-weight-0-1', '85');
    await press(view, 'Remove set 1 from Seated Row');
    expect(view.queryByLabelText(/^Remove set/)).toBeNull();
    expect(await sent(view)).toEqual(body(w, { 0: [[85, 12]] }));
  });

  it('Cancel asks first, and nothing is sent', async () => {
    const view = await open(saved(BENCH));
    await add(view);
    await press(view, 'Cancel workout editing');
    expect((Alert.alert as jest.Mock).mock.calls.map((c) => c[0])).toEqual(['Discard workout changes?']);
    expect([mockGoBack.mock.calls.length, mockPut.mock.calls.length]).toEqual([0, 0]);
  });

  it('while it saves the row does nothing and looks off; a failed save keeps the set, and the next one sends it', async () => {
    const w = saved(BENCH);
    const view = await open(w);
    await add(view);
    let fail: (e: Error) => void = () => undefined;
    mockPut.mockImplementationOnce(() => new Promise((_ok, no) => { fail = no; }));
    const look = () => (StyleSheet.flatten(view.getByLabelText('Add set to Bench Press').props.style) as ViewStyle).opacity ?? 1;
    expect(look()).toBe(1);
    await press(view, 'Save workout changes');
    expect(look()).toBeLessThan(1);
    expect(view.getByLabelText('Add set to Bench Press').props.accessibilityState).toMatchObject({ disabled: true });
    await add(view);
    expect(view.queryByTestId('set-weight-0-3')).toBeNull();
    await act(async () => { fail(new Error('offline')); });
    expect((Alert.alert as jest.Mock).mock.calls.map((c) => c[0])).toEqual(['Workout changes not saved']);
    expect([field(view, 'set-weight-0-2'), look()]).toEqual(['140', 1]);
    await add(view); // and the row works again
    expect(await sent(view)).toEqual(body(w, { 0: [[135, 8], [140, 6], [140, 6], [140, 6]] }));
  });

  it('99 sets: one more; 100, the most the server takes: the row is gone, and back after a removal', async () => {
    const w = saved({ ...BENCH, sets_completed: 99, weight_per_set: Array(99).fill(50), reps_per_set: Array(99).fill(5) }, ROW);
    const view = await open(w);
    await add(view);
    expect(view.queryByLabelText('Add set to Bench Press')).toBeNull();
    expect(view.getByLabelText('Add set to Seated Row')).toBeTruthy();
    await press(view, 'Remove set 100 from Bench Press');
    await add(view);
    expect(view.queryByLabelText('Add set to Bench Press')).toBeNull();
    expect((await sent(view)).exercises[0].sets_completed).toBe(100);
  });
});

describe('fast fingers', () => {
  it('ten taps before the page is drawn again are ten sets, and never more than 100', async () => {
    const view = await open(saved(BENCH, { ...ROW, sets_completed: 95, weight_per_set: Array(95).fill(50), reps_per_set: Array(95).fill(5) }));
    const rows = ['Bench Press', 'Seated Row'].map((name) => view.getByLabelText(`Add set to ${name}`));
    await act(async () => { for (let i = 0; i < 10; i += 1) rows.forEach((row) => { fireEvent.press(row); }); });
    expect((await sent(view)).exercises.map((e) => e.sets_completed)).toEqual([12, 100]);
  });

  it('a tap in the same moment as Save changes: the page never shows a set that was not sent', async () => {
    const view = await open(saved(BENCH));
    const [row, save] = ['Add set to Bench Press', 'Save workout changes'].map((label) => view.getByLabelText(label));
    mockPut.mockImplementationOnce(() => new Promise(() => undefined));
    await act(async () => { fireEvent.press(save); fireEvent.press(row); });
    expect(mockPut.mock.calls[0][1].exercises[0].sets_completed).toBe(2);
    expect(view.queryByTestId('set-weight-0-2')).toBeNull();
  });
});

it("the rows of the sets lie on the card as the live workout's do: no pale green under them", async () => {
  const view = await open(saved(BENCH));
  const parts = (n: Part): Part[] => [n, ...(n.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : parts(c)))];
  const grounds = parts(view.toJSON() as unknown as Part).map((p) => (StyleSheet.flatten(p.props.style as ViewStyle) ?? {}).backgroundColor);
  expect(grounds).toContain(sc.bgSurface); // the fields
  expect(grounds).not.toContain(sc.surface.sage);
});

it.each([[390, 844, 1], [320, 568, 1.3], [375, 667, 2]])('at %s by %s with text of %s the row is whole and on the card', async (width, height, fontScale) => {
  const before = Dimensions.get('window');
  const phone = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const view = await open(saved(BENCH, without(ROW)));
  const all = onPhone([view.toJSON() as unknown as Part], { ...phone, insets: { top: 20, bottom: 0, left: 0, right: 0 } });
  const words = all.filter((p) => p.part.type === 'Text' && p.part.children?.join('') === 'Add set');
  const taps = all.filter((p) => /^Add set to/.test(String(p.part.props.accessibilityLabel)));
  await act(async () => Dimensions.set({ window: before, screen: before }));
  expect([words.length, taps.length]).toEqual([2, 2]);
  words.forEach((w, i) => {
    expect(w.height).toBeLessThan(14 * fontScale * 1.6); // on one line
    expect(taps[i].height).toBeGreaterThanOrEqual(44);
    expect([w.x >= 24, w.x + w.width <= width - 24]).toEqual([true, true]);
  });
});

describe('a saved workout with a run in it', () => {
  const RUN = { exercise_name: 'Outdoor Run', muscle_group: 'cardio', sets_completed: 1, weight_per_set: [], reps_per_set: [], rpe: 6, notes: '3.1 miles, 28 min' } as Saved;
  const NEW = ['duration_seconds', 'distance_meters'];
  /** A server without b#1541 refuses each field it does not know by its name. */
  const old = async (_url: string, b: { exercises: object[] }) => {
    const message = b.exercises.flatMap((e, i) => NEW.filter((f) => f in e).map((f) => `exercises.${i}.property ${f} should not exist`));
    if (message.length) throw Object.assign(new Error('400'), { isAxiosError: true, response: { status: 400, data: { statusCode: 400, message } } });
    return { data: {} };
  };

  it('is corrected on a server that does not know the numbers of a run: they stay in its words', async () => {
    mockPut.mockImplementation(old);
    const view = await open(saved(BENCH, RUN));
    await add(view);
    const { exercises } = await sent(view) as unknown as { exercises: object[] };
    expect(exercises[1]).toEqual({ exercise_name: 'Outdoor Run', muscle_group: 'cardio', sets_completed: 1, weight_per_set: [], reps_per_set: [], rpe: 6, notes: '3.1 miles, 28 min' });
    expect(exercises[0]).toMatchObject({ sets_completed: 3, plan_assignment_id: 'asg-1', plan_order: 0 });
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
