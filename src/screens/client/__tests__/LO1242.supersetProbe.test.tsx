/**
 * LOGGER-SUPERSET-M: the logger does a superset as the coach meant it: Pull-up, Push-up, rest, and again. The real screen
 * over the real seed builder; only native storage, transport, navigation and notifications are pretended.
 *
 * A set is written as its exercise and its number: B2 is the second set of the second exercise. "*" after it: a rest runs.
 */
import React from 'react';
import { Alert, AppState, Dimensions, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, shareSheetV2: false, clientTrainV2: false } }));
const mockUser = { id: 'client-a', role: 'student', coach_id: 'sam' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
let mockParams: Record<string, unknown> = {};
const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), addListener: () => () => undefined };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation, useRoute: () => ({ params: mockParams }),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
const mockLoad = jest.fn();
const mockSave = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock('../../../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: () => mockLoad(), saveActiveWorkoutSession: (...a: unknown[]) => mockSave(...a), clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../../../db/workoutDb', () => ({ getAllExercises: async () => ['Chin-up', 'Yates row', 'Zercher squat', 'Xylo press'].map((name) => ({ id: `cat-${name}`, name, muscle: 'back', equipment: 'bar' })) }));
const mockCreate = jest.fn();
jest.mock('../../../hooks/useApi', () => ({ useCreateWorkout: () => ({ isPending: false, mutate: (payload: unknown) => mockCreate(payload) }) }));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn(async () => ({})), listMyAssignments: async () => [] } }));
let mockHistory: unknown[] = [];
const mockQueue = jest.fn(async (_row: unknown) => ({ id: 'q', alreadySynced: false }));
jest.mock('../../../offline', () => ({
  queueWorkout: (row: unknown) => mockQueue(row), settleQueuedWorkout: jest.fn(async () => undefined), releaseQueuedWorkout: jest.fn(async () => undefined),
  triggerSync: jest.fn(async () => undefined), workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: async () => { throw { response: { status: 404 } }; } }, workoutApi: { getAll: async () => ({ data: mockHistory }) },
}));
const mockAlert = jest.fn(async (_n: { content: { body: string } }) => 'rest-1');
jest.mock('expo-notifications', () => ({
  ...jest.requireActual('expo-notifications'), getPermissionsAsync: async () => ({ status: 'granted' }), cancelScheduledNotificationAsync: async () => undefined,
  scheduleNotificationAsync: (n: { content: { body: string } }) => mockAlert(n), SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));

import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { lightTokens as sc } from '../../../theme/tokens';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import { isUntouchedSession, routineSessionExercises } from '../../../utils/workout/workoutLogging';
import { moveExercise } from '../active-workout/sessionQuality';
import ActiveWorkoutScreen from '../ActiveWorkoutScreen';

type Row = { name: string; sets?: number; rest?: number | null; group?: string; note?: string; unit?: string; id?: string };
type View = Awaited<ReturnType<typeof render>>;
const PULL: Row = { name: 'Pull-up', group: 'g' };
const PUSH: Row = { name: 'Push-up', group: 'g' };
const PAIR = [PULL, PUSH];
const [SQUAT, CURL]: Row[] = [{ name: 'Squat' }, { name: 'Curl' }];
let qc: QueryClient;

/** The workout as Train hands it to the logger. */
const seeds = (rows: Row[]) => JSON.stringify(buildActiveWorkoutExercises({ exercises: rows.map((r, i) => ({
  exercise_external_id: r.id ?? `own-${r.name}`, order: i + 1, sets: r.sets ?? 3, reps_or_duration_seconds: 8, unit: r.unit ?? 'reps', weight_lbs: 50,
  rest_seconds: r.rest === undefined ? 60 : r.rest, superset_group_id: r.group ?? null, notes: r.note ?? null,
})) as never }).map((e, i) => ({ ...e, exerciseName: rows[i].name })));
const show = async (): Promise<View> => {
  const view = await render(<QueryClientProvider client={qc}><ActiveWorkoutScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('set-row-0-0')).toBeTruthy());
  return view;
};
const open = (...rows: Row[]) => {
  mockParams = { routineName: 'Full body A', assignmentId: 'wed', exercises: seeds(rows) };
  return show();
};
const press = (view: View, testID: string) => act(async () => { fireEvent.press(view.getByTestId(testID)); });
const pressLabel = (view: View, label: string) => act(async () => { fireEvent.press(view.getByLabelText(label)); });
const rests = (view: View) => view.queryByTestId('rest-timer') !== null;
const at = (spot: string) => ['ABCDEFGH'.indexOf(spot[0]), Number(spot.slice(1)) - 1];
/** Taps the pills of these sets, one after the other (a closed card is opened first), and says after which one a rest runs. */
const tick = async (view: View, ...spots: string[]): Promise<string> => {
  const out: string[] = [];
  for (const spot of spots) {
    const [exercise, set] = at(spot);
    const closed = view.queryByTestId(`exercise-waiting-${exercise}`) ?? view.queryByTestId(`exercise-folded-${exercise}`);
    if (closed) await act(async () => { fireEvent.press(closed); });
    await press(view, `set-done-${exercise}-${set}`);
    out.push(`${spot}${rests(view) ? '*' : ''}`);
  }
  return out.join(' ');
};
/** The one pill that is filled: the set the logger says is next. */
const next = (view: View): string | null => {
  const filled = view.queryAllByTestId(/^set-done-\d+-\d+$/).filter((p) => !p.props.accessibilityState?.checked && StyleSheet.flatten(p.props.style).backgroundColor === sc.accent);
  expect(filled.length).toBeLessThan(2);
  if (!filled.length) return null;
  const [exercise, set] = String(filled[0].props.testID).split('-').slice(2).map(Number);
  return `${'ABCDEFGH'[exercise]}${set + 1}`;
};
/** The whole workout, by nothing but the filled pill. */
const play = async (view: View, steps = 40): Promise<string> => {
  const out: string[] = [];
  for (let spot = next(view); spot && out.length < steps; spot = next(view)) out.push(await tick(view, spot));
  return out.join(' ');
};
const answer = (text: string) => act(async () => { (Alert.alert as jest.Mock).mock.calls.slice(-1)[0][2].find((b: { text: string }) => b.text === text).onPress(); });
const pick = (view: View) => act(async () => { fireEvent.press(await view.findByText('Back \u00b7 bar')); });
const swap = async (view: View, name: string, logged = true) => {
  await pressLabel(view, `Swap ${name}`);
  if (logged) await answer('Choose replacement');
  await pick(view);
};
const block = (view: View) => view.getByTestId('live-block-line').props.children;

