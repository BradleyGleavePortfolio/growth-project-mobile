/** LO seat, round 1: which muscle each way into a workout saves; and the pages behind a coach when one comes and goes. */
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';

jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('../components/ai/useOpenSupport', () => ({ useOpenSupport: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communityDm: false } };
});

import { EXERCISE_LIST } from '../data/exerciseList';
import { PICKER_ROWS } from '../utils/workout/exerciseSearch';
import { buildActiveWorkoutExercises } from '../utils/workout/buildActiveWorkout';
import { routineSessionExercises, routineToSessionExercises, buildRoutinePayload } from '../utils/workout/workoutLogging';
import { completedExercisePayload, newSessionExercise, swapExercise } from '../screens/client/active-workout/sessionQuality';
import { CoachOnlyGate } from '../components/coachless/JoinCoachState';
import { clearUserCache, patchUserCache, setUserCache } from '../lib/userCache';
import type { SessionExercise } from '../screens/client/active-workout/types';

const SERVER = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'full_body'];
const row = (id: string, order = 1) => ({ exercise_external_id: id, order, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null });
const live = (ids: string[]) => routineSessionExercises(JSON.stringify(buildActiveWorkoutExercises({ exercises: ids.map((id, i) => row(id, i + 1)) as never })));
const done = (e: SessionExercise) => completedExercisePayload({ ...e, sets: e.sets.map((s) => ({ ...s, completed: true })) }).muscle_group;

it('B1: a plan: every row of the list is saved with a word the server takes, the same as when the client picks it', () => {
  const plan = live(EXERCISE_LIST.map((r) => r.id));
  expect(plan).toHaveLength(EXERCISE_LIST.length);
  const wrong = plan.filter((e, i) => !SERVER.includes(done(e)) || done(e) !== done(newSessionExercise(PICKER_ROWS[i] as never)));
  expect(wrong).toEqual([]);
  expect(plan.filter((e) => done(e) !== 'full_body').length).toBeGreaterThan(300);
});

it('B2: a plan by the words a coach saves, one from outside and one the coach made up', () => {
  const [squat, outside, own] = live(['barbell-back-squat', '0025', 'sams-secret-carry']);
  expect(done(squat)).toBe('legs');
  expect(outside.muscleGroup).toBeUndefined();
  expect(own.muscleGroup).toBeUndefined();
  expect(done(own)).toBe('full_body');
});

it('B3: a swap in the middle of a plan and a routine of one\'s own keep their own muscle', () => {
  const bench = PICKER_ROWS.find((r) => r.id === 'seed:push-001')!;
  const curl = PICKER_ROWS.find((r) => r.muscle === 'biceps')!;
  const swapped = swapExercise(live([bench.id]), 0, curl as never);
  expect(swapped.map(done)).toEqual(['arms']);
  const made = buildRoutinePayload('Mine', [{ exerciseId: curl.id, exerciseName: curl.name, sets: 3, reps: 8, restSec: 60, muscleGroup: 'arms', catalogExerciseId: curl.id }]);
  const again = routineSessionExercises(JSON.stringify(routineToSessionExercises({ id: 'r1', name: 'Mine', exercises: made.exercises as never })));
  expect(again.map(done)).toEqual(['arms']);
});

it('B4: Community opens the moment a coach comes, closes when the coach goes, and not for another person', async () => {
  const PERSON = { id: 'c-1', email: 'jordan@example.com', role: 'student', name: 'Jordan Lee' };
  await clearUserCache();
  await setUserCache(PERSON);
  const settled = () => act(async () => { for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0)); });
  const view = await render(<CoachOnlyGate title="Community comes with a coach" body="b" testID="lock"><Text>spaces</Text></CoachOnlyGate>);
  await settled();
  expect(view.getByTestId('lock')).toBeTruthy();
  await act(async () => { await patchUserCache({ coach_id: 'coach-1' }, 'c-2'); });
  expect(view.queryByText('spaces')).toBeNull();
  await act(async () => { await patchUserCache({ coach_id: 'coach-1' }, 'c-1'); });
  expect(view.getByText('spaces')).toBeTruthy();
  await act(async () => { await patchUserCache({ coach_id: null } as never); });
  expect(view.queryByText('spaces')).toBeNull();
  expect(view.getByTestId('lock')).toBeTruthy();
});
