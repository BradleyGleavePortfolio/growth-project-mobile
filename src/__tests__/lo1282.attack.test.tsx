// LO lens, growth-project-mobile#1282 round 1: attack tests. Never merged.
import React from 'react';
import { Alert, Dimensions, Platform, StyleSheet, type ViewStyle } from 'react-native';
import { act, cleanup, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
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

import Head from '../screens/client/WorkoutHistoryEditScreen';
import Main from '../screens/client/LoMain1282EditScreen';
import * as rounds from '../screens/client/active-workout/supersetRounds';
import * as mainRounds from '../screens/client/active-workout/loMain1282Rounds';
import { useSandSheet } from '../screens/client/active-workout/useSandSheet';
import { parseRepsText, parseWeightText, sanitizeRepsText, sanitizeWeightText } from '../screens/client/active-workout/SetLogger';
import { formatCoachSessionSets, formatLoggedSets, mapCoachWorkoutSessions } from '../utils/workout/workoutLogging';
import type { LoggedWorkout } from '../screens/client/active-workout/sessionQuality';
import { onPhone, type Part } from '../testSupport/phoneScreen';

type Row = { exercise_name: string; muscle_group: string; sets_completed: number; weight_per_set: number[]; reps_per_set: number[]; [k: string]: unknown };
type Body = { notes: string; exercises: Row[] };
type View = Awaited<ReturnType<typeof render>>;

let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  mockPut.mockReset();
  mockPut.mockResolvedValue({ data: {} });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); });

async function open(Page: React.ComponentType, w: unknown) {
  mockRouteParams = { workout: JSON.stringify(w) };
  const view = await render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}><Page /></SafeAreaProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(view.getByLabelText('Save workout changes')).toBeTruthy());
  return view;
}
const press = (view: View, label: string) => act(async () => { fireEvent.press(view.getByLabelText(label)); });
const type = (view: View, id: string, text: string) => act(async () => { fireEvent.changeText(view.getByTestId(id), text); });
const lastBody = () => mockPut.mock.calls.slice(-1)[0][1] as Body;

/** backend src/workout/workout.dto.ts, CreateExerciseSetDto, by hand. */
const MUSCLES = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'full_body'];
const refusedBy = (body: Body) => body.exercises.flatMap((e) => [
  e.exercise_name.length <= 200 ? '' : 'name', MUSCLES.includes(e.muscle_group) ? '' : 'muscle',
  Number.isInteger(e.sets_completed) && e.sets_completed >= 0 && e.sets_completed <= 100 ? '' : 'sets',
  e.reps_per_set.length <= 100 && e.reps_per_set.every(Number.isInteger) ? '' : 'reps',
  e.weight_per_set.length <= 100 && e.weight_per_set.every((x) => Number.isFinite(x)) ? '' : 'weights',
  e.reps_per_set.length === e.sets_completed && e.weight_per_set.length === e.sets_completed ? '' : 'lengths',
]).filter(Boolean);

const SQUAT = { exercise_name: 'Back squat', muscle_group: 'legs', sets_completed: 2, weight_per_set: [185, 187.5], reps_per_set: [5, 4], notes: 'deep', rpe: 8, video_url: 'https://video.example/s', plan_assignment_id: 'asg-1', plan_order: 0, asked_sets: 3, asked_count: 5, asked_unit: 'reps' };
const PLANK = { exercise_name: 'Plank', muscle_group: 'core', sets_completed: 2, weight_per_set: [0, 0], reps_per_set: [60, 45], notes: null, rpe: null, plan_assignment_id: 'asg-1', plan_order: 1, asked_sets: 3, asked_count: 60, asked_unit: 'seconds' };
const PUSH = { exercise_name: 'Push-up', muscle_group: 'chest', sets_completed: 2, weight_per_set: [0, 0], reps_per_set: [15, 12], notes: '', rpe: null, plan_assignment_id: 'asg-1', plan_order: 2, asked_sets: 3, asked_count: 15, asked_unit: 'reps' };
const DAY = { id: 'w 1', date: '2026-12-25', created_at: '2026-12-25T18:00:00Z', workout_name: 'Full body A', notes: 'felt good', duration_minutes: 50, exercises: [SQUAT, PLANK, PUSH] };

