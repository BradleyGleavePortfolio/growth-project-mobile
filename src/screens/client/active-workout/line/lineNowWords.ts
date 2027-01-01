/** LINE-NOW-M: the words of Now and Rest that lineWords does not have. A file of its own while the pages are built side by side. */
import type { SessionSet } from '../types';
import type { SetNumbers } from './lineModel';
import type { NumberField } from './LitNumbers';
import { numbersLine, numbersSpoken } from './lineWords';

const lastTime = (words: string) => `Last time ${words}`;

export const lineNowWords = {
  /** The numbers can be tapped. */
  change: (numbers: string) => `${numbers}. Change`,
  weightField: (n: number) => `Set ${n} weight in pounds`,
  countField: (n: number, timed: boolean) => `Set ${n} ${timed ? 'seconds' : 'reps'}`,
  addRest: '+30 sec',
  addRestSpoken: 'Add 30 seconds to rest timer',
  changeSet: (n: number) => `Change set ${n}`,
  /** Behind the dots, with more than one to choose from. */
  changeSets: 'Change set',
  /** The second of a pair: "Then Push-up, 8 times". */
  then: (exercise: string, numbers: SetNumbers) => ({ text: `Then ${exercise}, ${numbersLine(numbers)}`, spoken: `Then ${exercise}, ${numbersSpoken(numbers)}` }),
};

/**
 * "Last time 30 lb": the count only when it was less than today's, or when there was no weight. Spoken, it is always there.
 * `names`: the numbers that stand in the line, which are the ones a tap on it gives. `whole`: both, whatever today's are.
 */
export function lastTimeWords(last: SessionSet, now: SetNumbers, whole = false): { text: string; spoken: string; names: readonly NumberField[] } {
  const then: SetNumbers = { ...now, weight: last.weight, reps: last.reps, bw: !(last.weight > 0) };
  const names: NumberField[] = then.bw ? ['reps'] : last.reps >= now.reps && !whole ? ['weight'] : ['weight', 'reps'];
  const line = numbersLine(then);
  return {
    text: lastTime(names.includes('reps') ? line : line.split(', ')[0]),
    spoken: lastTime(numbersSpoken(then)),
    names,
  };
}
