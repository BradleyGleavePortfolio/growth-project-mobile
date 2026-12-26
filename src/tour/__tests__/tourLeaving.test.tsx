/**
 * TOUR-KEEP-M, fix round 2 (LO C1, LS C1 and N1): an account that leaves for good signs out while Home and the tour's
 * host are still on the screen. The person skipped the tour on another phone and never started it on this one, so only
 * what the account remembers keeps it away here. The real sign-out, host, card and stores: the old tour's host, and the
 * one around Roman's tips that took its place (TOUR-CARDS-C-M).
 */
import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, render, screen } from '@testing-library/react-native';

jest.mock('../../config/featureFlags', () => {
  const real = jest.requireActual('../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientTutorial: true, consultationOnboarding: true, romanChat: true, clientHomeRings: true } };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
type Person = { id: string; firstName: string; coach_id?: string };
const MAYA: Person = { id: 'person-A', firstName: 'Maya', coach_id: 'c1' };
/** The saved user, which the host follows. */
const mockSaved = { user: MAYA as Person | null, hears: new Set<() => void>() };
const save = (user: Person | null) => { mockSaved.user = user; mockSaved.hears.forEach((hear) => hear()); };
jest.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => jest.requireActual('react').useSyncExternalStore(
    (hear: () => void) => { mockSaved.hears.add(hear); return () => mockSaved.hears.delete(hear); }, () => mockSaved.user),
}));
jest.mock('../../hooks/useCommunity', () => ({ useMyCoachName: () => ({ name: 'Sam', loading: false }) }));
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
const mockAccount = { reads: [] as string[], setupHeld: null as Promise<void> | null };
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (path: string) => {
      mockAccount.reads.push(path);
      if (path !== '/me/onboarding') return { data: { tour: { skipped: true, seen: [] } } };
      await mockAccount.setupHeld;
      return { data: { completed: true, result: RESULT } };
    },
    patch: async () => ({ data: { tour: { skipped: true, seen: [] } } }),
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

import TourHost from '../../components/tour/TourHost';
import TutorialHost from '../../components/tutorial/TutorialHost';
import { signOut } from '../../services/authActions';
import { authEvents } from '../../utils/authEvents';
import { tutorialStorageKey } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, useTutorialStore } from '../../tutorial/tutorialStore';
import { tourCopyKey, useTourStore } from '../tourStore';

const appState = new Set<(s: AppStateStatus) => void>();
const front = () => appState.forEach((h) => { h('background'); h('active'); });
const ticks = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

describe.each([
  ['the old tour', <TutorialHost key="old" tabs={['Home', 'WorkoutTab', 'Log']} onNavigate={jest.fn()}><Text>Home</Text></TutorialHost>, true],
  ['the tips', <TourHost key="tips"><Text>Home</Text></TourHost>, false],
])('%s', (_name, host, keepsPlace) => {
  beforeEach(async () => {
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      appState.add(handler as (s: AppStateStatus) => void);
      return { remove: () => appState.delete(handler as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
    });
    __resetTutorialStoreForTests();
    await AsyncStorage.clear();
    mockAccount.setupHeld = null;
    mockSaved.user = MAYA;
    await render(host);
    await act(ticks);
    expect({ status: useTutorialStore.getState().tutorial.status, skipped: useTourStore.getState().skipped }).toEqual({ status: 'not_started', skipped: true });
    mockAccount.reads = [];
  });
  afterEach(cleanup);

  /** Signs out for real; `during` runs right after the keys of the account are gone and before the stores are emptied. */
  async function leave(accountDeleted: boolean, during: () => void = () => undefined) {
    const remove = AsyncStorage.removeMany.bind(AsyncStorage);
    let ran = false;
    const stop = useTutorialStore.subscribe((s) => { ran = ran || s.tutorial.status === 'active' || !!screen.queryByTestId('tutorial-overlay'); });
    const spy = jest.spyOn(AsyncStorage, 'removeMany').mockImplementation(async (keys: string[]) => {
      await remove(keys);
      if (keys.includes('onboarding_complete')) { during(); await ticks(); }
    });
    const out = () => save(null);
    authEvents.on('logout', out);
    await act(async () => { await signOut('person-A', { accountDeleted }); });
    await act(ticks);
    authEvents.off('logout', out);
    stop();
    spy.mockRestore();
    const left = async (key: string) => (await AsyncStorage.getItem(key)) !== null;
    return { ran, asked: mockAccount.reads, place: await left(tutorialStorageKey('person-A')), copy: await left(tourCopyKey('person-A')) };
  }
  const NOTHING = { ran: false, asked: [], place: false, copy: false };

  it('a leaving account: no tour starts during the sign-out, nothing is asked, and nothing of the person is left', async () => {
    expect(await leave(true)).toEqual(NOTHING);
  });

  it('the answer to the setup questions would land after the keys are gone: the numbers, the plan and the coach are not written back', async () => {
    let answer = () => {};
    mockAccount.setupHeld = new Promise<void>((r) => { answer = r; });
    expect(await leave(true, () => answer())).toEqual(NOTHING);
  });

  it('the app comes back to the front in that same moment: nothing is asked and the copy is not written back', async () => {
    expect(await leave(true, front)).toEqual(NOTHING);
  });

  // LO N1 = LS N1 of round 3 on growth-project-mobile#1248: the store is empty by then, and a second call would fill it again.
  it.each<[string, Partial<Person>]>([
    ['a new name', { firstName: 'Maia' }],
    ['the coach is gone', { coach_id: undefined }],
  ])('%s lands in that same moment: nothing is asked, started or written back', async (_what, change) => {
    expect(await leave(true, () => save({ ...MAYA, ...change }))).toEqual(NOTHING);
  });

  it('an ordinary sign-out in the same moments starts nothing and keeps both', async () => {
    expect(await leave(false, front)).toEqual({ ran: false, asked: [], place: keepsPlace, copy: true });
  });
});
