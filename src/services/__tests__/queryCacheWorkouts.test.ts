/**
 * NO-SIGNAL-WORKOUT - the coach's workouts stay on the phone for seven days, for a gym without a signal. Everything else in
 * the saved cache lives for a day, as before, and a sign-out takes all of it.
 *
 * Real parts: the library, the app's own saved cache, its seal and its storage (AsyncStorage and SecureStore jest mocks).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, dehydrate } from '@tanstack/react-query';
import { createIdentityPersistence, persisterKeyForUser, purgePersistedQueryCacheForAllUsers, QUERY_CACHE_BUSTER, type IdentityPersistence } from '../queryClient';
import { openCacheValue, sealCacheValue } from '../queryCacheCrypto';

const HOUR = 60 * 60 * 1000;
const LIST = ['assignments', 'me'];
const WORKOUTS = [{ id: 'today' }, { id: 'tomorrow' }];
const running: { client: QueryClient; kept: IdentityPersistence }[] = [];
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);

/** What the phone wrote `hours` ago; the workouts in it were read `read` hours ago. */
async function phoneFrom(hours: number, read = hours) {
  const old = new QueryClient();
  old.setQueryData(LIST, WORKOUTS, { updatedAt: Date.now() - read * HOUR });
  old.setQueryData(['assignments', 'today'], WORKOUTS[0], { updatedAt: Date.now() - hours * HOUR });
  old.setQueryData(['habits'], [{ id: 'h1' }], { updatedAt: Date.now() - hours * HOUR });
  const file = { buster: QUERY_CACHE_BUSTER, timestamp: Date.now() - hours * HOUR, clientState: dehydrate(old) };
  await AsyncStorage.setItem(persisterKeyForUser('ana'), await sealCacheValue(JSON.stringify(file)));
  old.clear();
}
async function start(userId = 'ana') {
  const client = new QueryClient();
  const kept = createIdentityPersistence(userId, { client });
  running.push({ client, kept });
  return { client, outcome: await kept.restore() };
}
const names = (queries: { queryKey: unknown }[]) => queries.map((q) => JSON.stringify(q.queryKey)).sort();
const inMemory = (client: QueryClient) => names(client.getQueryCache().getAll());

beforeEach(async () => { jest.useFakeTimers(); await AsyncStorage.clear(); });
afterEach(() => {
  running.splice(0).forEach(({ client, kept }) => { kept.retire(); client.clear(); });
  jest.useRealTimers();
});

it.each([['25 hours', 25], ['six days', 6 * 24]])('opened again after %s: the workouts are there, as old as they are, and nothing else is', async (_what, hours) => {
  await phoneFrom(hours);
  const { client, outcome } = await start();
  expect([outcome, inMemory(client), client.getQueryData(LIST)]).toEqual(['restored', ['["assignments","me"]'], WORKOUTS]);
  expect(Date.now() - client.getQueryState(LIST)!.dataUpdatedAt).toBe(hours * HOUR);
  // The next write of the phone holds no old food or health answers any more.
  client.setQueryData(['me'], { id: 'ana' });
  await pass(3000);
  const file = JSON.parse(await openCacheValue((await AsyncStorage.getItem(persisterKeyForUser('ana')))!));
  expect(names(file.clientState.queries)).toEqual(['["assignments","me"]', '["me"]']);
});

it('after eight days they are gone, also from a file that was written again in between without a signal', async () => {
  await phoneFrom(8 * 24);
  const old = await start();
  expect([old.outcome, inMemory(old.client), await AsyncStorage.getItem(persisterKeyForUser('ana'))]).toEqual(['empty', [], null]);
  await phoneFrom(1, 8 * 24);
  expect(inMemory((await start()).client)).toEqual(['["assignments","today"]', '["habits"]']);
});

it('they stay while no page reads them, and somebody else on this phone never gets them', async () => {
  await phoneFrom(25);
  const { client } = await start();
  await pass(3 * HOUR);
  expect(client.getQueryData(LIST)).toEqual(WORKOUTS);
  expect((await start('bea')).client.getQueryData(LIST)).toBeUndefined();
});

it('a sign-out takes them from the phone', async () => {
  await phoneFrom(25);
  const { kept } = (await start(), running[0]);
  kept.retire();
  await kept.drain();
  await purgePersistedQueryCacheForAllUsers();
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.includes('ana'))).toEqual([]);
  expect((await start()).outcome).toBe('empty');
});
