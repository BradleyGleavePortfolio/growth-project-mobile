/**
 * PROFILE-CACHE-M: the per-account "setup done" mark (`onboarding_done:<user id>`, lib/profileOnboarding) lives
 * through an ordinary sign-out, like the first-payment and Roman join-offer marks, so a client who finished setup
 * on this phone is not asked again after signing back in. The shared `onboarding_complete` flag and the cached
 * user still go at sign-out. A confirmed account deletion removes that account's mark; another account's mark on
 * the same phone is never touched.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { signOut } from '../authActions';
import { tutorialStorageKey } from '../../tutorial/tutorialStorage';
import { tourCopyKey, useTourStore } from '../../tour/tourStore';

jest.mock('../api', () => ({
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: {
    get: jest.fn(async () => ({ data: {} })),
    update: jest.fn(async () => ({ data: {} })),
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

const MARK_A = 'onboarding_done:person-A';
const MARK_B = 'onboarding_done:person-B';

describe('PROFILE-CACHE-M: the per-account setup done mark and sign-out', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    await AsyncStorage.setItem(MARK_A, 'true');
    await AsyncStorage.setItem(MARK_B, 'true');
    await AsyncStorage.setItem('onboarding_complete', 'true');
  });

  it('an ordinary sign-out keeps every account\'s mark and removes the shared flag and the cached user', async () => {
    await signOut('person-A');
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    expect(await AsyncStorage.getItem(MARK_B)).toBe('true');
    expect(await AsyncStorage.getItem('onboarding_complete')).toBeNull();
    expect(mockClearUserCache).toHaveBeenCalled();
  });

  it('a confirmed account deletion removes that account\'s mark only', async () => {
    await signOut('person-A', { accountDeleted: true });
    expect(await AsyncStorage.getItem(MARK_A)).toBeNull();
    expect(await AsyncStorage.getItem(MARK_B)).toBe('true');
    expect(await AsyncStorage.getItem('onboarding_complete')).toBeNull();
  });
});

// NAME-LEFTOVERS-M: the saved tour (place, plan name, coach name, daily numbers) is kept the same way.
describe('the saved app tour and sign-out', () => {
  const TOUR_A = tutorialStorageKey('person-A');
  const TOUR_B = tutorialStorageKey('person-B');
  const saved = JSON.stringify({ state: { status: 'active' }, payload: { coach: { display_name: 'Sam' } } });

  beforeEach(async () => {
    await AsyncStorage.clear();
    await AsyncStorage.setItem(TOUR_A, saved);
    await AsyncStorage.setItem(TOUR_B, saved);
  });

  it('an ordinary sign-out keeps every account\'s place in the tour', async () => {
    await signOut('person-A');
    expect(await AsyncStorage.getItem(TOUR_A)).toBe(saved);
    expect(await AsyncStorage.getItem(TOUR_B)).toBe(saved);
  });

  it('a confirmed account deletion removes that account\'s saved tour only', async () => {
    await signOut('person-A', { accountDeleted: true });
    expect(await AsyncStorage.getItem(TOUR_A)).toBeNull();
    expect(await AsyncStorage.getItem(TOUR_B)).toBe(saved);
  });
});

// TOUR-KEEP-M: what the account remembers of the tour (skipped, seen, what is not sent yet) is kept the same way.
describe('the copy of the skipped tour and sign-out', () => {
  const copy = JSON.stringify({ skipped: true, seen: ['home'], unsent: { restart: false, skipped: true, seen: [] } });

  beforeEach(async () => {
    await AsyncStorage.clear();
    await AsyncStorage.setItem(tourCopyKey('person-A'), copy);
    await AsyncStorage.setItem(tourCopyKey('person-B'), copy);
    useTourStore.setState({ userId: 'person-A', known: true, skipped: true, seen: ['home'] });
  });

  it('an ordinary sign-out empties the store and keeps every account\'s copy', async () => {
    await signOut('person-A');
    expect(useTourStore.getState()).toEqual(useTourStore.getInitialState());
    expect(await AsyncStorage.getItem(tourCopyKey('person-A'))).toBe(copy);
    expect(await AsyncStorage.getItem(tourCopyKey('person-B'))).toBe(copy);
  });

  it('a confirmed account deletion removes that account\'s copy only', async () => {
    await signOut('person-A', { accountDeleted: true });
    expect(await AsyncStorage.getItem(tourCopyKey('person-A'))).toBeNull();
    expect(await AsyncStorage.getItem(tourCopyKey('person-B'))).toBe(copy);
  });
});