it('the client puts three forgotten sets right, and the coach and the client read them', async () => {
  const view = await open(Head, DAY);
  for (const [i, name] of ['Back squat', 'Plank', 'Push-up'].entries()) {
    await press(view, `Add set to ${name}`);
    expect(view.getByTestId(`set-reps-${i}-2`)).toBeTruthy();
  }
  const shown = (i: number) => [view.getByTestId(`set-weight-${i}-2`).props.value, view.getByTestId(`set-reps-${i}-2`).props.value, view.getByTestId(`set-reps-${i}-2`).props.accessibilityLabel];
  expect([shown(0), shown(1), shown(2)]).toEqual([['187.5', '4', 'Set 3 reps'], ['', '45', 'Set 3 seconds'], ['', '12', 'Set 3 reps']]);
  await type(view, 'set-reps-1-2', '30');
  await type(view, 'set-weight-0-2', '190');
  await press(view, 'Save workout changes');
  expect(mockPut.mock.calls).toHaveLength(1);
  expect(mockPut.mock.calls[0][0]).toBe('/workouts/w%201');
  const body = lastBody();
  expect(refusedBy(body)).toEqual([]);
  expect(body.exercises.map((e) => [e.sets_completed, e.weight_per_set, e.reps_per_set])).toEqual([
    [3, [185, 187.5, 190], [5, 4, 4]], [3, [0, 0, 0], [60, 45, 30]], [3, [0, 0, 0], [15, 12, 12]]]);
  expect(body.exercises.map((e) => [e.plan_assignment_id, e.plan_order])).toEqual([['asg-1', 0], ['asg-1', 1], ['asg-1', 2]]);
  // The server stores what is sent and keeps the ask of the plan row; so it reads back.
  const stored = { ...DAY, exercises: body.exercises.map((e, i) => ({ ...DAY.exercises[i], ...e })) };
  expect(stored.exercises.map((e) => formatLoggedSets(e as never))).toEqual([
    '3 sets · 185 lb x 5, 187.5 lb x 4, 190 lb x 4', '3 sets · 60 sec, 45 sec, 30 sec', '3 sets · 15 reps, 12 reps, 12 reps']);
  const [seen] = mapCoachWorkoutSessions([stored]);
  const lines = (JSON.parse(seen.exercises) as Array<{ sets: never[]; unit?: string }>).map((e) => (formatCoachSessionSets as (s: never[], u?: unknown) => string)(e.sets, e.unit));
  expect(lines[0]).toContain('190 lb x 4');
  expect(lines.every((l) => l.startsWith('3 sets'))).toBe(true);
  // Opened again: the same three sets, one more tap copies the last.
  await cleanup();
  const again = await open(Head, stored);
  await press(again, 'Add set to Plank');
  expect(again.getByTestId('set-reps-1-3').props.value).toBe('30');
});

// ---- a page of main beside it, by chance -------------------------------------------------------
const rng = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const TEXTS = ['17.', '17.5', '17,5', '', '0', '00', '.5', '1.2.3', '135abc', '999', '007', ' 12 ', '-4', '2.50'];
const chance = (r: () => number) => ({
  id: 'w1', workout_name: r() < 0.2 ? '' : 'Push A', notes: r() < 0.3 ? null : 'ok', duration_minutes: 40,
  exercises: Array.from({ length: 1 + Math.floor(r() * 3) }, (_, i) => {
    const n = Math.floor(r() * 4);
    return {
      exercise_name: `Ex ${i}`, muscle_group: ['chest', 'back', 'core'][i % 3], sets_completed: n,
      weight_per_set: Array.from({ length: r() < 0.15 ? Math.max(0, n - 1) : n }, () => (r() < 0.3 ? 0 : Math.floor(r() * 400) / 2)),
      reps_per_set: Array.from({ length: n }, () => Math.floor(r() * 20)),
      ...(r() < 0.5 ? { notes: 'n' } : { notes: null }), ...(r() < 0.5 ? { rpe: 7 } : { rpe: null }),
      ...(r() < 0.5 ? { video_url: 'https://video.example/a' } : {}),
      ...(r() < 0.7 ? { plan_assignment_id: 'asg-1', plan_order: i } : {}),
      ...(r() < 0.4 ? { asked_unit: 'seconds' } : r() < 0.5 ? { asked_unit: 'reps' } : {}),
    };
  }),
});
type Op = (view: View) => Promise<unknown>;
const opsFor = (w: ReturnType<typeof chance>, r: () => number): Op[] => {
  const left = w.exercises.map((e) => e.sets_completed);
  return Array.from({ length: 7 }, () => {
    const i = Math.floor(r() * left.length);
    const total = left.reduce((a, b) => a + b, 0);
    const k = r();
    if (k < 0.25 && left[i] > 0 && total > 1) { const s = 1 + Math.floor(r() * left[i]); left[i] -= 1; return (v: View) => press(v, `Remove set ${s} from Ex ${i}`); }
    if (k < 0.8 && left[i] > 0) { const id = `set-${r() < 0.5 ? 'weight' : 'reps'}-${i}-${Math.floor(r() * left[i])}`; const t = TEXTS[Math.floor(r() * TEXTS.length)]; return (v: View) => type(v, id, t); }
    if (k < 0.9) return (v: View) => act(async () => { fireEvent.changeText(v.getByLabelText(`Notes for Ex ${i}`), 'better'); });
    return (v: View) => act(async () => { fireEvent.changeText(v.getByLabelText('Workout notes'), 'all good'); });
  });
};
it('without an added set the body is the one main sends, byte for byte: 60 workouts by chance', async () => {
  let removed = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    const w = chance(rng(seed));
    const ops = opsFor(w, rng(seed * 7919));
    const bodies: string[] = [];
    for (const Page of [Main, Head]) {
      const view = await open(Page, w);
      for (const op of ops) await op(view);
      await press(view, 'Save workout changes');
      bodies.push(JSON.stringify(mockPut.mock.calls.slice(-1)[0]));
      await cleanup();
    }
    expect(bodies[1]).toBe(bodies[0]);
    if (bodies[0].includes('"sets_completed":0')) removed += 1;
  }
  expect(mockPut).toHaveBeenCalledTimes(120);
  expect(removed).toBeGreaterThan(3);
}, 240000);

