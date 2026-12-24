jest.mock('../queryClient', () => jest.requireActual('../m00base.queryClient'));
jest.mock('../PersistedQueryCacheGate', () => jest.requireActual('../m00base.Gate'));
/** LS lens, growth-project-mobile#1207: files with random damage, made from reads the app's own cache wrote. */
import React from 'react';
import { Text } from 'react-native';
import { act, cleanup, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createIdentityPersistence, persisterKeyForUser, queryClient, QUERY_CACHE_BUSTER } from '../queryClient';
import * as base from '../lsao1Base.queryClient';
import { isSealedCacheValue, openCacheValue, resetQueryCacheKeyForTests, sealCacheValue } from '../queryCacheCrypto';
import { logger } from '../../utils/logger';

const KEY = persisterKeyForUser('user-A');
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const never = () => new Promise<never>(() => undefined);
let seed = 1;
const roll = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const pick = <T,>(list: readonly T[]): T => list[roll(list.length)];
let warn: jest.SpyInstance;

type Rec = { queryHash?: unknown; queryKey?: unknown; state?: { status?: unknown; data?: unknown } };
type File = { buster: unknown; timestamp: unknown; clientState: { queries: Rec[]; mutations: unknown[] } };

/** One session of the app: reads of the shapes the pages have, by the app's own cache. Returns the plain text of the file. */
async function written(make: typeof createIdentityPersistence = createIdentityPersistence): Promise<string> {
  await AsyncStorage.clear();
  const client = new QueryClient({ defaultOptions: queryClient.getDefaultOptions() });
  const kept = make('user-A', { client });
  await kept.restore();
  client.setQueryData(['me'], { id: 'user-A', name: 'Ana private', units: 'kg', nothing: null });
  client.setQueryData(['habits'], Array.from({ length: 1 + roll(6) }, (_, i) => ({ id: `h${i}`, name: `private habit ${i} \u00e9\u{1F600} "q" \\`, done: roll(2) === 0 })));
  client.setQueryData(['coach', 'clients', { page: 1 }], { clients: [{ id: 'c1', name: 'private Bo' }], total: roll(50) });
  await client.prefetchInfiniteQuery({ queryKey: ['community', 'feed', 'w1'], initialPageParam: 0, queryFn: async () => ({ items: [{ id: `p${roll(99)}`, text: 'private post' }], next: null }) });
  client.setQueryData(['log', '2026-12-24'], []);
  void client.prefetchQuery({ queryKey: ['refused'], retry: false, queryFn: () => Promise.reject(Object.assign(new Error('private words'), { status: 403 })) });
  void client.prefetchQuery({ queryKey: ['scheduling', 'timezone'], queryFn: never });
  if (roll(2)) void client.prefetchQuery({ queryKey: ['habits'], queryFn: never, staleTime: 0 });
  await pass(50);
  client.setQueryData(['touch'], roll(1000));
  await pass(1500);
  kept.retire();
  await kept.drain();
  client.clear();
  return openCacheValue((await AsyncStorage.getItem(KEY))!);
}

