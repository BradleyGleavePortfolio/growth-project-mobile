/**
 * AGE-PART-1 (#CABO-E78): the age range of the phone's store account, behind `featureFlags.storeAge` (off).
 *
 * The native part (modules/store-age) asks Google or Apple, and only where the store says that a law applies. It hands
 * over two numbers; what they mean is decided here. Under 16 gets the stop page (StoreAgeStop); everybody else sees
 * nothing of it, and with no answer the typed date of birth counts, as before. Nobody waits for the answer.
 *
 * Nothing leaves the phone. Kept on it, for the phone and not for an account: 'done' after an adult answer, so the store
 * is asked once, or 'stop' for under 16, so that it holds without signal too. 16 or 17 is never kept.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { featureFlags } from '../config/featureFlags';
import { logger } from '../utils/logger';
import { MIN_CLIENT_AGE } from './ageGate';

export const STORE_AGE_KEY = 'store_age';
const ADULT = 18;

/** null: the store gave no answer that settles it. */
export type StoreAge = 'under_16' | '16_or_17' | 'adult' | null;
type StoreAgeModule = { requestAge(): Promise<{ lower?: number | null; upper?: number | null } | null> };

/**
 * Google's highest age belongs to the range (13 to 15). Apple's two pages differ: the sandbox page does the same, the
 * page of `upperBound` names the age the person has not reached (16). On an iPhone both are read.
 */
export function readStoreAge(lower: number | null, upper: number | null, os: string = Platform.OS): StoreAge {
  if (lower !== null && lower >= ADULT) return 'adult';
  if (upper === null) return null;
  const apple = os === 'ios' ? 1 : 0;
  if (lower !== null && lower >= MIN_CLIENT_AGE) return upper < ADULT + apple ? '16_or_17' : null;
  return upper < MIN_CLIENT_AGE + apple ? 'under_16' : null;
}

const age = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

async function askStore(): Promise<StoreAge> {
  try {
    // Looked up here and not at the top: with the switch off nothing of it is touched. Older files do not have it.
    const answer = await requireOptionalNativeModule<StoreAgeModule>('StoreAge')?.requestAge();
    return answer ? readStoreAge(age(answer.lower), age(answer.upper)) : null;
  } catch (err) {
    logger.warn('storeAge', 'the store gave no age range', err);
    return null;
  }
}

async function onPhone<T>(what: Promise<T>): Promise<T | null> {
  try {
    return await what;
  } catch (err) {
    logger.warn('storeAge', 'phone storage failed', err);
    return null;
  }
}

/** One question for each start of the app, until an adult answer. `onStop` hears each change of the stop. */
export async function checkStoreAge(onStop: (stop: boolean) => void): Promise<void> {
  const kept = await onPhone(AsyncStorage.getItem(STORE_AGE_KEY));
  if (kept === 'done') return;
  if (kept === 'stop') onStop(true);
  const found = await askStore();
  if (found === null) return;
  onStop(found === 'under_16');
  if (found === 'under_16') await onPhone(AsyncStorage.setItem(STORE_AGE_KEY, 'stop'));
  else if (found === 'adult') await onPhone(AsyncStorage.setItem(STORE_AGE_KEY, 'done'));
  else await onPhone(AsyncStorage.removeItem(STORE_AGE_KEY));
}

/** True while the store's account on this phone is under 16. */
export function useStoreAgeStop(): boolean {
  const [stop, setStop] = useState(false);
  useEffect(() => {
    if (!featureFlags.storeAge) return undefined;
    let here = true;
    void checkStoreAge((now) => {
      if (here) setStop(now);
    });
    return () => {
      here = false;
    };
  }, []);
  return stop;
}
