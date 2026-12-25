/**
 * COACH-HOURS-PICK-M: a coach's hours and days between the page and the phone's own wheels and calendar. An hour is a minute
 * of the coach's wall and a day is a date, never a moment: they go to the picker as this phone's own clock and come back by
 * it, so neither the phone's zone nor a change of the clocks moves one.
 */
import type { AvailabilityOverride, CoachingSession } from '../../../api/schedulingApi';
import { calendarDateInZone } from '../../../calendar/calendarTime';
import { hourLabel, minuteInZone, type Span } from './hoursWeek';

const [HOUR, DAY] = [60, 1440];
const MINUTE_MS = 60_000;
const HALF_YEAR = 180; // days; a date further off than this has its year
export const END_FIRST = 'The end time must be after the start time.';

/** 1440, midnight at the end of the day, stands on the wheels as 12 AM of the same day. */
export const toWheels = (minute: number) => new Date(2000, 0, 1, Math.floor(minute / HOUR) % 24, minute % HOUR);
/** Midnight is the start of the day as a start, and the end of it as an end. */
export function fromWheels(date: Date, field: 'start' | 'end'): number {
  const minute = date.getHours() * HOUR + date.getMinutes();
  return field === 'end' && minute === 0 ? DAY : minute;
}
/** Noon: no clock is changed then. toIsoDate (api/programsApi.ts) is the way back. */
export const toCalendar = (date: string) => new Date(`${date}T00:00:00Z`);

export const wrong = ({ start, end }: Span) => end <= start;
/**
 * The hours once their start is moved. `was`: as they stood when the wheels opened, because the wheels pass 5 PM on the way
 * to 5 AM. A start at or after the end takes the end along, with the same length and never past midnight.
 */
export function withStart(was: Span, start: number): Span {
  return { start, end: start < was.end || wrong(was) ? was.end : Math.min(DAY, start + was.end - was.start) };
}
/** What Add window gives: a working day, or an hour one hour after the day's last end while that is over by midnight. */
export function nextWindow(day: readonly Span[]): Span {
  if (day.length === 0) return { start: 9 * HOUR, end: 17 * HOUR };
  const start = Math.max(...day.map((w) => w.end)) + HOUR;
  return start + HOUR <= DAY ? { start, end: start + HOUR } : { start: 9 * HOUR, end: 10 * HOUR };
}

/** "9:00 AM", always with its minutes; midnight at either end of a day is "12:00 AM". */
export const timeWord = (minute: number) => hourLabel(minute).replace(/^(\d+) /, '$1:00 ');
/** "13:00", as the server takes an hour; the end of the day is "24:00". */
export const timeCode = (minute: number) => `${String(Math.floor(minute / HOUR)).padStart(2, '0')}:${String(minute % HOUR).padStart(2, '0')}`;
const at = (date: string) => Date.parse(`${date}T00:00:00Z`);
/** "Wed, Dec 23"; half a year from today "Fri, Dec 24, 2027". */
export function dayWord(date: string, today: string): string {
  const far = Math.abs(at(date) - at(today)) > HALF_YEAR * DAY * MINUTE_MS;
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', ...(far ? { year: 'numeric' } : null) }).format(at(date));
}
type Off = Pick<AvailabilityOverride, 'date' | 'kind' | 'start_minute' | 'end_minute'>;
/** "Fri, Dec 25, full day off", "Fri, Jan 1, off 1:00 PM to 3:00 PM": the same in the list, the question and the answer. */
export function describeOverride({ date, kind, start_minute: start, end_minute: end }: Off, today: string): string {
  const day = dayWord(date.slice(0, 10), today);
  if (start === null && kind !== 'extra') return `${day}, full day off`;
  return `${day}, ${kind === 'extra' ? 'extra hours' : 'off'} ${timeWord(start ?? 0)} to ${timeWord(end ?? DAY)}`;
}

/** What to ask the coach's calendar for: the date with room on both sides, so it holds that day in every zone. */
export const aroundDay = (date: string) => [-14, 36].map((hours) => new Date(at(date) + hours * HOUR * MINUTE_MS).toISOString()) as [string, string];
const STANDS = ['requested', 'scheduled', 'pending_provider'];
/** How many sessions still stand in new time off: those that overlap it on the coach's wall and are not over. */
export function stillStanding(sessions: readonly CoachingSession[], { date, start_minute, end_minute }: Off, tz: string, now: Date): number {
  const wall = (d: Date) => at(calendarDateInZone(d, tz)) / MINUTE_MS + minuteInZone(d, tz);
  const midnight = at(date) / MINUTE_MS;
  return sessions.filter((s) => {
    const [start, end] = [new Date(s.start_at), new Date(s.end_at)];
    return STANDS.includes(s.status) && end > now && wall(start) < midnight + (end_minute ?? DAY) && wall(end) > midnight + (start_minute ?? 0);
  }).length;
}
export function standingWords(count: number, fullDay: boolean): string {
  if (count === 0) return '';
  const one = count === 1;
  // No line turns between the number and its word.
  return ` ${count}\u00A0${one ? 'session still stands' : 'sessions still stand'} ${fullDay ? 'that day' : 'in that time'}. Move or cancel ${one ? 'it' : 'them'} in Calendar.`;
}
