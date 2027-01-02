/**
 * The day a coach last had the brief open on this phone: one mark for each account, kept through a sign-out (the same day
 * never opens it twice) and removed with a deleted account (authActions deletedAccountKeys).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getTodayString } from '../../../utils/date';
import { logger } from '../../../utils/logger';

/** Before this hour on the phone's clock it is still last night. */
const MORNING = 4;
const NOON = 12;
export const morningHasCome = (): boolean => new Date().getHours() >= MORNING;
/** The brief says "Good morning" and its counts are the morning's: from noon on it waits on its card. */
export const isMorning = (): boolean => morningHasCome() && new Date().getHours() < NOON;

export const briefOpenedKey = (coachId: string): string => `tgp.coachBrief.opened.v1:${coachId}`;

/** A brief read in the night does not count for the morning. */
export async function markBriefOpened(coachId: string): Promise<void> {
  if (!morningHasCome()) return;
  try {
    await AsyncStorage.setItem(briefOpenedKey(coachId), getTodayString());
  } catch (err) {
    logger.warn('briefOpened', 'failed to keep the day', err);
  }
}
