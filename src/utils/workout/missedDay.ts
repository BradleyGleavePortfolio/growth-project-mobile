/**
 * MISSED-DAY-CARD-M (row MISSED-DAY-M, frame C2_missed): which missed day Train's card offers and where Move takes
 * it. Days are the assigned day (assignmentDay) against `today` (YYYY-MM-DD, the client's local day); the week is
 * Train's strip week, Monday to Sunday.
 */
import { addDays } from '../date';
import type { OpenAssignmentLike } from './nextAssignment';
import { assignmentDay } from './workoutDay';

const DAY = 86_400_000;

/** The Monday of `today`'s week (YYYY-MM-DD), as Train's strip and ring count it. */
export function weekStartOf(today: string): string {
  const t = Date.parse(today);
  return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}

const isOpen = (a: OpenAssignmentLike) => !a.completed_at && !a.skipped_at;

/** An open day the coach set this week before today: neither done nor left. */
export function isMissedThisWeek(a: OpenAssignmentLike, today: string): boolean {
  const day = assignmentDay(a);
  return isOpen(a) && day >= weekStartOf(today) && day < today;
}

/**
 * The day the card offers: the latest missed day this week, one at a time. Sorted as nextAssignment sorts, so when
 * nothing is open today or later this is the same row Train's day would feature.
 */
export function missedDayThisWeek<T extends OpenAssignmentLike>(rows: ReadonlyArray<T>, today: string): T | null {
  const missed = rows.filter((a) => isMissedThisWeek(a, today)).sort((a, b) => assignmentDay(a).localeCompare(assignmentDay(b)));
  return missed[missed.length - 1] ?? null;
}

/** Move's day (row REC): the first day from tomorrow to Sunday with no workout of any kind; null when there is none. */
export function moveDayFor(rows: ReadonlyArray<OpenAssignmentLike>, today: string): string | null {
  const taken = new Set(rows.map((a) => assignmentDay(a)));
  const sunday = addDays(weekStartOf(today), 6);
  for (let day = addDays(today, 1); day <= sunday; day = addDays(day, 1)) if (!taken.has(day)) return day;
  return null;
}
