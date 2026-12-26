/** COPY-WEEK-M: a week of a program into other weeks. Weeks and days count from 0 here, from 1 on the screen. */
import { DAY_LABELS, type CopyWeekInput, type ProgramDay } from "../../../api/programsApi";
import { plural } from "./ProgramUi";

export type IfFilled = CopyWeekInput["if_filled"];

const inWeek = (days: ProgramDay[], week: number) =>
  days.filter((d) => d.week_index === week).sort((a, b) => a.day_index - b.day_index);

/** How many workouts each week has, the first week first. */
export function workoutsByWeek(weeks: number, days: ProgramDay[]): number[] {
  const counts = Array.from({ length: weeks }, () => 0);
  for (const d of days) if (d.week_index < weeks) counts[d.week_index] += 1;
  return counts;
}

/** Suggested: the weeks after this one that have no workout. */
export const suggestedWeeks = (counts: number[], week: number): number[] =>
  counts.flatMap((n, w) => (w > week && n === 0 ? [w] : []));

/** "Full body A" is "Full body" and "A": a letter or a number at the end tells workouts of one name apart. */
const ENDING = /^(.*\S)\s+(\p{L}|\d{1,2})$/u;

/** "4 workouts: Upper body, Full body A, B and C"; of more than four the first two and how many more. */
export function weekLine(days: ProgramDay[], week: number): string {
  const all = inWeek(days, week).map((d) => d.name.trim() || DAY_LABELS[d.day_index]);
  if (all.length === 0) return "No workouts";
  const named = all.length > 4 ? all.slice(0, 2) : all;
  const parts = named.map((name, i) => {
    const [own, before] = [ENDING.exec(name), i > 0 ? ENDING.exec(named[i - 1]) : null];
    return own && before && own[1] === before[1] && own[2] !== before[2] ? own[2] : name;
  });
  if (all.length > named.length) parts.push(`${all.length - named.length} more`);
  const last = parts.pop();
  return `${plural(all.length, "workout", "workouts")}: ${parts.length > 0 ? `${parts.join(", ")} and ${last}` : last}`;
}

/** The workouts that stand in the picked weeks on a day this week fills. */
export function workoutsInTheWay(days: ProgramDay[], week: number, into: number[]): number {
  const fills = new Set(inWeek(days, week).map((d) => d.day_index));
  return days.filter((d) => into.includes(d.week_index) && fills.has(d.day_index)).length;
}

/**
 * The body of one choice. When nothing stands in the way the coach was not asked, so a workout that somebody put there
 * meanwhile on another phone is kept, never replaced without a question.
 */
export const copyBody = (days: ProgramDay[], week: number, picked: Iterable<number>, choice: IfFilled): CopyWeekInput => {
  const into = [...picked].sort((a, b) => a - b);
  return { into, if_filled: workoutsInTheWay(days, week, into) > 0 ? choice : "keep" };
};

/** The weeks that really get a workout: with "keep" one that is filled on all these days gets none. */
export function weeksWritten(days: ProgramDay[], week: number, { into, if_filled }: CopyWeekInput): number[] {
  if (if_filled === "replace") return into;
  const fills = inWeek(days, week).length;
  const written = into.filter((w) => workoutsInTheWay(days, week, [w]) < fills);
  return written.length > 0 ? written : into;
}

/**
 * True when every place of this copy has a workout now, the kept ones too, and none of them is one the copy should have
 * replaced. After a lost answer this tells that the copy did arrive. Never when a day was added to the week since the press:
 * the server copies the week as it is now, so its key could still fill that day in the other weeks.
 */
export function copyStands(before: ProgramDay[], now: ProgramDay[], week: number, { into, if_filled }: CopyWeekInput): boolean {
  const at = (days: ProgramDay[]) => new Map(days.map((d) => [`${d.week_index}:${d.day_index}`, d.plan_id]));
  const [was, is] = [at(before), at(now)];
  const places = into.flatMap((w) => inWeek(before, week).map((d) => `${w}:${d.day_index}`));
  const free = places.filter((place) => if_filled === "replace" || !was.has(place));
  if (!places.every((place) => is.has(place))) return false;
  if (!inWeek(now, week).every((d) => was.has(`${week}:${d.day_index}`))) return false;
  return free.length > 0 && free.every((place) => is.get(place) !== was.get(place));
}

/** "Week 3 copied into 2 weeks. 3 filled days were kept." */
export const copiedLine = (week: number, weeks: number, kept: number): string =>
  `Week ${week + 1} copied into ${plural(weeks, "week", "weeks")}.${
    kept > 0 ? ` ${plural(kept, "filled day was", "filled days were")} kept.` : ""
  }`;

/** The same workouts on the same days: after a lost answer this tells that Undo did arrive. */
export function sameDays(a: ProgramDay[], b: ProgramDay[]): boolean {
  const keys = (days: ProgramDay[]) => days.map((d) => `${d.week_index}:${d.day_index}:${d.plan_id}`).sort().join();
  return keys(a) === keys(b);
}
