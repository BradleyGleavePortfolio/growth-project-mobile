/**
 * PLAN-DAY-PAGE-M: one week of one client on the coach's page, as plain functions: which day opens, the words of the green
 * top, the marks and the spoken days of the strip, where the arrow stops. A day is a calendar day of the client
 * ("2026-10-13") and is counted as one: never a moment, never the day of the coach's phone.
 */
import { shortPlanName } from '../../../utils/workout/planDisplayName';
import { mondayOf, plusDays, weekdayName } from '../../client/habits/ring/ringModel';
import { DAY_NAMES, workoutWeek, type WorkoutWeek } from '../client-detail/thisWeek';
import type { PlanDay, PlanWeek } from './planTypes';

export { mondayOf, plusDays, weekdayName };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const month = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1];
const date = (day: string) => Number(day.slice(8));

export const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && plusDays(v, 0) === v;

/** What is open: a week (its Monday), a day of it, and one workout when it was chosen by itself. */
export interface Place { week: string; day: string; id: string | null }
const placeAt = (day: string, id: string | null = null): Place => ({ week: mondayOf(day), day, id });

/**
 * The day that opens: the one asked for; else today while a workout of it is open; else the next open one; else the latest
 * before today. For a program: its next open workout, wherever it stands; with none left, or none that the server names,
 * the last one it still has to change in the week of `day`, its last day; else that day.
 */
export function placeFor(w: PlanWeek, ask: { day?: string; workoutId?: string; programId?: string }): Place {
  const found = ask.workoutId ? [...w.days, ...(w.ahead ?? [])].find((d) => d.id === ask.workoutId)
    : ask.programId ? w.ahead?.find((d) => d.program_id === ask.programId) : undefined;
  if (found) return placeAt(found.day, found.id);
  if (ask.programId && isDay(ask.day)) {
    const missed = mondayOf(ask.day) === w.week_start ? w.days.filter((d) => d.can_change && d.program?.id === ask.programId).pop() : undefined;
    return placeAt(missed?.day ?? ask.day, missed?.id);
  }
  if (isDay(ask.day) && mondayOf(ask.day) === w.week_start) return placeAt(ask.day);
  const next = w.days.find((d) => d.state === 'open' && d.day >= w.today);
  const before = w.days.filter((d) => d.day < w.today);
  return placeAt(next?.day ?? before[before.length - 1]?.day ?? w.today);
}

export const workoutsOn = (w: PlanWeek, day: string): PlanDay[] => w.days.filter((d) => d.day === day);
/** A program from sign-up writes its week and its own name before that of the workout; the top says both already. */
export const workoutName = (d: PlanDay): string => (d.program ? shortPlanName(d.name) : d.name);

/** After an arrow: this week as it opens at first; another one at its first day that can be changed, else the first with a workout, else Monday. */
export const placeAfterArrow = (w: PlanWeek): Place => (mondayOf(w.today) === w.week_start ? placeFor(w, {})
  : placeAt((w.days.find((d) => d.can_change) ?? w.days[0])?.day ?? w.week_start));
/** The Monday of the last week with a planned day, never before this week; null while the server does not say that it named all. */
export const lastWeekOf = (w: PlanWeek): string | null =>
  (w.ahead_complete ? mondayOf([w.today, ...(w.ahead ?? []).map((a) => a.day)].sort().pop() as string) : null);

/** The program of what is open. A rest day belongs to the only program of its week, by the workout before it. */
function programAt(w: PlanWeek, { day, id }: Pick<Place, 'day' | 'id'>): PlanDay['program'] {
  const on = workoutsOn(w, day);
  if (on.length) return (on.find((d) => d.id === id) ?? on.find((d) => d.program) ?? on[0]).program;
  const all = w.days.filter((d) => d.program);
  if (new Set(all.map((d) => d.program?.id)).size !== 1) return null;
  return (all.filter((d) => d.day < day).pop() ?? all[0]).program;
}

/** "This week", "Oct 19 to 25", "Oct 26 to Nov 1". Without `today` only the days. */
export function weekWords(week: string, today?: string): string {
  if (today && mondayOf(today) === week) return 'This week';
  const end = plusDays(week, 6);
  return `${month(week)} ${date(week)} to ${month(end) === month(week) ? '' : `${month(end)} `}${date(end)}`;
}
export interface TopWords { program: string | null; small: string; large: string; quiet: string | null }
export const ownCopy = (first: string | null): string => `${first ? `${first}'s` : "Your client's"} own copy`;
export function topOf(w: PlanWeek, place: Pick<Place, 'day' | 'id'>, first: string | null): TopWords {
  const program = programAt(w, place);
  const words = weekWords(w.week_start, w.today);
  // The server says no week for a workout that stands in no week of its program.
  if (!program?.week) return { program: program?.name ?? null, small: ownCopy(first), large: words, quiet: null };
  return {
    program: program.name, small: `${ownCopy(first)}${words === 'This week' ? ` · ${words}` : ''}`,
    large: `Week ${program.week}`, quiet: program.weeks ? `of ${program.weeks}` : null,
  };
}
/** "Nov 3". */
export const dateWords = (day: string): string => `${month(day)} ${date(day)}`;
/** "Today · Tue, Oct 13", "Wed, Oct 14". */
export const dayLine = (day: string, today: string): string =>
  `${day === today ? 'Today · ' : ''}${DAY_NAMES[(Date.parse(day) - Date.parse(mondayOf(day))) / 86_400_000]}, ${dateWords(day)}`;

/** The marks of the strip and the ring, by the rules of the coach's pages. */
export const stripOf = (w: PlanWeek): WorkoutWeek => workoutWeek({
  week_start: w.week_start, today: w.today,
  assignments: w.days.map((d) => ({ day: d.day, completed_at: d.state === 'done' ? d.day : null, skipped_at: d.state === 'left_out' ? d.day : null })),
}, true);
/** "Tuesday 13, today, Full body A", "Monday 12, done, Upper body", "Friday 16, rest day". `full`: "Tuesday, Oct 13, today, Full body A". */
export function spokenDay(w: PlanWeek, day: string, full = false): string {
  const on = workoutsOn(w, day);
  const mark = stripOf(w).days[(Date.parse(day) - Date.parse(w.week_start)) / 86_400_000];
  const state = on.length && on.every((d) => d.state === 'left_out') ? 'left out' : mark === 'today' || mark === 'rest' ? null : mark;
  const what = on.length > 1 ? `${on.length} workouts` : on.length ? workoutName(on[0]) : 'rest day';
  return [full ? `${weekdayName(day)}, ${dateWords(day)}` : `${weekdayName(day)} ${date(day)}`, day === w.today ? 'today' : null, state, what].filter(Boolean).join(', ');
}
/** A to Z, then numbers, as the blocks on the client's page. */
export const letterAt = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));
