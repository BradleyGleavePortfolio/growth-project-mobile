/**
 * LINE-DONE-M: the one result of the last page, from the sets alone: the exercise that went up the most against the last time
 * it was done, else how many sets were done. Pounds only: body weight and seconds have none to compare (carriesLb).
 */
import { exerciseNameKey } from '../../../../utils/workout/exerciseSearch';
import { unitOf } from '../../../../utils/workout/exerciseUnit';
import type { LoggedWorkout } from '../sessionQuality';
import { carriesLb, nameRecord } from '../summaryC5';
import type { SessionExercise } from '../types';

/** `best`: also the heaviest of the last 50 saved workouts, so there is a card to share. */
export type LineResult = { name: string; weight: number; best: boolean } | { done: number; of: number };

/** The heaviest set of the newest workout that has the exercise, wherever it stands there; 0 when none has. */
function heaviestLast(history: readonly LoggedWorkout[], key: string): number {
  for (const workout of history) {
    const weights = (workout.exercises ?? [])
      .filter((e) => e.sets_completed > 0 && unitOf({ unit: e.asked_unit }) === 'reps' && exerciseNameKey(e.exercise_name) === key)
      .flatMap((e) => e.weight_per_set);
    if (weights.length) return Math.max(...weights);
  }
  return 0;
}

export function lineResult({ exercises, totals, history, bodyWeight, records }: {
  exercises: readonly SessionExercise[];
  /** The one count of the "Line by line" pages (countedSets): what was taken out of the coach's workout is in it. */
  totals: { done: number; sets: number };
  /** The newest workout first. */
  history: readonly LoggedWorkout[];
  bodyWeight: Record<string, boolean | undefined>;
  records: ReadonlyArray<{ name: string; weight: number }>;
}): LineResult {
  const counted = { done: totals.done, of: totals.sets };
  if (counted.done < counted.of) return counted;
  // One exercise in two places, or under two names, is one: its heaviest set, under the name that lifted it.
  const today = new Map<string, { name: string; weight: number }>();
  for (const exercise of exercises.filter((one) => carriesLb(one, bodyWeight))) {
    const key = exerciseNameKey(exercise.exerciseName);
    const weight = Math.max(0, ...exercise.sets.filter((set) => set.reps > 0).map((set) => set.weight));
    if (weight > (today.get(key)?.weight ?? 0)) today.set(key, { name: exercise.exerciseName, weight });
  }
  let most = 0;
  let up: LineResult | null = null;
  for (const [key, { name, weight }] of today) {
    const last = heaviestLast(history, key);
    if (last > 0 && weight - last > most) {
      most = weight - last;
      up = { name, weight, best: nameRecord(records, key)?.weight === weight };
    }
  }
  return up ?? counted;
}
