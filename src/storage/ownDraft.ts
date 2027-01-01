/**
 * OWN-WORKOUT-M: the workout of the client's own that is not saved yet, with the page it stood on: kept at every tap, there again
 * after the app was closed. Swept at sign-out by its prefix (services/authActions.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OpenOwn } from '../utils/own/ownSteps';

export const OWN_DRAFT_PREFIX = 'own_workout:';

export async function loadOwnDraft(userId: string): Promise<OpenOwn | null> {
  try {
    const open = JSON.parse((await AsyncStorage.getItem(OWN_DRAFT_PREFIX + userId)) ?? 'null') as OpenOwn | null;
    return open && Array.isArray(open.w?.rounds) && typeof open.page === 'string' ? open : null;
  } catch {
    return null;
  }
}
/** Null: it is saved, or thrown away. */
export const keepOwnDraft = (userId: string, open: OpenOwn | null): Promise<void> =>
  (open ? AsyncStorage.setItem(OWN_DRAFT_PREFIX + userId, JSON.stringify(open)) : AsyncStorage.removeItem(OWN_DRAFT_PREFIX + userId));
