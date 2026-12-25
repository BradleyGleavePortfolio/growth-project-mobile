/**
 * tutorialStorage — per-user persistence of tour progress and the onboarding
 * payload the explanation cards read, in AsyncStorage. That the tour was
 * skipped or seen to its end is the account's (tour/tourStore, #203-E165).
 *
 * Key: `tgp.clientTutorial.v1:<userId>`. One key per user so a shared device
 * never shows one client's numbers to another.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseTutorialState } from './tutorialMachine';
import type { OnboardingCompletePayload, TutorialState } from './types';

export const TUTORIAL_STORAGE_PREFIX = 'tgp.clientTutorial.v1:';

export interface PersistedTutorial {
  state: TutorialState;
  payload: OnboardingCompletePayload | null;
}

export function tutorialStorageKey(userId: string): string {
  return `${TUTORIAL_STORAGE_PREFIX}${userId}`;
}

export async function loadTutorial(userId: string): Promise<PersistedTutorial | null> {
  try {
    const raw = await AsyncStorage.getItem(tutorialStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: unknown; payload?: unknown };
    const state = parseTutorialState(parsed.state);
    if (!state) return null;
    const payload =
      parsed.payload && typeof parsed.payload === 'object'
        ? (parsed.payload as OnboardingCompletePayload)
        : null;
    return { state, payload };
  } catch {
    return null;
  }
}

export async function saveTutorial(userId: string, value: PersistedTutorial): Promise<void> {
  try {
    await AsyncStorage.setItem(tutorialStorageKey(userId), JSON.stringify(value));
  } catch {
    // Persistence is best effort; the in-memory tour continues.
  }
}