const JUNK = [null, {}, [], '', 0, -1, 'x', true, 1e308, [null], { then: null }];
const nodes = (root: unknown): [Record<string, unknown>, string][] => {
  const out: [Record<string, unknown>, string][] = [];
  const walk = (v: unknown) => { if (v && typeof v === 'object') for (const k of Object.keys(v)) { out.push([v as Record<string, unknown>, k]); walk((v as Record<string, unknown>)[k]); } };
  walk(root);
  return out;
};
const DAMAGE: Record<string, (text: string) => string> = {
  'nothing is damaged': (t) => t,
  'cut': (t) => t.slice(0, roll(t.length)),
  'the front is gone': (t) => t.slice(roll(t.length)),
  'one letter is another': (t) => { const i = roll(t.length); return t.slice(0, i) + pick(['x', '"', '{', '}', '[', ']', ',', ':', '0', ' ', '\\', 'n']) + t.slice(i + 1); },
  'a piece is missing': (t) => { const i = roll(t.length); return t.slice(0, i) + t.slice(i + 1 + roll(60)); },
  'a value anywhere is junk': (t) => { const f = JSON.parse(t); const [o, k] = pick(nodes(f)); o[k] = pick(JUNK); return JSON.stringify(f); },
  'a value anywhere is gone': (t) => { const f = JSON.parse(t); const [o, k] = pick(nodes(f)); delete o[k]; return JSON.stringify(f); },
  'a part of a read is junk': (t) => { const f = JSON.parse(t) as File; const q = pick(f.clientState.queries) as Record<string, unknown>; q[pick(['state', 'queryKey', 'queryHash', 'meta', 'queryType', 'dehydratedAt'])] = pick(JUNK); return JSON.stringify(f); },
  'a part of a state is junk': (t) => { const f = JSON.parse(t) as File; const s = pick(f.clientState.queries).state as Record<string, unknown>; s[pick(['data', 'status', 'fetchStatus', 'dataUpdatedAt', 'error', 'isInvalidated', 'fetchMeta', 'fetchFailureReason'])] = pick(JUNK); return JSON.stringify(f); },
  'a promise in a new place': (t) => { const f = JSON.parse(t) as File; const at = pick([f, f.clientState, ...f.clientState.queries, ...f.clientState.queries.map((q) => q.state)]) as Record<string, unknown>; at.promise = pick([{}, 1, 'x', [], { then: null }, { then: {} }, null]); return JSON.stringify(f); },
  'a read twice': (t) => { const f = JSON.parse(t) as File; f.clientState.queries.push(JSON.parse(JSON.stringify(pick(f.clientState.queries)))); return JSON.stringify(f); },
  'the list is no list': (t) => { const f = JSON.parse(t) as { clientState: unknown }; const s = f.clientState as Record<string, unknown>; if (roll(2)) s.queries = pick(JUNK); else f.clientState = pick(JUNK); return JSON.stringify(f); },
  'the whole file is junk': () => pick(['null', '[]', '{}', '""', '0', 'true', '"x"', '', ' ', 'undefined', '{"clientState":{}}', '{"timestamp":1e308}']),
  'another build or another time': (t) => { const f = JSON.parse(t) as File; if (roll(2)) f.buster = pick(['tgp-rq-v3', null, 0]); else f.timestamp = pick([0, null, 'x', -5, Date.now() + 1e12, Date.now() - 25 * 3600_000, {}]); return JSON.stringify(f); },
  'two files in one': (t) => t + t.slice(roll(t.length)),
};
const SEALED: Record<string, (s: string) => string> = {
  'whole': (s) => s,
  'sealed text cut': (s) => s.slice(0, 9 + roll(s.length - 9)),
  'sealed text changed': (s) => { const i = 9 + roll(s.length - 9); return s.slice(0, i) + (s[i] === 'A' ? 'B' : 'A') + s.slice(i + 1); },
};

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.clearAllTimers();
  jest.useRealTimers();
});

const parse = (t: string): unknown => { try { return JSON.parse(t); } catch { return undefined; } };

