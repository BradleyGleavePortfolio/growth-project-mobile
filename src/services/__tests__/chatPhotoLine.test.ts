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

describe('it goes, once and in turn', () => {
  it.each([1, 3])('%i photo(s) with words and a quote, between two texts', async (n) => {
    text('before');
    await write(n, 'form check', 'm1');
    text('after');
    await wait();
    expect(onServer()).toEqual([['before', 0], ['form check', n], ['after', 0]]);
    const send = mockServer.posts.find((p) => p.body.photos)!;
    expect(send).toEqual({
      url: '/messages', config: { timeout: 30_000, headers: { 'Idempotency-Key': send.body.client_message_id } },
      body: { body: 'form check', reply_to_id: 'm1', client_message_id: expect.any(String), photos: Array.from({ length: n }, (_, i) => ({ key: `chat1/key-${i + 1}`, width: 1200 + i, height: 1600 })) },
    });
    expect(mockServer.out).toEqual(['send before', ...Array(n).fill(['link', 'put']).flat(), 'send form check', 'send after']); // one after another
    expect(mockServer.posts[1]).toEqual({ url: '/messages/photos/upload-url', body: { mime: 'image/jpeg', size_bytes: 1000 }, config: { timeout: 15_000 } });
    expect(mockServer.puts[0]).toEqual({ url: 'https://store.example.org/chat1/key-1?token=t', name: expect.stringMatching(/\.jpg$/), options: { httpMethod: 'PUT', uploadType: 0, headers: { 'Content-Type': 'image/jpeg' } } });
    expect([items(), kept(), mockPhone.heard.size]).toEqual([[], 0, 0]);
  });

  it('the answer as the server gives it, with links to look at the photos, reaches the page whole, and none of it is saved', async () => {
    mockServer.shows = true;
    await write(2);
    await wait();
    const page = require('../../components/messaging/threadV2') as typeof import('../../components/messaging/threadV2');
    const [sent] = events as Array<{ row: Record<string, unknown> }>;
    expect(page.readThreadV2Fields(sent.row).photos).toEqual({ items: [0, 1].map((i) => ({ url: `https://read.example.org/${i}`, width: 1200 + i, height: 1600 })), expiresAt: '2026-12-25T08:15:00.000Z', words: true });
    events = []; // these links are the page's to show; what was saved is looked at after the test
  });

  it('without words the body is left out, and the line keeps the item (its body is empty)', async () => {
    mockServer.says.send = [{ status: 503 }];
    await write(1, '');
    await wait();
    openApp();
    await line.hydrateOutbox(A);
    expect(items()).toEqual([{ key: expect.any(String), body: '', replyToId: null, createdAt: expect.any(String), failed: true, photos: [{ name: expect.stringMatching(/^[^/]+\.jpg$/), width: 1200, height: 1600, size: 1000 }] }]);
    void line.drainOutbox(A, true);
    await wait();
    expect('body' in mockServer.rows[0]).toBe(false);
  });

  it('a slow server: the listeners hear which one is on its way, a second call sends nothing more, and once the message itself is out it cannot be taken away', async () => {
    mockServer.says.send = ['hold'];
    await write(1);
    await wait();
    const { key } = items()[0];
    expect([line.sendingKey(A), told[told.length - 1], line.sendingKey('client-B')]).toEqual([key, key, null]);
    expect([line.removeFromOutbox(A, key), items().length, kept()]).toEqual([false, 1, 1]);
    void line.drainOutbox(A);
    void line.drainOutbox(A, true);
    await wait(59_000);
    mockServer.hold[0]();
    await wait();
    expect(new Set(lists).size).toBe(lists.length); // a page draws a new list only
    expect([onServer(), told[told.length - 1], line.sendingKey(A), mockServer.out]).toEqual([[['form check', 1]], null, null, ['link', 'put', 'send form check']]);
  });

  it.each([1, 3])('the answer is lost and the app closed: opened again there is one message of %i photo(s)', async (n) => {
    mockServer.says.send = ['lost'];
    await write(n);
    await wait();
    mockPhone.install += 1; // an update moved the app's folder
    openApp();
    void line.drainOutbox(A, true);
    await wait();
    expect([onServer(), items(), kept(), new Set(mockServer.posts.filter((p) => p.body.photos).map((p) => p.body.client_message_id)).size]).toEqual([[['form check', n]], [], 0, 1]);
  });

  it.each(['link', 'put', 'send'] as Kind[])('the app closed in the middle of the %s: one message, in turn, after it opens', async (kind) => {
    mockServer.says[kind] = ['hold'];
    await write(3);
    text('after');
    await wait();
    openApp();
    void line.drainOutbox(A);
    await wait();
    if (kind === 'send') mockServer.hold[0](); // the closed app's request comes through after all
    await wait();
    expect([mockServer.rows.filter((r) => r.photos).length, mockServer.rows.length, items(), kept()]).toEqual([1, 2, [], 0]);
  });

  it('airplane mode: three messages of three photos, closed for a day, a clock an hour off: all go in order with the signal', async () => {
    signal(false);
    mockServer.clockOff = -60 * MIN;
    await write(3, 'one');
    await write(3, 'two');
    await write(3, 'three');
    await wait(MIN);
    expect([items().map((i) => i.failed), kept(), count('put')]).toEqual([[false, undefined, undefined], 9, 0]);
    openApp();
    await wait(24 * 60 * MIN);
    signal(true);
    void line.drainOutbox(A);
    await wait();
    expect([onServer(), items(), kept()]).toEqual([[['one', 3], ['two', 3], ['three', 3]], [], 0]);
  });
});

