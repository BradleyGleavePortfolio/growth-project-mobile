/**
 * COACH-HOURS-CHART-M: the sums behind the chart of Your hours (K5 Style C, C_availability). Every number is a minute of
 * the coach's own day, as the server keeps it, so no zone and no clock change moves an hour here.
 */
import type { AvailabilityOverride, AvailabilityWindow } from '../../../api/schedulingApi';

export interface Span { start: number; end: number }
/** Seven days, Monday first; each day's hours in order, none of them touching. */
export type Week = Span[][];
export interface Block { top: number; height: number }

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_MINUTES = 1440;
/** The height of a day's track, at every text size. */
export const TRACK = 96;
const LEAST = 4; // a block is this high at least
const BREAK = 2; // and a break this, which wins
const LEAST_HOURS = 10;

function merged(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const { start, end } of [...spans].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else out.push({ start, end });
  }
  return out;
}

export const weekOf = (windows: readonly AvailabilityWindow[]): Week => DAYS.map((_day, i) =>
  merged(windows.filter((w) => w.day_of_week === (i + 1) % 7).map((w) => ({ start: w.start_minute, end: w.end_minute }))));

/** The whole hours at the top and the end of the chart: ten or more and an even number, so the middle is one too. */
export function scaleOf(week: Week): { from: number; to: number } | null {
  const all = week.flat();
  if (all.length === 0) return null;
  let from = Math.max(0, Math.floor(Math.min(...all.map((s) => s.start)) / 60) - 1);
  let to = Math.min(24, Math.ceil(Math.max(...all.map((s) => s.end)) / 60) + 1);
  for (let atEnd = true; to - from < LEAST_HOURS || (to - from) % 2; atEnd = !atEnd) {
    if (atEnd) to = Math.min(24, to + 1);
    else from = Math.max(0, from - 1);
  }
  return { from, to };
}

/** "8 AM", "8:30 AM", "12 PM"; midnight at either end of a day is "12 AM". */
export function hourLabel(minute: number): string {
  const [hour, rest] = [Math.floor(minute / 60) % 24, minute % 60];
  return `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, '0')}` : ''} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** A day's blocks in its track. */
export function drawDay(hours: Span[], scale: { from: number; to: number }): Block[] {
  const y = (minute: number) => ((minute - scale.from * 60) / ((scale.to - scale.from) * 60)) * TRACK;
  let above = -BREAK; // where the block before ends
  return hours.map((span, i) => {
    const room = i + 1 < hours.length ? y(hours[i + 1].start) - BREAK : TRACK;
    let [top, end] = [y(span.start), Math.min(y(span.end), room)];
    if (end - top < LEAST) end = Math.min(top + LEAST, room);
    if (end - top < LEAST) top = Math.max(end - LEAST, above + BREAK);
    end = Math.max(end, top + 1); // windows of a few minutes side by side, which the phone cannot set
    above = end;
    return { top, height: end - top };
  });
}

export function spokenDay(day: number, hours: Span[]): string {
  const listed = hours.map((s) => `${hourLabel(s.start)} to ${hourLabel(s.end)}`).join(', ').replace(/, (?=[^,]*$)/, ' and ');
  return `${DAYS[day]}: ${listed || 'no hours'}.`;
}

/** The value of the row Time off; null when none is to come. A part of today that is over, and hours added for one day, do not count. */
export function timeOffValue(list: readonly AvailabilityOverride[], today: string, minute: number): string | null {
  const off = list.filter((o) => o.kind !== 'extra').map((o) => ({ date: o.date.slice(0, 10), end: o.end_minute ?? DAY_MINUTES }));
  if (off.some((o) => o.date === today && o.end > minute)) return 'Today';
  const next = off.map((o) => o.date).filter((date) => date > today).sort()[0];
  return next ? `Next: ${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${next}T00:00:00Z`))}` : null;
}

/** The minute of the day in a zone. */
export function minuteInZone(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' }).formatToParts(d);
  const value = (type: 'hour' | 'minute') => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (value('hour') % 24) * 60 + value('minute');
}