it('adds, removals, typing and failed saves by chance: the page shows and sends what a plain model says, 60 walks', async () => {
  let [adds, fails] = [0, 0];
  for (let seed = 101; seed <= 160; seed += 1) {
    const r = rng(seed * 104729);
    const w = chance(r);
    const model = w.exercises.map((e) => Array.from({ length: e.sets_completed }, (_, i) => ({ w: e.weight_per_set[i] ?? 0, r: e.reps_per_set[i] ?? 0 })));
    const text = (n: number) => (n > 0 ? String(n) : '');
    let drafts = model.map((sets) => sets.map((s) => [text(s.w), text(s.r)]));
    const view = await open(Head, w);
    const agrees = () => model.forEach((sets, i) => {
      sets.forEach((_, j) => expect([view.getByTestId(`set-weight-${i}-${j}`).props.value, view.getByTestId(`set-reps-${i}-${j}`).props.value]).toEqual(drafts[i][j]));
      expect(view.queryByTestId(`set-weight-${i}-${sets.length}`)).toBeNull();
    });
    const checkSent = () => {
      const body = lastBody();
      expect(refusedBy(body)).toEqual([]);
      expect(body.exercises.map((e) => e.reps_per_set.map((x, j) => ({ w: e.weight_per_set[j], r: x })))).toEqual(model);
      expect(body.exercises.map((e) => e.sets_completed)).toEqual(model.map((s) => s.length));
    };
    for (let step = 0; step < 12; step += 1) {
      const i = Math.floor(r() * model.length);
      const k = r();
      const total = model.reduce((a, s) => a + s.length, 0);
      if (k < 0.4) {
        const last = model[i][model[i].length - 1] ?? { w: 0, r: w.exercises[i].asked_unit === 'seconds' ? 0 : 10 };
        model[i].push({ ...last }); drafts[i].push([text(last.w), text(last.r)]); adds += 1;
        await press(view, `Add set to Ex ${i}`);
      } else if (k < 0.55 && model[i].length && total > 1) {
        const s = Math.floor(r() * model[i].length);
        model[i].splice(s, 1);
        drafts[i] = model[i].map((x) => [text(x.w), text(x.r)]);
        await press(view, `Remove set ${s + 1} from Ex ${i}`);
      } else if (k < 0.9 && model[i].length) {
        const s = Math.floor(r() * model[i].length);
        const raw = TEXTS[Math.floor(r() * TEXTS.length)];
        const weight = r() < 0.5;
        const clean = weight ? sanitizeWeightText(raw) : sanitizeRepsText(raw);
        drafts[i][s][weight ? 0 : 1] = clean;
        if (weight) model[i][s].w = parseWeightText(clean); else model[i][s].r = parseRepsText(clean);
        await type(view, `set-${weight ? 'weight' : 'reps'}-${i}-${s}`, raw);
      } else {
        mockPut.mockRejectedValueOnce(r() < 0.5 ? new Error('Network Error') : { response: { status: 500, data: {} } });
        await press(view, 'Save workout changes'); fails += 1;
        checkSent();
      }
      agrees();
    }
    expect(mockGoBack).not.toHaveBeenCalled();
    await press(view, 'Save workout changes');
    checkSent();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    mockGoBack.mockClear();
    await cleanup();
  }
  expect(adds).toBeGreaterThan(200);
  expect(fails).toBeGreaterThan(40);
}, 240000);

