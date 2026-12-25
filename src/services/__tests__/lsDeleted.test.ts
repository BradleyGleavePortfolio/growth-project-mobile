/** LS attack: an answer that lands while a deleted account is signed out, after its keys are gone and before the stores are emptied. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { signOut } from '../authActions';
import { hydrateTour, skipTour, tourCopyKey, useTourStore } from '../../tour/tourStore';

const mockHold = { go: () => {}, wait: null as Promise<void> | null };
jest.mock('../api', () => ({
  __esModule: true,
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: {},
  default: {
    get: async () => ({ data: { tour: { skipped: false, seen: [] } } }),
    patch: async () => { await mockHold.wait; return { data: { tour: { skipped: true, seen: [] } } }; },
  },
}));
jest.mock('../sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
const mockClearUserCache = jest.fn(async () => undefined);
jest.mock('../../lib/userCache', () => ({
  readUserCacheSync: jest.fn(() => ({ id: 'person-A' })),
  readUserCache: jest.fn(async () => ({ id: 'person-A' })),
  clearUserCache: () => mockClearUserCache(),
  patchUserCache: jest.fn(async () => undefined),
}));
jest.mock('../../offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0),
  deleteWorkoutLogsForUser: jest.fn(async () => 0),
  pushQueuedWorkouts: jest.fn(async () => undefined),
}));
jest.mock('../../storage/mmkv', () => ({
  clearAllStorage: jest.fn(async () => undefined),
  prefsStorage: {
    getAllKeys: jest.fn(async () => []),
    delete: jest.fn(async () => undefined),
    getString: () => undefined,
  },
  cacheStorage: {
    getAllKeys: jest.fn(async () => []),
    delete: jest.fn(async () => undefined),
    getString: () => undefined,
  },
}));
jest.mock('../../db/fastingDb', () => ({
  getActiveFast: jest.fn(async () => null),
  getFastingHistory: jest.fn(async () => []),
  startFast: jest.fn(async () => undefined),
  endFast: jest.fn(async () => undefined),
}));

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

it.each([true, false])('answer lands between the wipe and the reset (deleted: %s)', async (accountDeleted) => {
  await AsyncStorage.clear();
  void hydrateTour('person-A'); await flush();
  mockHold.wait = new Promise<void>((r) => { mockHold.go = r; });
  skipTour(); await flush();
  const wipe = AsyncStorage.removeMany.bind(AsyncStorage);
  const spy = jest.spyOn(AsyncStorage, 'removeMany').mockImplementation(async (keys: string[]) => { await wipe(keys); if (keys.includes('onboarding_complete')) { mockHold.go(); await flush(); } });
  await signOut('person-A', { accountDeleted });
  await flush(); spy.mockRestore();
  const left = await AsyncStorage.getItem(tourCopyKey('person-A'));
  console.log(`LSDEL deleted=${accountDeleted} left=${left}`);
  expect(useTourStore.getState().userId).toBeNull();
  if (accountDeleted) expect(left).toBeNull(); else expect(JSON.parse(left!).skipped).toBe(true);
});
