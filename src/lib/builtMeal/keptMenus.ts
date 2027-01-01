/**
 * BOWL-PHONE: the chains' menus on this phone, so the builder works in a shop without a signal. They stay until the
 * server names another version (no 24 hour limit, and the phone's clock has no say). The index is asked when the food
 * page opens with a signal, a menu only when its version is not the one kept. One key for each member, wiped at sign-out
 * with the rest (authActions PER_USER_KEY_PREFIXES).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { foodApi } from '../../services/api';
import { logger } from '../../utils/logger';
import { readUserCacheSync } from '../userCache';
import { readIndex, readMenu } from './readMenu';
import type { ChainEntry, Menu } from './types';

export const KEPT_MENUS_KEY_PREFIX = 'chain_menus_';

/** No chains: this server has no builder (or nothing was read yet), and the food page is as it always was. */
export interface KeptMenus { chains: ChainEntry[]; menus: Record<string, Menu> }
export const NO_MENUS: KeptMenus = { chains: [], menus: {} };

export async function readKeptMenus(userId: string): Promise<KeptMenus> {
  try {
    const raw = await AsyncStorage.getItem(KEPT_MENUS_KEY_PREFIX + userId);
    const kept = raw ? (JSON.parse(raw) as { chains?: unknown; menus?: unknown }) : null;
    const chains = readIndex(kept);
    if (!chains) return NO_MENUS;
    const menus: Record<string, Menu> = {};
    for (const [key, value] of Object.entries((kept?.menus ?? {}) as Record<string, unknown>)) {
      const menu = readMenu(value);
      if (menu) menus[key] = menu;
    }
    return { chains, menus };
  } catch (err) {
    logger.warn('ChainMenus', 'the kept menus could not be read', err);
    return NO_MENUS;
  }
}

/** Writes for the member who is signed in now, and for nobody who has left. */
async function keep(userId: string, menus: KeptMenus): Promise<void> {
  if (readUserCacheSync()?.id !== userId) return;
  try {
    await AsyncStorage.setItem(KEPT_MENUS_KEY_PREFIX + userId, JSON.stringify(menus));
  } catch (err) {
    logger.warn('ChainMenus', 'the menus could not be kept', err);
  }
}

const statusOf = (err: unknown): number | undefined => (err as { response?: { status?: number } } | null)?.response?.status;

async function askAgain(userId: string): Promise<KeptMenus> {
  const kept = await readKeptMenus(userId);
  let chains: ChainEntry[] | null;
  try {
    chains = readIndex((await foodApi.chains()).data);
  } catch (err) {
    // No answer, a busy server, a sign-in that ended: what is kept stays. Only "there is no such address" shuts the door.
    if (statusOf(err) !== 404) return kept;
    chains = null;
  }
  if (!chains) {
    if (kept.chains.length > 0) await keep(userId, NO_MENUS);
    return NO_MENUS;
  }
  const menus: Record<string, Menu> = {};
  let fetched = false;
  await Promise.all(chains.filter((c) => c.numbers).map(async (c) => {
    const old = kept.menus[c.key];
    if (old) menus[c.key] = old;
    if (old?.version === c.version) return;
    try {
      const menu = readMenu((await foodApi.chainMenu(c.key)).data);
      if (menu) { menus[c.key] = menu; fetched = true; }
    } catch (err) {
      // The old menu goes on; its version still differs, so the next opening asks again.
      logger.warn('ChainMenus', 'a menu could not be fetched', err);
    }
  }));
  const next = { chains, menus };
  if (fetched || JSON.stringify(kept.chains) !== JSON.stringify(chains)) await keep(userId, next);
  return next;
}

let asking: { userId: string; done: Promise<KeptMenus> } | null = null;

/** Asks the server for the index and for every menu that is new, and keeps them. Never rejects; calls that overlap share one. */
export function refreshMenus(userId: string): Promise<KeptMenus> {
  if (asking?.userId === userId) return asking.done;
  const mine = { userId, done: askAgain(userId).finally(() => { if (asking === mine) asking = null; }) };
  asking = mine;
  return mine.done;
}
