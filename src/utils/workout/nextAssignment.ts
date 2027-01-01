import { assignmentDay, instantDay } from './workoutDay';

/** The fields the choice reads; GET /assignments/me sends them all. */
export interface OpenAssignmentLike {
  scheduled_for?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  skipped_at?: string | null;
}

/** TRAIN-DONE: what the day is for the client's workouts from the coach. */
export interface DayPlan<T> {
  /**
   * The open workout the day leads with: today's (the second of a day once the first is done). Only when there is none for
   * today, none done today and none to come, it is the latest still open (a missed day).
   */
  lead: T | null;
  /** The next open one after today. It never stands in the place of today's. */
  next: T | null;
  /** Done: today's own, and any other that was begun today, in the order they were begun. */
  done: T[];
}

/**
 * The one rule for Train's day, Home's button and the plan card's Next (LS-917R3 B5). Done and skipped days are not open.
 * Days are the assigned day (assignmentDay), compared with `today` (YYYY-MM-DD, the client's local today).
 */
export function dayPlan<T extends OpenAssignmentLike>(rows: ReadonlyArray<T> | null | undefined, today: string): DayPlan<T> {
  const list = (Array.isArray(rows) ? (rows as ReadonlyArray<T>) : []).filter((a) => !a.skipped_at);
  const open = list.filter((a) => !a.completed_at).sort((a, b) => assignmentDay(a).localeCompare(assignmentDay(b)));
  const begun = (a: T) => a.started_at ?? a.completed_at ?? '';
  const done = list
    .filter((a) => a.completed_at && (assignmentDay(a) === today || instantDay(begun(a)) === today))
    .sort((a, b) => begun(a).localeCompare(begun(b)));
  const next = open.find((a) => assignmentDay(a) > today) ?? null;
  const missed = done.length || next ? undefined : open[open.length - 1];
  return { lead: open.find((a) => assignmentDay(a) === today) ?? missed ?? null, next, done };
}

/** The coach workout to open next: the one the day leads with, else the next one. */
export function nextAssignment<T extends OpenAssignmentLike>(rows: ReadonlyArray<T> | null | undefined, today: string): T | null {
  const { lead, next } = dayPlan(rows, today);
  return lead ?? next;
}