describe('it does not go', () => {
  it.each(['key_invalid', 'key_used', 'missing'])('%s: once more with new links in the same try, under the same key; a second time it waits for a tap', async (why) => {
    const no = { status: 422, code: `messaging.photo.${why}` };
    mockServer.says.send = [no];
    await write(3);
    await wait();
    expect([onServer(), count('put'), events.map((e) => e.type)]).toEqual([[['form check', 3]], 6, ['sent']]);
    mockServer.says.send = [no, no];
    await write(1, 'again');
    text('after');
    await wait();
    expect(items().map((i) => [i.body, !!i.failed, !!i.refused])).toEqual([['again', true, false], ['after', false, false]]);
    void line.drainOutbox(A, true);
    await wait();
    expect(onServer().slice(1)).toEqual([['again', 1], ['after', 0]]);
    expect(new Set(mockServer.posts.filter((p) => p.body.photos).map((p) => p.body.client_message_id)).size).toBe(2);
  });

  it.each([
    ['too_large', () => { mockServer.says.send = [{ status: 422, code: 'messaging.photo.too_large' }]; }],
    ['not_jpeg', () => { mockServer.says.send = [{ status: 422, code: 'messaging.photo.not_jpeg' }]; }],
    ['has_location', () => { mockServer.says.send = [{ status: 422, code: 'messaging.photo.has_location' }]; }],
    ['a file gone from the phone', () => { mockPhone.files.delete([...mockPhone.files.keys()].filter((k) => k.startsWith('chat-photos'))[1]); }],
    ['a file over 10 MB', () => { [...mockPhone.files.keys()].forEach((k) => mockPhone.files.set(k, 10_485_761)); }],
  ])('%s: refused, holds nothing, is never sent without the photo, and taken back leaves no file', async (why, make) => {
    signal(false);
    await write(3);
    text('after');
    make();
    await wait(MIN);
    signal(true);
    mockServer.out = [];
    void line.drainOutbox(A);
    await wait();
    expect([onServer(), items()]).toEqual([[['after', 0]], [expect.objectContaining({ body: 'form check', refused: true, failed: true })]]);
    if (why.includes('10 MB')) expect(mockServer.out).toEqual(['send after']); // nothing of it left the phone
    expect(line.takeBackRefused(A, items()[0].key)?.body).toBe('form check');
    await wait();
    expect([items(), kept()]).toEqual([[], 0]);
  });

  it.each(['width', 'height'])('a %s longer than the server takes: refused as a file over 10 MB is, before anything of it leaves the phone', async (side) => {
    const [photo] = await pick(1);
    void line.sendPhotosViaOutbox(A, { body: 'long', photos: [{ ...photo, [side]: 10_001 }], replyToId: null });
    text('after');
    await wait();
    expect([mockServer.out, items().map((i) => [i.body, i.refused])]).toEqual([['send after'], [['long', true]]]);
    expect(events[0]).toMatchObject({ type: 'stopped', error: { userMessage: "This photo can't be used. Choose another one." } });
  });

  it.each([
    ['send', { status: 503 }], ['send', { status: 503, code: 'messaging.photo.storage_unavailable' }], ['send', { status: 429 }], ['send', 'silent'], ['send', { status: 403, code: 'messaging.blocked' }],
    ['link', { status: 503, code: 'messaging.photo.storage_unavailable' }], ['link', { status: 429 }], ['link', 'silent'], ['link', { status: 403, code: 'messaging.blocked' }], ['link', { status: 409, code: 'NO_COACH_ASSIGNED' }], ['link', 'unreadable'],
    ['put', 'silent'], ['put', 'lost'], ['put', { status: 500 }], ['put', { status: 400 }],
  ] as Array<[Kind, Answer]>)('%s answers %j: as a text, it keeps its place and holds the next until a tap', async (kind, answer) => {
    // Without a coach nothing failed: the text's own call tries the line again.
    const noCoach = typeof answer === 'object' && answer.code === 'NO_COACH_ASSIGNED';
    mockServer.says[kind] = noCoach ? [answer, answer] : [answer];
    await write(2);
    text('after');
    await wait(MIN);
    expect([onServer(), items().map((i) => !!i.failed), events.map((e) => e.type), line.sendingKey(A)]).toEqual([[], [!noCoach, false], noCoach ? ['stopped', 'stopped'] : ['stopped'], null]);
    expect(mockPhone.cancelled).toBe(kind === 'put' && answer === 'silent' ? 1 : 0); // nothing goes on behind the line's back
    void line.drainOutbox(A, true);
    await wait();
    expect([onServer(), items(), kept()]).toEqual([[['form check', 2], ['after', 0]], [], 0]);
  });

  it('a second try uploads again only after eight minutes, or when the server says that its store did not answer', async () => {
    mockServer.says.send = ['silent', { status: 500 }, { status: 503, code: 'messaging.photo.storage_unavailable' }];
    await write(3);
    await wait(7 * MIN);
    void line.drainOutbox(A, true);
    await wait(1.5 * MIN);
    expect(count('put')).toBe(3);
    void line.drainOutbox(A, true);
    await wait();
    expect(count('put')).toBe(6);
    void line.drainOutbox(A, true);
    await wait();
    expect([count('put'), onServer()]).toEqual([9, [['form check', 3]]]);
  });

  it('the file goes while its link is asked for: no upload starts from it, and the next try refuses the message', async () => {
    mockServer.says.link = ['hold'];
    await write(1);
    await wait();
    mockPhone.files.clear();
    mockServer.hold[0]();
    await wait();
    expect([count('put'), items()[0].failed, items()[0].refused]).toEqual([0, true, undefined]);
    void line.drainOutbox(A, true);
    await wait();
    expect(items()[0].refused).toBe(true);
  });

  it('the quoted message was deleted: it goes at once without the quote, and no photo is uploaded twice', async () => {
    mockServer.says.send = [{ status: 409, code: 'messaging.reply_target_unavailable' }];
    await write(2, 'form check', 'm1');
    await wait();
    expect([onServer(), count('put'), 'reply_to_id' in mockServer.rows[0]]).toEqual([[['form check', 2]], 2, false]);
  });
});

