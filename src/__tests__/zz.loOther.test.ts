
/* LO round 2: the real queue, its SQL, the saved person, the save key, the request code with its token renewal. Stand-ins: server, key store. */
const mockSecure: Record<string, string | null> = {};
type MockDb = Record<'getFirstAsync' | 'getAllAsync' | 'runAsync' | 'execAsync', (sql: string, v?: unknown[]) => Promise<unknown>>;
let mockKept: MockDb | null = null;
let mockWait: (sql: string) => Promise<void> = async () => undefined;
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    const db: MockDb = mockKept ?? await jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync();
    mockKept = db;
    const slow = (run: (sql: string, v?: unknown[]) => Promise<unknown>) => async (sql: string, v?: unknown[]) => { const got = await run(sql, v); await mockWait(sql.replace(/\s+/g, ' ')); return got; };
    return { ...db, runAsync: slow(db.runAsync), getAllAsync: slow(db.getAllAsync), getFirstAsync: slow(db.getFirstAsync), closeAsync: async () => undefined };
  },
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
jest.mock('../services/sentry', () => ({ captureErrorWithoutPii: jest.fn(), captureError: jest.fn(), setSentryUser: jest.fn() }));

type Engine = typeof import('../offline/sync/sync-engine');
type Answer = { status: number; data?: unknown };
interface Phone {
  engine: Engine; cache: typeof import('../lib/userCache'); key: typeof import('../offline/sync/workoutSaveKey');
  storage: { setItem: (k: string, v: string) => Promise<void> };
}
/** Every write that went to the server: who, what, and whether it was taken. */
let sent: Array<{ as: string; what: string; ok: boolean; key?: string }> = [];
let server: (as: string, what: string, body: Record<string, unknown>) => Promise<Answer | null> = async () => ({ status: 201, data: { id: 'w1' } });
const JO = { id: 'jo', email: 'jo@example.com', role: 'student', name: 'Jo' };
const ANN = { id: 'ann', email: 'ann@example.com', role: 'student', name: 'Ann' };

/** The app is started: nothing in memory, the database and the saved person as they were. */
async function start(engine: string, who: typeof JO | null): Promise<Phone> {
  jest.resetModules();
  const { AxiosError } = require('axios');
  const api = require('../services/api').default;
  require('../services/api').__setRefreshSessionForTests(async () => ({ data: { session: { access_token: 'jo-new', refresh_token: 'r2' } }, error: null }));
  api.defaults.adapter = async (config: { method?: string; url?: string; data?: string; headers: Record<string, string> }) => {
    const what = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
    const as = String(config.headers.Authorization ?? 'nobody').replace('Bearer ', '');
    if (what.startsWith('GET')) return { status: 200, data: [], statusText: '', headers: {}, config };
    const answer = await server(as, what, config.data ? JSON.parse(config.data) : {});
    sent.push({ as, what, ok: !!answer && answer.status < 400, key: config.headers['Idempotency-Key'] });
    if (!answer) throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
    const response = { status: answer.status, data: answer.data ?? {}, statusText: '', headers: {}, config };
    if (answer.status >= 400) throw new AxiosError('refused', 'ERR_BAD_REQUEST', config, {}, response);
    return response;
  };
  const storage = require('@react-native-async-storage/async-storage').default;
  await storage.clear();
  if (who) await storage.setItem('prefs:auth.user_data', JSON.stringify(who));
  mockSecure.supabase_token = who ? who.id : null;
  mockSecure.supabase_refresh_token = who ? 'r1' : null;
  return { engine: require(`../offline/sync/${engine}`), cache: require('../lib/userCache'), key: require('../offline/sync/workoutSaveKey'), storage };
}
const leavesPhone = async (p: Phone) => { await p.cache.clearUserCache(); mockSecure.supabase_token = null; mockSecure.supabase_refresh_token = null; };
const signsIn = async (p: Phone, who: typeof JO) => { mockSecure.supabase_token = who.id; mockSecure.supabase_refresh_token = 'r1'; await p.cache.setUserCache(who as never); };
const NO_ANSWER = Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' });
const REFUSED = Object.assign(new Error('refused'), { response: { status: 400, data: {} } });
const write = (p: Phone, n: number, rows = false) => p.engine.queueWorkout({
  clientKey: `jo:170000000${n}`, userId: 'jo', payload: { exercises: rows ? [{ exercise_name: 'Squat', plan_assignment_id: `plan${n}`, plan_order: 1 }] : [], notes: '' },
  assignment: { assignmentId: `plan${n}`, input: {} as never },
});
const finish = async (p: Phone, n: number, rows = false) => { await write(p, n, rows); await p.engine.releaseQueuedWorkout(`jo:170000000${n}`, NO_ANSWER); };
const taken = () => sent.filter((s) => s.ok).map((s) => `${s.as}: ${s.what}${s.key ? ` ${s.key.slice(-1)}` : ''}`);
const row = async () => ((await mockKept!.getAllAsync('SELECT client_key, sync_status, assignment_json FROM workout_logs ORDER BY logged_at')) as Array<Record<string, unknown>>).map((r) => ({ ...r }));
const once = (n: number, as = 'jo') => [`${as}: POST /workouts ${n}`, `${as}: PATCH /assignments/plan${n}/complete`];

