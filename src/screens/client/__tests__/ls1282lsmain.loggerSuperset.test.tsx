jest.mock('../ActiveWorkoutScreen', () => jest.requireActual('../ActiveWorkoutScreen.lsmain'));
jest.mock('../active-workout/supersetRounds', () => jest.requireActual('../active-workout/supersetRounds.lsmain'));
jest.mock('../active-workout/sessionQuality', () => jest.requireActual('../active-workout/sessionQuality.lsmain'));
jest.mock('../active-workout/SetLogger', () => jest.requireActual('../active-workout/SetLogger.lsmain'));
jest.mock('../active-workout/RestBand', () => jest.requireActual('../active-workout/RestBand.lsmain'));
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
jest.mock('../../../db/workoutDb', () => ({ getAllExercises: async () => [{ id: 'chin', name: 'Chin-up', muscle: 'back', equipment: 'bar' }] }));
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

describe('a client who only taps the filled pill', () => {
  it.each<[string, Row[], string]>([
    ['two exercises of 3 sets', PAIR, 'A1 B1* A2 B2* A3 B3*'],
    ['3 and 2 sets', [PULL, { ...PUSH, sets: 2 }], 'A1 B1* A2 B2* A3*'],
    ['2 and 3 sets', [{ ...PULL, sets: 2 }, PUSH], 'A1 B1* A2 B2* B3*'],
    ['three exercises', [{ ...PULL, sets: 2 }, { ...PUSH, sets: 2 }, { ...CURL, sets: 2, group: 'g' }], 'A1 B1 C1* A2 B2 C2*'],
    ['between two others', [{ ...SQUAT, sets: 2 }, { ...PULL, sets: 2 }, { ...PUSH, sets: 2 }, { ...CURL, sets: 1 }], 'A1* A2* B1 C1* B2 C2* D1*'],
    ['two supersets side by side', [{ ...PULL, sets: 1 }, { ...PUSH, sets: 1 }, { ...SQUAT, sets: 1, group: 'h' }, { ...CURL, sets: 1, group: 'h' }], 'A1 B1* C1 D1*'],
    ['five exercises', ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name, sets: 2, group: 'g' })), 'A1 B1 C1 D1 E1* A2 B2 C2 D2 E2*'],
    ['one exercise twice', [PULL, PULL], 'A1 B1* A2 B2* A3 B3*'],
    ['a timed one beside a loaded one', [{ ...PULL, unit: 'seconds' }, PUSH], 'A1 B1* A2 B2* A3 B3*'],
    ['the coach wrote no rest at all: 0', [{ ...PULL, rest: 0 }, { ...PUSH, rest: 0 }], 'A1 B1 A2 B2 A3 B3'],
    ['two rows with the same id that do not stand together are no superset', [{ ...PULL, sets: 2 }, { ...SQUAT, sets: 1 }, { ...PUSH, sets: 2 }], 'A1* A2* B1* C1* C2*'],
    ['no superset: as it always was', [{ ...SQUAT, sets: 2 }, { ...CURL, sets: 2 }], 'A1* A2* B1* B2*'],
  ])('%s', async (_what, rows, order) => {
    expect(await play(await open(...rows))).toBe(order);
  });

  it.each<[string, number | null, number | null, string]>([
    ['the longest that is written', 90, 45, '1:30'], ['one is left empty', 30, null, '0:30'], ['none is written', null, null, '1:00'],
  ])('the rest after a round: %s', async (_what, a, b, time) => {
    const view = await open({ ...PULL, rest: a }, { ...PUSH, rest: b });
    await tick(view, 'A1', 'B1');
    expect(within(view.getByTestId('rest-timer')).getByText(time)).toBeTruthy();
  });
});

