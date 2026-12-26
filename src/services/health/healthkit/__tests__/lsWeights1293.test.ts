/**
 * LS lens, round 1 of growth-project-mobile#1293: true weights that go. The stage is that of weightList.test.ts, but
 * that a date of Apple Health may hold a part of a millisecond, as it does on a phone. Synthetic data only.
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
const mockPost = jest.fn();
const mockPut = jest.fn();
jest.mock('../../../api', () => ({
  __esModule: true,
  default: { post: (...a: unknown[]) => mockPost(...a), put: (...a: unknown[]) => mockPut(...a) },
}));
jest.mock('../../../../utils/logger', () => ({ logger: { warn: jest.fn(), log: jest.fn(), error: jest.fn() } }));

import { HealthKitClient } from '../healthKitClient';
import { HealthKitSyncService, type HealthKitSyncResult } from '../healthKitSyncService';
import { createIngestPacer, type IngestWireSample } from '../../ingestBatching';
import { recordLocalAuthorization, type OnDeviceScope } from '../../onDeviceState';
import { OnDeviceSessionChangedError, type SessionFence } from '../../sessionFence';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const MAYA: OnDeviceScope = { userId: 'maya', connectionId: '11111111-1111-4111-8111-111111111111', source: 'APPLE_HEALTHKIT' };
const OMAR: OnDeviceScope = { userId: 'omar', connectionId: '22222222-2222-4222-8222-222222222222', source: 'APPLE_HEALTHKIT' };
const NOON = new Date(2026, 4, 31, 12, 10).getTime();

/** `at` may hold a part of a millisecond, as a date in Apple Health does. */
type Weight = { at: number; kg: number };
type List = { connectionId: string; from: string; to: string; samples: IngestWireSample[] };

// ── What the Health app holds, and the server's weights: start time -> kilograms ──
let health: Weight[] = [];
const server = new Map<number, number>();
const readWeights = jest.requireMock('react-native-health').getWeightSamples as jest.Mock;
/**
 * Apple's own time format, rounded to the nearest millisecond as NSDateFormatter does it (CFDateFormatter.c,
 * CFDateFormatterCreateStringWithAbsoluteTime: `* 1000.0 + 0.5`). react-native-health hands each date over that way.
 */
const appleTime = (ms: number): string => new Date(Math.floor(ms + 0.5)).toISOString().replace('Z', '+0000');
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

/** A weight written at this local moment, with a part of a millisecond. */
const written = (daysAgo: number, h: number, m: number, s: number, ms: number, kg: number): Weight => ({ at: new Date(2026, 4, 31 - daysAgo, h, m, s).getTime() + ms, kg });
/** Which of these weights TGP does not have. */
const missing = (all: Weight[]): number[] => all.filter((w) => server.get(Math.floor(w.at + 0.5)) !== w.kg).map((w) => w.kg);

describe('B1. the oldest weight this phone has sent, written with a part of a millisecond', () => {
  it.each([
    ['rounded up (.6)', 345.6],
    ['rounded down (.3), the control', 345.3],
  ])('B1. a new client weighs in twice, on two mornings: both weights are in TGP, %s', async (_name, ms) => {
    const first = written(1, 7, 30, 12, ms, 81);
    const second = written(0, 7, 31, 0, 0, 80.8);
    now = NOON - DAY;
    health = [first];
    await connect();
    await open();
    expect(missing([first])).toEqual([]);
    now = NOON;
    health = [first, second];
    await open();
    await open();
    expect(missing([first, second])).toEqual([]);
  });

  it('B1. it is not back a day, a week or three weeks later', async () => {
    const first = written(1, 7, 30, 12, 345.6, 81);
    now = NOON - DAY;
    health = [first];
    await connect();
    await open();
    const lost: number[] = [];
    for (const days of [1, 7, 21]) {
      now = NOON - DAY + days * DAY;
      health = [...health, { at: now - HOUR, kg: 80 - days / 10 }];
      await open();
      lost.push(missing([first]).length);
    }
    expect(lost).toEqual([0, 0, 0]);
  });
});

