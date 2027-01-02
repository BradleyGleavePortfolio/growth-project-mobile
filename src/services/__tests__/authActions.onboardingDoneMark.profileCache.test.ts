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
import { hydrateTour, skipTour, tourCopyKey, useTourStore } from '../../tour/tourStore';
import { briefOpenedKey } from '../../screens/coach/brief/briefOpened';

const mockTour = { held: null as Promise<void> | null };
jest.mock('../api', () => ({
  __esModule: true,
  default: {
    get: async () => ({ data: { tour: { skipped: false, seen: [] } } }),
    patch: async () => { await mockTour.held; return { data: { tour: { skipped: true, seen: [] } } }; },
  },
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

// BRIEF-OPENS: a coach who signs out and in again the same day does not get the brief a second time.
it('the day the brief last opened stays at a sign-out and goes with a deleted account', async () => {
  await AsyncStorage.clear();
  await AsyncStorage.setItem(briefOpenedKey('person-A'), '2026-11-05');
  await signOut('person-A');
  expect(await AsyncStorage.getItem(briefOpenedKey('person-A'))).toBe('2026-11-05');
  await signOut('person-A', { accountDeleted: true });
  expect(await AsyncStorage.getItem(briefOpenedKey('person-A'))).toBeNull();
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

  // LS C2: the keys go first and the stores later in the same sign-out; the answer to a Skip lands between the two.
  it.each([['a deleted account', true], ['an ordinary sign-out', false]])('%s: an answer in the middle of it leaves the copy as it should be', async (_name, accountDeleted) => {
    const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
    useTourStore.setState(useTourStore.getInitialState(), true);
    await AsyncStorage.clear();
    void hydrateTour('person-A');
    await flush();
    let answer = () => {};
    mockTour.held = new Promise<void>((r) => { answer = r; });
    skipTour();
    await flush();
    const remove = AsyncStorage.removeMany.bind(AsyncStorage);
    const spy = jest.spyOn(AsyncStorage, 'removeMany').mockImplementation(async (keys: string[]) => {
      await remove(keys);
      if (keys.includes('onboarding_complete')) { answer(); await flush(); }
    });
    await signOut('person-A', { accountDeleted });
    await flush();
    spy.mockRestore();
    mockTour.held = null;
    const left = await AsyncStorage.getItem(tourCopyKey('person-A'));
    expect({ user: useTourStore.getState().userId, skipped: left && JSON.parse(left).skipped }).toEqual({ user: null, skipped: accountDeleted ? null : true });
  });
});
