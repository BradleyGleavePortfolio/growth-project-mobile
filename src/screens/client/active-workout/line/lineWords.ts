/** LINE-FRAME-M: every word of the "Line by line" pages, as SPEC.md lists them. Each page keeps its words together here. */
import type { SetNumbers } from './lineModel';

/** A number stays with its unit on one line. */
const joined = (...words: Array<string | number>): string => words.join('\u00a0');

export const lineWords = {
  // The frame, spoken.
  back: 'Back',
  more: 'More',
  close: 'Close',
  progress: 'Progress',
  // Start.
  facts: (exercises: number, minutes: number | null) => `${exercises} ${exercises === 1 ? 'exercise' : 'exercises'}${minutes ? `, about ${joined(minutes, 'min')}` : ''}`,
  start: 'Start',
  resume: 'Resume workout',
  names: 'Loading exercise names',
  // The list behind Start's dots: "3 sets × 10 reps · 35 lb · rest 1:00", as today's page says it.
  all: 'All exercises',
  sets: (sets: number, count: number, timed: boolean) => `${sets} ${sets === 1 ? 'set' : 'sets'} × ${joined(count, timed ? 'sec' : count === 1 ? 'rep' : 'reps')}`,
  weight: (pounds: number) => joined(pounds, 'lb'),
  // Now and Pair.
  set: (n: number, of: number) => `Set ${n} of ${of}`,
  round: (n: number, of: number) => `Round ${n} of ${of}`,
  done: 'Done',
  addWeight: 'Add weight',
  // Rest.
  startSet: (n: number) => `Start set ${n}`,
  // The last page.
  allDone: 'All done',
  sendTo: (coach: string) => `Send to ${coach}`,
  finish: 'Finish workout',
  again: 'Try again',
  // Behind the dots.
  empty: 'No exercises yet. Add the first one below.',
  add: 'Add exercise',
};

/** "35 lb, 10 times", "10 times" for body weight, "40 sec" for a timed row; one is "1 time". */
export function numbersLine({ weight, reps, bw, timed }: SetNumbers): string {
  const count = timed ? joined(reps, 'sec') : joined(reps, reps === 1 ? 'time' : 'times');
  return bw || (timed && !weight) ? count : `${joined(weight, 'lb')}, ${count}`;
}
/** The same as one sentence for a screen reader. */
export function numbersSpoken({ weight, reps, bw, timed }: SetNumbers): string {
  const count = timed ? `${reps} ${reps === 1 ? 'second' : 'seconds'}` : `${reps} ${reps === 1 ? 'time' : 'times'}`;
  return bw || (timed && !weight) ? count : `${weight} ${weight === 1 ? 'pound' : 'pounds'}, ${count}`;
}
