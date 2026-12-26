/**
 * SIGNOUT-LIMIT-M: a phone whose store of finished workouts is slow, silent or broken. Sign out still asks, in time, names
 * everything else with its right number, says that the finished workouts could not be checked, and still ends. The number
 * in each name is the point of the order. The real database behind the same cases: src/__tests__/signOutSilentDatabase.app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { authEvents } from '../../utils/authEvents';
import { prepareSignOutConfirm, prepareSignOutConfirmOnPhone, signOut } from '../authActions.u5NoneForNoAnswer';
import { enqueue } from '../foodLogQueue';
import { registerSignOutQueue } from '../signOutQueues';

jest.mock('../secureStorage', () => ({
  secureStorage: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined) },
}));
jest.mock('../api', () => ({
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
  foodApi: { create: jest.fn() },
  logApi: { logFood: jest.fn() },
  waterApi: { log: jest.fn() },
  weightApi: { log: jest.fn() },
}));
jest.mock('../sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn() }));
jest.mock('../../lib/userCache', () => ({
  readUserCacheSync: jest.fn(() => ({ id: 'user-A' })),
  readUserCache: jest.fn(async () => ({ id: 'user-A' })),
  clearUserCache: jest.fn(async () => undefined),
}));
jest.mock('../../offline/sync/sync-engine', () => ({
  deleteWorkoutLogsForUser: jest.fn(),
  countQueuedWorkouts: jest.fn(),
  pushQueuedWorkouts: jest.fn(),
}));
jest.mock('../../storage/mmkv', () => ({
  clearAllStorage: jest.fn(async () => undefined),
  prefsStorage: { getString: () => undefined, getAllKeys: async () => [], delete: async () => undefined },
  cacheStorage: { getString: () => undefined, getAllKeys: async () => [], delete: async () => undefined },
  secureStorage: { getString: () => undefined },
}));
jest.mock('../../db/fastingDb', () => ({
  getActiveFast: jest.fn(async () => null), getFastingHistory: jest.fn(async () => []), startFast: jest.fn(async () => undefined), endFast: jest.fn(async () => undefined),
}));

const api = jest.requireMock('../api') as Record<'foodApi' | 'logApi' | 'waterApi' | 'weightApi', Record<string, jest.Mock>>;
const store = jest.requireMock('../../offline/sync/sync-engine') as Record<'deleteWorkoutLogsForUser' | 'countQueuedWorkouts' | 'pushQueuedWorkouts', jest.Mock>;

const UNCHECKED = 'Finished workouts could not be checked. Any that have not synced will be removed from this phone.';
const PLAIN = 'Are you sure you want to sign out?';
const ALL_ELSE = '1 workout, 1 food, 1 water entry, 1 weigh-in and 1 message have not synced yet and will be removed from this phone.';
const NO_SIGNAL = Object.assign(new Error('Cannot reach server.'), { code: 'ERR_NETWORK' });

/** What waits for an answer; each is answered after its case, so that nothing of one case holds the next. */
let held: Array<() => void> = [];
const silent = (late: () => unknown = () => 0) => new Promise((resolve, reject) => {
  held.push(() => { try { resolve(late()); } catch (err) { reject(err); } });
});
const after = (ms: number, value: number) => new Promise((resolve) => { setTimeout(() => resolve(value), ms); });
const answerTheRest = async () => {
  do { held.splice(0).forEach((answer) => answer()); await jest.advanceTimersByTimeAsync(20_000); } while (held.length > 0);
};

/** Lets `ms` go by on the clock of the test: what came by then, and after how long. Undefined: nothing came. */
async function within<T>(ms: number, asked: Promise<T>): Promise<{ at: number; says?: T; failed?: unknown } | undefined> {
  const start = Date.now();
  let came: { at: number; says?: T; failed?: unknown } | undefined;
  asked.then((says) => { came = { at: Date.now() - start, says }; }, (failed) => { came = { at: Date.now() - start, failed }; });
  await jest.advanceTimersByTimeAsync(ms);
  return came;
}

let calls: string[] = [];
let messages = 0;
registerSignOutQueue('case', { count: async () => messages, send: async () => { calls.push('message'); } });

