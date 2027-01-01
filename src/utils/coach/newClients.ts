/**
 * NEW-CLIENTS: the first seven days of a client with this coach, read from the roster row's `first_week` (GET
 * /coach/clients, src/coach/first-week.ts on the server). The day, the marks and where a client is stuck are the
 * server's; here they become groups and words. An older server sends none: then nobody is new and no card stands.
 *
 * A client with a yes among the health questions who waits for the physician is never `stuck` on the server, and it sends
 * no reason. So nothing here says one.
 */
import { dayWord } from './clientLookup';
import { rosterDisplayName, type RosterClient } from './clientRoster';
import { bucketDateLocal } from '../date';

export const STUCK_AT = ['sign_up', 'plan', 'workout', 'meal'] as const;
export type StuckAt = (typeof STUCK_AT)[number];

export interface FirstWeek {
  /** 1 to 7. */
  day: number;
  /** A mark is null when the server did not say: it is left out, never shown as missing. */
  signedUp: boolean | null;
  plan: boolean | null;
  workout: boolean | null;
  meal: boolean | null;
  stuck: StuckAt | null;
  /** YYYY-MM-DD, the day the coach's side last wrote to them by hand. */
  messagedOn: string | null;
}

const mark = (x: unknown) => (typeof x === 'boolean' ? x : null);

export function firstWeekFromWire(raw: unknown): FirstWeek | null {
  const w = raw as Record<string, unknown> | null | undefined;
  if (!w || typeof w !== 'object' || typeof w.day !== 'number' || !Number.isInteger(w.day) || w.day < 1 || w.day > 7) return null;
  return {
    day: w.day,
    signedUp: mark(w.signed_up), plan: mark(w.plan), workout: mark(w.workout), meal: mark(w.meal),
    stuck: STUCK_AT.find((s) => s === w.stuck) ?? null,
    messagedOn: typeof w.messaged_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.messaged_on) ? w.messaged_on : null,
  };
}

export interface NewClient { client: RosterClient; week: FirstWeek }
export interface NewClients { stuck: NewClient[]; quiet: NewClient[]; total: number }

/** The longest wait first; who was written to today stands after who was not, but a missing program still waits for the coach. A blocked client gets no messaging, so is not here. */
export function newClients(roster: readonly RosterClient[], blockedIds: ReadonlySet<string>, now: Date = new Date()): NewClients {
  const today = bucketDateLocal(now);
  const rows = roster.flatMap((client) => (client.firstWeek && client.status !== 'archived' && !blockedIds.has(client.id) ? [{ client, week: client.firstWeek }] : []));
  const written = (r: NewClient) => (r.week.stuck && r.week.stuck !== 'plan' && r.week.messagedOn === today ? 1 : 0);
  rows.sort((a, b) => written(a) - written(b) || b.week.day - a.week.day || rosterDisplayName(a.client).localeCompare(rosterDisplayName(b.client)));
  const stuck = rows.filter((r) => r.week.stuck);
  return { stuck, quiet: rows.filter((r) => !r.week.stuck), total: rows.length };
}

const REASON: Record<StuckAt, string> = { sign_up: 'Sign-up not finished', plan: 'No program yet', workout: 'No workout done yet', meal: 'No meal logged yet' };
export const dayLine = (w: FirstWeek) => `Day ${w.day}`;
/** "No workout done yet, day 3"; the day alone for a client who is not stuck. */
export const stuckLine = (w: FirstWeek) => (w.stuck ? `${REASON[w.stuck]}, day ${w.day}` : dayLine(w));

/** The marks the server gave, in their order. "Program" is done by a program, a workout or a meal plan the coach gave. */
export const marksOf = (w: FirstWeek): { label: string; done: boolean }[] =>
  ([['Signed up', w.signedUp], ['Program', w.plan], ['First workout', w.workout], ['First meal', w.meal]] as const)
    .flatMap(([label, done]) => (done === null ? [] : [{ label, done }]));

/** "Messaged today", "Messaged Thu"; null when nobody wrote by hand. */
export function messagedWord(w: FirstWeek, now: Date = new Date()): string | null {
  const day = w.messagedOn ? dayWord(w.messagedOn, now) : null;
  return day ? `Messaged ${/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day}` : null;
}

/** The words that stand in the coach's message field. The coach reads them, changes them and sends them, or does not. */
export function readyMessage(c: RosterClient, at: Exclude<StuckAt, 'plan'>): string {
  const name = c.firstName?.trim();
  const hi = name ? `Hi ${name},` : 'Hi,';
  switch (at) {
    case 'sign_up': return `${hi} the questions in the app help me build your program. They take a few minutes, and your answers so far are kept. Is anything unclear?`;
    case 'workout': return `${hi} how is your first week going? Your first workout is ready in the app. Is anything in the way that I can help with?`;
    case 'meal': return `${hi} how is eating going this week? Log one meal today, any meal, and I can help you from there.`;
  }
}

export const quietLine = (n: number) => (n === 1 ? '1 new client is on the way.' : `${n} new clients are on their way.`);
/** The card's line when nobody is stuck. */
export const calmLine = (n: number) => (n === 1 ? 'Your new client is on the way.' : `All ${n} are on their way.`);
export const stuckHeadline = (stuck: number, total: number) =>
  total === 1 ? 'Your new client is stuck in the first seven days' : `${stuck} of ${total} ${stuck === 1 ? 'is' : 'are'} stuck in the first seven days`;
