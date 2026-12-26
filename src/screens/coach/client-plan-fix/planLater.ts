/**
 * PLAN-DAY-LATER-M: the later days a coach can give the same change to, as plain functions. The days come from the week
 * that was read (`ahead`); what the change does on each of them is worked out by the server alone.
 */
import { saveBody, type PlanDraft } from './planDraft';
import type { PlanRow, PlanWeek } from './planTypes';
import { weekdayName } from './planWeek';

/** One choice: its days (sorted by id, so that the same days are the same request) and the last of their dates. */
export type LaterChoice = { ids: string[]; until: string } & (
  /** The same workout of the program. `weekday`: every one of them stands on the weekday of the open day. */
  | { kind: 'program'; weekday: string | null }
  /** Every workout that has what is changed. `exercise`: the one exercise, as it was read; null for several. */
  | { kind: 'exercise'; exercise: string | null }
);

/** The exercises, as read, that the request changes or leaves out; `anew`: one is added or the order is another. Null: the exercises stay. */
function changeOf(draft: PlanDraft): { rows: PlanRow[]; anew: boolean } | null {
  const sent = saveBody(draft)?.exercises;
  if (!sent) return null;
  const read = draft.day.exercises;
  const now = new Map(sent.map((r) => [r.from, Object.keys(r).length > 1]));
  const stay = read.filter((r) => now.has(r.order)).map((r) => r.order);
  return { rows: read.filter((r) => now.get(r.order) !== false), anew: sent.map((r) => r.from).join() !== stay.join() };
}

/** What stands under "Just this day". Nothing for a note alone: it belongs to its day. */
export function laterChoices(w: PlanWeek, draft: PlanDraft): LaterChoice[] {
  const change = changeOf(draft);
  if (!change || !w.ahead_complete) return [];
  const { id, day, program, program_day } = draft.day;
  const after = (w.ahead ?? []).filter((d) => d.id !== id && d.day > day);
  const daysOf = (found: typeof after) => ({ ids: found.map((d) => d.id).sort(), until: found.map((d) => d.day).sort().pop() as string });

  const same = after.filter((d) => program && program_day !== null && d.program_id === program.id && d.program_day === program_day);
  const keys = [...new Set(change.rows.map((r) => r.key))];
  const holding = keys.length && !change.anew ? after.filter((d) => keys.every((k) => d.keys.includes(k))) : [];
  const weekday = weekdayName(day);
  return [
    ...(same.length ? [{ kind: 'program' as const, ...daysOf(same), weekday: same.every((d) => weekdayName(d.day) === weekday) ? weekday : null }] : []),
    ...(holding.length > same.length ? [{ kind: 'exercise' as const, ...daysOf(holding), exercise: keys.length === 1 ? change.rows[0].exercise_external_id : null }] : []),
  ];
}

/**
 * Whether a later workout surely keeps its own numbers, so that the card may say it. On the server a weight stands only
 * beside work it was given for: after a swap, in another unit, and where the count is more than a quarter higher than before,
 * the later workout can get a lighter weight than its own, or none.
 * One taken out and added again counts as changed in all of it.
 */
export function keepsItsOwn(draft: PlanDraft): boolean {
  const sent = saveBody(draft)?.exercises ?? [];
  const read = draft.day.exercises;
  const out = read.filter((r) => !sent.some((s) => s.from === r.order)).flatMap((r) => [r.key, r.exercise_external_id]);
  return !out.length && sent.every((s) => {
    const was = read.find((r) => r.order === s.from);
    if (!was) return !out.includes(s.exercise_external_id ?? '');
    return s.exercise_external_id === undefined && s.unit === undefined && (s.reps_or_duration_seconds ?? 0) <= was.reps_or_duration_seconds * 1.25;
  });
}

/** The server named only the first of the planned days, so no choice could count them. */
export const tooManyAhead = (w: PlanWeek, draft: PlanDraft): boolean => w.ahead_complete === false && changeOf(draft) !== null;
