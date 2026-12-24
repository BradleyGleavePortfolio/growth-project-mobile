/**
 * COACH-BUILDER-C-M: a workout that is made, renamed, copied or taken out is on every list of saved workouts when the coach comes
 * back to it, without a pull, also when the list held something already. The real lists, the real builder and its autosave, one
 * query cache with the app's own settings, and one stand-in server. The list stays drawn under the builder, as on a phone.
 * A package takes only a workout that holds an exercise (COACH-PACKAGE-PARTS-C-M), so each one here holds one unless the case says so.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { authEvents } from '../../../utils/authEvents';
import { useArchiveWorkoutPlan } from '../../../hooks/useWorkoutBuilder';
import { AdjustForClientEntry } from '../../../components/coach/ai-entry/AdjustForClient';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';
import ProgramAssetPicker from '../programs/ProgramAssetPicker';
import ProgramDayPickerScreen from '../programs/ProgramDayPickerScreen';
import ProgramsLibraryScreen from '../programs/ProgramsLibraryScreen';

interface Plan { id: string; name: string; type: string; duration_estimate_minutes: number | null; rows: object[]; revs: { name: string; rows: object[] }[] }
const mockServer = {
  plans: [] as Plan[],
  listReads: 0,
  planId: undefined as string | undefined,
  leave: new Set<() => void>(),
  /** Its list of exercises is refused, as on a lost line. */
  noList: false,
  /** How long it takes over a list of exercises. */
  listTakes: 300,
  add(id: string, name: string, rows: object[] = []) {
    const p: Plan = { id, name, type: 'strength', duration_estimate_minutes: 45, rows, revs: [{ name, rows }] };
    this.plans.unshift(p);
    return p;
  },
  tok: (p: Plan) => (0xabc000 + p.revs.length).toString(16).padStart(16, '0'),
  commit(p: Plan) { p.revs.push({ name: p.name, rows: p.rows }); return { head_revision_index: p.revs.length - 1, lock_token: this.tok(p), saved_at: '2026-12-22T00:00:00.000Z' }; },
  body(p: Plan) {
    return { ...p, coach_id: 'c', created_at: 'x', updated_at: 'x', archived_at: null, rows: undefined, revs: undefined,
      exercises: p.rows.map((r, i) => ({ rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null, unit: 'reps', ...r, id: `10000000-0000-4000-8000-${p.revs.length}`.padEnd(35, '0') + i, order: i + 1 })) };
  },
  of(url: string) { return this.plans.find((p) => url.startsWith(`/workout-plans/${p.id}`)) as Plan; },
  async get(url: string, config?: { params?: { q?: string } }) {
    await new Promise((r) => setTimeout(r, 100));
    if (url.endsWith('/saved-workouts')) {
      this.listReads += 1;
      const items = this.plans.filter((p) => p.name.toLowerCase().includes((config?.params?.q ?? '').toLowerCase()));
      return { data: { items: items.map((p) => ({ id: p.id, name: p.name, type: p.type, duration_estimate_minutes: 45, exercise_count: p.rows.length, updated_at: 'x' })), next_cursor: null } };
    }
    if (url === '/v1/coach/programs') return { data: { items: [], next_cursor: null, goal_tags: [] } };
    if (url.startsWith('/workout-plans/')) return { data: this.body(this.of(url)) };
    return { data: {} };
  },
  async post(url: string, body: any) {
    await new Promise((r) => setTimeout(r, 100));
    if (url.endsWith('/undo')) { const p = this.of(url); Object.assign(p, p.revs[body.to_revision_index]); const { head_revision_index, lock_token } = this.commit(p); return { data: { head_revision_index, lock_token } }; }
    return { data: this.body(this.add(`new-${this.plans.length}`, body.name)) };
  },
  async put(url: string, body: any) { await new Promise((r) => setTimeout(r, this.listTakes)); if (this.noList) throw { isAxiosError: true, code: 'ERR_NETWORK' }; const p = this.of(url); p.rows = body.rows; this.commit(p); return { data: this.body(p).exercises }; },
  async delete(url: string) { const p = this.of(url); this.plans = this.plans.filter((q) => q !== p); return { data: this.body(p) }; },
  async patch(url: string, body: any) {
    await new Promise((r) => setTimeout(r, 100));
    const p = this.of(url);
    if (!url.endsWith('/autosave')) { p.name = body.name; this.commit(p); return { data: this.body(p) }; }
    if (body.lock_token !== this.tok(p)) throw { isAxiosError: true, response: { status: 409, headers: {}, data: { code: 'autosave_lock_stale', head_revision_index: p.revs.length - 1, lock_token: this.tok(p) } } };
    for (const op of body.ops) {
      if (op.op === 'plan_meta') p.name = op.meta.name ?? p.name;
      if (op.op === 'upsert_exercise') p.rows = op.row_id ? p.rows.map((r, i) => (op.row_id.endsWith(`${i}`) ? op.payload : r)) : [...p.rows, op.payload];
    }
    return { data: this.commit(p) };
  },
};
jest.mock('../../../services/api', () => {
  const api = {
    get: (u: string, c: undefined) => mockServer.get(u, c), post: (u: string, b: unknown) => mockServer.post(u, b), put: (u: string, b: unknown) => mockServer.put(u, b),
    patch: (u: string, b: unknown) => mockServer.patch(u, b), delete: (u: string) => mockServer.delete(u),
  };
  return { __esModule: true, default: api, coachApi: {} };
});
jest.mock('../programs/ProgramAssetPicker', () => jest.requireActual('../programs/LsPickerCure'));
jest.mock('../../../hooks/usePrograms', () => {
  const real = jest.requireActual('../../../hooks/usePrograms');
  const refreshSavedWorkouts = (qc: any) => { for (const l of ['saved-workouts', 'asset-picker']) { const queryKey = [...real.programKeys.all, l]; void qc.cancelQueries({ queryKey }); void qc.invalidateQueries({ queryKey }); } };
  return { ...real, refreshSavedWorkouts, useRefreshSavedWorkouts: () => { const qc = require('@tanstack/react-query').useQueryClient(); return () => refreshSavedWorkouts(qc); } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }),
  search: async () => ({ data: { items: [{ id: 'squat', name: 'Found exercise', bodyPart: 'legs' }], nextCursor: null, total: 1 } }),
} }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'paused' }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ name: 'B', params: { planId: mockServer.planId } }),
  useNavigation: () => ({
    goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn(), setOptions: jest.fn(),
    addListener: (on: string, f: () => void) => { if (on === 'beforeRemove') mockServer.leave.add(f); return () => { mockServer.leave.delete(f); }; },
  }),
  useFocusEffect: jest.fn(),
}));

