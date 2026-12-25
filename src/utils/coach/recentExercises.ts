/**
 * BUILDER-PICKER-M: the exercises a coach added last, the newest first, on this phone and for this account. Only their ids are
 * kept, under a key that holds the account's id; signing out clears it with the rest of prefsStorage (clearAllStorage).
 */
import { readUserCache } from '../../lib/userCache';
import { prefsStorage } from '../../storage/mmkv';

const MOST = 8;
const keyOf = async () => { const id = (await readUserCache())?.id; return id ? `coach.recent_exercises:${id}` : null; };

export async function readRecentExercises(): Promise<string[]> {
  try {
    const key = await keyOf();
    const kept: unknown = JSON.parse((key && (await prefsStorage.getStringAsync(key))) || '[]');
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string').slice(0, MOST) : [];
  } catch {
    return [];
  }
}

/** `added` in the order of the ticks: the last of them is the newest. */
export async function keepRecentExercises(added: string[]): Promise<void> {
  try {
    const key = await keyOf();
    if (key) await prefsStorage.set(key, JSON.stringify([...new Set([...added].reverse().concat(await readRecentExercises()))].slice(0, MOST)));
  } catch {
    // No room on the phone: the exercises are in the workout all the same.
  }
}