beforeEach(() => { mockKept = null; sent = []; mockWait = async () => undefined; server = async () => ({ status: 201, data: { id: 'w1' } }); });

describe.each(['sync-engine.main', 'sync-engine'])('LO: nothing a person finished stays behind (%s)', (engine) => {
  it('a cold start with a row waiting, the saved person not read yet', async () => {
    await finish(await start(engine, JO), 1);
    const p = await start(engine, JO);
    expect(p.cache.readUserCacheSync()).toBeNull();
    await p.engine.pushQueuedWorkouts();
    await p.engine.triggerSync();
    expect(taken()).toEqual(once(1));
  });

  it('a cold start of a person saved by an older version (the old key)', async () => {
    await finish(await start(engine, JO), 1);
    const p = await start(engine, null);
    mockSecure.supabase_token = 'jo';
    await p.storage.setItem('user_data', JSON.stringify(JO));
    await p.engine.pushQueuedWorkouts();
    expect(taken()).toEqual(once(1));
  });

  it.each(['POST /workouts', 'PATCH /assignments'])('the token is renewed in the middle, at %s: two rows, each once, done after each', async (at) => {
    const p = await start(engine, JO);
    await finish(p, 1); await finish(p, 2);
    server = async (as, what) => (as === 'jo' && what.startsWith(at) ? { status: 401 } : { status: 201, data: { id: 'w1' } });
    await p.engine.pushQueuedWorkouts();
    await p.engine.triggerSync();
    expect(taken().map((t) => t.replace(/^jo-new/, 'jo'))).toEqual([...once(1), ...once(2)]);
    expect(sent.some((s) => s.as === 'jo-new')).toBe(true);
  });

  it('the same person signed out and in again, the row stayed: once, done after it', async () => {
    const p = await start(engine, JO);
    await finish(p, 1);
    await leavesPhone(p);
    await p.engine.triggerSync();
    expect(sent).toEqual([]);
    await signsIn(p, JO);
    await p.engine.triggerSync();
    await p.engine.triggerSync();
    expect(taken()).toEqual(once(1));
  });

  it('the same person signed out and in again while the send waits on the store: once, done after it', async () => {
    const p = await start(engine, JO);
    await finish(p, 1);
    let first = true;
    mockWait = async (sql) => { if (first && /sync_status = 'pending' AND user_id/.test(sql)) { first = false; await leavesPhone(p); await signsIn(p, JO); } };
    await p.engine.pushQueuedWorkouts();
    await p.engine.triggerSync();
    expect(first).toBe(false);
    expect(taken()).toEqual(once(1));
  });

  it('Finish with a line: the workout once, done after it, and nothing more by the next sync', async () => {
    const p = await start(engine, JO);
    await write(p, 1);
    const answer = await p.key.createWorkoutOnce({ exercises: [], notes: '' }, 'jo:1700000001');
    expect(await p.engine.settleQueuedWorkout('jo:1700000001', (answer.data as { id: string }).id)).toBe(true);
    await p.engine.triggerSync();
    expect(taken()).toEqual(once(1));
  });

  it('"Send again" of a refused workout: once, done after it', async () => {
    const p = await start(engine, JO);
    await write(p, 1);
    await p.engine.releaseQueuedWorkout('jo:1700000001', REFUSED);
    const { id } = (await mockKept!.getFirstAsync('SELECT id FROM workout_logs')) as { id: string };
    expect(await p.engine.sendRefusedWorkoutAgain(id, 'jo')).toBe('sent');
    await p.engine.triggerSync();
    expect(taken()).toEqual(once(1));
  });

  it('a row of an old version without a person: not sent, and it does not hold the others', async () => {
    const p = await start(engine, JO);
    await finish(p, 1);
    await mockKept!.runAsync("INSERT INTO workout_logs (id, exercise_id, sets_data, sync_status, logged_at) VALUES ('old', 'squat', '[]', 'pending', 1)", []);
    await p.engine.triggerSync();
    expect(taken()).toEqual(once(1));
    expect((await row()).map((r) => r.sync_status)).toEqual(['pending', 'synced']);
  });

  it('Finish of a phone that knew no person when it wrote the row: done goes out', async () => {
    const p = await start(engine, JO);
    await p.engine.queueWorkout({ clientKey: 'local:1700000001', payload: { exercises: [], notes: '' }, assignment: { assignmentId: 'plan1', input: {} as never } });
    await mockKept!.runAsync('UPDATE workout_logs SET user_id = NULL', []);
    expect(await p.engine.settleQueuedWorkout('local:1700000001', 's1')).toBe(true);
    expect(taken()).toEqual(['jo: PATCH /assignments/plan1/complete']);
  });
});

