/**
 * ASK-ROMAN-BESIDE-M: where each change of Roman's draft stands in the workout, what each row then reads, and which changes
 * go out. The draft is only drawn from here; the server applies it by its own ids. No React, no words of a page.
 */
import type { AiBuilderChange } from '../../../api/aiBuilderApi';
import type { DraftExerciseRow } from '../../../screens/coach/CoachWorkoutBuilderScreen';
import { readRowNote } from '../../../utils/coach/exerciseNote';
import { changeWords, type NameOf, type Words } from '../../../utils/workout/changeLine';
import { unitOf } from '../../../utils/workout/exerciseUnit';

/** One exercise of the workout with what Roman changes on it. `own`: the coach's row; null for one that Roman adds. */
export interface DraftLine { key: string; own: DraftExerciseRow | null; changes: AiBuilderChange[] }
export interface PlacedDraft {
  over: AiBuilderChange[]; // a name, the minutes, a new order
  lines: DraftLine[];
  under: DraftLine[]; // no place was found for these: they stand under the rows, never hidden
  /** A new order in the ids of the exercises, before and after. Null: the phone cannot tell all of them. */
  orders: Record<string, { was: string[]; now: string[] } | null>;
}

const refOf = (c: AiBuilderChange) => c.op?.client_ref ?? c.after?.client_ref ?? c.before?.client_ref;
/** The server's own word for a saved row, "legacy-3", while no draft was applied since the last save: its place, from 0. */
const legacy = (ref: string) => Number(/^legacy-(\d+)$/.exec(ref)?.[1] ?? -1);
const idAfter = (line: DraftLine) => line.changes.reduce((id, c) => c.after?.exercise_external_id ?? id, line.own?.exercise_external_id);

const NO_ROW = { exercise_external_id: '', display_name: '', sets: 0, reps_or_duration_seconds: 0, rest_seconds: null, weight_lbs: null, superset_group_id: null, notes: null };
/** A change without a place, on the row as the server had it. */
const stray = (c: AiBuilderChange): DraftLine => {
  const { exercise_external_id: id = '', ...row } = c.before ?? c.after ?? {};
  return { key: c.change_id, own: { ...NO_ROW, ...row, exercise_external_id: id, display_name: c.exercise?.name || id, clientId: c.change_id } as DraftExerciseRow, changes: [c] };
};

/**
 * `order` counts in the workout as the changes before it have left it, so the list is gone through in turn. A row is taken only
 * when it holds the exercise the change names: another phone may have moved the workout on.
 */
export function placeChanges(rows: DraftExerciseRow[], changes: AiBuilderChange[]): PlacedDraft {
  const lines: DraftLine[] = rows.map((own) => ({ key: own.clientId, own, changes: [] }));
  const byRef = new Map<string, DraftLine>();
  const draft: PlacedDraft = { over: [], lines, under: [], orders: {} };
  let now = [...lines];
  for (const c of changes) {
    const ref = refOf(c);
    if (c.kind === 'meta') { draft.over.push(c); continue; }
    if (c.kind === 'moved') {
      draft.over.push(c);
      const refs = c.op?.ordered_client_refs ?? [];
      const next = refs.map((r) => byRef.get(r) ?? lines[legacy(r)]);
      const inPlace = [...byRef].every(([r, line]) => legacy(r) < 0 || lines[legacy(r)] === line);
      const known = inPlace && next.length === now.length && new Set(next).size === now.length && next.every((l) => now.includes(l));
      const ids = (list: DraftLine[]) => list.map((l) => idAfter(l) ?? '');
      draft.orders[c.change_id] = known ? { was: ids(now), now: ids(next) } : null;
      now = known ? next : [];
      continue;
    }
    if (c.kind === 'added') {
      const line = { key: c.change_id, own: null, changes: [c] };
      lines.push(line);
      now.push(line);
      if (ref) byRef.set(ref, line);
      continue;
    }
    const at = c.before?.order == null ? undefined : now[c.before.order];
    const line = (ref && byRef.get(ref)) || (at && idAfter(at) === c.before?.exercise_external_id ? at : undefined);
    if (!line) { draft.under.push(stray(c)); continue; }
    if (ref) byRef.set(ref, line);
    line.changes.push(c);
    if (c.kind === 'removed') now = now.filter((l) => l !== line);
  }
  return draft;
}

