/** LS on #1222, point 5: which muscle a planned exercise is saved under. */
import { buildActiveWorkoutExercises } from '../../utils/workout/buildActiveWorkout';
import { toServerMuscleGroup } from '../../utils/workout/muscleGroup';
import { EXERCISE_LIST } from '../../data/exerciseList';

const SERVER = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'full_body'];
const row = (id: string | null | undefined, extra: object = {}) => ({ exercise_external_id: id, order: 1, sets: 1, reps_or_duration_seconds: 8,
  weight_lbs: 0, rest_seconds: 60, superset_group_id: null, notes: null, ...extra }) as never;
const saved = (id: string | null | undefined, extra?: object) => toServerMuscleGroup(buildActiveWorkoutExercises({ exercises: [row(id, extra)] })[0].muscleGroup);
const EXPECT: Record<string, string> = { chest: 'chest', back: 'back', shoulders: 'shoulders', core: 'core', cardio: 'cardio', arms: 'arms',
  'upper legs': 'legs', 'lower legs': 'legs', 'full body': 'full_body', mobility: 'full_body' };

it('every exercise of the list: a word the server takes, and the muscle its list says', () => {
  const wrong = EXERCISE_LIST.map((e) => ({ id: e.id, part: e.bodyPart, target: e.target, got: saved(e.id) }))
    .filter((r) => !SERVER.includes(String(r.got)) || (r.target !== 'full body' && r.target !== 'front delts' && r.got !== EXPECT[r.part]));
  expect(wrong).toEqual([]);
});

it.each([
  ['an id nobody knows', 'seed:nobody-1'], ['the coach\'s own exercise', '3f0e8c1a-1111-4222-8333-444455556666'], ['an old catalog id', '0025'],
  ['no id', null], ['an empty id', ''], ['a name of an object\'s own', 'constructor'], ['the same, another', '__proto__'],
])('%s: saved as before, never under a muscle nobody gave', (_n, id) => {
  expect(saved(id as string)).toBe('full_body');
  expect(buildActiveWorkoutExercises({ exercises: [row(id as string)] })[0].muscleGroup).toBeUndefined();
});
