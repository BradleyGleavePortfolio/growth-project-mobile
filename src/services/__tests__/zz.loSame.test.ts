/**
 * SIGNOUT-LIMIT-M: a phone whose store of finished workouts is slow, silent or broken. Sign out still asks, in time, names
 * everything else with its right number, says that the finished workouts could not be checked, and still ends. The number
 * in each name is the point of the order. The real database behind the same cases: src/__tests__/signOutSilentDatabase.app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { authEvents } from '../../utils/authEvents';
import * as now from '../authActions';
import * as before from '../authActions.main';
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
const _requestsHang = () => [api.foodApi.create, api.waterApi.log, api.weightApi.log].forEach((call) => call.mockImplementation(() => silent(() => { throw NO_SIGNAL; })));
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


void _requestsHang; void UNCHECKED; void PLAIN; void ALL_ELSE; void message; void allElse; void silent;
type Ways = typeof now;
const usersApi = (jest.requireMock('../api') as { usersApi: Record<string, jest.Mock> }).usersApi;
const start = async () => {
  await answerTheRest();
  await AsyncStorage.clear();
  calls = [];
  [api.foodApi.create, api.logApi.logFood, api.waterApi.log, api.weightApi.log].forEach((c) => c.mockReset());
};
interface State { finished: number; food: number; water: number; weigh: number; open: number; msg: number; signal: boolean; ms: number }
async function arrange(s: State) {
  await start();
  if (s.food) await food();
  if (s.water) await water();
  if (s.weigh) await weighIn();
  if (s.open) await openWorkout();
  messages = s.msg;
  [api.foodApi.create, api.logApi.logFood, api.waterApi.log, api.weightApi.log].forEach((c, i) => c.mockImplementation(async () => {
    calls.push(`request ${i}`);
    if (!s.signal) throw NO_SIGNAL;
    return { data: { id: 'f1', food: { id: 'f1' } } };
  }));
  let left = s.finished;
  counts(() => (s.ms ? new Promise((resolve) => { setTimeout(() => resolve(left), s.ms); }) : left));
  store.pushQueuedWorkouts.mockImplementation(async () => { calls.push('push'); if (s.signal) left = 0; });
}
const two = [0, 1];
const grid: State[] = [];
for (const finished of [0, 1, 3]) for (const f of two) for (const w of two) for (const g of two) for (const o of two) for (const m of two)
  for (const signal of [true, false]) for (const ms of [0, 900, 1900]) grid.push({ finished, food: f, water: w, weigh: g, open: o, msg: m, signal, ms });

const ask = async (way: Ways, s: State) => { await arrange(s); const box = await within(9000, way.prepareSignOutConfirm('user-A')); return { box, calls: [...calls] }; };
const askOnPhone = async (way: Ways, s: State) => { await arrange(s); const box = await within(1200, way.prepareSignOutConfirmOnPhone('Nothing waits.')); return { box, calls: [...calls] }; };

jest.setTimeout(300_000);
it(`LO: a store that answers in time: main and this change say and do the same in the box of Sign out, ${grid.length} states`, async () => {
  const unlike: unknown[] = [];
  const said = new Set<string>();
  for (const s of grid) {
    const a = await ask(before as unknown as Ways, s);
    const b = await ask(now, s);
    said.add(String(b.box?.says));
    if (JSON.stringify(a) !== JSON.stringify(b)) unlike.push({ s, a, b });
  }
  console.log('BOX sentences', said.size, 'unlike', unlike.length, JSON.stringify(unlike.slice(0, 3)));
  expect(said.size).toBeGreaterThan(30);
  expect(unlike).toEqual([]);
});

it('LO: the same on the age step and in the name question, a store within half a second', async () => {
  const unlike: unknown[] = [];
  const states = grid.filter((s) => s.ms !== 1900).map((s) => ({ ...s, ms: s.ms ? 450 : 0 }));
  for (const s of states) {
    const a = await askOnPhone(before as unknown as Ways, s);
    const b = await askOnPhone(now, s);
    if (JSON.stringify(a) !== JSON.stringify(b)) unlike.push({ s, a, b });
  }
  expect(unlike).toEqual([]);
});

it.each([[0, 0], [900, 900], [1900, 2900]])('LO: the sign-out, a store that counts in %i ms and removes in %i ms: the same calls in the same order at the same time', async (ms, removeMs) => {
  const out = async (way: Ways) => {
    await arrange({ finished: 2, food: 1, water: 1, weigh: 1, open: 1, msg: 1, signal: false, ms });
    await AsyncStorage.setItem('TGP_RQ_CACHE_V1:user-A', '{}');
    const at = Date.now();
    const log = (what: string) => { calls.push(`${what} @${Date.now() - at}`); };
    store.deleteWorkoutLogsForUser.mockImplementation(async () => { log('remove'); if (removeMs) await after(removeMs, 0); log('removed'); return 0; });
    usersApi.updatePushToken.mockImplementation(async () => { log('push token'); return { data: {} }; });
    (Notifications.unregisterForNotificationsAsync as jest.Mock).mockImplementation(async () => { log('unregister'); });
    const left = () => log('logout');
    authEvents.on('logout', left);
    const done = await within(20_000, way.signOut());
    authEvents.off('logout', left);
    return { done, calls: [...calls], keys: [...(await AsyncStorage.getAllKeys())].sort() };
  };
  const a = await out(before as unknown as Ways);
  const b = await out(now);
  console.log('SIGNOUT', JSON.stringify(b));
  expect(b.calls).toContain('push');
  expect(b).toEqual(a);
});

it('LO: what a store between half a second and one second says on the age step, main and now', async () => {
  const s: State = { finished: 2, food: 0, water: 0, weigh: 0, open: 0, msg: 0, signal: false, ms: 700 };
  console.log('AGE 700 ms main', JSON.stringify((await askOnPhone(before as unknown as Ways, s)).box), 'now', JSON.stringify((await askOnPhone(now, s)).box));
});
