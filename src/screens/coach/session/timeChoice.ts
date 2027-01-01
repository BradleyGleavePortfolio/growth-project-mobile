/**
 * TIME-PICKERS-M: the days, the times and the words of an open time a coach picks. All in the phone's own zone: a coach on
 * the road reads the phone's clock, and the hour that comes twice in the night the clocks go back carries the zone's name.
 */
import { resolveClientTimezone } from '../../../api/schedulingApi';
import { calendarDateInZone, dayInWords, formatTime, zoneAbbrev, zonesDiffer, type SlotDay } from '../../../calendar/calendarTime';
import { layout, spacing } from '../../../theme/tokens';

const MINUTE = 60_000;
/** The server takes no start closer than this from a coach (scheduling-session-lifecycle.service.ts). */
const NEAR = 5 * MINUTE;
export const FIRST_TIMES = 9; // so many times of a day stand on the page at first
const AROUND = 2 * (layout.gutter + spacing.lg); // around the times: the page's margin and the inside of its white card
const [TIME_WIDTH, CHIP_EDGE] = [67, 6]; // the widest time at 14 points, "10:00 AM", and the edge of its chip

const at = (d: Date, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', how).format(d);
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const lastDay = (today: Date) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + 364); // the server takes a start up to 365 days ahead
export const sameMoment = (a: string, b: string | null | undefined) => !!b && Date.parse(a) === Date.parse(b);
export const dayKey = (start: string | Date) => calendarDateInZone(new Date(start), resolveClientTimezone());
const noon = (key: string) => new Date(`${key}T12:00:00`); // of a day: no clock is changed then
const daysFrom = (now: Date, key: string) => Math.round((noon(key).getTime() - noon(dayKey(now)).getTime()) / (24 * 60 * MINUTE));

/** "10:00 AM"; in the night the clocks go back "1:30 AM EDT" and "1:30 AM EST". */
export function clockWords(start: string | Date, zone = resolveClientTimezone()): string {
  const d = new Date(start);
  const clock = formatTime(d, zone);
  const twice = [-60, 60].some((n) => formatTime(new Date(d.getTime() + n * MINUTE), zone) === clock);
  return `${clock}${twice ? ` ${zoneAbbrev(d, zone)}` : ''}`.replace(/\u202F/g, ' ');
}

/** "Today", "Tomorrow", "Fri 15". */
export function dayWords(key: string, now: Date): string {
  return ['Today', 'Tomorrow'][daysFrom(now, key)] ?? `${at(noon(key), { weekday: 'short' })} ${noon(key).getDate()}`;
}
/** What a screen reader says of a day: "Tomorrow, Thursday, January 14". */
export function dayAloud(key: string, now: Date): string {
  return (['Today, ', 'Tomorrow, '][daysFrom(now, key)] ?? '') + at(noon(key), { weekday: 'long', month: 'long', day: 'numeric' });
}
const dateWords = (d: Date) => at(d, { weekday: 'short', month: 'short', day: 'numeric' });
/** "Mon, Jan 18, 10:00 AM". */
export const longWords = (start: string | Date) => `${dateWords(new Date(start))}, ${clockWords(start)}`;

/** One moment in the words of a button or a line: "Tue 10:00 AM" up to six days ahead, "Mon, Jan 18, 10:00 AM" beyond. */
export function momentWords(start: string | Date, now: Date = new Date()): string {
  const ahead = daysFrom(now, dayKey(start));
  return ahead >= 0 && ahead <= 6 ? `${at(new Date(start), { weekday: 'short' })} ${clockWords(start)}` : longWords(start);
}

/** The start of a sentence about it: "Friday 1:00 PM" up to six days ahead, "Friday, October 23, 1:00 PM" beyond. */
export function dayAndClock(start: string, now: Date): string {
  const { day, near } = dayInWords(start, now);
  return `${day}${near ? '' : ','} ${clockWords(start)}`;
}

/** "12:00 PM for Jordan", "Sat 1:00 AM for Jordan" when the client has another day; null when both clocks say the same. */
export function clientWords(start: string, zone: string | null | undefined, name?: string): string | null {
  const [d, mine] = [new Date(start), resolveClientTimezone()];
  try {
    if (!zone || !zonesDiffer(d, zone, mine)) return null;
    const day = calendarDateInZone(d, zone) === calendarDateInZone(d, mine) ? '' : `${at(d, { weekday: 'short', timeZone: zone })} `;
    return `${day}${clockWords(d, zone)} for ${name?.trim() || 'your client'}`;
  } catch {
    return null; // a zone this phone does not know: no line rather than a wrong one
  }
}

/** The sentence for a list with nothing in it. `later`: the first day it was asked from, when that is not today. */
export const noneWords = (later?: Date) => (later ? `No open times in the 14 days from ${dateWords(later)}.` : 'No open times in the next 14 days.');
export const tooNear = (start: string | Date, now: number) => new Date(start).getTime() - now < NEAR;

/** Where the wheels stand at first: the start given, else the next full hour; never too near, in steps of five minutes. */
export function wheelsAt(start: string | undefined, now: number): Date {
  const soonest = now + NEAR;
  const wish = start ? Date.parse(start) : new Date(soonest).setMinutes(60, 0, 0);
  return new Date(Math.ceil(Math.max(wish, soonest) / NEAR) * NEAR);
}
/**
 * Where "Pick any other time" starts: at the chosen time, else at a refused one whose day is not in the row (`wish`); on the open
 * day when there is neither, or once another day was tapped. Without a list `day` is the first day the page gave, if it gave one.
 */
export const startFrom = (wish: string | null, tapped: boolean, day: string, open: string[]): string | undefined =>
  wish && (!tapped || dayKey(wish) === day) ? wish : open[0] ?? (day ? noon(day).toISOString() : undefined);
/** The clock of `time` on the day of `day`. The wheels turn within one day, so their own moment is kept when the day is the same. */
export const joined = (day: Date, time: Date) =>
  dayKey(day) === dayKey(time) ? time : new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.getHours(), time.getMinutes());

/** Three times side by side, two with large text, then one. */
export function columnsFor(width: number, fontScale: number): number {
  const fits = (n: number) => (width - AROUND - (n - 1) * spacing.sm) / n >= TIME_WIDTH * fontScale + CHIP_EDGE;
  return [3, 2].find(fits) ?? 1;
}

/** What stays from one read to the next: the day that is open, and the place of a chosen or refused time that was once listed. */
export interface Held { asked: string; day: string; value: string | null; listed: string[] }
export function holdOn(held: Held, days: SlotDay[], asked: string, value: string | null, taken?: string): Held {
  const again = held.asked === asked;
  const inList = (start: string) => days.some((d) => d.slots.some((s) => sameMoment(s.start_at, start)));
  const listed = [...new Set([value, taken])].filter((s): s is string => !!s && (inList(s) || (again && held.listed.includes(s))));
  const dayOf = (s?: string | null) => (s && (listed.includes(s) || days.some((d) => d.key === dayKey(s))) ? dayKey(s) : ''); // also of a start the list does not have
  const kept = (again || days.some((d) => d.key === held.day)) && held.day;
  const day = (value !== held.value && dayOf(value)) || kept || dayOf(value) || dayOf(taken) || days[0]?.key || '';
  const same = again && day === held.day && value === held.value && listed.join() === held.listed.join();
  return same ? held : { asked, day, value, listed };
}
