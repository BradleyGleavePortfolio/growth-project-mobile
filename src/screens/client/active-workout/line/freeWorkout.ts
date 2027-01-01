/**
 * FREE-WORKOUT: what a workout of the client's own, which nothing plans, reads from its sets and from the last 50 saved
 * workouts: the exercises that stand on top of "Add an exercise", the name it is saved with, and the routine it can become.
 */
import { PICKER_ROWS, exerciseByName } from '../../../../utils/workout/exerciseSearch';
import { libraryExerciseId } from '../../../../utils/workout/exerciseId';
import { toServerMuscleGroup } from '../../../../utils/workout/muscleGroup';
import { dayStart } from '../../../../utils/workout/workoutDay';
import { buildRoutinePayload } from '../../../../utils/workout/workoutLogging';
import type { LoggedWorkout } from '../sessionQuality';
import type { Exercise, SessionExercise } from '../types';
import { lineWords } from './lineWords';

/** How many stand under "Last used", and under "You do these most". */
const TOP = 4;
/** The names of a workout that nobody gave one. Version 12 called it "Quick Workout". */
const NO_NAME = new Set([lineWords.own, 'Quick Workout', 'Quick workout']);

const doneIn = ({ sets }: SessionExercise) => sets.filter((s) => s.completed);

/** What was done, and nothing else: each exercise with its sets that are marked. */
export const whatWasDone = (exercises: readonly SessionExercise[]): SessionExercise[] =>
  exercises.flatMap((e) => (doneIn(e).length ? [{ ...e, sets: doneIn(e) }] : []));

/** The exercises used last, and of the others those done in two workouts or more, most often first. Only what our list knows. */
export function usedBefore(history: readonly LoggedWorkout[]): { last: Exercise[]; most: Exercise[] } {
  const times = new Map<Exercise, number>();
  for (const workout of history) {
    const its = new Set((workout.exercises ?? []).flatMap((e) => exerciseByName(PICKER_ROWS, e.exercise_name) ?? []));
    its.forEach((row) => times.set(row, (times.get(row) ?? 0) + 1));
  }
  const last = [...times.keys()].slice(0, TOP);
  const most = [...times].filter(([row, n]) => n > 1 && !last.includes(row)).sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([row]) => row);
  return { last, most };
}

/** The name the client gave it; empty for one that was only opened. */
export const givenName = (name: string): string => (NO_NAME.has(name) ? '' : name);

/** That name, else "Friday, back and legs": the day, and the two muscles with the most sets. Without one "Your own workout". */
export function freeName(name: string, exercises: readonly SessionExercise[], day: string): string {
  if (givenName(name).trim()) return name.trim();
  const sets = new Map<string, number>();
  for (const e of exercises) {
    const muscle = toServerMuscleGroup(e.muscleGroup);
    if (muscle !== 'full_body' && doneIn(e).length) sets.set(muscle, (sets.get(muscle) ?? 0) + doneIn(e).length);
  }
  const muscles = [...sets].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([muscle]) => muscle);
  const weekday = dayStart(day)?.toLocaleDateString('en-US', { weekday: 'long' });
  return muscles.length && weekday ? `${weekday}, ${muscles.join(' and ')}` : lineWords.own;
}

/** The workout as a routine: as many sets as were done, with the count of the last one. An exercise without a count is none. */
export function routineFrom(name: string, exercises: readonly SessionExercise[]) {
  return buildRoutinePayload(name, exercises.filter((e) => doneIn(e).some((s) => s.reps > 0)).map((e) => ({
    exerciseId: e.exerciseId, exerciseName: e.exerciseName, sets: doneIn(e).length, reps: doneIn(e).at(-1)?.reps || 1,
    restSec: e.restSec ?? 60, muscleGroup: toServerMuscleGroup(e.muscleGroup), catalogExerciseId: libraryExerciseId(e.exerciseId),
  })));
}
