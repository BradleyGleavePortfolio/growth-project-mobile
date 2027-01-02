/** RUN-LOG-M: every word of the pages that ask for a run, in one place. */
import { dayText, feltWord, hourText, longText, runKind, unitFor, unitWord, farText, type RunKind, type RunUnit, type UnitSystem } from '../../../utils/run/runLog';
import { beganOf, type RunAnswers, type Step } from '../../../utils/run/runAnswers';
import { instantDay } from '../../../utils/workout/workoutDay';

/** In a sentence nobody reads "km". */
export const longUnit = (unit: RunUnit): string => (unit === 'km' ? 'kilometers' : unitWord(unit));

export const runWords = {
  start: 'Start a run, walk or ride', log: 'Log one you did',
  which: 'Which one?', other: 'Something else', tapOne: 'Tap one.', tapToStart: 'Tap one to start.', goesOn: 'The clock goes on.',
  units: { imperial: 'Miles', metric: 'Kilometers' }, inUnits: { imperial: 'In miles', metric: 'In kilometers' },
  lastTime: (facts: string) => `Last time ${facts}`,
  when: 'When?', now: 'I am starting now', done: 'I just finished', earlier: 'Earlier',
  long: 'How long?', far: 'How far?', felt: 'How did it feel?', hour: 'When did it begin?',
  earlierToday: 'Earlier today', anotherDay: 'Another day', whichDay: 'Which day?', yesterday: 'Yesterday',
  unknown: 'I do not know', asLastTime: (far: string) => `${far}, as last time`,
  next: 'Next', skip: 'Skip', finish: 'Finish', back: 'Back', close: 'Close', progress: 'Progress',
  tooLong: 'Up to 24 hours (1,440 min)', tooFar: 'That is too far for one run. Check the point.',
  began: (hour: string) => `Began ${hour}`, pause: 'Pause', on: 'Go on', stop: 'Stop', isPaused: 'Paused',
  leaveTitle: 'The clock is running', leaveBody: 'It goes on when you leave this page or close the app.', leaveOn: 'Leave it running',
  pausedTitle: 'The clock is paused', pausedBody: 'It stays as it is when you leave this page or close the app.', leavePaused: 'Leave it paused',
  throwAway: 'Throw this away', stay: 'Stay here',
  saved: 'Saved', correct: 'Tap a number to correct it.', missing: (unit: RunUnit, long: string, far: string) => `The ${longUnit(unit)} of ${long} are missing. Tap ${far} to correct it.`,
  addFar: 'Add how far', addLong: 'Add how long', ownWords: 'Add your own words', ok: 'Done',
  sees: (coach: string, noun: string) => `${coach} can see this ${noun}.`,
  kept: (coach: string | null) => `Kept on this phone. ${coach ? `${coach} can see it` : 'It is sent'} as soon as there is a signal.`,
  refused: 'Kept on this phone. It could not be sent.',
  notKept: ['Not saved yet', 'Your answers are still here. Try once more.'] as const,
};

/** LIVE-RUN-PAGES: the words while a run is measured. What is said in bold stands first or last, as drawn. */
export const liveWords = {
  why: ({ noun }: RunKind, unit: RunUnit) => `To count your ${longUnit(unit)}, TGP needs to know where you are while you\u00a0${noun}.`,
  notKept: (coach: string | null) => `The way you take is not kept.${coach ? ` ${coach} sees how far and how long, never where.` : ''}`,
  inUse: 'TGP uses your location until you tap Stop, also with the screen off.',
  asksNext: 'Your phone asks you next. Then the clock starts.', asksNow: 'Your phone asks you next. The clock goes on.',
  finding: 'Finding you', found: 'Found you',
  soon: (unit: RunUnit) => `Your ${longUnit(unit)} start in a moment.`,
  looking: 'Still looking. If you are inside, go outside. The clock is right.',
  paused: 'Paused.', nothing: 'Nothing is counted.', rested: 'You stayed in one place for 30 min. The time since then is not counted.',
  lost: 'No signal.', standStill: (unit: RunUnit) => `Your ${longUnit(unit)} stand still. The clock goes on.`,
  youAreBack: 'You are back. The clock went on.',
  soFar: (pace: string) => `${pace} so far`,
  gap: { signal: (long: string) => `No signal for ${long}.`, closed: (long: string) => `TGP was closed for ${long}.`, unmeasured: (long: string) => `Not measured for ${long}.` },
  missing: (unit: RunUnit) => `Those ${longUnit(unit)} are missing.`,
  firstMissing: (unit: RunUnit, long: string) => `The ${longUnit(unit)} of the first ${long} are missing.`,
  refused: {
    no: 'Your location is not allowed, so only the clock runs.', rough: 'Your exact location is off, so only the clock runs.',
    off: 'Location is off on this phone, so only the clock runs.', missing: 'This phone cannot measure how far, so only the clock runs.',
  },
  tellLater: 'You can tell how far at the end.', treadmill: 'The treadmill shows how far. You can tell it at the end.', turnOn: 'Turn it on',
  notDone: 'Not done? Go on', notDonePaused: 'Not done? Go back', treadmillFar: 'How far does the treadmill say?', thenSaved: 'Then it is saved.',
  rowPaused: 'paused', rowStopped: 'not saved yet',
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