describe('a client who does it another way still gets every rest', () => {
  it.each<[string, Row[], string[], string, string | null]>([
    ['all sets of the first, then all of the second', PAIR, ['A1', 'A2', 'A3', 'B1', 'B2', 'B3'], 'A1 A2* A3* B1* B2* B3*', null],
    ['all sets of the second first', PAIR, ['B1', 'B2', 'B3', 'A1'], 'B1 B2* B3* A1*', 'A2'],
    ['one exercise left out for the whole workout', PAIR, ['A1', 'A2', 'A3'], 'A1 A2* A3*', 'B1'],
    ['one set skipped: it stays the next one, and the round after it still ends in a rest', PAIR, ['A1', 'B1', 'B2', 'B3'], 'A1 B1* B2 B3*', 'A2'],
    ['back to a set: open again, then closed', PAIR, ['A1', 'B1', 'B1', 'B1'], 'A1 B1* B1 B1*', 'A2'],
  ])('%s', async (_what, rows, spots, order, then) => {
    const view = await open(...rows);
    expect(await tick(view, ...spots)).toBe(order);
    expect(next(view)).toBe(then);
  });

  it('two rows tapped at once are two sets done, and the round is closed', async () => {
    const view = await open(...PAIR);
    if (view.queryByTestId('exercise-waiting-1')) await press(view, 'exercise-waiting-1');
    const pills = ['set-done-0-0', 'set-done-1-0'].map((id) => view.getByTestId(id));
    await act(async () => { pills.forEach((p) => { fireEvent.press(p); }); });
    expect(view.getByText('2 / 6 sets')).toBeTruthy();
    expect([rests(view), next(view)]).toEqual([true, 'A2']);
  });

  it('a set added to one of the two is a round of its own', async () => {
    const view = await open({ ...PULL, sets: 1 }, { ...PUSH, sets: 1 });
    if (view.queryByTestId('exercise-waiting-1')) await press(view, 'exercise-waiting-1');
    await act(async () => { fireEvent.press(view.getAllByText('Add set')[1]); });
    expect(await play(view)).toBe('A1 B1* B2*');
  });
});

