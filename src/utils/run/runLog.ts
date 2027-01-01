/**
 * RUN-LOG-M: what a run, a walk, a ride, a row or a swim is: its kinds, its numbers in the person's units, the sentence
 * that tells it, and how it is saved and read again. Nothing here draws and nothing here asks a server.
 *
 * A run is ONE saved workout with one exercise of our list: one set, no counts, no pounds, `duration_seconds` and
 * `distance_meters` (backend #1541), `started_at` when it began. Its words stand in the name and in the exercise's note
 * too ("3.1 miles, 28 min, began 6:30 pm"): a server without the new fields keeps those, and so do the apps in people's
 * hands, which read it without "times". A run is read from the fields, and from its words where the fields are missing.
 * Inside an own workout (OWN-WORKOUT-M) it is one exercise among others, saved and read the same way.
 */
import { exerciseNameKey } from '../workout/exerciseSearch';
import { dayStart, instantDay, workoutDay } from '../workout/workoutDay';
import { addDays } from '../date';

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
/** What the two numbers say together: "9:02 a mile", on a bike "14.2 miles an hour". It reads a slipped decimal point back. */
export function paceText({ noun }: Pick<RunKind, 'noun'>, seconds: number | null | undefined, meters: number | null | undefined, unit: RunUnit): string {
  if (!seconds || !meters) return '';
  const far = meters / UNITS[unit].meters;
  if (noun === 'ride') return `${Math.round((far / seconds) * 36000) / 10} ${unitWord(unit)} an hour`;
  const [per, of] = ({ mi: [1, 'a mile'], km: [1, 'a km'], yd: [100, 'for 100 yards'], m: [500, 'for 500 meters'] } as const)[unit];
  return `${clockFace(Math.round((seconds / far) * per))} ${of}`;
}
export const FELT = [[3, 'Easy'], [6, 'Just right'], [9, 'Hard']] as const;
export const feltWord = (felt: number | null | undefined): string | null => FELT.find(([n]) => n === felt)?.[1] ?? null;

// ---- When ----
const HALF_HOUR = 30 * 60_000;
/** "6:30 pm", on this phone's clock unless an offset from UTC in minutes is known. */
export function hourText(at: number | Date, offset?: number): string {
  const d = new Date(at);
  const minutes = offset === undefined ? d.getHours() * 60 + d.getMinutes() : (((Math.floor(d.getTime() / 60_000) + offset) % 1440) + 1440) % 1440;
  const h = Math.floor(minutes / 60);
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
/** "today", "yesterday", "Wed, Dec 30". */
export function dayText(day: string, now = Date.now()): string {
  const today = instantDay(now);
  if (day === today) return 'today';
  if (day === addDays(today, -1)) return 'yesterday';
  return dayStart(day)?.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) ?? day;
}
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** A half hour is offered only when the run was over by now, had it begun then. */
const over = (began: number, seconds: number | null | undefined, now: number): boolean => began + (seconds ?? 0) * 1000 <= now;
/** The half hours before now, newest first, over midnight too. */
export function lastHalfHours(now: number, seconds: number | null | undefined, most = 9): number[] {
  const out: number[] = [];
  const first = new Date(now);
  first.setMinutes(first.getMinutes() < 30 ? 0 : 30, 0, 0);
  for (let at = first.getTime(); out.length < most; at -= HALF_HOUR) if (over(at, seconds, now)) out.push(at);
  return out;
}
/** All half hours of a day that can be true, as a person looks for them: the day from 5 am on, its first hours last. */
export function halfHoursOf(day: string, now: number, seconds: number | null | undefined): Array<{ part: string; hours: number[] }> {
  const start = dayStart(day);
  if (!start) return [];
  const at = (slot: number) => new Date(start.getFullYear(), start.getMonth(), start.getDate(), Math.floor(slot / 2), (slot % 2) * 30).getTime();
  const parts: Array<[string, number, number]> = [['Morning', 10, 24], ['Afternoon', 24, 36], ['Evening', 36, 48], ['Night', 0, 10]];
  return parts.map(([part, from, to]) => ({
    part, hours: Array.from({ length: to - from }, (_, i) => at(from + i)).filter((one) => over(one, seconds, now)),
  })).filter(({ hours }) => hours.length);
}

