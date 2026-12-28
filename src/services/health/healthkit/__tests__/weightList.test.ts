/**
 * HEALTH-WEIGHT-GONE-M: a weight changed or deleted in the Health app is changed or gone in TGP too. The numbers in
 * the names are the points of the order; "fix" and a number is a point of its first fix round.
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
import { getSyncProgress, recordLocalAuthorization, retireOnDeviceSource, retireOnDeviceStateAtSignOut, setSyncProgress, type OnDeviceScope } from '../../onDeviceState';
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
/** Runs right after Health answered the read of the whole month. */
let afterRead: () => void = () => undefined;
const fence = (userId: string): SessionFence => {
  const throwIfStopped = () => { if (stopped) throw new OnDeviceSessionChangedError(); };
  const assertCurrent = async () => { throwIfStopped(); if (who !== userId) throw new OnDeviceSessionChangedError(); };
  return { userId, assertCurrent, throwIfStopped, cancel: () => { stopped = true; } };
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

const healthAnswers = () => readWeights.mockImplementation((o, cb) => {
  cb(null, hasNow(o));
  if (isLong(o)) afterRead();
});
/** The weights the ingest was handed, one line a request. */
const posted = (): number[][] => mockPost.mock.calls.map((c) => (c[1] as IngestWireSample[]).map((s) => s.value));
const remove = (...daysAgo: number[]) => { health = health.filter((w) => !daysAgo.some((d) => w.at === morning(d).at)); };
const kept = async (scope = MAYA) => (await getSyncProgress(scope)).weights;
/** The list for a weight that is gone: from it to the nearest one Health has, both a millisecond beyond. */
const stretch = (list: List) => [Date.parse(list.from) + 1, Date.parse(list.to) - 1];
/** The next request finds the minute full; this happens while it waits. */
async function whileItWaits(happens: () => void | Promise<void>) {
  let full = true;
  pacer = createIngestPacer({ now: () => now, sleep: async (ms) => { slept.push(ms); if (full) await happens(); full = false; } });
  for (let i = 0; i < INGEST_REQUESTS_PER_WINDOW; i += 1) await pacer.acquire();
}

beforeEach(async () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  await AsyncStorage.clear();
  jest.clearAllMocks();
  health = [];
  server.clear();
  [now, who, stopped, slept] = [NOON, MAYA.userId, false, []];
  afterRead = () => undefined;
  pacer = createIngestPacer({ now: () => now, sleep: async (ms) => { slept.push(ms); } });
  healthAnswers();
  mockPost.mockImplementation(async (_path: string, body: IngestWireSample[]) => {
    // The ingest only adds: a weight for a minute that is there already is skipped.
    const before = server.size;
    for (const s of body) if (!server.has(Date.parse(s.startAt))) server.set(Date.parse(s.startAt), s.value);
    return { data: { inserted: server.size - before, skipped: body.length - server.size + before } };
  });
  mockPut.mockImplementation(async (path: string, body: List) => take(path, body));
});

