jest.mock('../queryClient', () => jest.requireActual('../c1removalbounded.queryClient'));
jest.mock('../PersistedQueryCacheGate', () => jest.requireActual('../c1removalbounded.Gate'));
/** LS lens, growth-project-mobile#1207: the gate with each of its steps throwing, hanging or late, and the person changed in the middle. */
import React from 'react';
import { Text } from 'react-native';
import { act, cleanup, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import * as cache from '../queryClient';
import { PersistedQueryCacheGate } from '../PersistedQueryCacheGate';
import { sealCacheValue } from '../queryCacheCrypto';
import { logger } from '../../utils/logger';
import { leaveCache, readLeft, spoilLeft } from '../../testSupport/leftCache';

const { queryClient, persisterKeyForUser } = cache;
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
/** The clock goes on in small steps, so a page comes on when the gate opens and not at the end of the wait. */
const settle = async (ms: number) => { for (let gone = 0; gone === 0 || gone < ms; gone += 250) await act(async () => { await pass(Math.min(250, ms - gone)); }); };
const never = () => new Promise<never>(() => undefined);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let seed = 7;
const roll = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const pick = <T,>(list: readonly T[]): T => list[roll(list.length)];
const owners = () => queryClient.getQueryCache().getAll().map((q) => (q.state.data as { owner?: string } | undefined)?.owner).filter((o): o is string => !!o);
let warn: jest.SpyInstance;
let seen: { who: string | null; data: string[] }[] = [];
let answers: () => Promise<void> = async () => undefined;

const Page = ({ userId }: { userId: string | null }) => {
  const me = useQuery({ queryKey: ['me'], enabled: userId !== null, queryFn: async () => { const who = userId!; await answers(); return { owner: who }; }, staleTime: 0, retry: false });
  useQuery({ queryKey: ['habits'], enabled: userId !== null, queryFn: async () => { const who = userId!; await answers(); return { owner: who }; }, retry: false });
  seen.push({ who: userId, data: owners() });
  return <Text testID="page">{`${userId}:${(me.data as { owner?: string } | undefined)?.owner ?? '-'}`}</Text>;
};
const App = ({ userId }: { userId: string | null | undefined }) => (
  <QueryClientProvider client={queryClient}><PersistedQueryCacheGate userId={userId}><Page userId={userId ?? null} /></PersistedQueryCacheGate></QueryClientProvider>
);
type Shown = Awaited<ReturnType<typeof render>>;
const page = (r: Shown) => r.queryByTestId('page')?.props.children ?? 'shut';

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  seen = [];
  answers = async () => undefined;
  warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  await cache.retireAndDrainIdentityPersistences();
  queryClient.clear();
  jest.clearAllTimers();
  jest.useRealTimers();
});

