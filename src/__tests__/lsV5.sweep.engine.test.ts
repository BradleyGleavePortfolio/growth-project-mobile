/**
 * SIGNOUT-LIMIT-M, point 6: a request of the workout queue goes out only while the person whose row it is is signed in.
 * Each way out of the queue is held where it waits on the phone's database or on the server; meanwhile the person signs
 * out and another one signs in. The row stays, and goes out when its own person is back. Without a change of person each
 * way sends what it sent before. Real: the queue and its SQL. Stand-ins: the server and who is signed in.
 */
const mockCalls: string[] = [];
let mockAs: string | null = 'jo';
/** Called when the queue waits: name of the request, or the SQL. */
let mockWait: (at: string) => Promise<void> = async () => undefined;
/** The nth time somebody asks who is signed in, the phone does not know. */
let mockBlank = 0;
let mockAsked = 0;
const mockWho = () => { mockAsked += 1; return mockAs && mockAsked !== mockBlank ? { id: mockAs } : null; };
const mockAnswer = async (what: string, data: unknown) => { mockCalls.push(`${mockAs}: ${what}`); await mockWait(what); return { data }; };

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    const db = await jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync();
    const slow = (run: (sql: string, v?: unknown[]) => Promise<unknown>) => async (sql: string, v?: unknown[]) => { const got = await run(sql, v); await mockWait(sql.replace(/\s+/g, ' ')); return got; };
    return { ...db, runAsync: slow(db.runAsync), getAllAsync: slow(db.getAllAsync), getFirstAsync: slow(db.getFirstAsync) };
  },
}));
jest.mock('../lib/userCache', () => ({
  readUserCacheSync: () => mockWho(),
  readUserCache: async () => (mockAsked === mockBlank ? null : mockAs ? { id: mockAs } : null),
}));
jest.mock('../services/sentry', () => ({ captureErrorWithoutPii: jest.fn() }));
jest.mock('../services/queryClient', () => ({ queryClient: { invalidateQueries: async () => undefined } }));
jest.mock('../services/api', () => ({ workoutApi: { getAll: async () => ({ data: [] }) } }));
jest.mock('../offline/sync/workoutSaveKey', () => ({
  createWorkoutOnce: (_body: unknown, key: string) => mockAnswer(`create ${key}`, { id: `server ${key}` }),
  updateWorkoutOnce: (id: string) => mockAnswer(`update ${id}`, {}),
}));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: (id: string) => mockAnswer(`done ${id}`, {}) } }));

import { __resetDatabaseForTests, getDatabase } from '../offline/database';
import { pushQueuedWorkouts, queueWorkout, releaseQueuedWorkout, sendRefusedWorkoutAgain, settleQueuedWorkout } from '../offline/sync/sync-engine.lsV5';

const NO_ANSWER = Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' });
const REFUSED = Object.assign(new Error('refused'), { response: { status: 400, data: {} } });
const write = (key: string, o: { assignment?: boolean; notes?: string } = {}) => queueWorkout({
  clientKey: key, userId: 'jo', payload: { exercises: [], notes: o.notes ?? '' },
  assignment: o.assignment ? { assignmentId: `plan ${key}`, input: {} } : undefined,
} as Parameters<typeof queueWorkout>[0]);
const finish = async (key: string, o: { assignment?: boolean; notes?: string } = {}) => { await write(key, o); await releaseQueuedWorkout(key, NO_ANSWER); };
const sql = async (q: string) => (await getDatabase()).runAsync(q, []);
const rowId = async (key: string) => (await (await getDatabase()).getFirstAsync<{ id: string }>('SELECT id FROM workout_logs WHERE client_key = ?', [key]))!.id;

beforeEach(async () => {
  await __resetDatabaseForTests();
  mockAs = 'jo';
  mockWait = async () => undefined;
  mockCalls.length = 0;
  mockBlank = 0; mockAsked = 0;
});

