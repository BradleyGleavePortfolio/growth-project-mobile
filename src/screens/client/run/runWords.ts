/** RUN-LOG-M: every word of the pages that ask for a run, in one place. */
import { dayText, feltWord, hourText, longText, runKind, unitFor, farText, type UnitSystem } from '../../../utils/run/runLog';
import { beganOf, type RunAnswers, type Step } from '../../../utils/run/runAnswers';
import { instantDay } from '../../../utils/workout/workoutDay';

export const runWords = {
  log: 'Log a run, walk or ride',
  which: 'Which one?', other: 'Something else',
  lastTime: (facts: string) => `Last time ${facts}`,
  when: 'When?', now: 'I am starting now', done: 'I just finished', earlier: 'Earlier',
  long: 'How long?', far: 'How far?', felt: 'How did it feel?', hour: 'When did it begin?',
  earlierToday: 'Earlier today', anotherDay: 'Another day', whichDay: 'Which day?', yesterday: 'Yesterday',
  unknown: 'I do not know', asLastTime: (far: string) => `${far}, as last time`,
  next: 'Next', skip: 'Skip', finish: 'Finish', back: 'Back', close: 'Close', progress: 'Progress',
  tooLong: 'Up to 24 hours (1,440 min)', tooFar: 'That is too far for one run. Check the point.',
  began: (hour: string) => `Began ${hour}`, pause: 'Pause', on: 'Go on', stop: 'Stop', isPaused: 'Paused',
  running: (hour: string) => `Began ${hour}, the clock is running`, pausedSince: 'The clock is paused',
  leaveTitle: 'The clock is running', leaveBody: 'It goes on when you leave this page or close the app.',
  leaveOn: 'Leave it running', throwAway: 'Throw this away', stay: 'Stay here',
  saved: 'Saved', addFar: 'Add how far', addLong: 'Add how long', ownWords: 'Add your own words', ok: 'Done',
  sees: (coach: string, noun: string) => `${coach} can see this ${noun}.`,
  kept: (coach: string | null) => `Kept on this phone. ${coach ? `${coach} can see it` : 'It is sent'} as soon as there is a signal.`,
  refused: 'Kept on this phone. It could not be sent.',
  notKept: ['Not saved yet', 'Your answers are still here. Try once more.'] as const,
};

/** One part of the sentence over a question, and the question it answers. */
export interface Said { step: Step; text: string }
/** The answers so far, as one sentence: "Outdoor run, today 6:30 pm, 28 min". What is not known is left out. */
export function saidSoFar(a: RunAnswers, system: UnitSystem, now = Date.now()): Said[] {
  const kind = runKind(a.kind);
  if (!kind) return [];
  const began = beganOf(a);
  const day = a.when === 'earlier' ? a.hour?.day : undefined;
  const hour = began !== null ? `${dayText(day ?? instantDay(began), now)} ${hourText(began)}` : day ? dayText(day, now) : a.when === 'done' ? 'just now' : '';
  return [
    { step: 'kind' as const, text: kind.word },
    ...(hour ? [{ step: began === null && !day ? 'when' as const : 'hour' as const, text: hour }] : []),
    ...(a.seconds ? [{ step: 'long' as const, text: longText(a.seconds) }] : []),
    ...(a.meters ? [{ step: 'far' as const, text: farText(a.meters, unitFor(kind, system)) }] : []),
    ...(a.felt ? [{ step: 'felt' as const, text: feltWord(a.felt) ?? '' }] : []),
  ];
}
