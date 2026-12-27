/**
 * COACH-HOURS-CHART-M: what a coach's booking rules say to a client, in one place. Your hours shows a coach the very
 * sentences that the client's booking page, confirm sheet and session page say from the same numbers. A number the server
 * did not send makes no sentence, never a number of the phone's own.
 */
const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** "5 minutes", "2 hours", "1 day", "90 minutes" (same wording as the backend). */
export function formatDuration(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) return plural(minutes / 1440, 'day');
  if (minutes >= 60 && minutes % 60 === 0) return plural(minutes / 60, 'hour');
  return plural(minutes, 'minute');
}

/** "1 hour", "24 hours", never "1 day": the cancel notice is a number of hours. */
export const hoursWords = (hours: number) => plural(hours, 'hour');

/** K5-S-73: how early and how far ahead a client can book. */
export function bookAheadLine(rules: { min_notice_minutes?: number; booking_window_days?: number } | undefined): string | null {
  if (typeof rules?.min_notice_minutes !== 'number' || typeof rules.booking_window_days !== 'number') return null;
  return `Book at least ${formatDuration(rules.min_notice_minutes)} ahead, up to ${plural(rules.booking_window_days, 'day')} out.`;
}

/** C4-S-95: until when a client can move or cancel. */
export function moveOrCancelLine(hours: number | undefined): string | null {
  if (typeof hours !== 'number') return null;
  return hours === 0 ? 'You can move or cancel until it starts.' : `You can move or cancel up to ${hoursWords(hours)} before it starts.`;
}

export const changesLockedLine = (hours: number) => `Changes are locked within ${hoursWords(hours)} of the start.`;

/** The line over the Book button for a start: once it is so near that nothing can be changed, that instead. */
export function changeRuleFor(startIso: string, hours: number | undefined, now: number): string | null {
  const locked = !!hours && new Date(startIso).getTime() - now <= hours * 3_600_000;
  return locked ? moveOrCancelLine(hours) : changesLockedLine(hours as number);
}

/** How many hours before its start a session locks: 24 from a server that does not say it, null for less than one. */
export function lockHours(startIso: string, lockedAtIso: string | null | undefined): number | null {
  if (!lockedAtIso) return 24;
  const hours = Math.floor((new Date(startIso).getTime() - new Date(lockedAtIso).getTime()) / 3_600_000);
  return hours >= 1 ? hours : null;
}
