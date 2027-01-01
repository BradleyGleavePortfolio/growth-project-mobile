/**
 * Why a coach's press gave nothing, in words: one reader for the pages that give to several (screens/coach/several) and for
 * a client's copy in the workout builder (components/coach/ai-entry/ClientCopyBar).
 */
import { errorStatus, type ApiErrorLike } from '../../types/common';
import { describeProgramFailure, isOutcomeUnknown } from '../programErrors';

export const NOT_GIVEN = 'Something went wrong. Not given.';

/** The reason of a refusal that is the same for everyone (archived, signed out, too many requests); what is not known goes on. */
export function whyRefused(err: unknown, action: string): string | undefined {
  const f = describeProgramFailure(err, action);
  return f.reference ? undefined : f.message;
}

/** The server's own words in a refusal. */
const wordsOf = (err: unknown) => {
  const data = (err as ApiErrorLike).response?.data;
  return data && typeof data === 'object' ? data.message : undefined;
};

/** The same for a workout: it is gone when the server says so, and of a 404 in other words the reason is not known. */
export function whyNoWorkout(err: unknown): string | undefined {
  if (errorStatus(err) !== 404) return whyRefused(err, 'give the workout');
  return wordsOf(err) === 'Workout plan not found' ? 'This workout was archived.' : NOT_GIVEN;
}

/**
 * GIVE-REASON-M: a workout for one client. Nothing while no answer came. `gone`: asked again, the answer stays the same.
 * For one client the server says only "Client does not belong to this coach" (403: archived, left or moved) or "Client not
 * found" (404), without a code (backend workout-builder.service.ts, assertMayGiveTo). Said here is what it says of the same
 * client on its routes for several (backend src/common/give-to-several.ts).
 */
export function whyNotThisClient(err: unknown): { line: string; gone: boolean } | undefined {
  if (isOutcomeUnknown(err)) return undefined;
  const said = wordsOf(err);
  if (said === 'Client does not belong to this coach') return { line: 'This person is not on your client list, so nothing was given.', gone: true };
  if (said === 'Client not found') return { line: 'This client account no longer exists.', gone: true };
  return { line: whyNoWorkout(err) ?? NOT_GIVEN, gone: false };
}