const hold = (width: number, height: number, fontScale: number) => {
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  return { ...size, insets: { top: 20, bottom: 0, left: 0, right: 0 } };
};

beforeEach(() => {
  jest.clearAllMocks();
  hold(390, 844, 1);
  mockLoad.mockResolvedValue(null);
  mockHistory = [];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); });


type Mark = { ex: number; set: number; round: number; done: boolean; label: string };
/** Every pill on the open card, in the order it is drawn, with the round its words say. */
const marksOf = (view: View): Mark[] => view.queryAllByTestId(/^set-done-\d+-\d+$/).map((p) => {
  const [ex, set] = String(p.props.testID).split('-').slice(2).map(Number);
  const label = String(p.props.accessibilityLabel);
  return { ex, set, label, round: Number(/set (\d+)/i.exec(label)![1]), done: !!p.props.accessibilityState?.checked };
});
const headOf = (view: View) => String(view.queryByText(/, then rest \d/)?.props.children ?? '');
const isSuper = (view: View) => view.queryAllByText('Superset').length > 0;
const counts = (view: View) => String(view.getByTestId('live-set-count').props.children).split(' / ').map((x) => parseInt(x, 10));
/** What must be true of an open superset at every moment; my own reading of the order, not the code's function. */
const hold1 = (view: View, wrong: string[], what: string) => {
  if (!isSuper(view)) return;
  const all = marksOf(view);
  const [done, total] = counts(view);
  if (all.length !== total) wrong.push(`${what}: ${all.length} rows of ${total} sets`);
  if (all.filter((m) => m.done).length !== done) wrong.push(`${what}: done rows`);
  const drawn = all.map((m) => `${m.round}.${m.ex}.${m.set}`);
  const sorted = [...all].sort((a, b) => a.round - b.round || a.ex - b.ex || a.set - b.set).map((m) => `${m.round}.${m.ex}.${m.set}`);
  if (drawn.join() !== sorted.join()) wrong.push(`${what}: order ${drawn.join()}`);
  const first = [...all].filter((m) => !m.done).sort((a, b) => a.round - b.round || a.ex - b.ex || a.set - b.set)[0];
  const say = first ? `${'ABCDEFGH'[first.ex]}${first.set + 1}` : null;
  if (next(view) !== say) wrong.push(`${what}: next ${next(view)}, should be ${say}`);
  const heads = view.getAllByText(/^Round \d+$/).map((t) => Number([t.props.children].flat().join('').slice(6)));
  if (heads.join() !== [...new Set(all.map((m) => m.round))].sort((a, b) => a - b).join()) wrong.push(`${what}: headings ${heads.join()}`);
  if (new Set(all.map((m) => `${m.ex}.${m.round}`)).size !== all.length) wrong.push(`${what}: one exercise twice in a round ${drawn.join()}`);
};
const shouldRest = (before: Mark[], ex: number, set: number) => {
  const mine = before.find((m) => m.ex === ex && m.set === set)!;
  return [...new Set(before.map((m) => m.ex))].filter((e) => e !== ex)
    .every((e) => Math.min(...before.filter((m) => m.ex === e && !m.done).map((m) => m.round), 99) !== mine.round);
};

