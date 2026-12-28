/**
 * MISSED-DAY-LOG-M (203-D63, row MISSED-DAY-M, log-day half): "Log it for {day}" opens the logger for a missed day,
 * and the logger saves that day instead of the day the session began: in the POST /workouts body, in the queued copy
 * on the phone (the exact POST body) and in the saved session, so a reopened or resumed workout keeps it. The
 * existing done call still marks the coach's assignment done. Without a chosen day nothing changes (the start day).
 *
 * Wednesday 28 Oct 2026, 18:00 local: she logs Monday 26 Oct's missed workout. Harness from
 * loWorkout187AfterMidnight.screen.test.tsx.
 */
import React from 'react';
import { Alert } from 'react-native';
import { render, act, waitFor, fireEvent } from '@testing-library/react-native';
import type { LoggedWorkout } from '../screens/client/active-workout/sessionQuality';
import type { Exercise } from '../screens/client/active-workout/types';

jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('../config/featureFlags', () => ({
  featureFlags: { coachBrief: true, romanChat: false },
}));

jest.mock('../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'c1', email: 'm@x.io', role: 'client', firstName: 'Marcus' }),
}));

let mockRouteParams: Record<string, unknown> = {};
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
// As the navigator does: the params set are the route's params from the next render on.
const mockSetParams = jest.fn((next: Record<string, unknown>) => {
  mockRouteParams = { ...mockRouteParams, ...next };
});
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  const ReactLib = jest.requireActual('react');
  return {
    ...actual,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: mockGoBack,
      setParams: mockSetParams,
      dispatch: jest.fn(),
      getParent: () => ({ navigate: mockNavigate }),
      addListener: () => () => undefined,
    }),
    useRoute: () => ({ params: mockRouteParams }),
    useFocusEffect: (cb: () => undefined | (() => void)) => {
      ReactLib.useEffect(() => {
        const cleanup = cb();
        return typeof cleanup === 'function' ? cleanup : undefined;
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
    },
  };
});

let capturedMutateOptions: { onSuccess?: (data: unknown) => void; onError?: (e: unknown) => void } | null = null;
const mockMutate = jest.fn((_vars: unknown, options: typeof capturedMutateOptions) => {
  capturedMutateOptions = options;
});
jest.mock('../hooks/useApi', () => ({
  useCreateWorkout: () => ({ mutate: mockMutate }),
}));

const mockLoadActiveWorkoutSession = jest.fn();
const mockSaveActiveWorkoutSession = jest.fn(async (..._a: unknown[]) => undefined);
const mockClearActiveWorkoutSession = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: (...a: unknown[]) => mockLoadActiveWorkoutSession(...a),
  saveActiveWorkoutSession: (...a: unknown[]) => mockSaveActiveWorkoutSession(...a),
  clearActiveWorkoutSession: (...a: unknown[]) => mockClearActiveWorkoutSession(...a),
}));

jest.mock('../services/api', () => ({
  workoutApi: { getRoutines: jest.fn(), getAll: jest.fn(async () => ({ data: [] as LoggedWorkout[] })), getVolume: jest.fn() },
}));

jest.mock('../db/workoutDb', () => ({
  getAllExercises: jest.fn(async (): Promise<Exercise[]> => []),
}));

const mockCompleteMyAssignment = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock('../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { completeMyAssignment: (...a: unknown[]) => mockCompleteMyAssignment(...a) },
}));

