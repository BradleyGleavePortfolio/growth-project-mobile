(globalThis as unknown as { MUT?: string }).MUT = 'sayoutcome';
/**
 * HEALTH-WEIGHT-GONE-M: one run at a time in the whole app (Home, Health and the Connect sheet each start runs, and an
 * older list of weights must never arrive after a newer one), and the word that weights changed on the way to the pages.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { beginOnDeviceConnect, connectOnDevice, refreshOnDevice, resumeOnDeviceImport, type OnDeviceImportDeps } from '../onDeviceSync';
import { recordLocalAuthorization, retireOnDeviceState } from '../onDeviceState';
import type { WearableConnection } from '../../../api/wearablesConnectionsApi';

const REMOTE = [{ id: 'conn-1', provider: 'APPLE_HEALTHKIT' as const, status: 'connected' as const }];
const readUserId = async () => 'maya';
const tick = () => new Promise((r) => { setTimeout(r, 0); });

beforeEach(async () => {
  Object.defineProperty(Platform, 'OS', { get: () => 'ios', configurable: true });
  await AsyncStorage.clear();
  await recordLocalAuthorization({ userId: 'maya', connectionId: 'conn-1', source: 'APPLE_HEALTHKIT' });
});

/** A sync that ends when told, and what ran at the same time. */
function slowSync() {
  const ends: Array<(how?: Error) => void> = [];
  let [running, most] = [0, 0];
  const syncHealthKit: OnDeviceImportDeps['syncHealthKit'] = () => {
    running += 1;
    most = Math.max(most, running);
    return new Promise((resolve, reject) => {
      ends.push((how) => { running -= 1; if (how) reject(how); else resolve({ postedCount: 1, complete: true }); });
    });
  };
  return { syncHealthKit, ends, most: () => most };
}

it('6. says that weights changed, also with a postedCount of 0, and says nothing when none did', async () => {
  const refresh = (weightsChanged?: boolean) =>
    refreshOnDevice('APPLE_HEALTHKIT', REMOTE, { readUserId, syncHealthKit: async () => ({ postedCount: 0, complete: true, weightsChanged }) });
  expect(await refresh(true)).toEqual({ kind: 'imported', source: 'APPLE_HEALTHKIT', connectionId: 'conn-1', postedCount: 0, complete: true, weightsChanged: true });
  expect(await refresh()).not.toHaveProperty('weightsChanged');
});

it('1. Home, Health, a resumed import and a Connect at once: one run after the other, also after one that failed', async () => {
  const { syncHealthKit, ends, most } = slowSync();
  const deps = { readUserId, syncHealthKit };
  const fence = await beginOnDeviceConnect(deps);
  const register = async () => ({ id: 'conn-1' }) as WearableConnection;
  const runs = Promise.allSettled([
    refreshOnDevice('APPLE_HEALTHKIT', REMOTE, deps),
    refreshOnDevice('APPLE_HEALTHKIT', REMOTE, deps),
    resumeOnDeviceImport('APPLE_HEALTHKIT', 'conn-1', fence, deps),
    connectOnDevice('APPLE_HEALTHKIT', fence, { ...deps, register }),
  ]);
  for (let i = 0; i < 4; i += 1) {
    while (ends.length <= i) await tick();
    await tick();
    expect(ends).toHaveLength(i + 1);
    ends[i](i === 0 ? new Error('lost') : undefined);
  }
  // Which of them goes first does not matter: the first one failed, the other three still ran.
  expect((await runs).map((r) => r.status).sort()).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'rejected']);
  expect(most()).toBe(1);
});

it('5. a run that waited looks again whether this phone is still connected', async () => {
  const { syncHealthKit, ends } = slowSync();
  const first = refreshOnDevice('APPLE_HEALTHKIT', REMOTE, { readUserId, syncHealthKit });
  const second = refreshOnDevice('APPLE_HEALTHKIT', REMOTE, { readUserId, syncHealthKit });
  while (ends.length < 1) await tick();
  await retireOnDeviceState('APPLE_HEALTHKIT');
  ends[0]();
  await first;
  expect(await second).toEqual({ kind: 'not_authorized', source: 'APPLE_HEALTHKIT' });
});
