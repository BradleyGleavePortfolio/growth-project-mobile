/**
 * FIRST-WEEK-M, row 1: a row of a ready program begins its note for the coach: "RPE 2. WARM-UP." A client reads the same in
 * plain words. How hard to go stays, because the sentence that says when to stop speaks of it.
 */
import { READY_NOTES, careful } from '../../../testSupport/readyNotes';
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
  // Only the number was changed, to one with a half (LO on mobile#1381, N1).
  ['REPS. RPE 7.5. WORK. ', 'Effort 7.5 of 10. '],
  ['REPS. RPE 6.5-7.5. WORK. ', 'Effort 6.5 to 7.5 of 10. '],
  ['REPS. WORK. RPE 7.5. ', 'Effort 7.5 of 10. '],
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

it('half a number in the care that comes behind it reads as typed too', () => {
  expect(noteForClient('REPS. RPE 2.5. WORK. Hands on wall. Extra-care: RPE 2-2.5, one work set only.'))
    .toBe('Effort 2.5 of 10. Hands on wall. Extra-care: effort 2 to 2.5 of 10, one work set only.');
});

it('"effort 2 to 3 of 10" is never turned onto a new line or cut inside', () => {
  expect(asRead('REPS. RPE 2-3. WORK. Slow.')).toBe('Effort\u00a02\u00a0to\u00a03\u00a0of\u00a010. Slow.');
});

it('what a coach typed stays as typed, and an empty note is none', () => {
  expect(noteForClient('RPE 8. Slow on the way down.')).toBe('RPE 8. Slow on the way down.');
  expect(noteForClient('Take the WORK. band.')).toBe('Take the WORK. band.');
  for (const none of ['REPS.', 'REPS. ', '  ', null, undefined]) expect(noteForClient(none)).toBeUndefined();
});

// Fix round 1: a coach types over the words of a ready program on the page of an exercise. Only the programs' own words are put
// in plain ones. A number or an "RPE" that is not written as the programs write it: the whole note stands letter for letter.
const REST = 'Neutral grip. Stop the set before technique changes or the RPE cap is exceeded.';
it.each([
  'RPE 7.55.', 'RPE 7.3.', 'RPE 10.5.', 'RPE 0.5.', 'RPE 7.5-6.5.', 'RPE 7.5, then hold two seconds at the bottom.', 'RPE 7. 5 seconds down.', 'RPE 7,5.', 'RPE 7. 5.', 'RPE 6 to 7.', 'RPE 7 or 8.', 'RPE 7 - 8.', 'RPE 7\u20138.', 'RPE 7\u20148.', 'RPE 7-8-9.', 'RPE 8-6.', 'RPE 7/10.', 'RPE 7 of 10.', 'RPE 7 and a half.',
  'RPE 7+.', 'RPE ~7.', 'RPE7.', 'RPE: 7.', 'RPE 0.', 'RPE 11.', 'RPE 75.', '7 RPE.', 'rpe 7.', '@8.', 'RPE @8.', 'RPE.', 'RPE easy.', 'RPE 7, last set RPE 8.', 'RPE 6, 7, 8.', 'RPE 7. RPE 8.',
])('"%s" in front stands as typed', (typed) => {
  for (const note of [`${typed} WORK. ${REST}`, `WORK. ${typed} ${REST}`]) expect(noteForClient(`REPS. ${note}`)).toBe(note);
});
it.each([
  'Last set at RPE 7.5.', 'Last set RPE 7,5.', 'Last set RPE 7 to 8.', 'Last set RPE 7/10.', 'Last set RPE 8.', 'Last set RPE 8 if it feels good.', 'Keep the RPE low.', 'Go by rpe.', 'The RPE cap is 8.', 'Stay within RPE 8 to 9.', 'Extra-care: RPE 2.3, one set.',
])('"%s" behind it: the note stands as typed', (typed) => {
  const note = `RPE 5. WORK. ${REST} ${typed}`;
  expect(noteForClient(`REPS. ${note}`)).toBe(note);
});
it.each(['RPE 8. Slow on the way down.', 'WORK. Slow on the way down.', 'WORK. Go. RPE 8.', 'Slow down, 7,5 kg.', '@8, 2 reps.', 'RPE 7. PRACTICE. WORK. Slow.'])('a note of the coach\'s own, "%s", stands as typed', (typed) => {
  expect(noteForClient(`REPS. ${typed}`)).toBe(typed);
});
it('a whole number typed over the programs\' one reads in plain words, and what else the coach added stands letter for letter', () => {
  expect(noteForClient(`REPS. RPE 6-7. WORK. ${REST} Last set @8, 7,5 kg, 9/10.`))
    .toBe('Effort 6 to 7 of 10. Neutral grip. Stop the set before technique changes or the effort cap is exceeded. Last set @8, 7,5 kg, 9/10.');
  expect(noteForClient('REPS. WORK. RPE 9-10. Go.')).toBe('Effort 9 to 10 of 10. Go.');
  expect(noteForClient('REPS. RPE 5. WORK. 3 seconds down, on the carpet.')).toBe('Effort 5 of 10. 3 seconds down, on the carpet.');
});

it('every note of the ready programs reads in plain words, with all its numbers and everything else as it was', () => {
  for (const note of [...READY_NOTES, ...READY_NOTES.map(careful)]) {
    const [, head, rest] = /^\S+ ((?:(?:RPE [\d-]+|[A-Z-]+)\. )+)([^]+)$/.exec(note)!;
    const read = noteForClient(note)!;
    const level = /RPE (\d+)(?:-(\d+))?/.exec(head)!.slice(1).filter(Boolean).join(' to ');
    const part = /WARM-UP|COOLDOWN/.exec(head)?.[0];
    const start = `${part === 'WARM-UP' ? 'Warm-up, effort' : part ? 'Cool-down, effort' : 'Effort'} ${level} of 10. `;
    expect(read).toBe(start + rest.replace('RPE 2-3,', 'effort 2 to 3 of 10,').replace(/within RPE/g, 'within that effort').replace(/RPE cap/g, 'effort cap'));
    expect(read).not.toMatch(/RPE|WORK|WARM-UP|COOLDOWN|PRACTICE|MOBILITY|CONDITIONING|REPS|SECONDS/);
  }
});
