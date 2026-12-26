// Small helper around Supabase auth operations.
// Keeps the supabase-js bundle out of the cold-start path — we only pull it in
// when a user actually triggers a password change (rare).
//
// Token read goes through the same secureStorage path api.ts uses, so we're
// not inventing a new auth scheme — we're calling supabase-js with the
// already-signed-in session.

import { secureStorage } from '../../src/services/secureStorage';
import { env } from '../../src/config/env';
import { isStartupTimeout, withStartupTimeout } from '../../src/lib/startupTimebox';
import { errorMessage } from '../../src/types/common';

const SUPABASE_URL = env.SUPABASE_URL;
const SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY;

/** As long as a session's refresh may take (services/api SESSION_REFRESH_WAIT_MS); then the change ends by itself. */
export const PASSWORD_CHANGE_WAIT_MS = 15000;

const SIGN_IN_AGAIN = 'Your sign-in has expired. Sign out, sign in again, then change your password.';
const NOT_REACHED = 'The app could not reach the server, so your password was not changed. Check your connection, then try again.';
const NOT_CHANGED = 'Your password was not changed. Try again in a moment.';
const SAME_PASSWORD = 'Choose a password different from your current one.';
/** The change was sent and nothing came back, so nobody can say that it was not made (the words of coach/useDraftAnswers). */
const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';

export type PasswordChange = { ok: true } | {
  ok: false;
  /** Empty: the page was left before the password was sent, so there is nothing to say. */
  message: string;
  /** Sent without an answer: this password may be the one that counts now. */
  unsure?: true;
  /** The server has this very password already. */
  same?: true;
};

/** What a page hands in with its change. */
export type PasswordPage = {
  /** True once the page was left: a password that was not sent yet stays on the phone. */
  left?: () => boolean;
  /** The server said yes after this call had ended with "No answer yet". */
  onLate?: () => void;
};

type Change = { password: string; /** An earlier try of the same password went through. */ done?: boolean };

/** The change on its way. One that was given up, by the limit or by a newer one, sends nothing more. */
let newest: Change | null = null;
/** One mark (no password) for every change that was sent and not settled by the server: while one stands, nobody can say "was not changed". */
const unsettled = new Set<object>();
/** Sent, and not ended yet. A different password waits for that end, so an older one never counts last. */
let unanswered: { password: string; end: Promise<unknown> } | null = null;

// Jest cannot run an import(): a suite sets the library itself (as in services/api), and starts clean with it.
let loadLibrary = () => import('@supabase/supabase-js');
export function __setSupabaseForTests(load: typeof loadLibrary): void {
  loadLibrary = load;
  [newest, unanswered] = [null, null];
  unsettled.clear();
}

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
  return NOT_CHANGED;
}

export async function updateSupabasePassword(newPassword: string, page: PasswordPage = {}): Promise<PasswordChange> {
  const mine: Change = newest ?? { password: newPassword };
  newest = mine;
  const result = await tryChange(mine, page);
  if (newest === mine) newest = null;
  if (mine.done) return { ok: true };
  if (!result.ok && unsettled.size && (result.message === NOT_REACHED || result.message === NOT_CHANGED)) {
    return { ok: false, message: NO_ANSWER };
  }
  return result;
}

async function tryChange(mine: Change, { left, onLate }: PasswordPage): Promise<PasswordChange> {
  const mark = {};
  let sent = false;
  let over = false;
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
    if (older && older.password !== mine.password) await older.end;
    if (newest !== mine) throw new Error('given up');
    if (left?.()) return { ok: false, message: '' };
    sent = true;
    unsettled.add(mark);
    const answer = supabase.auth.updateUser({ password: mine.password });
    const out = { password: mine.password, end: Promise.allSettled([older?.end, answer]) };
    unanswered = out;
    void out.end.then(() => { if (unanswered === out) unanswered = null; });
    const { error } = await answer;
    // No status, or a gateway in the server's place: no answer.
    if (error && (!error.status || error.status > 501)) throw error;
    const message = error ? passwordChangeFailureCopy(error) : '';
    // A yes and "the same" settle every change before it, another no this one alone.
    const open = unsettled.delete(mark);
    if (!error || message === SAME_PASSWORD) unsettled.clear();
    if (!error) {
      // After the limit it is told once: by a try of the same password that is on its way, else by the page.
      if (over && open) {
        if (newest?.password === mine.password) newest.done = true;
        else onLate?.();
      }
      return { ok: true };
    }
    return message === SAME_PASSWORD ? { ok: false, message, same: true } : { ok: false, message };
  };
  try {
    return await withStartupTimeout(change(), 'password change', PASSWORD_CHANGE_WAIT_MS);
  } catch (err) {
    over = true;
    if (sent) return { ok: false, message: NO_ANSWER, unsure: true };
    if (isStartupTimeout(err)) return { ok: false, message: NOT_REACHED };
    return { ok: false, message: passwordChangeFailureCopy({ message: errorMessage(err, '') }) };
  }
}