describe('LO 1. the order of sets and rests, by hand', () => {
  const three = (a: number, b: number, c: number) => [{ ...PULL, sets: a }, { ...PUSH, sets: b }, { ...CURL, sets: c, group: 'g' }];
  it.each<[string, Row[], string]>([
    ['3 and 3', PAIR, 'A1 B1* A2 B2* A3 B3*'], ['4 and 3', [{ ...PULL, sets: 4 }, PUSH], 'A1 B1* A2 B2* A3 B3* A4*'],
    ['3 and 2', [PULL, { ...PUSH, sets: 2 }], 'A1 B1* A2 B2* A3*'], ['2 and 3', [{ ...PULL, sets: 2 }, PUSH], 'A1 B1* A2 B2* B3*'],
    ['3, 2 and 3', three(3, 2, 3), 'A1 B1 C1* A2 B2 C2* A3 C3*'], ['1, 3 and 2', three(1, 3, 2), 'A1 B1 C1* B2 C2* B3*'],
  ])('only the filled pill: %s', async (_w, rows, order) => { expect(await play(await open(...rows))).toBe(order); });
  it.each<[string, Row[], string]>([
    ['three, the second left out', three(3, 3, 3), 'A1 C1 A2 C2* A3 C3*'], ['three, all of the first, then the second, then the third', three(3, 3, 3), 'A1 A2* A3* B1 B2* B3* C1* C2* C3*'],
    ['two, the first left out', PAIR, 'B1 B2* B3*'], ['two, all of the first before the second', PAIR, 'A1 A2* A3* B1* B2* B3*'], ['4 and 3, the longer one first', [{ ...PULL, sets: 4 }, PUSH], 'A1 A2* A3* A4* B1* B2* B3*'],
    ['left out from round 2 on', PAIR, 'A1 B1* A2 A3*'], ['the second before the first in every round', PAIR, 'B1 A1* B2 A2* B3 A3*'],
  ])('another way: %s', async (_w, rows, order) => { expect(await tick(await open(...rows), ...order.replace(/\*/g, '').split(' '))).toBe(order); });
});