describe('1. a list goes out only for a weight that is gone from Health', () => {
  it('1. deleted in Health, gone in TGP: one list, from that weight to the nearest one, after the ingest', async () => {
    await mayaSinceYesterday();
    remove(5);
    const result = await open();
    expect(result.weightsChanged).toBe(true);
    expect(server.size).toBe(45);
    expect(inTgp()).not.toContain(morning(5).kg);
    expect(mockPut.mock.invocationCallOrder[0]).toBeGreaterThan(Math.max(...mockPost.mock.invocationCallOrder));
    const at = appleTime(morning(6).at);
    expect(lists()).toEqual([{
      connectionId: MAYA.connectionId,
      from: new Date(morning(6).at - 1).toISOString(),
      to: new Date(morning(5).at + 1).toISOString(),
      samples: [{ connectionId: MAYA.connectionId, provider: 'APPLE_HEALTHKIT', metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS',
        value: morning(6).kg, unit: 'kg', startAt: at, endAt: at, sourceTz: 'UTC', sourceRecordId: `rec-${morning(6).at}-${morning(6).kg}` }],
    }]);
    now += HOUR;
    await open();
    expect(lists()).toHaveLength(1); // the server said yes: it is forgotten
  });

  it('1. changed for the same minute: the right one is in TGP, once', async () => {
    await mayaSinceYesterday();
    health = health.map((w) => (w.at === morning(5).at ? { ...w, kg: 81.35 } : w));
    await open();
    expect(server.get(morning(5).at)).toBe(81.35);
    expect(server.size).toBe(46);
    expect(lists().map(stretch)).toEqual([[morning(5).at, morning(5).at]]);
  });

  it('1. nothing deleted: no list, however different Health looks', async () => {
    await mayaSinceYesterday();
    health = [...health, { at: morning(8).at + HOUR, kg: 80.7 }, { at: morning(4).at, kg: 81 }]; // the second from another app
    expect(await open()).toMatchObject({ weightsChanged: true }); // so the pages are read again
    expect(mockPut).not.toHaveBeenCalled();
    expect(server.size).toBe(47); // the ingest keeps one weight a minute
    now += HOUR;
    jest.clearAllMocks();
    const result = await open();
    expect(posted()).toEqual([[morning(0).kg]]); // the day the ingest reads again, no more
    expect(result).not.toHaveProperty('weightsChanged');
  });

  it('1. two of one minute, from two apps, and the one TGP shows is deleted: the other one takes its place', async () => {
    await mayaSinceYesterday();
    health = [...health, { at: morning(4).at, kg: 81 }];
    await open();
    health = health.filter((w) => w.kg !== morning(4).kg);
    now += HOUR;
    await open();
    expect(server.get(morning(4).at)).toBe(81);
  });

  it('1. several gone: those beside the same weight share a list, no two lists share an instant, and 300 weights stay out of them', async () => {
    const often = Array.from({ length: 300 }, (_, i) => ({ at: morning(13).at + i * HOUR, kg: 70 + i / 10 }));
    await mayaSinceYesterday([...mornings(45, 14), ...often]);
    health = health.filter((w) => ![20, 19, 16].some((d) => w.at === morning(d).at) && w.at !== often[100].at);
    await open();
    expect(lists().map(stretch)).toEqual([[morning(21).at, morning(20).at], [morning(19).at, morning(18).at], [morning(17).at, morning(16).at], [often[99].at, often[100].at]]);
    expect(lists().map((l) => l.samples.length)).toEqual([1, 1, 1, 1]);
    expect(server.size).toBe(health.length);
  });

  it('1. two gone on both sides of one weight: one list', async () => {
    await mayaSinceYesterday([morning(8), morning(5), morning(1)]);
    health = [...health, morning(12)]; // written down later
    await open();
    remove(5, 12);
    now += HOUR;
    await open();
    expect(lists().map(stretch)).toEqual([[morning(12).at, morning(5).at]]);
    expect(inTgp()).toEqual([morning(8).kg, morning(1).kg]);
  });

  it('1. off for 40 days: a weight handed over before the break and deleted in it goes, and nothing else', async () => {
    await mayaSinceYesterday();
    now = NOON + 39 * DAY;
    remove(9);
    health = [...health, { at: now - HOUR, kg: 77 }];
    await open();
    expect(inTgp()).toEqual([...mornings(45, 1).filter((w) => w.at !== morning(9).at).map((w) => w.kg), 77]);
  });

  it('1. known limit: the only weight, deleted, stays until one within 30 days of it is in Health; no request until then', async () => {
    now = NOON - DAY;
    health = [morning(1)];
    await connect();
    await open();
    now = NOON + 35 * DAY;
    health = [{ at: now - HOUR, kg: 79 }];
    await open();
    expect(mockPut).not.toHaveBeenCalled();
    expect(server.size).toBe(2);
    health = [...health, { at: NOON + 20 * DAY, kg: 78 }];
    now += HOUR;
    await open();
    expect(inTgp()).toEqual([78, 79]);
  });

  it('1. two gone further apart than the server takes in one list: the second goes with the next run', async () => {
    now = NOON - 25 * DAY;
    health = [morning(54), morning(27)];
    await connect();
    await open();
    now = NOON - 14 * DAY;
    health = [morning(27), morning(15)];
    mockPut.mockRejectedValueOnce(httpError(500));
    await open();
    now = NOON;
    health = [morning(27)];
    await open();
    expect(inTgp()).toEqual([morning(27).kg, morning(15).kg]);
    await open();
    expect(inTgp()).toEqual([morning(27).kg]);
  });
});

