/**
 * ROW-NOTE-M: the coach's note on one exercise of a plan (WorkoutPlanExercise.notes).
 *
 * A row from the consultation programs starts its note with its unit, "REPS." or "SECONDS.". The coach never sees that
 * word. It stays in front of what the coach writes, because a server that is sent no unit still reads the unit from it.
 */
import { exerciseById } from '../workout/exerciseSearch';
import type { ExerciseUnit } from '../workout/exerciseUnit';

/** The longest note the server takes. */
export const NOTE_MAX = 500;

/** A row's note as the builder holds it: the coach's words as typed, with the marker kept apart from them. */
export interface RowNote {
  notes: string | null;
  note_marker?: string;
}

/** The note of a row the server sent. A marked row that came without its unit gets it here: a cleared note cannot lose it. */
export function readRowNote(row: { notes: string | null; unit?: unknown }): RowNote & { unit?: ExerciseUnit } {
  const [start, marker] = /^(REPS\.|SECONDS\.)\s*/.exec(row.notes ?? '') ?? [];
  if (!row.notes || start === undefined) return { notes: row.notes };
  return {
    notes: row.notes.slice(start.length),
    note_marker: marker,
    ...(row.unit === 'reps' || row.unit === 'seconds' ? {} : { unit: marker === 'SECONDS.' ? 'seconds' : 'reps' }),
  };
}

/** The note as it is sent: no spaces around it, and null when nothing is left, so the client has no blank line. */
export function noteToSave(row: RowNote): string | null {
  const text = row.notes?.trim();
  if (!text) return null;
  return row.note_marker ? `${row.note_marker} ${text}` : text;
}

/** How many letters the coach can type on this row. */
export const noteRoom = (row: RowNote): number => NOTE_MAX - (row.note_marker ? row.note_marker.length + 1 : 0);

/** The note as a coach reads it in a client's plan: without the marker, and nothing when no words are left. */
export const noteForCoach = (notes: string | null | undefined): string | undefined =>
  readRowNote({ notes: notes ?? null }).notes?.trim() || undefined;

/** How a row of a ready program begins: "RPE 2. WARM-UP. " or "WORK. RPE 4-5. "; one begins "RPE 2. Warm-up/cooldown replacement". */
const PARTS = 'WORK|WARM-UP|COOLDOWN|PRACTICE|MOBILITY|CONDITIONING';
/** A coach may have changed the number, also to one with a half. */
const RPE = 'RPE \\d+(?:\\.5)?(?:-\\d+(?:\\.5)?)?';
const START = new RegExp(`^(?:(${RPE})\\. (?:(${PARTS})\\.|(?=Warm-up/cooldown replacement))|(${PARTS})\\. (${RPE})\\.(?!\\s*\\d)) ?`);
const CARE = new RegExp(`(Extra-care: )(${RPE})(?=, )`);
const LEFT = new RegExp(`\\b(?:[Rr][Pp][Ee]|(?:${PARTS})\\.)`);
const LEVEL = /^RPE (10|[1-9](?:\.5)?)(?:-(10|[1-9](?:\.5)?))?$/;
const PART: Record<string, string> = { 'WARM-UP': 'warm-up, ', COOLDOWN: 'cool-down, ' };
/** "effort 2 to 3 of 10": it never turns onto a new line inside, and is never cut in two. */
const effort = (level: string): string => {
  const [, from, to] = LEVEL.exec(level) ?? [];
  return !from || (to && +to <= +from) ? level : `effort ${from}${to ? ` to ${to}` : ''} of 10`.replace(/ /g, '\u00a0');
};

/**
 * The note as the client reads it. FIRST-WEEK-M: a row of a ready program begins in a coach's short words, "RPE 2. WARM-UP.";
 * the client reads "Warm-up, effort 2 of 10." How hard to go stays: the sentence that says when to stop speaks of it.
 * Only the programs' own words are put in plain ones: that start and the three turns below. The coach can type over them on
 * the page of the exercise. When an "RPE" is left that is not written as the programs write it, all of the note stands as it
 * was typed, so nobody reads a number that nobody typed (LS and LO on mobile#1381).
 */
export function noteForClient(notes: string | null | undefined): string | undefined {
  const { notes: own, note_marker: ready } = readRowNote({ notes: notes ?? null });
  const text = own?.trim();
  if (!text) return undefined;
  const start = ready ? START.exec(text) : null;
  if (!start) return text;
  const head = `${PART[start[2] ?? start[3]] ?? ''}${effort(start[1] ?? start[4])}`;
  const rest = text.slice(start[0].length)
    .replace(CARE, (_, before: string, level: string) => before + effort(level))
    .replace(/(\bcomfortable (?:and )?)within RPE\./g, '$1within that effort.')
    .replace(/(\btechnique changes? or (?:the )?)RPE cap(?=\.| is exceeded\.)/g, '$1effort cap');
  const read = `${head[0].toUpperCase()}${head.slice(1)}. ${rest}`.trim();
  return LEFT.test(read) ? text : read;
}

/** The words of a ready program, not of the coach: its unit and its start stand before them. */
export function isReadyNote(notes: string | null | undefined): boolean {
  const { notes: own, note_marker: ready } = readRowNote({ notes: notes ?? null });
  return !!ready && START.test(own?.trim() ?? '');
}

const RUNS = new Set(['001', '008', '009', '010', '011', '012'].map((n) => `seed:cardio-${n}`));
/** The example in the empty box: on a run only (#203-E194, D100). An older id of a run is known by the app's own list. */
export const noteExample = (exerciseId: string): string | undefined =>
  (RUNS.has(exerciseById(exerciseId)?.id ?? exerciseId) ? '1 mile, easy pace' : undefined);