const CATALOG = ['Chin-up', 'Yates row', 'Zercher squat', 'Xylo press'];
const swapTo = async (view: View, name: string, to: string) => {
  (Alert.alert as jest.Mock).mockClear();
  await pressLabel(view, `Swap ${name}`);
  if ((Alert.alert as jest.Mock).mock.calls.length) await answer('Choose replacement');
  await view.findAllByText('Back \u00b7 bar');
  await act(async () => { fireEvent.press(view.getAllByText(to).slice(-1)[0]); });
};
const rng = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const finish = async (view: View) => {
  mockCreate.mockClear(); mockQueue.mockClear();
  await act(async () => { fireEvent.press(view.getByTestId('finish-workout')); });
  await answer('Finish');
  await waitFor(() => expect(mockCreate).toHaveBeenCalled());
  const row = mockQueue.mock.calls[0][0] as { payload: { exercises: unknown[] }; assignment: { input: { completion_payload: unknown } } };
  return { sent: row.payload.exercises, coach: row.assignment.input.completion_payload };
};
const openCards = async (view: View) => {
  for (let i = 0; i < 9; i += 1) { const c = view.queryByTestId(/^exercise-(waiting|folded)-\d+$/) as never; if (!c) return; await act(async () => { fireEvent.press(c); }); }
};

describe('LO 2 and 4. anything in any order: the rounds stay true, and the body is the one the same taps send without a superset', () => {
  it.each(Array.from({ length: 24 }, (_, i) => i + 1))('run %i', async (seed) => {
    const plan = (() => { const r = rng(seed * 7919); return [PULL, PUSH, ...(seed % 3 === 0 ? [{ ...CURL, group: 'g' }] : [])].map((x) => ({ ...x, sets: 1 + Math.floor(r() * 4) })); })();
    const wrong: string[] = []; const bodies: Array<Awaited<ReturnType<typeof finish>>> = []; let script: string[] = [];
    for (const grouped of [true, false]) {
      const view = await open(...plan.map((r) => (grouped ? r : { ...r, group: undefined })));
      const names = plan.map((p) => p.name); // the exercises in the list's order, swapped-away ones with a mark
      const away = new Set<number>(); let used = 0;
      const steps: string[] = [];
      const go = grouped ? null : script;
      const r = rng(seed);
      for (let n = 0; n < 14; n += 1) {
        await openCards2(view);
        const all = marksOf(view);
        let op: string;
        if (go) { if (n >= go.length) break; op = go[n]; } else {
          const x = r(); const open1 = all.filter((m) => !m.done);
          const live = names.map((_, i) => i).filter((i) => !away.has(i));
          const some = live[Math.floor(r() * live.length)];
          const own = all.filter((m) => m.ex === some);
          if (x < 0.62 && open1.length) { const m = r() < 0.6 ? open1.sort((a, b) => a.round - b.round || a.ex - b.ex)[0] : open1[Math.floor(r() * open1.length)]; op = `tick ${m.ex} ${m.set}`; }
          else if (x < 0.7 && all.some((m) => m.done)) { const d = all.filter((m) => m.done); const m = d[Math.floor(r() * d.length)]; op = `tick ${m.ex} ${m.set}`; }
          else if (x < 0.8) op = `add ${some}`;
          else if (x < 0.9 && own.length > 1) op = `cut ${some} ${own[Math.floor(r() * own.length)].set}`;
          else if (used < CATALOG.length && own.some((m) => !m.done)) op = `swap ${some}`;
          else op = `add ${some}`;
        }
        steps.push(op);
        const [verb, a, b] = op.split(' '); const ex = Number(a); const set = Number(b);
        const at1 = `${grouped ? 'superset' : 'plain'} ${seed}: ${steps.join(', ')}`;
        if (verb === 'tick') {
          const m = all.find((k) => k.ex === ex && k.set === set)!;
          await press(view, `set-done-${ex}-${set}`);
          if (grouped && !m.done && rests(view) !== shouldRest(all, ex, set)) wrong.push(`${at1}: rest ${rests(view)}`);
          if (grouped && !m.label.startsWith(names[ex])) wrong.push(`${at1}: ${m.label} is not ${names[ex]}`);
        } else if (verb === 'add') {
          await act(async () => { fireEvent.press(view.getAllByText('Add set')[names.map((_, i) => i).filter((i) => !grouped || !away.has(i)).indexOf(ex)]); });
        } else if (verb === 'cut') {
          (Alert.alert as jest.Mock).mockClear();
          if (!view.queryByTestId(`remove-set-${ex}-${set}`)) await press(view, `set-value-${ex}-${set}`);
          await press(view, `remove-set-${ex}-${set}`);
          if ((Alert.alert as jest.Mock).mock.calls.length) await answer('Remove');
        } else {
          const logged = all.some((k) => k.ex === ex && k.done);
          await swapTo(view, names[ex], CATALOG[used]);
          if (logged) { [...away].filter((i) => i > ex).sort((p, q) => q - p).forEach((i) => { away.delete(i); away.add(i + 1); }); away.add(ex); names.splice(ex + 1, 0, CATALOG[used]); } else names[ex] = CATALOG[used];
          used += 1;
        }
        if (grouped) {
          hold1(view, wrong, at1);
          const parts = names.filter((_, i) => !away.has(i)).join(', then ');
          if (headOf(view) !== `${parts}, then rest 1:00`) wrong.push(`${at1}: head "${headOf(view)}", should be ${parts}`);
        }
      }
      if (grouped) script = steps;
      if (counts(view)[0] === 0) { await openCards2(view); const m = marksOf(view)[0]; await press(view, `set-done-${m.ex}-${m.set}`); }
      bodies.push(await finish(view));
      await view.unmount(); qc.clear(); jest.clearAllMocks(); mockLoad.mockResolvedValue(null);
    }
    expect(wrong).toEqual([]);
    expect(bodies[0]).toStrictEqual(bodies[1]);
  }, 60000);
});
async function openCards2(view: View) {
  for (let i = 0; i < 9; i += 1) {
    const c = [...view.queryAllByTestId(/^exercise-waiting-\d+$/), ...view.queryAllByTestId(/^exercise-folded-\d+$/)][0];
    if (!c) return;
    await act(async () => { fireEvent.press(c); });
  }
}
void openCards;

