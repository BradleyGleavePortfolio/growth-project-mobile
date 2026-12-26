/**
 * COACH-WEEK-M: the facts and the words of the coach's week (K5 Style C, C_week), as plain functions. Every day and time
 * is the phone's own clock, and days are counted with the calendar, never as 24 hours: a week in which the clocks change
 * has 167 or 169. Nothing that depends on now is kept; it is worked out from the `now` that is given.
 */
import { resolveCallLink, type CoachingSession } from '../../../api/schedulingApi';
import type { DayState, SegmentState } from '../../../ui/charts/StyleCMarks';
import { firstNameOrNull, nameOrNull } from '../../../utils/userName';
import { DOT, askedLine, firstToClose } from './requestWords';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The start of the day `days` after the one `d` lies on. */
export const dayAt = (d: Date, days = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
export const mondayOf = (d: Date) => dayAt(d, -((d.getDay() + 6) % 7));
export const sameDay = (a: Date, b: Date) => +dayAt(a) === +dayAt(b);
const bareClock = (d: Date) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
/** "2:30 PM" that never breaks in two. */
export const clock = (d: Date) => `${bareClock(d)}\u00A0${d.getHours() < 12 ? 'AM' : 'PM'}`;
export const dayName = (d: Date) => DAYS[d.getDay()];
export const shortDay = (d: Date) => dayName(d).slice(0, 3);
export const dated = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
/** "Oct 12 to 18", "Oct 26 to Nov 1". */
export function weekRange(monday: Date): string {
  const sunday = dayAt(monday, 6);
  return `${dated(monday)} to ${sunday.getMonth() === monday.getMonth() ? sunday.getDate() : dated(sunday)}`;
}
/** "9:12 AM", and "Tue, 9:12 AM" on another day than today. */
export const clockOn = (d: Date, now: Date) => (sameDay(d, now) ? clock(d) : `${shortDay(d)}, ${clock(d)}`);
/** Why no client can book yet, and the way to the missing part: said by the page Hours and by the first Calendar. */
export const NOT_BOOKABLE = {
  title: 'Clients can\u2019t book you yet.', hours: 'Set the hours you take sessions. Your clients see open times inside them, in their own time.',
  setHours: 'Set your hours', addTypes: 'Add what clients can book',
} as const;
/** "10 sessions", never apart. */
export const count = (n: number, one: string) => `${n}\u00A0${one}${n === 1 ? '' : 's'}`;

/** How a session stands: `mark` has ended without an answer, `now` is under way. */
export type Standing = 'request' | 'done' | 'missed' | 'mark' | 'now' | 'coming';
export interface Placed { s: CoachingSession; start: Date; end: Date; is: Standing }

function standing(s: CoachingSession, start: Date, end: Date, now: Date): Standing | null {
  if (s.status === 'requested') return s.request_expires_at && +new Date(s.request_expires_at) <= +now ? null : 'request';
  if (s.status === 'completed') return 'done';
  if (s.status === 'no_show') return 'missed';
  // pending_provider is a confirmed session. A status this app does not know is left out.
  if (s.status !== 'scheduled' && s.status !== 'pending_provider') return null;
  return end <= now ? 'mark' : start <= now ? 'now' : 'coming';
}
export const byStart = (a: Placed, b: Placed) => +a.start - +b.start;
/** What of an answer this page shows, in order of start: no closed request, no unknown status, no time that cannot be read. */
export function place(sessions: readonly CoachingSession[], now: Date): Placed[] {
  return sessions.flatMap((s) => {
    const [start, end] = [new Date(s.start_at), new Date(s.end_at)];
    const is = +start && +end ? standing(s, start, end, now) : null;
    return is ? [{ s, start, end, is }] : [];
  }).sort(byStart);
}
/** A session belongs to the day it starts on: one that began before Monday is not of this week. */
export const ofWeek = (list: Placed[], monday: Date) => list.filter((p) => p.start >= monday && p.start < dayAt(monday, 7));
/** Today's timeline: what starts today, and first the one that began before midnight and is still under way. */
export const ofToday = (list: Placed[], now: Date) => list.filter((p) => sameDay(p.start, now) || (p.is === 'now' && p.start < dayAt(now)));

/** The same words for a screen reader: commas for the dots. */
export const spoken = (...words: (string | null)[]) => words.filter(Boolean).join(', ').replace(/ ?\u00B7\u00A0/g, ', ').replace(/\u00A0/g, ' ');
export interface Numbers { all: number; done: number; mark: number; missed: number; come: number }
/** Requests are never sessions. */
export function numbersOf(list: Placed[]): Numbers {
  const of = (...kinds: Standing[]) => list.filter((p) => kinds.includes(p.is)).length;
  const n = { done: of('done'), mark: of('mark'), missed: of('missed'), come: of('now', 'coming') };
  return { all: n.done + n.mark + n.missed + n.come, ...n };
}
const parts = (n: Numbers) => ([[n.done, 'done'], [n.mark, 'to mark done'], [n.missed, 'missed'], [n.come, 'to come']] as const)
  .flatMap(([many, words]) => (many ? [`${many}\u00A0${words}`] : [])); // "1 missed" never breaks in two
/** "3 done \u00B7 1 to mark done \u00B7 1 missed", only what is not zero. */
export const numbersLine = (n: Numbers) => parts({ ...n, come: 0 }).join(DOT);
export const ringLabel = (n: Numbers, week: string) => spoken(`${week}: ${count(n.all, 'session')}`, ...parts(n));

/** Every part gives 10 degrees to its gap, so 36 parts would be nothing but gaps: above 18 sessions the ring shows shares. */
const MOST_PARTS = 18;
export function ringParts(n: Numbers): SegmentState[] {
  let many = [n.done, n.mark, n.missed, n.come];
  if (n.all > MOST_PARTS) {
    many = many.map((m) => m && Math.max(1, Math.round((m * MOST_PARTS) / n.all)));
    // The largest share takes what the rounding left over.
    many[many.indexOf(Math.max(...many))] += MOST_PARTS - many.reduce((sum, m) => sum + m, 0);
  }
  return many.flatMap((m, i) => Array<SegmentState>(m).fill(i < 2 ? 'done' : i === 2 ? 'missed' : 'planned'));
}

/** "3 sessions \u00B7 1 request", only what is not zero. */
export function holds(list: Placed[]): string {
  const requests = list.filter((p) => p.is === 'request').length;
  return ([[list.length - requests, 'session'], [requests, 'request']] as const)
    .flatMap(([n, word]) => (n ? [count(n, word)] : [])).join(DOT);
}
export interface CalendarDay { date: Date; state: DayState; label: string }
/** Monday to Sunday as the strip draws and reads them. Before a week is read (null) only today is marked. */
export function weekDays(list: Placed[] | null, monday: Date, now: Date): CalendarDay[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const date = dayAt(monday, i);
    const here = (list ?? []).filter((p) => sameDay(p.start, date));
    const answered = here.filter((p) => p.is === 'done' || p.is === 'missed');
    const state: DayState = sameDay(date, now) ? 'today' : !here.length ? 'rest'
      : date > now || answered.length < here.length ? 'planned' : answered.some((p) => p.is === 'done') ? 'done' : 'missed';
    const day = `${shortDay(date)} ${date.getDate()}`;
    return { date, state, label: list ? `${day}: ${spoken(holds(here)) || 'no sessions'}` : day };
  });
}

