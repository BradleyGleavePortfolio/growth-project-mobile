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
export const isLong = (o: { startDate: string; endDate: string }) => Date.parse(o.endDate) - Date.parse(o.startDate) > 2 * DAY;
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

const later = async (hours: number) => { now += hours * HOUR; await open().catch(() => undefined); };
/** Every morning weighed and opened, for `days` days up to NOON. */
async function mayaFor(days: number) {
  now = NOON - days * DAY;
  health = [{ at: now - HOUR, kg: 85 }];
  await connect();
  await open();
  for (let d = days - 1; d >= 0; d -= 1) {
    now = NOON - d * DAY;
    health = [...health, morning(d)];
    await open();
  }
  jest.clearAllMocks();
}

describe('D. the memory of a year, and the 90 days', () => {
  it('D1. a weight deleted on purpose never comes back, through 120 days of refusals, lost and late answers', async () => {
    await mayaFor(20);
    health = health.filter((w) => w.at !== morning(5).at);
    const back: number[] = [];
    let wentOn = -1;
    for (let i = 0; i < 120; i += 1) {
      if (i % 7 === 1) mockPost.mockRejectedValueOnce(httpError(500));
      if (i % 5 === 0 && i < 20) mockPut.mockImplementationOnce(async (p: string, b: List) => { take(p, b); throw new AxiosError('timeout', 'ECONNABORTED'); });
      health = [...health, { at: now + 23 * HOUR, kg: 79 }];
      await later(24);
      if (!server.has(morning(5).at)) { if (wentOn < 0) wentOn = i; } else if (wentOn >= 0) back.push(i);
    }
    expect([wentOn, back]).toEqual([0, []]);
  });

  it('D2. deleted, and later in Health again: it is in TGP again, also at 200 days, and can be deleted once more', async () => {
    await mayaFor(80);
    const x = morning(60);
    health = health.filter((w) => w.at !== x.at);
    await later(1);
    expect(server.has(x.at)).toBe(false);
    now += 140 * DAY;
    health = [...health, x, { at: now - HOUR, kg: 78 }];
    await open();
    expect(server.get(x.at)).toBe(x.kg);
  });

  it('D3. known corner: one that a list took is back when it is older than 90 days, while its neighbours are missing: none is lost for good', async () => {
    await mayaFor(100);
    const all = health;
    const t = morning(85);
    health = all.filter((w) => w.at !== t.at);
    await later(1); // Health lacks one for a while: a list takes it
    expect(server.has(t.at)).toBe(false);
    now = NOON + 7 * DAY + 2 * HOUR; // t is 92 days old, the next ones 91, 90 and 89
    for (let d = 1; d <= 7; d += 1) { now = NOON + d * DAY + 2 * HOUR; await open(); }
    const near = [84, 83, 82].map((d) => morning(d).at);
    health = all.filter((w) => !near.includes(w.at)); // t is back, three others are missing now
    await later(1);
    await later(25);
    health = all;
    for (const h of [1, 1, 25, 25]) await later(h);
    expect(all.filter((w) => !server.has(w.at)).map((w) => Math.round((now - w.at) / DAY))).toEqual([]);
  });
});

describe('E. other days', () => {
  it('E1. a scale writes 80 days of its weights anew under other ids: nothing goes, nothing doubles', async () => {
    await mayaFor(80);
    const before = [...server].sort();
    const plain = readWeights.getMockImplementation();
    readWeights.mockImplementation((o, cb) => cb(null, hasNow(o).map((s) => ({ ...s, id: `new-${s.id}` }))));
    await later(1);
    expect(mockPut).not.toHaveBeenCalled();
    await later(25);
    const lists1 = mockPut.mock.calls.length;
    await later(1);
    expect([...server].sort()).toEqual(before);
    console.log('E1 lists', lists1, 'then', mockPut.mock.calls.length - lists1, 'waits', slept.length);
    readWeights.mockImplementation(plain as never);
  });

  it('E2. the server has no such route for a week: the deletion follows when it has', async () => {
    await mayaFor(30);
    mockPut.mockRejectedValue(httpError(404));
    health = health.filter((w) => w.at !== morning(5).at);
    for (let i = 0; i < 7; i += 1) await later(24);
    expect(server.has(morning(5).at)).toBe(true);
    mockPut.mockImplementation(async (path: string, body: List) => take(path, body));
    await later(1);
    expect(server.has(morning(5).at)).toBe(false);
    expect(server.size).toBe(30);
  });

  it('E3. connected anew after 60 days: a deletion takes that one weight, and none of the older ones', async () => {
    await mayaFor(60);
    now += HOUR;
    await connect();
    await open();
    health = health.filter((w) => w.at !== morning(28).at && w.at > NOON - 31 * DAY);
    await later(1);
    expect(server.has(morning(28).at)).toBe(false);
    expect(server.size).toBe(60);
  });
});