/**
 * The changes that are sent. One on a row that Roman adds goes out and comes back with that row: alone the server cannot apply it.
 * A new order names every exercise, so the server leaves it out as soon as one other change is out; so does the phone.
 */
export function sentOf(changes: AiBuilderChange[], wanted: (id: string) => boolean): string[] {
  const sent = new Set<string>();
  const hosts = new Map<string, string>();
  for (const c of changes) {
    const ref = refOf(c);
    const host = ref === undefined || c.kind === 'added' ? undefined : hosts.get(ref);
    if (c.kind === 'added' && ref !== undefined) hosts.set(ref, c.change_id);
    if (c.kind !== 'moved' && wanted(c.change_id) && (host === undefined || sent.has(host))) sent.add(c.change_id);
  }
  const allElse = changes.every((c) => c.kind === 'moved' || sent.has(c.change_id));
  return changes.filter((c) => (c.kind === 'moved' ? allElse && wanted(c.change_id) : sent.has(c.change_id))).map((c) => c.change_id);
}

/** How many exercises the workout has with the changes that are in. */
export const countIn = ({ lines }: PlacedDraft, isIn: (id: string) => boolean): number =>
  lines.filter((l) => (l.own ? !l.changes.some((c) => c.kind === 'removed' && isIn(c.change_id)) : isIn(l.key))).length;

const FIELDS = ['exercise_external_id', 'sets', 'reps_or_duration_seconds', 'unit', 'weight_lbs', 'rest_seconds', 'notes', 'superset_group_id'] as const;
type Field = (typeof FIELDS)[number];
type Fields = Partial<Record<Field, unknown>>;
const same = (f: Field, a: unknown, b: unknown) => (f === 'unit' ? unitOf({ unit: a }) === unitOf({ unit: b }) : (a ?? null) === (b ?? null));
/** Only what this change changes: two on one row stand by themselves, so one can go out and the other stay. */
const changedFields = ({ before, after }: AiBuilderChange) => FIELDS.filter((f) => after?.[f] !== undefined && !(before && same(f, before[f], after[f])));

/** The row as it reads with the changes that are in. */
export function rowWith({ own, key, changes }: DraftLine, isIn: (id: string) => boolean): DraftExerciseRow {
  const start: DraftExerciseRow = own ?? { ...NO_ROW, clientId: key };
  return changes.reduce((row, c, i) => {
    if (c.kind === 'removed' || !(isIn(c.change_id) || (!own && i === 0))) return row; // an added row is drawn when it is out, too
    const patch: Fields = Object.fromEntries(changedFields(c).map((f) => [f, c.after?.[f]]));
    const id = c.after?.exercise_external_id;
    return { ...row, ...patch, ...(patch.exercise_external_id !== undefined && id ? { display_name: c.exercise?.name ?? id } : {}), ...(patch.notes !== undefined ? readRowNote({ notes: c.after?.notes ?? null }) : {}) } as DraftExerciseRow;
  }, start);
}

const GROUPS: Field[][] = [['exercise_external_id'], ['sets', 'reps_or_duration_seconds', 'unit'], ['weight_lbs'], ['rest_seconds']];
/** What a change changes, as it was: "was Back Squat · 4 × 5 · 185 lb · rest 2:30". Empty: nothing the row does not say itself. */
export function wasWords(c: AiBuilderChange, nameOf: NameOf): Words {
  const { before, after } = c;
  const moved = changedFields(c);
  if (!before || !after) return { shown: '', spoken: '' };
  const row = { ...after, sets: after.sets ?? 0, reps_or_duration_seconds: after.reps_or_duration_seconds ?? 0 };
  const parts = GROUPS.map((group) => changeWords(row, Object.fromEntries(group.filter((f) => moved.includes(f)).map((f) => [f, before[f] ?? null])), nameOf));
  const note = moved.includes('notes') ? readRowNote({ notes: before.notes ?? null }).notes : null;
  if (note) parts.push({ shown: `was "${note}"`, spoken: `was "${note}"` });
  const line = (of: 'shown' | 'spoken', gap: string) => parts.map((p) => p[of]).filter(Boolean).map((t, i) => (i ? t.replace(/^was /, '') : t)).join(gap);
  return { shown: line('shown', ' \u00b7 '), spoken: line('spoken', ', ') };
}
