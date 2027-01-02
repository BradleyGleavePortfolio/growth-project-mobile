/**
 * TWO-STEP-M: the second step at the sign-in provider (Supabase Auth): a person's factors, a new key, the check of six
 * digits, the removal. Plain requests and not supabase-js, which renews a session by itself: after the answer to a right
 * code was lost the old refresh token is refused, and only the access token that is still good gets the person on.
 *
 * Every failure leaves here as SecondStepError, a reason and nothing else: the request behind it holds the access token,
 * the six digits or the key, and none of them may reach a log line, a crash report or a page.
 */
import axios from 'axios';
import { env } from '../../config/env';

/** As long as a session's renewal may take (services/api SESSION_REFRESH_WAIT_MS). */
export const PROVIDER_WAIT_MS = 15000;
/** What the codes app calls the account. */
export const ISSUER = 'TGP Fitness';

export type SecondStepReason =
  | 'wrong_code'
  | 'too_many'
  | 'no_answer'
  /** The session behind the access token is over. */
  | 'expired'
  /** This session has not passed the step that is on. */
  | 'code_needed'
  | 'refused';

export class SecondStepError extends Error {
  constructor(readonly reason: SecondStepReason) {
    super(`second step: ${reason}`);
    this.name = 'SecondStepError';
  }
}

/** A session's pair. In memory only, until the one who holds it stores it. */
export interface TokenPair { accessToken: string; refreshToken: string }
/** A key for the codes app: as it is written down, and as the link that hands it to an app. */
export interface NewKey { factorId: string; key: string; link: string }

function reasonOf(err: unknown): SecondStepReason {
  const response = (err as { response?: { status?: number; data?: { error_code?: unknown; code?: unknown } } } | null)?.response;
  const status = response?.status;
  // No status, or a gateway in the provider's place: nobody knows what came of it.
  if (!status || status >= 500) return 'no_answer';
  const code = String(response?.data?.error_code ?? response?.data?.code ?? '');
  if (status === 429) return 'too_many';
  if (code === 'mfa_verification_failed') return 'wrong_code';
  if (code === 'insufficient_aal') return 'code_needed';
  // The question to a code runs out, and it belongs to one address: a phone that went from Wi-Fi to its own signal.
  if (code === 'mfa_challenge_expired' || code === 'mfa_ip_address_mismatch') return 'no_answer';
  if (status === 401 || status === 403) return 'expired';
  return 'refused';
}

async function ask<T>(method: 'GET' | 'POST' | 'DELETE', path: string, accessToken: string, data?: object): Promise<T> {
  try {
    const answer = await axios.request<T>({
      method,
      url: `${env.SUPABASE_URL}/auth/v1${path}`,
      timeout: PROVIDER_WAIT_MS,
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      ...(data ? { data } : {}),
    });
    return answer.data;
  } catch (err) {
    throw new SecondStepError(reasonOf(err));
  }
}

interface Factor { id: string; factor_type?: string; status?: string }
const codeFactors = async (accessToken: string): Promise<Factor[]> => {
  const person = await ask<{ factors?: Factor[] | null }>('GET', '/user', accessToken);
  return (person.factors ?? []).filter((f) => f.factor_type === 'totp');
};

/** The factor that asks for the six digits; null when the step is not on at the provider. */
export async function checkedFactor(accessToken: string): Promise<string | null> {
  return (await codeFactors(accessToken)).find((f) => f.status === 'verified')?.id ?? null;
}

/** A new key. One that was begun before and never checked goes first: the provider never shows a key twice. */
export async function newKey(accessToken: string): Promise<NewKey> {
  for (const f of await codeFactors(accessToken)) {
    if (f.status !== 'verified') await ask('DELETE', `/factors/${f.id}`, accessToken);
  }
  const made = await ask<{ id?: string; totp?: { secret?: string; uri?: string } }>('POST', '/factors', accessToken, {
    factor_type: 'totp', friendly_name: ISSUER, issuer: ISSUER,
  });
  if (!made.id || !made.totp?.secret || !made.totp.uri) throw new SecondStepError('refused');
  return { factorId: made.id, key: made.totp.secret, link: made.totp.uri };
}

async function checkOnce(accessToken: string, factorId: string, code: string): Promise<TokenPair> {
  const question = await ask<{ id?: string }>('POST', `/factors/${factorId}/challenge`, accessToken, {});
  const pair = await ask<{ access_token?: string; refresh_token?: string }>('POST', `/factors/${factorId}/verify`, accessToken, { challenge_id: question.id, code });
  if (!pair.access_token || !pair.refresh_token) throw new SecondStepError('no_answer');
  return { accessToken: pair.access_token, refreshToken: pair.refresh_token };
}

/** The six digits, for a session that has passed the step. Without an answer they go once more: a right code may be given twice. */
export async function checkCode(accessToken: string, factorId: string, code: string): Promise<TokenPair> {
  try {
    return await checkOnce(accessToken, factorId, code);
  } catch (err) {
    if (!(err instanceof SecondStepError) || err.reason !== 'no_answer') throw err;
    return checkOnce(accessToken, factorId, code);
  }
}

/** Turns the step off at the provider: every key goes. Only a session that has passed the step may. */
export async function removeKeys(accessToken: string): Promise<void> {
  for (const f of await codeFactors(accessToken)) await ask('DELETE', `/factors/${f.id}`, accessToken);
}
