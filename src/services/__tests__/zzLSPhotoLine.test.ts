/**
 * THROWAWAY of review seat LS round 1, never merged. The pretend phone and server are the builder's, the days are the seat's.
 * CHAT-PHOTO-LINE-M: one to three photos in the client's line of unsent messages. The line, the files' service, the api
 * module and the sign-out are the real ones; the phone (its storage, its folder, its state) and the server are pretend
 * ones that keep what they were given, so an app that is closed and opened again finds the same phone and server.
 */
import type * as LineModule from '../messageOutbox';
import type * as PhotosModule from '../chatPhotos';

type Answer = 'ok' | 'silent' | 'lost' | 'hold' | 'held, then lost' | 'unreadable' | { status: number; code?: string };
type Kind = 'link' | 'put' | 'send';
type Body = { client_message_id: string; body?: string; photos?: Array<{ key: string; width: number; height: number }>; size_bytes?: number };

const MIN = 60_000;
const mockPhone = {
  saved: new Map<string, string>(), written: [] as string[], unreadable: false,
  files: new Map<string, number>(), dirs: new Set<string>(), full: false, install: 1,
  uid: 'client-A', state: 'active', heard: new Set<(s: string) => void>(), ids: 0, cancelled: 0, crashed: false,
  home: (): string => `file:///app-${mockPhone.install}/Documents/`,
  at: (path: string): string => (path.startsWith(mockPhone.home()) ? path.slice(mockPhone.home().length) : `gone:${path}`),
};
const mockServer = {
  out: [] as string[], posts: [] as Array<{ url: string; body: Body; config: { timeout: number } }>, puts: [] as Array<{ url: string; name: string; options: object }>,
  says: { link: [], put: [], send: [] } as Record<Kind, Answer[]>, always: {} as Partial<Record<Kind, Answer>>,
  keys: new Map<string, { asked: number; up: boolean; used: boolean }>(), rows: [] as Array<Body & { id: string; sender: string }>,
  hold: [] as Array<() => void>, clockOff: 0, shows: false,
  next: (kind: Kind): Answer => mockServer.says[kind].shift() ?? mockServer.always[kind] ?? 'ok',
};
const mockLife = { now: 0 };
/** Nothing of an app that was closed goes on: its calls start nothing, and answers that come later reach nobody. */
const mockLive = <A extends unknown[], R>(life: number, fn: (...a: A) => Promise<R>) => (...a: A) => new Promise<R>((ok, no) => {
  if (life !== mockLife.now) return;
  fn(...a).then((v) => { if (life === mockLife.now) ok(v); }, (e) => { if (life === mockLife.now) no(e); });
});
const mockFail = (status?: number, code?: string) =>
  Object.assign(new Error('request failed'), { isAxiosError: true, ...(status ? { response: { status, data: code ? { error: 'invalid_image', code } : {} } } : {}) });
async function mockPost(url: string, body: Body, config: { timeout: number }) {
  const kind = url.endsWith('/photos/upload-url') ? 'link' : 'send';
  mockServer.out.push(kind === 'link' ? 'link' : `send ${body.body ?? '-'}`);
  mockServer.posts.push({ url, body, config });
  const answer = mockServer.next(kind);
  if (answer === 'silent') await new Promise((_, no) => { setTimeout(() => no(mockFail()), config.timeout); });
  if (answer === 'hold' || answer === 'held, then lost') await new Promise<void>((go) => { mockServer.hold.push(go); });
  if (typeof answer === 'object') throw mockFail(answer.status, answer.code);
  if (kind === 'link') {
    if (answer === 'unreadable') return { data: { nothing: true } };
    const key = `chat1/key-${mockServer.keys.size + 1}`;
    mockServer.keys.set(key, { asked: Date.now(), up: false, used: false });
    return { data: { upload_url: `https://store.example.org/${key}?token=t`, key, expires_at: new Date(Date.now() + 10 * MIN + mockServer.clockOff).toISOString() } };
  }
  if (body.photos?.some((p) => Math.max(p.width, p.height) > 10_000)) throw mockFail(400); // ChatPhotoDto
  let row = mockServer.rows.find((r) => r.client_message_id === body.client_message_id);
  if (!row) {
    const keys = (body.photos ?? []).map((p) => mockServer.keys.get(p.key));
    if (keys.some((k) => !k || Date.now() - k.asked > 10 * MIN)) throw mockFail(422, 'messaging.photo.key_invalid');
    if (keys.some((k) => !k?.up)) throw mockFail(422, 'messaging.photo.missing');
    if (keys.some((k) => k?.used)) throw mockFail(422, 'messaging.photo.key_used');
    keys.forEach((k) => { if (k) k.used = true; });
    row = { ...body, id: `srv-${mockServer.rows.length + 1}`, sender: mockPhone.uid };
    mockServer.rows.push(row);
  }
  if (answer === 'lost' || answer === 'held, then lost') throw mockFail();
  const card = mockServer.shows && body.photos ? { card_type: 'photo', ref_id: null, snapshot: { photos: body.photos.map(({ width, height }, i) => ({ url: `https://read.example.org/${i}`, width, height })), expires_at: '2026-12-25T08:15:00.000Z', words: !!body.body } } : null;
  return { data: { id: row.id, coach_id: 'coach-1', client_id: row.sender, sender_id: row.sender, body: row.body ?? 'Photo', created_at: '2026-12-25T08:00:00.000Z', client_message_id: row.client_message_id, card } };
}

