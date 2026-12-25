/** LO: the line of main and the line of this change, side by side, with texts and share cards only: the same requests, the same saved line, the same events. */
type Row = Record<string, unknown>;
const mock = {
  saved: new Map<string, string>(), writes: [] as string[], posts: [] as unknown[], n: 0, ids: 0, uid: 'client-A', rows: [] as string[],
  answer: (_: number): unknown => 'ok',
};
const mockErr = (status?: number, code?: string) => Object.assign(new Error('x'), { isAxiosError: true, ...(status ? { response: { status, data: code ? { code } : {} } } : {}) });
jest.mock('../api', () => ({
  __esModule: true,
  default: {
    post: async (url: string, body: Row, config: Row) => {
      mock.posts.push({ at: Date.now(), url, body, config });
      const a = mock.answer(mock.n++) as string | { status: number; code?: string } | { after: number };
      if (typeof a === 'object' && 'after' in a) await new Promise((r) => { setTimeout(r, a.after); });
      if (a === 'silent') await new Promise((_, no) => { setTimeout(() => no(mockErr()), config.timeout as number); });
      if (typeof a === 'object' && 'status' in a) throw mockErr(a.status, a.code);
      const key = body.client_message_id as string;
      if (!mock.rows.includes(key)) mock.rows.push(key);
      if (a === 'lost') throw mockErr();
      if (a === 'unreadable') return { data: { nothing: 1 } };
      return { data: { id: `srv-${key}`, coach_id: 'c', client_id: 'a', sender_id: 'a', body: (body.body as string) ?? null, created_at: 't', client_message_id: key } };
    },
  },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async (k: string) => mock.saved.get(k) ?? null, setItem: async (k: string, v: string) => { mock.saved.set(k, v); mock.writes.push(`${k}=${v}`); } },
}));
jest.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///d/', readDirectoryAsync: async () => { throw new Error('no folder'); }, FileSystemUploadType: {} }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${(mock.ids += 1)}` }));
jest.mock('../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: mock.uid }) }));
jest.mock('../../tutorial/tutorialEvents', () => ({ emitTutorialSignal: jest.fn() }));

const SNAP = { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' };
const A = 'client-A';
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);

async function play(which: 'old' | 'new', seed: number) {
  let s = seed * 6007 + 31;
  const rnd = (n: number) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return Math.floor((s / 0x7fffffff) * n) % n; };
  const answers = ['ok', 'ok', 'ok', 'silent', 'lost', 'unreadable', { status: 500 }, { status: 503 }, { status: 429 }, { status: 400 }, { status: 404 }, { status: 403, code: 'messaging.blocked' }, { status: 401 }, { status: 409, code: 'NO_COACH_ASSIGNED' }, { status: 409, code: 'messaging.reply_target_unavailable' }, { status: 409, code: 'messaging.idempotency_key_reused' }, { after: 4000 }, { after: 9000 }];
  const list = Array.from({ length: 200 }, () => answers[rnd(answers.length)]);
  Object.assign(mock, { saved: new Map(), writes: [], posts: [], n: 0, ids: 0, uid: A, rows: [], answer: (i: number) => (i < 200 ? list[i] : 'ok') });
  jest.setSystemTime(new Date('2026-12-25T08:00:00Z'));
  type Line = typeof import('../messageOutbox');
  let line!: Line;
  const events: unknown[] = [];
  const views: string[] = [];
  const results: unknown[] = [];
  const open = () => {
    line?.releaseOutbox();
    jest.resetModules();
    line = (which === 'old' ? require('../messageOutboxOld') : require('../messageOutbox')) as Line;
    line.subscribeOutbox((items, e) => {
      const v = JSON.stringify(items);
      if (views[views.length - 1] !== v) views.push(v);
      if (e) events.push(JSON.parse(JSON.stringify(e.type === 'stopped' ? { ...e, error: { code: e.error.code, status: e.error.status, kind: e.error.kind, words: e.error.userMessage } } : e)));
    });
  };
  open();
  const net = () => jest.requireMock('@react-native-community/netinfo');
  let n = 0;
  for (let step = 0; step < 30; step += 1) {
    const what = rnd(11);
    if (what <= 3) void line.sendViaOutbox(A, `t${n += 1}`, rnd(3) ? null : 'quoted');
    else if (what === 4) void line.sendCardViaOutbox(A, SNAP as never, `card-${n += 1}`).then((r) => results.push(r));
    else if (what === 5) void line.drainOutbox(A);
    else if (what === 6) void line.drainOutbox(A, true);
    else if (what === 7) { const r = line.readOutbox(A).find((i) => i.refused); if (r) results.push(line.takeBackRefused(A, r.key)); }
    else if (what === 8) line.settleOutbox(A, [...mock.rows]);
    else if (what === 9) { const on = !!rnd(2); net().__setState({ isConnected: on, isInternetReachable: on }); if (on) void line.drainOutbox(A); }
    else if (rnd(2)) { open(); void line.drainOutbox(A); }
    else void line.outboxLength(A).then((c) => results.push(c)).then(() => line.sendOutboxBeforeSignOut(A));
    await pass([1, 1, 700, 5000, 16_000][rnd(5)]);
  }
  await pass(300_000);
  void line.drainOutbox(A, true);
  await pass(300_000);
  return { posts: mock.posts, writes: mock.writes, saved: [...mock.saved], events, views, results };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it.each(Array.from({ length: 10 }, (_, i) => i))('LO-D block %i of 25: texts and cards go exactly as on main', async (block) => {
  let requests = 0;
  for (let i = 1; i <= 25; i += 1) {
    const seed = block * 25 + i;
    const was = await play('old', seed);
    const is = await play('new', seed);
    requests += was.posts.length;
    expect({ seed, ...is }).toEqual({ seed, ...was });
  }
  expect(requests).toBeGreaterThan(100);
}, 120_000);

it('LO-D control: the two really differ in what this change adds', () => {
  expect('sendPhotosViaOutbox' in require('../messageOutboxOld')).toBe(false);
  expect('sendPhotosViaOutbox' in require('../messageOutbox')).toBe(true);
});
