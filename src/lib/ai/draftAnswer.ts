/**
 * ROMAN-REFUSED-M: the one place that reads what the server said about a draft of Roman's (the coach's sheets, Ask AI, the
 * health suggestion). `askFault`: why nothing was written. `sendAnswer`: what became of the message, or of an Apply.
 * Status and code decide; "already approved" is the one message that is read, because the server gives it no code.
 */
import { aiRefusalOf, type AiRefusal } from './aiRefusal';

export type AskFault =
  | { kind: 'refusal'; refusal: AiRefusal }
  /** The coach's AI credits are used up; the day they reset, when the server sends it. */
  | { kind: 'credits'; resetsAt: string | null }
  /** Asking again gets the same answer. */
  | { kind: 'cannot' }
  | { kind: 'busy' }
  | { kind: 'passing' };

/** `unknown`: it may have gone. Only `sent`, `refused` and `notSent` are sure. */
export type SendAnswer = 'sent' | 'refused' | 'unknown' | 'notSent';

interface Answer { status?: number; data?: { message?: unknown; budget?: { period_end?: unknown } | null } | null }
const answerOf = (err: unknown): Answer => (err as { response?: Answer } | null | undefined)?.response ?? {};

export function askFault(err: unknown): AskFault {
  const refusal = aiRefusalOf(err);
  if (refusal) return { kind: 'refusal', refusal };
  const { status, data } = answerOf(err);
  if (status === 402) {
    const day = data?.budget?.period_end;
    return { kind: 'credits', resetsAt: typeof day === 'string' ? day : null };
  }
  if (status === 429) return { kind: 'busy' };
  return status === 400 || status === 403 || status === 404 || status === 422 ? { kind: 'cannot' } : { kind: 'passing' };
}

/**
 * `maybe`: the answer to an earlier try of this same draft was lost. A 401, a 404 or a 429 can come before the server looks
 * at the draft (ai-approval.service.ts, decide), so it says nothing about that earlier one.
 */
export function sendAnswer(err: unknown, maybe = false): SendAnswer {
  const { status, data } = answerOf(err);
  if (status === 403 && /already approved/i.test(String(data?.message ?? ''))) return 'sent';
  if (!status || status >= 500 || status === 409 || (maybe && (status === 401 || status === 404 || status === 429))) return 'unknown';
  return status === 403 || status === 404 ? 'refused' : 'notSent';
}