/** Who each session is with: the first name, with the last name's first letter when two clients of the list share it. */
export function namesOf(list: Placed[]): (s: CoachingSession) => string {
  const who = new Map<string, Set<string>>();
  for (const { s } of list) {
    const first = firstNameOrNull(s.client_name);
    if (first) who.set(first, (who.get(first) ?? new Set()).add(s.client_id ?? s.id));
  }
  return (s) => {
    const words = nameOrNull(s.client_name)?.split(' ');
    if (!words) return 'Your client';
    const shared = words.length > 1 && (who.get(words[0])?.size ?? 0) > 1;
    return shared ? `${words[0]} ${Array.from(words[words.length - 1])[0].toUpperCase()}.` : words[0];
  };
}
const kindOf = (s: CoachingSession) => s.session_type?.name || s.title;

/** In agendaLine's order (CoachBookingInboxScreen.tsx). */
function linkWords(s: CoachingSession): string {
  const link = resolveCallLink(s.video_url);
  if (s.meeting_link_status === 'pending' || s.status === 'pending_provider' || (s.meeting_link_status === undefined && !link)) return 'no call link yet';
  return link?.kind === 'phone' ? 'phone call' : 'call link ready';
}
/** "Moved by you from Thu"; from more than six days away with its date. */
function movedWords(s: CoachingSession, name: string, now: Date): string | null {
  const from = new Date(s.moved_from_start_at ?? NaN);
  if (!+from || (s.moved_by_role !== 'coach' && s.moved_by_role !== 'client')) return null;
  const far = dayAt(from) < dayAt(now, -6) || dayAt(from) > dayAt(now, 6);
  return `Moved by ${s.moved_by_role === 'coach' ? 'you' : name} from ${shortDay(from)}${far ? `, ${dated(from)}` : ''}`;
}

