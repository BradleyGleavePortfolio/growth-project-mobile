/**
 * COACH-HOURS-CHART-M: the sums behind the chart of Your hours (K5 Style C, C_availability). Every number is a minute of
 * the coach's own day, as the server keeps it, so no zone and no clock change moves an hour here.
 */
import type { AvailabilityOverride, AvailabilityWindow } from '../../../api/schedulingApi';

export interface Span { start: number; end: number }
/** Seven days, Monday first; each day's hours in order, none of them touching. */
export type Week = Span[][];
export interface Block { top: number; height: number; off: boolean }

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

/** A day's blocks in its track. What time off takes (`cut`) stands in the block's own place, marked `off`. */
export function drawDay(hours: Span[], cut: Span[], scale: { from: number; to: number }): Block[] {
  const y = (minute: number) => ((minute - scale.from * 60) / ((scale.to - scale.from) * 60)) * TRACK;
  let above = -BREAK; // where the block before ends
  return hours.flatMap((span, i) => {
    const room = i + 1 < hours.length ? y(hours[i + 1].start) - BREAK : TRACK;
    let [top, end] = [y(span.start), Math.min(y(span.end), room)];
    if (end - top < LEAST) end = Math.min(top + LEAST, room);
    if (end - top < LEAST) top = Math.max(end - LEAST, above + BREAK);
    end = Math.max(end, top + 1); // windows of a few minutes side by side, which the phone cannot set
    above = end;
    const at = (minute: number) => top + ((minute - span.start) / (span.end - span.start)) * (end - top);
    const inside = cut.filter((c) => c.start < span.end && c.end > span.start);
    const edges = [...new Set([span.start, ...inside.flatMap((c) => [c.start, c.end]), span.end])];
    return edges.slice(1).map((to, n) => ({ top: at(edges[n]), height: at(to) - at(edges[n]), off: inside.some((c) => c.start === edges[n]) }));
  });
}

/** The day `days` after a YYYY-MM-DD, as one. */
export function dateAfter(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Hours that were added for one day take nothing away. */
const takenOn = (list: readonly AvailabilityOverride[], date: string): Span[] => merged(list
  .filter((o) => o.kind !== 'extra' && o.date.slice(0, 10) === date)
  .map((o) => (o.start_minute === null ? { start: 0, end: DAY_MINUTES } : { start: o.start_minute, end: o.end_minute ?? DAY_MINUTES })));

/** The hours that time off takes from `today` (YYYY-MM-DD in the coach's zone) to Sunday, day by day. */
export function cutThisWeek(week: Week, list: readonly AvailabilityOverride[], today: string): Week {
  const now = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  return week.map((hours, i) => (i < now ? [] : takenOn(list, dateAfter(today, i - now)).flatMap((off) => hours
    .map((h) => ({ start: Math.max(h.start, off.start), end: Math.min(h.end, off.end) })).filter((c) => c.start < c.end))));
}

const listed = (spans: Span[]) => spans.map((s) => `${hourLabel(s.start)} to ${hourLabel(s.end)}`).join(', ').replace(/, (?=[^,]*$)/, ' and ');
const minutes = (spans: Span[]) => spans.reduce((sum, s) => sum + s.end - s.start, 0);

export function spokenDay(day: number, hours: Span[], cut: Span[]): string {
  if (hours.length === 0) return `${DAYS[day]}: no hours.`;
  const off = cut.length === 0 ? '' : ` Off this week ${minutes(cut) === minutes(hours) ? 'all day' : listed(cut)}.`;
  return `${DAYS[day]}: ${listed(hours)}.${off}`;
}

/** "Off this week: Thu · Fri 1 PM to 5 PM", or null when nothing is taken. A line never turns between a number and its AM or PM. */
export function offLine(week: Week, cut: Week): string | null {
  const days = cut.flatMap((off, i) => (off.length === 0 ? [] : [`${DAYS[i].slice(0, 3)}${minutes(off) === minutes(week[i]) ? '' : ` ${listed(off)}`}`]));
  return days.length ? `Off this week: ${days.join(' \u00B7 ')}`.replace(/ (?=[AP]M)/g, '\u00A0') : null;
}

/** The value of the row Time off; null when none is to come. A part of today that is over does not count. */
export function timeOffValue(list: readonly AvailabilityOverride[], today: string, minute: number): string | null {
  if (takenOn(list, today).some((off) => off.end > minute)) return 'Today';
  const next = list.filter((o) => o.kind !== 'extra').map((o) => o.date.slice(0, 10)).filter((date) => date > today).sort()[0];
  return next ? `Next: ${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${next}T00:00:00Z`))}` : null;
}

/** The minute of the day in a zone. */
export function minuteInZone(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' }).formatToParts(d);
  const value = (type: 'hour' | 'minute') => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (value('hour') % 24) * 60 + value('minute');
}