const QUEUE = 'pending_food_logs_user-A';
const queued = async (item: object) => AsyncStorage.setItem(QUEUE, JSON.stringify([...JSON.parse((await AsyncStorage.getItem(QUEUE)) ?? '[]'), item]));
const food = () => enqueue({
  kind: 'manual',
  food: { name: 'Oats', brand_or_restaurant: null, category: 'grains', serving_description: '1 cup', serving_size_grams: 80, calories: 300, protein_g: 10, carbs_g: 54, fat_g: 5, tags: [], search_aliases: [] },
  log: { date: '2026-12-25', meal_type: 'breakfast', quantity_multiplier: 1 },
});
const water = () => queued({ id: 'pfl_w', createdAt: 1, kind: 'water', log: { date: '2026-12-25', amount_ml: 237 } });
const weighIn = () => queued({ id: 'pfl_g', createdAt: 2, kind: 'weight', log: { date: '2026-12-25', weight_lbs: 181.4 } });
const openWorkout = () => AsyncStorage.setItem('active_workout_session:user-A', JSON.stringify({ version: 1 }));
const message = async () => { messages = 1; };
const allElse = async () => { await food(); await water(); await weighIn(); await openWorkout(); await message(); };
/** No signal, and each request hangs: the sending takes its four seconds. */
const requestsHang = () => [api.foodApi.create, api.waterApi.log, api.weightApi.log].forEach((call) => call.mockImplementation(() => silent(() => { throw NO_SIGNAL; })));
const counts = (how: (nth: number) => unknown) => store.countQueuedWorkouts.mockImplementation(async () => {
  calls.push('count');
  return how(calls.filter((c) => c === 'count').length);
});

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  calls = [];
  messages = 0;
  counts(() => 0);
  store.pushQueuedWorkouts.mockImplementation(async () => { calls.push('push'); });
  store.deleteWorkoutLogsForUser.mockImplementation(async () => { calls.push('remove'); return 0; });
  [api.foodApi.create, api.waterApi.log, api.weightApi.log].forEach((call) => call.mockRejectedValue(NO_SIGNAL));
  jest.useFakeTimers();
});
afterEach(async () => {
  await answerTheRest();
  jest.useRealTimers();
});

describe('Sign out in the app', () => {
  it('1, 3: the store never answers: the box names all the rest within 8 seconds, and the store is asked once', async () => {
    await allElse();
    requestsHang();
    counts(() => silent());
    const box = await within(8000, prepareSignOutConfirm('user-A'));
    expect(box).toEqual({ at: 6000, says: `${ALL_ELSE} ${UNCHECKED}` });
    expect(calls).toEqual(['count', 'message']);
  });

  it('1, 3: the store answers late the first time and never the second: within 8 seconds, and no number of finished workouts', async () => {
    await allElse();
    requestsHang();
    counts((nth) => (nth === 1 ? after(1900, 3) : silent()));
    const box = await within(8000, prepareSignOutConfirm('user-A'));
    expect(box).toEqual({ at: 7900, says: `${ALL_ELSE} ${UNCHECKED}` });
    expect(calls).toEqual(['count', 'push', 'message', 'count']);
  });

  it.each([
    ['never answers', () => silent()],
    ['needs 9 seconds to open, with one finished workout in it', () => after(9000, 1)],
    ['cannot be opened', () => { throw new Error('unable to open database file'); }],
  ])('3: the store %s and nothing else waits: the new sentence alone', async (_what, how) => {
    counts(how);
    expect((await within(8000, prepareSignOutConfirm('user-A')))?.says).toBe(UNCHECKED);
  });

  it('4: the box was cancelled: the next tap asks the store anew, and says what it answers then', async () => {
    counts(() => silent());
    expect((await within(8000, prepareSignOutConfirm('user-A')))?.says).toBe(UNCHECKED);
    counts(() => 2);
    expect((await within(8000, prepareSignOutConfirm('user-A')))?.says).toBe('2 workouts have not synced yet and will be removed from this phone.');
    counts(() => 0);
    expect((await within(8000, prepareSignOutConfirm('user-A')))?.says).toBe(PLAIN);
  });
});

describe('the age step and the name question', () => {
  it.each([['never answers', () => silent()], ['needs 9 seconds to open', () => after(9000, 1)]])(
    '2, 3: the store %s: the first tap names all the rest within one second', async (_what, how) => {
      await allElse();
      counts(how);
      const box = await within(1000, prepareSignOutConfirmOnPhone('Nothing waits.'));
      expect(box).toEqual({ at: 500, says: `${ALL_ELSE} ${UNCHECKED}` });
      expect(calls).toEqual(['count']);
    });

  it('2, 3: nothing else waits: the new sentence alone, in place of the usual line', async () => {
    counts(() => silent());
    expect((await within(1000, prepareSignOutConfirmOnPhone('Nothing waits.')))?.says).toBe(UNCHECKED);
  });

  it('4: the box ran out of its second: the next tap asks anew, here and in the app', async () => {
    await food();
    const { getItem } = AsyncStorage;
    AsyncStorage.getItem = () => silent(() => null) as Promise<string | null>;
    const first = await within(1000, prepareSignOutConfirmOnPhone('Nothing waits.')).finally(() => { AsyncStorage.getItem = getItem; });
    expect(first).toEqual({ at: 1000, failed: expect.any(Error) });
    const named = '1 food has not synced yet and will be removed from this phone.';
    expect((await within(1000, prepareSignOutConfirmOnPhone('Nothing waits.')))?.says).toBe(named);
    expect((await within(8000, prepareSignOutConfirm('user-A')))?.says).toBe(named);
  });
});

