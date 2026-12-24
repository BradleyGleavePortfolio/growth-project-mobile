/**
 * COACH-BUILDER-C-M: a workout that is made, renamed, copied or taken out is on every list of saved workouts when the coach comes
 * back to it, without a pull, also when the list held something already. The real lists, the real builder and its autosave, one
 * query cache with the app's own settings, and one stand-in server. The list stays drawn under the builder, as on a phone.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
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
  /** No line at all. */
  down: false,
  async get(url: string, config?: { params?: { q?: string } }) {
    if (this.down) throw { isAxiosError: true, code: 'ERR_NETWORK' };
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
    if (this.down) throw { isAxiosError: true, code: 'ERR_NETWORK' };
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
  Object.assign(mockServer, { plans: [], listReads: 0, planId: 'w1', noList: false, down: false });
  mockServer.add('w2', 'Leg day');
  mockServer.add('w1', 'Push day', [{ exercise_external_id: 'bench', sets: 3, reps_or_duration_seconds: 10 }]);
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
});
afterEach(() => { authEvents.emit('logout'); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });


const FORTY = Array.from({ length: 40 }, (_, i) => ({ exercise_external_id: `ex${i}`, sets: 3, reps_or_duration_seconds: 10 }));
const w1 = () => mockServer.plans.find((q) => q.id === 'w1') as Plan;

it('LS the copy for a client is not made, with no line: one sentence says it, and the list that is there stays as it was', async () => {
  const p = await open('Saved workouts');
  await p.over(<AdjustForClientEntry firstName="Sam" onOpened={jest.fn()} />);
  await act(async () => { await fireEvent.press(p.v.getByTestId('workouts-adjust-with-ai')); });
  await pass(300);
  mockServer.down = true;
  await act(async () => { await fireEvent.press(p.v.getByTestId('adjust-for-client-w1')); });
  await pass(300);
  const sheet = () => within(p.v.getByTestId('adjust-for-client-sheet'));
  expect(sheet().getByTestId('adjust-for-client-error')).toBeTruthy();
  expect(sheet().queryByText(/Saved workouts did not load/)).toBeNull();
  await pass(5_000);
  expect(sheet().getByTestId('adjust-for-client-w1')).toBeTruthy(); // the list is there
  expect(sheet().queryByText(/Saved workouts did not load/)).toBeNull();
});

it('LS renamed on a second phone, opened here from the list that has the old name, back: the list has the new name', async () => {
  const p = await open('Saved workouts');
  w1().name = 'Push day tablet'; mockServer.commit(w1());
  await p.over(<CoachWorkoutBuilderScreen />);
  expect(p.v.getByLabelText('Plan name').props.value).toBe('Push day tablet');
  await p.back(300);
  expect(p.v.getByText('Push day tablet')).toBeTruthy();
});

it('LS forty exercises: the last one changed, moved and noted, the name typed, and Save changes in the same breath; left at once, opened at once', async () => {
  w1().rows = FORTY; mockServer.commit(w1());
  const p = await open('Saved workouts');
  await p.over(<CoachWorkoutBuilderScreen />);
  expect(p.v.getByTestId('row-39-header')).toBeTruthy();
  const last = () => within(p.v.getByTestId('row-39-steppers'));
  await act(async () => { await fireEvent.press(last().getByLabelText('Increase sets')); });
  await act(async () => { await fireEvent.changeText(p.v.getByTestId('row-39-note'), 'slow'); });
  await act(async () => { await fireEvent.press(within(p.v.getByTestId('row-39-header')).getByLabelText('Move exercise up')); });
  await p.type('Plan name', 'Forty\nlong');
  await act(async () => { await fireEvent.press(p.v.getByTestId('builder-save')); });
  await pass(200);
  await act(async () => { mockServer.leave.forEach((f) => f()); }); await act(async () => { await p.v.rerender(page('Saved workouts')); });
  await act(async () => { await p.v.rerender(page('Saved workouts', <CoachWorkoutBuilderScreen />)); });
  expect(p.v.getByTestId('mwb-autosave-pill').props.accessibilityLabel).toMatch(/^Saving/);
  expect(p.v.getByLabelText('Plan name').props.editable).toBe(false);
  await pass(4_000);
  expect(p.v.getByLabelText('Plan name').props).toMatchObject({ editable: true, value: 'Forty long' });
  expect(w1().name).toBe('Forty long');
  expect(w1().rows).toHaveLength(40);
  expect(w1().rows[38]).toMatchObject({ exercise_external_id: 'ex39', sets: 4, notes: 'slow' });
  expect((Alert.alert as jest.Mock).mock.calls.map(([t]) => t)).toEqual(['Plan saved']);
  expect(p.v.getByTestId('row-38-note').props.value).toBe('slow');
  await p.back(300);
  expect(p.v.getByLabelText(/^Forty long, strength, 40 exercises/)).toBeTruthy();
});

it('LS no line, a name typed, left, the line back: the server and the list have the name', async () => {
  const p = await open('Saved workouts');
  await p.over(<CoachWorkoutBuilderScreen />);
  const patch = mockServer.patch; let line = false;
  mockServer.patch = async function (this: typeof mockServer, u: string, b: any) { if (!line) throw { isAxiosError: true, code: 'ERR_NETWORK' }; return patch.call(this, u, b); };
  try {
    await p.type('Plan name', 'Push day offline');
    await pass(4_000);
    expect(p.v.getByTestId('mwb-autosave-pill').props.accessibilityLabel).toMatch(/^Offline/);
    line = true;
    await act(async () => { await fireEvent.press(p.v.getByTestId('mwb-autosave-pill')); });
    await pass(2_500);
    await p.back(300);
  } finally { mockServer.patch = patch; }
  expect(w1().name).toBe('Push day offline');
  expect(p.v.getByText('Push day offline')).toBeTruthy();
});

it('LS an undo while a note is in use: the page is shut while it runs, and the note that was typed is one step', async () => {
  const p = await open('Saved workouts');
  await p.over(<CoachWorkoutBuilderScreen />);
  await act(async () => { await fireEvent.changeText(p.v.getByTestId('row-0-note'), 'slow'); });
  await pass(2_500);
  await act(async () => { await fireEvent.changeText(p.v.getByTestId('row-0-note'), 'slow and low'); });
  await act(async () => { await fireEvent.press(p.v.getByLabelText('Undo last change')); });
  expect(p.v.getByTestId('row-0-note').props.editable).toBe(false);
  await act(async () => { await fireEvent.changeText(p.v.getByTestId('row-0-note'), 'late letters'); });
  await pass(3_000);
  expect(p.v.getByTestId('row-0-note').props).toMatchObject({ editable: true, value: 'slow' });
  await pass(2_000);
  expect(w1().rows[0]).toMatchObject({ notes: 'slow' });
});
