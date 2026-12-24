/**
 * COACH-BUILDER-C-M: a workout that is made, renamed, copied or taken out is on every list of saved workouts when the coach comes
 * back to it, without a pull, also when the list held something already. The real lists, the real builder and its autosave, one
 * query cache with the app's own settings, and one stand-in server. The list stays drawn under the builder, as on a phone.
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
  async put(url: string, body: any) { await new Promise((r) => setTimeout(r, 300)); if (this.noList) throw { isAxiosError: true, code: 'ERR_NETWORK' }; const p = this.of(url); p.rows = body.rows; this.commit(p); return { data: this.body(p).exercises }; },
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
  return { v, over, back, type, tap };
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  Object.assign(mockServer, { plans: [], listReads: 0, planId: 'w1', noList: false });
  mockServer.add('w2', 'Leg day');
  mockServer.add('w1', 'Push day', [{ exercise_external_id: 'bench', sets: 3, reps_or_duration_seconds: 10 }]);
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
});
afterEach(() => { authEvents.emit('logout'); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });


const rowsOf = () => (mockServer.plans.find((q) => q.id === 'w1')?.rows ?? []) as { sets: number; reps_or_duration_seconds: number; rest_seconds?: number }[];
const threeRows = () => { const w = mockServer.plans.find((q) => q.id === 'w1') as Plan; w.rows = ['bench', 'squat', 'plank'].map((e) => ({ exercise_external_id: e, sets: 3, reps_or_duration_seconds: 10, rest_seconds: 60 })); w.revs = [{ name: w.name, rows: w.rows }]; };
it.each([['at once', 0], ['after the save', 3_000]])('LO 06:40: three numbers and a new name, back %s: all of it is kept, and the list has the new name', async (_, stay) => {
  threeRows();
  const p = await open('Saved workouts');
  await p.over(<CoachWorkoutBuilderScreen />);
  await act(async () => { await fireEvent.press(p.v.getAllByLabelText('Increase sets')[0]); });
  await act(async () => { await fireEvent.changeText(p.v.getAllByLabelText('Reps')[1], '12'); });
  await act(async () => { await fireEvent.press(p.v.getAllByLabelText('Increase rest')[2]); });
  await p.type('Plan name', 'Push day, week 4\n');
  await pass(stay);
  await p.back(4_000);
  expect(rowsOf().map((r) => [r.sets, r.reps_or_duration_seconds, r.rest_seconds])).toEqual([[4, 10, 60], [3, 12, 60], [3, 10, 75]]);
  expect(mockServer.plans.map((q) => q.name).sort()).toEqual(['Leg day', 'Push day, week 4']);
  expect(p.v.getByText('Push day, week 4')).toBeTruthy();
  expect(p.v.queryByText('Push day')).toBeNull();
});
it.each([false, true])('LO: renamed, then "Save changes" at once (its list of exercises refused: %s): the list of saved workouts says what the server has', async (refused) => {
  threeRows();
  mockServer.noList = refused;
  const p = await open('Saved workouts');
  await p.over(<CoachWorkoutBuilderScreen />);
  await p.type('Plan name', 'Push day two');
  await act(async () => { await fireEvent.press(p.v.getByTestId('builder-save')); });
  await pass(3_000);
  await p.back(3_000);
  const name = mockServer.plans.find((q) => q.id === 'w1')?.name as string;
  expect(name).toBe('Push day two');
  expect(p.v.getByText(name)).toBeTruthy();
  expect(p.v.queryByText('Push day')).toBeNull();
});
