/**
 * What the app says about a coach and a client's chats with Roman (CRISIS-APP-COPY; ROMAN-QUIET-M, owner #DYN-E66).
 * One function, `romanPrivacyText`, decides for all four places (Trust Center "Who can see your data", Your
 * conversations with Roman, Roman's chat before the first question, Settings > Roman and AI) from the last answer of GET /me/feature-flags:
 * - `roman_crisis_alert` is in the answer: the coach is alerted. The exception follows the promise and, while the key
 *   is true and the last read did not fail, the crisis sentence follows the exception (owner #CRISIS-WORDING).
 * - the answer has no such key: nobody is alerted any more, so neither sentence is said, whoever wrote the text.
 * - no answer yet: the app cannot know, so it makes neither the promise nor the exception.
 * The two sentences are word for word the backend's (src/roman/roman.feature.ts) and stand nowhere else in the app.
 */
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useFeatureFlags } from '../hooks/useFeatureFlags';
import { isCoachLikeRole } from './roleSelectionGate';

export const ROMAN_SAFETY_EXCEPTION =
  'One exception: if Roman sends you an urgent medical safety reply or an eating-disorder safety reply, your coach sees the message that prompted it, so they can check in with you.';

export const ROMAN_CRISIS_TOLD_SENTENCE =
  'If Roman sends you a crisis safety reply, your coach is told that it happened, but not what you wrote, so they can check in with you.';

/** 'crisis' / 'on': the key is there (true, for a client with a coach / else); 'off': it is not; 'unknown': no answer yet. */
export type CoachAlert = 'crisis' | 'on' | 'off' | 'unknown';

/** Follows every later answer (useFeatureFlags reads again when the app comes back); a failed read keeps the last one. */
export function useCoachAlert(): CoachAlert {
  const user = useCurrentUser();
  const { flags, data } = useFeatureFlags();
  if (!data?.flags) return 'unknown';
  if (!('roman_crisis_alert' in data.flags)) return 'off';
  // FIX725: only a client with a coach reads the crisis sentence; `flags` reads false after a failed read.
  return flags.roman_crisis_alert && user?.coach_id && !isCoachLikeRole(user.role) ? 'crisis' : 'on';
}

/** Each sentence with its own end mark (a split without lookbehind, for Hermes). */
export function sentencesOf(text: string): string[] {
  return text.replace(/([.!?])\s+/g, '$1\n').split('\n');
}

/** A promise that the coach does not see Roman chats (v4, v5, the chats intro, Trust & Privacy). */
const COACH_DOES_NOT_SEE = /never sees|private from your coach|^Not your coach/;
/** The line in Roman's chat, read as a whole: the coach's name in it may hold a full stop. */
const CHAT_LINE = / never sees this chat\.$/;

/** `text` as true as `alert` allows; '' when nothing of it is left. Text without a promise is returned as it is. */
export function romanPrivacyText(text: string, alert: CoachAlert): string {
  const alerted = alert === 'on' || alert === 'crisis';
  if (CHAT_LINE.test(text)) {
    return alerted ? text.replace(/\.$/, ', with one safety exception.') : alert === 'off' ? text : '';
  }
  const parts = sentencesOf(text);
  if (!alerted) {
    const untrue = (s: string) =>
      s === ROMAN_SAFETY_EXCEPTION || s === ROMAN_CRISIS_TOLD_SENTENCE || (alert === 'unknown' && COACH_DOES_NOT_SEE.test(s));
    return parts.some(untrue) ? parts.filter((s) => !untrue(s)).join(' ') : text;
  }
  const i = parts.findIndex((s) => COACH_DOES_NOT_SEE.test(s));
  if (i < 0 || text.includes(ROMAN_SAFETY_EXCEPTION)) return text;
  const promise = /[.!?]$/.test(parts[i]) ? parts[i] : `${parts[i]}.`;
  const added = alert === 'crisis' ? [ROMAN_SAFETY_EXCEPTION, ROMAN_CRISIS_TOLD_SENTENCE] : [ROMAN_SAFETY_EXCEPTION];
  return [...parts.slice(0, i), promise, ...added, ...parts.slice(i + 1)].join(' ');
}
