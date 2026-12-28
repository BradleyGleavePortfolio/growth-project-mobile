/** LINE-NOW-M: the words of Now and Rest that lineWords does not have. A file of its own while the pages are built side by side. */
import type { SessionSet } from '../types';
import type { SetNumbers } from './lineModel';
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
};

/** "Last time 30 lb": the count only when it was less than today's, or when there was no weight. Spoken, it is always there. */
export function lastTimeWords(last: SessionSet, now: SetNumbers): { text: string; spoken: string } {
  const then: SetNumbers = { ...now, weight: last.weight, reps: last.reps, bw: !(last.weight > 0) };
  const whole = numbersLine(then);
  return {
    text: lastTime(!then.bw && last.reps >= now.reps ? whole.split(', ')[0] : whole),
    spoken: lastTime(numbersSpoken(then)),
  };
}
