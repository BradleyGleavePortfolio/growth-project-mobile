/**
 * RUN-LOG-M: the answers of a run that is not saved yet, for the person who gave them: a clock goes on and a question is
 * there again after the app was closed. Swept at sign-out by its prefix (services/authActions.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RunAnswers } from '../utils/run/runAnswers';

export const RUN_DRAFT_PREFIX = 'run_draft:';

/** Before the first number there is nothing to go on with but a clock. */
export async function loadRunDraft(userId: string): Promise<RunAnswers | null> {
  try {
    const a = JSON.parse((await AsyncStorage.getItem(RUN_DRAFT_PREFIX + userId)) ?? 'null') as RunAnswers | null;
    return a && typeof a.kind === 'string' && (a.clock || a.seconds || a.meters) ? a : null;
  } catch {
    return null;
  }
}
/** Null: the run is saved, or thrown away. */
export const keepRunDraft = (userId: string, a: RunAnswers | null): Promise<void> =>
  (a ? AsyncStorage.setItem(RUN_DRAFT_PREFIX + userId, JSON.stringify(a)) : AsyncStorage.removeItem(RUN_DRAFT_PREFIX + userId));
