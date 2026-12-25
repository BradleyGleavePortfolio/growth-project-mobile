jest.mock('../../services/authActions', () => jest.requireActual('../../services/authActions__ls2cure'));
jest.mock('../../components/tutorial/TutorialHost', () => jest.requireActual('../../components/tutorial/TutorialHost__ls2cure'));
/** LS round 2: an account that leaves for good while Home and its tour are still mounted. The real signOut, host, card and stores. */
import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, render, screen } from '@testing-library/react-native';

jest.mock('../../config/featureFlags', () => {
  const real = jest.requireActual('../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientTutorial: true, consultationOnboarding: true, communityTab: true, clientCalendar: true, romanChat: true, clientHomeRings: true } };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ getParent: () => ({ navigate: jest.fn() }) }) }));
const mockUser = { id: 'person-A', firstName: 'Ann', coach_id: 'c1' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  setHapticsEnabled: jest.fn(),
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
jest.mock('../../tutorial/pushPriming', () => ({ shouldOfferPushPriming: async () => false, answerPushPriming: async () => undefined }));
const RESULT = {
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 },
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Sam' },
};
const mockNet = { reads: [] as string[], held: null as Promise<void> | null, tour: { skipped: true, seen: [] as string[] } };
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (path: string) => {
      mockNet.reads.push(path);
      if (path !== '/me/onboarding') return { data: { tour: mockNet.tour } };
      await mockNet.held;
      return { data: { completed: true, result: RESULT } };
    },
    patch: async () => ({ data: { tour: mockNet.tour } }),
  },
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: jest.fn(async () => ({ data: {} })), update: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('../../lib/userCache', () => ({
  readUserCacheSync: jest.fn(() => ({ id: 'person-A' })), readUserCache: jest.fn(async () => ({ id: 'person-A' })),
  clearUserCache: jest.fn(async () => undefined), patchUserCache: jest.fn(async () => undefined),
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
import { tutorialStorageKey } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, useTutorialStore } from '../../tutorial/tutorialStore';
import { tourCopyKey, useTourStore } from '../tourStore';

const handlers = new Set<(s: AppStateStatus) => void>();
const ticks = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
const card = () => !!screen.queryByTestId('tutorial-overlay');
beforeEach(async () => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => {
    handlers.add(h as (s: AppStateStatus) => void);
    return { remove: () => handlers.delete(h as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
  await cleanup();
  __resetTutorialStoreForTests();
  await AsyncStorage.clear();
  Object.assign(mockNet, { reads: [], held: null, tour: { skipped: true, seen: [] } });
  await render(<TutorialHost tabs={['Home', 'WorkoutTab', 'Log']} onNavigate={jest.fn()}><Text>Home</Text></TutorialHost>);
  await act(ticks);
  expect({ card: card(), status: useTutorialStore.getState().tutorial.status, skipped: useTourStore.getState().skipped }).toEqual({ card: false, status: 'not_started', skipped: true });
  mockNet.reads = [];
});
/** Runs `during` right after the keys of the account are gone, before the stores are emptied. */
const leave = async (accountDeleted: boolean, during: () => Promise<void> | void) => {
  const remove = AsyncStorage.removeMany.bind(AsyncStorage);
  const flashes: boolean[] = [];
  const spy = jest.spyOn(AsyncStorage, 'removeMany').mockImplementation(async (keys: string[]) => {
    await remove(keys);
    if (keys.includes('onboarding_complete')) { await during(); await ticks(); flashes.push(card()); }
  });
  await act(async () => { await signOut('person-A', { accountDeleted }); });
  await act(ticks);
  spy.mockRestore();
  return flashes;
};

it.each([[true], [false]])('L1 skipped on another phone, never started here; deleted=%s: the sign-out asks nothing about the setup questions', async (deleted) => {
  await leave(deleted, () => undefined);
  expect(mockNet.reads).toEqual([]);
});
it('L2 a deleted account: the answer about the setup questions lands after the keys are gone: no tour starts and nothing is written back', async () => {
  let go = () => {};
  mockNet.held = new Promise<void>((r) => { go = r; });
  const flashes = await leave(true, () => go());
  const left = await AsyncStorage.getItem(tutorialStorageKey('person-A'));
  expect({ flashes, place: left, copy: await AsyncStorage.getItem(tourCopyKey('person-A')) }).toEqual({ flashes: [false], place: null, copy: null });
});
it('L3 the same with an answer that comes at once: what is left on the phone', async () => {
  const flashes = await leave(true, () => undefined);
  expect({ flashes, place: await AsyncStorage.getItem(tutorialStorageKey('person-A')), copy: await AsyncStorage.getItem(tourCopyKey('person-A')) }).toEqual({ flashes: [false], place: null, copy: null });
});
it('L4 a deleted account, and the app comes back to the front in the middle of the sign-out: the copy is not written back', async () => {
  await leave(true, () => { handlers.forEach((h) => h('active')); });
  expect(await AsyncStorage.getItem(tourCopyKey('person-A'))).toBeNull();
});
it('L5 an ordinary sign-out in the same moments keeps the copy and starts nothing', async () => {
  const flashes = await leave(false, () => { handlers.forEach((h) => h('active')); });
  expect({ flashes, place: useTutorialStore.getState().userId, tour: useTourStore.getState().userId, copy: JSON.parse((await AsyncStorage.getItem(tourCopyKey('person-A'))) ?? 'null')?.skipped }).toEqual({ flashes: [false], place: null, tour: null, copy: true });
});
