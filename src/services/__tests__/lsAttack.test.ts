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

const states = () => items().map((i) => [i.body, i.refused ? 'refused' : i.failed ? 'failed' : 'waits']);
const file = () => [...mockPhone.files.keys()].filter((k) => k.startsWith(`chat-photos/${A}/`));
const upTo = async (n: number) => { for (let i = 0; i < n; i += 1) await wait(); };

describe('LS: the app in the back', () => {
  // One photo, sent, the phone put away while it goes up. The upload ends in the back, the send after it breaks there.
  it.each(['in the back', 'just after the return'])('the upload is through, the send breaks %s: it goes by itself, and the text after it', async (when) => {
    mockServer.says.put = ['hold'];
    mockServer.says.send = ['holdlost'];
    await write(1);
    text('after');
    await wait();
    goTo('background');
    mockServer.hold[0]();
    await wait(5000);
    if (when === 'in the back') { mockServer.hold[1](); await wait(); goTo('active'); } else { goTo('active'); mockServer.hold[1](); }
    await wait(MIN);
    expect([onServer(), states()]).toEqual([[['form check', 1], ['after', 0]], []]);
  });

  it('the same with the request for the link: it goes by itself', async () => {
    mockServer.says.link = ['holdlost'];
    await write(1);
    text('after');
    await wait();
    goTo('background');
    mockServer.hold[0]();
    await wait(5000);
    goTo('active');
    await wait(MIN);
    expect([onServer(), states()]).toEqual([[['form check', 1], ['after', 0]], []]);
  });

  it('CONTROL a text whose send breaks in the back waits for a tap, as on main', async () => {
    mockServer.says.send = ['holdlost'];
    text('one');
    await wait();
    goTo('background');
    mockServer.hold[0]();
    await wait(5000);
    goTo('active');
    await wait(MIN);
    expect([onServer(), states()]).toEqual([[], [['one', 'failed']]]);
  });

  it('eleven minutes in the back between the second and the third photo: the first key ran out, still one message of three', async () => {
    mockServer.says.put = ['ok', 'ok', 'hold'];
    await write(3);
    await wait();
    goTo('background');
    await wait(11 * MIN);
    mockServer.hold[0]();
    await wait();
    goTo('active');
    await wait(MIN);
    expect([onServer(), states(), kept()]).toEqual([[['form check', 3]], [], 0]);
  });

  it('in and out of the app ten times while three photos go up: one message', async () => {
    mockServer.says.put = ['hold', 'hold', 'hold'];
    await write(3);
    for (let i = 0; i < 10; i += 1) {
      goTo(i % 2 ? 'active' : 'background');
      await wait(20_000);
      if (i % 3 === 2) mockServer.hold.shift()?.();
      await wait();
    }
    mockServer.hold.forEach((go) => go());
    await wait(2 * MIN);
    expect([onServer(), states(), kept()]).toEqual([[['form check', 3]], [], 0]);
  });
});

describe('LS: the clock', () => {
  it.each([['an hour forward', 60], ['an hour back', -60], ['a day back', -24 * 60]] as Array<[string, number]>)('%s between a failed send and the next tries: one message', async (_n, min) => {
    mockServer.says.send = [{ status: 500 }];
    await write(3);
    await wait();
    const jump = (m: number) => { jest.setSystemTime(Date.now() + m * MIN); mockServer.jumped += m * MIN; };
    jump(min);
    await wait(20 * MIN); // the keys ran out by the server's clock
    void line.drainOutbox(A, true);
    await wait();
    expect([onServer(), states(), kept()]).toEqual([[['form check', 3]], [], 0]);
  });
});

describe('LS: a phone with no room left', () => {
  it('the line cannot be written after the send: the next start asks again and hears of the one message', async () => {
    mockServer.says.send = ['hold'];
    await write(2);
    await wait();
    mockPhone.noWrite = true;
    mockServer.hold[0]();
    await wait();
    expect([onServer(), kept()]).toEqual([[['form check', 2]], 2]); // the saved line still names them
    mockPhone.noWrite = false;
    openApp();
    void line.drainOutbox(A);
    await wait();
    expect([onServer(), states(), kept()]).toEqual([[['form check', 2]], [], 0]);
  });
});

describe('LS: one set of photos handed over twice', () => {
  it('one message with the photos, no second one', async () => {
    const picked = await pick(2);
    void line.sendPhotosViaOutbox(A, { body: 'twice', photos: picked, replyToId: null });
    void line.sendPhotosViaOutbox(A, { body: 'twice', photos: picked, replyToId: null });
    await wait(MIN);
    expect(mockServer.rows.length).toBe(1);
  });
});

describe('LS: a stop that comes before the bytes', () => {
  it('stopped while the link is asked for, the account still the same: no upload starts after it', async () => {
    mockPhone.uid = 'coach-1';
    mockPhone.files.set('picked-0', 9);
    const photo = await photos.keep('coach-1', 'picked-0', 30, 40);
    mockPhone.cancelled = 0;
    mockServer.says = { link: ['hold'], put: ['hold'], send: [] };
    const ended = photos.upload({ role: 'coach', clientId: 'c1' }, 'coach-1', photo).catch((e) => e.kind);
    await wait();
    photos.stopUploads();
    mockServer.hold[0]();
    await wait();
    await expect(ended).resolves.toBe('network');
    expect({ put: count('put'), cancelled: mockPhone.cancelled }).toEqual({ put: 0, cancelled: 0 });
  });

  it('the link takes longer than the 60 s (the age step holds the request): no upload goes on that nobody waits for', async () => {
    mockPhone.cancelled = 0;
    mockServer.says = { link: ['hold'], put: ['hold'], send: [] };
    await write(1);
    await wait(70_000);
    mockServer.hold[0]();
    await wait();
    const goesOn = count('put') - mockPhone.cancelled - (line.sendingKey(A) ? 1 : 0);
    expect({ goesOn, line: states() }).toEqual({ goesOn: 0, line: expect.anything() });
  });
});