it('F. my own random lives: Health loses and gets back weights three times, up to 150 days old, with every kind of failure', async () => {
  const dice = (seed: number) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const lost: string[] = [];
  const left: string[] = [];
  let [puts, deletions, checked] = [0, 0, 0];
  for (let seed = 1; seed <= 80; seed += 1) {
    const r = dice(seed * 7919);
    await AsyncStorage.clear();
    server.clear();
    now = NOON - 130 * DAY;
    let full: Weight[] = [{ at: now - HOUR, kg: 85 }];
    health = full;
    await connect();
    await open();
    while (now < NOON - 10 * DAY) {
      now += Math.ceil(r() * 6 * 24) * HOUR;
      full = [...full, { at: now - Math.ceil(r() * 300) * 60_000, kg: 70 + Math.round(r() * 300) / 10 }];
      health = full;
      await open();
    }
    const gone: Weight[] = [];
    const seen = new Set<Weight>(); const look = () => { for (const w of full) if (server.get(w.at) === w.kg) seen.add(w); }; look();
    for (let cycle = 0; cycle < 3; cycle += 1) {
      const share = r();
      const kept = full.filter((_, i) => i === full.length - 1 || r() > share);
      let missing = full.filter((w) => !kept.includes(w));
      health = kept;
      for (let i = 0; i < 6; i += 1) {
        now += r() < 0.15 ? Math.ceil(r() * 40) * DAY : Math.ceil(r() * 30) * HOUR;
        if (r() < 0.6) { const w = { at: now - Math.ceil(r() * 300) * 60_000, kg: 70 + Math.round(r() * 300) / 10 }; full = [...full, w]; health = [...health, w]; }
        const pick = health[Math.floor(r() * health.length)];
        if (r() < 0.3 && health.length > 4 && now - pick.at < 60 * DAY) { gone.push(pick); full = full.filter((w) => w !== pick); health = health.filter((w) => w !== pick); deletions += 1; }
        if (r() < 0.4) { const some = missing.filter(() => r() < 0.5); health = [...health, ...some]; missing = missing.filter((w) => !some.includes(w)); }
        const how = r();
        let late: (() => void) | null = null;
        if (how < 0.1) mockPost.mockRejectedValueOnce(httpError(500));
        else if (how < 0.2) mockPut.mockRejectedValueOnce(httpError(503));
        else if (how < 0.3) mockPut.mockImplementationOnce(async (p: string, b: List) => { take(p, b); throw new AxiosError('timeout', 'ECONNABORTED'); });
        else if (how < 0.4) mockPut.mockImplementationOnce(async (p: string, b: List) => { late = () => { take(p, b); }; throw new AxiosError('timeout', 'ECONNABORTED'); });
        await open().catch(() => undefined);
        if (late) { now += 3 * 60_000; await open().catch(() => undefined); (late as () => void)(); }
        look();
      }
      health = full; // whole again
      for (const h of [1, 1, 25, 25]) {
        now += h * HOUR;
        if (h === 1) { const w = { at: now - 60_000, kg: 77 }; full = [...full, w]; health = full; }
        await open().catch(() => undefined);
      }
      for (const w of full) { checked += 1; if (server.get(w.at) !== w.kg) lost.push(`seed ${seed} cycle ${cycle}: ${Math.round((now - w.at) / DAY)} days old, TGP ${server.get(w.at) ?? 'none'}, ${seen.has(w) ? 'WAS THERE' : 'never arrived'}`); }
      for (const w of gone) if (now - w.at < 85 * DAY && server.get(w.at) === w.kg && !full.some((x) => x.at === w.at)) left.push(`seed ${seed} cycle ${cycle}: ${Math.round((now - w.at) / DAY)} days old`);
    }
    puts += mockPut.mock.calls.length;
    mockPut.mockReset();
    mockPut.mockImplementation(async (path: string, body: List) => take(path, body));
  }
  console.log('F', JSON.stringify({ puts, deletions, checked, lost: lost.length, left: left.length, firstLost: lost.slice(0, 12), firstLeft: left.slice(0, 12) }));
  expect(lost).toEqual([]);
  expect(left).toEqual([]);
}, 400_000);