describe('the app in the back, or the phone locked', () => {
  it.each(['lost', 'silent'] as Answer[])('the second upload breaks (%s): no failure, it goes by itself on return and the next text after it', async (how) => {
    mockServer.says.put = how === 'lost' ? ['ok', 'hold', 'lost'] : ['ok', 'hold']; // the text's own call tries once more in the back
    await write(3);
    text('after');
    await wait();
    goTo('background');
    if (how === 'lost') { photos.stopUploads(); await wait(); expect([line.sendingKey(A), items()[0].failed]).toEqual([null, false]); }
    await wait(30 * MIN); // the count of 60 s stands still
    goTo('active');
    await wait(MIN);
    expect([onServer(), events.map((e) => e.type), items(), kept()]).toEqual([[['form check', 3], ['after', 0]], ['sent', 'sent'], [], 0]);
  });

  it('an upload the phone finished in the back counts, however long the app was away', async () => {
    mockServer.says.put = ['ok', 'hold'];
    await write(2);
    await wait();
    goTo('background');
    await wait(5 * MIN);
    goTo('active');
    mockServer.hold[0]();
    await wait();
    expect([onServer(), count('put')]).toEqual([[['form check', 2]], 2]);
  });
});

describe('the send itself breaks while the app is in the back (CHAT-PHOTO-M, C1 of both reviews)', () => {
  const card = { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } as never;
  const writes: Array<[string, () => unknown, unknown[]]> = [['photos', () => write(2), ['form check', 2]], ['a text', () => text('one'), ['one', 0]], ['a card', () => line.sendCardViaOutbox(A, card, 'card-1'), ['-', 0]]];
  /** What was asked breaks: the answer that never comes, after its 30 s, or the one that is lost. */
  const breaks = async () => { mockServer.hold.splice(0).forEach((go) => go()); await wait(30_000); };
  const all = writes.flatMap(([what, put, row]) => (['silent', 'held, then lost'] as Answer[]).map((how) => [what, how, put, row] as const));

  it.each(all)('%s (%s), still in the back: no failure, nothing is said, and on return it goes by itself, once, with the text after it', async (_what, how, put, row) => {
    mockServer.says.send = [how, 'silent']; // the text's own call tries once more in the back
    void put();
    await wait();
    text('after');
    await wait();
    goTo('background');
    await breaks();
    await breaks();
    expect([line.sendingKey(A), items().map((i) => !!i.failed), events]).toEqual([null, [false, false], []]);
    goTo('active');
    await wait();
    expect([onServer(), events.map((e) => e.type), items(), kept(), mockPhone.heard.size]).toEqual([[row, ['after', 0]], ['sent', 'sent'], [], 0, 0]);
  });

  it.each(all)('%s (%s), just after the return: the same, without a tap', async (_what, how, put, row) => {
    mockServer.says.send = [how];
    void put();
    await wait();
    text('after');
    await wait();
    goTo('background');
    goTo('active');
    await breaks();
    expect([onServer(), events.map((e) => e.type), items()]).toEqual([[row, ['after', 0]], ['sent', 'sent'], []]);
  });

  it('only the try that was in the back is free: the next one, in front, waits for a tap as ever; so does an answer that says no', async () => {
    mockServer.says.send = ['silent', 'silent'];
    text('one');
    await wait();
    goTo('background');
    goTo('active');
    await breaks();
    await breaks();
    expect([items()[0].failed, events.map((e) => e.type), count('send')]).toEqual([true, ['stopped'], 2]);
    goTo('background');
    mockServer.says.send = [{ status: 503 }];
    void line.drainOutbox(A, true);
    await wait();
    expect([items()[0].failed, events.map((e) => e.type)]).toEqual([true, ['stopped', 'stopped']]);
  });
});

