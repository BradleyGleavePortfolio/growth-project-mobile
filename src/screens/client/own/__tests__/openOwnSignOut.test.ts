/** What sign-out is about to remove is named first: an own workout that is still open, as the coach's workout that is open. */
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('expo-sqlite', () => require('../../../../offline/__fixtures__/phoneDatabase'));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));

import { sendUnsyncedLogs, signOut } from '../../../../services/authActions';
import { keepOwnDraft, loadOwnDraft } from '../../../../storage/ownDraft';
import { activeWorkoutSessionKey } from '../../../../storage/activeWorkoutSession';
import { addRound, beginOwn, take } from '../../../../utils/own/ownSteps';

const MAYA = 'client-own-sign-out';
const begun = addRound(take(beginOwn(`${MAYA}:1`, true, 1), 'Pull Up', 'pick'), 8, 2);
beforeEach(() => AsyncStorage.clear());

it('the coach\'s workout that is open is counted', async () => {
  await AsyncStorage.setItem(activeWorkoutSessionKey(MAYA), '{}');
  expect((await sendUnsyncedLogs(MAYA)).workouts).toBe(1);
});
it('the own workout that is open is counted, because sign-out removes it', async () => {
  await keepOwnDraft(MAYA, begun);
  const named = (await sendUnsyncedLogs(MAYA)).workouts;
  await signOut();
  expect(await loadOwnDraft(MAYA)).toBeNull();
  expect(named).toBe(1);
});