it('while it saves every row is off and says so, and Cancel does nothing; after an answer that came late the page closes once', async () => {
  const view = await open(Head, DAY);
  await press(view, 'Add set to Plank');
  let done: () => void = () => undefined;
  mockPut.mockImplementationOnce(() => new Promise((ok) => { done = () => ok({ data: {} }); }));
  await press(view, 'Save workout changes');
  for (const name of ['Back squat', 'Plank', 'Push-up']) {
    const row = view.getByLabelText(`Add set to ${name}`);
    expect(row.props.accessibilityState).toMatchObject({ disabled: true });
    await press(view, `Add set to ${name}`);
  }
  await press(view, 'Cancel workout editing');
  await press(view, 'Save workout changes');
  expect([(Alert.alert as jest.Mock).mock.calls.length, mockGoBack.mock.calls.length, mockPut.mock.calls.length]).toEqual([0, 0, 1]);
  await act(async () => { done(); });
  expect(mockGoBack).toHaveBeenCalledTimes(1);
  expect(lastBody().exercises.map((e) => e.sets_completed)).toEqual([2, 3, 2]);
});

it('99, 100 and 101: the page never sends what the server refuses', async () => {
  const many = (n: number) => ({ ...DAY, exercises: [{ ...SQUAT, sets_completed: n, weight_per_set: Array(n).fill(50), reps_per_set: Array(n).fill(5) }, PLANK] });
  for (const n of [99, 100]) {
    const view = await open(Head, many(n));
    expect(!!view.queryByLabelText('Add set to Back squat')).toBe(n < 100);
    if (n < 100) {
      const row = view.getByLabelText('Add set to Back squat');
      await act(async () => { fireEvent.press(row); fireEvent.press(row); fireEvent.press(row); });
    }
    await press(view, 'Save workout changes');
    expect([lastBody().exercises[0].sets_completed, refusedBy(lastBody())]).toEqual([100, []]);
    await cleanup();
  }
  expect(refusedBy({ notes: '', exercises: [{ ...many(101).exercises[0] } as Row] })).toEqual(['sets', 'reps', 'weights']);
});

// ---- the page as the phone lays it out -----------------------------------------------------------
it.each([[375, 667, 2], [320, 568, 2], [390, 844, 1]])('%s by %s, text %s: after an add nothing lies on another thing, nothing leaves its card', async (width, height, fontScale) => {
  const before = Dimensions.get('window');
  const phone = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const view = await open(Head, { ...DAY, exercises: [SQUAT, PLANK, { ...PUSH, sets_completed: 0, weight_per_set: [], reps_per_set: [] }] });
  await press(view, 'Add set to Back squat');
  await press(view, 'Add set to Plank');
  const all = onPhone([view.toJSON() as unknown as Part], { ...phone, insets: { top: 20, bottom: 0, left: 0, right: 0 } });
  await act(async () => Dimensions.set({ window: before, screen: before }));
  const words = (p: Part): string => (p.children ?? []).map((c) => (typeof c === 'string' ? c : words(c))).join('');
  const things = all.filter((p) => p.part.type === 'Text' && words(p.part) !== '' || /TextInput/.test(p.part.type) || p.part.props.accessibilityLabel);
  const label = (p: (typeof all)[number]) => String(p.part.props.accessibilityLabel ?? words(p.part));
  const inCards = things.filter((p) => p.y > 0);
  // Whole on the phone, left to right.
  inCards.forEach((p) => expect([label(p), p.x >= 0 && p.x + p.width <= width + 0.5]).toEqual([label(p), true]));
  const flat = all.filter((p) => /TextInput/.test(p.part.type) || /^(Add set to|Remove set)/.test(String(p.part.props.accessibilityLabel)) || (p.part.type === 'Text' && /^(Back squat|Plank|Push-up|No sets left|Set|Weight \(lb\)|Reps|Seconds|\d)$/.test(words(p.part))));
  const clashes: string[] = [];
  flat.forEach((a, i) => flat.slice(i + 1).forEach((b) => {
    const over = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5;
    if (over) clashes.push(`${label(a)} / ${label(b)}`);
  }));
  expect(clashes).toEqual([]);
  const rows = flat.filter((p) => /^Add set to/.test(label(p)));
  expect(rows).toHaveLength(3);
  rows.forEach((p) => expect(p.height).toBeGreaterThanOrEqual(44));
  // The row stands under its own last set and over its own notes.
  const y = (l: string) => flat.find((p) => label(p) === l)!.y;
  expect(y('Add set to Back squat')).toBeGreaterThan(y('Remove set 3 from Back squat'));
  expect(y('Notes for Back squat')).toBeGreaterThan(y('Add set to Back squat'));
  expect(y('Notes for Push-up')).toBeGreaterThan(y('Add set to Push-up'));
});