it('1500 files with random damage: every one opens, nothing is shown that the file did not hold whole, a good file is never removed', async () => {
  const tally: Record<string, Record<string, number>> = {};
  const wrong: unknown[] = [];
  let texts: string[] = [];
  for (let i = 0; i < 1500; i += 1) {
    if (i % 100 === 0) texts = [await written(), await written(), await written(base.createIdentityPersistence as typeof createIdentityPersistence)];
    const kind = pick(Object.keys(DAMAGE));
    const text = DAMAGE[kind](pick(texts));
    const plain = roll(4) === 0;
    const outer = plain ? 'whole' : pick(['whole', 'whole', 'whole', 'whole', 'sealed text cut', 'sealed text changed']);
    const stored = plain ? text : SEALED[outer](await sealCacheValue(text));
    await AsyncStorage.clear();
    await AsyncStorage.setItem(KEY, stored);
    warn.mockClear();
    const client = new QueryClient({ defaultOptions: queryClient.getDefaultOptions() });
    const kept = createIdentityPersistence('user-A', { client });
    let outcome: string;
    try { outcome = await kept.restore({ timeoutMs: 4000 }); } catch (e) { outcome = `threw ${(e as Error).message}`; }
    const file = (outer === 'whole' ? parse(text) : undefined) as File | undefined;
    const held = Array.isArray(file?.clientState?.queries) ? file!.clientState.queries : [];
    const inMemory = client.getQueryCache().getAll();
    const left = await AsyncStorage.getItem(KEY);
    (tally[kind] ??= {})[outcome] = (tally[kind][outcome] ?? 0) + 1;
    const say = (what: string, more?: unknown) => wrong.push([i, kind, outer, plain, outcome, what, more]);
    if (!['restored', 'empty', 'failed'].includes(outcome)) say('did not open');
    for (const q of inMemory) {
      const same = held.some((h) => h && (h.queryHash == null || JSON.stringify(h.queryHash) === JSON.stringify(q.queryHash)) && JSON.stringify(h.state?.data) === JSON.stringify(q.state.data));
      if (!same) say('shows what the file did not hold', [q.queryHash, q.state.data]);
      if (q.state.status === 'pending') say('a read without an answer came back', q.queryHash);
    }
    if (outcome !== 'restored' && inMemory.length) say('something of it stayed');
    if (outcome === 'failed' && left !== null) say('the broken file is still there');
    if (outcome === 'restored' && !plain && left !== stored) say('a good file was removed');
    if (kind === 'nothing is damaged' && outer === 'whole' && outcome !== 'restored') say('a good file did not come back');
    if (/private|user-A/.test(JSON.stringify(warn.mock.calls))) say('the log says too much', warn.mock.calls);
    // The app goes on: something changes, the phone writes it, and the next start opens with it.
    client.setQueryData(['after'], i);
    await pass(1100);
    kept.retire();
    await kept.drain();
    const next = new QueryClient();
    let again: string;
    const nextKept = createIdentityPersistence('user-A', { client: next });
    try { again = await nextKept.restore({ timeoutMs: 4000 }); } catch (e) { again = `threw ${(e as Error).message}`; }
    if (again !== 'restored' || next.getQueryData(['after']) !== i) say('the next start is not a good one', [again, client.getQueryCache().getAll().map((q) => [q.queryHash, q.state.status])]);
    nextKept.retire();
    client.clear();
    next.clear();
  }
  console.log(`LSAO1 TALLY ${JSON.stringify(tally)}`);
  expect(wrong.slice(0, 12)).toEqual([]);
  expect(Object.keys(tally)).toHaveLength(Object.keys(DAMAGE).length);
}, 240_000);

it('what a page does with a read whose state lost its status, its data or its times: it asks again and does not break', async () => {
  const text = await written();
  const bad: [string, (s: Record<string, unknown>) => void][] = [
    ['no status', (s) => { delete s.status; }], ['success without data', (s) => { delete s.data; }], ['no times', (s) => { delete s.dataUpdatedAt; delete s.data; }],
    ['an empty state', (s) => { for (const k of Object.keys(s)) delete s[k]; }],
  ];
  for (const [what, spoil] of bad) {
    const f = JSON.parse(text) as File;
    spoil(f.clientState.queries.find((q) => q.queryHash === '["habits"]')!.state as Record<string, unknown>);
    await AsyncStorage.setItem(KEY, await sealCacheValue(JSON.stringify(f)));
    const client = new QueryClient();
    const kept = createIdentityPersistence('user-A', { client });
    const outcome = await kept.restore();
    jest.setSystemTime(Date.now() + 60_000);
    const Page = () => { const { data, isPending, isError } = useQuery<{ id: string }[]>({ queryKey: ['habits'], queryFn: async () => [{ id: 'fresh' }] }); return <Text testID="p">{isPending ? 'asks' : isError ? 'error' : data!.map((h) => h.id).join()}</Text>; };
    const r = await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
    await act(async () => { await pass(100); });
    expect([what, outcome, r.getByTestId('p').props.children]).toEqual([what, 'restored', 'fresh']);
    await r.unmount();
    kept.retire();
    client.clear();
  }
});

