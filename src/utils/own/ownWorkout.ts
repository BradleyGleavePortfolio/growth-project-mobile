/**
 * OWN-WORKOUT-M: a workout of the client's own, put together while it goes on or written down afterwards. Nothing is preset: it is
 * the list of what was done, one round after another, in that order. `null` is "not counted" and "not known".
 *
 * It is saved as rows of the server, one for each stretch of one exercise of which the same is known: so a number nobody counted
 * and a weight nobody knows are never sent as 0, and stand in the row's note in plain words. Holds are `seconds_per_set` (backend
 * #1541) and the same in words, for a server and an app that do not know the field. `workout_type` says that it is the client's own.
 */
import { addDays } from '../date';
import { PICKER_ROWS, exerciseByName, exerciseNameKey } from '../workout/exerciseSearch';
import { toServerMuscleGroup } from '../workout/muscleGroup';
import { dayStart, instantDay, workoutDay } from '../workout/workoutDay';
import { hourText, numbersText, readRunExercise, runExercise, runKind, runPayload, unitFor, type LoggedRunRow, type UnitSystem } from '../run/runLog';
import { runOf, type RunAnswers } from '../run/runAnswers';

export const OWN_TYPE = 'own workout';
/** Counted, counted with a weight that is asked for, held for seconds, or a run with questions of its own. */
export type OwnUnit = 'n' | 'lb' | 'sec' | 'run';
export interface Round { x: string; n: number | null; lb: number | null; run?: RunAnswers; /** The client's own words to it, from an app before this. */ note?: string }
export interface OwnWorkout {
  /** The one key it is sent under, from its beginning on. */
  key: string;
  /** The server's id, of one that is corrected. */
  id: string | null;
  live: boolean;
  day: string;
  /** The instant it began; null for one that was written down later. */
  from: number | null;
  rounds: Round[];
  min: number | null;
  words: string;
}
export interface SavedOwn extends OwnWorkout { refused?: boolean; /** "6:31 pm", when it was written down on its own day. */ savedAt: string | null }
/** What was done before, newest first: what the pages offer, never fill in. */
export interface Past { id: string | null; day: string; rounds: Round[] }

// ---- What an exercise is asked ----
/** The list has no mark for what is held: these are, and its stretches. */
const HELD = new Set(['core-001', 'bw-019', 'bw-024', 'bw-029', 'bw-031', 'bw-062', 'bw-063', 'bw-066', 'bw-089', 'bw-090', 'bw-092', 'bw-093', 'bw-094', 'bw-097', 'bw-098', 'bw-116', 'mob-020', 'pull-038'].map((id) => `seed:${id}`));
const LOADED = /barbell|dumbbell|kettlebell|ez bar|trap bar|cable|machine|plate|landmine|medicine ball|sandbag|sled/;
const rowOf = (x: string) => exerciseByName(PICKER_ROWS, x);
export function unitOf(x: string): OwnUnit {
  const row = rowOf(x);
  if (runKind(x)) return 'run';
  if (!row) return 'n';
  if (HELD.has(row.id) || (row.muscle === 'stretching' && /Stretch$/.test(row.name) && row.id !== 'seed:mob-002')) return 'sec';
  return row.bodyPart !== 'cardio' && LOADED.test(row.equipment) ? 'lb' : 'n';
}
/** A weight can be added to all that is counted, but for what is done to get out of breath. */
export const takesWeight = (x: string): boolean => unitOf(x) === 'lb' || (unitOf(x) === 'n' && rowOf(x)?.bodyPart !== 'cardio');
export const sameExercise = (a: string, b: string): boolean => exerciseNameKey(a) === exerciseNameKey(b);
/** The dozen most people know, as they call them. */
export const KNOWN = ['Bench Press', 'Biceps Curl', 'Bodyweight Squat', 'Goblet Squat', 'Jumping Jack', 'Lunge', 'Plank', 'Pull Up', 'Push Up', 'Shoulder Press', 'Sit Up', 'Wall Sit'];

/** Each exercise once, where it stood first, and which rounds were its own. */
export function byExercise(rounds: readonly Round[]): Array<{ x: string; at: number[] }> {
  const out: Array<{ x: string; at: number[] }> = [];
  rounds.forEach(({ x }, i) => {
    const same = out.find((one) => sameExercise(one.x, x));
    if (same) same.at.push(i); else out.push({ x, at: [i] });
  });
  return out;
}
/** Rounds side by side with the same weight. */
export function byWeight(rounds: readonly Round[], at: readonly number[]): Array<{ lb: number | null; at: number[] }> {
  const out: Array<{ lb: number | null; at: number[] }> = [];
  for (const i of at) {
    const last = out[out.length - 1];
    if (last && last.lb === rounds[i].lb) last.at.push(i); else out.push({ lb: rounds[i].lb, at: [i] });
  }
  return out;
}

