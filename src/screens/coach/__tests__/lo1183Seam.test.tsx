/**
 * Seat LO, growth-project-mobile#1183 round 2: the seam between the picker of "Add content" and the refresh of the builder, as a
 * coach walks it: the real page with its form, the real builder, one stand-in server. The set-up is that of savedWorkoutsFresh.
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
import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';
import ProgramDayPickerScreen from '../programs/ProgramDayPickerScreen';
import ProgramsLibraryScreen from '../programs/ProgramsLibraryScreen';

interface Plan { id: string; name: string; type: string; duration_estimate_minutes: number | null; rows: object[]; revs: { name: string; rows: object[] }[] }
const mockServer = {
  plans: [] as Plan[],
  listReads: 0,
  planId: undefined as string | undefined,
  leave: new Set<() => void>(),
  /** Reads of the list from now on: ms each takes; it answers with what was there as it came in. */
  slow: [] as number[],
  noReads: false,
  /** The list of exercises lands and its answer is lost. */
  lostAnswer: false,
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
      if (this.noReads) throw { isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' };
      const items = this.plans.filter((p) => p.name.toLowerCase().includes((config?.params?.q ?? '').toLowerCase()));
      const answer = { data: { items: items.map((p) => ({ id: p.id, name: p.name, type: p.type, duration_estimate_minutes: 45, exercise_count: p.rows.length, updated_at: 'x' })), next_cursor: null } };
      const more = this.slow.shift();
      if (more) await new Promise((r) => setTimeout(r, more));
      return answer;
    }
    if (url.endsWith('/contents')) return { data: { contents: [] } };
    if (url === '/v1/coach/programs') return { data: { items: [], next_cursor: null, goal_tags: [] } };
    if (url.startsWith('/workout-plans/')) return { data: this.body(this.of(url)) };
    return { data: {} };
  },
  async post(url: string, body: any) {
    await new Promise((r) => setTimeout(r, 100));
    if (url.endsWith('/undo')) { const p = this.of(url); Object.assign(p, p.revs[body.to_revision_index]); const { head_revision_index, lock_token } = this.commit(p); return { data: { head_revision_index, lock_token } }; }
    return { data: this.body(this.add(`new-${this.plans.length}`, body.name)) };
  },
  async put(url: string, body: any) { await new Promise((r) => setTimeout(r, this.listTakes)); if (this.noList) throw { isAxiosError: true, code: 'ERR_NETWORK' }; const p = this.of(url); p.rows = body.rows; this.commit(p); if (this.lostAnswer) throw { isAxiosError: true, code: 'ECONNABORTED' }; return { data: this.body(p).exercises }; },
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
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }),
  search: async () => ({ data: { items: [{ id: 'squat', name: 'Found exercise', bodyPart: 'legs' }], nextCursor: null, total: 1 } }),
} }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'paused' }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true, mwbPrograms: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ name: 'B', params: { planId: mockServer.planId } }),
  useNavigation: () => ({
    goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn(), setOptions: jest.fn(),
    addListener: (on: string, f: () => void) => { if (on === 'beforeRemove') mockServer.leave.add(f); return () => { mockServer.leave.delete(f); }; },
  }),
  useFocusEffect: jest.fn(),
}));

const nav = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
const LISTS = {
  'the page of a package': () => <CoachPackageContentsScreen navigation={nav as never} route={{ params: { packageId: 'pkg1', title: 'Elite' } } as never} />,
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
  Object.assign(mockServer, { plans: [], listReads: 0, planId: 'w1', noList: false, listTakes: 300, slow: [], noReads: false, lostAnswer: false });
  mockServer.add('w2', 'Leg day', [{ exercise_external_id: 'lunge', sets: 3, reps_or_duration_seconds: 10 }]);
  mockServer.add('w1', 'Push day', [{ exercise_external_id: 'bench', sets: 3, reps_or_duration_seconds: 10 }]);
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
});
afterEach(() => { authEvents.emit('logout'); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });
type P = Awaited<ReturnType<typeof open>>;
const add = async (p: P) => { await act(async () => { await fireEvent.press(p.v.getByTestId('content-add-button')); }); await p.tap('Workout plan'); };
const make = async (p: P, name = 'Pull day', exercise = true) => {
  mockServer.planId = undefined;
  await p.over(<CoachWorkoutBuilderScreen />);
  await p.type('Plan name', name);
  if (exercise) await p.addExercise();
  await p.save();
  await pass(1_000);
};
const PAGE = 'the page of a package';
const BARE = 'Add content in a package';
const NONE = 'No saved workouts yet. Build one in Programs, Saved workouts.';

