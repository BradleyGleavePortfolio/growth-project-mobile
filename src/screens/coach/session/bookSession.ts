/**
 * COACH-BOOK-M: what the page "Book a session" suggests, asks and says, without a page. The dates come as a list from the
 * start (the server's look and its press take 1 to 52 of them), so that a weekly row changes no call here.
 */
import type { BookingDate, SessionType } from '../../../api/schedulingApi';
import { firstNameOrNull } from '../../../utils/userName';
import { clockWords, longWords, startOfDay, tooNear } from './timeChoice';

const DAY_ALONE = /^(\d{4})-(\d\d)-(\d\d)$/;
const LISTED = 14; // so many days the list of open times holds
const daysOn = (day: Date, n: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + n);

/** Where the time comes from: `start`, a moment that was asked for; else the first open time from `from` on. */
export interface WayIn { start: string | null; from: Date }

/** `startAt` of the route: a date alone, "2027-01-13", is that day; a whole moment is that very time. A day or a moment that is gone, or too near, means the first open time from now on. */
export function wayIn(startAt: string | undefined, now: Date): WayIn {
  const tomorrow = daysOn(now, 1);
  const [, year, month, day] = DAY_ALONE.exec(startAt ?? '') ?? [];
  const at = year ? new Date(Number(year), Number(month) - 1, Number(day)) : new Date(startAt ?? '');
  if (Number.isNaN(at.getTime())) return { start: null, from: tomorrow };
  if (year) return { start: null, from: at < tomorrow ? now : at };
  return tooNear(at, now.getTime()) ? { start: null, from: now } : { start: at.toISOString(), from: startOfDay(at) };
}

/** The first day of the list of open times: only a day that a list from today would not reach. */
export const listFrom = ({ from }: WayIn, now: Date): Date | undefined => (from >= daysOn(now, LISTED) ? startOfDay(from) : undefined);

/** The appointment types that are offered; the archived ones are left out. */
export const offered = (types: readonly SessionType[] | undefined) => (types ?? []).filter((type) => !type.archived_at);
/** The one that is suggested: the first that is no welcome call. */
export const firstKind = (types: readonly SessionType[] | undefined) => offered(types).find((type) => !type.is_welcome);

/** Whom the page speaks of: the first name, or "Your client" for one who is saved without a name. */
export const whoIs = (client?: { name: string; email: string }): string => (client && client.name !== 'Unnamed client' && firstNameOrNull(client.name, client.email)) || 'Your client';

/** The first open time that can still be booked. */
export const firstOpen = (slots: readonly { start_at: string }[], now: number): string | null =>
  slots.map((slot) => slot.start_at).filter((start) => !tooNear(start, now)).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;

/** What the server said of the dates: the line under the time, and the starts a press books (none: it cannot be booked). */
export function whatStands(dates: readonly BookingDate[]): { line: string | null; starts: string[] } {
  const [first] = dates;
  const by = first?.taken_by;
  const name = firstNameOrNull(by?.client_name);
  const lines: Record<string, string> = {
    taken: by && name ? `${name} has ${clockWords(by.start_at)}.` : 'Another session is there.',
    time_off: 'This is your time off.', // a whole day or some hours of it: the server has one word for both
    outside_hours: 'Outside your hours.',
  };
  return { line: lines[first?.state ?? ''] ?? null, starts: dates.filter((date) => !date.skipped && date.state !== 'taken').map((date) => date.start_at) };
}

/** The words of the one button: what it books, or what it waits for. */
export const buttonWords = (client: boolean, start: string | null) => (!client ? 'Pick a client' : start ? `Book ${longWords(start)}` : 'Pick a time');

/** Where a line breaks, "Jan 18" and "9:00 AM" stay whole. */
export const whole = (words: string) => words.replace(/([a-z]) (?=\d)| (?=[AP]M\b)/g, '$1\u00A0');

export const DROPPED = 'The connection dropped. Tap again to see whether it was booked. It is never booked twice.';
export const justTaken = (start: string) => `${clockWords(start)} was just taken. Pick a different time.`;