describe('another account, or none', () => {
  it.each([['link', 0], ['put', 0], ['put', 2], ['send', 0]] as Array<[Kind, number]>)('the account changes during the %s (%i before it): nothing more goes out, nothing is written, and the next person sends at once', async (kind, before) => {
    mockServer.says[kind] = [...Array<Answer>(before).fill('ok'), 'hold'];
    await write(3);
    text('after');
    await wait();
    const saved = mockPhone.saved.get(LINE);
    mockServer.out = [];
    if (kind !== 'link') line.releaseOutbox(); // without it: another account's page opens the line and nobody signed out
    mockPhone.uid = 'client-B';
    void line.sendViaOutbox('client-B', 'from B', null);
    expect(line.sendingKey('client-B')).toBeNull();
    await wait();
    if (kind !== 'put') mockServer.hold[0](); // an upload is stopped, a request may still be answered
    await wait();
    expect(mockServer.out).toEqual(['send from B']);
    expect([mockPhone.saved.get(LINE), kept()]).toEqual([saved, 3]);
    expect(mockPhone.saved.get('messages_thread_outbox_client-B')).toBe('[]');
  });

  it.each((['link', 'put', 'send'] as Kind[]).flatMap((kind) => [[kind, 'the line is let go (a sign-out begins)'], [kind, 'only the account changed']] as Array<[Kind, string]>))('during the last %s %s: nothing more goes out and nothing is written, also for the text that asked', async (kind, how) => {
    mockServer.says[kind] = kind === 'send' ? ['hold'] : ['ok', 'ok', 'hold'];
    await write(3);
    text('after');
    await wait();
    const saved = mockPhone.saved.get(LINE);
    mockServer.out = [];
    if (how.startsWith('the line')) line.releaseOutbox();
    else mockPhone.uid = 'client-B';
    mockServer.hold[0]();
    await wait(2 * MIN);
    expect([mockServer.out, mockPhone.saved.get(LINE), kept()]).toEqual([[], saved, 3]);
  });

  it.each(['put', 'send'] as Kind[])('sign-out in the middle of the %s: the words and the photos are named, one try of 4 s, then the line and the whole folder are gone', async (kind) => {
    mockServer.always = { [kind]: 'hold' };
    await write(3);
    await photos.keep(A, 'picked-0', 1, 1); // one more in the tray
    mockPhone.dirs.add('chat-photos/client-B/');
    mockPhone.files.set('chat-photos/client-B/b.jpg', 5);
    const auth = require('../authActions') as typeof import('../authActions');
    const said = auth.prepareSignOutConfirm(A);
    await wait(4000);
    await expect(said).resolves.toBe('1 message and 3 photos have not synced yet and will be removed from this phone.');
    const out = auth.signOut(A);
    await wait(20_000);
    await out;
    mockServer.out = [];
    mockServer.hold.forEach((go) => go());
    await wait(MIN);
    expect([mockPhone.saved.has(LINE), kept(), mockPhone.dirs.has(`chat-photos/${A}/`), kept('client-B'), mockServer.out]).toEqual([false, 0, false, 1, []]);
  });
});