describe('the card', () => {
  it('open: the head, the notes with their names, the rounds, one rest, and the tools of each exercise', async () => {
    const view = await open({ ...PULL, note: 'Slow.' }, { ...PUSH, sets: 2 });
    expect([block(view), view.getAllByText('Superset').length]).toEqual(['Block A of A', 1]);
    expect(view.getByText('Pull-up, then Push-up, then rest 1:00')).toBeTruthy();
    expect(view.getByText('Pull-up: Slow.')).toBeTruthy();
    expect(view.getAllByText(/^Round \d$/).map((t) => t.props.children)).toEqual(['Round 1', 'Round 2', 'Round 3']);
    expect(view.queryByText(/^Set \d/)).toBeNull();
    for (const name of ['Pull-up', 'Push-up']) for (const label of [`How to do ${name}`, `Remove ${name}`, `Swap ${name}`, `Notes for ${name}`]) expect(view.getByLabelText(label)).toBeTruthy();
    expect(view.getAllByLabelText(/^Set rest for/)).toHaveLength(3);
    await pressLabel(view, 'Set rest for the superset to 90 seconds');
    expect(view.getByText('Pull-up, then Push-up, then rest 1:30')).toBeTruthy();
    await tick(view, 'A1', 'B1');
    expect(within(view.getByTestId('rest-timer')).getByText('1:30')).toBeTruthy();
  });

  it.each<[string, number, string, RegExp | null]>([
    ['a rest of its own', 75, 'Pull-up, then Push-up, then rest 1:15', /^Rest: 75s/], ['no rest: the last part is left out', 0, 'Pull-up, then Push-up', null],
  ])('the order at the top: %s', async (_what, rest, order, own) => {
    const view = await open({ ...PULL, rest }, { ...PUSH, rest: 0 });
    expect(view.getByText(order)).toBeTruthy();
    if (own) expect(view.getAllByText(own)).toHaveLength(1);
  });

  it('read aloud: each control of a row names its exercise', async () => {
    const view = await open(PULL, { ...PUSH, unit: 'seconds' });
    const label = (id: string) => view.getByTestId(id).props.accessibilityLabel;
    expect([label('set-weight-0-0'), label('set-reps-0-0'), label('set-done-0-0')]).toEqual(['Pull-up, set 1 weight in pounds', 'Pull-up, set 1 reps', 'Pull-up, as planned, mark set 1 done']);
    expect([label('set-value-1-1'), label('set-done-1-1')]).toEqual(['Push-up, set 2, 50 pounds, 8 seconds. Change the numbers', 'Push-up, as planned, mark set 2 done']);
    await press(view, 'set-value-1-1');
    expect(label('remove-set-1-1')).toBe('Remove set 2 from Push-up');
  });

  it("last time's numbers: read aloud with the name, and in line with the row over them", async () => {
    mockHistory = [{ id: 'w', exercises: [{ exercise_name: 'Push-up', sets_completed: 1, weight_per_set: [45], reps_per_set: [6] }] }];
    const view = await open(...PAIR);
    await tick(view, 'A1');
    const last = view.getByLabelText('Push-up, use previous set 1: 45 pounds, 6 reps');
    expect(StyleSheet.flatten(last.props.style).paddingLeft).toBe(0);
    await act(async () => { fireEvent.press(last); });
    expect(await play(view, 1)).toBe('B1*');
    expect(view.getByTestId('set-value-1-0').props.accessibilityLabel).toBe('Push-up, set 1, 45 pounds, 6 reps. Change the numbers');
  });

  it('one letter for a superset; closed before its turn, open at a tap, folded when it is done and left', async () => {
    const rows = [{ ...SQUAT, sets: 1 }, { ...PULL, sets: 2 }, { ...PUSH, sets: 1 }, { ...CURL, sets: 2 }];
    let view = await open(...rows);
    expect(block(view)).toBe('Block A of C');
    const closed = within(view.getByTestId('exercise-waiting-1'));
    expect([closed.getByText('B', { includeHiddenElements: true }), closed.getByText('Pull-up + Push-up'), closed.getByText('Superset \u00b7 2 rounds')]).toHaveLength(3);
    expect(view.getByTestId('exercise-waiting-1').props.accessibilityLabel).toBe('Show sets for Pull-up + Push-up, Superset \u00b7 2 rounds');
    expect(within(view.getByTestId('exercise-waiting-3')).getByText('C', { includeHiddenElements: true })).toBeTruthy();
    await press(view, 'exercise-waiting-1');
    expect(view.getByText('Pull-up, then Push-up, then rest 1:00')).toBeTruthy();
    await view.unmount();
    view = await open(...rows);
    expect(await play(view, 4)).toBe('A1* B1 C1* B2*');
    expect([block(view), view.queryAllByTestId('exercise-folded-1').length]).toEqual(['Block C of C', 0]);
    await tick(view, 'D1');
    const folded = within(view.getByTestId('exercise-folded-1'));
    expect([folded.getByText('B \u00b7 Pull-up + Push-up'), folded.getByText('3 of 3 sets complete')]).toHaveLength(2);
    await press(view, 'exercise-folded-1');
    expect(view.getByTestId('set-done-1-1').props.accessibilityState.checked).toBe(true);
    await pressLabel(view, 'Hide sets for Pull-up + Push-up');
    expect(view.getByTestId('exercise-folded-1').props.accessibilityLabel).toBe('Show sets for Pull-up + Push-up, 3 of 3 sets complete');
  });
});

