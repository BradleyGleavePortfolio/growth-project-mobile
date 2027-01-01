/**
 * TWO-STEP-M: a sign-in that needs six digits waits here for them. Each way in (email, Apple, Google, a new password)
 * hands over the pair of the first step and gets back the pair of a session that has passed the second one; the page
 * (screens/auth/SecondStepScreen) stands between. Nothing is stored before that, so an app that is closed halfway is
 * signed out.
 */
import type { TokenPair } from './provider';

/** `signIn` needs the person too, which the server tells only after the step; `password` needs the session alone. */
export type SecondStepFor = 'signIn' | 'password';
export interface SecondStepPassed extends TokenPair { user?: Record<string, unknown> }
export interface SecondStepAttempt { for: SecondStepFor; first: TokenPair }

/** The page was left: nobody is signed in, and nothing is to be said. */
export class SecondStepLeftError extends Error {
  constructor() {
    super('second step left');
    this.name = 'SecondStepLeftError';
  }
}
export const isSecondStepLeft = (err: unknown): boolean => err instanceof SecondStepLeftError;

interface Waiting { attempt: SecondStepAttempt; done: (passed: SecondStepPassed | null) => void }
let waiting: Waiting | null = null;
let openPage: (() => void) | null = null;

/** AuthNavigator says how the page opens; it takes that back when it goes. */
export function secondStepOpensWith(open: () => void): () => void {
  openPage = open;
  return () => {
    if (openPage === open) openPage = null;
  };
}

/** The attempt the page is open for. */
export const secondStepAttempt = (): SecondStepAttempt | null => waiting?.attempt ?? null;

/** Ends one attempt, once: with the session, or with null when the page was left. */
export function endSecondStep(attempt: SecondStepAttempt, passed: SecondStepPassed | null): void {
  if (waiting?.attempt !== attempt) return;
  const { done } = waiting;
  waiting = null;
  done(passed);
}

export function askSecondStep(what: SecondStepFor, first: TokenPair): Promise<SecondStepPassed> {
  if (waiting) endSecondStep(waiting.attempt, null);
  return new Promise((resolve, reject) => {
    if (!openPage) {
      reject(new SecondStepLeftError());
      return;
    }
    waiting = { attempt: { for: what, first }, done: (passed) => (passed ? resolve(passed) : reject(new SecondStepLeftError())) };
    openPage();
  });
}

/**
 * The answer of a sign-in, as the way in reads it. One that asks for the second step becomes the answer of a sign-in
 * without it once the digits were right (an account that has the step on is never new); any other goes back untouched.
 */
export async function afterSecondStep<T>(answer: T, ownRefreshToken?: string | null): Promise<T> {
  const asked = answer as { second_step_required?: unknown; access_token?: string; refresh_token?: string } | null | undefined;
  if (asked?.second_step_required !== true) return answer;
  const passed = await askSecondStep('signIn', {
    accessToken: asked.access_token ?? '',
    refreshToken: asked.refresh_token ?? ownRefreshToken ?? '',
  });
  return { access_token: passed.accessToken, refresh_token: passed.refreshToken, user: passed.user, is_new_user: false } as T;
}