describe('the sign-out question with no signal', () => {
  it.each([
    ['one photo without words', [1, ''], '1 photo has'],
    ['three with words', [3, 'form check'], '1 message and 3 photos have'],
  ] as Array<[string, [number, string], string]>)('%s: named as what they are, after one try', async (_what, [n, words], named) => {
    mockServer.always = { link: { status: 503 } };
    await write(n, words);
    await wait();
    mockServer.out = [];
    const auth = require('../authActions') as typeof import('../authActions');
    const said = auth.prepareSignOutConfirm(A);
    await wait(4000);
    await expect(said).resolves.toBe(`${named} not synced yet and will be removed from this phone.`);
    expect([mockServer.out, items().length]).toEqual([['link'], 1]);
  });
  it.each([
    ['nothing', 0, [0, ''], null],
    ['an own workout alone', 1, [0, ''], '1 workout has'],
    ['an own workout and a photo', 1, [1, ''], '1 workout and 1 photo have'],
    ['an own workout and a text', 1, [0, 'form check'], '1 workout and 1 message have'],
    ['two workouts, a text and three photos', 2, [3, 'form check'], '2 workouts, 1 message and 3 photos have'],
  ] as Array<[string, number, [number, string], string | null]>)('beside a workout that is not saved: %s; all of it stays until the yes, and then all of it goes', async (_what, workouts, [n, words], named) => {
    const own = { page: 'do', w: { key: `${A}:1`, rounds: [{ name: 'Pull Up', reps: 8 }] } };
    const workoutKeys = [`own_workout:${A}`, `active_workout_session:${A}`].slice(0, workouts);
    workoutKeys.forEach((key) => mockPhone.saved.set(key, JSON.stringify(own)));
    mockServer.always = { link: { status: 503 }, send: { status: 503 } };
    if (n > 0) await write(n, words); else if (words) text(words);
    await wait();
    const auth = require('../authActions') as typeof import('../authActions');
    const said = auth.prepareSignOutConfirm(A);
    await wait(4000);
    await expect(said).resolves.toBe(named ? `${named} not synced yet and will be removed from this phone.` : 'Are you sure you want to sign out?');
    const here = () => [workoutKeys.filter((key) => mockPhone.saved.has(key)).length, mockPhone.saved.has(LINE), kept()];
    expect(here()).toEqual([workouts, n > 0 || words !== '', n]);
    const out = auth.signOut(A);
    await wait(20_000);
    await out;
    expect(here()).toEqual([0, false, 0]);
  });
});

