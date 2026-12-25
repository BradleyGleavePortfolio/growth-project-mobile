/**
 * CHAT-PHOTO-LINE-M: one to three photos in the client's line of unsent messages. The line, the files' service, the api
 * module and the sign-out are the real ones; the phone (its storage, its folder, its state) and the server are pretend
 * ones that keep what they were given, so an app that is closed and opened again finds the same phone and server.
 */
import type * as LineModule from '../messageOutbox';
import type * as PhotosModule from '../chatPhotos';

type Answer = 'holdlost' | 'holdtaken' | 'ok' | 'silent' | 'lost' | 'hold' | 'unreadable' | { status: number; code?: string };
type Kind = 'link' | 'put' | 'send';
type Body = { client_message_id: string; body?: string; photos?: Array<{ key: string; width: number; height: number }>; size_bytes?: number };

const MIN = 60_000;
const mockPhone = {
  saved: new Map<string, string>(), written: [] as string[], unreadable: false, noWrite: false, said: [] as string[],
  files: new Map<string, number>(), dirs: new Set<string>(), full: false, install: 1,
  uid: 'client-A', state: 'active', heard: new Set<(s: string) => void>(), ids: 0, cancelled: 0, crashed: false,
  home: (): string => `file:///app-${mockPhone.install}/Documents/`,
  at: (path: string): string => (path.startsWith(mockPhone.home()) ? path.slice(mockPhone.home().length) : `gone:${path}`),
};
const mockServer = {
  out: [] as string[], posts: [] as Array<{ url: string; body: Body; config: { timeout: number } }>, puts: [] as Array<{ url: string; name: string; options: object }>,
  says: { link: [], put: [], send: [] } as Record<Kind, Answer[]>, always: {} as Partial<Record<Kind, Answer>>,
  keys: new Map<string, { asked: number; up: boolean; used: boolean }>(), rows: [] as Array<Body & { id: string; sender: string }>,
  hold: [] as Array<() => void>, clockOff: 0, shows: false, jumped: 0, now: (): number => Date.now() - mockServer.jumped,
  next: (kind: Kind): Answer => mockServer.says[kind].shift() ?? mockServer.always[kind] ?? 'ok',
};
const mockFail = (status?: number, code?: string) =>
  Object.assign(new Error('request failed'), { isAxiosError: true, ...(status ? { response: { status, data: code ? { error: 'invalid_image', code } : {} } } : {}) });
async function mockPost(url: string, body: Body, config: { timeout: number }) {
  const kind = url.endsWith('/photos/upload-url') ? 'link' : 'send';
  const sender = mockPhone.uid; // the sign-in the request started under
  mockServer.out.push(kind === 'link' ? 'link' : `send ${body.body ?? '-'}`);
  mockServer.posts.push({ url, body, config });
  const answer = mockServer.next(kind);
  if (answer === 'silent') await new Promise((_, no) => { setTimeout(() => no(mockFail()), config.timeout); });
  if (answer === 'hold') await new Promise<void>((go) => { mockServer.hold.push(go); });
  if (answer === 'holdlost' || answer === 'holdtaken') await new Promise<void>((go) => { mockServer.hold.push(go); });
  if (answer === 'holdlost') throw mockFail();
  if (typeof answer === 'object') throw mockFail(answer.status, answer.code);
  if (kind === 'link') {
    if (answer === 'unreadable') return { data: { nothing: true } };
    const key = `chat1/key-${mockServer.keys.size + 1}`;
    mockServer.keys.set(key, { asked: mockServer.now(), up: false, used: false });
    return { data: { upload_url: `https://store.example.org/${key}?token=t`, key, expires_at: new Date(Date.now() + 10 * MIN + mockServer.clockOff).toISOString() } };
  }
  if (body.photos?.some((p) => Math.max(p.width, p.height) > 10_000)) throw mockFail(400); // ChatPhotoDto
  let row = mockServer.rows.find((r) => r.client_message_id === body.client_message_id);
  if (!row) {
    const keys = (body.photos ?? []).map((p) => mockServer.keys.get(p.key));
    if (keys.some((k) => !k || mockServer.now() - k.asked > 10 * MIN)) throw mockFail(422, 'messaging.photo.key_invalid');
    if (keys.some((k) => !k?.up)) throw mockFail(422, 'messaging.photo.missing');
    if (keys.some((k) => k?.used)) throw mockFail(422, 'messaging.photo.key_used');
    keys.forEach((k) => { if (k) k.used = true; });
    row = { ...body, id: `srv-${mockServer.rows.length + 1}`, sender };
    mockServer.rows.push(row);
  }
  if (answer === 'lost' || answer === 'holdtaken') throw mockFail();
  const card = mockServer.shows && body.photos ? { card_type: 'photo', ref_id: null, snapshot: { photos: body.photos.map(({ width, height }, i) => ({ url: `https://read.example.org/${i}`, width, height })), expires_at: '2026-12-25T08:15:00.000Z', words: !!body.body } } : null;
  return { data: { id: row.id, coach_id: 'coach-1', client_id: row.sender, sender_id: row.sender, body: row.body ?? 'Photo', created_at: '2026-12-25T08:00:00.000Z', client_message_id: row.client_message_id, card } };
}

