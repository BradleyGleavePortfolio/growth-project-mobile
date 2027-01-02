/**
 * UX-COACHLOOKUP-124 — pure helpers for the coach's Clients list.
 *
 * GET /coach/clients rows carry an optional `activity` block (latest logged
 * day and check-ins waiting for review). A current client's logs always reach
 * their coach (owner #SHARE-SIMPLE, backend #1061). Older servers send no
 * block: every helper here treats that as "unknown" and falls back to the
 * join date.
 */
import type { User } from '../../types';
import type { FirstWeek } from './newClients';

export interface ClientActivity {
  /** YYYY-MM-DD, latest day the client logged anything; null when none. */
  lastActiveOn: string | null;
  checkInsToReview: number | null;
  /** YYYY-MM-DD, latest shared workout day (UI-4 "workout done"); absent when unknown. */
  lastWorkoutOn?: string;
  /** YYYY-MM-DD on this phone, when the client last wrote to this coach; absent when never, or not said by the server. */
  lastWroteOn?: string;
}

/** firstWeek: only in the first seven days with this coach; null or absent otherwise, and on an older server. */
export type RosterClient = User & {
  activity?: ClientActivity | null; firstWeek?: FirstWeek | null;
  /** YYYY-MM-DD: the day this row was read, on this phone. */
  readOn?: string;
};

export type RosterSort = 'name' | 'recent';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Reads the wire `activity` block; anything malformed reads as absent. */
export function rosterActivityFromWire(raw: unknown): ClientActivity | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const day = typeof a.last_active_on === 'string' && DAY_RE.test(a.last_active_on.slice(0, 10))
    ? a.last_active_on.slice(0, 10)
    : null;
  const review = typeof a.check_ins_to_review === 'number' && Number.isFinite(a.check_ins_to_review)
    ? Math.max(0, Math.floor(a.check_ins_to_review))
    : null;
  const workout = typeof a.last_workout_on === 'string' && DAY_RE.test(a.last_workout_on.slice(0, 10)) ? a.last_workout_on.slice(0, 10) : null;
  const wrote = typeof a.last_message_at === 'string' ? new Date(a.last_message_at) : null;
  return {
    lastActiveOn: day, checkInsToReview: review, ...(workout ? { lastWorkoutOn: workout } : {}),
    ...(wrote && !Number.isNaN(wrote.getTime()) ? { lastWroteOn: localDayString(wrote) } : {}),
  };
}

export function rosterDisplayName(c: Pick<User, 'firstName' | 'lastName' | 'email'>): string {
  const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
  return name || c.email || 'Unnamed client';
}

/**
 * Every word typed must appear in the full name or the email, so "ana lo"
 * finds Ana Lopez and a trailing space from the keyboard changes nothing.
 */