describe('B2. a new phone whose Health is still being filled', () => {
  const old = () => mornings(29, 1);
  /** The old phone's weights are in TGP; the new one connects at `at` with a part of them in Health. */
  async function newPhone(at: number, part: Weight[]) {
    for (const w of old()) server.set(w.at, w.kg);
    now = at;
    health = part;
    await connect();
    await open();
    expect(missing(old())).toEqual([]);
  }

  it('B2. Connect ten minutes to midnight, opened again ten minutes after it: no true weight goes', async () => {
    await newPhone(new Date(2026, 4, 30, 23, 50).getTime(), [morning(28), morning(2)]);
    now += 20 * 60_000;
    await open();
    expect(missing(old())).toEqual([]);
  });

  it('B2. Health is whole five days later: every weight TGP had is there again', async () => {
    await newPhone(NOON - DAY, [morning(28), morning(2)]);
    now = NOON;
    await open();
    now = NOON + 5 * DAY;
    health = old();
    await open();
    await open();
    expect(missing(old())).toEqual([]);
  });

  it('B2. Health is whole that same night, and the app is opened a month later: every weight is there again', async () => {
    await newPhone(NOON - DAY, [morning(28), morning(2)]);
    now = NOON;
    await open();
    now = NOON + 32 * DAY;
    health = [...old(), { at: now - HOUR, kg: 79 }];
    await open();
    await open();
    expect(missing(old())).toEqual([]);
  });
});

describe('two phones of one client', () => {
  const store = async () => Object.fromEntries(await Promise.all((await AsyncStorage.getAllKeys()).map(async (k) => [k, await AsyncStorage.getItem(k)])));
  const put = async (s: Record<string, string | null>) => {
    await AsyncStorage.clear();
    for (const [k, v] of Object.entries(s)) if (v != null) await AsyncStorage.setItem(k, v);
  };

  it('C. the second phone does not have this morning yet: what it takes away, and what the first phone brings back', async () => {
    await mayaSinceYesterday(mornings(45, 1));
    await open();
    const a = await store(); // both phones know the same; from here each has its own
    health = mornings(45, 0);
    now = NOON + HOUR;
    await open(); // phone A sends this morning's weight
    const aAfter = await store();
    const after: Record<string, number> = { sent: missing([morning(0)]).length };
    await put(a);
    now = NOON + DAY;
    health = mornings(45, 1); // phone B, behind
    await open();
    after.behind = missing([morning(0)]).length;
    await put(aAfter);
    health = mornings(45, 0);
    now = NOON + DAY + HOUR;
    await open(); // phone A again, one day on
    after.back = missing([morning(0)]).length;
    expect(after).toEqual({ sent: 0, behind: 0, back: 0 });
  });
});