jest.mock('../api', () => ({ __esModule: true, default: { post: (u: string, b: Body, c: { timeout: number }) => mockPost(u, b, c) }, usersApi: { updatePushToken: async () => ({ data: {} }) }, profileApi: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => { if (mockPhone.unreadable) throw new Error('storage'); return mockPhone.saved.get(k) ?? null; },
    setItem: async (k: string, v: string) => { if (mockPhone.noWrite) throw new Error('disk full'); mockPhone.saved.set(k, v); mockPhone.written.push(v); },
    removeItem: async (k: string) => { mockPhone.saved.delete(k); },
    removeMany: async (ks: string[]) => { ks.forEach((k) => mockPhone.saved.delete(k)); },
    getAllKeys: async () => [...mockPhone.saved.keys()],
  },
}));
jest.mock('expo-file-system/legacy', () => ({
  get documentDirectory() { return mockPhone.home(); },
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
}));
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
  line?.releaseOutbox(); // the closed app does nothing more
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

const loud = ['log', 'info', 'warn', 'error', 'debug'] as const;
const real = loud.map((how) => console[how]);
beforeEach(() => {
  jest.useFakeTimers();
  loud.forEach((how) => { console[how] = (...a: unknown[]) => { mockPhone.said.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : JSON.stringify(x))).join(' ')); }; });
  Object.assign(mockPhone, { saved: new Map(), written: [], unreadable: false, noWrite: false, said: [], files: new Map(), dirs: new Set(), full: false, uid: A, state: 'active', cancelled: 0, crashed: false });
  Object.assign(mockServer, { out: [], posts: [], puts: [], says: { link: [], put: [], send: [] }, always: {}, keys: new Map(), rows: [], hold: [], clockOff: 0, shows: false, jumped: 0 });
  openApp();
});
afterEach(() => {
  loud.forEach((how, i) => { console[how] = real[i]; });
  expect(mockPhone.said.filter((v) => /chat1\/|store\.example|chat-photos|token=/.test(v))).toEqual([]);
  // Whatever happened: no link, no key and no path was ever saved or told to the listeners.
  expect([...mockPhone.written, JSON.stringify(events)].filter((v) => /https?:|chat1|file:|Documents/.test(v))).toEqual([]);
  expect(mockPhone.crashed).toBe(false);
  jest.useRealTimers();
});