type Way = {
  before: () => Promise<unknown>;
  go: () => Promise<unknown>;
  /** The wait in which the person changes. */
  at: RegExp;
  /** What had gone out by then, and what goes out in all while Jo stays. */
  gone: string[]; all: string[];
  /** What goes out once Jo is back. */
  back: string[];
};
const PENDING = /^SELECT .*sync_status = 'pending' AND user_id = \?$/;
const WAYS: Array<[string, Way]> = [
  ['the rows are being read', { before: () => finish('a'), go: pushQueuedWorkouts, at: PENDING, gone: [], all: ['create a'], back: ['create a'] }],
  ['the first of two is on its way', {
    before: async () => { await finish('a'); await finish('b'); }, go: pushQueuedWorkouts, at: /^create a$/, gone: ['create a'], all: ['create a', 'create b'], back: ['create b'],
  }],
  ['a row of an older version of the app', {
    before: () => sql("INSERT INTO workout_logs (id, exercise_id, sets_data, sync_status, logged_at, user_id) VALUES ('old', 'squat', '[]', 'pending', 1, 'jo')"),
    go: pushQueuedWorkouts, at: PENDING, gone: [], all: ['create old'], back: ['create old'],
  }],
  ['an update of a workout the server holds', {
    before: async () => { await finish('a'); await sql("UPDATE workout_logs SET server_id = 's1'"); }, go: pushQueuedWorkouts, at: PENDING, gone: [], all: ['update s1'], back: ['update s1'],
  }],
  ['the changed sets that follow the first copy', {
    before: async () => { await finish('a'); await finish('a', { notes: 'one more set' }); }, go: pushQueuedWorkouts, at: /^UPDATE workout_logs SET server_id/,
    gone: ['create a'], all: ['create a', 'update server a'], back: ['update server a'],
  }],
  ['"done" for the coach after the workout', {
    before: () => finish('a', { assignment: true }), go: pushQueuedWorkouts, at: /^UPDATE workout_logs SET sync_status = 'synced'/,
    gone: ['create a'], all: ['create a', 'done plan a'], back: ['done plan a'],
  }],
  ['"done" for the coach, tried again', {
    before: async () => { await finish('a', { assignment: true }); await sql("UPDATE workout_logs SET sync_status = 'synced', server_id = 's1'"); },
    go: pushQueuedWorkouts, at: /assignment_json IS NOT NULL/, gone: [], all: ['done plan a'], back: ['done plan a'],
  }],
  ['"Send again" of a refused workout', {
    before: async () => { await write('a'); await releaseQueuedWorkout('a', REFUSED); }, go: async () => sendRefusedWorkoutAgain(await rowId('a'), 'jo'),
    at: /^UPDATE workout_logs SET sync_status = 'pending', refusal/, gone: [], all: ['create a'], back: ['create a'],
  }],
  ['Finish was answered: "done" for the coach', {
    before: () => write('a', { assignment: true }), go: () => settleQueuedWorkout('a', 's1'), at: /WHERE client_key = \? LIMIT 1$/, gone: [], all: ['done plan a'], back: ['done plan a'],
  }],
  ['Finish was answered: the changed sets', {
    before: async () => { await finish('a'); await write('a', { notes: 'one more set' }); }, go: () => settleQueuedWorkout('a', 's1'), at: /WHERE client_key = \? LIMIT 1$/,
    gone: [], all: ['update s1'], back: ['update s1'],
  }],
];
const as = (who: string, what: string[]) => what.map((w) => `${who}: ${w}`);


const bare = (calls: string[]) => calls.map((c) => c.replace(/^\w+: /, '')).sort();
describe.each(WAYS)('LS: %s', (_what, way) => {
  it('the person changes at each single wait: nothing goes out as the next one, and in the end each request went out once', async () => {
    let waits = 0;
    for (let nth = 1; nth <= 40; nth += 1) {
      await __resetDatabaseForTests();
      mockAs = 'jo'; mockWait = async () => undefined;
      await way.before();
      mockCalls.length = 0;
      let seen = 0;
      mockWait = async () => { seen += 1; if (seen === nth) mockAs = 'ann'; };
      await way.go();
      const changed = mockAs === 'ann';
      if (!changed) break;
      waits += 1;
      mockWait = async () => undefined;
      await pushQueuedWorkouts();
      expect({ nth, calls: mockCalls.filter((c) => !c.startsWith('jo: ')) }).toEqual({ nth, calls: [] });
      mockAs = 'jo';
      await pushQueuedWorkouts();
      await pushQueuedWorkouts();
      expect({ nth, calls: bare(mockCalls) }).toEqual({ nth, calls: bare(as('jo', way.all)) });
    }
    expect(waits).toBeGreaterThan(0);
  });

  it('the phone does not know for one moment who is signed in: nothing is lost, each request goes out once, "done" last', async () => {
    for (let nth = 1; nth <= 12; nth += 1) {
      await __resetDatabaseForTests();
      mockBlank = 0;
      await way.before();
      mockCalls.length = 0;
      mockAsked = 0; mockBlank = nth;
      await way.go();
      mockBlank = 0;
      await pushQueuedWorkouts();
      await pushQueuedWorkouts();
      expect({ nth, calls: bare(mockCalls) }).toEqual({ nth, calls: bare(as('jo', way.all)) });
      const done = mockCalls.findIndex((c) => c.includes('done'));
      if (done >= 0) expect({ nth, last: done }).toEqual({ nth, last: mockCalls.length - 1 });
    }
  });

  it('the person goes out and comes back within the wait: it goes out once', async () => {
    await way.before();
    mockCalls.length = 0;
    mockWait = async (at) => { if (way.at.test(at)) { mockAs = 'ann'; await Promise.resolve(); mockAs = 'jo'; } };
    await way.go();
    mockWait = async () => undefined;
    await pushQueuedWorkouts();
    expect(bare(mockCalls)).toEqual(bare(as('jo', way.all)));
  });
});

describe('LS: the answer of Finish', () => {
  it('comes when the next person is signed in already: "done" is not sent as that one, and goes out when Jo is back', async () => {
    await write('a', { assignment: true });
    mockAs = 'ann';
    await settleQueuedWorkout('a', 's1');
    expect(mockCalls).toEqual([]);
    mockAs = 'jo';
    await pushQueuedWorkouts();
    expect(mockCalls).toEqual(['jo: done plan a']);
  });
  it('of a row written down without a person: "done" goes out for the one who finished it', async () => {
    await write('a', { assignment: true });
    await sql('UPDATE workout_logs SET user_id = NULL');
    await settleQueuedWorkout('a', 's1');
    expect(mockCalls).toEqual(['jo: done plan a']);
  });
  it('a row of an old version without a person is sent for nobody, and stays', async () => {
    await sql("INSERT INTO workout_logs (id, exercise_id, sets_data, sync_status, logged_at) VALUES ('old', 'squat', '[]', 'pending', 1)");
    await pushQueuedWorkouts();
    mockAs = 'ann';
    await pushQueuedWorkouts();
    expect(mockCalls).toEqual([]);
    expect(await (await getDatabase()).getAllAsync('SELECT sync_status FROM workout_logs', [])).toHaveLength(1);
  });
});
