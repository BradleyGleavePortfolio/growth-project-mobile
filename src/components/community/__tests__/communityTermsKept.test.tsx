/**
 * COACH-MENDS-M 5: who agreed to the community guidelines once is not asked again after signing out and in. Another
 * account on the same phone is asked on its own, and a deleted account leaves no mark. The real gate, the real sign-out
 * and the real storage.
 */
import React from 'react';
import { Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { signOut } from '../../../services/authActions';
import { prefsStorage } from '../../../storage/mmkv';
import CommunityTermsGate from '../CommunityTermsGate';

let mockUserId = 'coach-A';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockUserId, role: 'coach' }) }));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => ({ data: {} })), patch: jest.fn(async () => ({ data: {} })) },
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: jest.fn(async () => ({ data: {} })), update: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('../../../offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0), deleteWorkoutLogsForUser: jest.fn(async () => 0), pushQueuedWorkouts: jest.fn(async () => undefined),
}));
jest.mock('../../../db/fastingDb', () => ({ getActiveFast: jest.fn(async () => null), getFastingHistory: jest.fn(async () => []), startFast: jest.fn(), endFast: jest.fn() }));

/** Opens Community as this person: true when the guidelines ask, false when Community stands there. */
const asked = async (userId: string, agree = false) => {
  mockUserId = userId;
  const view = await render(<CommunityTermsGate><Text>Community</Text></CommunityTermsGate>);
  await waitFor(() => expect(view.queryByTestId('community-terms-loading')).toBeNull());
  const asks = view.queryByText('Community') === null;
  if (agree) await fireEvent.press(view.getByTestId('community-terms-agree'));
  await act(async () => undefined);
  await view.unmount();
  return asks;
};
beforeEach(() => AsyncStorage.clear());

it('asks once for each person, also after signing out and in', async () => {
  expect(await asked('coach-A', true)).toBe(true);
  await signOut('coach-A');
  expect(await asked('coach-B')).toBe(true);
  expect(await asked('coach-A')).toBe(false);
});

it('an agreement an older version of the app kept counts, and is kept from then on', async () => {
  await prefsStorage.set('community_terms_agreed:v1:coach-A', '2026-10-05T00:00:00.000Z');
  expect(await asked('coach-A')).toBe(false);
  await signOut('coach-A');
  expect(await asked('coach-A')).toBe(false);
});

it('a deleted account leaves no mark, and the other one keeps its own', async () => {
  await asked('coach-A', true);
  await asked('coach-B', true);
  await signOut('coach-A', { accountDeleted: true });
  expect(await asked('coach-A')).toBe(true);
  expect(await asked('coach-B')).toBe(false);
});
