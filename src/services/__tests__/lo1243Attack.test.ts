/**
 * CHAT-PHOTO-LINE-M: one to three photos in the client's line of unsent messages. The line, the files' service, the api
 * module and the sign-out are the real ones; the phone (its storage, its folder, its state) and the server are pretend
 * ones that keep what they were given, so an app that is closed and opened again finds the same phone and server.
 */
import type * as LineModule from '../messageOutbox';
import type * as PhotosModule from '../chatPhotos';

type Answer = 'ok' | 'silent' | 'lost' | 'hold' | 'unreadable' | { status: number; code?: string };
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
const mockFail = (status?: number, code?: string) =>
  Object.assign(new Error('request failed'), { isAxiosError: true, ...(status ? { response: { status, data: code ? { error: 'invalid_image', code } : {} } } : {}) });
async function mockPost(url: string, body: Body, config: { timeout: number }) {
  const kind = url.endsWith('/photos/upload-url') ? 'link' : 'send';
  mockServer.out.push(kind === 'link' ? 'link' : `send ${body.body ?? '-'}`);
  mockServer.posts.push({ url, body, config });
  const answer = mockServer.next(kind);
  if (answer === 'silent') await new Promise((_, no) => { setTimeout(() => no(mockFail()), config.timeout); });
  if (answer === 'hold') await new Promise<void>((go) => { mockServer.hold.push(go); });
  if (typeof answer === 'object') {
    if (kind === 'send' && answer.code === 'messaging.photo.storage_unavailable') (body.photos ?? []).forEach((p) => { const k = mockServer.keys.get(p.key); if (k) k.used = true; });
    throw mockFail(answer.status, answer.code);
  }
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
  if (answer === 'lost') throw mockFail();
  const card = mockServer.shows && body.photos ? { card_type: 'photo', ref_id: null, snapshot: { photos: body.photos.map(({ width, height }, i) => ({ url: `https://read.example.org/${i}`, width, height })), expires_at: '2026-12-25T08:15:00.000Z', words: !!body.body } } : null;
  return { data: { id: row.id, coach_id: 'coach-1', client_id: row.sender, sender_id: row.sender, body: row.body ?? 'Photo', created_at: '2026-12-25T08:00:00.000Z', client_message_id: row.client_message_id, card } };
}

