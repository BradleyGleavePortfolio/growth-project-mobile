/**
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
jest.mock('../weightList', () => jest.requireActual('../lo1293MutEmpty'));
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

describe('1. the weights of the last 30 days once more, as one list', () => {
  it('1. a weight deleted in Health is gone in TGP', async () => {
    await mayaSinceYesterday();
    expect(inTgp()).toContain(morning(5).kg);
    health = health.filter((w) => w.at !== morning(5).at);
    const result = await open();
    expect(inTgp()).not.toContain(morning(5).kg);
    expect(server.size).toBe(45);
    expect(result.weightsChanged).toBe(true);
  });

  it('1. a weight changed for the same minute is the right one in TGP, once', async () => {
    await mayaSinceYesterday();
    health = health.map((w) => (w.at === morning(0).at ? { ...w, kg: 180 } : w));
    await open(); // the wrong one, typed this morning
    expect(inTgp()).toContain(180);
    health = health.map((w) => (w.at === morning(0).at ? { ...w, kg: 81.35 } : w));
    now += HOUR;
    await open();
    expect(server.get(morning(0).at)).toBe(81.35);
    expect(server.size).toBe(46);
  });

  it('1. goes after the pieces, from the start of the hour 30 days back to one millisecond before the read', async () => {
    await mayaSinceYesterday();
    await open();
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(mockPut.mock.invocationCallOrder[0]).toBeGreaterThan(Math.max(...mockPost.mock.invocationCallOrder));
    const [list] = lists();
    expect(list.from).toBe(new Date(2026, 4, 1, 12, 0).toISOString());
    expect(list.to).toBe(new Date(NOON - 1).toISOString());
    expect(list.connectionId).toBe(MAYA.connectionId);
    expect(list.samples.map((s) => s.value)).toEqual(mornings(29, 0).map((w) => w.kg));
    // One way to make a sample: this morning's is the ingest's, letter for letter.
    const posted = (mockPost.mock.calls.flatMap((c) => c[1]) as IngestWireSample[]).at(-1);
    expect(list.samples.at(-1)).toEqual(posted);
  });

  it('1. 251 weights go in two windows that share no instant, each with all of its weights', async () => {
    const often = Array.from({ length: 251 }, (_, i) => ({ at: morning(20).at + i * HOUR, kg: 70 + i / 10 }));
    await mayaSinceYesterday([...mornings(45, 21), ...often]);
    await open();
    const [first, second] = lists();
    expect(lists()).toHaveLength(2);
    expect(Date.parse(second.from)).toBe(Date.parse(first.to) + 1);
    expect(first.samples.length).toBe(250);
    expect(first.samples.length + second.samples.length).toBe(health.filter((w) => w.at >= Date.parse(first.from)).length);
    expect(second.to).toBe(new Date(NOON - 1).toISOString());
    expect(server.size).toBe(health.length);
  });

  it('1. after 40 days off the list begins with the day of the last run, so a wrong weight of that day goes', async () => {
    await mayaSinceYesterday(mornings(45, 0));
    now = NOON + 39 * DAY;
    health = [...health.filter((w) => w.at !== morning(1).at), { at: now - HOUR, kg: 77 }];
    await open();
    expect(lists().length).toBe(2);
    expect(Date.parse(lists()[0].from)).toBe(new Date(2026, 4, 30).getTime());
    for (const l of lists()) expect(Date.parse(l.to) - Date.parse(l.from)).toBeLessThanOrEqual(31 * DAY);
    expect(inTgp()).not.toContain(morning(1).kg);
  });

  it('1. two apps that write a weight for the same minute: both are in the list, and the next run is quiet', async () => {
    await mayaSinceYesterday();
    health = [...health, { at: morning(4).at, kg: 81 }, { at: morning(3).at + 60_000, kg: 81.2 }];
    await open();
    expect(lists()[0].samples.filter((s) => Date.parse(s.startAt) === morning(4).at).map((s) => s.value)).toEqual([morning(4).kg, 81]);
    now += HOUR / 2;
    await open();
    expect(mockPut).toHaveBeenCalledTimes(1);
  });

  it('1. a window in which Health has nothing is left out', async () => {
    await mayaSinceYesterday(mornings(45, 0));
    now = NOON + 100 * DAY;
    health = [...health, { at: now - HOUR, kg: 77 }];
    await open();
    expect(lists().map((l) => l.samples.length)).toEqual([2, 1]);
    expect(server.size).toBe(47);
  });
});

describe('1. only days this phone handed over itself', () => {
  it('1. a new phone whose Health is empty: the next day takes no true weight away', async () => {
    for (const w of mornings(29, 1)) server.set(w.at, w.kg); // from the old phone
    now = NOON - DAY;
    await connect();
    await open();
    now = NOON;
    health = [morning(12), morning(3), morning(0)]; // Health has begun to fill
    await open();
    expect(server.size).toBe(30);
    expect(mockPut).not.toHaveBeenCalled(); // the first weights of this phone: it only adds
    now += DAY;
    health = mornings(29, 0);
    await open();
    expect(lists().map((l) => l.from)).toEqual([new Date(morning(12).at).toISOString()]);
    expect(server.size).toBe(30);
  });

  it('1. known limit: Health still half filled on the day after the first weight. What it lacks goes, and is back with the run that reads it', async () => {
    for (const w of mornings(29, 1)) server.set(w.at, w.kg); // from the old phone
    now = NOON - DAY;
    health = [morning(12), morning(3)];
    await connect();
    await open();
    now = NOON;
    await open();
    expect(server.size).toBe(19); // the days from the oldest weight sent, 12 days ago; the 17 before it stay
    health = mornings(29, 1);
    now += HOUR;
    expect((await open()).weightsChanged).toBe(true);
    expect(inTgp()).toEqual(mornings(29, 1).map((w) => w.kg));
  });

  it('1. the day of Connect only adds; the next day the list follows, and begins with the oldest weight sent', async () => {
    for (const w of mornings(29, 11)) server.set(w.at, w.kg);
    now = NOON - DAY;
    health = mornings(10, 1);
    await connect();
    await open();
    now += 5 * HOUR;
    await open();
    expect(mockPut).not.toHaveBeenCalled();
    now = NOON;
    health = mornings(10, 0);
    await open();
    expect(lists().map((l) => l.from)).toEqual([new Date(morning(10).at).toISOString()]);
    expect(server.size).toBe(30);
  });

  it('1. after another Connect it begins again: what was sent before it counts for nothing', async () => {
    await mayaSinceYesterday(mornings(45, 1));
    health = []; // a new phone that took over what the app had kept
    await connect(); // no Disconnect: the progress stands
    await open();
    now += DAY;
    health = [{ at: now - HOUR, kg: 79 }];
    await open();
    expect(mockPut).not.toHaveBeenCalled();
    now += DAY;
    await open();
    expect(lists().map((l) => l.from)).toEqual([new Date(NOON + DAY - HOUR).toISOString()]);
    expect(server.size).toBe(46);
  });
});

describe('2. only when the list changed', () => {
  it('2. the same list twice is one request, and the second run says nothing changed', async () => {
    await mayaSinceYesterday();
    await open();
    now += HOUR / 2;
    const result = await open();
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(result).not.toHaveProperty('weightsChanged');
  });

  it('2. another time zone is no change', async () => {
    await mayaSinceYesterday();
    await open();
    now += HOUR / 2;
    readWeights.mockImplementation((o, cb) => cb(null, hasNow(o).map((s) => {
      const t = new Date(Date.parse(s.startDate) - 7 * HOUR).toISOString().replace('Z', '-0700');
      return { ...s, startDate: t, endDate: t };
    })));
    await open();
    expect(mockPut).toHaveBeenCalledTimes(1);
  });

  it('2. keeps a digest and times, never a weight, and sign-out and Disconnect remove them', async () => {
    await mayaSinceYesterday();
    await open();
    const { weights } = await getSyncProgress(MAYA);
    const connected = new Date(NOON - 20 * DAY).toISOString();
    expect(weights).toEqual({ connectedAt: connected, firstSentAt: connected, oldestSent: new Date(morning(45).at).toISOString(), digest: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const kept = async () => (await AsyncStorage.getAllKeys()).filter((k) => k.includes('progress'));
    expect(await kept()).toHaveLength(1);
    await retireOnDeviceSource(MAYA.userId, MAYA.source, connected);
    expect(await kept()).toEqual([]);
    await mayaSinceYesterday();
    await open();
    await retireOnDeviceStateAtSignOut();
    expect(await kept()).toEqual([]);
  });

  it.each<[string, () => void]>([
    ['the server failed', () => { mockPut.mockRejectedValueOnce(httpError(500)); }],
    ['Health could not be read for the list', () => {
      readWeights.mockImplementation((o, cb) => (isLong(o) ? cb('inaccessible', null) : cb(null, hasNow(o))));
    }],
  ])('2. a weight that was handed over, and deleted before a list was taken (%s), still goes', async (_name, happens) => {
    await mayaSinceYesterday(mornings(45, 1));
    await open();
    health = [...health, { at: NOON + HOUR, kg: 180 }];
    now = NOON + 2 * HOUR;
    happens();
    await open();
    expect(inTgp()).toContain(180);
    readWeights.mockImplementation((o, cb) => cb(null, hasNow(o)));
    health = mornings(45, 1); // as in the last list the server took
    now += HOUR;
    await open();
    expect(inTgp()).not.toContain(180);
  });

  it('2. a weight deleted while the run was handing it over goes with the same run', async () => {
    await mayaSinceYesterday(mornings(45, 1));
    await open();
    now += HOUR;
    health = [...health, { at: now - 60_000, kg: 180 }];
    mockPost.mockImplementationOnce(async (_p: string, body: IngestWireSample[]) => {
      for (const s of body) server.set(Date.parse(s.startAt), s.value);
      health = mornings(45, 1);
      return { data: { inserted: body.length, skipped: 0 } };
    });
    await open();
    expect(inTgp()).not.toContain(180);
  });
});

describe('3. nothing read, nothing sent', () => {
  const nothing: [string, () => void][] = [
    ['an empty answer (reading is switched off)', () => { health = []; }],
    ['a read that failed', () => { readWeights.mockImplementation((_o, cb) => cb('Protected health data is inaccessible', null)); }],
    ['a weight that cannot be read', () => { readWeights.mockImplementation((o, cb) => cb(null, hasNow(o).map((s, i) => (i === 3 ? { ...s, value: 'x' } : s)))); }],
    ['a time that cannot be read', () => { readWeights.mockImplementation((o, cb) => cb(null, hasNow(o).map((s, i) => (i === 3 ? { ...s, startDate: 'nonsense' } : s)))); }],
    ['a sign-out while Health was reading', () => {
      readWeights.mockImplementation((o, cb) => {
        if (isLong(o)) stopped = true;
        cb(null, hasNow(o));
      });
    }],
  ];
  it.each(nothing)('3. %s', async (_name, happens) => {
    await mayaSinceYesterday(mornings(45, 1));
    const before = new Map(server);
    happens();
    await open();
    expect(readWeights.mock.calls.some(([o]) => isLong(o))).toBe(true);
    expect(mockPut).not.toHaveBeenCalled();
    expect([...server]).toEqual([...before]);
  });
});

describe('4. it never harms the rest', () => {
  const answers: [string, () => unknown][] = [
    ['400', () => httpError(400, { error: 'WEARABLE_SAMPLES_QUERY_INVALID' })],
    ['403', () => httpError(403, { code: 'wearables_connection_forbidden' })],
    ['404', () => httpError(404)],
    ['429', () => httpError(429, {}, { 'retry-after': '3600' })],
    ['500', () => httpError(500)],
    ['503', () => httpError(503, { code: 'wearables_ingest_disabled' })],
    ['nothing', () => new AxiosError('Network Error', 'ERR_NETWORK')],
  ];
  it.each(answers)('4. the server says %s: the run ends as without the list, one request, and the next run reads Health anew', async (_name, error) => {
    await mayaSinceYesterday();
    mockPut.mockRejectedValueOnce(error());
    const result = await open();
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ postedCount: 2, since: expect.any(String), until: new Date(NOON).toISOString(), cursorAdvanced: true, complete: true, failedMetrics: [] });
    expect((await getSyncProgress(MAYA)).completedThrough.weight).toBe(new Date(NOON).toISOString());
    // Meanwhile a weight went in Health: what goes out next is what Health has then, never the list of before.
    health = health.filter((w) => w.at !== morning(5).at);
    now += HOUR;
    await open();
    expect(lists().at(-1)?.samples.map((s) => s.value)).not.toContain(morning(5).kg);
    expect(inTgp()).not.toContain(morning(5).kg);
    expect(JSON.stringify(jest.mocked(logger.warn).mock.calls)).not.toMatch(/\d\d\.\d|2026/);
  });

  it.each(answers)('4. the server says %s and Health stays as it was: the next run hands over the same weights again', async (_name, error) => {
    await mayaSinceYesterday();
    mockPut.mockRejectedValueOnce(error());
    await open();
    now += HOUR / 2;
    await open();
    expect(mockPut).toHaveBeenCalledTimes(2);
    expect(lists()[1].samples).toEqual(lists()[0].samples);
  });

  it('4. after a 429 nothing goes out for one minute, whatever Retry-After says', async () => {
    for (const after of ['3600', '1']) {
      await mayaSinceYesterday();
      mockPut.mockRejectedValueOnce(httpError(429, {}, { 'retry-after': after }));
      await open();
      slept = [];
      await pacer.acquire();
      expect(slept).toEqual([60_000]);
      await AsyncStorage.clear();
      pacer = createIngestPacer({ now: () => now, sleep: async (ms) => { slept.push(ms); } });
    }
  });

  it('4. a list without an answer that reaches the server late is put right by the next run', async () => {
    await mayaSinceYesterday();
    let late: () => void = () => undefined;
    mockPut.mockImplementationOnce(async (path: string, body: List) => {
      late = () => { take(path, body); };
      throw new AxiosError('timeout of 30000ms exceeded', 'ECONNABORTED');
    });
    await open();
    health = health.filter((w) => w.at !== morning(5).at);
    now += 2 * 60_000;
    expect((await open()).weightsChanged).toBe(true);
    late();
    expect(inTgp()).toContain(morning(5).kg);
    now += HOUR;
    await open(); // Health is as it was at the last list, and still it goes out
    expect(inTgp()).not.toContain(morning(5).kg);
    now += HOUR;
    await open();
    expect(mockPut).toHaveBeenCalledTimes(3); // and then it is settled
  });
});

describe('5. the person, the pacer', () => {
  it('5. a sign-out while the list waits for its turn: Health is not read, nothing is sent', async () => {
    await mayaSinceYesterday();
    health = [];
    pacer = createIngestPacer({ now: () => now, sleep: async () => { who = 'nobody'; } });
    for (let i = 0; i < INGEST_REQUESTS_PER_WINDOW; i += 1) await pacer.acquire();
    await open();
    expect(who).toBe('nobody');
    expect(readWeights.mock.calls.some(([o]) => isLong(o))).toBe(false);
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('5. a sign-out between two windows: the second is not sent', async () => {
    const often = Array.from({ length: 251 }, (_, i) => ({ at: morning(20).at + i * HOUR, kg: 70 + i / 10 }));
    await mayaSinceYesterday([...mornings(45, 21), ...often]);
    mockPut.mockImplementationOnce(async (path: string, body: List) => {
      who = 'nobody';
      return take(path, body);
    });
    await open();
    expect(mockPut).toHaveBeenCalledTimes(1);
  });

  it('5. a sign-out between read and request: no request', async () => {
    await mayaSinceYesterday();
    mockBetween = () => { who = 'nobody'; };
    await open();
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('5. a Disconnect between read and request: no request, and nothing is kept again', async () => {
    await mayaSinceYesterday();
    mockBetween = () => retireOnDeviceSource(MAYA.userId, MAYA.source, new Date(NOON - 20 * DAY).toISOString());
    await open();
    expect(mockPut).not.toHaveBeenCalled();
    expect((await getSyncProgress(MAYA)).weights).toBeUndefined();
  });

  it('5. a sign-out while the list is on the way: the digest is not kept', async () => {
    await mayaSinceYesterday();
    mockPut.mockImplementationOnce(async (path: string, body: List) => {
      who = 'nobody';
      return take(path, body);
    });
    await open();
    expect((await getSyncProgress(MAYA)).weights?.digest).toBeUndefined();
  });

  it('5. a second account sends its own weights for its own connection, and nothing of the first is used', async () => {
    await mayaSinceYesterday();
    await open();
    const first = (await getSyncProgress(MAYA)).weights;
    who = OMAR.userId;
    now += HOUR;
    await connect(OMAR);
    jest.clearAllMocks();
    await open(OMAR);
    expect(mockPut).not.toHaveBeenCalled(); // the day of Connect
    now += DAY;
    health = [{ at: now - HOUR, kg: 95 }, ...health];
    await open(OMAR);
    expect(lists().map((l) => l.connectionId)).toEqual([OMAR.connectionId]);
    expect((await getSyncProgress(MAYA)).weights).toEqual(first);
  });

  it('5. the pacer counts the request: after a full minute it waits, and then reads Health', async () => {
    await mayaSinceYesterday();
    health = [];
    pacer = createIngestPacer({ now: () => now, sleep: async (ms) => { slept.push(ms); health = mornings(45, 1); } });
    for (let i = 0; i < INGEST_REQUESTS_PER_WINDOW; i += 1) await pacer.acquire();
    await open();
    expect(slept).toEqual([60_000]);
    expect(lists()[0].samples).toHaveLength(29);
  });
});

describe('7. the rest is as it was', () => {
  it('7. the first import has no request more, and a later run has exactly one', async () => {
    health = mornings(29, 0);
    await connect();
    await open();
    expect(mockPost.mock.calls.flatMap((c) => c[1] as IngestWireSample[]).map((s) => s.value)).toEqual(health.map((w) => w.kg));
    expect(mockPut).not.toHaveBeenCalled();
    jest.clearAllMocks();
    now += DAY;
    await open();
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPut).toHaveBeenCalledTimes(1);
  });

  it('7. without a Connect on this phone there is no list', async () => {
    health = mornings(29, 0);
    await open();
    now += DAY;
    await open();
    expect(mockPut).not.toHaveBeenCalled();
  });
});