const HANG = 'hangs';
it('300 random evenings with two people on one phone: nobody meets the data of the other, and nobody stands outside', async () => {
  const wrong: unknown[] = [];
  const tally = { opened: 0, shutByClear: 0, steps: {} as Record<string, number>, leftAfterSignOut: 0 };
  for (let run = 0; run < 300; run += 1) {
    await AsyncStorage.clear();
    queryClient.clear();
    seen = [];
    for (const who of ['user-A', 'user-B']) {
      if (roll(5) === 0) continue;
      await leaveCache(who, { owner: who }, (c) => { c.setQueryData(['only', who], { owner: who }); if (roll(2)) void c.prefetchQuery({ queryKey: ['open'], queryFn: never }); }, pass);
      const bad = roll(4);
      if (bad === 0) await spoilLeft(who, (f) => { f.clientState.queries.push(null); });
      if (bad === 1) await spoilLeft(who, (f) => JSON.stringify(f).slice(0, 20 + roll(300)));
    }
    warn.mockClear();
    const log: string[] = [];
    const count = (s: string) => { log.push(s); tally.steps[s] = (tally.steps[s] ?? 0) + 1; };
    const store = { get: AsyncStorage.getItem.bind(AsyncStorage), set: AsyncStorage.setItem.bind(AsyncStorage), remove: AsyncStorage.removeItem.bind(AsyncStorage), keys: AsyncStorage.getAllKeys.bind(AsyncStorage), many: AsyncStorage.removeMany.bind(AsyncStorage) };
    let calm = false;
    const how = (name: string, hang: boolean, max: number) => async () => {
      if (calm) return;
      const h = roll(10);
      if (h < 5) return;
      if (h < 8) { const ms = 50 + roll(max); count(`${name} late`); await wait(ms); return; }
      if (h === 8 || !hang) { count(`${name} throws`); throw new Error('private storage words'); }
      count(`${name} ${HANG}`); await never();
    };
    const get = how('read', true, 6000); const set = how('write', false, 5000); const rem = how('remove', false, 3000); const keys = how('list', true, 5000);
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (k: string) => { await get(); return store.get(k); });
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => { await set(); return store.set(k, v); });
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (k: string) => { await rem(); return store.remove(k); });
    jest.spyOn(AsyncStorage, 'getAllKeys').mockImplementation(async () => { await keys(); return store.keys(); });
    const cancel = queryClient.cancelQueries.bind(queryClient);
    const clear = queryClient.clear.bind(queryClient);
    let clearThrew = 0;
    jest.spyOn(queryClient, 'cancelQueries').mockImplementation(async (...a) => { const h = roll(6); if (!calm && h === 0) { count('cancel throws'); throw new Error('private'); } if (!calm && h === 1) { count('cancel late'); const done = cancel(...a); await wait(roll(2000)); return done; } return cancel(...a); });
    jest.spyOn(queryClient, 'clear').mockImplementation(() => { if (!calm && roll(6) === 0) { clearThrew += 1; count('clear throws'); throw new Error('private'); } clear(); });
    const make = cache.createIdentityPersistence;
    const making = jest.spyOn(cache, 'createIdentityPersistence').mockImplementation((...a) => {
      if (roll(12) === 0) { count('make throws'); throw new Error('private'); }
      const p = make(...a);
      const h = roll(10);
      if (h === 0) { const real = p.restore; p.restore = async (o) => { await real(o); count('restore throws after it came in'); throw new Error('private'); }; }
      if (h === 1) { p.restore = async () => { await wait(roll(3000)); count('restore throws late'); throw new Error('private'); }; }
      if (h === 2) { const real = p.drain; p.drain = async (o) => { await real(o); count('drain throws'); throw new Error('private'); }; }
      return p;
    });
    answers = async () => { const h = roll(6); if (h < 3) return; if (h < 5) { await wait(roll(6000)); return; } throw new Error('no signal'); };
    const people = ['user-A', 'user-B', null] as const;
    let now: string | null | undefined = pick(people);
    const r = await render(<App userId={now} />);
    const walk: unknown[] = [now];
    let threwBefore = 0;
    let since = 0;
    for (let step = 0; step < 2 + roll(5); step += 1) {
      await settle(pick([0, 1, 60, 400, 1200, 3000, 7000]));
      const next: string | null | undefined = pick([...people, undefined, now]);
      if (next !== now) { threwBefore = clearThrew; since = log.length; }
      now = next;
      walk.push(now);
      await r.rerender(<App userId={now} />);
    }
    if (now === undefined) { now = pick(people); walk.push(now); threwBefore = clearThrew; since = log.length; await r.rerender(<App userId={now} />); }
    await settle(16_000); // more than drain, clear, restore or purge, and a late removal together
    const threw = clearThrew - threwBefore;
    const shown = page(r);
    if (shown === 'shut') { if (threw >= 2 || (threw === 1 && log.slice(since).includes('cancel throws'))) tally.shutByClear += 1; else wrong.push([run, 'stands outside', walk, log.slice(-8)]); } else tally.opened += 1;
    const mixed = seen.filter((s) => s.data.some((o) => o !== s.who));
    if (mixed.length) wrong.push([run, 'met the data of the other', mixed[0], walk, log]);
    if (/private|user-/.test(JSON.stringify(warn.mock.calls.map((c) => c.map(String))))) wrong.push([run, 'the log says too much', warn.mock.calls.map((c) => c.map(String))]);
    // Whatever stood outside gets in with the next change of person on a calm phone.
    calm = true;
    making.mockImplementation((...a) => make(...a));
    answers = async () => undefined;
    seen = [];
    const last = now === 'user-B' ? 'user-A' : 'user-B';
    await r.rerender(<App userId={last} />);
    await settle(9000);
    if (page(r) !== `${last}:${last}`) wrong.push([run, 'the next person', last, page(r), walk]);
    if (seen.some((s) => s.data.some((o) => o !== s.who))) wrong.push([run, 'the next person met the data of the other', walk, log]);
    await r.rerender(<App userId={null} />);
    await settle(9000);
    if (page(r) !== 'null:-') wrong.push([run, 'the way in', page(r)]);
    const left = (await store.keys()).filter((k) => k.startsWith('TGP_RQ'));
    if (left.length) { tally.leftAfterSignOut += 1; wrong.push([run, 'a file is left after the sign-out', left, walk, log]); }
    await r.unmount();
    await settle(1);
    await cache.retireAndDrainIdentityPersistences();
    jest.restoreAllMocks();
    warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
  }
  console.log(`LSAO1 GATE ${JSON.stringify(tally)}`);
  expect(wrong.slice(0, 8)).toEqual([]);
}, 400_000);

