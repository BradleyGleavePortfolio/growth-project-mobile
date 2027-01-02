/**
 * Who agreed to the community guidelines on this phone. Kept across sign-out on purpose, like the first payment mark
 * (screens/coach/ed/firstPaymentGate): one raw AsyncStorage key for each account, which no sign-out sweep matches. Only a
 * deleted account's key goes (services/authActions deletedAccountKeys).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { prefsStorage } from '../../storage/mmkv';

export const COMMUNITY_TERMS_KEY_PREFIX = 'community_terms_agreed:v1:';
export const communityTermsKey = (userId: string): string => `${COMMUNITY_TERMS_KEY_PREFIX}${userId}`;

export const keepTermsAgreed = (userId: string, at = new Date().toISOString()): Promise<void> =>
  AsyncStorage.setItem(communityTermsKey(userId), at);

/** True when this account agreed. An older version kept the mark in prefsStorage, which sign-out empties: it moves here. */
export async function agreedToTerms(userId: string): Promise<boolean> {
  const key = communityTermsKey(userId);
  if (await AsyncStorage.getItem(key)) return true;
  const before = await prefsStorage.getStringAsync(key);
  if (before) await keepTermsAgreed(userId, before);
  return !!before;
}
