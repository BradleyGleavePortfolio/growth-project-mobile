/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 */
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
    || to > (serverNow ?? now) + 10 * 60_000 || at.some((t) => t < from || t > to)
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
let serverNow: number | null = null;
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


beforeEach(() => { serverNow = null; });
const spring = new Date(2026, 2, 20, 9, 25).getTime(); // the clocks went forward on March 8

it('zone is the one asked for', () => { expect(new Date(spring).getTimezoneOffset()).toBe(420); expect(new Date(2026, 2, 1).getTimezoneOffset()).toBe(480); });

it('a weight for tomorrow: not in the list today, there tomorrow, once', async () => {
  await mayaSinceYesterday();
  const tomorrow = { at: NOON + 20 * HOUR, kg: 79 };
  health = [...health, tomorrow];
  await open();
  expect(lists()[0].samples.map((s) => s.value)).not.toContain(79);
  expect(server.has(tomorrow.at)).toBe(false);
  now = NOON + DAY;
  await open();
  expect(server.get(tomorrow.at)).toBe(79);
  expect(server.size).toBe(47);
});

it('the clock two days ahead: refused, nothing goes; set right again, the next run is as ever', async () => {
  await mayaSinceYesterday();
  const before = [...server];
  serverNow = NOON;
  now = NOON + 2 * DAY;
  const result = await open();
  expect(result.failedMetrics).toEqual([]);
  expect(before.every(([t]) => server.has(t))).toBe(true);
  now = NOON + HOUR;
  serverNow = now;
  health = health.filter((w) => w.at !== morning(5).at);
  await open();
  expect(server.has(morning(5).at)).toBe(false);
  expect(server.size).toBe(45);
});

it('the clock three days back: later weights stay', async () => {
  await mayaSinceYesterday();
  await open();
  serverNow = NOON;
  now = NOON - 3 * DAY;
  health = health.filter((w) => w.at < now);
  await open();
  expect(server.has(morning(0).at)).toBe(true);
  expect(server.has(morning(1).at)).toBe(true);
  expect(server.size).toBe(46);
});

it('the clocks change inside the window: nothing goes, and the window is 30 days to the hour', async () => {
  now = spring - 40 * DAY;
  const weights = Array.from({ length: 41 }, (_, i) => ({ at: new Date(2026, 1, 8 + i, 7, 30).getTime(), kg: 80 - i / 10 })).filter((w) => w.at < spring);
  health = weights.filter((w) => w.at < now);
  await connect();
  await open();
  now = spring - 20 * DAY;
  health = weights.filter((w) => w.at < now);
  await open();
  jest.clearAllMocks();
  now = spring;
  health = weights;
  await open();
  expect(lists()).toHaveLength(1);
  expect(lists()[0].from).toBe(new Date(2026, 1, 18, 8, 0).toISOString());
  expect(server.size).toBe(weights.length);
});

it('eight hours in the background between read and request: a weight deleted meanwhile goes with the next run, one added stays', async () => {
  await mayaSinceYesterday();
  mockBetween = () => {
    mockBetween = () => undefined;
    now += 8 * HOUR;
    health = [...health.filter((w) => w.at !== morning(5).at), { at: now - HOUR, kg: 79.5 }];
    server.set(now - HOUR, 79.5);
  };
  await open();
  expect(server.has(now - HOUR)).toBe(true);
  expect(server.has(morning(5).at)).toBe(true);
  await open();
  expect(server.has(morning(5).at)).toBe(false);
  expect(server.size).toBe(46);
});
