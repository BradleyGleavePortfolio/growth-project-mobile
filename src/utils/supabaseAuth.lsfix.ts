// Small helper around Supabase auth operations.
// Keeps the supabase-js bundle out of the cold-start path — we only pull it in
// when a user actually triggers a password change (rare).
//
// Token read goes through the same secureStorage path api.ts uses, so we're
// not inventing a new auth scheme — we're calling supabase-js with the
// already-signed-in session.

import { secureStorage } from '../services/secureStorage';
import { env } from '../config/env';
import { isStartupTimeout, withStartupTimeout } from '../lib/startupTimebox';
import { errorMessage } from '../types/common';

const SUPABASE_URL = env.SUPABASE_URL;
const SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY;

/** As long as a session's refresh may take (services/api SESSION_REFRESH_WAIT_MS); then the change ends by itself. */
export const PASSWORD_CHANGE_WAIT_MS = 15000;

const SIGN_IN_AGAIN = 'Your sign-in has expired. Sign out, sign in again, then change your password.';
const NOT_REACHED = 'The app could not reach the server, so your password was not changed. Check your connection, then try again.';
const SAME_PASSWORD = 'Choose a password different from your current one.';
/** The change was sent and nothing came back, so nobody can say that it was not made (the words of coach/useDraftAnswers). */
const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';

export type PasswordChange = { ok: true } | {
  ok: false;
  message: string;
  /** Sent without an answer: this password may be the one that counts now. */
  unsure?: true;
  /** The server has this very password already. */
  same?: true;
};

// Jest cannot run an import(): a suite sets the library itself (as in services/api).
let loadLibrary = () => import('@supabase/supabase-js');
export function __setSupabaseForTests(load: typeof loadLibrary): void {
  loadLibrary = load;
}

/** The newest change. One that was given up, by the limit or by a newer one, sends nothing more. */
let newest: object | null = null;
/** Sent, and not ended yet. A different password waits for that end, so an older one never counts last. */
/** A change was sent and nobody knows yet what became of it: until that is known nothing says "was not changed". */
let doubt = false;
const told = (message: string): string => (doubt && message.includes('was not changed') ? NO_ANSWER : message);
let unanswered: { password: string; end: Promise<unknown> } | null = null;

/**
 * Plain words for a refused password change, read from the Supabase error
 * code and status (never the provider's raw text). Used by client and coach
 * Settings.
 */
export function passwordChangeFailureCopy(error: { code?: string; status?: number; message?: string }): string {
  const code = error.code ?? '';
  const text = `${code} ${error.message ?? ''}`.toLowerCase();
  if (code === 'same_password' || text.includes('different from the old')) {
    return SAME_PASSWORD;
  }
  if (code === 'weak_password' || text.includes('weak')) {
    return 'Choose a stronger password: at least 8 characters, with an uppercase letter, a number and a special character.';
  }
  if (code === 'reauthentication_needed' || text.includes('reauthenticat')) {
    return 'For your security, sign out, sign in again, then change your password.';
  }
  if (error.status === 429 || code === 'over_request_rate_limit' || text.includes('rate limit')) {
    return 'Too many attempts. Wait a few minutes, then try again.';
  }
  if (error.status === 401 || error.status === 403 || /session|jwt|token|not authenticated/.test(text)) {
    return SIGN_IN_AGAIN;
  }
  if (/network|fetch|timeout|offline/.test(text)) {
    return NOT_REACHED;
  }
  return 'Your password was not changed. Try again in a moment.';
}

export async function updateSupabasePassword(newPassword: string): Promise<PasswordChange> {
  const mine = {};
  newest = mine;
  let sent = false;
  const change = async (): Promise<PasswordChange> => {
    const [accessToken, refreshToken] = await Promise.all([
      secureStorage.getItem('supabase_token'),
      secureStorage.getItem('supabase_refresh_token'),
    ]);
    if (!accessToken) {
      return { ok: false, message: SIGN_IN_AGAIN };
    }

    const { createClient } = await loadLibrary();
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    if (refreshToken) {
      // Hydrate session so updateUser can authorize; supabase-js uses
      // the current session's access_token internally.
      const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (error) return { ok: false, message: passwordChangeFailureCopy(error) };
    }

    const older = unanswered;
    if (older && older.password !== newPassword) await older.end;
    if (newest !== mine) throw new Error('given up');
    sent = true;
    const answer = supabase.auth.updateUser({ password: newPassword });
    const out = { password: newPassword, end: Promise.allSettled([older?.end, answer]) };
    unanswered = out;
    void out.end.then(() => { if (unanswered === out) unanswered = null; });
    const { error } = await answer;
    if (!error) return { ok: true };
    // No status, or a gateway in the server's place: no answer.
    if (!error.status || error.status > 501) throw error;
    const message = passwordChangeFailureCopy(error);
    return message === SAME_PASSWORD ? { ok: false, message, same: true } : { ok: false, message };
  };
  try {
    const said = await withStartupTimeout(change(), 'password change', PASSWORD_CHANGE_WAIT_MS);
    if (said.ok || said.same) doubt = false;
    return said.ok ? said : { ...said, message: told(said.message) };
  } catch (err) {
    if (newest === mine) newest = null;
    if (sent) {
      doubt = true;
      return { ok: false, message: NO_ANSWER, unsure: true };
    }
    if (isStartupTimeout(err)) return { ok: false, message: unanswered ? NO_ANSWER : told(NOT_REACHED) };
    return { ok: false, message: told(passwordChangeFailureCopy({ message: errorMessage(err, '') })) };
  }
}
