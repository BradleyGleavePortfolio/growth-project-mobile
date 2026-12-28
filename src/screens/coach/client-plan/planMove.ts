/**
 * PLAN-DAY-MOVE-M: a planned workout goes to another day, as plain functions: which days it can go to, how far the strip
 * turns while the day is chosen, and the words. "Today" is the client's and comes from the server with every week.
 */
import type { OpenKeys } from './planSend';
import type { PlanDay, PlanWeek } from './planTypes';
import { dateWords, dayLine, isDay, mondayOf, plusDays, weekdayName, weekWords, workoutName, workoutsOn } from './planWeek';

export const MOVE = 'Move to another day';
export const TAP_THE_DAY = 'Tap the new day.';
export const PUTS_BACK = 'Move it to put it back on the plan.';
export const noNotice = (first: string | null): string => `${first ?? 'Your client'} gets no notice of this.`;
/** The tapped day ended for the client while the page stood open, or it has ended there and not yet where the coach is. */
export const overLine = (day: string, first: string | null): string => `${weekdayName(day)} is already over for ${first ?? 'your client'}. Tap another day.`;

/** How the choosing ended: where the workout stands now, and the line about it. `moved`: on the coach's own tap. */
export interface MoveEnd { stands?: { id: string; day: string }; line?: string; moved?: true }

/** What a finished workout was stays where it was. */
export const canMove = (w: PlanWeek, d: PlanDay): boolean => w.can.includes('move') && d.state !== 'done';
/** The same date a year on; from February 29 the last day of that month. */
export function lastDay(today: string): string {
  const year = Number(today.slice(0, 4)) + 1;
  return isDay(`${year}${today.slice(4)}`) ? `${year}${today.slice(4)}` : `${year}-02-28`;
}
/** Only a workout that the client left out has something to do on its own day. */
export const canGoTo = (own: PlanDay, today: string, day: string): boolean =>
  day >= today && day <= lastDay(today) && (day !== own.day || own.state === 'left_out');

/** The week the choosing begins with, for a workout that stands on `day`. */
export const firstWeek = (day: string, today: string): string => mondayOf(day > today ? day : today);
/** The week after an arrow; the same one where nothing further could be tapped. */
export function weekAfter(week: string, days: 7 | -7, today: string): string {
  const at = firstWeek(week, today);
  const to = plusDays(at, days);
  return to < mondayOf(today) || to > lastDay(today) ? at : to;
}

export function moveTop({ program: p, day }: PlanDay, week: string, today: string): { program: string | null; small: string; large: string; quiet: null } {
  const which = p?.week ? ` \u00b7 Week ${p.week}${p.weeks ? ` of ${p.weeks}` : ''}` : '';
  return { program: p ? `${p.name}${which}` : null, small: week === mondayOf(day) ? MOVE : `${MOVE} \u00b7 ${weekWords(week, today)}`, large: TAP_THE_DAY, quiet: null };
}
export const moveButton = (own: PlanDay, to: string): { label: string; accessibilityLabel: string } => ({
  label: `Move to ${mondayOf(to) === mondayOf(own.day) ? weekdayName(to) : dayLine(to, '')}`, accessibilityLabel: `Move to ${weekdayName(to)}, ${dateWords(to)}`,
});
/** What stands on the new day already, the client's done ones too. */
export function takenLine(w: PlanWeek, own: PlanDay, to: string, first: string | null): string | null {
  const on = workoutsOn(w, to).filter((d) => d.id !== own.id && d.state !== 'left_out');
  if (on.length > 1) return `${weekdayName(to)} has ${on.length} workouts.`;
  return on.length ? `${weekdayName(to)} already has ${workoutName(on[0])}. ${first ?? 'Your client'} will have two workouts that day.` : null;
}

/** Whether a tap of this page for that day got no answer: then the workout may stand there by the coach's own hand. */
export const askedFor = (open: OpenKeys, id: string, day: string): boolean =>
  Object.keys(open).some((request) => { const [of, body] = JSON.parse(request) as [string, { to?: string }]; return of === id && body.to === day; });
