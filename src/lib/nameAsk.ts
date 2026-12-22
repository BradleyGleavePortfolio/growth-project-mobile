/**
 * NAME-ASK-M (owner rule ALM-D145, "a client shouldnt be able to have no name"): a signed-in client or coach whose
 * saved name is no real name (utils/userName) is asked for it once, on NameAskScreen. RootNavigator decides who, from
 * what this phone holds; this file reads, sends and keeps the name.
 */
import type { CurrentUser } from '../hooks/useCurrentUser';
import { authApi, usersApi } from '../services/api';
import { deletionScheduledThisSession } from '../services/deletionSchedule';
import { queryClient } from '../services/queryClient';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { errorStatus } from '../types/common';
import { logger } from '../utils/logger';
import { isAddressName, nameOrNull } from '../utils/userName';
import { NAME_MAX } from './coachConsultation/flow';
import { withStartupTimeout } from './startupTimebox';
import { patchUserCache, readUserCacheSync } from './userCache';

/** How long the save may take before the page says so and offers Not now. */
export const NAME_SAVE_MS = 15000;
/** How long GET /auth/me may take, from its start; a coach's app start waits no longer for it. */
export const NAME_READ_MS = 2000;

/**
 * No real name on this phone, unless it knows of a payment lock or a deletion on its way. RootNavigator reads it for a
 * client or a coach only: an owner has gone into the app before.
 */
export function lacksName(user: CurrentUser): boolean {
  return (
    typeof user.id === 'string' && user.id.trim() !== '' &&
    nameOrNull(user.name, user.email) === null &&
    !dunningLockoutStore.isLocked() &&
    !deletionScheduledThisSession()
  );
}

/** The typed name as the server saves it: no spaces at the ends, one between words. */
export const tidyName = (text: string): string => text.trim().replace(/\s+/g, ' ');

/** Why a tidied name is not sent. Letters are counted as the server counts them (one emoji or rare letter is one). */
export function nameProblem(name: string, email?: string): 'address' | 'long' | null {
  if (isAddressName(name, email)) return 'address';
  return Array.from(name).length > NAME_MAX ? 'long' : null;
}

/**
 * Keeps a real name in this account's cached user, which every screen that draws the person reads (and a restart).
 * Never another account's: the cached user must still be this one. True when a real name was given for it. Never throws.
 */
export async function keepOwnName(userId: string | undefined, name: string | null | undefined): Promise<boolean> {
  try {
    const cached = readUserCacheSync();
    const real = cached && cached.id === userId ? nameOrNull(name, cached.email) : null;
    if (real && real !== cached?.name) await patchUserCache({ name: real });
    return real !== null;
  } catch (err) {
    logger.warn('nameAsk', 'name not kept on this phone', err);
    return false;
  }
}

/** GET /auth/me once, bounded: a real name on the server is kept on the phone. No answer is never "nameless". */
export async function readServerName(userId: string): Promise<'named' | 'nameless' | 'unknown'> {
  try {
    const me = (await withStartupTimeout(authApi.me(), 'own name', NAME_READ_MS)).data as Partial<CurrentUser> | null;
    if (me?.id !== userId) return 'unknown';
    return (await keepOwnName(userId, me.name)) ? 'named' : 'nameless';
  } catch {
    return 'unknown';
  }
}

/**
 * PATCH /users/me/name. `done`: go on (saved, which only this account's own record says; or 409, a name is there
 * already, so it is read; or 403, the payment lock or an account being deleted, which the app shows as it does today).
 * `address`: the server's own check. `failed`: anything else, a server without the route and no answer in NAME_SAVE_MS
 * among them. The same name again is safe, and an answer that comes late is still kept.
 */
export async function saveMissingName(userId: string, name: string): Promise<'done' | 'address' | 'failed'> {
  try {
    const saving = usersApi.saveName(name).then(async (res) => {
      // A network's own web page, or anybody else's record, is no answer for this person.
      if (res.data?.id !== userId) throw new Error('not an answer for this account');
      // Lists kept on this phone still hold the person without a name: read again when next shown.
      if (await keepOwnName(userId, res.data?.name ?? name)) void queryClient.invalidateQueries();
    });
    await withStartupTimeout(saving, 'name save', NAME_SAVE_MS);
    return 'done';
  } catch (err) {
    const status = errorStatus(err);
    if (status === 409) await readServerName(userId);
    if (status === 409 || status === 403) return 'done';
    const code = (err as { response?: { data?: { code?: unknown } } }).response?.data?.code;
    return status === 400 && code === 'name_is_address' ? 'address' : 'failed';
  }
}