it('no new line is cut off, off the card or broken inside a word: a name of 60 letters, each phone and text size', async () => {
  const LONG = 'Single arm half kneeling landmine press with a slow lowering';
  expect(LONG).toHaveLength(60);
  const texts = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(texts).join(''));
  const wrong: string[] = [];
  mockHistory = [{ id: 'w', exercises: [LONG, 'Push-up', 'Curl'].map((exercise_name) => ({ exercise_name, sets_completed: 3, weight_per_set: [45, 45, 45], reps_per_set: [6, 6, 6], ...(exercise_name === 'Push-up' ? { asked_unit: 'seconds' } : {}) })) }];
  for (const [width, height] of [[320, 568], [375, 667], [390, 844]]) for (const text of [1, 1.3, 2]) {
    const phone = hold(width, height, text);
    const view = await open({ ...PULL, name: LONG, note: 'Slow.' }, { ...PUSH, unit: 'seconds' }, { ...CURL, group: 'g' });
    const all = onPhone([view.toJSON() as unknown as Part], phone);
    const card = all.find((p) => p.part.props.testID === 'exercise-active-0')!;
    // The order, the note, three rounds, three names in each.
    const ours = all.filter((p) => p.part.type === 'Text' && p.y > card.y && p.y < card.y + card.height && /, then |^Round \d$|: Slow\.$|^Single arm half kneeling landmine press with a slow lowering$|^Push-up$|^Curl$/.test(texts(p.part)));
    expect(ours).toHaveLength(1 + 1 + 3 + 9 + 3); // and each name once more over its tools
    ours.forEach((t) => {
      const each = texts(t.part).split(/\s+/).map((w) => ({ ...t.part, children: [w] }));
      const longest = Math.max(...onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: each }], { ...phone, width: 9999 }).slice(2).map((w) => w.width));
      const whole = t.x >= card.x && t.x + t.width <= card.x + card.width + 0.5 && t.y + t.height <= card.y + card.height + 0.5;
      if (!whole || longest > t.width + 0.5) wrong.push(`${width} at ${text}: ${texts(t.part)}`);
    });
    const inside = all.filter((p) => /^set-(row|done)-/.test(String(p.part.props.testID)) && p.x >= card.x && p.x + p.width <= card.x + card.width + 0.5);
    if (inside.length !== 18) wrong.push(`${width} at ${text}: ${inside.length} of 18 rows and pills on the card`);
    // Last time's numbers stand under the numbers and the pill of their row, and begin where the numbers do.
    const rows = all.filter((p) => /^set-row-/.test(String(p.part.props.testID)));
    const pills = all.filter((p) => /^set-done-/.test(String(p.part.props.testID)));
    const last = all.filter((p) => texts(p.part) === 'Previous' && p.part.type === 'Text');
    expect(last).toHaveLength(9);
    last.forEach((l, i) => {
      if (l.y < pills[i].y + pills[i].height - 0.5 || l.y + l.height > rows[i].y + rows[i].height + 0.5 || Math.abs(l.x - rows[i].x - 16) > 0.5) wrong.push(`${width} at ${text}: Previous of row ${i + 1} at ${l.x - rows[i].x}, ${l.y - rows[i].y} of ${rows[i].height}`);
    });
    await view.unmount();
    qc.clear();
  }
  expect(wrong).toEqual([]);
}, 120000);