jest.mock('../api', () => ({ __esModule: true, default: { post: (u: string, b: Body, c: { timeout: number }) => mockPost(u, b, c) }, usersApi: { updatePushToken: async () => ({ data: {} }) }, profileApi: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => { if (mockPhone.unreadable) throw new Error('storage'); return mockPhone.saved.get(k) ?? null; },
    setItem: async (k: string, v: string) => { mockPhone.saved.set(k, v); mockPhone.written.push(v); },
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

/** Which file each photo of a message on the server came from, in order. */
const fileOf = (key: string) => mockServer.puts.filter((p) => p.url.includes(`${key}?`)).map((p) => p.name).pop();

describe('LO: the client of the lens', () => {
  it('LO-1 a gym without signal: three photos and words, a text after; the phone locked in the second upload; opened the next morning', async () => {
    signal(false);
    const names = (await write(3, 'squat')).map((p) => p.name);
    text('did you see it');
    await wait(5 * MIN);
    signal(true);
    mockServer.says.put = ['ok', 'hold'];
    void line.drainOutbox(A);
    await wait();
    goTo('background');
    await wait(3 * MIN);
    openApp(); // the phone closed the app over night
    mockPhone.state = 'active';
    await wait(9 * 60 * MIN);
    void line.drainOutbox(A);
    await wait();
    expect(onServer()).toEqual([['squat', 3], ['did you see it', 0]]);
    expect(mockServer.rows[0].photos!.map((p) => fileOf(p.key))).toEqual(names);
    expect([items(), kept()]).toEqual([[], 0]);
  });

  it('LO-2 the first photo went up, the second hung in the back for half an hour: its old key is not the end of it', async () => {
    mockServer.says.put = ['ok', 'hold'];
    const names = (await write(3, 'long')).map((p) => p.name);
    text('after');
    await wait();
    goTo('background');
    await wait(30 * MIN);
    goTo('active');
    mockServer.hold[0]();
    await wait(MIN);
    expect([onServer(), items(), kept()]).toEqual([[['long', 3], ['after', 0]], [], 0]);
    expect(mockServer.rows[0].photos!.map((p) => fileOf(p.key))).toEqual(names);
  });

  it.each(['link', 'put'] as Kind[])('LO-3 locked during the %s, the answer lost there: it goes by itself on return', async (kind) => {
    mockServer.says[kind] = ['silent'];
    await write(1, 'locked');
    text('after');
    await wait();
    goTo('background');
    await wait(20 * MIN);
    if (kind === 'put') photos.stopUploads();
    await wait();
    mockServer.says = { link: [], put: [], send: [] };
    goTo('active');
    await wait(MIN);
    expect([onServer(), items()]).toEqual([[['locked', 1], ['after', 0]], []]);
  });

  it.each(['silent', 'lost'] as Answer[])('LO-4 locked during the SEND of a photo message (%s): it goes by itself on return, no tap', async (how) => {
    mockServer.says.send = [how];
    await write(1, 'locked');
    text('after');
    // the send is out; the phone is locked before its answer
    if (how === 'silent') { await wait(); goTo('background'); await wait(MIN); goTo('active'); } else { goTo('background'); await wait(); goTo('active'); }
    await wait(MIN);
    expect([onServer(), items().map((i) => [i.body, !!i.failed])]).toEqual([[['locked', 1], ['after', 0]], []]);
  });

  it('LO-5 found on the server by a read of the chat after a lost answer: the text behind it goes without a tap', async () => {
    mockServer.says.send = ['lost'];
    await write(1, 'photo');
    text('after');
    await wait();
    line.settleOutbox(A, [items()[0].key]);
    await wait(MIN);
    expect([onServer(), items().length]).toEqual([[['photo', 1], ['after', 0]], 0]);
  });

  it('LO-6 the coach asks to sign out and stays: an upload that was on its way is not broken by the question', async () => {
    mockPhone.uid = 'coach-1';
    mockPhone.files.set('picked-0', 9);
    const photo = await photos.keep('coach-1', 'picked-0', 30, 40);
    mockServer.says.put = ['hold'];
    let end = 'going';
    photos.upload({ role: 'coach', clientId: 'c1' }, 'coach-1', photo).then(() => { end = 'up'; }, () => { end = 'broken'; });
    await wait();
    const auth = require('../authActions') as typeof import('../authActions');
    await auth.prepareSignOutConfirm('coach-1');
    await wait();
    mockServer.hold[0]?.();
    await wait();
    expect(end).toBe('up');
  });

  it('LO-7 stopped while its link is asked for: no upload starts afterwards', async () => {
    mockPhone.uid = 'coach-1';
    mockPhone.files.set('picked-0', 9);
    const photo = await photos.keep('coach-1', 'picked-0', 30, 40);
    mockServer.says.link = ['hold'];
    const going = photos.upload({ role: 'coach', clientId: 'c1' }, 'coach-1', photo).catch(() => null);
    await wait();
    photos.stopUploads();
    mockServer.hold[0]();
    await wait();
    await going;
    expect(count('put')).toBe(0);
  });

  it('LO-8 the coach app closed with a photo in the tray: the next start of the coach leaves no file', async () => {
    mockPhone.uid = 'coach-1';
    mockPhone.files.set('picked-0', 9);
    await photos.keep('coach-1', 'picked-0', 30, 40);
    openApp();
    await photos.sweep('coach-1', () => false);
    await wait();
    expect(kept('coach-1')).toBe(0);
  });

  it('LO-9 the session ends by a refused renewal with a message waiting: line and folder are gone, the next account sees nothing', async () => {
    signal(false);
    await write(2, 'secret');
    await wait(MIN);
    const auth = require('../authActions') as typeof import('../authActions');
    const out = auth.signOut(undefined, { sessionFence: Object.freeze({}) as never });
    await wait(20_000);
    await out;
    signal(true);
    openApp();
    mockPhone.uid = 'client-B';
    void line.drainOutbox('client-B');
    await wait(MIN);
    mockPhone.uid = A;
    void line.drainOutbox(A);
    await wait(MIN);
    expect([onServer(), kept(), mockPhone.saved.has(LINE)]).toEqual([[], 0, false]);
  });

  it('LO-10 ten messages of three photos written in a day without signal: every one goes, in order, at the server limit of 30 links a minute', async () => {
    signal(false);
    for (let i = 0; i < 10; i += 1) await write(3, `m${i}`);
    await wait(MIN);
    signal(true);
    void line.drainOutbox(A);
    await wait(MIN);
    expect(onServer().map((r) => r[0])).toEqual(Array.from({ length: 10 }, (_, i) => `m${i}`));
    expect(count('link')).toBeLessThanOrEqual(31);
  });

  it('LO-11 airplane mode switched on in the middle of the upload, in front: it waits for the signal and not for a tap', async () => {
    mockServer.says.put = ['ok', 'silent'];
    await write(2, 'air');
    await wait();
    jest.requireMock('@react-native-community/netinfo').__setState({ isConnected: false, isInternetReachable: false });
    await wait(61_000);
    expect(items().map((i) => !!i.failed)).toEqual([false]);
    signal(true);
    void line.drainOutbox(A);
    await wait();
    expect([onServer(), count('put')]).toEqual([[['air', 2]], 3]); // the first is not uploaded twice
  });

  it('LO-12 deleted while it failed: the photo message is gone from the line and the storage, and a closed app does not bring it back', async () => {
    mockServer.says.send = [{ status: 500 }];
    await write(2, 'no');
    await wait();
    expect(line.removeFromOutbox(A, items()[0].key)).toBe(true);
    await wait();
    openApp();
    void line.drainOutbox(A);
    await wait(MIN);
    expect([onServer(), kept(), items()]).toEqual([[], 0, []]);
  });
});

/** Anything at any time, by a seed: at the end each message stands on the server once, whole, in the order written. */
describe('LO: anything at any time', () => {
  const run = async (seed: number) => {
    let s = seed * 7919 + 17;
    const rnd = (n: number) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return Math.floor((s / 0x7fffffff) * n) % n; };
    const written: Array<{ body: string; names: string[] }> = [];
    const taken = new Set<string>();
    const maybe: Record<Kind, Answer[]> = {
      link: ['ok', 'ok', 'silent', 'unreadable', { status: 503, code: 'messaging.photo.storage_unavailable' }, { status: 429 }, 'hold'],
      put: ['ok', 'ok', 'silent', 'lost', { status: 500 }, 'hold'],
      send: ['ok', 'ok', 'silent', 'lost', 'lost', { status: 503, code: 'messaging.photo.storage_unavailable' }, { status: 500 }, { status: 422, code: 'messaging.photo.key_invalid' }, 'hold'],
    };
    const log: string[] = [];
    for (let step = 0; step < 24; step += 1) {
      for (const k of ['link', 'put', 'send'] as Kind[]) if (mockServer.says[k].length < 3) mockServer.says[k].push(maybe[k][rnd(maybe[k].length)]);
      const what = rnd(12);
      log.push(String(what));
      if (what <= 2) { const body = `m${written.length}`; written.push({ body, names: (await write(1 + rnd(3), body)).map((p) => p.name) }); }
      else if (what === 3) { const body = `t${written.length}`; written.push({ body, names: [] }); text(body); }
      else if (what === 4) goTo('background');
      else if (what === 5) goTo('active');
      else if (what === 6) void line.drainOutbox(A, true);
      else if (what === 7) { mockServer.hold.splice(0).forEach((go) => go()); }
      else if (what === 8) { line.releaseOutbox(); /* a closed app does nothing more */ openApp(); mockPhone.state = 'active'; void line.drainOutbox(A); }
      else if (what === 9) { jest.requireMock('@react-native-community/netinfo').__setState({ isConnected: !!rnd(2), isInternetReachable: true }); }
      else if (what === 10) { line.settleOutbox(A, mockServer.rows.map((r) => r.client_message_id)); }
      else { const one = items()[rnd(items().length || 1)]; if (one && rnd(3) === 0 && line.removeFromOutbox(A, one.key)) taken.add(one.body); }
      await wait([0, 0, 500, 5000, 61_000, 9 * MIN][rnd(6)]);
    }
    // Then a good day: signal, the app in front, the server answers.
    jest.requireMock('@react-native-community/netinfo').__setState({ isConnected: true, isInternetReachable: true });
    mockServer.says = { link: [], put: [], send: [] };
    mockServer.hold.splice(0).forEach((go) => go());
    goTo('active');
    await wait(2 * MIN);
    mockServer.hold.splice(0).forEach((go) => go());
    void line.drainOutbox(A, true);
    await wait(2 * MIN);
    const there = mockServer.rows.map((r) => r.body!);
    const must = written.map((w) => w.body).filter((b) => !taken.has(b));
    const why = `seed ${seed} steps ${log.join(',')}`;
    expect([why, there.filter((b) => !taken.has(b))]).toEqual([why, must]);
    expect([why, new Set(there).size]).toEqual([why, there.length]);
    for (const row of mockServer.rows) expect([why, row.body, (row.photos ?? []).map((p) => fileOf(p.key))]).toEqual([why, row.body, written.find((w) => w.body === row.body)!.names]);
    expect([why, items(), kept()]).toEqual([why, [], 0]);
    expect([why, JSON.parse(mockPhone.saved.get(LINE) ?? '[]')]).toEqual([why, []]);
  };
  it.each(Array.from({ length: 12 }, (_, i) => i))('LO-F block %i of 25 seeds', async (block) => {
    for (let i = 0; i < 25; i += 1) {
      Object.assign(mockPhone, { saved: new Map(), written: [], files: new Map(), dirs: new Set(), uid: A, state: 'active', crashed: false });
      Object.assign(mockServer, { out: [], posts: [], puts: [], says: { link: [], put: [], send: [] }, always: {}, keys: new Map(), rows: [], hold: [] });
      line.releaseOutbox();
      jest.clearAllTimers();
      openApp();
      jest.requireMock('@react-native-community/netinfo').__setState({ isConnected: true, isInternetReachable: true });
      await run(block * 25 + i + 1);
      expect(mockPhone.written.filter((v) => /https?:|chat1|file:|Documents/.test(v))).toEqual([]);
      expect(mockPhone.crashed).toBe(false);
    }
  }, 60_000);
});
