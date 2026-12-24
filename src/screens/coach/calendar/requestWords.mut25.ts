/**
 * COACH-REQUESTS-M: what a booking request says to the coach, in plain functions (the owner's words, K5 Style C:
 * K5-S-91, K5-C-11, 16, 47 to 50, 52). Every time is read on the coach's phone clock against a given `now`; `tz` names
 * another zone, for tests. A field the server left out, or one that is no time, leaves out its words: null.
 */
import type { CoachingSession } from '../../../api/schedulingApi';
import { nameOrNull } from '../../../utils/userName';

/** The dot between two facts. A line that has to turn does so before it, so none ends in the dot. */
export const DOT = ' \u00B7\u00A0';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Year, month from 0, day, hour and minute on the clock of a zone. */
function inZone(at: number, tz: string): number[] {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at);
  const read = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return [read('year'), read('month') - 1, read('day'), read('hour'), read('minute')];
}

function clock(at: number, tz?: string) {
  const d = new Date(at);
  const [year, month, date, hour, minute] = tz ? inZone(at, tz) : [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()];
  const day = Date.UTC(year, month, date) / 86_400_000; // calendar days, counted: one of 23 or 25 hours is one day
  const weekday = WEEKDAYS[(day + 4) % 7]; // day 0 was a Thursday
  return { day, weekday, date: `${weekday} ${MONTHS[month]} ${date}`, time: `${hour % 12 || 12}:${String(minute).padStart(2, '0')}\u00A0${hour < 12 ? 'AM' : 'PM'}` };
}

const instant = (iso: string | null | undefined): number | null => {
  const at = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isNaN(at) ? null : at;
};

/** "today", "yesterday", "Thu"; with its date when that weekday could mean two days. */
function dayWord(at: number, now: number, tz?: string): string {
  const that = clock(at, tz);
  const away = that.day - clock(now, tz).day;
  if (away === 0) return 'today';
  if (away === -1) return 'yesterday';
  return Math.abs(away) < 7 ? that.weekday : that.date;
}

/** "Today · 3:30 PM", "Mon Oct 19 · 10:00 AM". */
export function whenLine(iso: string | null | undefined, now: number, tz?: string, today = 'Today'): string | null {
  const at = instant(iso);
  if (at === null) return null;
  const that = clock(at, tz);
  return `${that.day === clock(now, tz).day ? today : that.date}${DOT}${that.time}`;
}

/** The client asks to move a session, and the server still knows the time it had. */
const isMove = (s: CoachingSession) => s.moved_by_role === 'client' && instant(s.moved_from_start_at) !== null;

/** "asks for a check-in call", "asks to move a form review"; a name that is no plain words stands as the coach wrote it. */
export function askedLine(s: CoachingSession): string {
  const kind = nameOfKind(s);
  // Plain words: one capital in front, everything after it small.
  const small = kind.charAt(0).toLowerCase() + kind.slice(1);
  const plain = kind.charAt(0) !== small.charAt(0) && small === kind.toLowerCase();
  const an = /^(hour|(?!onc?e\b|uni[^nm]|us[eu]|eu)[aeiou])/.test(small);
  return `asks ${isMove(s) ? 'to move' : 'for'} ${plain ? `${an ? 'an' : 'a'} ${small}` : kind}`;
}
const nameOfKind = (s: CoachingSession) => s.session_type?.name?.trim() || s.title?.trim() || 'Session';

/** "From Thu Oct 15 · 2:00 PM" on a move. */
export const fromLine = (s: CoachingSession, now: number, tz?: string): string | null => (isMove(s) ? `From ${whenLine(s.moved_from_start_at, now, tz, 'today')}` : null);

/** "Asked yesterday, 2:30 PM": when the client asked for this time, so a client's move counts from the move. */
export function askedAt(s: CoachingSession, now: number, tz?: string): string | null {
  const at = instant((s.moved_by_role === 'client' && s.last_moved_at) || s.created_at);
  return at === null ? null : `Asked ${dayWord(at, now, tz)}, ${clock(at, tz).time}`;
}

/** "30 min · Asked yesterday, 2:30 PM", or the half that is known. */
export function detailLine(s: CoachingSession, now: number, tz?: string): string | null {
  const minutes = Math.round(((instant(s.end_at) ?? NaN) - (instant(s.start_at) ?? NaN)) / 60_000);
  return [minutes > 0 ? `${minutes} min` : null, askedAt(s, now, tz)].filter(Boolean).join(DOT) || null;
}

/** "Answer by today, 2:30 PM". */
export function answerBy(s: CoachingSession, now: number, tz?: string): string | null {
  const at = instant(s.request_expires_at);
  return at === null ? null : `Answer by ${dayWord(at, now, tz)}, ${clock(at, tz).time}`;
}

/** "at 2:30 PM" today, "Thu at 9:00 AM" on another day. */
function atTime(at: number, now: number, tz?: string): string {
  const day = dayWord(at, now, tz);
  return `${day === 'today' ? '' : `${day} `}at ${clock(at, tz).time}`;
}

/** "This request closed at 2:30 PM." once its time to answer has passed: the server refuses an answer from then on. */
export function closedLine(s: CoachingSession, now: number, tz?: string): string | null {
  const at = instant(s.request_expires_at);
  return at === null || at > now ? null : `This request closed ${atTime(at, now, tz)}.`;
}

/** The one request that closes first; null when another page, or a request without its time, could close before it. */
export function firstToClose(requests: readonly CoachingSession[], more: boolean, now: number): CoachingSession | null {
  const open = requests.filter((s) => !closedLine(s, now));
  const times = open.map((s) => instant(s.request_expires_at));
  if (more || times.includes(null)) return null;
  return open.reduce<CoachingSession | null>((first, s) => (first && instant(first.request_expires_at)! <= instant(s.request_expires_at)! ? first : s), null);
}

/** "3 waiting · the first closes at 2:30 PM"; with another page only "50+ waiting"; null when none waits. */
export function requestsLine(requests: readonly CoachingSession[], more: boolean, now: number, tz?: string): string | null {
  const waiting = requests.filter((s) => !closedLine(s, now)).length;
  if (waiting === 0) return null;
  const at = instant(firstToClose(requests, more, now)?.request_expires_at);
  if (at === null) return `${waiting}${more ? '+' : ''} waiting`;
  return `${waiting} waiting${DOT}${waiting > 1 ? 'the first ' : ''}closes ${atTime(at, now, tz)}`;
}

const firstWord = (name: string) => name.split(' ')[0];
const andLetter = (name: string) => name.replace(/^(\S+)(?: .*)? (\S)\S*$/u, '$1 $2.');

/**
 * "Nina"; "Nina O." while another client called Nina asks too, and the whole name when that is no answer either; null
 * when there is no name (an address is none).
 */
export function clientName(s: CoachingSession, requests: readonly CoachingSession[]): string | null {
  const name = nameOrNull(s.client_name);
  if (!name) return null;
  const others = requests.filter((o) => o.client_id !== s.client_id).map((o) => nameOrNull(o.client_name) ?? '');
  const tells = [firstWord, andLetter].find((short) => !others.some((o) => short(o).toLowerCase() === short(name).toLowerCase()));
  return tells ? tells(name) : name;
}
