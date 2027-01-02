/**
 * COACH-BUILDS: what a new exercise starts with in the workout builder. A hold is counted in seconds, steady cardio is one
 * long set, everything else is 3 by 8. By the id of the app's list: an exercise the coach made himself is in neither.
 */
import { exerciseById } from './exerciseSearch';
import { unitOf, type ExerciseUnit } from './exerciseUnit';

export interface StartingCount { sets: number; reps_or_duration_seconds: number; unit?: ExerciseUnit }
/** The seconds a new exercise rests: 1:30. */
export const STARTING_REST = 90;
const LIFT: StartingCount = { sets: 3, reps_or_duration_seconds: 8 }; // no unit named, as a new row always was
const HOLD: StartingCount = { sets: 3, reps_or_duration_seconds: 30, unit: 'seconds' };
const STEADY: StartingCount = { sets: 1, reps_or_duration_seconds: 1200, unit: 'seconds' };

const HOLDS = new Set([
  'seed:core-001', // Plank
  'seed:bw-092', // Side Plank
  'seed:bw-089', // Knee Plank
  'seed:bw-090', // High Plank
  'seed:bw-093', // Knee Side Plank
  'seed:bw-094', // Copenhagen Plank
  'seed:bw-063', // L Sit
  'seed:bw-098', // Hollow Hold
  'seed:bw-097', // Tuck Hollow Hold
  'seed:bw-029', // Dead Hang
  'seed:bw-031', // Flexed Arm Hang
  'seed:bw-019', // Handstand Hold
  'seed:bw-116', // Wall Handstand Hold
  'seed:bw-066', // Wall Sit
  'seed:bw-024', // Dip Support Hold
  'seed:bw-055', // Front Lever
  'seed:bw-115', // Back Lever
  'seed:bw-061', // Planche
  'seed:bw-059', // Planche Lean
  'seed:pull-038', // Neck Isometric Hold
  'seed:mob-020', // Deep Squat Hold
]);
const STEADY_CARDIO = new Set([
  'seed:cardio-003', // Rowing Machine
  'seed:cardio-008', // Outdoor Run
  'seed:cardio-002', // Stationary Bike
  'seed:cardio-023', // Stair Climber
  'seed:cardio-022', // Elliptical
  'seed:cardio-015', // Walk
  'seed:cardio-020', // Air Bike
  'seed:cardio-029', // Recumbent Bike
  'seed:cardio-019', // Outdoor Cycling
  'seed:cardio-021', // Ski Machine
  'seed:cardio-024', // Swimming
  'seed:cardio-009', // Easy Run
  'seed:cardio-010', // Long Run
  'seed:cardio-011', // Tempo Run
  'seed:cardio-016', // Hiking
  'seed:cardio-001', // Treadmill Run
  'seed:cardio-018', // Incline Treadmill Walk
]);

/** An older plan can keep an exercise by its name: it is looked up in the list first. */
export function startingCount(exerciseId: string): StartingCount {
  const id = exerciseById(exerciseId)?.id ?? exerciseId;
  if (HOLDS.has(id)) return HOLD;
  return STEADY_CARDIO.has(id) ? STEADY : LIFT;
}

/** The number for a unit this visit has no number of. For reps the number stays, unless the app itself gave it for seconds. */
export function otherCount(unit: ExerciseUnit, now: number): number {
  if (unit === 'seconds') return HOLD.reps_or_duration_seconds;
  return now === HOLD.reps_or_duration_seconds || now === STEADY.reps_or_duration_seconds ? LIFT.reps_or_duration_seconds : now;
}

interface Row extends StartingCount { exercise_external_id: string; superset_group_id: string | null }
/**
 * Another exercise in the place of this one: a row that still stands as it started takes the start of the new one, so a
 * swapped plank is not 30 seconds of bench press. In a superset the rounds stay. Null: the numbers stay as they are.
 */
export function swappedCount(row: Row, exerciseId: string): Partial<StartingCount> | null {
  const [was, next] = [startingCount(row.exercise_external_id), startingCount(exerciseId)];
  const untouched = row.sets === was.sets && row.reps_or_duration_seconds === was.reps_or_duration_seconds && unitOf(row) === unitOf(was);
  if (was === next || !untouched) return null;
  const { sets, ...count } = { ...next, unit: unitOf(next) };
  return row.superset_group_id ? count : { sets, ...count };
}