describe('LO: the saved person cannot be read for a moment, at each look in turn', () => {
  /** At look number `n` nobody can be read, once. */
  function blind(p: Phone, n: number): () => number {
    let looks = 0;
    const real = p.cache.readUserCacheSync;
    jest.spyOn(p.cache, 'readUserCacheSync').mockImplementation(() => { looks += 1; return looks === n ? null : real(); });
    jest.spyOn(p.cache, 'readUserCache').mockImplementation(async () => null);
    return () => looks;
  }
  it('two rows wait: after the next sync each has gone once, done after it', async () => {
    const seen: string[] = [];
    for (let n = 1; n <= 9; n += 1) {
      mockKept = null; sent = [];
      const p = await start('sync-engine', JO);
      await finish(p, 1); await finish(p, 2);
      await p.cache.readUserCache();
      const looks = blind(p, n);
      await p.engine.pushQueuedWorkouts();
      const first = taken().length;
      const used = looks();
      jest.restoreAllMocks();
      await p.engine.triggerSync();
      await p.engine.triggerSync();
      seen.push(`look ${n} of ${used}: ${first} at once`);
      expect([n, [...taken()].sort()]).toEqual([n, [...once(1), ...once(2)].sort()]);
      expect((await row()).map((r) => [r.sync_status, r.assignment_json])).toEqual([['synced', null], ['synced', null]]);
    }
    console.log('LOOKS', JSON.stringify(seen));
  });
  it('Finish was answered: after the next sync done has gone once', async () => {
    for (let n = 1; n <= 4; n += 1) {
      mockKept = null; sent = [];
      const p = await start('sync-engine', JO);
      await write(p, 1);
      await p.cache.readUserCache();
      blind(p, n);
      await p.engine.settleQueuedWorkout('jo:1700000001', 's1');
      jest.restoreAllMocks();
      await p.engine.triggerSync();
      expect([n, taken()]).toEqual([n, ['jo: PATCH /assignments/plan1/complete']]);
    }
  });
});

it('LO: the answer of Finish comes when Ann is signed in already: nothing goes out as Ann, done goes out once when Jo is back', async () => {
  const p = await start('sync-engine', JO);
  await write(p, 1);
  await leavesPhone(p); await signsIn(p, ANN);
  await p.engine.settleQueuedWorkout('jo:1700000001', 's1');
  await p.engine.triggerSync();
  expect(sent).toEqual([]);
  await leavesPhone(p); await signsIn(p, JO);
  await p.engine.triggerSync(); await p.engine.triggerSync();
  expect(taken()).toEqual(['jo: PATCH /assignments/plan1/complete']);
});

it('LO, measured: a server that does not know the plan rows refuses the first body; the person changed while it answered', async () => {
  const p = await start('sync-engine', JO);
  await finish(p, 1, true);
  server = async (_as, what, body) => {
    const rows = JSON.stringify(body).includes('plan_order');
    if (what === 'POST /workouts' && rows) { await leavesPhone(p); await signsIn(p, ANN); return { status: 400, data: { message: ['exercises.0.property plan_order should not exist'] } }; }
    return { status: 201, data: { id: 'w1' } };
  };
  await p.engine.pushQueuedWorkouts();
  console.log('RESEND', JSON.stringify(sent));
});
