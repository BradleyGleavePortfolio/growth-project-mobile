/** What sign-out is about to remove is named first: a run that is measured or not saved yet, and one whose answers wait on this phone. */
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('expo-sqlite', () => require('../../../../offline/__fixtures__/phoneDatabase'));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));

import { sendUnsyncedLogs, unsyncedLogsMessage } from '../../../../services/authActions';
import { keepRunDraft } from '../../../../storage/runDraft';
import { LIVE_RUN_KEY } from '../engine';

const MAYA = 'client-run-sign-out';
beforeEach(() => AsyncStorage.clear());

it('a run that is measured, or stopped and not saved yet, is counted, because sign-out removes it', async () => {
  await AsyncStorage.setItem(LIVE_RUN_KEY, '{}');
  expect(unsyncedLogsMessage(await sendUnsyncedLogs(MAYA))).toBe('1 workout has not synced yet and will be removed from this phone.');
});
it('the answers of a run that is not saved yet are counted; without a run nothing is named', async () => {
  expect((await sendUnsyncedLogs(MAYA)).workouts).toBe(0);
  await keepRunDraft(MAYA, { kind: 'Outdoor Run', when: 'done', seconds: 1680 });
  expect((await sendUnsyncedLogs(MAYA)).workouts).toBe(1);
});
