/**
 * LS-1129 round 1: "How to do ..." by a press on the real live workout screen, then the real exercise page with the key that
 * the press gave. Green at the head of growth-project-mobile#1129. The tests of that change call catalogKey themselves, so
 * they stay green when the sign in ActiveWorkoutScreen no longer hands over the exercise's name; these do not.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
const mockNavigate = jest.fn();
let mockParams: Record<string, unknown> = {};
let mockStored: unknown = null;
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), addListener: () => () => undefined }),
  useRoute: () => ({ params: mockParams }) }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-fixture', role: 'student', coach_id: 'coach-fixture' }) }));
jest.mock('../config/featureFlags', () => ({ featureFlags: { romanChat: true, clientTrainV2: true } }));
jest.mock('../components/roman/RomanVoiceLogReadback', () => () => null);
jest.mock('../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: jest.fn() }) }));
jest.mock('../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: jest.fn(async () => mockStored),
  saveActiveWorkoutSession: jest.fn(async () => undefined), clearActiveWorkoutSession: jest.fn(async () => undefined) }));
jest.mock('../offline', () => ({ queueWorkout: jest.fn(), settleQueuedWorkout: jest.fn(), releaseQueuedWorkout: jest.fn(), triggerSync: jest.fn(async () => undefined) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-video', () => ({ useVideoPlayer: () => ({ addListener: () => ({ remove: jest.fn() }) }), VideoView: jest.requireActual('react-native').View }));
const mockGet = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) }, workoutApi: { getAll: jest.fn(async () => ({ data: [] })) } }));
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import ExerciseDetailScreen from '../screens/client/ExerciseDetailScreen';
import { EXERCISE_LIST } from '../data/exerciseList';
import { buildActiveWorkoutExercises } from '../utils/workout/buildActiveWorkout';
import { routineToSessionExercises, type ApiRoutine } from '../utils/workout/workoutLogging';

const LIB = '3f1c2b9e-8d4a-4c1b-9e2f-0a1b2c3d4e5f';
// GET /exercise-catalog/:id knows one library id; GET /exercises/:id answers the list's ids (backend main today), a number as an outside row.
beforeEach(() => { jest.clearAllMocks(); mockStored = null; mockGet.mockImplementation(async (url: string) => {
  const id = decodeURIComponent(url.split('/').pop() ?? '');
  if (url === `/exercise-catalog/${LIB}`) return { data: { id, slug: 'x', name: 'Library lift', category: 'chest', primaryMuscle: '', secondaryMuscles: [], equipment: [], difficulty: '', instructions: ['Steps of Library lift'], playbackUrl: null, gifUrl: null } };
  const row = url.startsWith('/exercises/') ? EXERCISE_LIST.find((r) => r.id === id) : undefined;
  if (row) return { data: { ...row, secondaryMuscles: [], instructions: [`Steps of ${row.name}`], gifUrl: '' } };
  throw { response: { status: 404 } }; }); });

const routine = (names: string[], lib: string | null = null) => JSON.stringify(routineToSessionExercises({ id: 'r1', name: 'R', exercises: names.map((exercise_name) => ({
  exercise_name, muscle_group: 'CHEST', default_sets: 3, default_reps: 8, catalog_exercise_id: lib })) } as ApiRoutine));
const plan = (ids: string[]) => JSON.stringify(buildActiveWorkoutExercises({ exercises: ids.map((exercise_external_id, order) => ({ exercise_external_id, order, sets: 3, reps_or_duration_seconds: 8 })) as never }));

async function signOf(name: string): Promise<string> {
  const live = await render(<ActiveWorkoutScreen />);
  await waitFor(() => expect(live.getByLabelText(`How to do ${name}`)).toBeTruthy());
  await act(async () => { fireEvent.press(live.getByLabelText(`How to do ${name}`)); });
  const call = mockNavigate.mock.calls.find(([to]) => to === 'ExerciseDetail');
  await live.unmount();
  const detail = await render(<ExerciseDetailScreen {...{ route: { key: 'd', name: 'ExerciseDetail', params: call![1] }, navigation: {} } as unknown as React.ComponentProps<typeof ExerciseDetailScreen>} />);
  await waitFor(() => expect(detail.queryByTestId('exercise-detail-loading')).toBeNull());
  const steps = detail.queryByText(/^Steps of /);
  const line = steps ? String(steps.props.children) : detail.queryByText('No details for this exercise yet.') ? 'none' : 'OTHER';
  await detail.unmount();
  return `${call![1].idOrSlug} | ${line}`;
}

it.each([
  ['a saved routine', () => routine(['Barbell Bench Press']), 'Barbell Bench Press', 'seed:push-001 | Steps of Barbell Bench Press'],
  ['old spelling', () => routine(['Push-Ups']), 'Push-Ups', 'seed:push-003 | Steps of Push Up'],
  ['old name with a curly sign', () => routine(['Child\u2019s Pose']), 'Child\u2019s Pose', 'seed:mob-009 | Steps of Child\'s Pose'],
  ['library id under a list name', () => routine(['Barbell Bench Press'], LIB), 'Barbell Bench Press', `${LIB} | Steps of Library lift`],
  ['one letter off', () => routine(['Barbell Bench Pres']), 'Barbell Bench Pres', 'barbell-bench-pres | none'],
  ['a name inside another', () => routine(['Barbell Bench']), 'Barbell Bench', 'barbell-bench | none'],
  ['a longer name around one', () => routine(['Barbell Bench Press Close']), 'Barbell Bench Press Close', 'barbell-bench-press-close | none'],
  ['own words in brackets', () => routine(['Push Up (slow)']), 'Push Up (slow)', 'push-up-slow | none'],
  ['a plan by the list id', () => plan(['seed:push-001']), 'Barbell Bench Press', 'seed:push-001 | Steps of Barbell Bench Press'],
  ['a plan, coach typed words the list knows', () => plan(['barbell-back-squat']), 'Back Squat', 'seed:legs-001 | Steps of Back Squat'],
  ['a plan, coach\'s own', () => plan(['sams-finisher']), 'Sams Finisher', 'sams-finisher | none'],
  ['a plan row with no id at all', () => plan(['']), 'Exercise', 'exercise | none'],
])('%s', async (_n, exercises, name, want) => {
  mockParams = { routineName: 'R', exercises: exercises() };
  expect(await signOf(name)).toBe(want);
});

it('a session taken up again, begun on an old version (ex_ ids) and one with a real id', async () => {
  const base = { startedAtMs: Date.now() - 60000, updatedAtMs: Date.now() - 1000, routineName: 'R', exercisesJson: '[]', idempotencyKey: '' };
  const sets = [{ weight: 100, reps: 5, completed: true }];
  mockStored = { isStale: false, session: { ...base, sessionExercises: [{ exerciseId: 'ex_abc12', exerciseName: 'Romanian Deadlift', sets, restSec: 60 }, { exerciseId: LIB, exerciseName: 'Plank', sets, restSec: 60 }] } };
  mockParams = { routineName: 'R', exercises: '[]', resume: true };
  expect(await signOf('Romanian Deadlift')).toBe('seed:legs-003 | Steps of Romanian Deadlift');
  mockNavigate.mockClear();
  expect(await signOf('Plank')).toBe(`${LIB} | Steps of Library lift`);
});
