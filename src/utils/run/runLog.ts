/**
 * What a run, a walk, a ride, a row or a swim is: its kinds, its numbers in the person's units, and how it is saved and read
 * again inside an own workout (OWN-WORKOUT-M). Nothing here draws and nothing here asks a server.
 *
 * It is one exercise of our list: one set, no counts, no pounds, `duration_seconds` and `distance_meters` (backend #1541). Its
 * words stand in the exercise's note too ("3.1 miles, 28 min"): a server without the new fields keeps those, and so do the
 * apps in people's hands. It is read from the fields, and from its words where the fields are missing.
 */
import { exerciseNameKey } from '../workout/exerciseSearch';

export type UnitSystem = 'imperial' | 'metric';
/** How far is asked on the road, in a pool, on a machine that counts meters, or not at all. */
type Way = 'road' | 'pool' | 'machine' | null;
export interface RunKind { exercise: string; word: string; noun: string; way: Way }

const kind = (exercise: string, word: string, noun = 'run', way: Way = 'road'): RunKind => ({ exercise, word, noun, way });
/** The kinds on the first page, as drawn; `exercise` is the name in our list, which is what is saved. */
export const RUN_KINDS: readonly RunKind[] = [
  kind('Outdoor Run', 'Outdoor run'), kind('Treadmill Run', 'Treadmill'), kind('Walk', 'Walk', 'walk'), kind('Outdoor Cycling', 'Bike ride', 'ride'),
  kind('Rowing Machine', 'Row', 'row', 'machine'), kind('Swimming', 'Swim', 'swim', 'pool'),
];
/** Behind "Something else". */
export const MORE_KINDS: readonly RunKind[] = [
  kind('Hiking', 'Hike', 'hike'), kind('Incline Treadmill Walk', 'Incline treadmill walk', 'walk'), kind('Stationary Bike', 'Stationary bike', 'ride'),
  kind('Recumbent Bike', 'Recumbent bike', 'ride'), kind('Air Bike', 'Air bike', 'ride'), kind('Elliptical', 'Elliptical', 'workout'),
  kind('Ski Machine', 'Ski machine', 'workout', 'machine'), kind('Stair Climber', 'Stair climber', 'workout', null), kind('Easy Run', 'Easy run'),
  kind('Long Run', 'Long run'), kind('Tempo Run', 'Tempo run'), kind('Interval Run', 'Interval run'), kind('Hill Repeats', 'Hill repeats'), kind('Sprint', 'Sprints'),
];
const BY_NAME = new Map([...RUN_KINDS, ...MORE_KINDS].map((k) => [exerciseNameKey(k.exercise), k]));
/** The kind an exercise is, by any name our list knows it under; undefined for all that is counted or held. */
export const runKind = (exerciseName: string | null | undefined): RunKind | undefined => BY_NAME.get(exerciseNameKey(exerciseName ?? ''));

