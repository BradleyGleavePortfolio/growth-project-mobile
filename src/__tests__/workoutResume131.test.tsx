/**
 * WORKOUT-RESUME-131: reopening a saved live workout.
 *
 *   - A workout reopened more than 12 hours after its last change counted its
 *     clock up to "now": a one-hour workout reopened the next day was saved
 *     as 30 hours (more than the server accepts). It now counts up to that
 *     last change and carries on from the reopen, and the gap stays out when
 *     the workout is reopened again.
 *   - The phone closed the app in the background before anything was
 *     entered: the next, different workout opened the old empty one under
 *     its old name. The empty one is now cleared and the chosen workout opens.
 *   - A saved workout with anything entered still reopens, whichever workout
 *     is opened (TRAIN-GATE-128, m#521 Sol B).
 */
import React from 'react';
import { Alert, AppState, type AppStateStatus } from 'react-native';
import * as library from '@testing-library/react-native';
import { render, act, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  loadActiveWorkoutSession,
  saveActiveWorkoutSession,
} from '../storage/activeWorkoutSession';
import { isUntouchedSession, resumedPausedMs, routineSessionExercises } from '../utils/workout/workoutLogging';

jest.mock('../screens/client/active-workout/line/clipSlot', () => ({ useClipSlot: () => null })); // the pages without a clip: it is no part of what a workout keeps and sends
jest.mock('../config/featureFlags', () => ({ featureFlags: { coachBrief: true, romanChat: false } }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', role: 'client' }) }));
let mockRouteParams: Record<string, unknown> = {};
const mockSetParams = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(), goBack: jest.fn(), setParams: mockSetParams, dispatch: jest.fn(),
    addListener: () => () => undefined,
  }),
  useRoute: () => ({ params: mockRouteParams }),
}));
let mockMutateOptions: { onError?: (e: unknown) => void } | null = null;
const mockMutate = jest.fn((_vars: unknown, options: typeof mockMutateOptions) => { mockMutateOptions = options; });
jest.mock('../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: mockMutate }) }));
jest.mock('../services/api', () => ({ workoutApi: { getAll: jest.fn(async () => ({ data: [] })) } }));
jest.mock('../db/workoutDb', () => ({ getAllExercises: jest.fn(async () => []) }));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn(async () => undefined) } }));
const mockQueueWorkout = jest.fn(async (..._a: unknown[]) => ({ id: 'q1', alreadySynced: false, serverId: null }));
jest.mock('../offline', () => ({
  queueWorkout: (...a: unknown[]) => mockQueueWorkout(...a),
  settleQueuedWorkout: jest.fn(async () => undefined),
  releaseQueuedWorkout: jest.fn(async () => undefined),
  triggerSync: jest.fn(async () => undefined),
}));

import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import { loggerOf } from '../testSupport/logger';

const HOUR = 60 * 60 * 1000;
const PUSH = {
  routineName: 'Push Day',
  exercises: JSON.stringify([{ exerciseId: 'ex-1', exerciseName: 'Bench Press', sets: 2, reps: 8, restSec: 90, weightLbs: 135 }]),
};
const LEGS = {
  routineName: 'Leg Day',
  exercises: JSON.stringify([{ exerciseId: 'ex-2', exerciseName: 'Back Squat', sets: 3, reps: 5, restSec: 120 }]),
};
const set = (completed: boolean) => ({ reps: 8, weight: 135, completed });

let listeners: Array<(state: AppStateStatus) => void> = [];
let spies: jest.SpyInstance[] = [];

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockMutateOptions = null;
  listeners = [];
  spies = [
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: () => { listeners = listeners.filter((l) => l !== listener); } };
    }),
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => {
      (buttons ?? []).find((b) => b.text === 'Finish')?.onPress?.();
    }),
  ];
});
afterEach(async () => { await library.cleanup(); qc.clear(); spies.forEach((s) => s.mockRestore()); });

const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const { soFar, note, more, finish } = loggerOf(library, flush);
const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
/** The app goes to the background: the screen writes its latest state at once. */
const background = () => act(async () => { [...listeners].forEach((l) => l('background')); await flush(); });

