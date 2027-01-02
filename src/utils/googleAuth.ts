/**
 * Google OAuth via Supabase + expo-auth-session.
 *
 * Flow:
 * 1. Open Google's consent screen in a web browser
 * 2. User picks their Google account
 * 3. Google redirects back to Supabase with an auth code
 * 4. Supabase exchanges the code for a session
 * 5. We get the access_token and user data
 */
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { secureStorage } from '../services/secureStorage';
import { afterSecondStep, isSecondStepLeft } from '../services/secondStep/ask';
// Static import (appleAuth does the same; services/api does not import this
// module, so there is no cycle). A dynamic import() cannot run in Jest, which
// left the backend-failure branches below untested (#306 fix round 2).
import { authApi } from '../services/api';
import { env } from '../config/env';
import { errorMessage } from '../types/common';
import { readInviteAttachOutcome } from '../lib/inviteAttachOutcome';
import { clearUserCache } from '../lib/userCache';
import { presentJoinFrom } from '../lib/joinPackage';
import { toAuthErrorDetail, type AuthErrorDetail } from './authErrorDetail';
import { decodeBase64Url } from './authProviders';
import {
  COACH_SIGNUP_UNAVAILABLE,
  COACH_SIGNUP_UNCONFIRMED,
  classifyCoachSignupFailure,
  isCoachSignupUnavailable,
  type IntendedRole,
} from '../lib/intendedRole';

// Ensure the browser session is completed when returning to the app
WebBrowser.maybeCompleteAuthSession();

// Security: Supabase URL + anon key are now read from env (see config/env.ts)
// instead of being duplicated here and in services/api.ts.
const SUPABASE_URL = env.SUPABASE_URL;
const SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY;

export interface GoogleAuthResult {
  success: boolean;
  access_token?: string;
  user?: {
    id: string;
    email: string;
    name: string;
    role?: string;
    coach_id?: string;
  };
  is_new_user?: boolean;
  error?: string;
  /**
   * 'coach_signup_unavailable' (C13): the backend refused `intended_role`
   * before any handler ran, so no account row was created. Not a success;
   * the Supabase session is dropped so the next attempt starts clean.
   */
  error_code?: typeof COACH_SIGNUP_UNAVAILABLE | typeof COACH_SIGNUP_UNCONFIRMED;
  /**
   * True when the backend answered /auth/google and `user` / `is_new_user`
   * come from that answer. Since #306 r7 every success is a server answer
   * (the legacy provisional-user fallback is gone: a backend failure is
   * returned as a failure with `error_detail`); `false` is no longer
   * produced and callers treat it as not confirmed.
   */
  server_confirmed?: boolean;
  /**
   * Set when the caller passed an invite code and the backend did not
   * attach it (no `coach_id` on the returned user, dedicated attach call
   * failed too). The code is returned so the caller can carry it to the
   * RoleSelection retry step instead of dropping it.
   */
  invite_attached?: boolean;
  invite_code?: string;
  /** Server reason when it reported `invite_attached:false` (safe code, not copy). */
  invite_attach_error?: string;
  /**
   * #306 r4: the Google account's email, returned with
   * `coach_signup_unconfirmed` so the unconfirmed-attempt marker is scoped to
   * this identity (lib/coachSignupAttempt), not to every Google sign-in.
   */
  provider_email?: string;
  /**
   * #306 r6 (Sol C-306-5): the stable id of this Google sign-in (the Supabase
   * auth user id). Returned on success and on coach outcomes so the
   * unconfirmed-attempt marker matches this Google account only.
   */
  provider_subject?: string;
  /**
   * #306 r6 (Sol B-306-5): the backend failure, sanitised (status, machine
   * code, request id) so screens can map and report it.
   */
  error_detail?: AuthErrorDetail;
  /**
   * GOOGLE-SIGNIN-DIRECT-M (#ALM-E109): the account check found no TGP
   * account, so nothing was made. The Google session is kept for
   * completeGoogleSignup (or dropped by cancelGoogleSignup); no user is cached.
   */
  needs_role?: boolean;
}

