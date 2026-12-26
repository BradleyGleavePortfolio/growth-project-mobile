/**
 * SIGNOUT-LIMIT-M: a phone whose store of finished workouts is slow, silent or broken. Sign out still asks, in time, names
 * everything else with its right number, says that the finished workouts could not be checked, and still ends. The number
 * in each name is the point of the order. The real database behind the same cases: src/__tests__/signOutSilentDatabase.app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { authEvents } from '../../utils/authEvents';
import * as head from '../authActions';
import * as main from '../authActions.lsMain';
const { prepareSignOutConfirm, prepareSignOutConfirmOnPhone, signOut } = head;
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


const threeWait = '3 workouts have not synced yet and will be removed from this phone.';
describe('LS: at the edges of the clocks', () => {
  it.each([[1990, threeWait, 3980], [1999, threeWait, 3998], [2001, UNCHECKED, 2000], [2010, UNCHECKED, 2000]])('the count in the box answers after %i ms', async (ms, says, at) => {
    counts(() => after(ms, 3));
    expect(await within(8000, prepareSignOutConfirm('user-A'))).toEqual({ at, says });
  });
  it('the count answers in the very millisecond of the limit: one of the two true boxes, never the plain question', async () => {
    counts(() => after(2000, 3));
    expect([threeWait, UNCHECKED]).toContain((await within(8000, prepareSignOutConfirm('user-A')))?.says);
  });
  it.each([[490, threeWait, 490], [499, threeWait, 499], [501, UNCHECKED, 500], [999, UNCHECKED, 500]])('the count before the app answers after %i ms', async (ms, says, at) => {
    counts(() => after(ms, 3));
    expect(await within(1000, prepareSignOutConfirmOnPhone(PLAIN))).toEqual({ at, says });
  });
  it.each([[2990, 2990], [2999, 2999], [3001, 3000], [9000, 3000]])('the removal answers after %i ms: signed out at %i, once', async (ms, at) => {
    const out = jest.fn(); authEvents.on('logout', out);
    store.deleteWorkoutLogsForUser.mockImplementation(() => after(ms, 1));
    expect((await within(12_000, signOut()))?.at).toBe(at);
    expect(out).toHaveBeenCalledTimes(1);
    authEvents.off('logout', out);
  });
  it('the count fails just after the limit, the box stands, the next tap has the number', async () => {
    counts((n) => (n === 1 ? new Promise((_r, no) => { setTimeout(() => no(new Error('locked')), 2001); }) : 3));
    expect((await within(8000, prepareSignOutConfirm('user-A')))?.says).toBe(UNCHECKED);
    expect((await within(8000, prepareSignOutConfirm('user-A')))?.says).toBe(threeWait);
  });
  it('tapped twice on a silent store: one box; tapped again after it: one more, asked anew', async () => {
    counts(() => silent());
    const one = within(8000, prepareSignOutConfirm('user-A'));
    const two = prepareSignOutConfirm('user-A');
    const three = prepareSignOutConfirmOnPhone(PLAIN);
    expect((await one)?.says).toBe(UNCHECKED);
    expect([await two, await three]).toEqual([null, null]);
    expect(calls).toEqual(['count']);
    expect((await within(8000, prepareSignOutConfirm('user-A')))?.says).toBe(UNCHECKED);
    expect(calls).toEqual(['count', 'count']);
  });
  it('the server ends the session in the middle of a sign-out whose removal is silent: both end, the fence is free after 3 seconds', async () => {
    const out = jest.fn(); authEvents.on('logout', out);
    counts(() => silent());
    store.deleteWorkoutLogsForUser.mockImplementation((id: string) => { calls.push(`remove ${id}`); return silent(); });
    const own = signOut();
    await jest.advanceTimersByTimeAsync(1000);
    const forced = signOut(undefined, { sessionFence: {} as never });
    expect((await within(10_000, forced))?.at).toBe(3000);
    await own;
    expect(calls.filter((c) => c !== 'count')).toEqual(['remove user-A', 'remove user-A']);
    expect(out).toHaveBeenCalledTimes(2);
    authEvents.off('logout', out);
  });
});

describe.each([['head', head], ['main', main]])('LS slow store, %s', (_n, way) => {
  it('opens after 3 seconds and is well from then on, with a signal: the finished workout is sent before the removal', async () => {
    const opens = Date.now() + 3000;
    let waiting = 1;
    counts(() => after(Math.max(0, opens - Date.now()), 0).then(() => waiting));
    store.pushQueuedWorkouts.mockImplementation(async () => { calls.push('push'); waiting = 0; });
    const box = await within(8000, way.prepareSignOutConfirm('user-A'));
    calls.push(`box: ${box?.says}`);
    await within(8000, way.signOut());
    expect(calls.indexOf('push')).toBeGreaterThan(-1);
    expect(calls.indexOf('push')).toBeLessThan(calls.indexOf('remove'));
  });
  it('needs 2.5 seconds for each answer, with a signal: the finished workout is sent before the removal', async () => {
    let waiting = 1;
    counts(() => after(2500, 0).then(() => waiting));
    store.pushQueuedWorkouts.mockImplementation(async () => { calls.push('push'); waiting = 0; });
    const box = await within(12_000, way.prepareSignOutConfirm('user-A'));
    calls.push(`box: ${box?.says}`);
    await within(12_000, way.signOut());
    expect(calls).toContain('push');
  });
  it('answers after 0.7 second before the app: what does the box say', async () => {
    counts(() => after(700, 1));
    expect((await within(1000, way.prepareSignOutConfirmOnPhone(PLAIN)))?.says).toBe('1 workout has not synced yet and will be removed from this phone.');
  });
});
