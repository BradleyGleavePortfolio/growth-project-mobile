/**
 * SEVERAL-GIVE-M: one run that gives something to the picked, for every kind alike: blocks of 50, one after the other, and
 * a result for each client. The run stands in store/givingStore: leaving the page does not stop it, signing out does.
 */
import { chunkClientIds, type BulkAssignResult } from '../../../api/programsApi';
import type { GiveResult } from '../../../api/mealTemplatesApi';
import { useGiving } from '../../../store/givingStore';
import { describeProgramFailure, isOutcomeUnknown } from '../../../utils/programErrors';
import { clientsWord } from './several';

type Result = GiveResult | BulkAssignResult;
export interface Give {
  /** What is given, by its name, and its first day (YYYY-MM-DD). */
  name: string; from: string;
  /** It is for that day alone. */
  once?: boolean;
  /** The last day asked for; without it there is no end. */
  to?: string;
  /** Everyone picked, in the order of the picking. */
  people: { id: string; name: string }[];
  /** Who is not asked for (had it before the press, or left the list), and the words that say so. */
  had?: Record<string, string>;
  send: (ids: string[]) => Promise<{ results: Result[] }>;
  /** Why the whole request was refused, in words; undefined when that is not known. The run ends with it. */
  refusal: (err: unknown) => string | undefined;
  after: () => void;
}
export interface Run extends Give {
  key: number;
  results: Record<string, Result>;
  /** While it runs: how many are asked for this time, and up to which one. */
  going?: { ids: string[]; upTo: number };
  /** The coach has seen how it ended. */
  seen: boolean;
}

export const NO_ANSWER = 'No answer came back. Try again, nobody gets it twice.';
export const NOT_GIVEN = 'Something went wrong. Not given.';

const find = (key: number) => useGiving.getState().runs.find((r) => r.key === key);
const change = (key: number, to: (run: Run) => Partial<Run>) =>
  useGiving.setState(({ runs }) => ({ runs: runs.map((r) => (r.key === key ? { ...r, ...to(r) } : r)) }));

/** The reason of a refusal that is the same for everyone (archived, signed out, too many requests); what is not known goes on. */
export function whyRefused(err: unknown, action: string): string | undefined {
  const f = describeProgramFailure(err, action);
  return f.reference ? undefined : f.message;
}

let last = 0;
/** Starts at once and answers with the run's key for the page of results. */
export function startGiving(give: Give): number {
  const key = (last += 1);
  // Of the earlier ones only those that still have something to say are kept.
  useGiving.setState(({ runs }) => ({ runs: [...runs.filter((r) => r.going || !r.seen), { ...give, key, results: {}, seen: false }] }));
  void giveTo(key, sentTo(give).map((p) => p.id));
  return key;
}
/** Once more for some of them. The same request and key: who has got it meanwhile reads "Has it already". */
export const giveAgain = (key: number, ids: string[]) => { if (!find(key)?.going) void giveTo(key, ids); };
export const giveSeen = (key: number) => { if (!find(key)?.seen) change(key, () => ({ seen: true })); };

async function giveTo(key: number, ids: string[]) {
  let upTo = 0;
  let refused: string | undefined;
  for (const block of chunkClientIds(ids)) {
    upTo += block.length;
    let answers: Result[] = [];
    let why = NO_ANSWER; // also for one the server's answer leaves out
    if (!refused) {
      change(key, () => ({ going: { ids, upTo }, seen: false }));
      const run = find(key);
      if (!run) return; // signed out
      try {
        answers = (await run.send(block)).results;
      } catch (err) {
        refused = run.refusal(err);
        why = isOutcomeUnknown(err) ? NO_ANSWER : NOT_GIVEN;
      }
    }
    const by = new Map(answers.map((r) => [r.client_id, r]));
    change(key, ({ results }) => ({ results: { ...results,
      ...Object.fromEntries(block.map((id) => [id, by.get(id) ?? { client_id: id, status: 'failed' as const, message: refused ?? why }])) } }));
  }
  const run = find(key);
  change(key, () => ({ going: undefined }));
  run?.after();
}

// ── Words ──

const sentTo = ({ people, had = {} }: Give) => people.filter((p) => !had[p.id]);
/** Asking once more would get the same answer. */
const GONE = ['client_not_found', 'not_your_client'];
export const canTryAgain = (r?: Result) => r?.status === 'failed' && !GONE.includes(r.code ?? '');
export const failedIn = (run: Run) => Object.values(run.results).filter((r) => r.status === 'failed');

/** "Giving 50 of 120" while it runs; then "Given to 2 of 3", or "3 have it" where some had got it before this press. */
export function runTitle(run: Run): string {
  if (run.going) return run.going.ids.length > 50 ? `Giving ${run.going.upTo} of ${run.going.ids.length}` : `Giving to ${clientsWord(run.going.ids.length)}`;
  const { have, all, before } = counts(run);
  const some = have < all ? `${have} of ${all}` : `${have}`;
  if (before) return `${some} ${have === 1 && all === 1 ? 'has' : 'have'} it`;
  return `Given to ${have < all ? some : clientsWord(all)}`;
}
/** The same as one quiet line on the client list: "Given to 38 of 40 clients." */
export function runLine(run: Run): string {
  const { have, all, before } = counts(run);
  const some = have < all ? `${have} of ${clientsWord(all)}` : clientsWord(all);
  return before ? `${some} ${all === 1 ? 'has' : 'have'} it.` : `Given to ${some}.`;
}
function counts(run: Run) {
  const answers = Object.values(run.results);
  return { all: answers.length, have: answers.length - failedIn(run).length, before: answers.some((r) => r.status === 'already_assigned') };
}

/** At noon, so a clock change never moves a day. */
export const noonOf = (iso: string) => new Date(`${iso}T12:00:00`);
export const dayName = (iso: string) => noonOf(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
export const shortDay = (iso: string) => noonOf(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const longDay = (iso: string) => noonOf(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
/** "Has it until Jan 17" where that is before the last day asked for (`to`; without it there is no end). */
export const hasIt = (last?: string | null, to?: string) => (last && (!to || last < to) ? `Has it until ${shortDay(last)}` : 'Has it already');
/** The line under a client's name. Nothing while the answer is on its way. */
export function resultLine(run: Run, id: string): string | undefined {
  if (run.had?.[id]) return run.had[id];
  const r = run.results[id];
  if (!r || (run.going?.ids.includes(id) && r.status === 'failed')) return undefined;
  // 'assign_failed' is the server's own fault, with a long reference (it is in its log and in Sentry); every other reason helps the coach.
  if (r.status === 'failed') return r.code === 'assign_failed' ? NOT_GIVEN : r.message || NOT_GIVEN;
  if (r.status === 'already_assigned') return hasIt('held' in r ? r.held?.ends_on?.slice(0, 10) : undefined, run.to);
  const other = 'also_on' in r ? r.also_on : undefined;
  return `${run.once ? 'On' : 'From'} ${dayName(run.from)}${other ? `. Also on ${other.name}${other.ends_on ? ` until ${shortDay(other.ends_on.slice(0, 10))}` : ''}.` : ''}`;
}
/** Who failed stands first, then who got it, then who had it. */
export function inOrder(run: Run): Run['people'] {
  const place = (id: string) => (run.had?.[id] ? 2 : { failed: 0, assigned: 1, already_assigned: 2 }[run.results[id]?.status ?? 'assigned']);
  return [...run.people].sort((a, b) => place(a.id) - place(b.id));
}