// ---- A run, saved and read ----
/** `null`: the person does not know it, or left it out. */
export interface Run {
  kind: RunKind;
  /** The day it counts on, YYYY-MM-DD. */
  day: string;
  /** The instant it began. */
  began: number | null;
  seconds: number | null;
  meters: number | null;
  felt: number | null;
  /** Seconds of a measured run without a distance (no signal, the app closed). Its two numbers then say no pace. */
  missing?: number;
  /** The client's own words, also those written to the run inside a workout. */
  words: string;
}
/** A saved one. `id`: the server's; `key`: its place in the phone's queue while the server does not have it as it is. */
export interface SavedRun extends Run {
  id: string | null;
  key: string | null;
  /** The clock where it was run ("6:30 pm") and, where the server told the instant, when it was written down on that clock. */
  beganAt: string | null;
  writtenAt: string | null;
  refused?: boolean;
}
type Numbers = Pick<Run, 'seconds' | 'meters'>;

/** "3.1 miles, 28 min"; '' when neither is known. */
export const numbersText = ({ seconds, meters }: Numbers, unit: RunUnit): string =>
  [meters ? farText(meters, unit) : '', seconds ? longText(seconds) : ''].filter(Boolean).join(', ');
/** For the coach and the list: "3.1 miles in 28 min, 9:02 a mile". */
export function runSentence({ kind: k, seconds, meters, missing }: Pick<Run, 'kind' | 'missing'> & Numbers, system: UnitSystem): string {
  const unit = unitFor(k, system);
  const pace = missing ? '' : paceText(k, seconds, meters, unit);
  return pace ? `${farText(meters as number, unit)} in ${longText(seconds as number)}, ${pace}` : numbersText({ seconds, meters }, unit);
}
export const feltSentence = (felt: number | null | undefined): string => {
  const word = feltWord(felt);
  return word ? `It felt ${word.toLowerCase()}.` : '';
};

/** The exercise of a run as it is saved. `note`: what the client wrote to it inside a workout. */
export function runExercise(k: RunKind, { seconds, meters, felt, missing }: Numbers & Pick<Run, 'felt' | 'missing'>, system: UnitSystem, began: number | null = null, note = '') {
  const words = [numbersText({ seconds, meters }, unitFor(k, system)), began === null ? '' : `began ${hourText(began)}`, missing && meters ? `${longText(missing)} not measured` : ''].filter(Boolean).join(', ');
  return {
    exercise_name: k.exercise, muscle_group: 'cardio', sets_completed: 1, reps_per_set: [] as number[], weight_per_set: [] as number[],
    ...(felt === null ? {} : { rpe: felt }),
    notes: [words, note].filter(Boolean).join('. ').slice(0, 1000),
    // Null and not left out: a corrected run loses the number that was taken away.
    duration_seconds: seconds && Math.min(seconds, 604_800), distance_meters: meters,
  };
}
/** The server takes no longer note of a workout (backend workout.dto.ts). */
const MOST_WORDS = 2000;
/** POST and PUT /workouts of a run. */
export function runPayload(run: Run, system: UnitSystem): Record<string, unknown> {
  const numbers = numbersText(run, unitFor(run.kind, system));
  const words = run.words.trim();
  return {
    date: run.day,
    started_at: run.began === null ? null : new Date(run.began).toISOString(),
    workout_name: [run.kind.word, numbers].filter(Boolean).join(', '),
    workout_type: 'cardio',
    ...(run.seconds ? { duration_minutes: Math.min(1440, Math.max(1, Math.round(run.seconds / 60))) } : {}),
    notes: words.slice(0, MOST_WORDS),
    exercises: [runExercise(run.kind, run, system, run.began, words.slice(MOST_WORDS))],
  };
}