describe('LO 2b. remove and the arrows, then the next tick', () => {
  it('three, one removed in round 2 while a rest runs: two are left in rounds', async () => {
    const view = await open(PULL, PUSH, { ...CURL, group: 'g' });
    expect(await tick(view, 'A1', 'B1', 'C1', 'A2')).toBe('A1 B1 C1* A2');
    await pressLabel(view, 'Remove Push-up'); await answer('Remove');
    const wrong: string[] = []; hold1(view, wrong, 'after'); expect(wrong).toEqual([]);
    expect(await play(view)).toBe('B2* A3 B3*');
  });
  it('the arrow in the middle of a round: the set that is left is next, and the rest comes after it', async () => {
    const view = await open(PULL, PUSH, SQUAT);
    await tick(view, 'A1', 'B1', 'A2');
    await pressLabel(view, 'Move Push-up up');
    expect(next(view)).toBe('A2');
    expect(await tick(view, 'A2')).toBe('A2*');
    expect(next(view)).toBe('A3');
    await pressLabel(view, 'Move Pull-up down'); // the whole superset past Squat
    expect([block(view), next(view)]).toEqual(['Block A of B', 'A1']);
    expect(await play(view, 5)).toBe('A1* A2* A3* B3 C3*');
  });
  it('swap when all of its sets are done, then the rest of the round', async () => {
    const view = await open(PAIR[0], PAIR[1], SQUAT);
    await tick(view, 'A1', 'A2', 'A3');
    await swapTo(view, 'Pull-up', 'Chin-up');
    const wrong: string[] = []; hold1(view, wrong, 'after'); expect(wrong).toEqual([]);
    expect(await play(view, 6)).toBe('B1 C1* B2 C2* B3 C3*');
  });
});