/** A small dice with a seed, so a failing row can be played again. */
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const B = 'client-B';
type Fate = { who: string; n: number; removed?: boolean; wiped?: boolean; at: number };
const ANSWERS: Record<Kind, Answer[]> = {
  link: ['lost' as Answer, 'silent', 'hold', { status: 503, code: 'messaging.photo.storage_unavailable' }, { status: 429 }, 'unreadable', { status: 403, code: 'messaging.blocked' }],
  put: ['lost', 'silent', 'hold', { status: 500 }, { status: 400 }],
  send: ['lost', 'silent', 'hold', 'holdlost', 'holdtaken', { status: 500 }, { status: 503, code: 'messaging.photo.storage_unavailable' }, { status: 429 }, { status: 422, code: 'messaging.photo.key_used' }, { status: 422, code: 'messaging.photo.missing' }, { status: 422, code: 'messaging.photo.key_invalid' }],
};

async function play(seed: number, steps: number): Promise<string[]> {
  const roll = dice(seed);
  const one = <T,>(list: T[]): T => list[Math.floor(roll() * list.length)];
  const did: string[] = [];
  const bad: string[] = [];
  const fates = new Map<string, Fate>();
  let now = A;
  let n = 0;
  const settle = async () => { for (let i = 0; i < 4; i += 1) await wait(); };
  const signIn = (uid: string) => { mockPhone.uid = uid; now = uid; if (mockPhone.state === 'active') void line.drainOutbox(uid); };
  const reopen = async () => { const go = mockServer.hold; mockServer.hold = []; openApp(); if (roll() < 0.5) { go.forEach((g) => g()); await wait(); } mockPhone.state = 'active'; void line.drainOutbox(now); };
  for (let s = 0; s < steps; s += 1) {
    const r = roll();
    if (r < 0.2) {
      n += 1;
      const body = `${now === A ? 'A' : 'B'}#${n}`;
      const many = 1 + Math.floor(roll() * 3);
      const picked = await Promise.all(Array.from({ length: many }, (_, i) => { mockPhone.files.set(`picked-${i}`, 100 + i); return photos.keep(now, `picked-${i}`, 100 + i, 200); }));
      fates.set(body, { who: now, n: many, at: n });
      did.push(`photos ${body} x${many}`);
      void line.sendPhotosViaOutbox(now, { body, photos: picked, replyToId: null });
    } else if (r < 0.3) {
      n += 1;
      const body = `${now === A ? 'A' : 'B'}#${n}`;
      fates.set(body, { who: now, n: 0, at: n });
      did.push(`text ${body}`);
      void line.sendViaOutbox(now, body, null);
    } else if (r < 0.5) {
      const kind = one(['link', 'put', 'send'] as Kind[]);
      const answer = one(ANSWERS[kind]);
      did.push(`${kind} will say ${JSON.stringify(answer)}`);
      mockServer.says[kind].push(...(roll() < 0.3 ? (['ok', answer] as Answer[]) : [answer]));
    } else if (r < 0.56) { did.push('tap'); void line.drainOutbox(now, true); }
    else if (r < 0.64) {
      const to = mockPhone.state === 'active' ? 'background' : 'active';
      did.push(to);
      mockPhone.state = to;
      [...mockPhone.heard].forEach((fn) => fn(to));
      if (to === 'active') void line.drainOutbox(now);
    } else if (r < 0.7) { did.push('closed and opened'); await reopen(); }
    else if (r < 0.76) { did.push('answers come'); const go = mockServer.hold; mockServer.hold = []; go.forEach((g) => g()); }
    else if (r < 0.82) {
      const item = one(line.readOutbox(now));
      if (item && line.removeFromOutbox(now, item.key)) { did.push(`remove ${item.body}`); fates.get(item.body)!.removed = true; }
    } else if (r < 0.86) {
      did.push('thread read');
      line.settleOutbox(now, mockServer.rows.filter((x) => x.sender === now).map((x) => x.client_message_id));
    } else if (r < 0.9) {
      const min = one([-60, 60, -9, 9]);
      did.push(`clock ${min}`);
      jest.setSystemTime(Date.now() + min * MIN);
      mockServer.jumped += min * MIN;
    } else if (r < 0.96) {
      did.push(`other account${roll() < 0.5 ? ', let go first' : ''}`);
      if (did[did.length - 1].endsWith('first')) line.releaseOutbox();
      signIn(now === A ? B : A);
    } else {
      did.push(`sign-out of ${now}`);
      const auth = require('../authActions') as typeof import('../authActions');
      const out = auth.signOut(now);
      await wait(30_000);
      await out;
      fates.forEach((f) => { if (f.who === now) f.wiped = true; });
      if (kept(now) !== 0) bad.push(`files of ${now} after the sign-out: ${kept(now)}`);
      if (mockPhone.saved.has(`messages_thread_outbox_${now}`)) bad.push(`a saved line of ${now} after the sign-out`);
      signIn(roll() < 0.5 ? now : now === A ? B : A);
    }
    await wait(one([0, 0, 200, 4000, 20_000, 70_000]));
  }
  // Everything is well again: in front, a good signal, and each person looks once more and taps.
  mockServer.says = { link: [], put: [], send: [] };
  mockServer.hold.forEach((go) => go());
  mockServer.hold = [];
  mockPhone.state = 'active';
  await wait(2 * MIN);
  for (const uid of [A, B]) {
    openApp();
    now = uid;
    mockPhone.uid = uid;
    void line.drainOutbox(uid);
    await wait(MIN);
    for (let i = 0; i < 3; i += 1) { void line.drainOutbox(uid, true); await wait(MIN); }
    await settle();
    const left = line.readOutbox(uid);
    if (left.length) bad.push(`${uid} still has ${JSON.stringify(left.map((i) => [i.body, i.failed, i.refused]))}`);
    if (kept(uid)) bad.push(`${uid} still has ${kept(uid)} files`);
  }
  for (const [body, f] of fates) {
    const rows = mockServer.rows.filter((x) => x.body === body);
    if (rows.length > 1) bad.push(`${body} is on the server ${rows.length} times`);
    if (!rows.length && !f.removed && !f.wiped) bad.push(`${body} is lost`);
    if (rows.some((x) => x.sender !== f.who)) bad.push(`${body} was sent as ${rows[0].sender}`);
    if (rows.some((x) => (x.photos?.length ?? 0) !== f.n)) bad.push(`${body} came with ${rows[0].photos?.length} photos of ${f.n}`);
    if (rows.some((x) => new Set(x.photos?.map((p) => p.key)).size !== f.n)) bad.push(`${body} came with one photo twice`);
  }
  for (const uid of [A, B]) {
    const order = mockServer.rows.filter((x) => x.sender === uid).map((x) => fates.get(x.body!)!.at);
    if (order.some((x, i) => i > 0 && x < order[i - 1])) bad.push(`${uid} out of turn: ${order.join(' ')}`);
  }
  if (mockPhone.crashed) bad.push('an upload started from a file that is gone');
  mockPhone.crashed = false;
  return bad.length ? [`seed ${seed}`, ...bad, did.join(' | ')] : [];
}

it.each(Array.from({ length: 6 }, (_, i) => i))('LS: random days, bundle %i: nothing lost, nothing twice, nothing as someone else, nothing left', async (bundle) => {
  const found: string[][] = [];
  let sent = 0;
  for (let i = 0; i < 14; i += 1) {
    Object.assign(mockPhone, { saved: new Map(), written: mockPhone.written, unreadable: false, files: new Map(), dirs: new Set(), full: false, uid: A, state: 'active', cancelled: 0, crashed: false });
    Object.assign(mockServer, { out: [], posts: [], puts: [], says: { link: [], put: [], send: [] }, always: {}, keys: new Map(), rows: [], hold: [], clockOff: 0, shows: false, jumped: 0 });
    openApp();
    const bad = await play(500_000 + bundle * 1000 + i, 45);
    sent += mockServer.rows.length;
    if (bad.length) found.push(bad);
    await wait(2 * MIN);
  }
  events = [];
  expect({ found: found.slice(0, 4), howMany: found.length }).toEqual({ found: [], howMany: 0 });
  expect(sent).toBeGreaterThan(40); // the days were not empty
}, 240_000);