describe('changed on the way', () => {
  it('a swap in the middle of round 2 goes on in round 2, and the head names who is there now', async () => {
    const view = await open(...PAIR);
    await tick(view, 'A1', 'B1');
    await swap(view, 'Pull-up');
    expect(view.getByText('Chin-up, then Push-up, then rest 1:00')).toBeTruthy();
    expect(view.getAllByText(/^Round \d$/)).toHaveLength(3);
    expect(view.getByTestId('set-done-0-0').props.accessibilityState.checked).toBe(true);
    expect(view.getByTestId('set-done-1-0').props.accessibilityLabel).toBe('Chin-up, as planned, mark set 2 done');
    expect(await play(view)).toBe('B1 C2* B2 C3*');
    expect(view.getByText('6 / 6 sets')).toBeTruthy();
  });

  it('a swap before the first set, and one after the last of its own, keep the superset and its rounds', async () => {
    const view = await open(...PAIR.map((r) => ({ ...r, sets: 2 })));
    await swap(view, 'Push-up', false);
    expect(view.getByText('Pull-up, then Chin-up, then rest 1:00')).toBeTruthy();
    expect(await tick(view, 'B1', 'B2')).toBe('B1 B2*');
    await swap(view, 'Chin-up');
    expect(view.getAllByText(/^Round \d$/)).toHaveLength(2);
    expect(await play(view)).toBe('A1 C1* A2 C2*');
  });

  it('a set removed after a swap: the question names the round, and the sets after it move up a round', async () => {
    const view = await open(...PAIR);
    await tick(view, 'A1');
    await swap(view, 'Pull-up');
    await tick(view, 'C1', 'B1'); // Chin-up's first set, done in round 2
    await press(view, 'set-value-1-0');
    await press(view, 'remove-set-1-0');
    expect((Alert.alert as jest.Mock).mock.calls.slice(-1)[0][0]).toBe('Remove set 2?');
    await answer('Remove');
    expect(view.getByTestId('set-done-1-0').props.accessibilityLabel).toBe('Chin-up, as planned, mark set 2 done');
    expect(await play(view)).toBe('B1 C2* C3*');
  });

  it('the one swapped away goes with the last of its sets, and has no more to add or to move', async () => {
    const view = await open({ ...PULL, note: 'Slow.' }, PUSH);
    await tick(view, 'A1');
    await swap(view, 'Pull-up');
    expect(view.getByLabelText('How to do Pull-up')).toBeTruthy();
    expect(view.queryByText('Pull-up: Slow.')).toBeNull();
    expect([view.queryAllByLabelText(/^(Swap|Move) Pull-up/).length, view.getAllByText('Add set').length]).toEqual([0, 2]);
    await press(view, 'set-value-0-0');
    await press(view, 'remove-set-0-0');
    await answer('Remove');
    expect(view.queryByLabelText('How to do Pull-up')).toBeNull();
    expect(view.getByText('Chin-up, then Push-up, then rest 1:00')).toBeTruthy();
    expect(await play(view)).toBe('B1* A1 B2* A2 B3*');
  });

  it('a set added after a swap is the round after its last', async () => {
    const view = await open({ ...PULL, sets: 2 }, { ...PUSH, sets: 2 });
    await tick(view, 'A1', 'B1');
    await swap(view, 'Pull-up');
    await act(async () => { fireEvent.press(view.getAllByText('Add set')[0]); });
    expect(view.getAllByText(/^Round \d$/)).toHaveLength(3);
    expect(await play(view)).toBe('B1 C2* B2*');
  });

  it('the arrows inside: the order of the round changes with them, and an open number stays with its exercise', async () => {
    const view = await open(PULL, { ...PUSH, sets: 2 });
    await press(view, 'set-value-1-1');
    await pressLabel(view, 'Move Push-up up');
    expect(view.getByText('Push-up, then Pull-up, then rest 1:00')).toBeTruthy();
    expect(view.getByTestId('set-value-1-1').props.accessibilityLabel).toMatch(/^Pull-up, set 2/);
    expect([view.getByLabelText('Move Push-up up').props.accessibilityState?.disabled ?? view.getByLabelText('Move Push-up up').props.disabled, await play(view)]).toEqual([true, 'A1 B1* A2 B2* B3*']);
  });

  it('one of two removed: the other is a normal exercise again, with its sets', async () => {
    const view = await open(...PAIR, SQUAT);
    await tick(view, 'A1', 'B1');
    await pressLabel(view, 'Remove Pull-up');
    await answer('Remove');
    expect([view.queryAllByText(/Superset|Round/).length, block(view)]).toEqual([0, 'Block A of B']);
    expect(view.getByLabelText('Set 2 weight in pounds')).toBeTruthy();
    expect(await play(view, 3)).toBe('A2* A3* B1*');
  });

  it('one of two removed after a swap: what is left are normal exercises', async () => {
    const view = await open(...PAIR);
    await tick(view, 'A1', 'B1');
    await swap(view, 'Pull-up');
    await pressLabel(view, 'Remove Push-up');
    await answer('Remove');
    expect([view.queryAllByText(/Superset|Round/).length, block(view)]).toEqual([0, 'Block B of B']);
    expect(await play(view)).toBe('B1* B2*');
  });

  // [the rests the coach wrote, what is done before the first exercise is removed, the rest after the next set]
  it.each<[string, [number | null, number | null], (view: View) => Promise<unknown>, string]>([
    ['its own', [90, 45], async () => undefined, '0:45'], ['none was written: the timer\'s own', [90, null], async () => undefined, '1:00'],
    ['the client chose another one', [90, 45], (view) => pressLabel(view, 'Set rest for the superset to 120 seconds'), '2:00'],
    ['swapped on the way', [90, 45], (view) => swap(view, 'Push-up', false), '0:45'],
  ])('one of two removed: the other rests as the coach wrote for it, %s', async (_what, [a, b], before, time) => {
    const view = await open({ ...PULL, rest: a }, { ...PUSH, rest: b });
    await before(view);
    await pressLabel(view, 'Remove Pull-up');
    expect(await tick(view, 'A1')).toBe('A1*');
    expect(within(view.getByTestId('rest-timer')).getByText(time)).toBeTruthy();
  });

  it("after a swap the name of last time's numbers says which set they come from", async () => {
    mockHistory = [{ id: 'w', exercises: [{ exercise_name: 'Chin-up', sets_completed: 2, weight_per_set: [20, 25], reps_per_set: [7, 5] }] }];
    const view = await open(...PAIR);
    await tick(view, 'A1', 'B1');
    await swap(view, 'Pull-up');
    expect(view.getByLabelText('Chin-up, use previous set 1: 20 pounds, 7 reps')).toBeTruthy(); // it stands in round 2
    await tick(view, 'B1', 'C2');
    expect(view.getByLabelText('Chin-up, use previous set 2: 25 pounds, 5 reps')).toBeTruthy();
  });

  it('a set of the one swapped away is opened again: it is not the next one, holds no round open and can be done again', async () => {
    const view = await open(...PAIR.map((r) => ({ ...r, sets: 2 })));
    await tick(view, 'A1');
    await swap(view, 'Pull-up');
    await tick(view, 'A1');
    expect([view.getByTestId('set-done-0-0').props.accessibilityState.checked, next(view)]).toEqual([false, 'C1']);
    expect(await play(view)).toBe('C1* B1 C2*');
    await tick(view, 'A1');
    expect(view.getByText('4 / 4 sets')).toBeTruthy();
  });

  // The arrows, as on the coach's page: the row, the way, the order after it.
  it.each<[string, number, -1 | 1, string]>([
    ['inside: past the next one', 1, 1, 'Squat Push-up Pull-up Curl Row Dip'], ['at its lower edge: the whole superset, past the next one in one jump', 2, 1, 'Squat Curl Row Pull-up Push-up Dip'],
    ['at its upper edge: the whole superset', 1, -1, 'Pull-up Push-up Squat Curl Row Dip'], ['a normal one past a superset in one jump', 0, 1, 'Pull-up Push-up Squat Curl Row Dip'],
    ['the same from below', 5, -1, 'Squat Pull-up Push-up Dip Curl Row'], ['the first one up: nothing', 0, -1, 'Squat Pull-up Push-up Curl Row Dip'],
  ])('an arrow, %s', (_what, index, way, order) => {
    const list = routineSessionExercises(seeds([SQUAT, PULL, PUSH, { ...CURL, group: 'h' }, { name: 'Row', group: 'h' }, { name: 'Dip' }]));
    expect(moveExercise(list, index, way).map((e) => e.exerciseName).join(' ')).toBe(order);
  });

  it('two supersets with the same id, and the exercise between them moved away: still two', async () => {
    const view = await open(...PAIR.map((r) => ({ ...r, sets: 1 })), { ...SQUAT, sets: 1 }, { ...CURL, sets: 1, group: 'g' }, { name: 'Row', sets: 1, group: 'g' });
    await press(view, 'exercise-waiting-2');
    await pressLabel(view, 'Move Squat up');
    expect([block(view), await play(view)]).toEqual(['Block A of C', 'A1* B1 C1* D1 E1*']);
  });

  it('an exercise that is added stands outside, at the end', async () => {
    const view = await open(...PAIR.map((r) => ({ ...r, sets: 1 })));
    await act(async () => { fireEvent.press(view.getByText('Add exercise')); });
    await pick(view);
    expect([block(view), await play(view, 3)]).toEqual(['Block A of B', 'A1 B1* C1*']);
  });
});