it('PROBE removal: the broken file is found, and the phone never answers the removal', async () => {
  await leaveCache('user-A', { owner: 'user-A' }, () => undefined, pass);
  await spoilLeft('user-A', (f) => { f.clientState.queries.push(null); });
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(never);
  const r = await render(<App userId="user-A" />);
  await settle(60_000);
  expect(page(r)).toBe('user-A:user-A');
});

it('PROBE new gate: the clear throws twice, the page is put away and comes again: the next person', async () => {
  await leaveCache('user-A', { owner: 'user-A' }, () => undefined, pass);
  const r = await render(<App userId="user-A" />);
  await settle(100);
  expect(page(r)).toBe('user-A:user-A');
  const spy = jest.spyOn(queryClient, 'clear').mockImplementation(() => { throw new Error('x'); });
  await r.rerender(<App userId="user-B" />);
  await settle(100);
  expect(page(r)).toBe('shut');
  await r.unmount();
  spy.mockRestore();
  seen = [];
  const again = await render(<App userId="user-B" />);
  await settle(100);
  expect([page(again), seen.filter((s) => s.data.includes('user-A')).length]).toEqual(['user-B:user-B', 0]);
});

it('PROBE drain: it throws while a write of the last person is on its way, then signed out: no file is left', async () => {
  const make = cache.createIdentityPersistence;
  jest.spyOn(cache, 'createIdentityPersistence').mockImplementationOnce((...a) => { const p = make(...a); const real = p.drain; let once = true; return Object.assign(p, { drain: async (o?: { timeoutMs?: number }) => { if (once) { once = false; throw new Error('x'); } return real(o); } }); });
  const r = await render(<App userId="user-A" />);
  await settle(100);
  const set = AsyncStorage.setItem.bind(AsyncStorage);
  jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => { await wait(3000); return set(k, v); });
  queryClient.setQueryData(['x'], { owner: 'user-A' });
  await settle(1200);
  await r.rerender(<App userId={null} />);
  await settle(9000);
  expect([page(r), (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('TGP_RQ'))]).toEqual(['null:-', []]);
});

it('a transition that was overtaken does not clear the memory the next one has built, also when its clear throws late', async () => {
  await leaveCache('user-A', { owner: 'user-A' }, () => undefined, pass);
  await leaveCache('user-B', { owner: 'user-B' }, (c) => void c.setQueryData(['only', 'user-B'], { owner: 'user-B' }), pass);
  const r = await render(<App userId="user-A" />);
  await settle(100);
  jest.spyOn(queryClient, 'cancelQueries').mockImplementationOnce(async () => { await wait(2000); throw new Error('late'); });
  await r.rerender(<App userId={null} />);
  await settle(100);
  await leaveCache('user-B', { owner: 'user-B' }, (c) => void c.setQueryData(['only', 'user-B'], { owner: 'user-B' }), async (ms) => { await act(async () => { await pass(Math.min(ms, 150)); }); });
  await r.rerender(<App userId="user-B" />);
  await settle(100);
  expect(page(r)).toBe('user-B:user-B');
  queryClient.setQueryData(['mine'], { owner: 'user-B' });
  await settle(5000);
  expect(queryClient.getQueryData(['mine'])).toEqual({ owner: 'user-B' });
});