describe('LO 3. closed and opened again at every step', () => {
  let listeners: Array<(s: string) => void> = [];
  beforeEach(() => {
    listeners = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => { listeners.push(h as (s: string) => void); return { remove: () => { listeners = listeners.filter((l) => l !== h); } } as ReturnType<typeof AppState.addEventListener>; });
  });
  const reopen = async (view: View) => {
    await act(async () => { [...listeners].forEach((l) => l('background')); for (let i = 0; i < 9; i += 1) await Promise.resolve(); });
    const saved = JSON.parse(JSON.stringify(mockSave.mock.calls.slice(-1)[0][1]));
    await view.unmount(); listeners = [];
    mockLoad.mockResolvedValue({ isStale: false, session: { version: 1, updatedAtMs: Date.now(), ...saved } });
    mockParams = { ...mockParams, resume: true };
    return show();
  };
  const page = (view: View) => [next(view), headOf(view), block(view), ...marksOf(view).map((m) => `${m.ex}.${m.set} ${m.label} ${m.done}`), ...view.queryAllByTestId(/^set-value-/).map((v) => v.props.accessibilityLabel)];
  it('ticks, a swap, a set added and one removed, an arrow, another rest', async () => {
    let view = await open(PULL, { ...PUSH, sets: 2, rest: 90 }, SQUAT);
    const steps: Array<[string, (v: View) => Promise<unknown>]> = [
      ['A1', (v) => tick(v, 'A1')], ['B1', (v) => tick(v, 'B1')], ['swap', (v) => swapTo(v, 'Pull-up', 'Chin-up')], ['B1 (round 2)', (v) => tick(v, 'B1')],
      ['add', (v) => act(async () => { fireEvent.press(v.getAllByText('Add set')[1]); })], ['up', (v) => pressLabel(v, 'Move Push-up up')],
      ['cut', async (v) => { await press(v, 'set-value-2-1'); await press(v, 'remove-set-2-1'); }], ['rest', (v) => pressLabel(v, 'Set rest for the superset to 120 seconds')],
    ];
    const wrong: string[] = [];
    for (const [name, step] of steps) {
      await step(view);
      const before = page(view);
      view = await reopen(view);
      const after = page(view);
      if (JSON.stringify(before) !== JSON.stringify(after)) wrong.push(`${name}: ${JSON.stringify(before)} | ${JSON.stringify(after)}`);
      hold1(view, wrong, name);
    }
    expect(wrong).toEqual([]);
    expect(headOf(view)).toBe('Push-up, then Chin-up, then rest 2:00');
  }, 60000);
});

it('LO 7. on the phone: the numbers of a timed set, and a round with its two rows, against a normal exercise', async () => {
  const out: string[] = [];
  const texts = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(texts).join(''));
  for (const [width, height, scale] of [[375, 667, 1], [375, 667, 2], [320, 568, 1.3], [320, 568, 2], [390, 844, 1]]) for (const group of ['g', undefined]) {
    const phone = hold(width, height, scale);
    const view = await open({ ...PULL, group }, { ...PUSH, unit: 'seconds', group });
    await openCards2(view);
    await tick(view, 'A1', 'B1');
    const all = onPhone([view.toJSON() as unknown as Part], phone);
    const card = all.find((p) => /^exercise-active-/.test(String(p.part.props.testID)))!;
    const right = card.x + card.width;
    const values = all.filter((p) => p.part.type === 'Text' && / lb × \d+/.test(texts(p.part)));
    const past = Math.max(...values.map((v) => v.x + v.width - right));
    const row = all.filter((p) => /^set-row-/.test(String(p.part.props.testID)));
    const head = all.filter((p) => p.part.type === 'Text' && /^Round \d$/.test(texts(p.part)));
    out.push(`${width}x${height} at ${scale} ${group ? 'superset' : 'plain'}: widest number ends ${past.toFixed(1)} from the card's edge; rows ${row.map((r2) => Math.round(r2.height)).join(' ')}; round ${head.length > 1 ? Math.round(head[2].y - head[1].y) : '-'}; round 1 starts ${head.length ? Math.round(head[0].y - card.y) : '-'} under the card's top, first row ${Math.round(row[0].y - card.y)}`);
    await view.unmount(); qc.clear();
  }
  expect(out).toEqual(['PRINT']);
}, 120000);