const mockQueueWorkout = jest.fn(async (..._a: unknown[]) => ({ id: 'q1', alreadySynced: false, serverId: null }));
jest.mock('../offline', () => ({
  queueWorkout: (...a: unknown[]) => mockQueueWorkout(...a),
  settleQueuedWorkout: jest.fn(async () => true),
  releaseQueuedWorkout: jest.fn(async () => undefined),
  countQueuedWorkouts: jest.fn(async () => 0),
  pushQueuedWorkouts: jest.fn(async () => undefined),
  triggerSync: jest.fn(async () => undefined),
  workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));

jest.mock('../lib/analytics', () => ({ track: jest.fn() }));

import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';

const MONDAY = '2026-10-26';
const WEDNESDAY = '2026-10-28';
// Wednesday 28 Oct 2026: she began at 17:20 local and finishes at 18:00.
const STARTED_AT = new Date(2026, 9, 28, 17, 20, 0).getTime();
const NOW = new Date(2026, 9, 28, 18, 0, 0).getTime();
const ROUTINE = JSON.stringify([{ exerciseId: 'ex-1', exerciseName: 'Bench Press', sets: 2, reps: 8, weightLbs: 135 }]);

type Stored = { routineName?: string; exercisesJson?: string; assignmentId?: string; logDay?: string };
function storedSession(over: Stored = {}) {
  return {
    isStale: false,
    session: {
      version: 1,
      startedAtMs: STARTED_AT,
      updatedAtMs: NOW - 60_000,
      routineName: 'Upper body',
      exercisesJson: ROUTINE,
      assignmentId: 'asg-mon',
      idempotencyKey: '0b6f2a3e-4b1c-4d2e-9f00-1a2b3c4d5e6f',
      sessionExercises: [
        {
          exerciseId: 'ex-1',
          exerciseName: 'Bench Press',
          sets: [
            { weight: 135, reps: 8, completed: true },
            { weight: 135, reps: 8, completed: true },
          ],
        },
      ],
      ...over,
    },
  };
}

const logForMonday = { routineName: 'Upper body', exercises: ROUTINE, assignmentId: 'asg-mon', logDay: MONDAY };

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  capturedMutateOptions = null;
  // Only the clock is faked; timers stay real so the screen settles normally.
  jest.useFakeTimers({
    now: NOW,
    doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'hrtime', 'performance'],
  });
  mockRouteParams = { ...logForMonday };
  mockLoadActiveWorkoutSession.mockResolvedValue(storedSession());
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => {
    const press = (buttons ?? []).find((b) => b.text === 'Resume' || b.text === 'Finish');
    press?.onPress?.();
  });
});

afterEach(() => {
  alertSpy.mockRestore();
  jest.useRealTimers();
});