export function matchesRosterSearch(c: Pick<User, 'firstName' | 'lastName' | 'email'>, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${c.firstName ?? ''} ${c.lastName ?? ''} ${c.email ?? ''}`.toLowerCase();
  return words.every((w) => haystack.includes(w));
}

/** Name A to Z, or most recently logged first (never logged last, then by name). */
export function sortRoster<T extends RosterClient>(clients: T[], sort: RosterSort): T[] {
  const byName = (a: T, b: T) =>
    rosterDisplayName(a).localeCompare(rosterDisplayName(b), undefined, { sensitivity: 'base' });
  const out = [...clients];
  if (sort === 'recent') {
    out.sort((a, b) => {
      const da = a.activity?.lastActiveOn ?? '';
      const db = b.activity?.lastActiveOn ?? '';
      if (da !== db) return da < db ? 1 : -1;
      return byName(a, b);
    });
  } else {
    out.sort(byName);
  }
  return out;
}

function localDayString(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function daysAgo(day: string, today: Date): number {
  const [y, m, d] = day.split('-').map(Number);
  const [ty, tm, td] = localDayString(today).split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86_400_000);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function shortDay(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/** The day a client joined, on this phone: createdAt is a moment, and its first ten letters are the day in UTC. */
export function joinedDay(c: RosterClient): string | null {
  const at = new Date(typeof c.createdAt === 'string' ? c.createdAt : NaN);
  return Number.isNaN(at.getTime()) ? null : localDayString(at);
}

/** NY-16 (approved, GOAL NEEDS-YOU-R2 index.md): "Joined {Mon d}" from the roster's createdAt; null without one. */
export function joinedLine(c: RosterClient): string | null {
  const day = joinedDay(c);
  return day && `Joined ${shortDay(day)}`;
}

/** Days without any log before a row reads as gone quiet. */
export const QUIET_AFTER_DAYS = 3;

/** Whoever wrote to the coach in the last days is not quiet, though nothing was logged. */
export const wroteLately = (c: RosterClient, today: Date = new Date()): boolean =>
  !!c.activity?.lastWroteOn && daysAgo(c.activity.lastWroteOn, today) < QUIET_AFTER_DAYS;

/** True when the client's last day with anything logged is known and QUIET_AFTER_DAYS or more ago, and they have not
 *  written since. False without such a day, and for a row read on another day: they may have logged since. */
export function isKnownQuiet(c: RosterClient, today: Date = new Date()): boolean {
  const day = c.activity?.lastActiveOn;
  return !!day && (!c.readOn || c.readOn === localDayString(today)) && daysAgo(day, today) >= QUIET_AFTER_DAYS && !wroteLately(c, today);
}

export const trainedToday = (c: RosterClient, today: Date = new Date()): boolean =>
  !!c.activity?.lastWorkoutOn && daysAgo(c.activity.lastWorkoutOn, today) <= 0;

/** The row with the days another page has read of this client since; the newest day counts. */
export function withDays(c: RosterClient, logged: readonly string[], trained: readonly string[]): RosterClient {
  if (!c.activity) return c;
  const newest = (days: readonly string[], known?: string | null) => days.filter((d) => DAY_RE.test(d)).reduce((a, d) => (d > a ? d : a), known ?? '');
  const workout = newest(trained, c.activity.lastWorkoutOn);
  return { ...c, activity: { ...c.activity, lastActiveOn: newest([...logged, ...trained], c.activity.lastActiveOn) || null, ...(workout ? { lastWorkoutOn: workout } : {}) } };
}

export interface ActivityLine {
  text: string;
  /** 'ok' logged recently; 'quiet' nothing logged for QUIET_AFTER_DAYS or more; 'muted' unknown, or nothing logged but wrote. */
  tone: 'ok' | 'quiet' | 'muted';
}

/**
 * The one line under each client's name: the latest day the client logged
 * anything this coach can see (food, workout, weigh-in or check-in).
 */
export function rosterActivityLine(c: RosterClient, today: Date = new Date()): ActivityLine {
  const a = c.activity;
  const joined = joinedLine(c) ?? 'Client';
  if (!a) return { text: joined, tone: 'muted' };
  const quiet = wroteLately(c, today) ? 'muted' : 'quiet';
  if (!a.lastActiveOn) return { text: `${joined} · Nothing logged yet`, tone: quiet };
  const n = daysAgo(a.lastActiveOn, today);
  if (n <= 0) return { text: 'Logged today', tone: 'ok' };
  if (n === 1) return { text: 'Logged yesterday', tone: 'ok' };
  const tone = n >= QUIET_AFTER_DAYS ? quiet : 'ok';
  if (n < 14) return { text: `Last logged ${n} days ago`, tone };
  return { text: `Last logged ${shortDay(a.lastActiveOn)}`, tone };
}

/** "2 to review" for the row badge; null when nothing waits. */
export function rosterReviewBadge(c: RosterClient): string | null {
  const n = c.activity?.checkInsToReview ?? 0;
  return n > 0 ? `${n} to review` : null;
}

const FILTER_NOUN: Record<'all' | 'active' | 'archived', [string, string]> = {
  active: ['active client', 'active clients'],
  archived: ['archived client', 'archived clients'],
  all: ['client', 'clients'],
};

/**
 * Header count: "12 active clients", "3 of 12 active clients" while a search
 * narrows the list, plus the check-ins waiting across the shown clients.
 */
export function rosterCountLine(
  shown: RosterClient[],
  total: number,
  filter: 'all' | 'active' | 'archived',
  searching: boolean,
): string {
  const [one, many] = FILTER_NOUN[filter];
  const noun = total === 1 ? one : many;
  const base = searching ? `${shown.length} of ${total} ${noun}` : `${total} ${noun}`;
  const review = shown.reduce((sum, c) => sum + (c.activity?.checkInsToReview ?? 0), 0);
  if (review === 0) return base;
  return `${base} · ${review} check-in${review === 1 ? '' : 's'} to review`;
}