describe('the app is left', () => {
  let listeners: Array<(s: string) => void> = [];
  beforeEach(() => {
    listeners = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      listeners.push(handler as (s: string) => void);
      return { remove: () => { listeners = listeners.filter((l) => l !== handler); } } as ReturnType<typeof AppState.addEventListener>;
    });
  });
  const leave = () => act(async () => { [...listeners].forEach((l) => l('background')); for (let i = 0; i < 9; i += 1) await Promise.resolve(); });

  it.each<[string, string[], string]>([
    ['after a round', ['A1', 'B1'], 'Rest over. Next: Pull-up, set 2.'], ['one passed over', ['A1', 'A2'], 'Rest over. Next: Push-up, set 1.'],
    ['after the last round', ['A1', 'B1', 'A2', 'B2', 'A3', 'B3'], 'Rest over. Next: Squat, set 1.'],
  ])('the alert names the set the page shows as next: %s', async (_what, spots, body) => {
    const view = await open(...PAIR, SQUAT);
    await tick(view, ...spots);
    await leave();
    expect(mockAlert.mock.calls.map(([n]) => n.content.body)).toEqual([body]);
  });

  it('closed between A2 and B2, after a swap in round 1: it comes back as it was, with B2 next', async () => {
    const first = await open(...PAIR);
    await tick(first, 'A1');
    await swap(first, 'Pull-up');
    await tick(first, 'C1', 'B1'); // Chin-up's first set is in round 2
    await leave();
    const saved = JSON.parse(JSON.stringify(mockSave.mock.calls.slice(-1)[0][1]));
    await first.unmount();
    expect(isUntouchedSession(saved)).toBe(false);
    mockLoad.mockResolvedValue({ isStale: false, session: { version: 1, updatedAtMs: Date.now(), ...saved } });
    mockParams = { ...mockParams, resume: true };
    const view = await show();
    await waitFor(() => expect(view.getByText('3 / 6 sets')).toBeTruthy());
    expect(view.getByText('Chin-up, then Push-up, then rest 1:00')).toBeTruthy();
    expect([next(view), await play(view)]).toEqual(['C2', 'C2* B2 C3*']);
  });
});