async function open(params: Record<string, unknown>, exerciseName: string) {
  mockRouteParams = params;
  const view = await render(<QueryClientProvider client={qc}><ActiveWorkoutScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByText(exerciseName)).toBeTruthy());
  await act(flush);
  return view;
}

/** The clock behind the dots, in seconds. */
async function expectClockNear(seconds: number) {
  const [clock] = await soFar();
  const shown = clock.split(':').map(Number).reduce((total, part) => total * 60 + part, 0);
  expect(shown).toBeGreaterThanOrEqual(seconds);
  expect(shown).toBeLessThan(seconds + 120);
}

/** One hour of training (one set ticked) that started 30 hours ago, last changed 29 hours ago. */
async function saveYesterdaysWorkout(now: number) {
  await saveActiveWorkoutSession('c1', {
    startedAtMs: now - 30 * HOUR,
    routineName: 'Push Day',
    exercisesJson: PUSH.exercises,
    idempotencyKey: 'k-1',
    sessionExercises: [{ exerciseId: 'ex-1', exerciseName: 'Bench Press', restSec: 90, sets: [set(true), set(false)] }],
  }, now - 29 * HOUR);
}

describe('a workout reopened more than 12 hours after its last change', () => {
  it('counts the clock only up to that change, and Finish sends that duration', async () => {
    const now = Date.now();
    await saveYesterdaysWorkout(now);
    await open({ ...PUSH, resume: true }, 'Bench Press');
    await expectClockNear(3600);

    await finish();
    await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(1));
    const queued = mockQueueWorkout.mock.calls[0][0] as { clientKey: string; durationMinutes: number; payload: { duration_minutes: number } };
    expect(queued.payload.duration_minutes).toBe(60);
    expect(queued.durationMinutes).toBe(60);
    expect(mockMutate.mock.calls[0][0]).toMatchObject({ duration_minutes: 60 });
    // Same workout: its start (and so its offline copy's key) is unchanged.
    expect(queued.clientKey).toBe(`c1:${now - 30 * HOUR}`);

    // A refused save keeps the workout on the phone with the gap still left out.
    await act(async () => {
      mockMutateOptions!.onError!(Object.assign(new Error('Bad Request'), { response: { status: 400, data: {} } }));
      await flush();
    });
    await waitFor(async () => expect((await loadActiveWorkoutSession('c1'))?.session.pausedMs).toBeGreaterThanOrEqual(29 * HOUR));
  });

  it('keeps the gap out when the workout is reopened again later', async () => {
    const now = Date.now();
    await saveYesterdaysWorkout(now);
    const first = await open({ ...PUSH, resume: true }, 'Bench Press');
    await background();
    await first.unmount();
    const saved = await loadActiveWorkoutSession('c1');
    expect(saved?.isStale).toBe(false);
    expect(saved?.session.startedAtMs).toBe(now - 30 * HOUR);

    await open({ ...PUSH, resume: true }, 'Bench Press');
    await expectClockNear(3600);
  });

  it('a workout reopened within 12 hours still counts from its start', async () => {
    const now = Date.now();
    await saveActiveWorkoutSession('c1', {
      startedAtMs: now - 40 * 60_000,
      routineName: 'Push Day',
      exercisesJson: PUSH.exercises,
      idempotencyKey: 'k-2',
      sessionExercises: [{ exerciseId: 'ex-1', exerciseName: 'Bench Press', restSec: 90, sets: [set(true), set(false)] }],
    }, now - 5 * 60_000);
    await open({ ...PUSH, resume: true }, 'Bench Press');
    await expectClockNear(40 * 60);
  });
});