async function openAndFinish() {
  const view = await render(<ActiveWorkoutScreen />);
  await waitFor(() => expect(view.getByText('Bench Press')).toBeTruthy());
  await act(async () => {
    await fireEvent.press(view.getByText('Finish workout'));
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
  expect(mockQueueWorkout).toHaveBeenCalledTimes(1);
  const queued = mockQueueWorkout.mock.calls[0][0] as {
    payload: { date: string };
    assignment: { assignmentId: string; input: Record<string, unknown> } | null;
  };
  const posted = mockMutate.mock.calls[0][0] as { date: string };
  return { view, queued, posted };
}

const savedPayloads = () => mockSaveActiveWorkoutSession.mock.calls.map((c) => c[1] as { logDay?: string; assignmentId?: string });

describe('Log it for Monday: the logger saves the chosen day', () => {
  it('posts and queues the workout on Monday, not Wednesday when it was done, and the done call still marks it', async () => {
    const { queued, posted } = await openAndFinish();
    expect(posted.date).toBe(MONDAY);
    expect(queued.payload.date).toBe(MONDAY);
    // The coach's assignment is still completed by the existing done call, queued with the workout.
    expect(queued.assignment?.assignmentId).toBe('asg-mon');
    expect(queued.assignment?.input).toEqual(expect.objectContaining({ idempotency_key: expect.any(String) }));
  });

  it('keeps Monday in the saved session, so a closed app reopens it as Monday', async () => {
    mockLoadActiveWorkoutSession.mockResolvedValue(null);
    const view = await render(<ActiveWorkoutScreen />);
    await waitFor(() => expect(view.getByText('Bench Press')).toBeTruthy());
    await waitFor(() => expect(mockSaveActiveWorkoutSession).toHaveBeenCalled());
    expect(savedPayloads().every((p) => p.logDay === MONDAY)).toBe(true);
  });

  it('a failed save puts the session back with Monday in it', async () => {
    await openAndFinish();
    mockSaveActiveWorkoutSession.mockClear();
    const refused = Object.assign(new Error('Request failed with status code 422'), {
      response: { status: 422, data: { message: 'Something is off.' } },
    });
    await act(async () => {
      capturedMutateOptions?.onError?.(refused);
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    await waitFor(() => expect(mockSaveActiveWorkoutSession).toHaveBeenCalled());
    expect(savedPayloads()[0]).toEqual(expect.objectContaining({ assignmentId: 'asg-mon', logDay: MONDAY }));
  });
});

describe('a saved workout keeps its own day', () => {
  it('resumed from the Resume card, a workout saved for Monday is posted on Monday', async () => {
    mockRouteParams = { routineName: 'Upper body', exercises: ROUTINE, assignmentId: 'asg-mon', resume: true };
    mockLoadActiveWorkoutSession.mockResolvedValue(storedSession({ logDay: MONDAY }));
    const { queued, posted } = await openAndFinish();
    expect(posted.date).toBe(MONDAY);
    expect(queued.payload.date).toBe(MONDAY);
  });

  it('opened again from Start without a day, the same workout saved for Monday stays Monday', async () => {
    mockRouteParams = { routineName: 'Upper body', exercises: ROUTINE, assignmentId: 'asg-mon' };
    mockLoadActiveWorkoutSession.mockResolvedValue(storedSession({ logDay: MONDAY }));
    const { posted } = await openAndFinish();
    expect(posted.date).toBe(MONDAY);
  });

  it('opened from Quick Workout, the unfinished Monday workout comes back with its day', async () => {
    mockRouteParams = { routineName: 'Quick Workout', exercises: '[]' };
    mockLoadActiveWorkoutSession.mockResolvedValue(storedSession({ logDay: MONDAY }));
    const { posted } = await openAndFinish();
    expect(mockSetParams).toHaveBeenCalledWith(expect.objectContaining({ assignmentId: 'asg-mon', logDay: MONDAY }));
    expect(posted.date).toBe(MONDAY);
  });

  it("an unfinished workout of today's is never moved to the missed day another card opened", async () => {
    mockLoadActiveWorkoutSession.mockResolvedValue(storedSession({ routineName: 'Legs', assignmentId: 'asg-wed' }));
    const { queued, posted } = await openAndFinish();
    expect(mockSetParams).toHaveBeenCalledWith(expect.objectContaining({ assignmentId: 'asg-wed', logDay: undefined }));
    expect(posted.date).toBe(WEDNESDAY);
    expect(queued.assignment?.assignmentId).toBe('asg-wed');
  });
});

describe('without a chosen day nothing changes', () => {
  it('a workout opened with no day is saved on the day it began', async () => {
    mockRouteParams = { routineName: 'Upper body', exercises: ROUTINE, assignmentId: 'asg-mon' };
    const { posted, queued } = await openAndFinish();
    expect(posted.date).toBe(WEDNESDAY);
    expect(queued.payload.date).toBe(WEDNESDAY);
  });

  it('a session opened with no day saves no day', async () => {
    mockRouteParams = { routineName: 'Upper body', exercises: ROUTINE, assignmentId: 'asg-mon' };
    mockLoadActiveWorkoutSession.mockResolvedValue(null);
    const view = await render(<ActiveWorkoutScreen />);
    await waitFor(() => expect(view.getByText('Bench Press')).toBeTruthy());
    await waitFor(() => expect(mockSaveActiveWorkoutSession).toHaveBeenCalled());
    expect(savedPayloads().some((p) => 'logDay' in p)).toBe(false);
  });

  it('a day after the one it began, or an unreadable one, is never saved', async () => {
    mockRouteParams = { ...logForMonday, logDay: '2026-10-29' };
    const later = await openAndFinish();
    expect(later.posted.date).toBe(WEDNESDAY);
    later.view.unmount();
    jest.clearAllMocks();
    mockLoadActiveWorkoutSession.mockResolvedValue(storedSession());
    mockRouteParams = { ...logForMonday, logDay: 'Monday' };
    const unreadable = await openAndFinish();
    expect(unreadable.posted.date).toBe(WEDNESDAY);
  });
});