describe('the sign-out itself', () => {
  /** What the sign-out leaves behind it. */
  const leavesNothing = async () => {
    expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalledTimes(1);
    expect((await AsyncStorage.getAllKeys()).filter((k) => /^(TGP_RQ_CACHE_V1|pending_food_logs_|active_workout_session:)/.test(k))).toEqual([]);
  };
  const seen = async () => { await food(); await openWorkout(); await AsyncStorage.setItem('TGP_RQ_CACHE_V1:user-A', '{}'); };
  let out: jest.Mock;
  beforeEach(() => { out = jest.fn(); authEvents.on('logout', out); });
  afterEach(() => { authEvents.off('logout', out); });

  it('5: the removal never answers: the sign-out goes on after 3 seconds and cleans as ever', async () => {
    await seen();
    store.deleteWorkoutLogsForUser.mockImplementation(() => silent());
    const leaving = signOut();
    expect(await within(2900, leaving)).toBeUndefined();
    expect(out).not.toHaveBeenCalled();
    expect((await within(200, leaving))?.at).toBe(100);
    expect(out).toHaveBeenCalledTimes(1);
    await leavesNothing();
  });

  it('1, 5: neither the count nor the removal answers: signed out after 5 seconds', async () => {
    await seen();
    counts(() => silent());
    store.deleteWorkoutLogsForUser.mockImplementation(() => silent());
    expect((await within(5500, signOut()))?.at).toBe(5000);
    expect(out).toHaveBeenCalledTimes(1);
    await leavesNothing();
  });

  it('7: a store that works: counted, sent, counted, removed, in this order', async () => {
    await message();
    counts((nth) => (nth === 1 ? 1 : 0));
    await within(50, signOut());
    expect(calls).toEqual(['count', 'push', 'message', 'count', 'remove']);
    expect(out).toHaveBeenCalledTimes(1);
  });
});

describe('7: a store that works says what it said before', () => {
  const is = (what: string) => `1 ${what} has not synced yet and will be removed from this phone.`;
  const nothing = async () => undefined;
  it.each<[string, () => Promise<unknown>, number, string, string[]]>([
    ['nothing', nothing, 0, PLAIN, ['count']],
    ['one finished workout', nothing, 1, is('workout'), ['count', 'push', 'count']],
    ['an open workout', openWorkout, 0, is('workout'), ['count']],
    ['a food', food, 0, is('food'), ['count', 'count']],
    ['a glass of water', water, 0, is('water entry'), ['count', 'count']],
    ['a weigh-in', weighIn, 0, is('weigh-in'), ['count', 'count']],
    ['a message', message, 0, is('message'), ['count', 'message', 'count']],
    ['all together', allElse, 2, ALL_ELSE.replace('1 workout', '3 workouts'), ['count', 'push', 'message', 'count']],
  ])('7: %s waits', async (_what, wait, finished, says, order) => {
    await wait();
    counts(() => finished);
    expect(await within(50, prepareSignOutConfirm('user-A'))).toEqual({ at: 0, says });
    expect(calls).toEqual(order);
    expect(store.countQueuedWorkouts.mock.calls).toEqual(order.filter((c) => c === 'count').map(() => ['user-A', { includeParked: true }]));
    expect((await within(50, prepareSignOutConfirmOnPhone(PLAIN)))?.says).toBe(says);
  });
});

it('8: an error that comes after the limit is nobody\'s unhandled rejection', async () => {
  const real = (process as unknown as { getBuiltinModule: (n: string) => NodeJS.Process }).getBuiltinModule('node:process');
  const { setImmediate: turn } = (process as unknown as { getBuiltinModule: (n: string) => typeof import('timers') }).getBuiltinModule('node:timers');
  const unhandled = jest.fn();
  const others = real.listeners('unhandledRejection');
  real.removeAllListeners('unhandledRejection');
  real.on('unhandledRejection', unhandled);
  const settle = () => new Promise<void>((resolve) => { turn(() => turn(() => resolve())); });
  try {
    const late = () => silent(() => { throw new Error('database is closed'); });
    counts(late);
    store.deleteWorkoutLogsForUser.mockImplementation(late);
    await within(8000, prepareSignOutConfirm('user-A'));
    await within(1000, prepareSignOutConfirmOnPhone('Nothing waits.'));
    await within(8000, signOut());
    expect(held).toHaveLength(4); // the box, the box before the app, the sign-out's own count, the removal
    await answerTheRest();
    await settle();
    expect(unhandled).not.toHaveBeenCalled();
    void Promise.reject(new Error('heard')); // the ear works
    await settle();
    expect(unhandled).toHaveBeenCalledTimes(1);
  } finally {
    real.removeAllListeners('unhandledRejection');
    others.forEach((l) => real.on('unhandledRejection', l as NodeJS.UnhandledRejectionListener));
  }
});
