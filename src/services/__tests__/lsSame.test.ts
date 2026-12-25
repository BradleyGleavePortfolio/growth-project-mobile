/**
 * LS: texts and share cards over main's line (messageOutbox at ace10516) and over the head's, the same day played on both:
 * what goes to the server, what is saved, what the page is told and what stands in the line must be the same.
 */
type Line = typeof import('../messageOutbox');
type Answer = 'ok' | 'lost' | 'taken' | 'hold' | 'unreadable' | { status: number; code?: string };
const mockWorld = {
  uid: 'client-A', saved: new Map<string, string>(), log: [] as string[], says: [] as Answer[], hold: [] as Array<() => void>, rows: new Map<string, string>(), ids: 0, signals: 0,
};
const mockFail = (status?: number, code?: string) => Object.assign(new Error('request failed'), { isAxiosError: true, ...(status ? { response: { status, data: code ? { code } : {} } } : {}) });
jest.mock('../api', () => ({ __esModule: true, default: { post: async (url: string, body: Record<string, unknown>, config: object) => {
  mockWorld.log.push(`POST ${url} ${JSON.stringify(body)} ${JSON.stringify(config, Object.keys(config).sort().concat('Idempotency-Key'))}`);
  const answer = mockWorld.says.shift() ?? 'ok';
  if (answer === 'hold') await new Promise<void>((go) => { mockWorld.hold.push(go); });
  if (typeof answer === 'object') throw mockFail(answer.status, answer.code);
  if (answer === 'lost') throw mockFail();
  const key = String(body.client_message_id);
  if (!mockWorld.rows.has(key)) mockWorld.rows.set(key, `srv-${mockWorld.rows.size + 1}`);
  if (answer === 'taken') throw mockFail();
  if (answer === 'unreadable') return { data: { nothing: true } };
  return { data: { id: mockWorld.rows.get(key), coach_id: 'c', client_id: mockWorld.uid, sender_id: mockWorld.uid, body: body.body ?? null, created_at: '2026-12-25T08:00:00.000Z', client_message_id: key } };
} }, usersApi: {}, profileApi: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: {
  getItem: async (k: string) => mockWorld.saved.get(k) ?? null,
  setItem: async (k: string, v: string) => { mockWorld.saved.set(k, v); mockWorld.log.push(`SAVE ${k} ${v}`); },
  removeItem: async (k: string) => { mockWorld.saved.delete(k); },
} }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${(mockWorld.ids += 1)}` }));
jest.mock('../../lib/userCache', () => ({ readUserCacheSync: () => (mockWorld.uid ? { id: mockWorld.uid } : null) }));
jest.mock('../../tutorial/tutorialEvents', () => ({ emitTutorialSignal: () => { mockWorld.log.push('SIGNAL'); } }));

const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const wait = (ms = 0) => jest.advanceTimersByTimeAsync(ms);
const CODES: Answer[] = ['lost', 'taken', 'hold', 'unreadable', { status: 400 }, { status: 401 }, { status: 403, code: 'messaging.blocked' }, { status: 404 }, { status: 408 }, { status: 409, code: 'NO_COACH_ASSIGNED' }, { status: 409, code: 'messaging.reply_target_unavailable' }, { status: 409, code: 'messaging.idempotency_key_reused' }, { status: 429 }, { status: 500 }, { status: 503, code: 'messaging.feature_disabled' }];
const card = { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } as never;

async function day(module: string, seed: number, twoAccounts: boolean): Promise<string[]> {
  Object.assign(mockWorld, { uid: 'client-A', saved: new Map(), log: [], says: [], hold: [], rows: new Map(), ids: 0 });
  jest.setSystemTime(new Date('2026-12-25T08:00:00.000Z'));
  const NetInfo = () => jest.requireMock('@react-native-community/netinfo');
  let line: Line;
  let last = '';
  const open = () => {
    jest.resetModules();
    line = require(module) as Line;
    last = '';
    // Said again without a change (the head tells the line as a message starts to go) is not a difference a page can see.
    line.subscribeOutbox((list, e) => { const now = JSON.stringify(list); if (now !== last || e) mockWorld.log.push(`TOLD ${now} ${JSON.stringify(e ?? null)}`); last = now; });
  };
  open();
  const roll = dice(seed);
  const one = <T,>(list: T[]): T => list[Math.floor(roll() * list.length)];
  for (let s = 0; s < 40; s += 1) {
    const r = roll();
    const uid = mockWorld.uid;
    if (r < 0.25) void line!.sendViaOutbox(uid, `text ${s}`, roll() < 0.3 ? 'm1' : null);
    else if (r < 0.33) void line!.sendCardViaOutbox(uid, card, `card-${s}`).then((how) => { mockWorld.log.push(`CARD ${s} ${how}`); });
    else if (r < 0.55) mockWorld.says.push(one(CODES));
    else if (r < 0.62) void line!.drainOutbox(uid, true);
    else if (r < 0.68) void line!.drainOutbox(uid);
    else if (r < 0.74) { const go = mockWorld.hold; mockWorld.hold = []; go.forEach((g) => g()); }
    else if (r < 0.78) { const on = roll() < 0.6; NetInfo().__setState({ isConnected: on, isInternetReachable: on }); }
    else if (r < 0.84) { const it = line!.readOutbox(uid).find((i) => i.refused); if (it) mockWorld.log.push(`BACK ${JSON.stringify(line!.takeBackRefused(uid, it.key))}`); }
    else if (r < 0.88) line!.settleOutbox(uid, [...mockWorld.rows.keys()]);
    else if (r < 0.92) { await wait(); mockWorld.hold = []; await wait(); open(); void line!.drainOutbox(uid); }
    else if (r < 0.95) void line!.sendOutboxBeforeSignOut(uid);
    else if (twoAccounts) { const go = mockWorld.hold; mockWorld.hold = []; go.forEach((g) => g()); await wait(); line!.releaseOutbox(); mockWorld.uid = uid === 'client-A' ? 'client-B' : 'client-A'; void line!.drainOutbox(mockWorld.uid); }
    else { line!.releaseOutbox(); void line!.drainOutbox(uid); }
    await wait(one([0, 0, 500, 16_000]));
    mockWorld.log.push(`STANDS ${JSON.stringify(line!.readOutbox(mockWorld.uid))}`);
  }
  return mockWorld.log;
}

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });
it.each([['one account', false], ['two accounts, one after the other', true]] as Array<[string, boolean]>)('LS: 100 days of texts and cards, %s: the head does what main does, line for line', async (_n, two) => {
  const off: unknown[] = [];
  let posts = 0;
  for (let seed = 1; seed <= 100; seed += 1) {
    const before = [...(await day('../messageOutbox.lsmain', seed, two))];
    const after = [...(await day('../messageOutbox', seed, two))];
    posts += before.filter((l) => l.startsWith('POST')).length;
    const at = before.findIndex((l, i) => l !== after[i]);
    if (at >= 0 || before.length !== after.length) off.push({ seed, at, main: before.slice(Math.max(0, at - 2), at + 2), head: after.slice(Math.max(0, at - 2), at + 2) });
  }
  expect({ off: off.slice(0, 3), howMany: off.length }).toEqual({ off: [], howMany: 0 });
  expect(posts).toBeGreaterThan(1000);
}, 300_000);
