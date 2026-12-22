/**
 * AI-DRAFT-EDITS-M (owner list item 29, #ALM-E121) — a coach's edits on an AI
 * workout draft reach the client at approve.
 *
 * The server keeps a draft as a flat `days[]` list (WorkoutProgramPayload:
 * { week, day, name, type, exercises[{ exercise_external_id, name, order,
 * sets, reps_or_duration_seconds, unit, weight_lbs, rest_seconds,
 * superset_group_id, notes }] }), merges an edit over the draft's top-level
 * keys, and at approve reads `days` only. The screen edits a `weeks[]` view of
 * the same days. Today's app saved that view as `weeks`, which approve never
 * reads, so every edit was dropped without a word.
 *
 * Here the view is built from `days` and written back into `days`, in the
 * server's own shape (no server change, no new route):
 *   - sets: a whole number 1 to 100 (the plan row's range), else the stored one;
 *   - reps or seconds: the number the box starts with ("8-10" is 8), else the
 *     stored one; the row's unit is pinned, so a new note never changes it;
 *   - exercise notes, as typed (empty is none);
 *   - day focus: the day's name, which names the client's workout;
 *   - exercise name: a new name (not only new capitals or spaces) becomes the
 *     exercise, as the AI's own name slugs are; the old exercise's starting
 *     weight is not carried to it;
 *   - RIR and RPE: there is no plan field for them, so they lead the note the
 *     client reads ("RIR 2 · RPE 8 · <note>"); the draft also keeps them as
 *     numbers so the boxes show them again;
 *   - week notes: saved on the draft as `week_notes` ([{ week, notes }],
 *     trimmed, empty left out); at approve the server (b#1302) copies each
 *     into every workout of that week as the coach's day note (client_note),
 *     which the client's Train day leads its note card with.
 * Anything the coach did not touch is sent back exactly as the AI made it.
 *
 * A draft saved by today's app (its `weeks` is a list) shows its saved edits,
 * as today, and `pending` holds them in the days shape so approve can send
 * them first.
 */
import type { AiWorkoutDay, AiWorkoutExercise, AiWorkoutWeek, WorkoutPayload } from '../../types/coachAi';
import { slugifyExerciseName } from '../workout/exerciseId';

export type ServerRow = Record<string, unknown>;
export type ServerDay = Record<string, unknown> & { exercises?: unknown };
export type DraftPatch = {
  days: ServerDay[];
  week_notes: Array<{ week: number; notes: string }>;
  /** The server's own week count, sent only to replace a list today's app wrote there. */
  weeks?: number;
};

export interface DraftModel {
  /** What the screen shows and edits. */
  view: WorkoutPayload;
  /** The server's days; null for a draft without them (saved as `weeks`, as before). */
  days: ServerDay[] | null;
  /** Edits today's app saved that approve has never read, in the days shape; else null. */
  pending: DraftPatch | null;
}

const SEP = ' · ';
const MAX_SETS = 100;
const MAX_INT = 2_147_483_647;

type Raw = Record<string, unknown>;
const asRecord = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rowsOf = (day: ServerDay): ServerRow[] =>
  Array.isArray(day.exercises) ? (day.exercises as unknown[]).map(asRecord) : [];
const weekOf = (day: ServerDay): number => (typeof day.week === 'number' ? day.week : 1);

/** The server days grouped by week, weeks in order, days in list order (as the screen always showed them). */
function layout(days: ServerDay[]): Array<{ week: number; idx: number[] }> {
  const byWeek = new Map<number, number[]>();
  days.forEach((day, i) => {
    const w = weekOf(day);
    if (!byWeek.has(w)) byWeek.set(w, []);
    byWeek.get(w)!.push(i);
  });
  return Array.from(byWeek.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([week, idx]) => ({ week, idx }));
}

function effortLine(rir: number | null, rpe: number | null): string {
  const parts: string[] = [];
  if (rir != null) parts.push(`RIR ${rir}`);
  if (rpe != null) parts.push(`RPE ${rpe}`);
  return parts.join(SEP);
}

/** The note the client reads: RIR and RPE first, then the coach's own note. */
function clientNote(rir: number | null, rpe: number | null, own: string | null | undefined): string | null {
  const text = (own ?? '').trim();
  const line = effortLine(rir, rpe);
  if (line && text) return `${line}${SEP}${text}`;
  return line || text || null;
}

/** The coach's own note, without the RIR and RPE this helper put in front of it. */
function ownNote(row: ServerRow): string | null {
  const notes = typeof row.notes === 'string' ? row.notes : null;
  const line = effortLine(numOrNull(row.rir), numOrNull(row.rpe));
  if (!notes || !line) return notes;
  if (notes === line) return '';
  return notes.startsWith(`${line}${SEP}`) ? notes.slice(line.length + SEP.length) : notes;
}

const rowName = (row: ServerRow): string =>
  typeof row.name === 'string' ? row.name : String(row.exercise_external_id ?? '');

/** Reps or seconds as the plan row stores it: TIMED-SETS-BE unitOf, pinned so a new note cannot change it. */
function unitOf(row: ServerRow): 'reps' | 'seconds' {
  if (row.unit === 'seconds' || row.unit === 'reps') return row.unit;
  return typeof row.notes === 'string' && row.notes.startsWith('SECONDS.') ? 'seconds' : 'reps';
}

function whole(n: unknown, max: number): number | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r >= 1 && r <= max ? r : null;
}

function viewRow(row: ServerRow): AiWorkoutExercise {
  return {
    name: rowName(row),
    sets: numOrNull(row.sets),
    reps: typeof row.reps_or_duration_seconds === 'number' ? String(row.reps_or_duration_seconds) : null,
    rir: numOrNull(row.rir),
    rpe: numOrNull(row.rpe),
    notes: ownNote(row),
  };
}

