/**
 * PLAN-DAY-DRAFT-M: the words for an exercise the coach changed on one client's day, shown and read aloud. The coach
 * reads "Changed for Jordan · was 3 × 10", the client "Changed by Sam · was 3 × 10"; "was" is the day as first given.
 * One line says one thing, the first that holds: another exercise; sets, count or unit; the weight; the rest; else only
 * whose change it is. The client's pages use it too, so it stands here: no React, no import from a screen.
 */
import { atStart, YOUR_COACH } from '../userName';
import { unitOf, type ExerciseUnit } from './exerciseUnit';

/** What an exercise was before. A field the server sends beside these is ignored. */
export interface Was {
  exercise_external_id?: string; sets?: number; reps_or_duration_seconds?: number; unit?: ExerciseUnit;
  weight_lbs?: number | null; rest_seconds?: number | null; notes?: string | null;
}
export const WAS_FIELDS = ['exercise_external_id', 'sets', 'reps_or_duration_seconds', 'unit', 'weight_lbs', 'rest_seconds', 'notes'] as const;
/** The mark on one exercise, as the server sends it. */
export interface Change { was?: Was | null; added?: boolean }
export interface Words { shown: string; spoken: string }
/** An exercise's name, or nothing while it is not known: never a stand-in such as "Exercise". */
export type NameOf = (exerciseId: string) => string | null | undefined;
type Maybe<T> = T | null | undefined;
type Row = Pick<Required<Was>, 'sets' | 'reps_or_duration_seconds'>
  & { exercise_external_id?: string; unit?: unknown; weight_lbs?: number | null; rest_seconds?: number | null };

const both = (text: string): Words => ({ shown: text, spoken: text });
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The rest an exercise is trained with: none given is 60 seconds (buildActiveWorkout fills it in), only 0 is no rest. */
export const restTrained = (seconds: Maybe<number>): number => seconds ?? 60;
/** "rest 2:00", or "no rest". */
export function restWords(seconds: Maybe<number>): string {
  const s = restTrained(seconds);
  return s === 0 ? 'no rest' : `rest ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** The same read aloud: "rest 1 minute 30 seconds". */
export function restSpoken(seconds: Maybe<number>): string {
  const s = restTrained(seconds);
  if (s === 0) return 'no rest';
  return `rest${s >= 60 ? ` ${many(Math.floor(s / 60), 'minute')}` : ''}${s % 60 ? ` ${many(s % 60, 'second')}` : ''}`;
}

/** What the exercise was, without the person: "was 3 × 10". Empty when there is nothing to say after the name. */
export function changeWords(row: Row, was: Maybe<Was>, nameOf: NameOf): Words {
  const old = was ?? {};
  if (old.exercise_external_id !== undefined) {
    const name = nameOf(old.exercise_external_id);
    // One exercise can have two ids: a plan from sign-up holds an older one. With the same name it is not another exercise.
    if (!name || !row.exercise_external_id || name !== nameOf(row.exercise_external_id)) return both(name ? `was ${name}` : '');
  }
  if (old.sets !== undefined || old.reps_or_duration_seconds !== undefined || old.unit !== undefined) {
    const [sets, count] = [old.sets ?? row.sets, old.reps_or_duration_seconds ?? row.reps_or_duration_seconds];
    const timed = unitOf(old.unit === undefined ? row : old) === 'seconds';
    const reps = old.unit === undefined ? count : many(count, 'rep'); // named only when the unit itself changed
    return { shown: `was ${sets} × ${timed ? `${count} sec` : reps}`, spoken: `was ${many(sets, 'set')} of ${timed ? many(count, 'second') : reps}` };
  }
  // 0 is body weight. For a reader neither 0 nor none is a weight, so from one to the other there is nothing to say.
  if (old.weight_lbs) return { shown: `was ${old.weight_lbs} lb`, spoken: `was ${many(old.weight_lbs, 'pound')}` };
  if (old.weight_lbs !== undefined && row.weight_lbs) return both('was no weight');
  if (old.rest_seconds !== undefined && restTrained(old.rest_seconds) !== restTrained(row.rest_seconds)) {
    return { shown: `was ${restWords(old.rest_seconds)}`, spoken: `was ${restSpoken(old.rest_seconds)}` };
  }
  return both('');
}

const isMark = (was: Maybe<Was>): was is Was => WAS_FIELDS.some((f) => was?.[f] !== undefined);
const line = (who: string, { shown, spoken }: Words): Words =>
  shown ? { shown: `${who} · ${shown}`, spoken: `Changed, ${spoken}` } : both(who);

/** The coach's line for one exercise; null when it is as first given. */
export function coachLine(row: Row, { was, added }: Change, clientFirst: Maybe<string>, nameOf: NameOf): Words | null {
  const who = clientFirst || 'your client';
  if (added) return both(`Added for ${who}`);
  return isMark(was) ? line(`Changed for ${who}`, changeWords(row, was, nameOf)) : null;
}
/** The client's line. Sets alone keep the words the client knows, "3 sets, was 4" (TRAIN_COPY.changed). */
export function clientLine(row: Row, { was, added }: Change, coachFirst: Maybe<string>, nameOf: NameOf): Words | null {
  const who = coachFirst || YOUR_COACH;
  if (added) return both(`Added by ${who}`);
  if (!isMark(was)) return null;
  const words = changeWords(row, was, nameOf);
  const setsAlone = was.sets !== undefined && (was.exercise_external_id ?? was.reps_or_duration_seconds ?? was.unit) === undefined;
  return line(`Changed by ${who}`, setsAlone ? { ...words, shown: `${many(row.sets, 'set')}, was ${was.sets}` } : words);
}

/** Each name once; one that is not known is left away. No line when there is nothing to name. */
const namesOf = (exerciseIds: readonly string[], nameOf: NameOf) => [...new Set(exerciseIds.flatMap((id) => nameOf(id) || []))];
/** "Taken out: Walking lunge, Calf raise" */
export function coachTakenOutLine(exerciseIds: readonly string[], nameOf: NameOf): string | null {
  const names = namesOf(exerciseIds, nameOf);
  return names.length ? `Taken out: ${names.join(', ')}` : null;
}
/** "Sam took out Walking lunge and Calf raise." */
export function clientTakenOutLine(exerciseIds: readonly string[], coachFirst: Maybe<string>, nameOf: NameOf): string | null {
  const names = namesOf(exerciseIds, nameOf);
  const last = names.pop();
  return last ? `${atStart(coachFirst || YOUR_COACH)} took out ${names.length ? `${names.join(', ')} and ` : ''}${last}.` : null;
}
