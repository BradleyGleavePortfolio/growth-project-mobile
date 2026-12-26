// LOGGER-ADD-SET-M: a set that was done and not ticked can be added to a saved workout. The real Edit workout page with the
// api pretended at its edge (the harness of setEditRemove.test.tsx); every case reads the body that is sent.
import React from 'react';
import { Alert, Dimensions } from 'react-native';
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
jest.mock('../services/api', () => ({ __esModule: true, default: { put: (...a: unknown[]) => mockPut(...a) } }));
jest.mock('../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), warning: jest.fn(), error: jest.fn(), success: jest.fn() },
}));

import WorkoutHistoryEditScreen from '../screens/client/WorkoutHistoryEditScreen';
import { loggedWorkoutEditPayload, loggedWorkoutExercises, type LoggedWorkout } from '../screens/client/active-workout/sessionQuality';
import { onPhone, type Part } from '../testSupport/phoneScreen';
import MainScreen from '../screens/client/WorkoutHistoryEditScreen.lsmain';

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
async function open(w: LoggedWorkout, Screen: () => React.ReactElement = WorkoutHistoryEditScreen) {
  mockRouteParams = { workout: JSON.stringify(w) };
  const view = await render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider initialMetrics={{ frame, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}><Screen /></SafeAreaProvider>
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

const ODD = { exercise_name: 'Dead Bug', muscle_group: 'core', sets_completed: 3, weight_per_set: [0], reps_per_set: [10, 8], notes: null, rpe: 0, video_url: null, plan_assignment_id: 'asg-1', plan_order: null } as unknown as Saved;
const W3 = { ...BENCH, sets_completed: 3, weight_per_set: [135, 140, 145], reps_per_set: [8, 6, 4] } as Saved;
const ALL = () => saved(W3, ROW, PLANK, ODD, { ...BENCH, plan_order: 4 });
const refuse = (data: object, status = 404) => mockPut.mockRejectedValueOnce({ response: { status, data } });

describe('the body beside the one of main, letter by letter', () => {
  it.each<[string, (view: View) => Promise<unknown>]>([
    ['nothing changed', async () => undefined],
    ['17,5 and 17. typed', async (v) => { await type(v, 'set-weight-0-1', '17,5'); await type(v, 'set-weight-1-0', '17.'); }],
    ['a count left empty', (v) => type(v, 'set-reps-0-2', '')],
    ['seconds', (v) => type(v, 'set-reps-2-1', '90')],
    ['notes', async (v) => act(async () => { fireEvent.changeText(v.getByLabelText('Notes for Seated Row'), 'slow'); fireEvent.changeText(v.getByLabelText('Workout notes'), ''); })],
    ['the middle set removed', (v) => press(v, 'Remove set 2 from Seated Row'.replace('Seated Row', 'Plank'))],
    ['an exercise emptied', (v) => press(v, 'Remove set 1 from Seated Row')],
    ['a failed save, then again', async (v) => { mockPut.mockRejectedValueOnce(new Error('offline')); await press(v, 'Save workout changes'); }],
  ])('%s', async (_what, step) => {
    const seen: string[] = [];
    for (const Screen of [MainScreen, WorkoutHistoryEditScreen]) {
      jest.clearAllMocks();
      const view = await open(ALL(), Screen);
      await step(view);
      await press(view, 'Save workout changes');
      seen.push(JSON.stringify([mockPut.mock.calls, mockGoBack.mock.calls.length, (Alert.alert as jest.Mock).mock.calls.map((c) => c[0])]));
      await cleanup();
    }
    expect(seen[0].length).toBeGreaterThan(400);
    expect(seen[1]).toBe(seen[0]);
  });
});

describe('a set that is added', () => {
  it('beside every other exercise: only its own numbers are new in the whole body', async () => {
    const w = ALL();
    const view = await open(w);
    await press(view, 'Add set to Dead Bug');
    await press(view, 'Add set to Plank');
    await act(async () => { fireEvent.press(view.getAllByLabelText('Add set to Bench Press')[1]); }); // the same exercise twice
    expect(JSON.stringify(await sent(view))).toBe(JSON.stringify(body(w, { 2: [[0, 60], [0, 45], [0, 45]], 3: [[0, 10], [0, 8], [0, 0], [0, 0]], 4: [[135, 8], [140, 6], [140, 6]] })));
  });

  it('typed text stays with its set through an add, a removal over it and an add again', async () => {
    const w = saved(W3, ROW);
    const view = await open(w);
    await type(view, 'set-weight-0-1', '17.');
    await type(view, 'set-weight-1-0', '82.');
    await add(view);
    expect([field(view, 'set-weight-0-1'), field(view, 'set-weight-0-3')]).toEqual(['17.', '145']);
    await press(view, 'Remove set 1 from Bench Press');
    await add(view);
    expect([0, 1, 2, 3].map((i) => [field(view, `set-weight-0-${i}`), field(view, `set-reps-0-${i}`)])).toEqual([['17', '6'], ['145', '4'], ['145', '4'], ['145', '4']]);
    expect(field(view, 'set-weight-1-0')).toBe('82.');
    expect(await sent(view)).toEqual(body(w, { 0: [[17, 6], [145, 4], [145, 4], [145, 4]], 1: [[82, 12]] }));
  });

  it('an emptied last row: the new one is empty too; its last set removed and added again takes the one before', async () => {
    const w = saved(BENCH);
    const view = await open(w);
    await type(view, 'set-weight-0-1', '');
    await type(view, 'set-reps-0-1', '');
    await add(view);
    expect([field(view, 'set-weight-0-2'), field(view, 'set-reps-0-2')]).toEqual(['', '']);
    await press(view, 'Remove set 3 from Bench Press');
    await press(view, 'Remove set 2 from Bench Press');
    await add(view);
    expect(await sent(view)).toEqual(body(w, { 0: [[135, 8], [135, 8]] }));
  });

  it.each<[string, object, number]>([
    ['the workout is gone', { code: 'WORKOUT_NOT_FOUND', message: 'Workout not found', next_step: 'x' }, 404],
    ['refused', { code: 'WORKOUT_INVALID', message: ['bad'], next_step: 'x' }, 400], ['a server fault with no code', {}, 500],
  ])('%s: the set stays with its typed numbers, and the next save sends it once', async (_what, data, status) => {
    const w = saved(BENCH);
    const view = await open(w);
    await add(view);
    await type(view, 'set-weight-0-2', '150.');
    refuse(data, status);
    await press(view, 'Save workout changes');
    expect([(Alert.alert as jest.Mock).mock.calls.length, mockGoBack.mock.calls.length, field(view, 'set-weight-0-2')]).toEqual([1, 0, '150.']);
    expect(await sent(view)).toEqual(body(w, { 0: [[135, 8], [140, 6], [150, 6]] }));
    expect([mockPut.mock.calls.length, mockGoBack.mock.calls.length]).toEqual([2, 1]);
  });

  it('LS-C1: Add set and Save changes in one go of the phone, before the page is drawn again: the set is sent', async () => {
    const w = saved(BENCH);
    const view = await open(w);
    const [row, save] = ['Add set to Bench Press', 'Save workout changes'].map((label) => view.getByLabelText(label));
    await act(async () => { fireEvent.press(row); fireEvent.press(save); });
    console.log(`LS-C1 sent ${JSON.stringify(mockPut.mock.calls.map((c) => c[1].exercises[0].weight_per_set))}, page closed ${mockGoBack.mock.calls.length}`);
    expect(mockPut.mock.calls.slice(-1)[0][1]).toEqual(body(w, { 0: [[135, 8], [140, 6], [140, 6]] }));
  });

  it.each([['main', MainScreen], ['head', WorkoutHistoryEditScreen]])('LS-N: Save changes twice in one go, on %s', async (name, Screen) => {
    const view = await open(saved(BENCH), Screen);
    const save = view.getByLabelText('Save workout changes');
    await act(async () => { fireEvent.press(save); fireEvent.press(save); });
    console.log(`LS-N ${name}: puts ${mockPut.mock.calls.length}, closes ${mockGoBack.mock.calls.length}`);
  });
});

it.each([[375, 667, 2], [320, 568, 1.3], [320, 568, 2]])('LS layout %s by %s at %s: every part of a card lies in its card, nothing on another', async (width, height, fontScale) => {
  const before = Dimensions.get('window');
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const view = await open(saved(BENCH, without(ROW), PLANK));
  const all = onPhone([view.toJSON() as unknown as Part], { ...phone, insets: { top: 20, bottom: 0, left: 0, right: 0 } });
  await act(async () => Dimensions.set({ window: before, screen: before }));
  const name = (p: (typeof all)[number]) => String(p.part.props.accessibilityLabel ?? (p.part.type === 'Text' ? (p.part.children ?? []).join('') : ''));
  const lines = all.filter((p) => name(p)).map((p) => ({ n: name(p), x: Math.round(p.x), y: Math.round(p.y), w: Math.round(p.width), h: Math.round(p.height) }));
  console.log(`LS-LAYOUT ${width}x${height}@${fontScale}\n${lines.map((l) => `${l.n} | ${l.x},${l.y} ${l.w}x${l.h}`).join('\n')}`);
  lines.forEach((l) => expect([l.n, l.x >= 0, l.x + l.w <= width]).toEqual([l.n, true, true]));
  const pick = lines.filter((l) => /^(Add set to|Notes for|Remove set|Set \d+ )/.test(l.n));
  pick.forEach((a, i) => pick.slice(i + 1).forEach((b) => {
    const over = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    expect([a.n, b.n, over]).toEqual([a.n, b.n, false]);
  }));
});
