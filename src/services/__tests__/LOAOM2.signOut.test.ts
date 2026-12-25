/** LO of APP-OPENS-M-2: what is typed while the phone's database is missing, and then the person signs out. */
let mockOpen: () => Promise<unknown>;
let mockLimit = true;
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: () => mockOpen() }));
jest.mock('../../lib/startupTimebox', () => {
  const actual = jest.requireActual('../../lib/startupTimebox');
  return { ...actual, withStartupTimeout: (work: Promise<unknown>, step: string, ms: number = actual.STARTUP_STEP_TIMEOUT_MS) => (step === 'workout database' && !mockLimit ? work : actual.withStartupTimeout(work, step, ms / 100)) };
});
jest.mock('../secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined) } }));
jest.mock('../api', () => ({
  __esModule: true, default: { get: jest.fn(async () => ({ data: {} })) },
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) }, profileApi: { get: jest.fn(async () => ({ data: {} })) },
  foodApi: { create: jest.fn() }, logApi: { logFood: jest.fn() }, waterApi: { log: jest.fn() }, weightApi: { log: jest.fn() }, workoutApi: { getAll: jest.fn(async () => ({ data: [] })) },
}));
jest.mock('../sentry', () => ({ setSentryUser: jest.fn(), captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('../../lib/userCache', () => ({ readUserCacheSync: jest.fn(() => ({ id: 'user-A' })), readUserCache: jest.fn(async () => ({ id: 'user-A' })), clearUserCache: jest.fn(async () => undefined) }));
jest.mock('../../storage/mmkv', () => ({
  clearAllStorage: jest.fn(async () => undefined),
  prefsStorage: { getString: () => undefined, getAllKeys: async () => [], delete: async () => undefined },
  cacheStorage: { getString: () => undefined, getAllKeys: async () => [], delete: async () => undefined },
  secureStorage: { getString: () => undefined },
}));
import AsyncStorage from '@react-native-async-storage/async-storage';
import { prepareSignOutConfirm, signOut } from '../authActions';
import { enqueue } from '../foodLogQueue';
import { __resetDatabaseForTests } from '../../offline/database';
import { openDatabaseAsync } from '../../offline/__fixtures__/phoneDatabase';

const { foodApi } = jest.requireMock('../api') as { foodApi: { create: jest.Mock } };
const never = () => new Promise<never>(() => undefined);
const refuses = async () => { throw new Error('unable to open database file'); };
const soon = <T,>(work: Promise<T>) => Promise.race([work, new Promise<string>((r) => setTimeout(() => r('no answer in 3 seconds'), 3000))]);

beforeEach(async () => {
  mockLimit = true;
  await AsyncStorage.clear();
  await __resetDatabaseForTests();
  foodApi.create.mockRejectedValue(Object.assign(new Error('Cannot reach server.'), { code: 'ERR_NETWORK' }));
  await enqueue({
    kind: 'manual',
    food: { name: 'Oats', brand_or_restaurant: null, category: 'grains', serving_description: '1 cup', serving_size_grams: 80, calories: 300, protein_g: 10, carbs_g: 54, fat_g: 5, tags: [], search_aliases: [] },
    log: { date: '2026-12-25', meal_type: 'breakfast', quantity_multiplier: 1 },
  });
});

it.each([['is well', openDatabaseAsync], ['cannot be opened', refuses], ['never answers', never]])('LO: a food waits without a signal, the database %s: the question at sign-out names the food', async (_what, open) => {
  mockOpen = open;
  expect(await soon(prepareSignOutConfirm('user-A'))).toBe('1 food has not synced yet and will be removed from this phone.');
});
it('LO control, as on main without the limit: the question at sign-out never comes while the database never answers', async () => {
  mockLimit = false;
  mockOpen = never;
  expect(await soon(prepareSignOutConfirm('user-A'))).toBe('no answer in 3 seconds');
});
it('LO: the database never answers: the sign-out itself ends, and the food is gone', async () => {
  mockOpen = never;
  expect(await soon(signOut('user-A').then(() => 'signed out'))).toBe('signed out');
  expect(await AsyncStorage.getItem('pending_food_logs_user-A')).toBeNull();
}, 15_000);
