/**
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


const card = { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } as never;
type Made = { label: string; n: number; deleted?: boolean; refused?: boolean };
const dice = (seed: number) => { let s = seed * 7919 + 13; return (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); }; };

describe('LO random days', () => {
  it.each(Array.from({ length: 160 }, (_x, i) => i + 1))('day %i', async (seed) => {
    const roll = dice(seed);
    const made: Made[] = [];
    const cards: string[] = [];
    let on = true;
    let badWords = 0;
    const steps: string[] = [];
    const reach = () => { mockServer.hold.splice(0).forEach((go) => go()); };
    const faults: Array<[Kind, Answer]> = [['send', 'lost'], ['send', 'silent'], ['send', 'hold'], ['send', 'held, then lost'], ['link', 'hold'], ['put', 'hold'], ['put', 'lost'], ['link', { status: 503 }], ['send', { status: 500 }], ['send', { status: 422, code: 'messaging.photo.key_invalid' }], ['send', { status: 429 }]];
    for (let step = 0; step < 45; step += 1) {
      const what = roll(16);
      steps.push(String(what));
      if (what <= 2) { const label = `t${made.length}`; made.push({ label, n: 0 }); text(label); }
      else if (what <= 5) { const n = 1 + roll(3); const label = `p${made.length}`; made.push({ label, n }); await write(n, label); }
      else if (what === 6) { const key = `card-${seed}-${cards.length}`; cards.push(key); void line.sendCardViaOutbox(A, card, key); }
      else if (what === 7) { on = !on; signal(on); if (on) void line.drainOutbox(A); }
      else if (what === 8) goTo('background');
      else if (what === 9) goTo('active');
      else if (what === 10) { const [kind, how] = faults[roll(faults.length)]; mockServer.says[kind].push(how); }
      else if (what === 11) reach();
      else if (what === 12) void line.drainOutbox(A, true);
      else if (what === 13) line.settleOutbox(A, mockServer.rows.map((r) => r.client_message_id));
      else if (what === 14) { const mine = items().filter((i) => i.photos); const it = mine[roll(mine.length || 1)]; if (it && line.removeFromOutbox(A, it.key)) made.find((m) => m.label === it.body)!.deleted = true; }
      else { line.releaseOutbox(); reach(); await wait(31_000); openApp(); await line.hydrateOutbox(A); if (mockPhone.state === 'active') void line.drainOutbox(A); }
      await wait([0, 5, 1000, 20_000, 70_000, 9 * MIN][roll(6)]);
      badWords += events.filter((e) => e.type === 'stopped' && (e.error.code === 'messaging.photo.paused')).length;
    }
    // The day ends: signal, the app in front, a tap on what failed, a read of the chat.
    mockServer.says = { link: [], put: [], send: [] };
    signal(true);
    goTo('active');
    for (let i = 0; i < 12 && items().length; i += 1) {
      reach();
      await wait(65_000);
      line.settleOutbox(A, mockServer.rows.map((r) => r.client_message_id));
      void line.drainOutbox(A, true);
      await wait(65_000);
    }
    const bodies = mockServer.rows.map((r) => r.body).filter((b): b is string => !!b);
    const missing = made.filter((m) => !m.deleted && !bodies.includes(m.label)).map((m) => m.label);
    const order = bodies.map((b) => Number(b.slice(1)));
    const wrongCount = mockServer.rows.filter((r) => r.body?.startsWith('p') && r.photos?.length !== made.find((m) => m.label === r.body)!.n).length;
    expect({ seed, missing, twice: bodies.length - new Set(bodies).size, inOrder: order.every((v, i) => i === 0 || order[i - 1] < v), cards: cards.filter((k) => mockServer.rows.filter((r) => r.client_message_id === k).length !== 1), wrongCount, line: items().length, kept: kept(), heard: mockPhone.heard.size, badWords })
      .toEqual({ seed, missing: [], twice: 0, inOrder: true, cards: [], wrongCount: 0, line: 0, kept: 0, heard: 0, badWords: 0 });
  });
});