it('a read of the last person that is answered after the clear threw does not land with the next one', async () => {
  let answer: () => void = () => undefined;
  answers = () => new Promise<void>((r) => { answer = r; });
  const r = await render(<App userId="user-A" />);
  await settle(100);
  jest.spyOn(queryClient, 'cancelQueries').mockRejectedValueOnce(new Error('x'));
  const lateOfA = answer;
  answers = never;
  await r.rerender(<App userId="user-B" />);
  await settle(100);
  lateOfA();
  await settle(3000);
  expect([page(r), owners()]).toEqual(['user-B:-', []]);
  expect(JSON.stringify(await AsyncStorage.getItem(persisterKeyForUser('user-B')) ? await readLeft('user-B') : null)).not.toContain('user-A');
});

it('the writing cannot begin (subscribe throws): the person gets in, and the next one meets nothing of it', async () => {
  for (const bad of [false, true]) {
    await AsyncStorage.clear();
    await leaveCache('user-A', { owner: 'user-A' }, () => undefined, pass);
    if (bad) await spoilLeft('user-A', (f) => { f.clientState.queries.push(null); });
    jest.spyOn(queryClient.getQueryCache(), 'subscribe').mockImplementationOnce(() => { throw new Error('private'); });
    const r = await render(<App userId="user-A" />);
    await settle(1000);
    expect(page(r)).toBe('user-A:user-A');
    seen = [];
    await r.rerender(<App userId="user-B" />);
    await settle(1000);
    expect([page(r), seen.filter((s) => s.data.some((o) => o !== s.who)).length]).toEqual(['user-B:user-B', 0]);
    await r.unmount();
    await settle(1);
    queryClient.clear();
  }
});

it.each([0, 900, 3000])('after a broken file: signed out in the order of signOut() while a write is on its way for %s ms, and something changes afterwards: no file is left', async (slow) => {
  await leaveCache('user-A', { owner: 'user-A' }, () => undefined, pass);
  await spoilLeft('user-A', (f) => { f.clientState.queries.push(null); });
  const r = await render(<App userId="user-A" />);
  await settle(1500);
  const set = AsyncStorage.setItem.bind(AsyncStorage);
  jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => { await wait(slow); return set(k, v); });
  queryClient.setQueryData(['x'], { owner: 'user-A' });
  await settle(500);
  await act(async () => { const out = cache.retireAndDrainIdentityPersistences().then(() => cache.purgePersistedQueryCacheForAllUsers()).then(() => cache.settleAndClearQueryCache()); await pass(1100); await out; });
  queryClient.setQueryData(['late'], { owner: 'user-A' });
  await r.rerender(<App userId={null} />);
  await settle(9000);
  expect([page(r), (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('TGP_RQ')), owners()]).toEqual(['null:-', [], []]);
});

it('signed out while the broken file is found: the answer of the removal comes after the next sign-in of the same person', async () => {
  await leaveCache('user-A', { owner: 'user-A' }, () => undefined, pass);
  await spoilLeft('user-A', (f) => { f.clientState.queries.push(null); });
  const remove = AsyncStorage.removeItem.bind(AsyncStorage);
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementationOnce(async (k: string) => { await wait(2500); return remove(k); });
  const r = await render(<App userId="user-A" />);
  await settle(50);
  await r.rerender(<App userId={null} />);
  await settle(50);
  await r.rerender(<App userId="user-A" />);
  await settle(5000);
  expect(page(r)).toBe('user-A:user-A');
  queryClient.setQueryData(['later'], { owner: 'user-A' });
  await settle(1500);
  expect((await readLeft('user-A')).clientState.queries.length).toBeGreaterThan(1);
  void sealCacheValue;
});
