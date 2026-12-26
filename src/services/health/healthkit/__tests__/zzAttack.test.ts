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
    for (const s of body) if (!server.has(Date.parse(s.startAt))) server.set(Date.parse(s.startAt), s.value);
    return { data: { inserted: body.length, skipped: 0 } };
  });
  mockPut.mockImplementation(async (path: string, body: List) => take(path, body));
});


const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
type Rec = { id: string; real: number; kg: number; hidden?: boolean };
const reported = (w: Rec) => Math.round(w.real);
const lines = (o: { startDate: string; endDate: string }, recs: Rec[]) => recs
  .filter((w) => !w.hidden && w.real >= Date.parse(o.startDate) && w.real < Date.parse(o.endDate))
  .map((w) => ({ id: w.id, value: w.kg, startDate: appleTime(reported(w)), endDate: appleTime(reported(w)) }));

it.each([[1, 100], [101, 200], [201, 300]])('random lives %s to %s', async (first, last) => {
  const wrong: string[] = [];
  let [puts, restores, bulk, retaken] = [0, 0, 0, 0];
  for (let seed = first; seed <= last; seed += 1) {
    const r = dice(seed * 7919);
    let n = 0;
    let recs: Rec[] = [];
    const add = (real: number) => { n += 1; recs = [...recs, { id: `s${seed}n${n}`, real: Math.floor(real) + Math.floor(r() * 10) / 10, kg: 70 + Math.round(r() * 300) / 10 }]; };
    await AsyncStorage.clear();
    server.clear();
    now = NOON - 300 * DAY;
    pacer = createIngestPacer({ now: () => now, sleep: async () => undefined });
    for (let i = 0; i < 12; i += 1) add(now - r() * 40 * DAY);
    readWeights.mockImplementation((o, cb) => cb(null, lines(o, recs)));
    const ingest = async (_p: string, body: IngestWireSample[]) => {
      let inserted = 0;
      for (const s of body) if (!server.has(Date.parse(s.startAt))) { server.set(Date.parse(s.startAt), s.value); inserted += 1; }
      return { data: { inserted, skipped: body.length - inserted } };
    };
    mockPost.mockImplementation(ingest);
    mockPut.mockImplementation(async (p: string, b: List) => take(p, b));
    await connect();
    await open();
    let whole = 0; // when a restored phone's Health is whole again
    const last = new Map<string, string>(); // when it was last there
    const ever = new Map<string, Rec>(); // every weight that stood on the server while Health had it
    const note = () => { for (const w of recs) if (server.get(reported(w)) === w.kg) { ever.set(w.id, w); last.set(w.id, `${Math.round((now - w.real) / DAY)} days old, hidden ${Boolean(w.hidden)}`); } };
    note();
    for (let step = 0; step < 40; step += 1) {
      now += r() < 0.06 ? 34 * DAY : Math.ceil(r() * 40) * HOUR;
      if (whole && now >= whole) { recs = recs.map((w) => ({ ...w, hidden: false })); whole = 0; }
      const seen = recs.filter((w) => !w.hidden && now - w.real < 29 * DAY);
      const what = r();
      const pick = seen[Math.floor(r() * seen.length)];
      if (what < 0.45 || seen.length < 3) add(now - r() * 6 * HOUR);
      else if (what < 0.55) add(now - r() * 28 * DAY);
      else if (what < 0.7) recs = recs.filter((w) => w !== pick);
      else if (what < 0.8) { recs = recs.filter((w) => w !== pick); n += 1; recs = [...recs, { id: `s${seed}n${n}`, real: pick.real, kg: pick.kg + 0.5 }]; }
      else if (what < 0.85) { const many = new Set(seen.slice(0, Math.ceil(r() * 8))); if (seen.length > many.size) { recs = recs.filter((w) => !many.has(w)); bulk += 1; } }
      else if (what < 0.9 && !whole) { whole = now + r() * 40 * DAY; restores += 1; recs = recs.map((w) => ({ ...w, hidden: r() < 0.6 })); add(now - HOUR); }
      let late: (() => void) | null = null;
      const how = r();
      const lost = () => new AxiosError('timeout', 'ECONNABORTED');
      if (how < 0.07) mockPost.mockRejectedValueOnce(httpError(500));
      else if (how < 0.12) mockPost.mockImplementationOnce(async (p: string, b: IngestWireSample[]) => { await ingest(p, b); throw lost(); });
      else if (how < 0.17) mockPut.mockRejectedValueOnce(httpError(503));
      else if (how < 0.22) mockPut.mockImplementationOnce(async (p: string, b: List) => { take(p, b); throw lost(); });
      else if (how < 0.3) mockPut.mockImplementationOnce(async (p: string, b: List) => { const at = now; late = () => { const was = now; now = Math.max(at, was); take(p, b); }; throw lost(); });
      else if (how < 0.34) readWeights.mockImplementationOnce((_o, cb) => cb('inaccessible', null));
      else if (how < 0.38) readWeights.mockImplementationOnce((_o, cb) => cb(null, []));
      const stood = recs.filter((w) => !w.hidden && server.get(reported(w)) === w.kg);
      await open().catch(() => undefined);
      if (late) { now += 2 * 60_000; await open().catch(() => undefined); (late as () => void)(); note(); now += 11 * 60_000; await open().catch(() => undefined); }
      for (const w of stood) if (server.get(reported(w)) !== w.kg && !recs.some((x) => x !== w && reported(x) === reported(w))) wrong.push(`seed ${seed} step ${step}: ${w.id} went (${Math.round((now - w.real) / DAY)} days old)`);
      note();
      puts += mockPut.mock.calls.length;
      mockPut.mockReset(); mockPost.mockReset(); readWeights.mockReset();
      readWeights.mockImplementation((o, cb) => cb(null, lines(o, recs)));
      mockPost.mockImplementation(ingest);
      mockPut.mockImplementation(async (p: string, b: List) => take(p, b));
    }
    recs = recs.map((w) => ({ ...w, hidden: false }));
    for (let i = 0; i < 4; i += 1) { now += 25 * HOUR; add(now - 60_000); await open(); }
    for (const w of recs) {
      const there = server.get(reported(w)) === w.kg || recs.some((x) => x !== w && reported(x) === reported(w));
      if (!there && now - w.real < 30 * DAY) wrong.push(`seed ${seed}: end, ${w.id} missing in TGP`);
      if (!there && now - w.real >= 30 * DAY && ever.has(w.id)) { retaken += 1; wrong.push(`seed ${seed}: end, ${w.id} lost for good, last there ${last.get(w.id)}, now ${Math.round((now - w.real) / DAY)} days old`); }
    }
    for (const [t, kg] of server) if (now - t < 30 * DAY && !recs.some((w) => reported(w) === t && w.kg === kg)) wrong.push(`seed ${seed}: end, ${kg} deleted and still in TGP`);
  }
  process.stdout.write(`ATTACK ${first}-${last}: puts ${puts} restores ${restores} bulk ${bulk} lost ${retaken} wrong ${wrong.length}\n${wrong.slice(0, 40).join('\n')}\n`);
  expect(puts).toBeGreaterThan(200);
  expect(wrong).toEqual([]);
}, 300_000);