const WORDS = /^(?:([\d,]*\.?\d+) (miles?|km|yards?|meters?)(?:, |\. |$))?(?:(?:(\d+) h ?)?(?:(\d+) min)?(?:(\d+) sec)?(?:, |\. |$))?(?:began (\d{1,2}:\d\d [ap]m)(?:, |\. |$))?(?:(?:(\d+) h ?)?(?:(\d+) min)?(?:(\d+) sec)? not measured(?:\. |$))?/;
const UNIT_OF: Record<string, RunUnit> = { mile: 'mi', miles: 'mi', km: 'km', yard: 'yd', yards: 'yd', meter: 'm', meters: 'm' };
/** The words of `runExercise` read again. `note` is what the client wrote behind them. */
export function readWords(notes: string | null | undefined): Numbers & { beganAt: string | null; missing?: number; note: string } {
  const text = (notes ?? '').trim();
  const [all, far, unit, h, min, sec, beganAt, mh, mm, ms] = WORDS.exec(text) ?? [''];
  const seconds = Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(sec ?? 0);
  const missing = Number(mh ?? 0) * 3600 + Number(mm ?? 0) * 60 + Number(ms ?? 0);
  return { ...(missing ? { missing } : {}), meters: far && unit ? toMeters(Number(far.replace(/,/g, '')), UNIT_OF[unit]) : null, seconds: seconds || null, beganAt: beganAt ?? null, note: text.slice(all.length).trim() };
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
  return { kind: k, seconds: e.duration_seconds ?? said.seconds, meters: e.distance_meters ?? said.meters, felt: e.rpe ?? null, beganAt: said.beganAt, missing: said.missing, note: said.note };
}
export interface LoggedRunRow {
  id?: string; workout_type?: string | null; date?: string | null; created_at?: string | null; started_at?: string | null; notes?: string | null; exercises?: readonly LoggedRunExercise[] | null;
}
/** A saved workout that is one run and nothing else; null for every other one, an own workout (utils/own) with one run in it too. */
export function readRun(row: LoggedRunRow): SavedRun | null {
  if (row.workout_type === 'own workout') return null;
  const [only, more] = row.exercises ?? [];
  const e = only && !more ? readRunExercise(only) : null;
  if (!e) return null;
  const day = workoutDay(row);
  const told = row.started_at ? Date.parse(row.started_at) : NaN;
  const began = Number.isNaN(told) ? atHour(day, e.beganAt) : told;
  return {
    kind: e.kind, day, began, seconds: e.seconds, meters: e.meters, felt: e.felt, ...(e.missing ? { missing: e.missing } : {}), words: [row.notes?.trim(), e.note].filter(Boolean).join('\n'), id: row.id ?? null, key: null,
    beganAt: e.beganAt ?? (began === null ? null : hourText(began)), writtenAt: writtenAt(day, told, e.beganAt, row.created_at),
  };
}
/** "6:30 pm" of a day as an instant of this phone. */
function atHour(day: string, hour: string | null): number | null {
  const [, h, m, half] = /^(\d+):(\d+) ([ap]m)$/.exec(hour ?? '') ?? [];
  const start = dayStart(day);
  return h && start ? new Date(start.getFullYear(), start.getMonth(), start.getDate(), (Number(h) % 12) + (half === 'pm' ? 12 : 0), Number(m)).getTime() : null;
}
/**
 * When it was stored, on the clock of the one who ran: the instant it began and the hour it stood on that clock tell the
 * offset. On another day than the run it names that day.
 */
function writtenAt(day: string, began: number, beganAt: string | null, created: string | null | undefined): string | null {
  const stored = created ? Date.parse(created) : NaN;
  if (Number.isNaN(began) || Number.isNaN(stored)) return null;
  const [, h, m, half] = /^(\d+):(\d+) ([ap]m)$/.exec(beganAt ?? '') ?? [];
  if (!h) return null;
  const local = (Number(h) % 12) * 60 + (half === 'pm' ? 720 : 0) + Number(m);
  const utc = Math.floor(began / 60_000) % 1440;
  const offset = ((local - utc + 2160) % 1440) - 720;
  const on = new Date(stored + offset * 60_000).toISOString().slice(0, 10);
  return `${on === day ? '' : `${dayText(on)} `}${hourText(stored, offset)}`;
}
