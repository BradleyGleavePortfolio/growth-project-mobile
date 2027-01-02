/**
 * THIRTY-DAYS: what the pages of the first 30 days say, as plain functions. They count and promise nothing: no line says that
 * somebody qualifies, or what follows. Days are the client's own, as the server counted them.
 */
import type { Counted, FirstDays, FirstDaysRow, FirstDaysWeek, Goal, ScanNumbers } from '../../api/firstDaysApi';
import { QUESTIONS } from '../../lib/consultation/definitions';
import { addDays, formatDate } from '../../utils/date';
import { notKnownLine } from '../../utils/log/notKnown';
import { formatCount } from '../home/rings/homeRings';

const many = (n: number, one: string, more = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : more}`;

/** "Jan 4 to 10", "Dec 31 to Jan 6", "Jan 14"; `long`: "January 4 to February 2". */
export function spanWords(from: string, to: string, long = false): string {
  const form = long ? 'long' : 'short';
  if (from === to) return formatDate(from, form);
  return `${formatDate(from, form)} to ${from.slice(0, 7) === to.slice(0, 7) ? Number(to.slice(8)) : formatDate(to, form)}`;
}

const MONTH = /\b(Jan(?:uary)?|Feb(?:ruary)?|March|April|May|June|July|August|September|October|November|December) (?=\d)/g;
/** As it is drawn: a date, "30 days", "6 of 7 days", a goal in its brackets and a last word of one letter ("Session B.") do not break apart. */
export const kept = (words: string) => words.replace(MONTH, '$1\u00A0').replace(/\b30 days|\d+ of \d+( days?)?|\(goal [^)]+\)| \w\.$/g, (whole) => whole.replace(/ /g, '\u00A0'));

/** Home's card: what was done and logged so far. */
export function homeLine({ day, workouts, food }: FirstDays): string {
  const said = [workouts?.done ? many(workouts.done, 'workout') : '', food?.days ? many(food.days, 'day of food', 'days of food') : ''].filter(Boolean);
  return said.join(', ') || (day === 1 ? 'Starts today' : 'Nothing logged yet');
}

/** A line under its name, and the number at the right when there is one. */
export interface Told { line: string | null; value: string | null }
const of = (n: number, all: number) => `${n} of ${all}`;

export function workoutsTold({ workouts: w, done }: Pick<FirstDays, 'workouts' | 'done'>): Told {
  if (!w?.planned) return { line: done ? 'None were planned.' : 'None planned yet.', value: null };
  if (done) return { line: null, value: of(w.done, w.planned) };
  const all = `${w.planned} ${w.planned === 1 ? 'is' : 'are'} planned in your 30 days.`;
  if (!w.due) return { line: all, value: null };
  return { line: `${w.done === w.due && w.due > 1 ? 'All done' : 'Done'} so far. ${all}`, value: of(w.done, w.due) };
}

/** `add`: the last day without food, to go and add some. */
export function foodTold({ food, weeks, done }: Pick<FirstDays, 'food' | 'weeks' | 'done'>): Told & { add: string | null } {
  if (!food?.of) return { line: 'A day counts once it is over.', value: null, add: null };
  const value = of(food.days, food.of);
  const empty = weeks.flatMap((w) => w.food?.empty_days ?? []);
  if (done) return { line: null, value, add: null };
  const last = empty[empty.length - 1] ?? null;
  const on = last && formatDate(last);
  return { value, add: last, line: !on ? 'Every day so far.' : empty.length === 1 ? `No food added for ${on}.` : `No food added for ${empty.length} days, the last one ${on}.` };
}

const LAST = 5; // days 29 and 30
const isNow = (w: FirstDaysWeek) => w.days <= (Date.parse(w.to) - Date.parse(w.from)) / 86_400_000;
/** "Week 2", "Days 29, 30"; with `now`, "Week 2, so far" while it lasts. */
export const weekName = (w: FirstDaysWeek, now = false) => (w.week === LAST ? 'Days 29, 30' : `Week ${w.week}`) + (now && isNow(w) ? ', so far' : '');

/** The newest stretch with food on it, once a week has gone by; else why there is no average. */
export function averageTold({ day, done, weeks }: Pick<FirstDays, 'day' | 'done' | 'weeks'>): { week: FirstDaysWeek } | { says: string } {
  if (!done && day <= 7) return { says: 'Comes after your first full week.' };
  const week = [...weeks].reverse().find((w) => w.food?.average);
  return week ? { week } : { says: 'No food added yet.' };
}

const FOUR = [['Calories', 'calories', ''], ['Protein', 'protein_g', ' g'], ['Carbs', 'carbs_g', ' g'], ['Fat', 'fat_g', ' g']] as const;
/** The four averages beside the goal of that week: "1,826" and "goal 1,844". */
export const fourOf = ({ food, goal }: FirstDaysWeek) => (!food?.average ? [] : FOUR.map(([label, key, unit]) => {
  const [is, should] = [food.average?.[key] ?? 0, goal?.[key]];
  return { label, is: `${formatCount(is)}${unit}`, goal: should ? `goal ${formatCount(should)}${unit}` : null };
}));
/** "Carbs of 1 food are not known.", for an average that leaves them out. */
export const leftOut = (weeks: FirstDaysWeek[]) => {
  const sum = weeks.reduce((n, { food }) => ({ carbs: n.carbs + (food?.foods_without_number?.carbs_g ?? 0), fat: n.fat + (food?.foods_without_number?.fat_g ?? 0) }), { carbs: 0, fat: 0 });
  return notKnownLine(sum);
};

/** The columns of a table, without their unit; "-" for a goal that is not set. */
export const columns = (numbers: Goal, keys: readonly (keyof Goal)[], unit = false) =>
  keys.map((k) => (numbers[k] === null ? '-' : `${formatCount(numbers[k])}${unit && k !== 'calories' ? ' g' : ''}`));
export const sameGoal = (a: Goal | null, b: Goal | null) => FOUR.every(([, k]) => (a?.[k] ?? null) === (b?.[k] ?? null));
/** One goal for all the weeks is "Your goal"; one that was changed says of which day it is. */
export const goalName = ({ weeks, goal, done }: Pick<FirstDays, 'weeks' | 'goal' | 'done'>, name: string) =>
  (weeks.every((w) => sameGoal(w.goal, goal)) ? name : `${name} ${done ? 'on day 30' : 'today'}`);

/** A number of a scan, as it was typed in. */
export const scanNumber = (n: number) => String(Math.round(n * 100) / 100);
export function changeWords(first: number, second: number): string {
  const by = (Math.round(second * 100) - Math.round(first * 100)) / 100;
  return by === 0 ? 'the same' : `${scanNumber(Math.abs(by))} ${by < 0 ? 'less' : 'more'}`;
}
export const scanLine = (s: ScanNumbers) => `${scanNumber(s.body_fat_pct)}% body fat${s.lean_mass_lb === null ? '' : `, ${scanNumber(s.lean_mass_lb)} lb lean mass`}`;

/** The line of the package's own words names refunds only where the words do. */
export const saysRefunds = (words: string | null) => /refund/i.test(words ?? '');

// ─── The coach ───────────────────────────────────────────────────────────────

const counted = (w: Counted, none: string) => (!w.planned ? none : !w.due ? `${w.planned} planned` : of(w.done, w.due));

export function rowLines({ workouts, food, scans }: FirstDaysRow): string[] {
  return [
    `Workouts: ${workouts ? counted(workouts, 'none planned yet') : 'not shared with you'}`,
    !food ? 'Food: not shared with you' : food.of ? `Days of food: ${of(food.days, food.of)}` : 'Food: counts from tomorrow',
    ...(scans ? [scans.first && scans.second ? 'Both scans typed in' : scans.first ? 'First scan typed in' : scans.second ? 'Second scan typed in' : 'No scan yet'] : []),
  ];
}

const weekday = (day: string) => formatDate(day).split(',')[0];
/** `who`: the client's first name, or "Your client". `short`: without the empty days by name. */
export function weekLines(w: FirstDaysWeek, page: Pick<FirstDays, 'today_workout'>, who: string, short = false): string[] {
  const now = isNow(w);
  const today = now && page.today_workout ? `. Today: ${page.today_workout.name}${page.today_workout.done ? ', done' : ''}.` : '';
  const { food } = w;
  const empty = food && !short && food.empty_days.length < 3 ? food.empty_days.map(weekday).join(' and ') : '';
  return [
    `Workouts: ${w.workouts ? counted(w.workouts, now ? 'none planned yet' : 'none planned') : `${who} does not share them with you`}${today}`,
    !food ? `Food: ${who} does not share it with you` : food.of ? `Food: ${of(food.days, food.of)} ${food.of === 1 ? 'day' : 'days'}${empty && food.days ? `, nothing on ${empty}` : ''}` : 'Food: a day counts once it is over',
  ];
}
/** The days of it that are over: "Jan 11 to 14"; on its first day "From today". */
export const weekDays = (w: FirstDaysWeek) => (w.days ? spanWords(w.from, addDays(w.from, w.days - 1)) : 'From today');

/** "lose body fat": the client's own answer at the sign-up (question G1). */
export function goalWords(answer: string | null): string | null {
  const label = QUESTIONS.find((q) => q.id === 'G1')?.options?.find((o) => o.value === answer)?.label;
  return label ? label[0].toLowerCase() + label.slice(1) : null;
}
