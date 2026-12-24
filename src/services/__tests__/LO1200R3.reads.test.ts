/** AUDIT LO round 3: what the phone keeps of the reads, this build against the build of round 2, name by name and field by field. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import * as NOW from '../queryClient';
import * as R2 from '../queryClient.r2';
import { openCacheValue } from '../queryCacheCrypto';

const never = () => new Promise<never>(() => undefined);
async function fill(client: QueryClient, waits: boolean) {
  client.setQueryData(['scheduling', 'bookingOptions'], { buffer_after_minutes: 15 });
  client.setQueryData(['null'], null);
  client.setQueryData(['pages'], { pages: [[1], [2]], pageParams: [0, 1] });
  client.setQueryData(['deep', { a: 1, b: [2] }], 'x');
  await client.prefetchQuery({ queryKey: ['tagged'], queryFn: () => 7, meta: { persist: true, who: 'x' } });
  await client.prefetchQuery({ queryKey: ['private'], queryFn: () => 'no', meta: { persist: false } });
  await client.prefetchQuery({ queryKey: ['failed'], retry: false, queryFn: () => Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK')) });
  client.setQueryData(['failed later'], [1]);
  await client.fetchQuery({ queryKey: ['failed later'], retry: false, staleTime: 0, queryFn: () => Promise.reject(new Error('x')) }).catch(() => undefined);
  await client.invalidateQueries({ queryKey: ['null'], refetchType: 'none' });
  if (waits) void client.prefetchQuery({ queryKey: ['still read'], queryFn: never });
  for (const scope of [{ id: 'bookingOptions' }, { id: 'bookingOptions' }, undefined]) void new MutationObserver(client, { mutationFn: never, scope }).mutate(undefined).catch(() => undefined);
}
const states = (client: QueryClient) => client.getQueryCache().getAll().map((q) => [q.queryHash, q.meta, { ...q.state }]);

it.each([true, false])('the same reads are written, field by field, and the same come back (a read under way: %s)', async (waits) => {
  jest.useFakeTimers({ now: new Date('2026-12-23T19:00:00Z') });
  await AsyncStorage.clear();
  const client = new QueryClient();
  await fill(client, waits);
  const blobs: any[] = []; const back: any[] = [];
  for (const lib of [R2, NOW]) {
    const kept = lib.createIdentityPersistence('u', { client });
    expect(await kept.restore()).toBe('empty');
    client.removeQueries({ queryKey: ['touch'] }); client.setQueryData(['touch'], 1, { updatedAt: 1 }); // a change, so that the cache is written
    await jest.advanceTimersByTimeAsync(3000); await kept.drain();
    kept.retire(); await kept.drain();
    const blob = JSON.parse(await openCacheValue((await AsyncStorage.getItem(lib.persisterKeyForUser('u')))!));
    blobs.push(blob);
    for (const reader of [R2, NOW]) {
      const next = new QueryClient(); const k = reader.createIdentityPersistence('u', { client: next });
      const outcome = await k.restore().catch((e: Error) => e.message);
      expect(outcome).toBe(waits ? 'promise.then is not a function' : 'restored'); // with a read under way both builds throw
      back.push(states(next)); k.retire(); await k.drain(); next.clear();
    }
    await AsyncStorage.clear();
  }
  const plain = (b: any) => b.clientState.queries.map((q: any) => ({ ...q, dehydratedAt: 0 }));
  expect(plain(blobs[1])).toEqual(plain(blobs[0]));
  expect(plain(blobs[1]).map((q: any) => q.queryKey[0])).toEqual(['scheduling', 'null', 'pages', 'deep', 'tagged', 'failed', 'failed later', ...(waits ? ['still read'] : []), 'touch']);
  expect([blobs[1].buster, blobs[0].clientState.mutations.length, blobs[1].clientState.mutations]).toEqual([blobs[0].buster, 1, []]);
  for (const other of back.slice(1)) expect(other).toEqual(back[0]);
  expect(back[0].length).toBe(waits ? 7 : 8);
  client.clear(); jest.useRealTimers();
});
it('a file without a list of saves, or without a state, is read as before', async () => {
  const { sealCacheValue } = require('../queryCacheCrypto');
  for (const clientState of [{ queries: [] }, undefined, null]) {
    const seen = [];
    for (const lib of [R2, NOW]) {
      await AsyncStorage.setItem(lib.persisterKeyForUser('u'), await sealCacheValue(JSON.stringify({ buster: lib.QUERY_CACHE_BUSTER, timestamp: Date.now(), clientState })));
      const next = new QueryClient(); const k = lib.createIdentityPersistence('u', { client: next });
      seen.push([await k.restore(), next.getQueryCache().getAll().length, next.getMutationCache().getAll().length]); k.retire(); await k.drain(); next.clear();
    }
    expect(seen[1]).toEqual(seen[0]);
  }
});
