/**
 * LO round 1 of growth-project-mobile#1293: what comes out for Maya. The played phone and server are the pull request's own
 * (weightList.test.ts), unchanged; the cases below are new.
 *
 * HEALTH-WEIGHT-GONE-M: a weight changed or deleted in the Health app is changed or gone in TGP too. The numbers in
 * the names are the points of the order.
 *
 * The real sync service, client, normalizer, pacer and phone storage run here. Only the native module and the
 * network are played: `health` is what the Health app holds, `server` keeps the weights as the backend does
 * (growth-project-backend#1439) and refuses what its body rules refuse. Synthetic data only.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AxiosError, AxiosHeaders } from 'axios';

jest.mock('react-native-health', () => {
  const none = jest.fn((_o: unknown, cb: (e: null, r: unknown[]) => void) => cb(null, []));
  const native: Record<string, unknown> = new Proxy(
    { initHealthKit: (_p: unknown, cb: (e: null) => void) => cb(null), getWeightSamples: jest.fn() },
    { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : k === '__esModule' ? true : k === 'default' ? native : none) },
  );
  return native;
});
/** Runs between the read of the list and the request. */
let mockBetween: () => void | Promise<void> = () => undefined;
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async (_alg: string, text: string) => {
    await mockBetween();
    return jest.requireActual('crypto').createHash('sha256').update(text).digest('hex');
  },
}));
jest.mock('../weightList', () => jest.requireActual('../lo1293WeightListById'));
const mockPost = jest.fn();
const mockPut = jest.fn();
jest.mock('../../../api', () => ({
  __esModule: true,
  default: { post: (...a: unknown[]) => mockPost(...a), put: (...a: unknown[]) => mockPut(...a) },
}));
jest.mock('../../../../utils/logger', () => ({ logger: { warn: jest.fn(), log: jest.fn(), error: jest.fn() } }));

import { HealthKitClient } from '../healthKitClient';
import { HealthKitSyncService, type HealthKitSyncResult } from '../healthKitSyncService';
import { createIngestPacer, INGEST_REQUESTS_PER_WINDOW, type IngestWireSample } from '../../ingestBatching';
import { getSyncProgress, recordLocalAuthorization, retireOnDeviceSource, retireOnDeviceStateAtSignOut, type OnDeviceScope } from '../../onDeviceState';
import { OnDeviceSessionChangedError, type SessionFence } from '../../sessionFence';
import { logger } from '../../../../utils/logger';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const MAYA: OnDeviceScope = { userId: 'maya', connectionId: '11111111-1111-4111-8111-111111111111', source: 'APPLE_HEALTHKIT' };
const OMAR: OnDeviceScope = { userId: 'omar', connectionId: '22222222-2222-4222-8222-222222222222', source: 'APPLE_HEALTHKIT' };
const NOON = new Date(2026, 4, 31, 12, 10).getTime();

type Weight = { at: number; kg: number };
type List = { connectionId: string; from: string; to: string; samples: IngestWireSample[] };

// ── What the Health app holds, and the server's weights: start time -> kilograms ──
let health: Weight[] = [];
const server = new Map<number, number>();
const readWeights = jest.requireMock('react-native-health').getWeightSamples as jest.Mock;
/** Apple's own time format: the phone's zone, no colon in the offset. */
const appleTime = (ms: number): string => new Date(ms).toISOString().replace('Z', '+0000');
const native = (w: Weight) => ({ id: `rec-${w.at}-${w.kg}`, value: w.kg, startDate: appleTime(w.at), endDate: appleTime(w.at) });
const hasNow = (o: { startDate: string; endDate: string; unit: string }) => {
  if (o.unit !== 'kg') throw new Error('asked in pounds');
  return health.filter((w) => w.at >= Date.parse(o.startDate) && w.at < Date.parse(o.endDate)).map(native);
};
/** The read for the list, not one of the ingest's days. */
const isLong = (o: { startDate: string; endDate: string }) => Date.parse(o.endDate) - Date.parse(o.startDate) > 2 * DAY;
const lists = (): List[] => mockPut.mock.calls.map((c) => c[1] as List);
const inTgp = (): number[] => [...server].sort(([a], [b]) => a - b).map(([, kg]) => kg);

