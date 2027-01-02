/**
 * The words of a nudge, for every form that sends one (the client lists, the quick look, the client's page): sentences
 * that fit any client, one of them picked as the form opens, and "Write your own", which starts from the picked one so
 * that it can be changed. Nothing here sends: the form's Send does. No sentence says why somebody was away.
 */
import { useState } from 'react';
import { firstNameFor, firstNameOrNull, YOUR_COACH, type NamedPerson } from '../../../utils/userName';
import { isKnownQuiet, rosterDisplayName, trainedToday, type RosterClient } from '../../../utils/coach/clientRoster';

/** The server asks for a title of 1 to 80 letters: the coach's own first name, from the account. */
export const nudgeTitle = (coach: NamedPerson | null | undefined): string => `From ${firstNameFor(coach) ?? YOUR_COACH}`.slice(0, 80);

/** The client's first name; null for a client saved without one, or as an address. */
export const nudgeFirst = (c: RosterClient): string | null => (c.firstName?.trim() ? firstNameOrNull(rosterDisplayName(c), c.email) : null);

/**
 * `client`: the row of the coach's list, whose day stands on the page as "Last logged". Each sentence only for whom it is true:
 * "in a while" from three days on with nothing logged and nothing written, and never when no such day is known; the workout only for who has
 * trained before, and not today: who never has, or is not known to have, may have no program or still wait for the physician's OK.
 */
export function nudgeSentences(first: string | null, client: RosterClient | undefined, now: Date = new Date()): string[] {
  const week = client?.firstWeek;
  return [
    ...(client && isKnownQuiet(client, now) ? [`${first ? `${first}, ` : ''}I have not seen you here in a while. How are you?`] : []),
    ...(client?.activity?.lastWorkoutOn && !trainedToday(client, now) && (!week || week.workout) ? ['Ready for a short workout today?'] : []),
    'Is anything in the way? One line back is enough.',
  ];
}

interface State {
  sentences: string[];
  /** Which sentence is picked. */
  pick: number;
  writing: boolean;
  /** The coach's own words; null until there are some. */
  own: string | null;
}
const EMPTY: State = { sentences: [], pick: 0, writing: false, own: null };

/** One form's words. The sentences stay as they were when it opened: what the coach read is what Send sends. */
export function useNudgeWords() {
  const [w, setW] = useState<State>(EMPTY);
  return {
    ...w,
    text: w.writing ? w.own ?? '' : w.sentences[w.pick] ?? '',
    /** The form opens; `keep`: for the same client, whose own words stayed after Cancel. */
    open: (sentences: string[], keep: boolean) => setW((x) => (keep ? { ...x, sentences, pick: 0 } : { ...EMPTY, sentences })),
    choose: (pick: number) => setW((x) => ({ ...x, pick })),
    write: () => setW((x) => ({ ...x, writing: true, own: x.own ?? x.sentences[x.pick] ?? '' })),
    change: (own: string) => setW((x) => ({ ...x, own })),
    /** Back to the sentences; words that are the coach's own wait behind "Write your own". */
    stopWriting: () => setW((x) => ({ ...x, writing: false, own: x.own?.trim() && !x.sentences.includes(x.own) ? x.own : null })),
    sent: () => setW((x) => ({ ...EMPTY, sentences: x.sentences })),
  };
}
export type NudgeWords = ReturnType<typeof useNudgeWords>;
