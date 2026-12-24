/** PLAN-DAY-DRAFT-M: the sentences about the last button of a client's day. LAST decides its word, here and nowhere else. */
const LAST = 'send' as 'send' | 'done';

type First = string | null | undefined;
const gets = (first: First, when: string) => `${first || 'Your client'} gets this when you ${when}.`;

export const wordsFor = (last: typeof LAST) => ({
  sendLabel: (first: First) => (last === 'send' ? `Send to ${first || 'your client'}` : 'Done'),
  getsOnDay: (first: First) => gets(first, last === 'send' ? 'tap Send' : 'tap Done'),
  getsOnExercise: (first: First) => gets(first, last === 'send' ? 'send the day' : 'tap Done on the day'),
});
export const { sendLabel, getsOnDay, getsOnExercise } = wordsFor(LAST);