describe('LS, the join: own workout beside the line', () => {
  const own = JSON.stringify({ page: 'do', w: { key: `${A}:1`, rounds: [{ name: 'Pull Up', reps: 8 }] } });
  it('with a signal the photos go in the one try, once; only the workout is named, and a no keeps it', async () => {
    mockPhone.saved.set(`own_workout:${A}`, own);
    mockServer.says.link = [{ status: 503 }];
    await write(2);
    await wait();
    const auth = require('../authActions') as typeof import('../authActions');
    const said = auth.prepareSignOutConfirm(A);
    await wait(4000);
    await expect(said).resolves.toBe('1 workout has not synced yet and will be removed from this phone.');
    expect([onServer(), mockPhone.saved.get(`own_workout:${A}`), kept()]).toEqual([[['form check', 2]], own, 0]);
  });
  it('a no, then a signal: everything that was named still goes, once, and the workout is still there', async () => {
    mockPhone.saved.set(`own_workout:${A}`, own);
    mockServer.always = { link: { status: 503 }, send: { status: 503 } };
    await write(3);
    await wait();
    const auth = require('../authActions') as typeof import('../authActions');
    const said = auth.prepareSignOutConfirm(A);
    await wait(4000);
    await expect(said).resolves.toBe('1 workout, 1 message and 3 photos have not synced yet and will be removed from this phone.');
    mockServer.always = {};
    void line.drainOutbox(A, true);
    await wait(MIN);
    expect([onServer(), mockPhone.saved.get(`own_workout:${A}`)]).toEqual([[['form check', 3]], own]);
  });
  it('a workout begun while the try runs is named too; the box of the name page names the same', async () => {
    mockServer.always = { link: 'hold' };
    await write(1, '');
    await wait();
    const auth = require('../authActions') as typeof import('../authActions');
    const said = auth.prepareSignOutConfirm(A);
    await wait(1000);
    mockPhone.saved.set(`own_workout:${A}`, own);
    await wait(4000);
    const named = '1 workout and 1 photo have not synced yet and will be removed from this phone.';
    await expect(said).resolves.toBe(named);
    const quick = auth.prepareSignOutConfirmOnPhone('nothing');
    await wait(1000);
    await expect(quick).resolves.toBe(named);
  });
  it.each(['{broken', 'null', '[]', '{"page":"do","w":{}}', JSON.stringify({ page: 'pick', w: { rounds: [] } }), JSON.stringify({ page: 'end', saved: true, w: { rounds: [{}] } })])('a draft with nothing to lose (%s) hides no photo, and goes too', async (draft) => {
    mockPhone.saved.set(`own_workout:${A}`, draft);
    mockServer.always = { link: { status: 503 } };
    await write(1, '');
    await wait();
    const auth = require('../authActions') as typeof import('../authActions');
    const said = auth.prepareSignOutConfirm(A);
    await wait(4000);
    await expect(said).resolves.toBe('1 photo has not synced yet and will be removed from this phone.');
    const out = auth.signOut(A);
    await wait(20_000);
    await out;
    expect([mockPhone.saved.has(`own_workout:${A}`), mockPhone.saved.has(LINE), kept()]).toEqual([false, false, 0]);
  });
});