jest.mock('../api', () => { const life = mockLife.now; return { __esModule: true, default: { post: mockLive(life, mockPost) }, usersApi: { updatePushToken: async () => ({ data: {} }) }, profileApi: {} }; });
jest.mock('@react-native-async-storage/async-storage', () => {
  const life = mockLife.now;
  return { __esModule: true, default: {
    getItem: mockLive(life, async (k: string) => mockPhone.saved.get(k) ?? null),
    setItem: mockLive(life, async (k: string, v: string) => { mockPhone.saved.set(k, v); mockPhone.written.push(v); }),
    removeItem: mockLive(life, async (k: string) => { mockPhone.saved.delete(k); }),
    removeMany: mockLive(life, async (ks: string[]) => { ks.forEach((k) => mockPhone.saved.delete(k)); }),
    getAllKeys: mockLive(life, async () => [...mockPhone.saved.keys()]),
  } };
});
jest.mock('expo-file-system/legacy', () => { const life = mockLife.now; const it = {
  documentDirectory: mockPhone.home(),
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  makeDirectoryAsync: async (d: string) => { mockPhone.dirs.add(mockPhone.at(d)); },
  copyAsync: async ({ from, to }: { from: string; to: string }) => {
    const size = mockPhone.files.get(from);
    const path = mockPhone.at(to);
    if (size === undefined || !mockPhone.dirs.has(path.replace(/[^/]+$/, ''))) throw new Error(`cannot copy to ${to}`);
    mockPhone.files.set(path, mockPhone.full ? 10 : size);
    if (mockPhone.full) throw new Error(`no space left for ${to}`);
  },
  getInfoAsync: async (f: string) => { const size = mockPhone.files.get(mockPhone.at(f)); return size === undefined ? { exists: false } : { exists: true, size }; },
  deleteAsync: async (f: string) => { const at = mockPhone.at(f); mockPhone.dirs.delete(at); [...mockPhone.files.keys()].forEach((k) => { if (k.startsWith(at)) mockPhone.files.delete(k); }); },
  readDirectoryAsync: async (d: string) => {
    const at = mockPhone.at(d);
    if (!mockPhone.dirs.has(at)) throw new Error(`no folder ${d}`);
    return [...mockPhone.files.keys()].filter((k) => k.startsWith(at)).map((k) => k.slice(at.length));
  },
  createUploadTask: (url: string, f: string, options: object) => {
    let stop: (v: null) => void = () => undefined;
    return {
      cancelAsync: async () => { mockPhone.cancelled += 1; stop(null); },
      uploadAsync: async () => {
        if (!mockPhone.files.has(mockPhone.at(f))) mockPhone.crashed = true; // iPhone: an upload that starts from no file
        mockServer.out.push('put');
        mockServer.puts.push({ url, name: f.replace(/.*\//, ''), options });
        const answer = mockServer.next('put');
        const stopped = new Promise<null>((resolve) => { stop = resolve; });
        if (answer === 'silent') return stopped;
        if (answer === 'hold' && (await Promise.race([new Promise<string>((go) => { mockServer.hold.push(() => go('go')); }), stopped])) === null) return null;
        if (answer === 'lost') throw new Error('the connection was lost');
        if (typeof answer === 'object') return { status: answer.status };
        const key = mockServer.keys.get(url.replace(/^https:\/\/[^/]+\/|\?.*$/g, ''));
        if (key) key.up = true;
        return { status: 200 };
      },
    };
  },
};
  return { ...it, copyAsync: mockLive(life, it.copyAsync), getInfoAsync: mockLive(life, it.getInfoAsync), deleteAsync: mockLive(life, it.deleteAsync), readDirectoryAsync: mockLive(life, it.readDirectoryAsync),
    createUploadTask: (u: string, f: string, o: object) => { const t = it.createUploadTask(u, f, o); return { cancelAsync: t.cancelAsync, uploadAsync: mockLive(life, t.uploadAsync) }; } };
});
jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: { get currentState() { return mockPhone.state; }, addEventListener: (_: string, fn: (s: string) => void) => { mockPhone.heard.add(fn); return { remove: () => mockPhone.heard.delete(fn) }; } },
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${(mockPhone.ids += 1)}` }));
jest.mock('../../lib/userCache', () => ({ readUserCacheSync: () => (mockPhone.uid ? { id: mockPhone.uid } : null), readUserCache: async () => (mockPhone.uid ? { id: mockPhone.uid } : null), clearUserCache: async () => { mockPhone.uid = ''; } }));
jest.mock('../../tutorial/tutorialEvents', () => ({ emitTutorialSignal: jest.fn() }));
jest.mock('../sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('../../offline/sync/sync-engine', () => ({ deleteWorkoutLogsForUser: async () => 0, countQueuedWorkouts: async () => 0, pushQueuedWorkouts: async () => undefined }));
jest.mock('../../db/fastingDb', () => ({ getActiveFast: async () => null, getFastingHistory: async () => [] }));

let line: typeof LineModule;
let photos: typeof PhotosModule;
let events: Array<LineModule.OutboxEvent>;
let told: Array<string | null>;
let lists: LineModule.OutboxItem[][];
const A = 'client-A';
const LINE = `messages_thread_outbox_${A}`;
const wait = (ms = 0) => jest.advanceTimersByTimeAsync(ms);
const signal = (on: boolean) => {
  jest.requireMock('@react-native-community/netinfo').__setState({ isConnected: on, isInternetReachable: on });
  mockServer.always = on ? {} : { link: 'silent', put: 'silent', send: 'silent' };
};
/** The app closed for good and opened again: every module is new, the phone and the server are the same ones. */
function openApp() {
  mockLife.now += 1;
  jest.resetModules();
  mockPhone.heard.clear();
  line = require('../messageOutbox');
  photos = require('../chatPhotos');
  events = [];
  told = [];
  lists = [];
  line.subscribeOutbox((list, e) => { lists.push(list); told.push(line.sendingKey(A)); if (e) events.push(e); });
}
const goTo = (state: string) => { mockPhone.state = state; [...mockPhone.heard].forEach((fn) => fn(state)); if (state === 'active') void line.drainOutbox(A); };
/** Photos as the picker leaves them, kept for the line; each has a size of its own. */
const pick = (n: number, size = 1000) => Promise.all(Array.from({ length: n }, (_, i) => {
  mockPhone.files.set(`picked-${i}`, size + i);
  return photos.keep(A, `picked-${i}`, 1200 + i, 1600);
}));
const write = async (n: number, body = 'form check', replyToId: string | null = null) => {
  const picked = await pick(n);
  // As a page would hand them over: with what it shows them by.
  void line.sendPhotosViaOutbox(A, { body, photos: picked.map((p) => ({ ...p, uri: photos.uri(A, p.name) })), replyToId });
  return picked;
};
const text = (body: string) => { void line.sendViaOutbox(A, body, null); };
const kept = (account = A) => [...mockPhone.files.keys()].filter((k) => k.startsWith(`chat-photos/${account}/`)).length;
const items = () => line.readOutbox(A);
const onServer = () => mockServer.rows.map((r) => [r.body ?? '-', r.photos?.length ?? 0]);
const count = (kind: string) => mockServer.out.filter((o) => o.startsWith(kind)).length;

beforeEach(() => {
  jest.useFakeTimers();
  Object.assign(mockPhone, { saved: new Map(), written: [], unreadable: false, files: new Map(), dirs: new Set(), full: false, uid: A, state: 'active', cancelled: 0, crashed: false });
  Object.assign(mockServer, { out: [], posts: [], puts: [], says: { link: [], put: [], send: [] }, always: {}, keys: new Map(), rows: [], hold: [], clockOff: 0, shows: false });
  openApp();
});
afterEach(() => {
  // Whatever happened: no link, no key and no path was ever saved or told to the listeners.
  expect([...mockPhone.written, JSON.stringify(events)].filter((v) => /https?:|chat1|file:|Documents/.test(v))).toEqual([]);
  expect(mockPhone.crashed).toBe(false);
  jest.useRealTimers();
});


const report = (l: string) => process.stderr.write(`\n\u25CF LS ${l}\n`);
/** The same numbers for the same seed. */
const dice = (seed: number) => { let x = seed * 7919 + 17; return (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); }; };
const NOS: Answer[] = ['lost', 'silent', 'hold', 'held, then lost', { status: 500 }, { status: 503, code: 'messaging.photo.storage_unavailable' }, { status: 429 }, { status: 422, code: 'messaging.photo.key_used' },
  { status: 422, code: 'messaging.photo.not_jpeg' }, { status: 409, code: 'NO_COACH_ASSIGNED' }, { status: 403, code: 'messaging.blocked' }, 'unreadable', { status: 413 }, { status: 404 }];
const card = { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } as never;

describe('LS-L1 random days of two people on one phone', () => {
  it.each(Array.from({ length: 12 }, (_x, i) => i))('block %i', async (block) => {
    const seen = { days: 0, sent: 0, gone: 0, given: 0, out: 0, paused: 0 };
    for (let day = 0; day < 15; day += 1) {
      const seed = block * 100 + day;
      const roll = dice(seed);
      jest.clearAllTimers();
      Object.assign(mockPhone, { saved: new Map(), written: [], files: new Map(), dirs: new Set(), uid: A, state: 'active', cancelled: 0 });
      Object.assign(mockServer, { out: [], posts: [], puts: [], says: { link: [], put: [], send: [] }, always: {}, keys: new Map(), rows: [], hold: [], shows: false });
      openApp();
      let me = A;
      let on = true;
      let n = 0;
      const wrote = new Map<string, { who: string; n: number; photos: number }>(); // by its words, each once
      const byKey = new Map<string, string>();
      const given = new Map<string, number>(); // key: how many requests had gone out when it was given up
      const refused = new Set<string>();
      const hear = () => line.subscribeOutbox((list, e) => {
        list.forEach((i) => { byKey.set(i.key, i.body); if (i.refused) refused.add(i.key); });
        if (e?.type === 'stopped' && (e.error.code as string) === 'messaging.photo.paused') throw new Error(`seed ${seed}: a pause was told as a failure`);
      });
      hear();
      const setSignal = (now: boolean) => { on = now; signal(now); if (now) void line.drainOutbox(me); };
      const reopen = async () => { openApp(); hear(); signal(on); mockPhone.state = 'active'; await line.hydrateOutbox(me); if (on) void line.drainOutbox(me); };
      const mine = () => line.readOutbox(me);
      for (let step = 0; step < 40; step += 1) {
        const what = roll(16);
        if (what < 3) {
          const body = `w${(n += 1)}`;
          const count_ = 1 + roll(3);
          const picked = await Promise.all(Array.from({ length: count_ }, (_, i) => { mockPhone.files.set(`picked-${i}`, 1000 + i); return photos.keep(me, `picked-${i}`, 1200, 1600).catch(() => null); }));
          if (picked.every(Boolean)) { wrote.set(body, { who: me, n, photos: count_ }); void line.sendPhotosViaOutbox(me, { body, photos: picked as never, replyToId: null }); }
        } else if (what === 3) { const body = `w${(n += 1)}`; wrote.set(body, { who: me, n, photos: 0 }); void line.sendViaOutbox(me, body, null); }
        else if (what === 4) setSignal(!on);
        else if (what < 7) { mockPhone.state = mockPhone.state === 'active' ? 'background' : 'active'; [...mockPhone.heard].forEach((fn) => fn(mockPhone.state)); if (mockPhone.state === 'active') void line.drainOutbox(me); }
        else if (what < 10) (['link', 'put', 'send'] as Kind[]).forEach((k) => { if (roll(3) === 0) mockServer.says[k].push(k === 'put' ? (['lost', 'silent', 'hold', { status: 403 }] as Answer[])[roll(4)] : NOS[roll(NOS.length)]); });
        else if (what === 10) mockServer.hold.splice(0, 1 + roll(3)).forEach((go) => go());
        else if (what === 11) line.settleOutbox(me, mockServer.rows.filter((r) => r.sender === me).map((r) => r.client_message_id));
        else if (what === 12) {
          const it_ = mine()[roll(Math.max(1, mine().length))];
          if (it_ && line.removeFromOutbox(me, it_.key)) { given.set(it_.key, mockServer.posts.length); seen.given += 1; }
        } else if (what === 13) void line.drainOutbox(me, true);
        else if (what === 14) { if (roll(2)) await reopen(); else { const back = mine().find((i) => i.refused); if (back) { line.takeBackRefused(me, back.key); given.set(back.key, mockServer.posts.length); } } }
        else if (roll(3) === 0) {
          const auth = require('../authActions') as typeof import('../authActions');
          const out = auth.signOut(me);
          await wait(60_000);
          await out;
          mine().forEach((i) => { throw new Error(`seed ${seed}: ${i.key} is in the line after the sign-out`); });
          if (kept(me) || mockPhone.saved.has(`messages_thread_outbox_${me}`)) throw new Error(`seed ${seed}: left after the sign-out ${kept(me)}`);
          byKey.forEach((body, key) => { if (wrote.get(body)?.who === me) given.set(key, mockServer.posts.length); });
          me = me === A ? 'client-B' : A;
          mockPhone.uid = me;
          seen.out += 1;
          void line.drainOutbox(me);
        }
        if (roll(2)) await wait([0, 100, 5000, 40_000, 9 * MIN][roll(5)]);
        else await wait();
      }
      // The day ends: signal, in front, every answer that was held comes, and each one that failed is tapped.
      mockPhone.state = 'active';
      mockServer.says = { link: [], put: [], send: [] };
      setSignal(true);
      for (let i = 0; i < 12; i += 1) { mockServer.hold.splice(0).forEach((go) => go()); void line.drainOutbox(me, true); await wait(2 * MIN); }
      const wrong: string[] = [];
      const keys = mockServer.rows.map((r) => r.client_message_id);
      if (new Set(keys).size !== keys.length || new Set(mockServer.rows.map((r) => r.body)).size !== keys.length) wrong.push('twice');
      mockServer.rows.forEach((r) => {
        const w = wrote.get(r.body ?? '');
        if (!w || w.who !== r.sender) wrong.push(`${r.body} as ${r.sender}`);
        if (w && w.photos !== (r.photos?.length ?? 0)) wrong.push(`${r.body} with ${r.photos?.length}`);
      });
      given.forEach((at, key) => { if (mockServer.posts.slice(at).some((p) => p.body.client_message_id === key)) wrong.push(`${byKey.get(key)} was given up and sent after it`); });
      for (const who of [A, 'client-B']) {
        const order = mockServer.rows.filter((r) => r.sender === who && !refused.has(r.client_message_id)).map((r) => wrote.get(r.body ?? '')?.n ?? 0);
        if (order.some((x, i) => i && x < order[i - 1])) wrong.push(`out of turn ${order}`);
      }
      const there = new Set(mockServer.rows.map((r) => r.body));
      byKey.forEach((body, key) => { if (!there.has(body) && !given.has(key) && !refused.has(key)) wrong.push(`${body} is lost`); });
      const named = mine().reduce((sum, i) => sum + (i.photos?.length ?? 0), 0);
      if (mine().some((i) => !i.refused)) wrong.push(`still in the line ${mine().length}`);
      if (kept(me === A ? 'client-B' : A)) wrong.push('files of the one who left');
      if (kept(me) !== named) wrong.push(`files ${kept(me)} for ${named}`);
      if (wrong.length) throw new Error(`seed ${seed}: ${wrong.join('; ')}`);
      seen.days += 1; seen.sent += mockServer.rows.length; seen.gone += refused.size;
    }
    report(`L1 block ${block}: ${JSON.stringify(seen)}`);
  }, 120_000);
});

describe('LS-L2 texts and share cards: this head beside phone main, the same course', () => {
  type Line = typeof LineModule;
  async function course(seed: number, which: string, mends: boolean): Promise<string[]> {
    const roll = dice(seed);
    jest.clearAllTimers();
    jest.setSystemTime(Date.parse('2026-12-26T08:00:00.000Z'));
    Object.assign(mockPhone, { saved: new Map(), written: [], files: new Map(), dirs: new Set(), uid: A, state: 'active', ids: 0 });
    Object.assign(mockServer, { out: [], posts: [], puts: [], says: { link: [], put: [], send: [] }, always: {}, keys: new Map(), rows: [], hold: [], shows: false });
    openApp();
    const log: string[] = [];
    let it_ = require(which) as Line;
    const hear = () => it_.subscribeOutbox((list, e) => log.push(`${Date.now()} ${JSON.stringify(list)} ${e ? JSON.stringify(e) : ''} ${it_.sendingKey(A)}`));
    hear();
    let on = true;
    for (let step = 0; step < 40; step += 1) {
      const what = roll(12);
      if (what < 3) void it_.sendViaOutbox(A, `t${step}`, roll(3) ? null : 'm1');
      else if (what === 3) void it_.sendCardViaOutbox(A, card, `card-${roll(4)}`).then((r) => log.push(`${Date.now()} card ${r}`));
      else if (what === 4) { on = !on; signal(on); if (on) void it_.drainOutbox(A); }
      else if (what === 5) { if (mends) { mockPhone.state = mockPhone.state === 'active' ? 'background' : 'active'; [...mockPhone.heard].forEach((fn) => fn(mockPhone.state)); } if (mockPhone.state === 'active') void it_.drainOutbox(A); }
      else if (what < 8) mockServer.says.send.push([...NOS, { status: 409, code: 'messaging.reply_target_unavailable' }][roll(NOS.length + 1)]);
      else if (what === 8) mockServer.hold.splice(0, 1 + roll(3)).forEach((go) => go());
      else if (what === 9) { if (mends || !it_.readOutbox(A).length) it_.settleOutbox(A, mockServer.rows.map((r) => r.client_message_id)); }
      else if (what === 10) void it_.drainOutbox(A, true);
      else if (roll(2)) { openApp(); it_ = require(which) as Line; hear(); signal(on); void it_.drainOutbox(A); }
      else { const back = it_.readOutbox(A).find((i) => i.refused); if (back) it_.takeBackRefused(A, back.key); }
      await wait([0, 0, 100, 5000, 20_000][roll(5)]);
    }
    return [...log, ...mockServer.out, ...mockPhone.written, JSON.stringify(mockServer.posts)];
  }

  it('without the back and without a read that settles: 200 courses are the same, word for word', async () => {
    const other: number[] = [];
    for (let seed = 1; seed <= 200; seed += 1) {
      const [main, head] = [await course(seed, '../zzMainOutbox', false), await course(seed, '../messageOutbox', false)];
      if (JSON.stringify(main) !== JSON.stringify(head)) other.push(seed);
    }
    report(`L2 same: ${200 - other.length} of 200, other: ${other}`);
    expect(other).toEqual([]);
  }, 240_000);

  it('with them: nothing is ever sent more than once; how often each of the two asks for a tap is only counted', async () => {
    let [same, taps] = [0, [0, 0]];
    for (let seed = 1; seed <= 100; seed += 1) {
      const run = async (which: string) => {
        const log = await course(seed, which, true);
        const rows = mockServer.rows.map((r) => r.client_message_id);
        expect(new Set(rows).size).toBe(rows.length);
        return { log: JSON.stringify(log), stops: log.filter((l) => l.includes('"stopped"')).length };
      };
      const [main, head] = [await run('../zzMainOutbox'), await run('../messageOutbox')];
      same += Number(main.log === head.log);
      taps = [taps[0] + main.stops, taps[1] + head.stops];
    }
    report(`L2 with the mends: same ${same} of 100, failures told: main ${taps[0]}, head ${taps[1]}`);
  }, 240_000);
});

describe('LS-L3 the pause and the person who gave up', () => {
  it('a photo that paused in the back is taken away before the return: it never goes again; a sign-out in the pause sends nothing after it', async () => {
    mockServer.says.send = ['silent'];
    await write(2);
    await wait();
    goTo('background');
    await wait(30_000);
    expect([items().length, line.sendingKey(A)]).toEqual([1, null]);
    expect(line.removeFromOutbox(A, items()[0].key)).toBe(true);
    const asked = mockServer.posts.length;
    goTo('active');
    await wait(MIN);
    expect([mockServer.posts.length, items(), kept()]).toEqual([asked, [], 0]);
    mockServer.says.send = ['silent'];
    text('one');
    await wait();
    goTo('background');
    await wait(30_000);
    const auth = require('../authActions') as typeof import('../authActions');
    mockServer.always = { send: 'silent' };
    const out = auth.signOut(A);
    await wait(60_000);
    await out;
    const then = mockServer.posts.length;
    mockPhone.uid = 'client-B';
    mockServer.always = {};
    goTo('active');
    void line.drainOutbox('client-B');
    await wait(MIN);
    expect([mockServer.posts.length, mockServer.rows.length]).toEqual([then, 0]);
  });
});
