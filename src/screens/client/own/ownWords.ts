/** OWN-WORKOUT-M: every word of the pages of an own workout, in one place. */
const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
export const nth = (i: number): string => NTH[i] ?? 'next';
export const ownWords = {
  start: 'Start your own workout', write: 'Write down what you did',
  goOn: 'Go on with your workout', openSince: (hour: string) => `Began ${hour}, not finished yet`, notFinished: 'Not finished yet',
  yours: 'Your own workout',
  saved: (day: string, hour: string | null) => (hour ? `${day}, saved ${hour}` : day),
  first: 'What comes first?', next: 'What comes next?', did: 'What did you do?', else: 'What else?', search: 'Search any exercise',
  onceMore: 'Once more', lastTime: 'Last time', other: 'Something else', soFar: (said: string) => `${said} so far`, last: (said: string) => `Last time ${said}`,
  notListed: 'Not on the list. Tap to use it anyway.', finish: 'Finish workout', all: 'That was all', onlyTime: 'Only save how long I trained',
  whichDay: 'Which day?',
  howMany: 'How many in a row?', howManyNth: (i: number) => `How many the ${nth(i)} time?`, held: 'How long did you hold it?', heldNth: (i: number) => `How long the ${nth(i)} time?`,
  heavy: 'How heavy is the weight?', wasHeavy: 'How heavy was the weight?', long: 'How long did you train?', minutes: 'How many minutes?', far: 'How far?',
  done: 'Done', forward: 'Next', save: 'Save', again: (number: string) => `${number} again`, asLast: (number: string) => `${number}, as last time`, keep: (number: string) => `Keep ${number}`,
  notCounted: 'I did not count', notTimed: 'I did not time it', noWeight: 'No weight, or not sure', none: 'No weight', unknown: 'I do not know',
  whenDone: 'Type it when you are done.', clock: 'Use a clock', begin: 'Start', stop: 'Stop',
  remove: 'Remove this one', removeAll: 'Remove this exercise', addWeight: 'Add weight', with: 'with',
  rest: 'Rest as long as you like', another: 'Another exercise',
  addLong: 'Add how long you trained', addOne: 'Add an exercise', addMany: 'Add how many', addHeld: 'Add how long', addFar: 'Add how far', tapTo: 'Tap a number or the day to change it.',
  yourCoach: 'Your coach', sees: (coach: string | null) => `${coach ? `Your coach ${coach}` : 'Your coach'} can see this workout.`, doAgain: 'Do this again', delete: 'Delete this workout',
  deleteTitle: 'Delete this workout?', deleteBody: (coached: boolean) => `It will be removed from your history${coached ? ' and from what your coach sees' : ''}.`,
  keepIt: 'Keep', deleteIt: 'Delete', notDeleted: ['Workout not deleted', 'Check the connection, then try again.'] as const,
  leaveTitle: 'This workout is still open', leaveBody: 'It is kept on this phone. You can go on with it on Train.', leaveOpen: 'Leave it open', throwAway: 'Throw this away', stay: 'Stay here',
  kept: (coach: string | null) => `Kept on this phone. ${coach ? `${coach} can see it` : 'It is sent'} as soon as there is a signal.`, refused: 'Kept on this phone. It could not be sent.',
  otherOpen: ['Another workout is still open', 'Finish it first. It waits for you on Train.'] as const,
  notKept: ['Not saved yet', 'Your workout is still here. Try once more.'] as const,
};