it('what is sent is what main sends: exercise by exercise, every set', async () => {
  const view = await open({ ...PULL, sets: 2, note: 'Slow.' }, { ...PUSH, sets: 2, unit: 'seconds' }, { ...SQUAT, sets: 1, id: 'seed:legs-004' });
  await tick(view, 'A1', 'B1', 'A2', 'C1');
  await act(async () => { fireEvent.press(view.getByTestId('finish-workout')); });
  await answer('Finish');
  await waitFor(() => expect(mockCreate).toHaveBeenCalled());
  const done = { notes: '', plan_assignment_id: 'wed' };
  const payload = {
    date: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), workout_name: 'Full body A', workout_type: 'strength', duration_minutes: 0, notes: '',
    exercises: [
      { exercise_name: 'Pull-up', muscle_group: 'full_body', sets_completed: 2, weight_per_set: [50, 50], reps_per_set: [8, 8], ...done, plan_order: 1 },
      { exercise_name: 'Push-up', muscle_group: 'full_body', sets_completed: 1, weight_per_set: [50], reps_per_set: [8], ...done, plan_order: 2 },
      { exercise_name: 'Squat', muscle_group: 'legs', sets_completed: 1, weight_per_set: [50], reps_per_set: [8], ...done, plan_order: 3 },
    ],
  };
  const set = (set_index: number, status = 'completed') => ({ set_index, status, actual_reps: 8, actual_weight_lbs: 50 });
  const completion_payload = { exercises: [
    { exerciseName: 'Pull-up', workoutPlanExerciseId: null, sets: [set(1), set(2)] },
    { exerciseName: 'Push-up', workoutPlanExerciseId: null, sets: [set(1), set(2, 'skipped')] },
    { exerciseName: 'Squat', workoutPlanExerciseId: null, sets: [set(1)] },
  ] };
  expect(mockCreate.mock.calls).toStrictEqual([[payload]]);
  expect(mockQueue.mock.calls).toStrictEqual([[{
    clientKey: expect.any(String), payload, userId: 'client-a', sessionName: 'Full body A', durationMinutes: 0,
    assignment: { assignmentId: 'wed', input: { completion_payload, idempotency_key: expect.any(String), started_at: expect.any(String) } },
  }]]);
});
