/** LINE-FRAME-M: every word of the "Line by line" pages, as SPEC.md lists them. Each page keeps its words together here. */
import type { SetNumbers } from './lineModel';

/** A number stays with its unit on one line. */
const joined = (...words: Array<string | number>): string => words.join('\u00a0');

/** How a workout felt, and the number each answer is saved as (post_rpe, 1 to 10). An average of 9 over three workouts is what
 *  the server calls high effort: three times "Hard" says it, "Just right" never does. */
export const FELT = [[3, 'Easy'], [6, 'Just right'], [9, 'Hard']] as const;

export const lineWords = {
  // The frame, spoken.
  back: 'Back',
  more: 'More',
  close: 'Close',
  progress: 'Progress',
  // Start.
  facts: (exercises: number, minutes: number | null) => `${exercises} ${exercises === 1 ? 'exercise' : 'exercises'}${minutes ? `, about ${joined(minutes, 'min')}` : ''}`,
  start: 'Start',
  /** A workout the coach set for a later day; `planned` says which (dayInWords). */
  startEarly: 'Start early',
  planned: (day: string) => `Planned for ${day}`,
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
  finishTop: 'Finish',
  again: 'Try again',
  upTo: (exercise: string) => `${exercise}, ${joined('up', 'to')}`,
  pounds: (weight: number) => joined(weight.toLocaleString(), 'lb'),
  setsDone: (done: number, of: number) => (done === of ? joined(done, of === 1 ? 'set' : 'sets') : joined(done, 'of', of, 'sets')),
  share: (exercise: string, weight: number) => `Share ${exercise} at ${weight.toLocaleString()} lb`,
  howHard: 'How hard',
  /** The word a saved number was given with; null for the numbers between, which only today's page saves. */
  feltAs: (rpe: number | null | undefined): string | null => FELT.find(([saved]) => saved === rpe)?.[1] ?? null,
  /** The same on a finished workout, for its client: "How hard: Just right"; a number that no word was given for stays "RPE 7". */
  felt: (rpe: number): string => (lineWords.feltAs(rpe) ? `${lineWords.howHard}: ${lineWords.feltAs(rpe)}` : `RPE ${rpe}`),
  ownWords: 'Add your own words',
  /** What happened, and that nothing is lost. Null: a workout of the client's own, which goes to no coach. */
  notSent: (coach: string | null): [title: string, safe: string] => [
    coach ? `Not sent to ${coach} yet` : 'Not sent yet',
    `Your sets are safe on this phone. They ${coach ? `go to ${coach}` : 'are sent'} when the connection is back, or you can try now.`,
  ],
  // Behind the dots.
  howTo: 'How to do it',
  swap: 'Swap',
  addSet: 'Add set',
  removeSet: (n: number) => `Remove set ${n}`,
  exerciseNotes: 'Exercise notes',
  rest: 'Rest',
  restSpoken: (seconds: number) => `Rest ${seconds} seconds`,
  /** An exercise the coach assigned is skipped; one the client added is removed. */
  skip: 'Skip',
  remove: 'Remove',
  /** "24:18, 2 of 21 sets" */
  soFar: (clock: string, done: number, of: number) => `${clock}, ${lineWords.setsDone(done, of)}`,
  notes: 'Notes',
  later: 'Save for later',
  // FREE-WORKOUT: a workout of the client's own that nothing plans.
  own: 'Your own workout',
  nth: (n: number) => `Set ${n}`,
  log: 'Log this set',
  next: 'Next',
  none: 'No number yet',
  lastTime: (numbers: string) => `Last time ${numbers}`,
  oneMore: 'One more set',
  nextExercise: 'Next exercise',
  setsSoFar: (done: number) => `${joined(done, done === 1 ? 'set' : 'sets')} done`,
  addAn: 'Add an exercise',
  search: 'Search',
  lastUsed: 'Last used',
  doneMost: 'You do these most',
  noMatch: 'No exercise with this name',
  addPicked: (n: number) => `Add ${n} ${n === 1 ? 'exercise' : 'exercises'}`,
  save: 'Save workout',
  name: 'Name',
  routine: 'Save as a routine',
  routineSaved: 'Saved as a routine',
  routineFailed: 'The routine was not saved. Try again',
  // All exercises.
  empty: 'No exercises yet. Add the first one below.',
  add: 'Add exercise',
  order: 'Change order',
  move: (names: string, up: boolean) => `Move ${names} ${up ? 'up' : 'down'}`,
  pair: (names: readonly string[]) => names.join(', then '),
  /** "3 sets, 35 lb"; "1 set, 6 times" with no weight. */
  entry: (sets: number, numbers: SetNumbers) => `${joined(sets, sets === 1 ? 'set' : 'sets')}, ${numbersLine({ ...numbers, bw: !numbers.weight }).split(', ')[0]}`,
  rounds: (rounds: number) => joined(rounds, rounds === 1 ? 'round' : 'rounds'),
  some: (done: number, of: number) => joined(done, 'of', of),
  skipped: 'Skipped',
  /** Spoken only: what a tap on a skipped exercise does. */
  bringBack: 'Bring back',
  setLine: (n: number, numbers: string) => `${joined('Set', n)}, ${numbers}`,
  notDone: 'Not done',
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