// ---- the live workout: nothing beside the points ---------------------------------------------------
it('which set is next, when a rest begins and how long it is are as on main but for the points: 3000 workouts by chance', () => {
  const r = rng(77);
  let lone = 0;
  for (let n = 0; n < 3000; n += 1) {
    const plan = Array.from({ length: 1 + Math.floor(r() * 5) }, (_, i) => ({
      exerciseId: `e${i}`, exerciseName: `E${i}`, sets: 1 + Math.floor(r() * 3), reps: 8,
      ...(r() < 0.3 ? { restSec: 60, restEmpty: true as const } : { restSec: [30, 45, 90, 120][Math.floor(r() * 4)] }),
      supersetGroupId: r() < 0.6 ? ['g', 'h'][Math.floor(r() * 2)] : undefined,
    }));
    const [now, was] = [rounds.supersetsIn(plan as never), mainRounds.supersetsIn(plan as never)];
    expect(now.map((s) => s && { superset: s.superset, restSec: s.restSec })).toEqual(was);
    const live = (from: typeof now | typeof was) => plan.map((p, i) => ({ exerciseId: p.exerciseId, exerciseName: p.exerciseName, restSec: p.restSec, sets: [] as Array<{ weight: number; reps: number; completed: boolean }>, ...from[i] }));
    const ticks = plan.map((p) => Array.from({ length: p.sets }, () => ({ weight: 0, reps: 8, completed: r() < 0.5 })));
    const [a, b] = [live(now), live(was)].map((list) => list.map((e, i) => ({ ...e, sets: ticks[i] })));
    plan.forEach((p, i) => {
      expect(rounds.nextSet(a as never, i)).toEqual(mainRounds.nextSet(b as never, i));
      for (let s = 0; s < p.sets; s += 1) expect(rounds.closesRound(a as never, i, s)).toBe(mainRounds.closesRound(b as never, i, s));
    });
    const out = Math.floor(r() * plan.length);
    const [x, y] = [rounds.withoutLone(a.filter((_, i) => i !== out) as never), mainRounds.withoutLone(b.filter((_, i) => i !== out) as never)];
    expect(x.map((e) => [e.exerciseId, e.superset, e.sets])).toEqual(y.map((e) => [e.exerciseId, e.superset, e.sets]));
    x.forEach((e) => {
      const p = plan.find((q) => q.exerciseId === e.exerciseId)!;
      if (e.superset === undefined) { expect([e.restSec, 'ownRestSec' in e]).toEqual([p.restSec, false]); lone += now[plan.indexOf(p)] ? 1 : 0; } else expect(e.restSec).toBe(y.find((q) => q.exerciseId === e.exerciseId)!.restSec);
    });
  }
  expect(lone).toBeGreaterThan(100);
});

it('the sand sheet: an iPhone gets what it got, at once and with no room or clock of its own; Android survives open, shut, open in one frame', async () => {
  const os = Platform.OS;
  const set = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });
  const wrapper = ({ children }: { children: React.ReactNode }) => <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>{children}</SafeAreaProvider>;
  try {
    set('ios');
    const seen: unknown[] = [];
    const phone = await renderHook(({ on }: { on: boolean }) => { const s = useSandSheet(on); seen.push([on, s.visible, s.room, s.clock]); return s; }, { initialProps: { on: false }, wrapper });
    await phone.rerender({ on: true });
    await phone.rerender({ on: false });
    (seen as Array<[boolean, boolean, unknown, unknown]>).forEach(([on, visible, room, clock]) => expect([visible, room, clock]).toEqual([on, undefined, null]));
    await phone.unmount();
    set('android');
    const robot = await renderHook(({ on }: { on: boolean }) => useSandSheet(on), { initialProps: { on: false }, wrapper });
    expect(robot.result.current).toMatchObject({ visible: false, clock: null });
    await robot.rerender({ on: true });
    await robot.rerender({ on: false });
    expect(robot.result.current).toMatchObject({ visible: false, clock: null });
    await robot.rerender({ on: true });
    await waitFor(() => expect(robot.result.current.visible).toBe(true));
    expect(robot.result.current.room).toEqual({ paddingTop: 47, paddingBottom: 34 });
    await robot.rerender({ on: false });
    expect(robot.result.current).toMatchObject({ visible: false, clock: null });
    await robot.unmount();
  } finally { set(os); }
  expect((StyleSheet.flatten({}) as ViewStyle)).toEqual({});
});
