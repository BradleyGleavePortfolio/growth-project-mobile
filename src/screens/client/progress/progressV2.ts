/**
 * C8 v2 PR 2b: the Progress page's numbers and sentences. Pounds in (the
 * server stores weight_lbs); every word is in the client's own unit
 * (profile.weight_unit, lb unless it says kg). Up and down read alike.
 * Strength and Training read the client's own workouts and plan.
 */
import { weightPeriod, weightTrend, type WeightPeriod, type WeightSample } from '../../../components/progress/weightTrend';
import { workoutWeek, type WorkoutWeek } from '../../coach/client-detail/thisWeek';
import { assignmentDay, workoutDay } from '../../../utils/workout/workoutDay';
import { exerciseNameKey } from '../../../utils/workout/exerciseSearch';
import { isTimedRow } from '../../../utils/workout/exerciseUnit';
import { formatDate } from '../../../utils/date';
import type { WeightLog } from '../../../types';

export type WeightUnit = 'lb' | 'kg';
const KG = 0.45359237;
const DAY = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const unitOf = (weightUnit?: string | null): WeightUnit => (weightUnit === 'kg' ? 'kg' : 'lb');
export const toUnit = (lbs: number, unit: WeightUnit) => (unit === 'kg' ? lbs * KG : lbs);
export const toLbs = (value: number, unit: WeightUnit) => (unit === 'kg' ? value / KG : value);
/** What counts as a weight. The server takes 40 to 1,500 lb; the kg bounds stay inside it once converted. */
export const BOUNDS = { lb: [40, 1500], kg: [18.2, 680] } as const;
/** One decimal, always: 168.9, 0.3. */
export const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
/** A calendar day as UTC midnight, the x the 2a chart buckets on. */
export const dayX = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
const utc = (x: number) => new Date(x);
export const monthDay = (day: string) => `${MONTHS[utc(dayX(day)).getUTCMonth()]} ${utc(dayX(day)).getUTCDate()}`;

export const samplesOf = (logs: WeightLog[]): WeightSample[] =>
  logs.map((l) => (l.pending ? { x: dayX(l.date), y: l.weight, pending: true } : { x: dayX(l.date), y: l.weight }));

/** The trend now (pounds), or null with no weigh-ins. */
export function trendNow(logs: WeightLog[], today: string): number | null {
  return weightTrend(samplesOf(logs), dayX(today)).pop()?.y ?? null;
}

/** C8-S-219 (All), "in 30 days" (Month), C8V2-S-12 (Week). Null until the line has two weigh-ins. */
export function trendSentence(logs: WeightLog[], period: WeightPeriod, unit: WeightUnit, today: string): string | null {
  const days = weightPeriod(weightTrend(samplesOf(logs), dayX(today)), period);
  const first = days[0];
  const last = days[days.length - 1];
  if (!last || last.count < 2) return null;
  const delta = toUnit(last.y - first.y, unit);
  const span = period === '7D' ? 'this week' : period === '30D' ? 'in 30 days' : `since ${MONTHS[utc(first.x).getUTCMonth()]}`;
  if (one(Math.abs(delta)) === '0.0') return `Steady ${span}.`;
  const weeks = (last.x - first.x) / (7 * DAY);
  const pace = period === 'All' && weeks >= 2 ? `, about ${one(Math.abs(delta) / weeks)} ${unit} a week` : '';
  return `${delta < 0 ? 'Down' : 'Up'} ${one(Math.abs(delta))} ${unit} ${span}${pace}.`;
}

/** C8-S-172 and C8V2-S-09: the same words and colour whichever way it moved. */
export function trendMove(lbs: number, unit: WeightUnit): string {
  const n = one(Math.abs(toUnit(lbs, unit)));
  return n === '0.0' ? 'Trend steady' : `Trend ${lbs < 0 ? 'down' : 'up'} ${n} ${unit}`;
}

const yearOf = (day: string, today: string) => (day.slice(0, 4) === today.slice(0, 4) ? '' : `, ${day.slice(0, 4)}`);
/** WEIGH-IN-FIX-M: "December 18", with the year when it is not this one. */
export const dayYear = (day: string, today: string) => `${monthDay(day)}${yearOf(day, today)}`;
/** "Today, December 23", "Yesterday, December 22", else "Friday, December 18". */
export function dayWords(day: string, today: string): string {
  const ago = (dayX(today) - dayX(day)) / DAY;
  return `${ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : WEEKDAYS[utc(dayX(day)).getUTCDay()]}, ${dayYear(day, today)}`;
}
/** What a screen reader hears of a weigh-in: "December 18, 171.0 pounds, After the gym"; `of`: its note, or the device it is of. */
export const spokenWeighIn = (log: WeightLog, unit: WeightUnit, today: string, of?: string | null) =>
  [dayYear(log.date, today), `${one(toUnit(log.weight, unit))} ${unit === 'kg' ? 'kilograms' : 'pounds'}`, of].filter(Boolean).join(', ');