function viewDay(day: ServerDay): AiWorkoutDay {
  return {
    day: typeof day.day === 'number' ? day.day : 1,
    focus: typeof day.name === 'string' ? day.name : null,
    exercises: rowsOf(day).map(viewRow),
  };
}

function weekNotesOf(raw: Raw): Map<number, string> {
  const out = new Map<number, string>();
  if (!Array.isArray(raw.week_notes)) return out;
  for (const item of raw.week_notes as unknown[]) {
    const { week, notes } = asRecord(item);
    if (typeof week === 'number' && typeof notes === 'string') out.set(week, notes);
  }
  return out;
}

const pick = <K extends string>(from: Raw, keys: readonly K[]) =>
  Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]])) as Partial<Record<K, unknown>>;

/** Lay the edits today's app saved as `weeks` over the view, position by position. */
function overlay(view: WorkoutPayload, saved: unknown[]): WorkoutPayload {
  return {
    ...view,
    weeks: view.weeks.map((week, w): AiWorkoutWeek => {
      const sw = asRecord(saved[w]);
      const sdays = Array.isArray(sw.days) ? (sw.days as unknown[]) : [];
      return {
        ...week,
        ...(pick(sw, ['notes'] as const) as Partial<AiWorkoutWeek>),
        days: week.days.map((day, d): AiWorkoutDay => {
          const sd = asRecord(sdays[d]);
          const sex = Array.isArray(sd.exercises) ? (sd.exercises as unknown[]) : [];
          return {
            ...day,
            ...(pick(sd, ['focus'] as const) as Partial<AiWorkoutDay>),
            exercises: day.exercises.map((ex, e) => ({
              ...ex,
              ...(pick(asRecord(sex[e]), ['name', 'sets', 'reps', 'rir', 'rpe', 'notes'] as const) as Partial<AiWorkoutExercise>),
            })),
          };
        }),
      };
    }),
  };
}

/** Read a stored draft into what the screen shows, keeping the server days to write back into. */
export function draftModel(stored: unknown): DraftModel {
  const raw = asRecord(stored);
  const days = Array.isArray(raw.days) && raw.days.length > 0 ? (raw.days as unknown[]).map(asRecord) : null;
  if (!days) {
    // No server days: the view is the stored weeks, as before (approve cannot run without days).
    const weeks = Array.isArray(raw.weeks) ? (raw.weeks as AiWorkoutWeek[]) : [];
    return { view: { ...(raw as unknown as WorkoutPayload), weeks }, days: null, pending: null };
  }
  const summary = typeof raw.summary === 'string' ? raw.summary : null;
  const notes = weekNotesOf(raw);
  let view: WorkoutPayload = {
    title: summary ? summary.slice(0, 60) : null,
    summary,
    weeks: layout(days).map(({ week, idx }) => ({ week, notes: notes.get(week) ?? null, days: idx.map((i) => viewDay(days[i])) })),
  };
  const saved = Array.isArray(raw.weeks) && raw.weeks.length > 0 ? (raw.weeks as unknown[]) : null;
  if (!saved) return { view, days, pending: null };
  view = overlay(view, saved);
  return { view, days, pending: draftPatch(view, days, raw) };
}

/**
 * The id of a typed name. The apostrophe leaves the word, so "Farmer's Walk" is "farmers-walk", which the server and the
 * app read as the list's exercise (exerciseById). Not in slugifyExerciseName: that is also the server library's own word
 * for a name ("child-s-pose"), and a lookup must send it as the library has it.
 */
const typedExerciseId = (name: string): string => slugifyExerciseName(name.replace(/['\u2018\u2019]/g, ''));

function sendRow(row: ServerRow, ex: AiWorkoutExercise): ServerRow {
  const out: ServerRow = { ...row, unit: unitOf(row) };
  out.sets = whole(ex.sets, MAX_SETS) ?? row.sets;
  const reps = typeof ex.reps === 'number' ? ex.reps : parseInt(String(ex.reps ?? ''), 10);
  out.reps_or_duration_seconds = whole(reps, MAX_INT) ?? row.reps_or_duration_seconds;
  const name = (ex.name ?? '').trim();
  const id = typedExerciseId(name);
  if (id && id !== typedExerciseId(rowName(row))) {
    out.exercise_external_id = id;
    out.name = name;
    out.weight_lbs = null;
  }
  out.rir = numOrNull(ex.rir);
  out.rpe = numOrNull(ex.rpe);
  out.notes = clientNote(numOrNull(ex.rir), numOrNull(ex.rpe), ex.notes);
  return out;
}

/** The edit to send: the server's days with the view's edits in them, plus the week notes. */
export function draftPatch(view: WorkoutPayload, days: ServerDay[], stored: unknown): DraftPatch {
  const out = days.map((day) => ({ ...day }));
  layout(days).forEach(({ idx }, w) =>
    idx.forEach((i, d) => {
      const vd = view.weeks[w]?.days?.[d];
      if (!vd) return;
      const day = days[i];
      out[i] = {
        ...day,
        name: typeof vd.focus === 'string' ? vd.focus.trim() : day.name,
        exercises: rowsOf(day).map((row, e) => (vd.exercises?.[e] ? sendRow(row, vd.exercises[e]) : row)),
      };
    }),
  );
  const patch: DraftPatch = {
    days: out,
    week_notes: view.weeks
      .map((week) => ({ week: week.week, notes: (week.notes ?? '').trim() }))
      .filter((item) => item.notes.length > 0),
  };
  if (Array.isArray(asRecord(stored).weeks)) patch.weeks = Math.max(...days.map(weekOf));
  return patch;
}