describe('2. what Health has and this phone never handed over goes through the ingest, which only adds', () => {
  it('2. the first run after the update hands over the last 30 days once; from then on a deletion follows', async () => {
    await mayaSinceYesterday();
    const { weights: _, ...before } = await getSyncProgress(MAYA);
    await setSyncProgress(MAYA, before);
    await open();
    expect(posted().at(-1)).toEqual(mornings(29, 2).map((w) => w.kg)); // the last two came with the day
    now += HOUR;
    jest.clearAllMocks();
    await open();
    expect(posted()).toEqual([[morning(0).kg]]);
    remove(5);
    await open();
    expect(server.size).toBe(45);
  });

  it('1. no list reaches further back than the oldest weight this phone keeps', async () => {
    await mayaSinceYesterday(mornings(29, 0));
    remove(29);
    await open();
    now += 5 * DAY;
    const [between, onlyInTgp] = [{ at: morning(29).at + 12 * HOUR, kg: 82 }, { at: morning(29).at + 18 * HOUR, kg: 83 }];
    health = [between, ...health]; // too old to be handed over, and nearer to the 28th day than the 27th is
    server.set(onlyInTgp.at, onlyInTgp.kg);
    remove(28);
    await open();
    expect(lists().map(stretch)).toEqual([[morning(29).at, morning(28).at], [morning(28).at, morning(27).at]]);
    expect(server.has(onlyInTgp.at)).toBe(true);
  });

  it('1. a weight handed over 60 days ago and deleted now goes too', async () => {
    await mayaSinceYesterday();
    now += 40 * DAY;
    remove(20);
    await open();
    expect(server.size).toBe(44);
    expect(server.has(morning(20).at)).toBe(false);
  });

  it('2. they are refused, and then Health says nothing for a while: they go out with the next good read', async () => {
    await mayaSinceYesterday(mornings(45, 1));
    health = [...health, { at: morning(9).at + HOUR, kg: 82 }];
    mockPost.mockImplementationOnce(mockPost.getMockImplementation() as () => unknown).mockRejectedValueOnce(httpError(500));
    await open();
    expect(inTgp()).not.toContain(82);
    const all = health;
    health = [];
    now += HOUR;
    await open();
    health = all;
    now += HOUR;
    await open();
    expect(inTgp()).toContain(82);
  });

  it('2. known limit: a weight older than 90 days, deleted in Health, stays', async () => {
    await mayaSinceYesterday();
    now += 70 * DAY;
    await open();
    remove(25);
    now += HOUR;
    await open();
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('2. a weight older than 30 days that turns up in Health is not sent, not even again and again', async () => {
    await mayaSinceYesterday(mornings(29, 0));
    health = [morning(33), ...health];
    await open();
    expect(posted().flat()).toEqual([morning(1).kg, morning(0).kg]); // the day the ingest reads again, no more
  });

  it('2. keeps the ids and times of the last 30 days, never a weight; sign-out and Disconnect remove them', async () => {
    await mayaSinceYesterday();
    health = health.map((w) => ({ ...w, kg: 81.23 }));
    readWeights.mockImplementation((o, cb) => cb(null, hasNow(o).map((s) => ({ ...s, id: `id-${Date.parse(s.startDate)}` }))));
    await AsyncStorage.clear();
    await connect();
    await open();
    expect(await kept()).toEqual({ connectedAt: new Date(NOON).toISOString(), records: Object.fromEntries(mornings(29, 0).map((w) => [`id-${w.at}`, w.at])), missingSince: {}, taken: {} });
    const key = (await AsyncStorage.getAllKeys()).find((k) => k.includes('progress')) as string;
    expect(await AsyncStorage.getItem(key)).not.toContain('81.23');
    await retireOnDeviceSource(MAYA.userId, MAYA.source, new Date(NOON).toISOString());
    expect(await kept()).toBeUndefined();
    await connect();
    await open();
    await retireOnDeviceStateAtSignOut();
    expect(await kept()).toBeUndefined();
  });

  it('2. a weight deleted while the run was handing it over goes with the same run', async () => {
    await mayaSinceYesterday(mornings(45, 1));
    health = [...health, { at: now - 60_000, kg: 180 }];
    mockPost.mockImplementationOnce(async () => ({ data: { inserted: 1, skipped: 0 } }));
    mockPost.mockImplementationOnce(async (_p: string, body: IngestWireSample[]) => {
      for (const s of body) server.set(Date.parse(s.startAt), s.value);
      health = health.filter((w) => w.kg !== 180);
      return { data: { inserted: body.length, skipped: 0 } };
    });
    await open();
    expect(inTgp()).not.toContain(180);
    expect(server.size).toBe(45);
  });

  it('2. a post without an answer, and the weight is deleted before the next run: it goes', async () => {
    await mayaSinceYesterday(mornings(45, 1));
    health = [...health, { at: now - 60_000, kg: 180 }];
    mockPost.mockImplementationOnce(async () => ({ data: { inserted: 1, skipped: 0 } }));
    mockPost.mockImplementationOnce(async (_p: string, body: IngestWireSample[]) => {
      for (const s of body) server.set(Date.parse(s.startAt), s.value);
      throw new AxiosError('timeout of 30000ms exceeded', 'ECONNABORTED');
    });
    await expect(open()).rejects.toThrow('timeout');
    expect(inTgp()).toContain(180);
    health = health.filter((w) => w.kg !== 180);
    now += HOUR;
    await open();
    expect(inTgp()).not.toContain(180);
  });

  describe('a weight that a list handed over is known to this phone like any other', () => {
    /** Older than 30 days, so the ingest never sends the right one: the list does. */
    const old = morning(40);
    const say = async (kg: number) => {
      health = health.map((w) => (w.at === old.at ? { ...w, kg } : w));
      now += HOUR;
      await open();
    };

    it('2. corrected, and then deleted: it goes', async () => {
      await mayaSinceYesterday();
      await say(90);
      expect(server.get(old.at)).toBe(90);
      remove(40);
      now += HOUR;
      await open();
      expect(server.has(old.at)).toBe(false);
      expect(server.size).toBe(45);
    });

    it('2. corrected twice: the last one stands', async () => {
      await mayaSinceYesterday();
      await say(90);
      await say(85);
      expect(server.get(old.at)).toBe(85);
      expect(server.size).toBe(46);
    });

    it('2. corrected, missing in Health for a while, and there again: it is in TGP again', async () => {
      await mayaSinceYesterday();
      await say(90);
      const right = health;
      health = right.filter((w) => ![43, 42, 41, 40].some((d) => w.at === morning(d).at));
      now += HOUR;
      await open();
      expect(server.has(old.at)).toBe(false);
      health = right;
      now += HOUR;
      await open();
      expect(server.get(old.at)).toBe(90);
      expect(server.size).toBe(46);
    });
  });

  it('1. one that a list took is back after 90 days: no list reaches back to it over weights the phone has forgotten', async () => {
    now = NOON - 60 * DAY;
    health = mornings(89, 61);
    await connect();
    await open();
    remove(88);
    now += HOUR;
    await open();
    expect(server.has(morning(88).at)).toBe(false);
    now = NOON + 4 * DAY; // 86 days before today is 90 days ago: all older ones are forgotten
    const whole = [...mornings(89, 61), { at: now - HOUR, kg: 79 }];
    health = whole;
    remove(88);
    await open();
    health = whole;
    remove(87, 86, 85, 84, 83, 82); // the nearest to 85 would be 88, over 87 and 86
    now += HOUR;
    await open();
    health = whole;
    for (let i = 0; i < 2; i += 1) { now += HOUR; await open(); }
    expect(whole.filter((w) => server.get(w.at) !== w.kg)).toEqual([]);
  });

  it('2. another Connect begins again: what was handed over before it counts for nothing', async () => {
    await mayaSinceYesterday(mornings(45, 1));
    health = [{ at: now - HOUR, kg: 79 }]; // a new phone that took over what the app had kept
    await connect(); // no Disconnect: the progress stands
    for (let i = 0; i < 4; i += 1) { await open(); now += DAY; }
    expect(mockPut).not.toHaveBeenCalled();
    expect(server.size).toBe(46);
  });
});

describe('3. nothing read, nothing sent, nothing forgotten', () => {
  const nothing: [string, () => void][] = [
    ['an empty answer (reading is switched off)', () => { health = []; }],
    ['a read that failed', () => { readWeights.mockImplementation((o, cb) => (isLong(o) ? cb('Protected health data is inaccessible', null) : cb(null, hasNow(o)))); }],
    ['a weight that cannot be read', () => { readWeights.mockImplementation((o, cb) => cb(null, hasNow(o).map((s, i) => (i === 3 ? { ...s, value: 'x' } : s)))); }],
    ['a time that cannot be read', () => { readWeights.mockImplementation((o, cb) => cb(null, hasNow(o).map((s, i) => (i === 3 ? { ...s, startDate: 'nonsense' } : s)))); }],
    ['a weight without an id', () => { readWeights.mockImplementation((o, cb) => cb(null, hasNow(o).map((s, i) => (i === 3 ? { ...s, id: undefined } : s)))); }],
    ['a stop while Health was reading', () => { afterRead = () => { stopped = true; }; }],
  ];
  it.each(nothing)('3. fix 3. %s: no request, and the weight deleted meanwhile goes with the next good read', async (_name, happens) => {
    await mayaSinceYesterday(mornings(45, 1));
    remove(5);
    const all = health;
    happens();
    await open();
    expect(readWeights.mock.calls.some(([o]) => isLong(o))).toBe(true);
    expect(mockPut).not.toHaveBeenCalled();
    expect(server.size).toBe(45);
    [health, stopped, afterRead] = [all, false, () => undefined];
    healthAnswers();
    now += HOUR;
    await open();
    expect(inTgp()).toEqual(all.map((w) => w.kg));
  });
});

it.each([3, 32, 80])('fix 3. a phone put back from a backup, its Health whole after %s days: every weight that went is back', async (days) => {
  await mayaSinceYesterday(mornings(29, 1));
  const all = health;
  health = [morning(28), morning(2)];
  await open();
  for (now += DAY; now < NOON + days * DAY; now += 26 * DAY) await open();
  expect(server.size).toBe(2); // TGP shows what Health shows
  now = NOON + days * DAY;
  health = [...all, { at: now - HOUR, kg: 79 }];
  const ingest = mockPost.getMockImplementation() as (path: string, body: IngestWireSample[]) => unknown;
  let failed = false;
  mockPost.mockImplementation(async (path: string, body: IngestWireSample[]) => {
    if (body.length > 1 && !failed) { failed = true; throw httpError(500); }
    return ingest(path, body);
  });
  await open(); // the day's weight arrives, the ones to bring back do not
  expect(failed).toBe(true);
  expect(server.size).toBeLessThan(5);
  now += HOUR;
  await open();
  now += HOUR;
  mockPost.mockClear();
  await open();
  expect(inTgp()).toEqual([...all.map((w) => w.kg), 79]);
  expect(posted()).toEqual([[79]]); // and it is not sent again and again
});

it('fix 5. the oldest weight kept, written with a part of a millisecond, is not taken for one that is gone', async () => {
  await mayaSinceYesterday();
  // Health looks at the time it wrote and reports it rounded up.
  readWeights.mockImplementation((o, cb) => cb(null, health.filter((w) => w.at - 0.4 >= Date.parse(o.startDate) && w.at - 0.4 < Date.parse(o.endDate)).map(native)));
  remove(5);
  await open();
  expect(lists().map(stretch)).toEqual([[morning(6).at, morning(5).at]]);
});

describe('fix 4. more than five gone at once: Health may be filling anew', () => {
  const six = [3, 5, 7, 9, 11, 13];

  it('fix 4. five go at once', async () => {
    await mayaSinceYesterday();
    remove(...six.slice(1));
    await open();
    expect(server.size).toBe(41);
  });

  it('fix 4. six wait until they are still gone a day later', async () => {
    await mayaSinceYesterday();
    remove(...six);
    await open();
    now += DAY - 60_000;
    await open();
    expect(mockPut).not.toHaveBeenCalled();
    expect(server.size).toBe(46);
    now += 60_000;
    await open();
    expect(server.size).toBe(40);
    expect(await kept()).toMatchObject({ missingSince: {} });
  });

  it('fix 4. one that waits its day is not taken along by the list of another', async () => {
    await mayaSinceYesterday();
    remove(...six);
    await open();
    now += DAY;
    remove(4, 6);
    await open(); // from the 5th day to its nearest one lies the 6th
    expect([6, 5, 4, 3].filter((d) => server.has(morning(d).at))).toEqual([6, 5, 4]);
    now += DAY;
    await open();
    expect(server.size).toBe(38);
  });

  it('fix 4. they come back in part an hour later: the rest still waits its day', async () => {
    await mayaSinceYesterday();
    const all = health;
    remove(...six);
    await open();
    health = all;
    remove(3, 5);
    now += HOUR;
    await open();
    expect(mockPut).not.toHaveBeenCalled();
    health = all;
    now += HOUR;
    await open();
    now += 2 * DAY;
    await open();
    expect(mockPut).not.toHaveBeenCalled();
    remove(5); // back, and now deleted by hand: at once
    await open();
    expect(server.size).toBe(45);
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
  it.each(answers)('4. the server says %s: the run ends as without the list, and the next run reads Health anew', async (_name, error) => {
    await mayaSinceYesterday();
    remove(5);
    mockPut.mockRejectedValueOnce(error());
    const result = await open();
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ postedCount: 2, since: expect.any(String), until: new Date(NOON).toISOString(), cursorAdvanced: true, complete: true, failedMetrics: [] });
    expect((await getSyncProgress(MAYA)).completedThrough.weight).toBe(new Date(NOON).toISOString());
    // Meanwhile its neighbour went too: what goes out next is what Health has then, never the list of before.
    remove(6);
    now += HOUR;
    await open();
    expect(lists().slice(1).flatMap((l) => l.samples.map((s) => s.value))).not.toContain(morning(6).kg);
    expect(inTgp()).toEqual(health.map((w) => w.kg));
    expect(JSON.stringify(jest.mocked(logger.warn).mock.calls)).not.toMatch(/\d\d\.\d|2026/);
  });

  it('4. after a 429 nothing goes out for one minute, whatever Retry-After says', async () => {
    for (const after of ['3600', '1']) {
      await mayaSinceYesterday();
      remove(5);
      mockPut.mockRejectedValueOnce(httpError(429, {}, { 'retry-after': after }));
      await open();
      slept = [];
      await pacer.acquire();
      expect(slept).toEqual([60_000]);
      await AsyncStorage.clear();
      pacer = createIngestPacer({ now: () => now, sleep: async (ms) => { slept.push(ms); } });
    }
  });

  it('4. a list the server took, and its answer was lost: the next run says that weights changed', async () => {
    await mayaSinceYesterday(mornings(45, 1));
    remove(5);
    mockPut.mockImplementationOnce(async (path: string, body: List) => { take(path, body); throw new AxiosError('timeout', 'ECONNABORTED'); });
    expect(await open()).not.toHaveProperty('weightsChanged');
    now += HOUR;
    expect(await open()).toMatchObject({ weightsChanged: true });
  });

  it('4. the clock of the phone goes three days back: the weights of those days stay', async () => {
    await mayaSinceYesterday();
    await open();
    now -= 3 * DAY;
    await open();
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('4. a list without an answer that reaches the server late: the next runs put right what it did', async () => {
    await mayaSinceYesterday([...mornings(45, 12), ...mornings(4, 0)]);
    health = health.filter((w) => w.at !== morning(12).at);
    let late: () => void = () => undefined;
    mockPut.mockImplementationOnce(async (path: string, body: List) => {
      late = () => { take(path, body); };
      throw new AxiosError('timeout of 30000ms exceeded', 'ECONNABORTED');
    });
    await open(); // the list from the 12th day back to the 13th
    health = [...health, { at: morning(13).at + HOUR, kg: 70 }, { at: morning(13).at + 9 * HOUR, kg: 71 }].filter((w) => w.at !== morning(13).at);
    now += 2 * 60_000;
    expect((await open()).weightsChanged).toBe(true);
    late(); // takes the two new ones away and puts back the one deleted since
    expect(inTgp()).toContain(morning(13).kg);
    expect(inTgp()).not.toContain(71);
    now += HOUR;
    await open();
    expect(inTgp()).toEqual([...health].sort((a, b) => a.at - b.at).map((w) => w.kg));
    jest.clearAllMocks();
    now += HOUR;
    await open();
    expect(mockPut).not.toHaveBeenCalled(); // and then it is settled
    expect(posted()).toHaveLength(1);
  });
});

describe('5. the person, the pacer', () => {
  const nobody = () => { who = 'nobody'; };

  it('5. a sign-out while the list waits for its turn: Health is not read again, nothing is sent', async () => {
    await mayaSinceYesterday(mornings(45, 2));
    remove(5);
    await whileItWaits(nobody);
    await open();
    expect(who).toBe('nobody');
    expect(readWeights.mock.calls.filter(([o]) => isLong(o))).toHaveLength(1);
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('5. a sign-out between read and request: no request', async () => {
    await mayaSinceYesterday();
    remove(5);
    let reads = 0;
    afterRead = () => { reads += 1; if (reads === 2) nobody(); };
    await open();
    expect(reads).toBe(2);
    expect(mockPut).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled(); // it is no failure
  });

  it('5. a sign-out between two lists: the second is not sent, and nothing is forgotten', async () => {
    await mayaSinceYesterday();
    remove(5, 12);
    mockPut.mockImplementationOnce(async (path: string, body: List) => { nobody(); return take(path, body); });
    await open();
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(Object.values((await kept())?.records ?? {})).toEqual(expect.arrayContaining([morning(5).at, morning(12).at]));
  });

  it('5. a Disconnect while the list waits: no request, and nothing is kept again', async () => {
    await mayaSinceYesterday(mornings(45, 2));
    remove(5);
    await whileItWaits(() => retireOnDeviceSource(MAYA.userId, MAYA.source, new Date(NOON - 20 * DAY).toISOString()));
    await open();
    expect(mockPut).not.toHaveBeenCalled();
    expect(await kept()).toBeUndefined();
  });

  it('5. a Disconnect while the list is on its way: nothing is kept again', async () => {
    await mayaSinceYesterday();
    remove(5);
    mockPut.mockImplementationOnce(async (path: string, body: List) => {
      await retireOnDeviceSource(MAYA.userId, MAYA.source, new Date(NOON - 20 * DAY).toISOString());
      return take(path, body);
    });
    await open();
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(await kept()).toBeUndefined();
  });

  it('5. a second account: nothing of the first is sent, used or changed', async () => {
    await mayaSinceYesterday();
    const first = await kept();
    who = OMAR.userId;
    await connect(OMAR);
    health = [morning(3), morning(2)];
    await open(OMAR);
    remove(3);
    now += HOUR;
    await open(OMAR);
    expect(lists().map((l) => [l.connectionId, ...stretch(l)])).toEqual([[OMAR.connectionId, morning(3).at, morning(2).at]]);
    expect(await kept()).toEqual(first);
  });

  it('5. the pacer counts the request: after a full minute it waits, and then reads Health', async () => {
    await mayaSinceYesterday(mornings(45, 2));
    remove(5);
    await whileItWaits(() => remove(6));
    await open();
    expect(slept).toEqual([60_000]);
    expect(lists().flatMap((l) => l.samples.map((s) => s.value))).toEqual([morning(7).kg, morning(4).kg]);
    expect(inTgp()).toEqual(health.map((w) => w.kg));
  });
});

describe('7. the rest is as it was', () => {
  it('7. the first import has no request more, and a day on which nothing was deleted has none either', async () => {
    health = mornings(29, 0);
    await connect();
    await open();
    expect(posted().flat()).toEqual(health.map((w) => w.kg));
    jest.clearAllMocks();
    now += DAY;
    await open();
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('7. without a Connect on this phone there is no list', async () => {
    health = mornings(29, 0);
    await open();
    remove(5);
    now += DAY;
    await open();
    expect(mockPut).not.toHaveBeenCalled();
  });
});
