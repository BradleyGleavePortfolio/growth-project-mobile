/**
 * STORE-CAPTURE-4-M (DECISION 7953851894 on growth-project-mobile#1125, point 1): "How to do ..." opens the steps of an
 * exercise of our own list, whichever way it came into the live workout. A saved routine keeps no id for one, so it was
 * asked for by its name's slug, which the server's catalog (no rows in production) does not know: "No details for this
 * exercise yet." for all 392. A real library id is never replaced, and an exercise the list does not know keeps the line.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('expo-video', () => ({
  useVideoPlayer: () => ({ addListener: () => ({ remove: () => undefined }) }), VideoView: 'VideoView',
}));
jest.mock('../api/exerciseHistoryApi', () => ({ exerciseHistoryApi: { get: () => new Promise(() => undefined) } }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));

import api from '../services/api';
import { EXERCISE_LIST } from '../data/exerciseList';
import ExerciseDetailScreen from '../screens/client/ExerciseDetailScreen';
import { loggedWorkoutExercises, newSessionExercise } from '../screens/client/active-workout/sessionQuality';
import { buildActiveWorkoutExercises } from '../utils/workout/buildActiveWorkout';
import { catalogKey } from '../utils/workout/exerciseId';
import { PICKER_ROWS } from '../utils/workout/exerciseSearch';
import { routineSessionExercises, routineToSessionExercises, type ApiRoutine } from '../utils/workout/workoutLogging';
import type { WorkoutStackParamList } from '../navigation/ClientNavigator';

const LIBRARY = '3f1c2b9e-8d4a-4c1b-9e2f-0a1b2c3d4e5f';
const NO_DETAILS = 'No details for this exercise yet.';
type Row = { exerciseId: string; exerciseName: string };

/** The server in production: its catalog holds no exercise of our list, and /exercises/:id finds one by its id. */
beforeEach(() => {
  jest.mocked(api.get).mockImplementation(async (url: string) => {
    const id = decodeURIComponent(url.split('/').pop() ?? '');
    if (url.startsWith('/exercise-catalog/') && id === LIBRARY) {
      return { data: { id, slug: 'x', name: 'Library press', category: 'chest', primaryMuscle: 'pectorals', secondaryMuscles: [],
        equipment: [], difficulty: '', instructions: ['Steps of Library press.'], playbackUrl: null, gifUrl: null } };
    }
    const row = url.startsWith('/exercises/') ? EXERCISE_LIST.find((r) => r.id === id) : undefined;
    const old = url === '/exercises/0025' ? { ...EXERCISE_LIST[0], id, name: 'outside press' } : undefined;
    const found = row ?? old;
    if (!found) throw { response: { status: 404 } };
    return { data: { ...found, secondaryMuscles: [], instructions: [`Steps of ${found.name}.`], gifUrl: '', video_url: null } };
  });
});

const routine = (exercise_name: string, catalog_exercise_id: string | null = null): Row => {
  const saved: ApiRoutine = { id: 'r1', name: 'Push', exercises: [
    { exercise_name, muscle_group: 'CHEST', default_sets: 3, default_reps: 8, catalog_exercise_id }] };
  return routineSessionExercises(JSON.stringify(routineToSessionExercises(saved)))[0];
};
const plan = (exercise_external_id: string): Row => buildActiveWorkoutExercises({ exercises: [
  { exercise_external_id, order: 0, sets: 3, reps_or_duration_seconds: 8 } as Parameters<typeof buildActiveWorkoutExercises>[0]['exercises'][number]] })[0];
const logged = (exercise_name: string): Row => loggedWorkoutExercises({ exercises: [
  { exercise_name, muscle_group: 'CHEST', sets_completed: 1, weight_per_set: [135], reps_per_set: [8] }] } as Parameters<typeof loggedWorkoutExercises>[0])[0];

const Stack = createNativeStackNavigator<WorkoutStackParamList>();
const page = (idOrSlug: string) => render(<NavigationContainer><Stack.Navigator>
  <Stack.Screen name="ExerciseDetail" component={ExerciseDetailScreen} initialParams={{ idOrSlug }} />
</Stack.Navigator></NavigationContainer>);

describe('an exercise of our own list opens its steps', () => {
  it.each<[string, Row, string, string]>([
    ['a saved routine', routine('Barbell Bench Press'), 'seed:push-001', 'Barbell Bench Press'],
    ['a saved routine, under another of its names', routine('Pushups'), 'seed:push-003', 'Push Up'],
    ['a saved routine, a name with an apostrophe', routine("Child's Pose"), 'seed:mob-009', "Child's Pose"],
    ['a workout already logged', logged('Barbell Bench Press'), 'seed:push-001', 'Barbell Bench Press'],
    ['a session taken up again, begun before the list had ids of its own', { exerciseId: 'ex_k3j2a', exerciseName: 'Plank' }, 'seed:core-001', 'Plank'],
    ['a plan, by the list\'s id', plan('seed:push-001'), 'seed:push-001', 'Barbell Bench Press'],
    ['a plan, by the words its coach typed', plan('childs-pose'), 'seed:mob-009', "Child's Pose"],
    ['added during the workout', newSessionExercise(PICKER_ROWS[0]), EXERCISE_LIST[0].id, EXERCISE_LIST[0].name],
  ])('%s', async (_way, row, key, name) => {
    expect(catalogKey(row.exerciseId, row.exerciseName)).toBe(key);
    const view = await page(catalogKey(row.exerciseId, row.exerciseName));
    expect(await view.findByText(`Steps of ${name}.`)).toBeTruthy();
    expect(view.queryByText(NO_DETAILS)).toBeNull();
  });

  it('every one of them, from a saved routine', () => {
    const wrong = EXERCISE_LIST.filter((row) => {
      const { exerciseId, exerciseName } = routine(row.name);
      return catalogKey(exerciseId, exerciseName) !== row.id;
    });
    expect(EXERCISE_LIST).toHaveLength(392);
    expect(wrong.map((row) => row.name)).toEqual([]);
  });
});

it.each<[string, Row, string, string]>([
  ['a routine\'s library id, whatever the name', routine('Barbell Bench Press', LIBRARY), LIBRARY, 'Library press'],
  ['a plan\'s outside number', { ...plan('0025'), exerciseName: 'Barbell Bench Press' }, '0025', 'Outside press'],
])('a real library id is never replaced: %s', async (_way, row, key, name) => {
  expect(catalogKey(row.exerciseId, row.exerciseName)).toBe(key);
  expect(await (await page(key)).findByText(new RegExp(`^Steps of ${name}\\.$`, 'i'))).toBeTruthy();
});

it.each<[string, Row, string]>([
  ['a coach\'s own typed exercise on a plan', plan('sams-finisher'), 'sams-finisher'],
  ['a name of one\'s own in a routine', routine("Sam's Finisher"), 'sam-s-finisher'],
  ['a name one letter off', routine('Barbell Bench Pres'), 'barbell-bench-pres'],
])('an exercise the list does not know keeps today\'s line: %s', async (_way, row, key) => {
  expect(catalogKey(row.exerciseId, row.exerciseName)).toBe(key);
  expect(await (await page(key)).findByText(NO_DETAILS)).toBeTruthy();
});