// ---- Words ----
export const and = (parts: readonly string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);
export const unitWord = (unit: OwnUnit, n: number | null): string => (unit === 'sec' ? 'sec' : unit === 'lb' ? 'lb' : n === 1 ? 'time' : 'times');
export const often = (n: number): string => (n === 2 ? 'twice' : `${n} times`);
const runText = (run: RunAnswers): string => {
  const kind = runKind(run.kind);
  return kind ? numbersText({ seconds: run.seconds ?? null, meters: run.meters ?? null }, unitFor(kind, run.system ?? 'imperial')) : '';
};
/** "35 lb, 12 and 12 times"; "8 times, 1 not counted". */
export function saidOf(rounds: readonly Round[], at: readonly number[]): string {
  const first = rounds[at[0]];
  if (first.run) return at.map((i) => runText(rounds[i].run ?? {})).filter(Boolean).join(', then ') || 'Done';
  const unit = unitOf(first.x) === 'sec' ? 'sec' : 'n';
  return byWeight(rounds, at).map(({ lb, at: own }) => {
    const counted = own.flatMap((i) => rounds[i].n ?? []);
    const not = own.length - counted.length;
    const no = unit === 'sec' ? 'not timed' : 'not counted';
    const numbers = counted.length ? `${and(counted.map(String))} ${unitWord(unit, counted.length > 1 ? 2 : counted[0])}` : '';
    const rest = !not ? '' : numbers ? `, ${not} ${no}` : `${own.length > 1 ? `${often(own.length)}, ` : ''}${no}`;
    return `${lb === null ? '' : `${lb} lb, `}${numbers}${rest}`;
  }).join(', then ');
}
export const longDay = (day: string): string => dayStart(day)?.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).replace(/ (?=\d+$)/, '\u00a0') ?? day;
/** "Today", "Yesterday", "Wednesday, Dec 30". */
export const nearDay = (day: string, today: string): string => (day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : longDay(day));
/** What it is called where a name is needed: what was done, never "Quick Workout". */
export function ownName(rounds: readonly Round[]): string {
  const names = byExercise(rounds).map(({ x }) => x);
  return names.length ? and(names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names).slice(0, 200) : 'Own workout';
}

// ---- Before ----
/** The same exercise the last time it was done, in an earlier workout. */
export const lastRounds = (past: readonly Past[], x: string): Round[] => past.map((one) => one.rounds.filter((r) => sameExercise(r.x, x) && !r.run)).find((own) => own.length) ?? [];
/** What this client does most, by the workouts it stood in. */
export function mostDone(past: readonly Past[], most = 8): string[] {
  const count = new Map<string, { x: string; n: number }>();
  for (const { rounds } of past) for (const { x } of byExercise(rounds)) {
    const key = exerciseNameKey(x);
    count.set(key, { x: count.get(key)?.x ?? x, n: (count.get(key)?.n ?? 0) + 1 });
  }
  return [...count.values()].sort((a, b) => b.n - a.n).slice(0, most).map(({ x }) => x);
}
/** What is left to do again once `x` was done: its first round there is over. */
export function withoutOne(left: readonly Round[], x: string): Round[] {
  const i = left.findIndex((r) => sameExercise(r.x, x));
  return left.filter((_, at) => at !== i);
}

// ---- Saved and read ----
const heldWords = (rounds: readonly Round[]): string => rounds.map(({ n }) => (n === null ? 'not timed' : `${n} second${n === 1 ? '' : 's'}`)).join(', ');
const begins = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
/** Of both the same is known, so one row can hold them. A weight without a count stands in the note, so it has to be the same one. */
const oneRow = (a: Round, b: Round): boolean => !a.run && !b.run && sameExercise(a.x, b.x) && !b.note
  && (unitOf(a.x) === 'sec' || ((a.n === null) === (b.n === null) && (a.lb === null) === (b.lb === null) && (a.n !== null || a.lb === b.lb)));