function httpError(status: number, data: unknown = {}, headers: Record<string, string> = {}): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('http', String(status), config, {}, { status, statusText: '', headers, config, data });
}

/** The server's PUT: its refusals (replace-weights.dto.ts), then the exchange. */
function take(path: string, body: List) {
  expect(path).toBe('/v1/wearables/samples/weights');
  expect(Object.keys(body).sort()).toEqual(['connectionId', 'from', 'samples', 'to']);
  const [from, to] = [Date.parse(body.from), Date.parse(body.to)];
  const at = body.samples.map((s) => Date.parse(s.startAt));
  const bad = body.samples.length < 1 || body.samples.length > 250 || from >= to || to - from > 31 * DAY + HOUR
    || to > now + 10 * 60_000 || at.some((t) => t < from || t > to)
    || body.samples.some((s) => s.connectionId !== body.connectionId || s.metric !== 'BODY_WEIGHT_KG' || s.provider !== 'APPLE_HEALTHKIT' || 'userId' in s);
  if (bad) throw httpError(400, { error: 'WEARABLE_SAMPLES_QUERY_INVALID' });
  const listed = new Map(body.samples.map((s) => [Date.parse(s.startAt), s.value]));
  let [removed, added, kept] = [0, 0, 0];
  for (const [t, kg] of [...server]) {
    if (t < from || t > to) continue;
    if (listed.get(t) === kg) kept += 1;
    else { server.delete(t); removed += 1; }
  }
  for (const [t, kg] of listed) if (!server.has(t)) { server.set(t, kg); added += 1; }
  return { data: { removed, added, kept } };
}

// ── The phone ──
let now = NOON;
let who = MAYA.userId;
let stopped = false;
let slept: number[] = [];
let pacer = createIngestPacer();
const fence = (userId: string): SessionFence => {
  const check = () => { if (stopped || who !== userId) throw new OnDeviceSessionChangedError(); };
  return { userId, assertCurrent: async () => check(), throwIfStopped: check, cancel: () => { stopped = true; } };
};
const connect = (scope: OnDeviceScope = MAYA) => recordLocalAuthorization(scope, new Date(now));
const open = (scope: OnDeviceScope = MAYA): Promise<HealthKitSyncResult> =>
  new HealthKitSyncService(new HealthKitClient()).sync({ scope, fence: fence(scope.userId), now: new Date(now), sourceTz: 'UTC', ingestDeps: { pacer } });
/** The weights of the mornings, `from` to `to` days ago, at 07:30. */
const morning = (daysAgo: number, kg = 80 - daysAgo / 100): Weight => ({ at: new Date(2026, 4, 31 - daysAgo, 7, 30).getTime(), kg });
const mornings = (from: number, to: number): Weight[] => Array.from({ length: from - to + 1 }, (_, i) => morning(from - i));
/** Maya connected 20 days ago and opened the app yesterday: the server has the list of then. */
async function mayaSinceYesterday(weights = mornings(45, 0)) {
  now = NOON - 20 * DAY;
  health = weights.filter((w) => w.at < now);
  await connect();
  await open();
  now = NOON - DAY;
  health = weights.filter((w) => w.at < now);
  await open();
  now = NOON;
  health = weights;
  jest.clearAllMocks();
}

beforeEach(async () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  await AsyncStorage.clear();
  jest.clearAllMocks();
  health = [];
  server.clear();
  [now, who, stopped, slept] = [NOON, MAYA.userId, false, []];
  mockBetween = () => undefined;
  pacer = createIngestPacer({ now: () => now, sleep: async (ms) => { slept.push(ms); } });
  readWeights.mockImplementation((o, cb) => cb(null, hasNow(o)));
  mockPost.mockImplementation(async (_path: string, body: IngestWireSample[]) => {
    // The ingest only adds: a weight for a minute that is there already is skipped.
    for (const s of body) if (!server.has(Date.parse(s.startAt))) server.set(Date.parse(s.startAt), s.value);
    return { data: { inserted: body.length, skipped: 0 } };
  });
  mockPut.mockImplementation(async (path: string, body: List) => take(path, body));
});

