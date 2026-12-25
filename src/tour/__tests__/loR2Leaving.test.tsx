/** LO round 2, attack on 17e98ad1: the real sign-out of an account that leaves, with the real host still on the screen. Throwaway. */
import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, render, screen } from '@testing-library/react-native';

const RESULT = {
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 },
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Sam' },
};
const mockServer = { tour: { skipped: true, seen: [] as string[] }, reads: [] as string[] };
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (path: string) => {
      mockServer.reads.push(path);
      return { data: path === '/me/onboarding' ? { completed: true, result: RESULT } : { units: 'imperial', tour: mockServer.tour } };
    },
    patch: async () => ({ data: { tour: mockServer.tour } }),
  },
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: jest.fn(async () => ({ data: {} })), update: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientTutorial: true, consultationOnboarding: true, communityTab: true, clientCalendar: true, romanChat: true, clientHomeRings: true },
}));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
const mockUser = { id: 'person-A', firstName: 'Maya', coach_id: 'c1' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
jest.mock('../../tutorial/pushPriming', () => ({ shouldOfferPushPriming: async () => false, answerPushPriming: async () => undefined }));
jest.mock('../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('../../lib/userCache', () => ({
  readUserCacheSync: jest.fn(() => ({ id: 'person-A' })), readUserCache: jest.fn(async () => ({ id: 'person-A' })),
  clearUserCache: async () => undefined, patchUserCache: jest.fn(async () => undefined),
}));
jest.mock('../../offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0), deleteWorkoutLogsForUser: jest.fn(async () => 0), pushQueuedWorkouts: jest.fn(async () => undefined),
}));
jest.mock('../../storage/mmkv', () => {
  const store = { getAllKeys: jest.fn(async () => []), delete: jest.fn(async () => undefined), getString: () => undefined };
  return { clearAllStorage: jest.fn(async () => undefined), prefsStorage: store, cacheStorage: store };
});
jest.mock('../../db/fastingDb', () => ({
  getActiveFast: jest.fn(async () => null), getFastingHistory: jest.fn(async () => []), startFast: jest.fn(async () => undefined), endFast: jest.fn(async () => undefined),
}));

import TutorialHost from '../../components/tutorial/TutorialHost';
import { signOut } from '../../services/authActions';
import * as outbox from '../../services/messageOutbox';
import { tutorialStorageKey } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, useTutorialStore } from '../../tutorial/tutorialStore';
import { tourCopyKey } from '../tourStore';

const settle = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });

beforeEach(async () => {
  jest.restoreAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, _h: (s: AppStateStatus) => void) => ({ remove: () => undefined }) as ReturnType<typeof AppState.addEventListener>);
  __resetTutorialStoreForTests();
  await AsyncStorage.clear();
  mockServer.reads = [];
});
afterEach(cleanup);

/** `ms`: what the phone needs to remove its keys, which are in memory here. */
async function leave(accountDeleted: boolean, cure: boolean) {
  await render(<TutorialHost tabs={['Home', 'WorkoutTab', 'Log']} onNavigate={jest.fn()}><Text>Home</Text></TutorialHost>);
  await settle();
  expect(screen.queryByTestId('tutorial-overlay') === null).toBe(true);
  mockServer.reads = [];
  if (cure) { // the saved tour's store emptied right before the new line, in the same tick
    const real = outbox.releaseOutbox;
    jest.spyOn(outbox, 'releaseOutbox').mockImplementation(() => { real(); useTutorialStore.setState(useTutorialStore.getInitialState(), true); });
  }
  const remove = AsyncStorage.removeMany.bind(AsyncStorage);
  const spy = jest.spyOn(AsyncStorage, 'removeMany').mockImplementation(async (keys: string[]) => {
    await remove(keys);
    if (keys.includes('onboarding_complete')) for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  });
  let card = false;
  const stop = useTutorialStore.subscribe((s) => { if (s.tutorial.status === 'active') card = true; });
  await act(async () => { await signOut('person-A', { accountDeleted }); });
  await settle();
  stop();
  spy.mockRestore();
  return {
    tourRan: card, askedSetup: mockServer.reads.includes('/me/onboarding'),
    savedTour: (await AsyncStorage.getItem(tutorialStorageKey('person-A'))) !== null, copy: (await AsyncStorage.getItem(tourCopyKey('person-A'))) !== null,
  };
}

const NOTHING = { tourRan: false, askedSetup: false, savedTour: false, copy: false };
it('a leaving account, skipped on another phone and never started here: nothing runs and nothing stays on the phone', async () => {
  expect(await leave(true, false)).toEqual(NOTHING);
});
it('the same with the saved tour emptied in the same line', async () => {
  expect(await leave(true, true)).toEqual(NOTHING);
});
it('an ordinary sign-out of the same person: nothing runs, both copies stay', async () => {
  expect(await leave(false, false)).toEqual({ tourRan: false, askedSetup: false, savedTour: true, copy: true });
});
