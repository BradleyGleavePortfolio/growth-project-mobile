/**
 * calendarTime — S-SCHED display helpers for the client Calendar.
 *
 * Times are always shown in the client's own (device) time zone. When the
 * coach works in a different zone, a short "coach time" label is added so
 * nobody books the wrong hour. All formatting goes through Intl with an
 * explicit timeZone, so DST is handled by the platform tables, not by
 * offset arithmetic here.
 */
import { resolveClientTimezone, type CoachingSession } from '../api/schedulingApi';
import { nameOrNull } from '../utils/userName';

export interface Slot {
  start_at: string;
  end_at: string;
}

export interface SlotDay {
  /** YYYY-MM-DD in the client zone. */
  key: string;
  /** e.g. "Monday, October 5". */
  label: string;
  slots: Slot[];
}

export function calendarDateInZone(d: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

export function formatDayLabel(d: Date, tz: string = resolveClientTimezone()): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(d);
}

export function formatTime(d: Date, tz: string = resolveClientTimezone()): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

/**
 * The zone's name, read behind the date it stands with ("10/5/2026, GMT+1"). Not from formatToParts: on an iPhone that cuts
 * at every sign that is no letter or number, and leaves "GMT" of "GMT+1" and "Pacific" of "Pacific Standard Time".
 */
const zoneName = (d: Date, tz: string, timeZoneName: 'short' | 'long'): string =>
  new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName }).format(d).replace(/^[\d/]+,?\s*/, '');

/** Short zone name at that instant, e.g. "PDT" or "GMT+1". */
export function zoneAbbrev(d: Date, tz: string): string {
  return zoneName(d, tz, 'short') || tz;
}

/** The word people use for a zone, the same in winter and in summer: "Eastern", "Central European"; else its short name. */
export function zoneWord(d: Date, tz: string): string {
  const long = zoneName(d, tz, 'long');
  const word = long.replace(/ (Standard|Daylight|Summer) Time$/, '');
  return word === long ? zoneAbbrev(d, tz) : word;
}

/** True when the two zones show a different wall clock at instant `d`; false for a zone this phone has no clock for (Intl throws on it). */
export function zonesDiffer(d: Date, a: string, b: string): boolean {
  if (a === b) return false;
  try {
    return formatTime(d, a) !== formatTime(d, b) || calendarDateInZone(d, a) !== calendarDateInZone(d, b);
  } catch {
    return false;
  }
}

/** Whose clock a coach's page shows: "In your time, Eastern (New York)"; on a phone in another zone that would be false. */
export function zoneLine(now: Date, tz: string): string {
  const place = tz.startsWith('Etc/') ? '' : tz.split('/').slice(1).pop()?.replace(/_/g, ' ');
  const word = `${zoneWord(now, tz)}${place ? ` (${place})` : ''}`;
  return zonesDiffer(now, tz, resolveClientTimezone()) ? `Coach calendar time zone: ${word}.` : `In your time, ${word}`;
}

/** "Monday, October 5 at 9:00 AM" in the client zone. */
export function formatWhen(iso: string, tz: string = resolveClientTimezone()): string {
  const d = new Date(iso);
  return `${formatDayLabel(d, tz)} at ${formatTime(d, tz)}`;
}

/** "9:00 AM to 9:30 AM". */
export function formatRange(startIso: string, endIso: string, tz: string = resolveClientTimezone()): string {
  return `${formatTime(new Date(startIso), tz)} to ${formatTime(new Date(endIso), tz)}`;
}

function clockParts(d: Date, tz: string | undefined): { clock: string; period: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(d);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return { clock: `${value('hour')}:${value('minute')}`, period: value('dayPeriod').toUpperCase() };
}

/**
 * Compact session line for lists: "Wed, Oct 7 · 9:00–9:30 AM", or
 * "Wed, Oct 7 · 11:30 AM–12:15 PM" when the session crosses noon. Built from
 * parts so the output does not depend on the platform's spacing characters.
 * No zone means the device zone (the coach inbox reads in the coach's clock).
 */