export interface GoogleAuthOptions {
  // When set, the invite code is forwarded to /auth/google so the backend can
  // attach the new (or existing) user to the right coach during the upsert.
  inviteCode?: string;
  /**
   * Signup role choice (C13). Pass only when the live signup policy
   * advertises `role_choice`. Omitted from the request when an invite code
   * is present (always client).
   */
  intendedRole?: IntendedRole;
  /** B-SHARE-127: sent with the invite code only when the screen showed the coach-sharing sentence. */
  coachSharingNotice?: string;
  /**
   * GOOGLE-SIGNIN-DIRECT-M: ask /auth/google first (create_account:false). Only
   * when the policy advertises provider_account_check: an older server answers
   * 400 to the field.
   */
  checkAccount?: boolean;
}

// GOOGLE-SIGNIN-DIRECT-M (#ALM-E109, #203-E164): the Google session between the
// account check and the role pick. Memory only; its tokens stay in SecureStore
// (no user_data) until completeGoogleSignup or cancelGoogleSignup.
interface GoogleSession {
  accessToken: string;
  refreshToken: string | null;
  expiresAt?: number;
  supaUser: { id: string; email?: string };
}
let keptGoogleSession: GoogleSession | null = null;

// GOOGLE-FOLLOWUP-M (m#1084 N): the kept session lives in memory only, so an app closed on the role step (or during
// its check or create) cannot finish it. This note names the sign-up's Google user until it ends; the next launch
// then drops its stored tokens (dropUnfinishedGoogleSignup), so the phone starts cleanly signed out.
const UNFINISHED_SIGNUP_KEY = 'google_signup_unfinished';

/** The sign-up has ended (signed in, failed, or cancelled): nothing is left for the next launch. */
async function settleGoogleSignup(result: GoogleAuthResult): Promise<GoogleAuthResult> {
  if (!result.needs_role) await AsyncStorage.removeItem(UNFINISHED_SIGNUP_KEY).catch(() => undefined);
  return result;
}

/**
 * GOOGLE-FOLLOWUP-M: run when this module loads, at every app start. Drops the tokens an unfinished Google sign-up
 * left (the same keys cancelGoogleSignup drops), only while they are still that sign-up's (the stored token's user
 * is the noted one) and no user was cached for them. This run's own open role step is never touched.
 */
export async function dropUnfinishedGoogleSignup(): Promise<void> {
  try {
    const noted = await AsyncStorage.getItem(UNFINISHED_SIGNUP_KEY);
    if (!noted || keptGoogleSession) return;
    const token = await secureStorage.getItem('supabase_token');
    const payload = token ? decodeBase64Url(token.split('.')[1] ?? '') : null;
    const sub: unknown = payload ? (JSON.parse(payload) as { sub?: unknown }).sub : undefined;
    if (sub === noted && !(await AsyncStorage.getItem('user_data'))) {
      await secureStorage.removeItem('supabase_token');
      await secureStorage.removeItem('supabase_refresh_token');
    }
    await AsyncStorage.removeItem(UNFINISHED_SIGNUP_KEY);
  } catch {
    // Storage unreadable: the next launch tries again; bootstrapAuth already reads these tokens as signed out.
  }
}
void dropUnfinishedGoogleSignup();

export async function signInWithGoogle(options: GoogleAuthOptions = {}): Promise<GoogleAuthResult> {
  keptGoogleSession = null;
  return settleGoogleSignup(await googleSignIn(options));
}

/**
 * GOOGLE-SIGNIN-DIRECT-M: makes the account after the Login role step, with
 * {token, intended_role, create_account:true}, on the kept session (refreshed
 * when it expires within 60 s), else after asking Google again. Results and
 * failures are signInWithGoogle's.
 */
export async function completeGoogleSignup(role: IntendedRole): Promise<GoogleAuthResult> {
  const kept = keptGoogleSession;
  keptGoogleSession = null;
  const session = kept ? await freshGoogleSession(kept) : null;
  // A token that cannot be used is dropped, never posted.
  if (!session) await cancelGoogleSignup();
  return settleGoogleSignup(await googleSignIn({ intendedRole: role }, { session }));
}

