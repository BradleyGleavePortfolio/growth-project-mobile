(globalThis as unknown as { MUT?: string }).MUT = 'silentgoeson';
/**
 * HEALTH-WEIGHT-GONE-M: one run at a time in the whole app (Home, Health and the Connect sheet each start runs, and an
 * older list of weights must never arrive after a newer one), and the word that weights changed on the way to the pages.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { beginOnDeviceConnect, connectOnDevice, refreshOnDevice, resumeOnDeviceImport, type OnDeviceImportDeps } from '../onDeviceSync';
import { recordLocalAuthorization, retireOnDeviceState } from '../onDeviceState';
import { HealthKitClient } from '../healthkit/healthKitClient';
import type { WearableConnection } from '../../../api/wearablesConnectionsApi';

/** Apple Health that answers what `mockAnswers` names and never the rest. */
let mockAnswers: string[] = [];
let mockSheet: () => void = () => undefined;
jest.mock('react-native-health', () => {
  const native: Record<string, unknown> = new Proxy({}, {
    get: (_t, k: string) => {
      if (k === '__esModule') return true;
      if (k === 'default') return native;
      if (k === 'initHealthKit') return (_p: unknown, cb: (e: null) => void) => { mockSheet = () => cb(null); };
      return (_o: unknown, cb: (e: null, r: unknown[]) => void) => { if (mockAnswers.includes(k)) cb(null, []); };
    },
  });
  return native;
});

const REMOTE = [{ id: 'conn-1', provider: 'APPLE_HEALTHKIT' as const, status: 'connected' as const }];
const readUserId = async () => 'maya';
const tick = () => new Promise((r) => { setTimeout(r, 0); });
afterEach(() => { jest.useRealTimers(); });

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

it('fix 6. a read that Apple Health never answers ends after a minute, and Health and Connect run', async () => {
  const client = new HealthKitClient();
  const window = { since: new Date(0), until: new Date(1) };
  const fence = await beginOnDeviceConnect({ readUserId });
  mockAnswers = ['getWeightSamples', 'getDailyStepCountSamples']; // some answer, heart rate and the rest do not
  jest.useFakeTimers();
  const ran: string[] = [];
  const run = (name: string) => async () => { ran.push(name); return { postedCount: 0, complete: true }; };
  const home = refreshOnDevice('APPLE_HEALTHKIT', REMOTE, { readUserId, syncHealthKit: async () => { await client.readSamples(window); return { postedCount: 0, complete: true }; } }).catch(() => 'ended');
  await jest.advanceTimersByTimeAsync(10);
  const health = refreshOnDevice('APPLE_HEALTHKIT', REMOTE, { readUserId, syncHealthKit: run('Health') });
  const sheet = connectOnDevice('APPLE_HEALTHKIT', fence, { readUserId, register: async () => ({ id: 'conn-1' }) as WearableConnection, syncHealthKit: run('Connect') });
  await jest.advanceTimersByTimeAsync(59_000);
  expect(ran).toEqual([]);
  await jest.advanceTimersByTimeAsync(1_000);
  expect(await home).toBe('ended');
  await Promise.all([health, sheet]);
  expect(ran.sort()).toEqual(['Connect', 'Health']);
});

it('fix 6. the read of the weights ends too; one that is answered leaves no timer; the permission sheet waits for the person', async () => {
  const client = new HealthKitClient();
  const window = { since: new Date(0), until: new Date(1) };
  jest.useFakeTimers();
  mockAnswers = ['getWeightSamples'];
  expect(await client.readWeights(window)).toEqual([]);
  expect(jest.getTimerCount()).toBe(0);
  mockAnswers = [];
  const read = client.readWeights(window).catch(() => 'ended');
  await jest.advanceTimersByTimeAsync(60_000);
  expect(await read).toBe('ended');
  let asked = false;
  const permission = client.requestAuth().then(() => { asked = true; });
  await jest.advanceTimersByTimeAsync(60 * 60_000);
  expect(asked).toBe(false);
  mockSheet();
  await permission;
  expect(asked).toBe(true);
});

it('7. Health Connect is as it was: a run of it holds no other', async () => {
  Object.defineProperty(Platform, 'OS', { get: () => 'android', configurable: true });
  await recordLocalAuthorization({ userId: 'maya', connectionId: 'conn-2', source: 'HEALTH_CONNECT' });
  const remote = [{ id: 'conn-2', provider: 'HEALTH_CONNECT' as const, status: 'connected' as const }];
  void refreshOnDevice('HEALTH_CONNECT', remote, { readUserId, syncHealthConnect: () => new Promise(() => undefined) });
  await tick();
  const second = await refreshOnDevice('HEALTH_CONNECT', remote, { readUserId, syncHealthConnect: async () => ({ normalizedCount: 0, complete: true }) });
  expect(second.kind).toBe('imported');
});
