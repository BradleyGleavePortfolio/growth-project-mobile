/**
 * FIRST-WEEK-M, row 1: a row of a ready program begins its note for the coach: "RPE 2. WARM-UP." A client reads the same in
 * plain words. How hard to go stays, because the sentence that says when to stop speaks of it.
 */
import { noteForClient as asRead, noteForCoach } from '../exerciseNote';

const noteForClient = (notes: string | null | undefined) => asRead(notes)?.replace(/\u00a0/g, ' ');

const SQUAT = 'Unloaded regression only: hands on a fixed support, small comfortable squat toward a stable chair against a wall; no barbell and no depth target. Stop if painful or unsteady.';

it.each([
  ['REPS. RPE 3. WORK. ', 'Effort 3 of 10. '],
  ['REPS. RPE 2. WARM-UP. ', 'Warm-up, effort 2 of 10. '],
  ['SECONDS. RPE 1-2. COOLDOWN. ', 'Cool-down, effort 1 to 2 of 10. '],
  ['REPS. RPE 2-3. PRACTICE. ', 'Effort 2 to 3 of 10. '],
  ['REPS. RPE 2. MOBILITY. ', 'Effort 2 of 10. '],
  ['SECONDS. RPE 3-4. CONDITIONING. ', 'Effort 3 to 4 of 10. '],
  ['REPS. WORK. RPE 4-5. ', 'Effort 4 to 5 of 10. '],
  ['REPS. RPE 2. ', 'Effort 2 of 10. '],
])('"%s" reads "%s"', (start, reads) => {
  expect(noteForClient(start + SQUAT)).toBe(reads + SQUAT);
  expect(noteForCoach(start + SQUAT)).toBe(start.replace(/^\S+ /, '') + SQUAT);
});

it('the letters RPE stand nowhere in it, also not where a sentence says when to stop', () => {
  expect(noteForClient('REPS. RPE 4-5. WORK. Neutral grip. Stop the set before technique changes or the RPE cap is exceeded.'))
    .toBe('Effort 4 to 5 of 10. Neutral grip. Stop the set before technique changes or the effort cap is exceeded.');
  expect(noteForClient('REPS. RPE 2. WORK. Practise until all reps are comfortable and within RPE. Skip for wrist pain.'))
    .toBe('Effort 2 of 10. Practise until all reps are comfortable and within that effort. Skip for wrist pain.');
  expect(noteForClient('REPS. RPE 2-3. WORK. Hands on wall. Extra-care: RPE 2-3, one work set only.'))
    .toBe('Effort 2 to 3 of 10. Hands on wall. Extra-care: effort 2 to 3 of 10, one work set only.');
});

it('"effort 2 to 3 of 10" is never turned onto a new line or cut inside', () => {
  expect(asRead('REPS. RPE 2-3. WORK. Slow.')).toBe('Effort\u00a02\u00a0to\u00a03\u00a0of\u00a010. Slow.');
});

it('what a coach typed stays as typed, and an empty note is none', () => {
  expect(noteForClient('RPE 8. Slow on the way down.')).toBe('RPE 8. Slow on the way down.');
  expect(noteForClient('Take the WORK. band.')).toBe('Take the WORK. band.');
  for (const none of ['REPS.', 'REPS. ', '  ', null, undefined]) expect(noteForClient(none)).toBeUndefined();
});