/** A row's day: "Fri, Dec 18". */
export const rowDay = (day: string, today: string) => `${formatDate(day, 'shortDay')}${yearOf(day, today)}`;

/** C8-S-227: "Monday was 169.1 lb" within the week, else "October 6 was ...". Null for today. */
export function lastWas(log: WeightLog | null, unit: WeightUnit, today: string): string | null {
  if (!log || log.date === today) return null;
  const ago = (dayX(today) - dayX(log.date)) / DAY;
  const when = ago < 7 ? WEEKDAYS[utc(dayX(log.date)).getUTCDay()] : monthDay(log.date);
  return `${when} was ${one(toUnit(log.weight, unit))} ${unit}`;
}

export interface Session {
  date: string;
  exercises?: Array<{
    exercise_name: string; weight_per_set?: number[] | null; reps_per_set?: number[] | null; asked_unit?: string | null;
  }> | null;
}
export interface BestSet { name: string; weight: number; reps: number; date: string; isNew: boolean; timed: boolean }

/** One page of GET /workouts (newest first). A full page may hide an older, heavier set. */
export const SESSIONS = 50;

/**
 * The newest best set in the workouts read (heaviest, then most reps). It is a
 * "New best" only when it beat an earlier session of the same lift, the read
 * holds every workout (less than a full page) and it is from the last 30 days;
 * a new best wins the tile over a first-ever lift. EXERCISE-HISTORY-UNIT-M: a
 * lift is an exercise and its stored unit (asked_unit, isTimedRow), so a timed
 * set and a rep set of one exercise never compare; a timed set's seconds are
 * its reps here and `timed` says so. No unit stored reads reps, as before.
 * EXERCISE-LIST-M: an old name and the list's name are one lift; the name shown is the one saved with the set.
 */
export function latestBest(sessions: Session[], today: string): BestSet | null {
  const whole = sessions.length < SESSIONS;
  const best = new Map<string, BestSet>();
  const sets: BestSet[] = [];
  [...sessions].sort((a, b) => workoutDay(a).localeCompare(workoutDay(b))).forEach((s) => s.exercises?.forEach((e) => {
    const top = (e.weight_per_set ?? []).map((w, i) => ({ w, r: e.reps_per_set?.[i] ?? 0 }))
      .filter((x) => x.w > 0 && x.r > 0).sort((a, b) => b.w - a.w || b.r - a.r)[0];
    const timed = isTimedRow({ unit: e.asked_unit });
    const lift = `${timed ? 'seconds' : 'reps'} ${exerciseNameKey(e.exercise_name)}`;
    const prev = best.get(lift);
    if (!top || (prev && (top.w < prev.weight || (top.w === prev.weight && top.r <= prev.reps)))) return;
    const set = { name: e.exercise_name, weight: top.w, reps: top.r, date: workoutDay(s), isNew: !!prev && whole && dayX(workoutDay(s)) > dayX(today) - 30 * DAY, timed };
    best.set(lift, set);
    sets.push(set);
  }));
  return sets.filter((s) => s.isNew).pop() ?? sets.pop() ?? null;
}

const mondayOf = (today: string) => dayX(today) - ((utc(dayX(today)).getUTCDay() + 6) % 7) * DAY;

/** This week's planned sessions as the coach file's ring (Monday first); null when none is planned. */
export function trainingWeek(rows: Array<{ scheduled_for: string; completed_at: string | null }>, today: string): WorkoutWeek | null {
  const start = mondayOf(today);
  const week = rows.map((a) => ({ day: assignmentDay(a), completed_at: a.completed_at }))
    .filter((a) => dayX(a.day) >= start && dayX(a.day) < start + 7 * DAY);
  if (!week.length) return null;
  return workoutWeek({ week_start: new Date(start).toISOString().slice(0, 10), today, assignments: week });
}

/** Workouts in each of the last 8 weeks, oldest first; the last is this week (from Monday). */
export function weeklyWorkouts(sessions: Session[], today: string): number[] {
  const start = mondayOf(today);
  const counts = Array<number>(8).fill(0);
  sessions.forEach((s) => {
    const x = dayX(workoutDay(s));
    const ago = Math.max(0, Math.ceil((start - x) / (7 * DAY)));
    if (ago < 8 && x <= dayX(today)) counts[7 - ago] += 1;
  });
  return counts;
}