const kgOf = (list: Weight[]): number[] => [...list].sort((a, b) => a.at - b.at).map((w) => w.kg);
const inHealthAndNotInTgp = (list: Weight[]): string[] => list.filter((w) => !server.has(w.at)).map((w) => new Date(w.at).toISOString().slice(0, 10));

describe('A. a true weight never disappears on the server because of what this phone sends', () => {
  /** The old phone sent every morning; the new one is connected while Health still fills, and is half full the next day too. */
  async function newPhoneHalfFull() {
    for (const w of mornings(29, 1)) server.set(w.at, w.kg);
    now = NOON - DAY;
    health = [morning(28), morning(3)];
    await connect();
    await open();
    now = NOON;
    await open();
  }

  it('A1. Health is half full on the day after the first weight, and nothing was deleted: no true weight goes', async () => {
    await newPhoneHalfFull();
    expect(inHealthAndNotInTgp(mornings(29, 1))).toEqual([]);
  });

  it('A2. then the app stays closed for a month: every true weight is there when it opens again', async () => {
    await newPhoneHalfFull();
    now = NOON + 31 * DAY;
    health = [...mornings(29, 1), { at: now - HOUR, kg: 79 }];
    await open();
    now += HOUR;
    await open();
    expect(inHealthAndNotInTgp(mornings(29, 1))).toEqual([]);
  });

  it('A3. opened every day, and Health is full after five more days: every true weight is back', async () => {
    await newPhoneHalfFull();
    for (let i = 1; i <= 4; i += 1) { now = NOON + i * DAY; await open(); }
    now = NOON + 5 * DAY;
    health = [...mornings(29, 1), { at: now - HOUR, kg: 79 }];
    await open();
    now += DAY;
    await open();
    expect(inHealthAndNotInTgp(mornings(29, 1))).toEqual([]);
  });

  it('A4. a second phone whose Health is three days behind: the weights of the first one stay', async () => {
    let other: [string, string][] = [];
    const theOtherPhone = async () => {
      const mine: [string, string][] = [];
      for (const k of await AsyncStorage.getAllKeys()) mine.push([k, (await AsyncStorage.getItem(k)) as string]);
      await AsyncStorage.clear();
      for (const [k, v] of other) await AsyncStorage.setItem(k, v);
      other = mine;
    };
    now = NOON - 20 * DAY;
    health = mornings(45, 21);
    await connect();
    await open();
    now = NOON - 10 * DAY;
    health = mornings(45, 11);
    await open();
    await theOtherPhone();
    await connect();
    await open();
    await theOtherPhone();
    now = NOON;
    health = mornings(45, 0);
    await open();
    expect(server.size).toBe(46);
    await theOtherPhone();
    health = mornings(45, 3);
    await open();
    await theOtherPhone();
    health = mornings(45, 0);
    now += HOUR;
    await open();
    expect(inHealthAndNotInTgp(mornings(45, 0))).toEqual([]);
  });
});