const LISTS = {
  'Saved workouts': () => <ProgramsLibraryScreen />,
  'the picker of a program day': () => (
    <ProgramDayPickerScreen route={{ params: { programId: 'p1', week: 0, day: 0, mode: 'saved' } } as never} navigation={{ setOptions: jest.fn(), goBack: jest.fn() } as never} />
  ),
  'Add content in a package': () => <ProgramAssetPicker assetType="workout_plan" selectedId="" onSelect={jest.fn()} />,
};
function TakeOut() {
  const { mutate } = useArchiveWorkoutPlan();
  return <ProgramAssetPicker assetType="workout_program" selectedId={(mockTakeOut = () => mutate('w1')) && ''} onSelect={jest.fn()} />;
}
let mockTakeOut = () => undefined as void;

let client: QueryClient;
const pass = async (ms: number) => { for (let at = 0; at < ms; at += 100) await act(async () => { await jest.advanceTimersByTimeAsync(100); }); };
/** The list, with what stands over it. `over` undefined is the way back. */
const page = (list: keyof typeof LISTS, over?: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
    <QueryClientProvider client={client}>{LISTS[list]()}{over}</QueryClientProvider>
  </SafeAreaProvider>
);
async function open(list: keyof typeof LISTS) {
  const v = await render(page(list));
  await pass(300);
  if (list === 'Saved workouts') await act(async () => { await fireEvent.press(v.getAllByText('Saved workouts')[0]); });
  await pass(300);
  expect(v.getByText('Leg day')).toBeTruthy();
  const over = async (el?: React.ReactElement) => { await act(async () => { await v.rerender(page(list, el)); }); await pass(1_500); };
  const back = async (wait = 1_500) => { await act(async () => { mockServer.leave.forEach((f) => f()); }); await act(async () => { await v.rerender(page(list)); }); await pass(wait); };
  const type = (l: string, t: string) => act(async () => { await fireEvent.changeText(v.getByLabelText(l), t); });
  const tap = (l: string) => act(async () => { await fireEvent.press(v.getByLabelText(l)); });
  /** One exercise more on the builder, found in the catalog, as a coach does it. */
  const addExercise = async () => {
    await type('Search exercise catalog', 'squat');
    await pass(1_000);
    await act(async () => { await fireEvent.press(v.getByText('Found exercise')); });
  };
  const save = () => act(async () => { await fireEvent.press(v.getByTestId('builder-save')); });
  return { v, over, back, type, tap, addExercise, save };
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  Object.assign(mockServer, { plans: [], listReads: 0, planId: 'w1', noList: false, listTakes: 300 });
  mockServer.add('w2', 'Leg day', [{ exercise_external_id: 'lunge', sets: 3, reps_or_duration_seconds: 10 }]);
  mockServer.add('w1', 'Push day', [{ exercise_external_id: 'bench', sets: 3, reps_or_duration_seconds: 10 }]);
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
});
afterEach(() => { authEvents.emit('logout'); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe.each(Object.keys(LISTS) as (keyof typeof LISTS)[])('%s, which holds something already', (list) => {
  it('has the workout that was made', async () => {
    const p = await open(list);
    mockServer.planId = undefined;
    await p.over(<CoachWorkoutBuilderScreen />);
    await p.type('Plan name', 'Pull day');
    await p.addExercise();
    await p.save();
    await pass(1_000);
    await p.back(300);
    expect(p.v.getByText('Pull day')).toBeTruthy();
  });

  it('has a workout without an exercise, but for a package only once its first exercise is saved', async () => {
    const p = await open(list);
    mockServer.planId = undefined;
    await p.over(<CoachWorkoutBuilderScreen />);
    await p.type('Plan name', 'Pull day');
    await p.save();
    await pass(1_000);
    await p.back();
    const made = mockServer.plans.find((q) => q.name === 'Pull day') as Plan;
    expect(made.rows).toHaveLength(0);
    expect(p.v.queryAllByText('Pull day')).toHaveLength(list === 'Add content in a package' ? 0 : 1);
    mockServer.planId = made.id;
    await p.over(<CoachWorkoutBuilderScreen />);
    await p.addExercise();
    await pass(2_500);
    await p.back(0);
    expect(made.rows).toHaveLength(1);
    expect(p.v.getByText('Pull day')).toBeTruthy();
  });

  it('has the new name of the workout that was renamed, by the autosave alone, while it is open or as it is left', async () => {
    const p = await open(list);
    await p.over(<CoachWorkoutBuilderScreen />);
    await p.type('Plan name', 'Push day two');
    await pass(2_500);
    await p.back(0);
    expect(p.v.getByText('Push day two')).toBeTruthy();
    await p.over(<CoachWorkoutBuilderScreen />);
    await p.type('Plan name', 'Push day three');
    await p.back();
    expect(p.v.getByText('Push day three')).toBeTruthy();
    expect(p.v.queryByText('Push day two')).toBeNull();
  });

  it('has the copy that was made for a client', async () => {
    const p = await open(list);
    await p.over(<AdjustForClientEntry firstName="Sam" onOpened={jest.fn()} />);
    await act(async () => { await fireEvent.press(p.v.getByTestId('workouts-adjust-with-ai')); });
    await pass(300);
    await act(async () => { await fireEvent.press(p.v.getByTestId('adjust-for-client-w1')); });
    await pass(1_000);
    await p.back(0);
    expect(p.v.getByText('Push day for Sam')).toBeTruthy();
  });

  it('has the workout that was deleted no more', async () => {
    const p = await open(list);
    await p.over(<TakeOut />);
    await act(async () => { mockTakeOut(); });
    await pass(500);
    await p.back(0);
    expect(p.v.queryByText('Push day')).toBeNull();
    expect(p.v.getByText('Leg day')).toBeTruthy();
  });
});

it('Add content in a package has the workout that was made with one exercise, also when it read its list before that exercise was saved', async () => {
  const p = await open('Add content in a package');
  mockServer.planId = undefined;
  mockServer.listTakes = 2_000;
  await p.over(<CoachWorkoutBuilderScreen />);
  await p.type('Plan name', 'Pull day');
  await p.addExercise();
  const reads = mockServer.listReads;
  await p.save();
  await pass(1_000);
  // Made and read, its exercise still on the way: a client would open an empty page, so it is not offered yet.
  expect(mockServer.plans.find((q) => q.name === 'Pull day')?.rows).toHaveLength(0);
  expect(mockServer.listReads).toBeGreaterThan(reads);
  expect(p.v.queryByText('Pull day')).toBeNull();
  await pass(2_000);
  await p.back(0);
  expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
});

it('Saved workouts follows an undo of the name and a new number of exercises, and is not read for a change it does not show', async () => {
  const p = await open('Saved workouts');
  await p.over(<CoachWorkoutBuilderScreen />);
  const reads = mockServer.listReads;
  await p.tap('Increase sets');
  await pass(2_500);
  expect((mockServer.plans.find((q) => q.id === 'w1')?.rows[0] as { sets: number }).sets).toBe(4);
  expect(mockServer.listReads).toBe(reads);
  await p.type('Plan name', 'Push day two');
  await pass(2_500);
  await p.tap('Undo last change');
  await pass(1_500);
  await p.type('Search exercise catalog', 'squat');
  await pass(1_000);
  await act(async () => { await fireEvent.press(p.v.getByText('Found exercise')); });
  await pass(2_500);
  await p.back(0);
  expect(p.v.getByText('Push day')).toBeTruthy();
  expect(p.v.getByLabelText(/^Push day, strength, 2 exercises/)).toBeTruthy();
});

it.each([[false, 1], [true, 0]])('Saved workouts has the workout that was made with the exercises it has on the server (their save refused: %s)', async (refused, exercises) => {
  const p = await open('Saved workouts');
  mockServer.planId = undefined;
  mockServer.noList = refused;
  await p.over(<CoachWorkoutBuilderScreen />);
  await p.type('Plan name', 'Pull day');
  await p.type('Search exercise catalog', 'squat');
  await pass(1_000);
  await act(async () => { await fireEvent.press(p.v.getByText('Found exercise')); });
  await act(async () => { await fireEvent.press(p.v.getByTestId('builder-save')); });
  await pass(1_500);
  await p.back(0);
  expect(p.v.getByLabelText(new RegExp(`^Pull day, strength, ${exercises} exercise`))).toBeTruthy();
});
