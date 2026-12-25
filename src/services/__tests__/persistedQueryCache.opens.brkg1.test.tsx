jest.mock('../PersistedQueryCacheGate', () => jest.requireActual('../PersistedQueryCacheGate.brkg1'));
/**
 * APP-OPENS-M - what is written, what comes back, and what the gate does when a step of its own throws.
 * The start of the whole app is in src/__tests__/appOpensWhateverWasLeft.root.test.tsx.
 *
 * Real parts: the shared query client, its saved cache, the gate, the seal, the library (AsyncStorage jest mock).
 */
jest.mock('../sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
import React from 'react';
import { Text } from 'react-native';
import { act, cleanup, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider, dehydrate, hydrate, onlineManager, useQuery } from '@tanstack/react-query';
import * as cache from '../queryClient';
import { PersistedQueryCacheGate, PERSISTED_CACHE_RESTORE_TIMEOUT_MS } from '../PersistedQueryCacheGate';
import { sealCacheValue } from '../queryCacheCrypto';
import { captureErrorWithoutPii } from '../sentry';
import { logger } from '../../utils/logger';
import { CLOSED_WHILE, leaveCache, readLeft, spoilLeft } from '../../testSupport/leftCache';

const { queryClient, createIdentityPersistence, persisterKeyForUser, QUERY_CACHE_BUSTER } = cache;
const A = { name: 'Ana', secret: 'private to Ana' };
const B = { name: 'Bea', secret: 'private to Bea' };
const never = () => new Promise<never>(() => undefined);
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const settle = (ms = 50) => act(async () => { await pass(ms); });
const names = (client: QueryClient) => client.getQueryCache().getAll().map((q) => q.queryKey[0]);
const broken = () => { throw new Error(`broken at ${A.secret}`); };
let warn: jest.SpyInstance;

/** The file as a build before this change wrote it: every read, with what the library lays beside it. */
const writeAsBefore = async (userId: string, client: QueryClient, more: unknown[] = []) => {
  const { queries } = dehydrate(client, { shouldDehydrateQuery: () => true });
  const file = { buster: QUERY_CACHE_BUSTER, timestamp: Date.now(), clientState: { mutations: [], queries: [...queries, ...more] } };
  await AsyncStorage.setItem(persisterKeyForUser(userId), await sealCacheValue(JSON.stringify(file)));
};
async function start(userId = 'user-A', timeoutMs?: number) {
  const client = new QueryClient();
  const kept = createIdentityPersistence(userId, { client });
  return { client, kept, outcome: await kept.restore({ timeoutMs }) };
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  await cache.retireAndDrainIdentityPersistences();
  queryClient.clear();
  onlineManager.setOnline(true);
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('the file', () => {
  it.each(Object.entries(CLOSED_WHILE))('closed while %s: no read without an answer is written, and no promise', async (what, session) => {
    if (what === 'a read waits for a signal') onlineManager.setOnline(false);
    await leaveCache('user-A', A, session, pass);
    const { queries } = (await readLeft('user-A')).clientState;
    expect(queries.filter((q: { state: { status: string } }) => q.state.status === 'pending')).toEqual([]);
    expect(JSON.stringify(queries)).not.toContain('"promise"');
    expect(queries[0].state.data).toEqual(A);
    if (what === 'a read that has data runs again') expect(queries[1].state.data).toEqual([{ id: 'h1' }]);
  });

  it('a file of an older build with reads that ran: the good reads come back, a failed one with them, the others are asked again', async () => {
    const old = new QueryClient();
    old.setQueryData(['me'], A);
    void old.prefetchQuery({ queryKey: ['runs'], queryFn: never });
    await old.prefetchQuery({ queryKey: ['failed'], retry: false, queryFn: () => Promise.reject(new Error('x')) });
    old.setQueryData(['habits'], []);
    await writeAsBefore('user-A', old);
    old.clear();
    const { client, outcome } = await start();
    expect([outcome, names(client), client.getQueryData(['me'])]).toEqual(['restored', ['me', 'failed', 'habits'], A]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('nothing is lost with a read without an answer: a page shows and asks the same with it and without it', async () => {
    const old = new QueryClient();
    void old.prefetchQuery({ queryKey: ['timezone'], queryFn: never });
    const [{ promise: _promise, ...kept }] = dehydrate(old, { shouldDehydrateQuery: () => true }).queries;
    old.clear();
    const seen: unknown[] = [];
    for (const queries of [[JSON.parse(JSON.stringify(kept))], []]) {
      const client = new QueryClient();
      hydrate(client, { queries, mutations: [] });
      const frames: unknown[] = [];
      const ask = jest.fn(async () => 'Europe/Vienna');
      const Page = () => {
        const { data, status, fetchStatus } = useQuery({ queryKey: ['timezone'], queryFn: ask });
        frames.push([data, status, fetchStatus]);
        return null;
      };
      const page = await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
      await settle();
      await page.unmount();
      client.clear();
      seen.push([frames, ask.mock.calls.length]);
    }
    expect(seen[0]).toEqual(seen[1]);
    expect(seen[1]).toEqual([[[undefined, 'pending', 'fetching'], ['Europe/Vienna', 'success', 'idle']], 1]);
  });

  it('a file with null among its reads: nothing of it stays, what was in memory before does, and the next change is written', async () => {
    const old = new QueryClient();
    old.setQueryData(['me'], A);
    await writeAsBefore('user-A', old, [null]);
    old.clear();
    const client = new QueryClient();
    client.setQueryData(['above the gate'], 1);
    const kept = createIdentityPersistence('user-A', { client });
    expect(await kept.restore()).toBe('failed');
    expect(names(client)).toEqual(['above the gate']);
    expect(await AsyncStorage.getItem(persisterKeyForUser('user-A'))).toBeNull();
    expect(warn.mock.calls).toEqual([['queryClient', 'the saved cache could not be brought back and is removed']]);
    client.setQueryData(['habits'], []);
    await pass(1500);
    expect((await readLeft('user-A')).clientState.queries.map((q: { queryKey: unknown[] }) => q.queryKey[0])).toEqual(['above the gate', 'habits']);
  });

  it.each<[string, () => Promise<unknown>, number]>([
    ['with null among its reads', () => spoilLeft('user-A', (file) => { file.clientState.queries.push(null); }), 1],
    ['cut in the middle', () => spoilLeft('user-A', (file) => JSON.stringify(file).slice(0, 200)), 1],
    ['that lost the half of its seal', async () => { const key = persisterKeyForUser('user-A'); const sealed = (await AsyncStorage.getItem(key))!; await AsyncStorage.setItem(key, sealed.slice(0, sealed.length / 2)); }, 1],
    ['that is well', async () => undefined, 0],
    ['that is two days old', async () => { jest.setSystemTime(Date.now() + 48 * 3600_000); }, 0],
    ['that is not there', () => AsyncStorage.clear(), 0],
  ])('a file %s: the crash report hears of a broken one only, in one fixed sentence without what was in it or whose it was', async (_what, prepare, reports) => {
    await leaveCache('user-A', A, () => undefined, pass);
    await prepare();
    (captureErrorWithoutPii as jest.Mock).mockClear();
    await start();
    expect((captureErrorWithoutPii as jest.Mock).mock.calls.map(([err, where]) => [(err as Error).message, where]))
      .toEqual(Array(reports).fill(['The saved cache could not be read and is removed', {}]));
  });

  it('a running read is not even handed to the file, so the library does not speak up when it fails', async () => {
    const say = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { client, kept } = await start();
    void client.prefetchQuery({ queryKey: ['timezone'], retry: false, queryFn: () => new Promise((_, no) => { setTimeout(() => no(new Error('x')), 3000); }) });
    await pass(100);
    client.setQueryData(['habits'], []);
    await pass(5000);
    kept.retire();
    expect(say.mock.calls).toEqual([]);
  });

  it('the library itself breaks after the first read came in: that read goes again', async () => {
    const old = new QueryClient();
    old.setQueryData(['me'], A);
    old.setQueryData(['habits'], []);
    await writeAsBefore('user-A', old);
    old.clear();
    const client = new QueryClient();
    const build = client.getQueryCache().build.bind(client.getQueryCache());
    const spy = jest.spyOn(client.getQueryCache(), 'build').mockImplementationOnce(build).mockImplementationOnce(broken);
    expect(await createIdentityPersistence('user-A', { client }).restore()).toBe('failed');
    expect([spy.mock.calls.length, names(client)]).toEqual([2, []]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private');
  });

  it('signed out while the broken file is being removed: the start says so and writes nothing more', async () => {
    await writeAsBefore('user-A', new QueryClient(), [null]);
    const remove = AsyncStorage.removeItem.bind(AsyncStorage);
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (k: string) => { await new Promise((r) => setTimeout(r, 100)); return remove(k); });
    const client = new QueryClient();
    const kept = createIdentityPersistence('user-A', { client });
    const restoring = kept.restore();
    await pass(50);
    kept.retire();
    await pass(100);
    expect(await restoring).toBe('retired');
    client.setQueryData(['habits'], []);
    await pass(1500);
    expect(await AsyncStorage.getItem(persisterKeyForUser('user-A'))).toBeNull();
  });

  it('a broken file that answers only after the time limit is never read into memory', async () => {
    await writeAsBefore('user-A', new QueryClient(), [null]);
    const get = AsyncStorage.getItem.bind(AsyncStorage);
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (k: string) => { await new Promise((r) => setTimeout(r, 200)); return get(k); });
    const starting = start('user-A', 100);
    await pass(101);
    const { client, outcome } = await starting;
    client.setQueryData(['habits'], []);
    await pass(3000);
    expect([outcome, names(client)]).toEqual(['timeout', ['habits']]);
    jest.restoreAllMocks();
    expect((await readLeft('user-A')).clientState.queries).toHaveLength(1);
  });

  it('200 files made at random from the app\'s own reads, as written now and as written before: every one opens with every answered read', async () => {
    let seed = 20261224;
    const roll = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    const values = [null, [], 0, '', { deep: [{ id: 'x' }] }, { pages: [[1], [2]], pageParams: [0, 1] }];
    const says = (client: QueryClient) => client.getQueryCache().getAll().map((q) => [q.queryHash, q.state.status, q.state.data]);
    let ran = 0;
    for (let i = 0; i < 200; i += 1) {
      const client = new QueryClient({ defaultOptions: queryClient.getDefaultOptions() });
      const kept = createIdentityPersistence('user-A', { client });
      await kept.restore();
      for (let step = 0; step <= 1 + roll(8); step += 1) {
        const queryKey = [['me'], ['habits'], ['scheduling', 'timezone'], ['community', 'voice', roll(3)]][roll(4)];
        const what = roll(7);
        if (what < 2) client.setQueryData(queryKey, values[roll(values.length)]);
        else if (what === 2) void client.prefetchQuery({ queryKey, queryFn: never });
        else if (what === 3) void client.prefetchQuery({ queryKey, queryFn: () => Promise.reject(new Error('Network Error')) });
        else if (what === 4) void client.prefetchQuery({ queryKey, queryFn: broken, retry: false });
        else if (what === 5) onlineManager.setOnline(roll(2) === 0);
        else void client.invalidateQueries({ queryKey });
        await pass(roll(900));
      }
      await pass(roll(5000)); // closed at any moment, often before the last change is written
      kept.retire();
      const answered = says(client).filter(([, status]) => status !== 'pending');
      const left = await AsyncStorage.getItem(persisterKeyForUser('user-A')) ? (await readLeft('user-A')).clientState.queries : null;
      ran += Number(client.getQueryCache().getAll().some((q) => q.state.status === 'pending' && q.promise));
      const now = await start();
      expect([i, now.outcome, says(now.client)]).toEqual([i, left ? 'restored' : 'empty', (left ?? []).map((q: { queryHash: string; state: { status: string; data?: unknown } }) => [q.queryHash, q.state.status, q.state.data])]);
      now.kept.retire();
      await writeAsBefore('user-A', client);
      const before = await start();
      expect([i, before.outcome, says(before.client)]).toEqual([i, 'restored', answered]);
      before.kept.retire();
      [client, now.client, before.client].forEach((c) => c.clear());
      onlineManager.setOnline(true);
      await AsyncStorage.clear();
    }
    expect(ran).toBeGreaterThan(50); // so many of them kept the app shut before
  });
});

describe('the gate, when a step of its own throws', () => {
  const App = ({ userId }: { userId: string | null }) => (
    <PersistedQueryCacheGate userId={userId}>
      <Page userId={userId} />
    </PersistedQueryCacheGate>
  );
  const Page = ({ userId }: { userId: string | null }) => <Text testID="page">{`${userId}: ${JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state.data))}`}</Text>;
  const both = async () => {
    await leaveCache('user-A', A, (client) => void client.setQueryData(['only Ana has this'], A), pass);
    await leaveCache('user-B', B, () => undefined, pass);
  };
  const open = async (userId: string) => { const r = await render(<App userId={userId} />); await settle(); return r; };
  const page = (r: Awaited<ReturnType<typeof open>>) => r.queryByTestId('page')?.props.children ?? 'shut';
  const go = async (r: Awaited<ReturnType<typeof open>>, userId: string | null) => { await r.rerender(<App userId={userId} />); await settle(); };
  /** The next persistence that is made is the real one with one step changed. */
  const nextWith = (change: Partial<cache.IdentityPersistence>) => {
    const make = createIdentityPersistence;
    jest.spyOn(cache, 'createIdentityPersistence').mockImplementationOnce((...args) => Object.assign(make(...args), change));
  };
  const logged = () => warn.mock.calls.map(([, line]) => line);

  it('the drain may be passed over: the next person gets in with the own reads only', async () => {
    await both();
    let threw = false;
    nextWith({ drain: async () => { if (threw) return 'drained'; threw = true; return broken(); } });
    const r = await open('user-A');
    await go(r, 'user-B');
    expect(page(r)).toBe(`user-B: ${JSON.stringify([B])}`);
    expect(logged()).toEqual(['the start goes on after a step threw: drain']);
  });

  it('the clear may not: when it throws the plain clear does it, and the next person meets nothing of the last one', async () => {
    await both();
    const r = await open('user-A');
    expect(page(r)).toContain('private to Ana');
    jest.spyOn(queryClient, 'cancelQueries').mockImplementationOnce(broken);
    await go(r, 'user-B');
    expect(page(r)).toBe(`user-B: ${JSON.stringify([B])}`);
    expect(logged()).toEqual(['the start goes on after a step threw: clear']);
  });

  it.each([['the next person', 'user-B'], ['the way in after a sign-out', null]])('when the plain clear throws too, %s does not open over the old data, and does once it can be cleared', async (_who, next) => {
    await both();
    const r = await open('user-A');
    const clear = jest.spyOn(queryClient, 'clear').mockImplementation(broken);
    await go(r, next);
    await settle(20_000);
    expect([page(r), names(queryClient)]).toEqual(['shut', ['me', 'only Ana has this']]);
    clear.mockRestore();
    await go(r, 'user-C');
    expect(page(r)).toBe('user-C: []');
  });

  it.each<[string, () => void]>([
    ['the restore throws with half of it in memory', () => nextWith({ restore: async () => { queryClient.setQueryData(['half'], A); return broken(); } })],
    ['the saved cache cannot even be made', () => void jest.spyOn(cache, 'createIdentityPersistence').mockImplementationOnce(broken)],
  ])('%s: the person gets in with an empty cache, and the next one meets nothing of it', async (_what, prepare) => {
    await both();
    prepare();
    const r = await open('user-A');
    expect(page(r)).toBe('user-A: []');
    expect(logged()).toEqual(['the start goes on after a step threw: restore']);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private');
    queryClient.setQueryData(['me'], A);
    await go(r, 'user-B');
    expect(page(r)).toBe(`user-B: ${JSON.stringify([B])}`);
  });

  it('signed out and in as another person while the restore still runs, which then throws: the other one keeps the own reads', async () => {
    await both();
    let fail: () => void = () => undefined;
    nextWith({ restore: () => new Promise((_, no) => { fail = () => no(new Error('late')); }) });
    const r = await open('user-A');
    expect(page(r)).toBe('shut');
    await go(r, null);
    expect(page(r)).toBe('null: []');
    await leaveCache('user-B', B, () => undefined, pass);
    await go(r, 'user-B');
    fail();
    await settle();
    expect([page(r), queryClient.getQueryData(['me'])]).toEqual([`user-B: ${JSON.stringify([B])}`, B]);
    expect(logged()).toEqual([]);
  });

  it('the gate is put away and comes again for the same person: what this person has in memory stays', async () => {
    await both();
    const r = await open('user-A');
    queryClient.setQueryData(['just answered'], A);
    await r.unmount();
    const again = await open('user-A');
    expect([page(again).startsWith('user-A'), queryClient.getQueryData(['just answered'])]).toEqual([true, A]);
  });

  it('signed out while the clear is slow, and Bea is in before it throws: the memory of Bea stays as it is', async () => {
    await both();
    const r = await open('user-A');
    jest.spyOn(queryClient, 'cancelQueries').mockImplementationOnce(async () => { await new Promise((go) => setTimeout(go, 2000)); throw new Error('late'); });
    await go(r, null);
    await go(r, 'user-B');
    expect(page(r)).toBe(`user-B: ${JSON.stringify([B])}`);
    queryClient.setQueryData(['mine'], B);
    await settle(3000);
    expect(queryClient.getQueryData(['mine'])).toEqual(B);
    expect(logged()).toEqual(['the start goes on after a step threw: clear']);
  });

  it.each<[string, () => void]>([
    ['refuses', () => (['getItem', 'setItem', 'removeItem', 'getAllKeys'] as const).forEach((k) => void jest.spyOn(AsyncStorage, k).mockRejectedValue(new Error('no storage') as never))],
    ['never answers', () => void jest.spyOn(AsyncStorage, 'getItem').mockImplementation(never)],
  ])('a start on a phone whose storage %s: the app opens', async (_what, prepare) => {
    prepare();
    const r = await open('user-A');
    await settle(PERSISTED_CACHE_RESTORE_TIMEOUT_MS);
    expect(page(r)).toBe('user-A: []');
  });
});
