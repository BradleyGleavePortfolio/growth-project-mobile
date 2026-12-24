jest.mock('../queryClient', () => jest.requireActual('../n2subscribefirst.queryClient'));
jest.mock('../PersistedQueryCacheGate', () => jest.requireActual('../n2subscribefirst.Gate'));
/**
 * STEP-1200-2 - the saved cache keeps what was read and never a save. A save that comes back from the phone has no
 * function to run and nothing wakes it, so it could never be sent, and every later save of its scope would wait behind it.
 *
 * Real parts: the library, the app's own saved cache, its seal and its storage (AsyncStorage and SecureStore jest mocks).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { MutationObserver, QueryClient, dehydrate, onlineManager } from '@tanstack/react-query';
import { createIdentityPersistence, persisterKeyForUser, QUERY_CACHE_BUSTER, QUERY_CACHE_MAX_AGE, type IdentityPersistence } from '../queryClient';
import { openCacheValue, resetQueryCacheKeyForTests, sealCacheValue } from '../queryCacheCrypto';

const KEY = persisterKeyForUser('coach-1');
const SCOPE = { id: 'bookingOptions' };
const HOUR = 60 * 60 * 1000;
const never = () => new Promise<never>(() => undefined);
const running: { client: QueryClient; kept: IdentityPersistence }[] = [];
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);

async function start() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.mount();
  const kept = createIdentityPersistence('coach-1', { client });
  running.push({ client, kept });
  return { client, outcome: await kept.restore() };
}
/** A save as a page sends it. */
const send = (client: QueryClient, mutationFn: (input: string) => Promise<unknown>, input: string) =>
  void new MutationObserver(client, { mutationFn, scope: SCOPE }).mutate(input).catch(() => undefined);
const written = async () => {
  await pass(3000); // the phone writes its cache once a second
  await Promise.all(running.map(({ kept }) => kept.drain()));
  return JSON.parse(await openCacheValue((await AsyncStorage.getItem(KEY))!));
};
const names = (queries: { queryKey: unknown }[]) => queries.map((q) => JSON.stringify(q.queryKey)).sort();

/** What a phone wrote before this change: two reads, and a save that waits for another one of its scope. */
async function phoneFromBefore(age = 0) {
  const old = new QueryClient();
  old.setQueryData(['scheduling', 'bookingOptions'], { buffer_after_minutes: 15 });
  old.setQueryData(['habits'], [{ id: 'h1' }]);
  send(old, never, 'first');
  send(old, never, 'second');
  const clientState = dehydrate(old);
  expect(clientState.mutations.map((m) => [m.state.isPaused, m.scope])).toEqual([[true, SCOPE]]);
  await AsyncStorage.setItem(KEY, await sealCacheValue(JSON.stringify({ buster: QUERY_CACHE_BUSTER, timestamp: Date.now() - age, clientState })));
  old.clear();
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
  resetQueryCacheKeyForTests();
});
afterEach(() => {
  running.splice(0).forEach(({ client, kept }) => { kept.retire(); client.unmount(); client.clear(); });
  onlineManager.setOnline(true);
  jest.useRealTimers();
});

it('what is written: every read by its name, but the one that asked not to be kept and the one without an answer, and no save', async () => {
  const { client } = await start();
  client.setQueryData(['habits'], [{ id: 'h1' }]);
  await client.prefetchQuery({ queryKey: ['failed'], queryFn: () => Promise.reject(new Error('x')) });
  await client.prefetchQuery({ queryKey: ['not kept'], queryFn: () => 1, meta: { persist: false } });
  void client.prefetchQuery({ queryKey: ['still read'], queryFn: never });
  send(client, never, 'on its way');
  send(client, never, 'waits for it');
  const blob = await written();
  expect(Object.keys(blob).sort()).toEqual(['buster', 'clientState', 'timestamp']);
  expect(blob.buster).toBe(QUERY_CACHE_BUSTER);
  expect(blob.clientState.queries.map((q: { queryKey: unknown[]; state: { status: string; data?: unknown } }) => [q.queryKey[0], q.state.status, q.state.data])).toEqual([
    ['habits', 'success', [{ id: 'h1' }]],
    ['failed', 'error', undefined],
  ]);
  expect(blob.clientState.mutations).toEqual([]);
});

it('a cache written before this holds a waiting save: the start drops it, keeps every read, and the next save of its scope is sent', async () => {
  await phoneFromBefore();
  const { client, outcome } = await start();
  expect(outcome).toBe('restored');
  expect(names(client.getQueryCache().getAll())).toEqual(['["habits"]', '["scheduling","bookingOptions"]']);
  expect(client.getQueryData(['scheduling', 'bookingOptions'])).toEqual({ buffer_after_minutes: 15 });
  expect(client.getMutationCache().getAll()).toEqual([]);
  const server = jest.fn(async (_input: string) => undefined);
  send(client, server, 'after the start');
  await pass(100);
  expect(server.mock.calls.map(([input]) => input)).toEqual(['after the start']);
  const { clientState } = await written();
  expect([names(clientState.queries), clientState.mutations]).toEqual([['["habits"]', '["scheduling","bookingOptions"]'], []]);
});

it.each([['23 hours', 23, 'restored', 2], ['25 hours', 25, 'empty', 0]] as const)('how long is as it was: a cache of %s', async (_age, hours, outcome, reads) => {
  expect(QUERY_CACHE_MAX_AGE).toBe(24 * HOUR);
  await phoneFromBefore(hours * HOUR);
  const app = await start();
  expect([app.outcome, app.client.getQueryCache().getAll().length]).toEqual([outcome, reads]);
});

it('the app stays open and only loses the signal: both saves go when it is back, in their order, each once', async () => {
  const { client } = await start();
  onlineManager.setOnline(false);
  const server = jest.fn(async (_input: string) => undefined);
  send(client, server, 'first');
  send(client, server, 'second');
  await written();
  expect(server).not.toHaveBeenCalled();
  onlineManager.setOnline(true);
  await pass(100);
  expect(server.mock.calls.map(([input]) => input)).toEqual(['first', 'second']);
});
