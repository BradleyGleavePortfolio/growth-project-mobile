/**
 * TIMED-SETS-M (agent 196): what a plan row's count means. The server sends
 * `unit` ("reps" or "seconds") on every plan row read (TIMED-SETS-BE, b#1211);
 * a row without one, or with anything else, reads reps, as before.
 */
export const EXERCISE_UNITS = ['reps', 'seconds'] as const;
export type ExerciseUnit = (typeof EXERCISE_UNITS)[number];

/** The row's unit; anything but "seconds" reads reps. */
export function unitOf(row: { unit?: unknown } | null | undefined): ExerciseUnit {
  return row?.unit === 'seconds' ? 'seconds' : 'reps';
}

/** True for a timed row (counted in seconds). */
export const isTimedRow = (row: { unit?: unknown } | null | undefined): boolean => unitOf(row) === 'seconds';

/**
 * `{ unit }` when the server (or the coach) named one, else `{}`, so a row read
 * without a unit is sent back without one and the server keeps what it has.
 */
export function unitField(unit: unknown): { unit?: ExerciseUnit } {
  return unit === 'reps' || unit === 'seconds' ? { unit } : {};
}

/** REFINE-REST: a time as a person says it: "30 sec", "20 min", "1 min 30 sec". What is stored stays seconds. `gap` stands between a number and its unit. */
export function timeText(seconds: number, gap = ' '): string {
  const [min, sec] = [Math.floor(seconds / 60), seconds % 60];
  return [min ? `${min}${gap}min` : '', sec || !min ? `${sec}${gap}sec` : ''].filter(Boolean).join(gap);
}
/** The same read aloud: "1 minute 30 seconds". */
export function timeSpoken(seconds: number): string {
  const [min, sec] = [Math.floor(seconds / 60), seconds % 60];
  const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  return [min ? many(min, 'minute') : '', sec || !min ? many(sec, 'second') : ''].filter(Boolean).join(' ');
}
/** One tap on plus or minus of a time: 5 seconds below a minute, 30 up to five minutes, then a whole minute. No tap jumps over a minute or over five. */
export function timeStep(seconds: number, dir: -1 | 1): number {
  const by = dir > 0 ? (seconds < 60 ? 5 : seconds < 300 ? 30 : 60) : seconds <= 60 ? 5 : seconds <= 300 ? 30 : 60;
  const next = seconds + dir * by;
  return [60, 300].find((edge) => (edge - seconds) * dir > 0 && (next - edge) * dir > 0) ?? next;
}

/** A row as its client reads it: "3 sets × 10 reps", "1 set × 20 min". */
export const setsLine = (row: { sets: number; reps_or_duration_seconds: number; unit?: unknown }): string =>
  `${row.sets} ${row.sets === 1 ? 'set' : 'sets'} × ${isTimedRow(row) ? timeText(row.reps_or_duration_seconds) : `${row.reps_or_duration_seconds} ${row.reps_or_duration_seconds === 1 ? 'rep' : 'reps'}`}`;

/**
 * LS-928 B4: pounds lifted by one set, weight times reps. A set counted in
 * seconds lifts no reps, so it adds 0 (its saved numbers are unchanged). Every
 * lb-volume total (finish summary, member chart, coach session and weekly
 * totals) adds sets through this.
 */
export function setVolume(weight: unknown, count: unknown, unit: unknown): number {
  if (unit === 'seconds') return 0;
  return (Number(weight) || 0) * (Number(count) || 0);
}