describe('a long random life', () => {
  /** mulberry32 */
  const dice = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  it('any mix of weights added, changed and deleted, of failures, lost and late answers: Health and TGP agree in the end, and a weight that stood in both never went', async () => {
    const wrong: string[] = [];
    let puts = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = dice(seed);
      await AsyncStorage.clear();
      server.clear();
      mockPut.mockClear();
      now = NOON - 60 * DAY;
      health = Array.from({ length: 6 }, (_, i) => ({ at: now - (i * 4 + 1) * DAY, kg: 80 + i }));
      await connect();
      await open();
      now += DAY + HOUR;
      await open();
      const covered = Math.min(...health.map((w) => w.at));
      for (let step = 0; step < 25; step += 1) {
        now += r() < 0.05 ? 35 * DAY : Math.ceil(r() * 40) * HOUR;
        const what = r();
        const pick = health[Math.floor(r() * health.length)];
        if (what < 0.5) health = [...health, { at: now - Math.ceil(r() * 100) * 60_000, kg: 70 + Math.round(r() * 200) / 10 }];
        else if (what < 0.6) health = [...health, { at: Math.max(covered + 1, now - Math.ceil(r() * 8 * 24) * HOUR), kg: 70 + Math.round(r() * 200) / 10 }];
        else if (what < 0.75 && health.length > 3 && now - pick.at < 20 * DAY) health = health.filter((w) => w !== pick);
        else if (what < 0.85 && now - pick.at < 20 * DAY) health = health.map((w) => (w === pick ? { ...w, kg: w.kg + 0.3 } : w));
        let late: (() => void) | null = null;
        const how = r();
        if (how < 0.1) mockPost.mockRejectedValueOnce(httpError(500));
        else if (how < 0.2) mockPut.mockRejectedValueOnce(httpError(503));
        else if (how < 0.3) mockPut.mockImplementationOnce(async (p: string, b: List) => { take(p, b); throw new AxiosError('timeout', 'ECONNABORTED'); });
        else if (how < 0.4) mockPut.mockImplementationOnce(async (p: string, b: List) => { late = () => { take(p, b); }; throw new AxiosError('timeout', 'ECONNABORTED'); });
        else if (how < 0.45) readWeights.mockImplementationOnce((_o, cb) => cb('inaccessible', null));
        const stood = health.filter((w) => server.get(w.at) === w.kg);
        await open().catch(() => undefined);
        if (late) {
          now += 2 * 60_000;
          await open().catch(() => undefined);
          (late as () => void)();
        }
        for (const w of stood) if (server.get(w.at) !== w.kg) wrong.push(`seed ${seed} step ${step}: ${w.kg} went`);
        puts += mockPut.mock.calls.length;
        mockPut.mockReset();
        mockPost.mockReset();
        readWeights.mockReset();
        readWeights.mockImplementation((o, cb) => cb(null, hasNow(o)));
        mockPost.mockImplementation(async (_p: string, body: IngestWireSample[]) => {
          for (const s of body) if (!server.has(Date.parse(s.startAt))) server.set(Date.parse(s.startAt), s.value);
          return { data: { inserted: body.length, skipped: 0 } };
        });
        mockPut.mockImplementation(async (p: string, b: List) => take(p, b));
      }
      for (let i = 0; i < 3; i += 1) {
        now += HOUR;
        health = [...health, { at: now - 60_000, kg: 75 + i }];
        await open();
      }
      const since = now - 29 * DAY;
      const [h, s] = [health.filter((w) => w.at >= since).map((w) => `${w.at} ${w.kg}`).sort(), [...server].filter(([t]) => t >= since).map(([t, kg]) => `${t} ${kg}`).sort()];
      if (JSON.stringify(h) !== JSON.stringify(s)) wrong.push(`seed ${seed}: in the end Health ${h.length} TGP ${s.length}, only in Health ${h.filter((x) => !s.includes(x)).length}, only in TGP ${s.filter((x) => !h.includes(x)).length}`);
    }
    expect(puts).toBeGreaterThan(400);
    expect(wrong).toEqual([]);
  }, 200_000);
});

describe('a run that never ends', () => {
  it('C. a read of Home that iOS never answers: a Connect after it still begins', async () => {
    const { beginOnDeviceConnect, connectOnDevice, refreshOnDevice } = jest.requireActual<typeof import('../../onDeviceSync')>('../../onDeviceSync');
    const readUserId = async () => MAYA.userId;
    await connect();
    const remote = [{ id: MAYA.connectionId, provider: 'APPLE_HEALTHKIT' as const, status: 'connected' as const }];
    void refreshOnDevice('APPLE_HEALTHKIT', remote, { readUserId, syncHealthKit: () => new Promise(() => undefined) });
    await new Promise((done) => { setTimeout(done, 20); });
    let began = false;
    const syncHealthKit = async () => { began = true; return { postedCount: 0, complete: true }; };
    const live = await beginOnDeviceConnect({ readUserId });
    void connectOnDevice('APPLE_HEALTHKIT', live, { readUserId, syncHealthKit, register: async () => ({ id: MAYA.connectionId }) as never });
    await new Promise((done) => { setTimeout(done, 200); });
    expect(began).toBe(true);
  });
});
