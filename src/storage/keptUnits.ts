/**
 * LIVE-RUN-PAGES: miles or kilometers as this phone last knew them, for the person they belong to. A distance is shown
 * without a signal too, so the setting must not fall back to miles then. Swept at sign-out by its prefix (services/authActions.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const KEPT_UNITS_PREFIX = 'kept_units:';
/** `unsent`: chosen here, and the server does not know it yet. */
export interface KeptUnits { units: 'metric' | 'imperial'; unsent?: boolean }

export async function loadKeptUnits(userId: string): Promise<KeptUnits | null> {
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(KEPT_UNITS_PREFIX + userId)) ?? 'null') as KeptUnits | null;
    return kept?.units === 'metric' || kept?.units === 'imperial' ? kept : null;
  } catch {
    return null;
  }
}
/** The page goes on when the phone refuses the write: the choice then lasts until the app is closed. */
export const keepUnits = (userId: string, kept: KeptUnits): Promise<void> => AsyncStorage.setItem(KEPT_UNITS_PREFIX + userId, JSON.stringify(kept)).catch(() => undefined);
