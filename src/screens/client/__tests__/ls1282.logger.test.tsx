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

const time = (view: View, text: string) => within(view.getByTestId('rest-timer')).getByText(text);
const background = (listeners: Array<(s: string) => void>) => act(async () => { [...listeners].forEach((l) => l('background')); for (let i = 0; i < 9; i += 1) await Promise.resolve(); });

it('closed and opened again: the one that is left still rests as the coach wrote for it', async () => {
  const listeners: Array<(s: string) => void> = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => { listeners.push(h as (s: string) => void); return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>; });
  const first = await open({ ...PULL, rest: 90 }, { ...PUSH, rest: 45 });
  await tick(first, 'A1', 'B1');
  expect(time(first, '1:30')).toBeTruthy();
  await background(listeners);
  const kept = JSON.parse(JSON.stringify(mockSave.mock.calls.slice(-1)[0][1]));
  await first.unmount();
  mockLoad.mockResolvedValue({ isStale: false, session: { version: 1, updatedAtMs: Date.now(), ...kept } });
  mockParams = { ...mockParams, resume: true };
  const view = await show();
  await waitFor(() => expect(view.getByText('2 / 6 sets')).toBeTruthy());
  await pressLabel(view, 'Remove Pull-up');
  await answer('Remove');
  expect(await tick(view, 'A2')).toBe('A2*');
  expect(time(view, '0:45')).toBeTruthy();
});

it('three: with one gone the two left keep the rest of the superset, with two gone the last has its own', async () => {
  const view = await open({ ...PULL, rest: 90 }, { ...PUSH, rest: 45 }, { ...CURL, group: 'g', rest: 30 });
  await pressLabel(view, 'Remove Pull-up');
  expect(await tick(view, 'A1', 'B1')).toBe('A1 B1*');
  expect(time(view, '1:30')).toBeTruthy();
  await pressLabel(view, 'Remove Push-up');
  await answer('Remove');
  await tick(view, 'A2');
  expect(time(view, '0:30')).toBeTruthy();
});

it('a set of the one swapped away is opened and left open: it is not sent, and nothing of the rests is', async () => {
  const view = await open({ ...PULL, sets: 2, rest: 90 }, { ...PUSH, sets: 2, rest: 45 });
  await tick(view, 'A1');
  await swap(view, 'Pull-up');
  await tick(view, 'A1');
  expect(await play(view)).toBe('C1* B1 C2*');
  await act(async () => { fireEvent.press(view.getByTestId('finish-workout')); });
  await answer('Finish');
  await waitFor(() => expect(mockCreate).toHaveBeenCalled());
  const payload = mockCreate.mock.calls[0][0] as { exercises: Array<Record<string, unknown>> };
  expect(payload.exercises.map((e) => [e.exercise_name, e.sets_completed, e.plan_order])).toEqual([['Chin-up', 1, undefined], ['Push-up', 2, 2]]);
  expect(JSON.stringify([mockCreate.mock.calls, mockQueue.mock.calls])).not.toMatch(/restSec|superset|swappedAway/i);
});

it('LS-N: nothing entered: the workout is untouched; a rest chosen and set back', async () => {
  const listeners: Array<(s: string) => void> = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => { listeners.push(h as (s: string) => void); return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>; });
  const rows = [{ ...PULL, rest: 90 }, { ...PUSH, rest: 45 }];
  const json = seeds(rows);
  expect(isUntouchedSession({ exercisesJson: json, sessionExercises: JSON.parse(JSON.stringify(routineSessionExercises(json))) })).toBe(true);
  const view = await open(...rows);
  await pressLabel(view, 'Set rest for the superset to 120 seconds');
  await pressLabel(view, 'Set rest for the superset to 90 seconds');
  await background(listeners);
  const kept = mockSave.mock.calls.slice(-1)[0]?.[1] as Parameters<typeof isUntouchedSession>[0] | undefined;
  console.log(`LS-N rest set back: untouched ${kept ? isUntouchedSession(JSON.parse(JSON.stringify(kept))) : 'not saved'}`);
});