export interface RowWords { title: string; line: string | null; label: string }
/** "Ana \u00B7 Check-in call", "Nina asks for a check-in call", "Elena asks to move a form review here". */
function pair({ s, is }: Placed, name: string): string {
  if (is !== 'request') return `${name}${DOT}${kindOf(s)}`;
  const asks = askedLine(s);
  return `${name} ${asks}${asks.startsWith('asks to move') ? ' here' : ''}`;
}

/** A row of today. The first one still to come (`next`) says in how many minutes it begins, up to an hour ahead. `moved`: a line of its own over `line`. */
export function todayWords(p: Placed, name: string, next: boolean, now: Date): RowWords & { moved: string | null } {
  const { s, start, end, is } = p;
  const away = Math.ceil((+start - +now) / 60_000);
  const soon = next && away < 60;
  const by = new Date(s.request_expires_at ?? NaN);
  const link = `${DOT}${linkWords(s)}`;
  const moved = is === 'coming' || is === 'now' ? movedWords(s, name, now) : null;
  const line = is === 'request' ? (+by ? `Answer by ${clockOn(by, now)}` : null)
    : is === 'done' ? 'Done' : is === 'missed' ? 'Missed' : is === 'mark' ? `Ended ${bareClock(end)}`
      : is === 'now' ? `Until ${bareClock(end)}${link}` : `${soon ? `In ${away}` : Math.round((+end - +start) / 60_000)} min${link}`;
  const label = next ? spoken(`Up next, ${kindOf(s)} with ${name}`, clock(start), moved, soon ? `in ${count(away, 'minute')}${link}` : line)
    : is === 'request' ? spoken(clock(start), pair(p, name), line) : spoken(clock(start), name, kindOf(s), moved, line);
  return { title: pair(p, name), line, label, moved };
}
/** A row of another day: a second line only when there is something to know. */
export function weekWords(p: Placed, name: string, now: Date): RowWords {
  const coming = p.is === 'coming' || p.is === 'now';
  const link = coming && linkWords(p.s) === 'no call link yet' ? 'no call link yet' : null;
  const line = p.is === 'request' ? '' : [movedWords(p.s, name, now), link].filter(Boolean).join(DOT);
  const title = pair(p, name);
  return { title, line: line ? line[0].toUpperCase() + line.slice(1) : null,
    label: spoken(`${shortDay(p.start)} ${p.start.getDate()}`, clock(p.start), title, line, p.is === 'done' ? 'Done' : p.is === 'missed' ? 'Missed' : null) };
}

/** The pale card: how many wait, and whose closes first, where that can be known. */
export function waitingWords(requests: Placed[], more: boolean, name: (s: CoachingSession) => string, now: Date): [string, string | null] {
  const lead = `${requests.length}${more ? '+' : ''} request${requests.length === 1 && !more ? '' : 's'} waiting.`;
  const first = firstToClose(requests.map((p) => p.s), more, +now);
  if (!first?.request_expires_at) return [lead, null];
  const by = new Date(first.request_expires_at);
  return [lead, `${name(first)}\u2019s closes ${sameDay(by, now) ? '' : `${shortDay(by)} `}at ${clock(by)}.`];
}