describe('from Add content to the builder and back, on the real page', () => {
  it('the form is closed, a workout is made with one exercise, the form is opened again: it is there, first in the row', async () => {
    const p = await open(PAGE);
    await add(p); await pass(400);
    expect(p.v.getByLabelText('Leg day, 1 exercise')).toBeTruthy();
    await p.tap('Cancel');
    expect(p.v.queryByLabelText('Leg day, 1 exercise')).toBeNull();
    await make(p); await p.back(0);
    await add(p); await pass(400);
    expect(p.v.getAllByLabelText(/, \d+ exercises?$/).map((x) => x.props.accessibilityLabel)).toEqual(['Pull day, 1 exercise', 'Push day, 1 exercise', 'Leg day, 1 exercise']);
  });

  it('none at all, then the first one is made: the sentence, then Loading, then the workout, and never the sentence again', async () => {
    mockServer.plans = [];
    const p = await open(PAGE);
    await add(p); await pass(400);
    expect(p.v.getByText(NONE)).toBeTruthy();
    await p.tap('Cancel');
    await make(p); await p.back(0);
    mockServer.slow = [5_000];
    await add(p); await pass(1_000);
    expect(p.v.queryByText(NONE)).toBeNull();
    expect(p.v.getByLabelText('Loading your library')).toBeTruthy();
    await pass(5_000);
    expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
  });

  it('TODAY: on a slow line the older rows stand there meanwhile, without a sign, then the new one comes', async () => {
    const p = await open(PAGE);
    await add(p); await pass(400); await p.tap('Cancel');
    await make(p); await p.back(0);
    mockServer.slow = [5_000];
    await add(p); await pass(1_000);
    expect(p.v.getByLabelText('Leg day, 1 exercise')).toBeTruthy();
    expect(p.v.queryByLabelText('Pull day, 1 exercise')).toBeNull();
    expect(p.v.queryByLabelText('Loading your library')).toBeNull();
    await pass(5_000);
    expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
  });

  it('SHOULD: on a line that drops, the coach reads that the list was not read, when the workout just made is not in it', async () => {
    const p = await open(PAGE);
    await add(p); await pass(400); await p.tap('Cancel');
    await make(p); await p.back(0);
    mockServer.noReads = true;
    await add(p); await pass(6_000);
    expect(p.v.queryByLabelText('Pull day, 1 exercise')).toBeNull();
    expect(p.v.getByText(/Could not load|could not load|Check your connection|connection/)).toBeTruthy();
  });

  it('with nothing kept, a line that drops says so and never that there are none', async () => {
    mockServer.plans = [];
    const p = await open(PAGE);
    await make(p); await p.back(0);
    mockServer.noReads = true;
    await add(p); await pass(6_000);
    expect(p.v.queryByText(NONE)).toBeNull();
    expect(p.v.getByLabelText('Try again')).toBeTruthy();
    mockServer.noReads = false;
    await p.tap('Try again'); await pass(400);
    expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
  });

  it('SHOULD: a coach whose only saved workout has no exercise is not told that there are none', async () => {
    mockServer.plans = [];
    const p = await open(PAGE);
    await make(p, 'Pull day', false); await p.back(0);
    expect(mockServer.plans.map((q) => [q.name, q.rows.length])).toEqual([['Pull day', 0]]);
    await add(p); await pass(400);
    expect(p.v.queryByText(NONE)).toBeNull();
  });

  it('the save of the exercise is refused: not offered; saved again with the line back: offered, and once', async () => {
    const p = await open(PAGE);
    mockServer.noList = true;
    await make(p);
    expect(Alert.alert).toHaveBeenCalledWith('Could not save workout', expect.any(String));
    mockServer.noList = false;
    await p.save(); await pass(1_000); await p.back(0);
    await add(p); await pass(400);
    expect(mockServer.plans.filter((q) => q.name === 'Pull day')).toHaveLength(1);
    expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
  });

  it('the exercise is saved and the answer is lost: the workout is offered on the way back', async () => {
    const p = await open(PAGE);
    await add(p); await pass(400); await p.tap('Cancel');
    mockServer.lostAnswer = true;
    await make(p); await p.back(0);
    await add(p); await pass(400);
    expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
  });
});

describe('the list stands open behind the builder', () => {
  it('the read after the making answers last, with what it saw then: the newer one wins', async () => {
    const p = await open(BARE);
    mockServer.listTakes = 500;
    mockServer.planId = undefined;
    await p.over(<CoachWorkoutBuilderScreen />);
    await p.type('Plan name', 'Pull day');
    await p.addExercise();
    mockServer.slow = [4_000];
    await p.save(); await pass(1_500); await p.back(0);
    expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
    await pass(6_000);
    expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
  });

  it('the first exercise of an empty workout, left at once by the back arrow: it is there', async () => {
    const p = await open(BARE);
    mockServer.add('w3', 'Pull day');
    mockServer.planId = 'w3';
    await p.over(<CoachWorkoutBuilderScreen />);
    await p.addExercise();
    await p.back(2_500);
    expect(mockServer.plans.find((q) => q.id === 'w3')?.rows).toHaveLength(1);
    expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
  });

  it('the only exercise is taken out and saved: the workout is offered no more', async () => {
    const p = await open(BARE);
    await p.over(<CoachWorkoutBuilderScreen />);
    await p.tap('Remove exercise');
    await p.save(); await pass(1_500); await p.back(0);
    expect(mockServer.plans.find((q) => q.id === 'w1')?.rows).toHaveLength(0);
    expect(p.v.queryByLabelText(/^Push day/)).toBeNull();
    expect(p.v.getByLabelText('Leg day, 1 exercise')).toBeTruthy();
  });
});