describe('nothing stays behind', () => {
  it('a full phone, and a sign-out while a photo is being kept: a plain error, no file, and no path in the words', async () => {
    mockPhone.full = true;
    await expect(pick(1)).rejects.toThrow(/^chat photo not kept$/);
    expect(kept()).toBe(0);
    mockPhone.full = false;
    await expect(pick(1, 0)).rejects.toThrow(/^chat photo not kept$/); // nothing came over
    const late = pick(1);
    while (!kept()) await Promise.resolve();
    void photos.wipe(A);
    await expect(late).rejects.toThrow(/^chat photo not kept$/);
    expect(kept()).toBe(0);
  });

  it('opening the app deletes the files no message and no tray names, and no other', async () => {
    signal(false);
    await write(2);
    await wait(MIN);
    openApp();
    mockPhone.files.set(`chat-photos/${A}/left.jpg`, 7);
    mockPhone.files.set('chat-photos/client-B/b.jpg', 7);
    const [tray] = await pick(1);
    await line.hydrateOutbox(A);
    await wait();
    expect([kept(), kept('client-B'), mockPhone.files.has(`chat-photos/${A}/${tray.name}`)]).toEqual([3, 1, true]);
    photos.drop(A, [tray.name]); // held: it goes when the tray lets go
    expect(kept()).toBe(3);
    photos.letGo(A, [tray.name]);
    await wait();
    expect(kept()).toBe(2);
  });

  it('a saved line that cannot be read deletes nothing, and a missing folder stops nothing', async () => {
    signal(false);
    await write(2);
    await wait(MIN);
    openApp();
    mockPhone.unreadable = true;
    await line.hydrateOutbox(A);
    await wait();
    expect(kept()).toBe(2);
    openApp();
    mockPhone.unreadable = false;
    signal(true);
    mockPhone.files.clear();
    mockPhone.dirs.clear();
    text('still goes');
    await wait();
    expect([onServer(), items()[0].refused]).toEqual([[['still goes', 0]], true]);
  });

  it.each(['draws the message', 'hears of the send'])('a page that shows the photo holds it when it %s, and lets go with one call', async (when) => {
    const picked = await pick(2);
    const names = picked.map((p) => p.name);
    line.subscribeOutbox((list, e) => { if (when === 'draws the message' ? list.length : e?.type === 'sent') photos.hold(A, names); });
    void line.sendPhotosViaOutbox(A, { body: '', photos: picked, replyToId: null });
    await wait();
    expect([items(), kept(), photos.uri(A, names[0])]).toEqual([[], 2, `${mockPhone.home()}chat-photos/${A}/${names[0]}`]);
    photos.letGo(A, names);
    await wait();
    expect(kept()).toBe(0);
  });

  it('taken away while it waits or failed: it leaves with its files and the texts behind it go; found on the server: the same', async () => {
    mockServer.says.send = [{ status: 500 }];
    await write(2);
    text('after');
    await wait();
    expect([line.removeFromOutbox(A, items()[0].key), line.removeFromOutbox(A, 'no such')]).toEqual([true, false]);
    await wait();
    expect([onServer(), items(), kept()]).toEqual([[['after', 0]], [], 0]);
    mockServer.says.send = ['lost'];
    await write(3, 'two');
    await wait();
    line.settleOutbox(A, ['from another phone', items()[0].key]);
    await wait();
    expect([onServer().length, items(), kept()]).toEqual([2, [], 0]);
  });

  it.each([['photos', () => write(2)], ['a text', async () => text('one')]] as Array<[string, () => Promise<unknown>]>)('the answer to %s was lost and a read of the chat finds it: the text behind it goes at once', async (_what, put) => {
    mockServer.says.send = ['lost'];
    await put();
    text('after');
    await wait();
    expect([onServer().length, items().map((i) => !!i.failed)]).toEqual([1, [true, false]]);
    line.settleOutbox(A, [items()[0].key]);
    await wait();
    expect([onServer()[1], items(), kept()]).toEqual([['after', 0], [], 0]);
  });

  it('a read of the chat that finds nothing sends nothing, and one that ends late, for the account before, leaves this line alone', async () => {
    mockServer.says.send = [{ status: 500 }];
    await write(2);
    await wait();
    line.settleOutbox(A, ['from another phone', null]);
    line.settleOutbox('client-B', ['from another phone']);
    await wait();
    expect([items().map((i) => i.failed), kept(), count('send')]).toEqual([[true], 2, 1]);
  });

  it('the line is let go while its folder is still being read: no photo it names is taken for a left one', async () => {
    signal(false);
    await write(2);
    await wait(MIN);
    openApp();
    const phone = jest.requireMock('expo-file-system/legacy') as { readDirectoryAsync: (d: string) => Promise<string[]> };
    const read = phone.readDirectoryAsync;
    let slow: () => void = () => undefined;
    phone.readDirectoryAsync = async (d) => { await new Promise<void>((go) => { slow = go; }); return read(d); };
    await line.hydrateOutbox(A);
    line.releaseOutbox(); // a sign-out begins
    slow();
    await wait();
    expect(kept()).toBe(2);
    phone.readDirectoryAsync = read;
    signal(true);
    void line.drainOutbox(A); // and was called off
    await wait();
    expect([onServer(), kept()]).toEqual([[['form check', 2]], 0]);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['somebody stops it', async () => photos.stopUploads()], ['its 60 s are over', () => wait(MIN)],
  ])('%s while its link is still asked for: not a byte goes out when the link comes, and the next try works', async (_why, stop) => {
    const [photo] = await pick(1);
    mockServer.says.link = ['hold'];
    const ended = expect(photos.upload({ role: 'coach', clientId: 'c1' }, A, photo)).rejects.toMatchObject({ kind: 'network' });
    await wait();
    await stop();
    mockServer.hold[0]();
    await wait();
    await ended;
    expect([count('put'), mockPhone.heard.size]).toEqual([0, 0]);
    await expect(photos.upload({ role: 'coach', clientId: 'c1' }, A, photo)).resolves.toMatchObject({ key: 'chat1/key-2' });
    photos.letGo(A, [photo.name]);
  });

  it.each(['link', 'put'] as Kind[])('taken away while only its photos go up (%s): nobody gets it, its files go, and the next text goes at once', async (kind) => {
    mockServer.says[kind] = ['hold'];
    await write(2);
    text('after');
    await wait();
    const { key } = items()[0];
    expect([line.sendingKey(A), line.removeFromOutbox(A, key), line.removeFromOutbox(A, key), items().map((i) => i.body)]).toEqual([key, true, false, ['after']]);
    if (kind === 'link') mockServer.hold[0](); // an upload that has begun is stopped: nothing waits for its end
    await wait();
    expect([onServer(), count('put'), mockPhone.cancelled]).toEqual([[['after', 0]], ...(kind === 'put' ? [1, 1] : [0, 0])]);
    expect([events.map((e) => e.type), items(), kept(), line.sendingKey(A)]).toEqual([['sent'], [], 0, null]);
  });

  it('found on the server while its photos go up again: the upload ends there, nobody hears of a failure, and the next text goes', async () => {
    mockServer.says.link = ['hold'];
    const picked = await write(2);
    text('after');
    await wait();
    photos.hold(A, picked.map((p) => p.name)); // the page still shows them
    line.settleOutbox(A, [items()[0].key]);
    mockServer.hold[0]();
    await wait();
    expect([mockServer.out, events.map((e) => e.type), items(), kept()]).toEqual([['link', 'send after'], ['sent'], [], 2]);
  });
});