/** GOOGLE-SIGNIN-DIRECT-M: the role step was left; nothing was made. Drops the kept session. */
export async function cancelGoogleSignup(): Promise<void> {
  keptGoogleSession = null;
  await AsyncStorage.removeItem(UNFINISHED_SIGNUP_KEY).catch(() => undefined);
  await secureStorage.removeItem('supabase_token').catch(() => undefined);
  await secureStorage.removeItem('supabase_refresh_token').catch(() => undefined);
  await AsyncStorage.removeItem('user_data').catch(() => undefined);
}

async function freshGoogleSession(kept: GoogleSession): Promise<GoogleSession | null> {
  if (kept.expiresAt !== undefined && kept.expiresAt - Date.now() / 1000 > 60) return kept;
  if (!kept.refreshToken) return null;
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data, error } = await supabase.auth.refreshSession({ refresh_token: kept.refreshToken });
    if (error || !data.session) return null;
    return {
      ...kept,
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token || null,
      expiresAt: data.session.expires_at,
    };
  } catch {
    return null;
  }
}

// Opens Google's account chooser and sets the Supabase session.
async function openGoogleSession(): Promise<GoogleSession | GoogleAuthResult> {
  // Build the redirect URI that Expo will use to return to our app
  const redirectUri = AuthSession.makeRedirectUri({
    scheme: 'tgp',
    path: 'auth/callback',
  });

  // Construct Supabase OAuth URL
  const supabaseAuthUrl =
    `${SUPABASE_URL}/auth/v1/authorize?provider=google` +
    `&redirect_to=${encodeURIComponent(redirectUri)}` +
    // GOOGLE-SIGNIN-DIRECT-M (#ALM-E109): always Google's account chooser (as googleReauth).
    '&prompt=select_account';

  // Open the browser for Google sign-in. GOOGLE-FOLLOWUP-M (#ALM-E135): a private
  // window on iPhone, so iOS shows no "Wants to Use ... to Sign In" box first
  // (it shares no Safari sign-ins; Android ignores the option).
  const result = await WebBrowser.openAuthSessionAsync(
    supabaseAuthUrl,
    redirectUri,
    { preferEphemeralSession: true },
  );

  if (result.type !== 'success' || !result.url) {
    return { success: false, error: 'Sign-in was cancelled' };
  }

  // Parse the tokens from the redirect URL.
  // Supabase redirects with: #access_token=xxx&refresh_token=xxx&...
  // On error Supabase redirects with: #error=access_denied&error_description=...
  // — we must surface those instead of silently showing "No access token received".
  const url = result.url;
  const hashFragment = url.split('#')[1];
  const queryFragment = url.split('?')[1]?.split('#')[0];

  // Check BOTH the hash fragment and the query string for error params — some
  // OAuth return paths put errors in the query, not the hash.
  const tryParseError = (frag: string | undefined) => {
    if (!frag) return null;
    const params = new URLSearchParams(frag);
    const err = params.get('error');
    if (!err) return null;
    const desc = params.get('error_description');
    return desc ? `${err}: ${decodeURIComponent(desc.replace(/\+/g, ' '))}` : err;
  };
  const errMsg = tryParseError(hashFragment) || tryParseError(queryFragment);
  if (errMsg) {
    return { success: false, error: errMsg };
  }

  if (!hashFragment) {
    return { success: false, error: 'No auth data received' };
  }

  const params = new URLSearchParams(hashFragment);
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');

  if (!accessToken) {
    return { success: false, error: 'No access token received' };
  }

  // Use the tokens to get the user from Supabase
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken || '',
  });

  if (sessionError || !sessionData.user) {
    return { success: false, error: sessionError?.message || 'Failed to set session' };
  }

  return {
    accessToken,
    refreshToken,
    expiresAt: sessionData.session?.expires_at,
    supaUser: sessionData.user,
  };
}

