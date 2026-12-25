/** What the app says of a workout the server refused: the card on Train, Finish and Edit workout.
 *  WORKOUT-OFFLINE-W ids (ctx#579 index.md "Wording needed"), approved (operator, #203-E15). */
export const REFUSAL_COPY = {
  title: 'Workout not saved', // W1
  count: (n: number) => `${n} workouts not saved`, // W14
  said: 'The server said:', // W15
  hint: 'Opens the workout', // W3
  label: (name: string, longDate: string) => `Workout not saved: ${name}, ${longDate}.`, // W31
  overline: 'Not saved', // W4
  why: (coach: string | null) => (coach
    ? `The server did not accept this workout, so it is not in your history and ${coach} has not seen it.` // W5
    : 'The server did not accept this workout, so it is not in your history.'), // W6
  sendAgain: 'Send again', // W7
  remove: 'Remove from this phone', // W8
  stays: 'It stays on this phone until you send it again or remove it. Signing out removes it.', // W9
  again: 'Not accepted again.', // W10
  confirmTitle: 'Remove this workout?', // W11
  confirmBody: (name: string, date: string) =>
    `${name} from ${date} leaves this phone. It is not in your history, so it cannot be brought back.`, // W12
  confirmRemove: 'Remove', // W13
  cancel: 'Cancel', // today's
  tell: (coach: string) => `Tell ${coach}`, // W17
  see: 'See workout', // W18
  seeBoth: 'See both', // W19
  seeAll: 'See all', // WORKOUT-REFUSAL-W4 (three or more; main's word, MoneyScreen)
  yourCoach: 'your coach', // C1-C-44
  invalid: "Part of this workout couldn't be saved.", // WORKOUT-REFUSAL-W5: WORKOUT_INVALID, in place of the validation line
  close: 'Close', // WORKOUT-REFUSAL-W6: the sheet's scrim, main's word (CheckInDraftSheet, ClientPeekSheet)
  leave: 'Leave', // WORKOUT-REFUSAL-W7: the logger's leave question after a coded refusal (ALM-D8, ruling 7209272454)
};