describe('LS: the coach', () => {
  it('the sign-out question counts what waits; a photo of the coach that goes up at that moment goes on', async () => {
    mockPhone.uid = 'coach-1';
    mockPhone.files.set('picked-0', 9);
    const photo = await photos.keep('coach-1', 'picked-0', 30, 40);
    mockServer.says.put = ['hold'];
    const ended = photos.upload({ role: 'coach', clientId: 'c1' }, 'coach-1', photo).catch((e) => e.kind);
    await wait();
    await line.outboxLength('coach-1');
    await wait();
    mockServer.hold[0]();
    await expect(ended).resolves.toEqual({ key: 'chat1/key-1', width: 30, height: 40 });
  });

  it('what a closed app left in the folder of a coach is gone after the next start', async () => {
    mockPhone.uid = 'coach-1';
    mockPhone.files.set('picked-0', 9);
    await photos.keep('coach-1', 'picked-0', 30, 40);
    openApp();
    await photos.sweep('coach-1', () => false); // the coach's page has to ask for it: nothing else does
    await wait();
    expect(kept('coach-1')).toBe(0);
  });
});

describe('LS: a share card behind photos', () => {
  const card = { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } as never;
  it('the sheet hears within the 15 s of a text that the card waits, while three photos go up slowly', async () => {
    mockServer.says.put = ['hold', 'hold', 'hold'];
    await write(3);
    await wait();
    let said = 'nothing yet';
    void line.sendCardViaOutbox(A, card, 'card-1').then((how) => { said = how; });
    for (let s = 0; s < 150; s += 50) { await wait(50_000); if (s === 0) expect({ after50s: said }).toEqual({ after50s: 'waiting' }); mockServer.hold.shift()?.(); await wait(); }
  });
});

describe('LS: sign-out and the next person', () => {
  it.each(['link', 'put', 'send'] as Kind[])('sign-out during the %s, the next person in at once and back: nothing of the first goes out as the second', async (kind) => {
    mockServer.says[kind] = [kind === 'send' ? 'holdtaken' : 'hold'];
    await write(3, 'of A');
    text('text of A');
    await wait();
    const auth = require('../authActions') as typeof import('../authActions');
    const out = auth.signOut(A);
    await wait(20_000);
    await out;
    mockPhone.uid = 'client-B';
    void line.sendViaOutbox('client-B', 'of B', null);
    await wait();
    mockServer.hold.forEach((go) => go());
    await wait(MIN);
    expect(mockServer.rows.filter((r) => r.sender === 'client-B').map((r) => r.body)).toEqual(['of B']);
    expect(mockServer.rows.filter((r) => /of A/.test(r.body ?? '')).every((r) => r.sender === A)).toBe(true);
    expect([kept(), mockPhone.saved.has(LINE), file()]).toEqual([0, false, []]);
    line.releaseOutbox();
    mockPhone.uid = A;
    void line.drainOutbox(A, true);
    await wait(MIN);
    expect([states(), mockServer.rows.filter((r) => r.body === 'of A').length <= 1]).toEqual([[], true]);
  });

  it('with a good signal the one try sends the photos too, and the question names nothing', async () => {
    mockServer.says.send = [{ status: 500 }];
    await write(3);
    await wait();
    expect(states()).toEqual([['form check', 'failed']]);
    const auth = require('../authActions') as typeof import('../authActions');
    const said = auth.prepareSignOutConfirm(A);
    await wait(4000);
    await expect(said).resolves.toBe('Are you sure you want to sign out?');
    expect(onServer()).toEqual([['form check', 3]]);
  });
});

describe('LS: every answer of the server, told as it is', () => {
  it.each([
    [400, 'messaging.photo.not_alone', 'refused'], [400, undefined, 'refused'], [400, 'messaging.idempotency_key_invalid', 'refused'], [401, undefined, 'failed'], [402, undefined, 'refused'], [403, undefined, 'failed'],
    [403, 'messaging.blocked', 'failed'], [404, undefined, 'refused'], [409, 'messaging.idempotency_key_reused', 'refused'], [422, 'messaging.photo.too_large', 'refused'], [422, 'messaging.photo.not_jpeg', 'refused'],
    [422, 'messaging.photo.has_location', 'refused'], [429, undefined, 'failed'], [500, undefined, 'failed'], [502, undefined, 'failed'], [503, 'messaging.photo.storage_unavailable', 'failed'], [503, 'messaging.feature_disabled', 'failed'],
  ] as Array<[number, string | undefined, string]>)('%i %s at the send: %s, kept with its files, never sent without them', async (status, code, how) => {
    mockServer.says.send = [{ status, code }];
    await write(2);
    await wait();
    expect([states(), onServer(), kept()]).toEqual([[['form check', how]], [], 2]);
  });

  it.each([[404, undefined, 'refused'], [400, undefined, 'refused'], [500, undefined, 'failed'], [429, undefined, 'failed'], [403, undefined, 'failed']] as Array<[number, string | undefined, string]>)('%i %s at the link: %s', async (status, code, how) => {
    mockServer.says.link = ['ok', { status, code }];
    await write(3);
    await upTo(3);
    expect([states(), onServer(), kept(), count('put')]).toEqual([[['form check', how]], [], 3, 1]);
  });
});
