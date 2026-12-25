/**
 * What the app leaves on the phone when it is closed: the file is written by the app's own saved cache, with the app's
 * own rules for trying again, never by hand. `pass` moves the test's clock. The app ends `after` ms from the last step.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import { createIdentityPersistence, persisterKeyForUser, queryClient } from '../services/queryClient';
import { openCacheValue, sealCacheValue } from '../services/queryCacheCrypto';

type Pass = (ms: number) => Promise<unknown>;
const never = () => new Promise<never>(() => undefined);

/** One way each to be closed in the middle of a read. The good read beside it is ['me']. */
export const CLOSED_WHILE: Record<string, (client: QueryClient, pass: Pass) => Promise<unknown> | void> = {
  'nothing is read': () => undefined,
  'a read runs and another one was answered since': async (client, pass) => {
    void client.prefetchQuery({ queryKey: ['scheduling', 'timezone'], queryFn: never });
    await pass(100);
    client.setQueryData(['habits'], []);
  },
  'a read failed without signal and is tried again': (client) =>
    void client.prefetchQuery({ queryKey: ['scheduling', 'timezone'], queryFn: () => Promise.reject(new Error('Network Error')) }),
  'a read waits for a signal': (client) => void client.prefetchQuery({ queryKey: ['scheduling', 'timezone'], queryFn: never }),
  'a read that has data runs again': async (client, pass) => {
    client.setQueryData(['habits'], [{ id: 'h1' }]);
    await pass(1);
    void client.prefetchQuery({ queryKey: ['habits'], queryFn: never, staleTime: 0 });
    await pass(100);
    client.setQueryData(['touch'], 1);
  },
};

export async function leaveCache(userId: string, me: unknown, session: (typeof CLOSED_WHILE)[string], pass: Pass, after = 1500) {
  const client = new QueryClient({ defaultOptions: queryClient.getDefaultOptions() });
  const kept = createIdentityPersistence(userId, { client });
  await kept.restore();
  client.setQueryData(['me'], me);
  await pass(1500); // the page stands; the phone has written it
  await session(client, pass);
  await pass(after);
  kept.retire(); // the app is gone: nothing more is written
  await pass(50);
  await kept.drain();
  client.clear();
}

export const readLeft = async (userId: string) => JSON.parse(await openCacheValue((await AsyncStorage.getItem(persisterKeyForUser(userId)))!));
export const spoilLeft = async (userId: string, spoil: (file: { clientState: { queries: unknown[] } }) => unknown) => {
  const file = await readLeft(userId);
  const spoiled = spoil(file) ?? file;
  await AsyncStorage.setItem(persisterKeyForUser(userId), await sealCacheValue(typeof spoiled === 'string' ? spoiled : JSON.stringify(spoiled)));
};