describe('B. a weight deleted or corrected in Health is gone or right in TGP after the next opening', () => {
  const wrong = { at: morning(5).at, kg: 180 };

  it('B1. on the day Maya connects: deleted, gone', async () => {
    health = mornings(29, 0).map((w) => (w.at === wrong.at ? wrong : w));
    await connect();
    await open();
    expect(inTgp()).toContain(180);
    health = health.filter((w) => w.kg !== 180);
    now += HOUR;
    await open();
    expect(inTgp()).not.toContain(180);
  });

  it('B2. on the day Maya connects: corrected for the same minute, right', async () => {
    health = mornings(29, 0).map((w) => (w.at === wrong.at ? wrong : w));
    await connect();
    await open();
    health = mornings(29, 0);
    now += HOUR;
    await open();
    expect(server.get(wrong.at)).toBe(morning(5).kg);
  });

  it('B3. control: the day after Connect it is gone', async () => {
    health = mornings(29, 0).map((w) => (w.at === wrong.at ? wrong : w));
    await connect();
    await open();
    health = mornings(29, 0);
    now += DAY;
    await open();
    expect(server.get(wrong.at)).toBe(morning(5).kg);
  });

  it('B4. connected with the build in the store, then updated: the wrong weight of last week, deleted after the update, goes', async () => {
    await mayaSinceYesterday(mornings(45, 0).map((w) => (w.at === wrong.at ? wrong : w)));
    const key = (await AsyncStorage.getAllKeys()).find((k) => k.includes('progress')) as string;
    const kept = JSON.parse((await AsyncStorage.getItem(key)) as string);
    delete kept.weights; // the build in the store keeps none
    await AsyncStorage.setItem(key, JSON.stringify(kept));
    await open(); // the first run after the update
    expect(inTgp()).toContain(180);
    health = health.filter((w) => w.kg !== 180);
    for (let i = 1; i <= 3; i += 1) {
      now = NOON + i * DAY;
      health = [...health, { at: now - HOUR, kg: 79 }];
      await open();
    }
    expect(inTgp()).not.toContain(180);
  });
});

describe('C. controls: what works', () => {
  it('C1. deleted, corrected, and moved to another day: Health and TGP agree', async () => {
    await mayaSinceYesterday(mornings(45, 0).map((w) => (w.at === morning(5).at ? { ...w, kg: 180 } : w.at === morning(9).at ? { ...w, kg: 8 } : w)));
    await open();
    health = [...mornings(45, 0).filter((w) => w.at !== morning(9).at), { at: morning(12).at + HOUR, kg: 80.5 }];
    now += HOUR;
    await open();
    expect(inTgp()).toEqual(kgOf(health));
  });

  it('C2. a weight written into Health for a day last week reaches TGP', async () => {
    await mayaSinceYesterday();
    await open();
    health = [...health, { at: morning(8).at + HOUR, kg: 80.7 }];
    now += HOUR;
    await open();
    expect(inTgp()).toContain(80.7);
  });

  it('C3. reading switched off, a failed read, a sign-out during the read: nothing goes', async () => {
    await mayaSinceYesterday(mornings(45, 1));
    await open();
    jest.clearAllMocks();
    const all = health;
    health = [];
    now += HOUR;
    await open();
    health = all.filter((w) => w.at !== morning(5).at);
    readWeights.mockImplementation((o, cb) => (isLong(o) ? cb('inaccessible', null) : cb(null, hasNow(o))));
    now += HOUR;
    await open();
    readWeights.mockImplementation((o, cb) => { if (isLong(o)) stopped = true; cb(null, hasNow(o)); });
    now += HOUR;
    await open();
    expect(mockPut).not.toHaveBeenCalled();
    expect(server.size).toBe(45);
    stopped = false;
    readWeights.mockImplementation((o, cb) => cb(null, hasNow(o)));
    now += HOUR;
    await open();
    expect(server.size).toBe(44); // and the deletion follows as soon as Health can be read
  });

  it('C4. a lost answer, and a list that comes late: right after two more openings', async () => {
    await mayaSinceYesterday();
    await open();
    let late: () => void = () => undefined;
    mockPut.mockImplementationOnce(async (path: string, body: List) => { late = () => { take(path, body); }; throw new AxiosError('timeout', 'ECONNABORTED'); });
    health = health.filter((w) => w.at !== morning(5).at);
    now += HOUR;
    await open();
    expect(inTgp()).toContain(morning(5).kg);
    health = health.filter((w) => w.at !== morning(4).at);
    now += 60_000;
    await open();
    late();
    now += HOUR;
    await open();
    expect(inTgp()).toEqual(kgOf(health));
  });

  it('C5. what goes out for one deleted weight on a normal day', async () => {
    await mayaSinceYesterday();
    await open();
    jest.clearAllMocks();
    health = health.filter((w) => w.at !== morning(5).at);
    now += HOUR;
    await open();
    expect(lists().length).toBe(1);
    expect(lists()[0].samples.length).toBeGreaterThan(0);
    expect(inTgp()).toEqual(kgOf(health));
  });
});