it('an update over the air, both ways: this code reads the file of the one before, the one before reads this one', async () => {
  const old = await written(base.createIdentityPersistence as typeof createIdentityPersistence);
  expect(old).toContain('"promise":{}');
  await AsyncStorage.setItem(KEY, await sealCacheValue(old));
  const now = new QueryClient();
  const nowKept = createIdentityPersistence('user-A', { client: now });
  expect(await nowKept.restore()).toBe('restored');
  const keys = (c: QueryClient) => c.getQueryCache().getAll().map((q) => q.queryHash).sort();
  const all = (JSON.parse(old) as File).clientState.queries.map((q) => String(q.queryHash)).sort();
  expect(keys(now)).toEqual(all.filter((h) => h !== '["scheduling","timezone"]'));
  nowKept.retire();
  const before = new QueryClient();
  await AsyncStorage.setItem(KEY, await sealCacheValue(old));
  await expect(base.createIdentityPersistence('user-A', { client: before }).restore()).rejects.toThrow('then');
  const fresh = await written();
  expect(fresh).not.toContain('"promise"');
  await AsyncStorage.setItem(KEY, await sealCacheValue(fresh));
  const back = new QueryClient();
  expect(await base.createIdentityPersistence('user-A', { client: back }).restore()).toBe('restored');
  expect(keys(back)).toEqual((JSON.parse(fresh) as File).clientState.queries.map((q) => String(q.queryHash)).sort());
  expect([base.QUERY_CACHE_BUSTER]).toEqual([QUERY_CACHE_BUSTER]);
  await base.retireAndDrainIdentityPersistences();
});

it('another key: a file sealed by another phone or after the key was lost is dropped, and the next one is good', async () => {
  const text = await written();
  await AsyncStorage.setItem(KEY, await sealCacheValue(text));
  const SecureStore = jest.requireMock('expo-secure-store') as { deleteItemAsync?: (k: string) => Promise<void>; setItemAsync: (k: string, v: string) => Promise<void> };
  await SecureStore.setItemAsync('tgp_rq_cache_aes_key_v1', 'ab'.repeat(32));
  resetQueryCacheKeyForTests();
  const client = new QueryClient();
  const kept = createIdentityPersistence('user-A', { client });
  expect(await kept.restore()).toBe('failed');
  expect([client.getQueryCache().getAll().length, await AsyncStorage.getItem(KEY)]).toEqual([0, null]);
  client.setQueryData(['after'], 1);
  await pass(1100);
  expect(isSealedCacheValue((await AsyncStorage.getItem(KEY))!)).toBe(true);
  kept.retire();
});

it('a huge file of 12 MB opens, real clock', async () => {
  const text = await written();
  jest.useRealTimers();
  const f = JSON.parse(text) as File;
  const row = f.clientState.queries.find((q) => q.queryHash === '["habits"]')!;
  row.state!.data = Array.from({ length: 60_000 }, (_, i) => ({ id: `h${i}`, name: 'x'.repeat(170) }));
  const big = JSON.stringify(f);
  await AsyncStorage.setItem(KEY, await sealCacheValue(big));
  const client = new QueryClient();
  const kept = createIdentityPersistence('user-A', { client });
  const t = Date.now();
  const outcome = await kept.restore({ timeoutMs: 4000 });
  console.log(`LSAO1 HUGE ${big.length} ${outcome} ${Date.now() - t}ms`);
  expect(['restored', 'timeout']).toContain(outcome);
  kept.retire();
  client.clear();
}, 60_000);
