/* LO lens, growth-project-mobile#1207 round 1. Throwaway: never merge. The smallest fix of C1, tried. */
jest.mock('../services/queryClient', () => jest.requireActual('../services/queryClient.fixC1'));
import React from 'react';
import { Text } from 'react-native';
import { act, cleanup, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as cache from '../services/queryClient';
import { PersistedQueryCacheGate } from '../services/PersistedQueryCacheGate';
import { sealCacheValue, openCacheValue } from '../services/queryCacheCrypto';

const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const key = cache.persisterKeyForUser('user-A');
beforeEach(async () => { jest.useFakeTimers(); await AsyncStorage.clear(); cache.queryClient.clear(); });
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); const d = cache.retireAndDrainIdentityPersistences(); await pass(2000); await d; cache.queryClient.clear(); jest.useRealTimers(); });
const file = (queries: unknown[], age = 0) => sealCacheValue(JSON.stringify({ buster: cache.QUERY_CACHE_BUSTER, timestamp: Date.now() - age, clientState: { mutations: [], queries } }));

it.each([['a broken file', [null], 0], ['a file of the day before', [], 30 * 3600_000]])('the removal never answers, %s: the app opens', async (_w, queries, age) => {
  await AsyncStorage.setItem(key, await file(queries as unknown[], age as number));
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(() => new Promise(() => undefined));
  const r = await render(<PersistedQueryCacheGate userId="user-A"><Text testID="page">in</Text></PersistedQueryCacheGate>);
  await act(async () => { await pass(1500); });
  expect(r.queryByTestId('page')).not.toBeNull();
});
it('the removal lands late, after the next write: the write after that stands', async () => {
  await AsyncStorage.setItem(key, await file([null]));
  const real = AsyncStorage.removeItem.bind(AsyncStorage);
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (k: string) => { await new Promise((r) => setTimeout(r, 5000)); return real(k); });
  const r = await render(<PersistedQueryCacheGate userId="user-A"><Text testID="page">in</Text></PersistedQueryCacheGate>);
  await act(async () => { await pass(1100); });
  expect(r.queryByTestId('page')).not.toBeNull();
  cache.queryClient.setQueryData(['me'], 1); await pass(1500);
  expect(await AsyncStorage.getItem(key)).toContain('tgp-aes1:');
  await pass(4000);
  cache.queryClient.setQueryData(['home'], 2); await pass(1500);
  expect(JSON.parse(await openCacheValue((await AsyncStorage.getItem(key))!)).clientState.queries).toHaveLength(2);
});