describe('the phone closed the app before anything was entered', () => {
  it('opening a different workout clears the empty one and opens the chosen workout', async () => {
    const first = await open(PUSH, 'Bench Press');
    await background();
    await first.unmount();
    expect((await loadActiveWorkoutSession('c1'))?.session.routineName).toBe('Push Day');

    const next = await open(LEGS, 'Back Squat');
    expect(next.queryByText('Bench Press')).toBeNull();
    expect(mockSetParams).not.toHaveBeenCalled();
    await background();
    const saved = await loadActiveWorkoutSession('c1');
    expect(saved?.session.routineName).toBe('Leg Day');
    expect(saved?.session.sessionExercises.map((e) => e.exerciseName)).toEqual(['Back Squat']);
  });

  it('opening the same workout again goes back into the saved one', async () => {
    const first = await open(PUSH, 'Bench Press');
    await background();
    await first.unmount();
    const before = await loadActiveWorkoutSession('c1');

    await open(PUSH, 'Bench Press');
    await background();
    const after = await loadActiveWorkoutSession('c1');
    expect(after?.session.startedAtMs).toBe(before?.session.startedAtMs);
    expect(after?.session.idempotencyKey).toBe(before?.session.idempotencyKey);
  });

  // LINE-ON-M: who skips and leaves has done nothing, and is not held by it.
  it('exercises that were only skipped hold no workout: the same one keeps them skipped, another one opens', async () => {
    const plan = { ...PUSH, exercises: JSON.stringify(JSON.parse(PUSH.exercises).map((e: object) => ({ ...e, planOrder: 1 }))) };
    const first = await open(plan, 'Bench Press');
    await more('line-skip');
    expect(first.getByText('Skipped')).toBeTruthy();
    await background();
    await first.unmount();

    const again = await open(plan, 'Bench Press');
    expect(again.getByText('Skipped')).toBeTruthy();
    await background();
    await again.unmount();

    const next = await open(LEGS, 'Back Squat');
    expect(next.queryByText('Bench Press')).toBeNull();
    expect(mockSetParams).not.toHaveBeenCalled();
  });

  it('a saved workout with notes but no ticked set still reopens when another workout is opened', async () => {
    const first = await open(PUSH, 'Bench Press');
    await note('Left shoulder tight');
    await background();
    await first.unmount();

    const next = await open(LEGS, 'Bench Press');
    expect(next.queryByText('Back Squat')).toBeNull();
    await more('line-notes-row');
    expect(next.getByTestId('line-note-field').props.value).toBe('Left shoulder tight');
    expect(mockSetParams).toHaveBeenCalledWith(expect.objectContaining({ routineName: 'Push Day' }));
  });
});

describe('helpers', () => {
  it('a session is untouched only exactly as it opened', () => {
    const opened = { exercisesJson: PUSH.exercises, sessionExercises: routineSessionExercises(PUSH.exercises) };
    expect(isUntouchedSession(opened)).toBe(true);
    expect(isUntouchedSession({ ...opened, workoutNotes: '  ' })).toBe(true);
    expect(isUntouchedSession({ ...opened, workoutNotes: 'Felt good' })).toBe(false);
    const [bench] = opened.sessionExercises;
    expect(isUntouchedSession({ ...opened, sessionExercises: [{ ...bench, sets: [set(true), set(false)] }] })).toBe(false);
    expect(isUntouchedSession({ ...opened, sessionExercises: [{ ...bench, sets: [{ ...bench.sets[0], reps: 12 }, bench.sets[1]] }] })).toBe(false);
    expect(isUntouchedSession({ ...opened, sessionExercises: [bench, bench] })).toBe(false);
    expect(isUntouchedSession({ ...opened, sessionExercises: [{ ...bench, notes: 'Grip' }] })).toBe(false);
    expect(isUntouchedSession({ ...opened, sessionExercises: [{ ...bench, skipped: true }] })).toBe(true);
    expect(isUntouchedSession({ ...opened, sessionExercises: [{ ...bench, skipped: true, sets: [set(true), set(false)] }] })).toBe(false);
  });

  it('time left out of the clock: the gap since the last change, only past 12 hours', () => {
    const now = 100 * HOUR;
    expect(resumedPausedMs({ updatedAtMs: now - HOUR }, false, now)).toBe(0);
    expect(resumedPausedMs({ updatedAtMs: now - 20 * HOUR }, true, now)).toBe(20 * HOUR);
    expect(resumedPausedMs({ updatedAtMs: now - 20 * HOUR, pausedMs: 3 * HOUR }, true, now)).toBe(23 * HOUR);
    expect(resumedPausedMs({ updatedAtMs: now - HOUR, pausedMs: 3 * HOUR }, false, now)).toBe(3 * HOUR);
    expect(resumedPausedMs({ updatedAtMs: now, pausedMs: Number.NaN }, false, now)).toBe(0);
    expect(resumedPausedMs({ updatedAtMs: now, pausedMs: -5 }, false, now)).toBe(0);
  });
});