// ---- Numbers and their words ----
const UNITS = {
  mi: { meters: 1609.344, one: 'mile', many: 'miles', places: 2 },
  km: { meters: 1000, one: 'km', many: 'km', places: 2 },
  yd: { meters: 0.9144, one: 'yard', many: 'yards', places: 0 },
  m: { meters: 1, one: 'meter', many: 'meters', places: 0 },
} as const;
export type RunUnit = keyof typeof UNITS;
export function unitFor({ way }: Pick<RunKind, 'way'>, system: UnitSystem): RunUnit {
  if (way === 'machine') return 'm';
  if (way === 'pool') return system === 'metric' ? 'm' : 'yd';
  return system === 'metric' ? 'km' : 'mi';
}
export const unitWord = (unit: RunUnit, n?: number): string => UNITS[unit][n === 1 ? 'one' : 'many'];
export const toMeters = (n: number, unit: RunUnit): number => Math.round(n * UNITS[unit].meters * 100) / 100;
/** 4988.97 is 3.1 miles: never more places than a person writes. */
export function fromMeters(meters: number, unit: RunUnit): number {
  const ten = 10 ** UNITS[unit].places;
  return Math.round((meters / UNITS[unit].meters) * ten) / ten;
}
export const placesOf = (unit: RunUnit): number => UNITS[unit].places;
export function farText(meters: number, unit: RunUnit): string {
  const n = fromMeters(meters, unit);
  return `${n.toLocaleString('en-US')} ${unitWord(unit, n)}`;
}
/** "28 min", "1 h 5 min"; under a minute in seconds. */
export function longText(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} sec`;
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  return [h ? `${h} h` : '', minutes % 60 || !h ? `${minutes % 60} min` : ''].filter(Boolean).join(' ');
}
export const clockFace = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};
/** "6:30 pm", on this phone's clock unless an offset from UTC in minutes is known. */
export function hourText(at: number | Date, offset?: number): string {
  const d = new Date(at);
  const minutes = offset === undefined ? d.getHours() * 60 + d.getMinutes() : (((Math.floor(d.getTime() / 60_000) + offset) % 1440) + 1440) % 1440;
  const h = Math.floor(minutes / 60);
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
// ---- Saved and read ----
/** `null`: the person does not know it, or left it out. */
interface Numbers { seconds: number | null; meters: number | null }

/** "3.1 miles, 28 min"; '' when neither is known. */
export const numbersText = ({ seconds, meters }: Numbers, unit: RunUnit): string =>
  [meters ? farText(meters, unit) : '', seconds ? longText(seconds) : ''].filter(Boolean).join(', ');
/** The exercise of a run as it is saved. `note`: what the client wrote to it inside a workout. */
export function runExercise(k: RunKind, { seconds, meters, felt }: Numbers & { felt: number | null }, system: UnitSystem, began: number | null = null, note = '') {
  const words = [numbersText({ seconds, meters }, unitFor(k, system)), began === null ? '' : `began ${hourText(began)}`].filter(Boolean).join(', ');
  return {
    exercise_name: k.exercise, muscle_group: 'cardio', sets_completed: 1, reps_per_set: [] as number[], weight_per_set: [] as number[],
    ...(felt === null ? {} : { rpe: felt }),
    notes: [words, note].filter(Boolean).join('. ').slice(0, 1000),
    // Null and not left out: a corrected run loses the number that was taken away.
    duration_seconds: seconds && Math.min(seconds, 604_800), distance_meters: meters,
  };
}

const WORDS = /^(?:([\d,]*\.?\d+) (miles?|km|yards?|meters?)(?:, |\. |$))?(?:(?:(\d+) h ?)?(?:(\d+) min)?(?:(\d+) sec)?(?:, |\. |$))?(?:began (\d{1,2}:\d\d [ap]m)(?:\. |$))?/;
const UNIT_OF: Record<string, RunUnit> = { mile: 'mi', miles: 'mi', km: 'km', yard: 'yd', yards: 'yd', meter: 'm', meters: 'm' };
/** The words of `runExercise` read again. `note` is what the client wrote behind them. */
export function readWords(notes: string | null | undefined): Numbers & { beganAt: string | null; note: string } {
  const text = (notes ?? '').trim();
  const [all, far, unit, h, min, sec, beganAt] = WORDS.exec(text) ?? [''];
  const seconds = Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(sec ?? 0);
  return { meters: far && unit ? toMeters(Number(far.replace(/,/g, '')), UNIT_OF[unit]) : null, seconds: seconds || null, beganAt: beganAt ?? null, note: text.slice(all.length).trim() };
}

export interface LoggedRunExercise {
  exercise_name?: string | null; notes?: string | null; rpe?: number | null; sets_completed?: number | null;
  reps_per_set?: readonly number[] | null; weight_per_set?: readonly number[] | null; plan_assignment_id?: string | null; asked_unit?: string | null;
  duration_seconds?: number | null; distance_meters?: number | null;
}
/** A logged exercise that is a run of the client's own: nothing of it was counted. Null: an exercise as all others. */
export function readRunExercise(e: LoggedRunExercise) {
  const k = runKind(e.exercise_name);
  const counted = [...(e.reps_per_set ?? []), ...(e.weight_per_set ?? [])].some((n) => n > 0);
  if (!k || counted || e.asked_unit || e.plan_assignment_id) return null;
  const said = readWords(e.notes);
  return { kind: k, seconds: e.duration_seconds ?? said.seconds, meters: e.distance_meters ?? said.meters, felt: e.rpe ?? null, beganAt: said.beganAt, note: said.note };
}
export interface LoggedRunRow {
  id?: string; date?: string | null; created_at?: string | null; started_at?: string | null; notes?: string | null; exercises?: readonly LoggedRunExercise[] | null;
}