it('a line saved before photos reads as it did, and its texts and cards go', async () => {
  const card = { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' };
  mockPhone.saved.set(LINE, JSON.stringify([{ key: 'k1', body: 'old', replyToId: null, createdAt: 't' }, { key: 'k2', body: '', card, replyToId: null, createdAt: 't' }]));
  void line.drainOutbox(A);
  await wait();
  expect(mockServer.posts.map((p) => [p.body, p.config.timeout])).toEqual([[{ body: 'old', client_message_id: 'k1' }, 15_000], [{ card: { type: 'share', snapshot: card }, client_message_id: 'k2' }, 15_000]]);
  expect(items()).toEqual([]);
});

it("the coach's page uploads with the same call, by the client's own route", async () => {
  mockPhone.uid = 'coach-1';
  mockPhone.files.set('picked-0', 9);
  const photo = await photos.keep('coach-1', 'picked-0', 30, 40);
  await expect(photos.upload({ role: 'coach', clientId: 'c 1' }, 'coach-1', photo)).resolves.toEqual({ key: 'chat1/key-1', width: 30, height: 40 });
  expect(mockServer.posts[0].url).toBe('/coach/clients/c%201/messages/photos/upload-url');
  await expect(photos.upload({ role: 'coach', clientId: 'c2' }, 'coach-1', photo)).resolves.toMatchObject({ key: 'chat1/key-2' }); // another chat, another key
  mockServer.says.put = ['hold'];
  const going = photos.upload({ role: 'coach', clientId: 'c3' }, 'coach-1', photo);
  const ended = expect(going).rejects.toMatchObject({ kind: 'network' });
  await wait();
  await photos.wipe('coach-1'); // the coach signs out
  await ended;
  expect(mockPhone.cancelled).toBe(1);
});