async function googleSignIn(
  options: GoogleAuthOptions,
  complete?: { session: GoogleSession | null },
): Promise<GoogleAuthResult> {
  try {
    const opened = complete?.session ?? (await openGoogleSession());
    if (!('accessToken' in opened)) return opened;
    const { accessToken, refreshToken, supaUser } = opened;
    // GOOGLE-SIGNIN-DIRECT-M: true after the role pick, false for the check, else not sent.
    const createAccount = complete ? true : options.checkAccount ? false : undefined;
    // GOOGLE-FOLLOWUP-M: noted before the tokens are stored, so a close at any point until the sign-up ends is seen.
    if (createAccount === false && supaUser.id) {
      await AsyncStorage.setItem(UNFINISHED_SIGNUP_KEY, supaUser.id).catch(() => undefined);
    }

    try {
      // Now call our backend to upsert the user in our DB. The token goes in the body.
      const args = [accessToken, options.inviteCode, options.intendedRole, options.coachSharingNotice] as const;
      const response =
        createAccount === undefined
          ? await authApi.googleAuth(...args)
          : await authApi.googleAuth(...args, createAccount);
      // TWO-STEP-M: the six digits first, where this account asks for them. Then this is the answer of a session that
      // has passed them, with its own pair; otherwise the pair Google's sign-in gave stays.
      const answer = await afterSecondStep(response.data, refreshToken);
      const passed = answer === response.data ? { access: accessToken, refresh: refreshToken } : { access: answer.access_token as string, refresh: answer.refresh_token as string };
      // Stored only now, so an app that is closed before the server's yes is signed out. Security: SecureStore uses
      // Keychain / Keystore, not the plain SQLite/plist that AsyncStorage uses.
      await secureStorage.setItem('supabase_token', passed.access);
      if (passed.refresh) await secureStorage.setItem('supabase_refresh_token', passed.refresh);
      if (createAccount === false && response.data?.account_exists === false) {
        // No account: nothing was made. Keep the session for the role step.
        keptGoogleSession = opened;
        return { success: false, needs_role: true, ...(supaUser.id ? { provider_subject: supaUser.id } : {}) };
      }
      const { user } = answer;

      // Defensive second pass: if the backend doesn't yet support the
      // invite_code arg on /auth/google but exposes the dedicated attach
      // endpoint, forward the code there. Failure is non-fatal — sign-in
      // already succeeded; the user can re-enter the code on RoleSelection.
      // #306 r5 (Sol B-306-3): the server's own `invite_attached` decides.
      // Backend #597 answers `invite_attached:false` when it skipped the code
      // (an already-paired student keeps coach A when scanning coach B's QR;
      // a coach-like account never redeems). A `coach_id` that was already
      // there proves nothing about THIS code, so it is never read as success.
      // The legacy second pass below runs only when the field is absent.
      let inviteAttached: boolean | undefined;
      let inviteAttachError: string | undefined;
      if (options.inviteCode) presentJoinFrom(answer);
      const serverAttach = readInviteAttachOutcome(answer);
      if (options.inviteCode && serverAttach.attached !== null) {
        inviteAttached = serverAttach.attached;
        if (!inviteAttached) inviteAttachError = serverAttach.reason ?? undefined;
      } else if (options.inviteCode) {
        // Legacy backend without the field. An existing coach is not proof
        // that this code attached, and attaching over it could re-parent, so
        // it is reported as not attached (the retry step offers "Keep my
        // current coach"); otherwise the dedicated attach endpoint is tried.
        inviteAttached = false;
        if (!user?.coach_id) {
          try {
            const attach = await authApi.attachInviteCode(options.inviteCode);
            const coachId = (attach?.data as { coach_id?: unknown } | undefined)?.coach_id;
            if (typeof coachId === 'string' && user) user.coach_id = coachId;
            inviteAttached = typeof coachId === 'string';
          } catch {
            inviteAttached = false;
          }
        }
      }

      // SIGNIN-MARK-FOLLOWUP-M: the user cache reads this key only when it holds nobody, so an account that stopped at
      // the role step is dropped first; else the role step would work on that person's identity.
      await clearUserCache();
      await AsyncStorage.setItem('user_data', JSON.stringify(user));

      return {
        success: true,
        access_token: passed.access,
        user,
        is_new_user: answer.is_new_user,
        server_confirmed: true,
        ...(supaUser.id ? { provider_subject: supaUser.id } : {}),
        ...(typeof inviteAttached === 'boolean'
          ? { invite_attached: inviteAttached, invite_code: options.inviteCode }
          : {}),
        ...(inviteAttachError ? { invite_attach_error: inviteAttachError } : {}),
      };
    } catch (backendErr) {
      // TWO-STEP-M: the page that asks for the six digits was left. Nothing was stored, and nothing is said.
      if (isSecondStepLeft(backendErr)) return { success: false, error: 'Sign-in was cancelled' };
      if (isCoachSignupUnavailable(backendErr)) {
        // C13: the coach request was refused before any handler ran. Do not
        // present this as a signed-in client; drop the provider session.
        await secureStorage.removeItem('supabase_token').catch(() => undefined);
        await secureStorage.removeItem('supabase_refresh_token').catch(() => undefined);
        return {
          success: false,
          error: 'Coach sign-up is not available right now',
          error_code: COACH_SIGNUP_UNAVAILABLE,
          // #306 r5 (Sol B-306-1): lets the screen check this sign-in's
          // earlier unconfirmed attempt before it says "No account was created".
          ...(supaUser.email ? { provider_email: supaUser.email } : {}),
          ...(supaUser.id ? { provider_subject: supaUser.id } : {}),
          error_detail: toAuthErrorDetail(backendErr),
        };
      }
      if (options.intendedRole === 'coach' && classifyCoachSignupFailure(backendErr) === 'unconfirmed') {
        // #306 r2 (B1): a coach request whose backend call failed (5xx,
        // network, timeout) has no server answer, so
        // neither the account nor its role is known. The server may even
        // have committed before the response was lost. Never fall through to
        // the legacy "signed-in basic user" result below: that was reported
        // as a client account being created. Drop the provisional provider
        // session and local user cache, and return a truthful failure. A
        // retry with the same Google account is safe: if the server did
        // create the account, /auth/google answers with it and its role.
        await secureStorage.removeItem('supabase_token').catch(() => undefined);
        await secureStorage.removeItem('supabase_refresh_token').catch(() => undefined);
        await AsyncStorage.removeItem('user_data').catch(() => undefined);
        return {
          success: false,
          error: 'Could not confirm the coach account',
          error_code: COACH_SIGNUP_UNCONFIRMED,
          ...(supaUser.email ? { provider_email: supaUser.email } : {}),
          ...(supaUser.id ? { provider_subject: supaUser.id } : {}),
          error_detail: toAuthErrorDetail(backendErr),
        };
      }
      // #306 r7 (Sol B-306-5): any other backend failure is a failure too.
      // The old fallback returned `success:true` with a provisional Supabase
      // user (`server_confirmed:false`), which entered the app with no
      // account answer and dropped the status and reference. Now the
      // provisional session and cache are dropped, and the sanitised detail
      // goes to the screen, which maps it (network, unverified email, ...)
      // or shows a reference and reports it. A retry is safe: /auth/google
      // is an upsert, so an account the server did create is found.
      await secureStorage.removeItem('supabase_token').catch(() => undefined);
      await secureStorage.removeItem('supabase_refresh_token').catch(() => undefined);
      await AsyncStorage.removeItem('user_data').catch(() => undefined);
      const detail = toAuthErrorDetail(backendErr);
      return {
        success: false,
        error: detail.message || 'Google sign-in failed',
        error_detail: detail,
        ...(supaUser.email ? { provider_email: supaUser.email } : {}),
        ...(supaUser.id ? { provider_subject: supaUser.id } : {}),
      };
    }
  } catch (err) {
    return {
      success: false,
      error: errorMessage(err) || 'Google sign-in failed',
      error_detail: toAuthErrorDetail(err),
    };
  }
}