export function formatSessionSpan(startIso: string, endIso: string, tz?: string): string {
  const s = new Date(startIso);
  const e = new Date(endIso);
  const dayParts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).formatToParts(s);
  const dv = (type: Intl.DateTimeFormatPartTypes) => dayParts.find((p) => p.type === type)?.value ?? '';
  const day = `${dv('weekday')}, ${dv('month')} ${dv('day')}`;
  const a = clockParts(s, tz);
  const b = clockParts(e, tz);
  const start = a.period === b.period ? a.clock : `${a.clock} ${a.period}`;
  return `${day} · ${start}–${b.clock} ${b.period}`;
}

/** "1:00 to 1:30 PM", "11:30 AM to 12:15 PM" over noon: COACH-SESSION-C-M, the coach's page of one session. */
export function sessionHours(startIso: string, endIso: string, tz?: string): string {
  const [a, b] = [startIso, endIso].map((iso) => clockParts(new Date(iso), tz));
  return `${a.clock}${a.period === b.period ? '' : `\u00A0${a.period}`} to ${b.clock}\u00A0${b.period}`;
}

/** "Friday" for today and the six days after it (`near`: a weekday alone says which), else "Friday, October 23". */
export function dayInWords(iso: string, now: Date, tz: string = resolveClientTimezone()): { day: string; near: boolean } {
  const noon = (d: Date) => Date.parse(`${calendarDateInZone(d, tz)}T12:00:00Z`);
  const ahead = (noon(new Date(iso)) - noon(now)) / 86_400_000;
  const near = ahead >= 0 && ahead <= 6;
  const label = formatDayLabel(new Date(iso), tz);
  return { day: near ? label.split(',')[0] : label, near };
}

/**
 * What the server writes to a client whose session the coach cancels, letter by letter (emitCancelled in its
 * booking.emitter.ts), in the client's zone. Null without a zone this phone can write in, and for a name that is an address.
 */
export function cancelledNotice(s: Pick<CoachingSession, 'coach_name' | 'session_type' | 'start_at'>, clientTz: string | null | undefined): string | null {
  if (!clientTz || (s.coach_name && !nameOrNull(s.coach_name))) return null;
  try {
    const when = new Intl.DateTimeFormat('en-US', {
      timeZone: clientTz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }).format(new Date(s.start_at)).replace(/\u202F/g, ' ');
    const what = s.session_type?.name?.trim().slice(0, 60) || 'session';
    return `${s.coach_name?.slice(0, 32) || 'Someone'} cancelled the ${what} on ${when}. You can book a new time in Calendar.`.slice(0, 160);
  } catch {
    return null;
  }
}

/**
 * "10:00 AM PDT coach time" when the coach zone shows a different clock,
 * otherwise null.
 */
export function coachTimeLabel(
  iso: string,
  coachTz: string | null | undefined,
  clientTz: string = resolveClientTimezone(),
): string | null {
  if (!coachTz) return null;
  const d = new Date(iso);
  if (!zonesDiffer(d, coachTz, clientTz)) return null;
  return `${formatTime(d, coachTz)} ${zoneAbbrev(d, coachTz)} coach time`;
}

/** Group slots by client-local day, preserving order. */
export function groupSlotsByDay(slots: Slot[], tz: string = resolveClientTimezone()): SlotDay[] {
  const out: SlotDay[] = [];
  const byKey = new Map<string, SlotDay>();
  const sorted = [...slots].sort((a, b) => a.start_at.localeCompare(b.start_at));
  for (const s of sorted) {
    const d = new Date(s.start_at);
    const key = calendarDateInZone(d, tz);
    let day = byKey.get(key);
    if (!day) {
      day = { key, label: formatDayLabel(d, tz), slots: [] };
      byKey.set(key, day);
      out.push(day);
    }
    day.slots.push(s);
  }
  return out;
}

/** Current time rounded down to the minute (stable query key). */
export function nowToMinuteIso(now: number = Date.now()): string {
  return new Date(Math.floor(now / 60000) * 60000).toISOString();
}