function rowsOf(rounds: readonly Round[], system: UnitSystem): Record<string, unknown>[] {
  const rows: Round[][] = [];
  for (const round of rounds) {
    const last = rows[rows.length - 1];
    if (last && oneRow(last[0], round)) last.push(round); else rows.push([round]);
  }
  return rows.map((own) => {
    const { x, n, lb, run, note = '' } = own[0];
    const kind = runKind(run?.kind);
    if (run && kind) return runExercise(kind, { seconds: run.seconds ?? null, meters: run.meters ?? null, felt: run.felt ?? null }, run.system ?? system, null, note);
    const held = unitOf(x) === 'sec';
    const words = held ? begins(heldWords(own)) : n === null ? `${lb === null ? 'N' : `${lb} lb, n`}ot counted` : '';
    const counted = !held && n !== null;
    return {
      exercise_name: x, muscle_group: toServerMuscleGroup(rowOf(x)?.muscle), sets_completed: own.length,
      reps_per_set: counted ? own.map((r) => r.n) : [], weight_per_set: counted && lb !== null ? own.map((r) => r.lb) : [],
      ...(held ? { seconds_per_set: own.map((r) => r.n ?? 0) } : {}),
      notes: [words, note].filter(Boolean).join('. ').slice(0, 1000),
    };
  });
}
/** POST and PUT /workouts. One run and nothing else is a run. */
export function ownPayload(w: OwnWorkout, system: UnitSystem): Record<string, unknown> {
  const minutes = w.min === null ? {} : { duration_minutes: Math.min(1440, Math.max(1, Math.round(w.min))) };
  const [only, more] = w.rounds;
  const run = only?.run && !more ? runOf(only.run, w.words) : null;
  if (run) return { ...runPayload({ ...run, day: w.day, began: run.began !== null && instantDay(run.began) === w.day ? run.began : null }, system), ...minutes };
  return {
    date: w.day, started_at: w.from !== null && instantDay(w.from) === w.day ? new Date(w.from).toISOString() : null,
    workout_name: ownName(w.rounds), workout_type: OWN_TYPE, ...minutes, notes: w.words, exercises: rowsOf(w.rounds, system),
  };
}

export interface OwnRow extends Omit<LoggedRunRow, 'exercises'> {
  workout_type?: string | null; duration_minutes?: number | null;
  exercises?: ReadonlyArray<NonNullable<LoggedRunRow['exercises']>[number] & { seconds_per_set?: readonly number[] | null }> | null;
}
const HELD_WORDS = /^(?:\d+ seconds?|not timed)(?:, (?:\d+ seconds?|not timed))*(?:\. |$)/i;
const NOT_COUNTED = /^(?:([\d.]+) lb, )?not counted(?:\. |$)/i;
/** The rounds of any saved workout; of the coach's too, for "last time". */
export function readRounds(row: OwnRow): Round[] {
  const day = workoutDay(row);
  return (row.exercises ?? []).flatMap((e): Round[] => {
    const x = e.exercise_name ?? '';
    const run = readRunExercise(e);
    if (run) return [{ x: run.kind.exercise, n: null, lb: null, run: { kind: run.kind.exercise, when: 'earlier', hour: { day, began: null }, seconds: run.seconds, meters: run.meters, felt: run.felt }, ...(run.note ? { note: run.note } : {}) }];
    const notes = (e.notes ?? '').trim();
    const held = unitOf(x) === 'sec';
    if (!x || ((e.asked_unit === 'seconds') && !held)) return [];
    const said = (held ? HELD_WORDS : NOT_COUNTED).exec(notes);
    const inWords = held && said ? said[0].replace(/\. $/, '').split(', ').map((one) => parseInt(one, 10) || 0) : [];
    const counts = held && e.seconds_per_set?.length ? e.seconds_per_set : inWords.length ? inWords : e.reps_per_set ?? [];
    const note = said ? notes.slice(said[0].length).trim() : notes;
    const length = Math.max(e.sets_completed ?? 0, counts.length);
    return Array.from({ length }, (_, i) => ({
      x, n: counts[i] > 0 ? counts[i] : null, lb: held ? null : (e.weight_per_set ?? [])[i] || (said && Number(said[1])) || null, ...(note && i === 0 ? { note } : {}),
    }));
  });
}
/** A saved workout of the client's own; null for the coach's, for a run alone, and for one of an app before this. */
export function readOwn(row: OwnRow): SavedOwn | null {
  if (row.workout_type !== OWN_TYPE) return null;
  const day = workoutDay(row);
  const began = row.started_at ? Date.parse(row.started_at) : NaN;
  const stored = row.created_at ? Date.parse(row.created_at) : NaN;
  return {
    key: '', id: row.id ?? null, live: false, day, from: Number.isNaN(began) ? null : began, rounds: readRounds(row), min: row.duration_minutes || null, words: (row.notes ?? '').trim(),
    savedAt: !Number.isNaN(stored) && instantDay(stored) === day ? hourText(stored) : null,
  };
}
