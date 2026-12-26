/**
 * COACH-MONTH-M: the facts and the words of the coach's month (sheet 42), as plain functions. As in calendarWeek.ts every
 * day is the phone's own, counted with the calendar, and what depends on now is worked out from the `now` that is given.
 */
import type { CoachMonth, CoachingSession } from '../../../api/schedulingApi';
import { calendarDateInZone } from '../../../calendar/calendarTime';
import type { TimelineMark } from './CalendarTimeline';
import { clock, dayAt, dayName, holds, place, sameDay, shortDay, spoken, todayWords, weekWords, type Placed } from './calendarWeek';
import { DOT } from './requestWords';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Months either way of today's that a coach can turn to. */
export const FURTHEST = 12;

/** The first day of the month `months` after the one `d` lies in. */
export const monthAt = (d: Date, months = 0) => new Date(d.getFullYear(), d.getMonth() + months, 1);
/** How many months `b` lies after `a`. */
export const monthsFrom = (a: Date, b: Date) => (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
/** "January", in another year "January 2028", on one line. */
export const monthName = (first: Date, now: Date) => `${MONTHS[first.getMonth()]}${first.getFullYear() === now.getFullYear() ? '' : `\u00A0${first.getFullYear()}`}`;
/** "Thursday, January 14". */
export const longDay = (d: Date) => `${dayName(d)}, ${MONTHS[d.getMonth()]}\u00A0${d.getDate()}`;

/** The whole weeks from Monday that cover a month: four to six rows of seven days. */
export function gridOf(first: Date): Date[] {
  const before = (first.getDay() + 6) % 7;
  const weeks = Math.ceil((before + dayAt(monthAt(first, 1), -1).getDate()) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => dayAt(first, i - before));
}

export interface MonthDay {
  date: Date;
  /** A day of the month itself, not of its neighbour in the same week. */
  own: boolean;
  /** What begins on it, in order; and how many of them are sessions and how many requests. */
  list: Placed[];
  sessions: number;
  requests: number;
  off: { note: string | null } | null;
}
/** Every day of the grid with what the answer holds for it; without an answer the days alone. */
export function monthDays(answer: CoachMonth | undefined, first: Date, now: Date): MonthDay[] {
  // The smaller rows have all that place, names and words read. A session moved on this phone stands among them whole until the next read:
  // with `title`, and with where it was moved from, which the server's month never says.
  const rows = (answer?.sessions ?? []).map((s) => ({ ...s, title: s.name ?? (s as Partial<CoachingSession>).title, moved_from_start_at: null }) as unknown as CoachingSession);
  const on = new Map<number, Placed[]>();
  for (const p of place(rows, now)) on.set(+dayAt(p.start), [...(on.get(+dayAt(p.start)) ?? []), p]);
  const off = new Map((answer?.days_off ?? []).map((d) => [d.date, { note: d.note?.trim() || null }]));
  return gridOf(first).map((date) => {
    const list = on.get(+date) ?? [];
    const requests = list.filter((p) => p.is === 'request').length;
    // A day off is named in the zone of the coach's hours: it is the day here that has its noon in it, as on the tab Day.
    const there = off.size ? calendarDateInZone(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12), answer!.timezone) : '';
    return { date, own: date.getMonth() === first.getMonth(), list, requests, sessions: list.length - requests, off: off.get(there) ?? null };
  });
}
/** "79 sessions \u00B7 2 requests" of the month's own days. */
export const monthLine = (days: MonthDay[]) => holds(days.flatMap((d) => (d.own ? d.list : []))) || 'No sessions';
/** The day a month opens on: its first with a session, else the 1st. */
export function firstDay(days: MonthDay[]): Date {
  const own = days.filter((d) => d.own);
  return (own.find((d) => d.sessions) ?? own[0]).date;
}

/** "Thursday, January 14, 6 sessions, 1 request": as much as the grid shows of it. `known`: whether the month has been read. */
export function dayWords(d: MonthDay, now: Date, known: boolean): string {
  const held = known && d.own;
  return spoken(longDay(d.date), sameDay(d.date, now) ? 'today' : null, held ? holds(d.list) || (d.off ? null : 'no sessions') : null, held && d.off ? 'day off' : null);
}
/** "Thu 14 \u00B7 7 sessions, 1 request", "Fri 22 \u00B7 Day off". */
export function dayRow(d: MonthDay): string {
  const held = spoken(holds(d.list), d.off ? 'day off' : null) || 'no sessions';
  return `${shortDay(d.date)} ${d.date.getDate()}${DOT}${held[0].toUpperCase()}${held.slice(1)}`;
}
export const offWords = (off: { note: string | null }) => (off.note ? `Day off${DOT}${off.note}` : 'Day off');

/** A row of the chosen day: a second line only when there is something to know. */
export function rowWords(p: Placed, name: string, now: Date): { title: string; line: string | null; label: string; mark: TimelineMark } {
  const { title, line } = ['coming', 'now', 'request'].includes(p.is) ? weekWords(p, name, now) : todayWords(p, name, false, now);
  const mark = p.is === 'request' || p.is === 'missed' ? p.is : p.is === 'now' ? 'next' : p.is === 'coming' ? 'later' : 'check';
  return { title, line, label: spoken(clock(p.start), title, line), mark };
}
