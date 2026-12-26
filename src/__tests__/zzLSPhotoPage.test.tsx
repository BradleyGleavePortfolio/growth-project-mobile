/**
 * THROWAWAY of review seat LS round 1, never merged. The pretend phone and server are the builder's; the cases are the seat's.
 * CHAT-PHOTO-M: a client sends photos to the coach. The page, the line of unsent messages, the files' service and the api
 * module are the real ones. The phone (its folders, its library, what makes a picture small, one window at a time) and the
 * server are pretend ones that keep what they were given. "The app is closed": page and drain are gone, the line is read anew.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActionSheetIOS, Alert, DeviceEventEmitter, Keyboard, PanResponder, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

type Shot = { w: number; h: number; bad?: boolean; place?: string };
type Step = 'hold' | 'lost' | { status: number; code?: string };
type Kind = 'link' | 'put' | 'send';
const mockPhone = {
  files: new Map<string, Shot>(), full: false, ids: 0, open: 0, most: 0, saved: [] as object[], asked: [] as Record<string, unknown>[],
  over: null as unknown, library: (async () => ({ canceled: true, assets: null })) as () => Promise<object>,
};
const mockServer = {
  rows: [] as Array<Record<string, unknown> & { id: string; created_at: string }>, sent: [] as Array<Record<string, unknown>>, out: [] as string[], held: [] as (() => void)[],
  says: { link: [], put: [], send: [] } as Record<Kind, Step[]>, off: false, closed: false, alone: false,
};
const mockNoAnswer = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
async function mockAnswers(kind: Kind): Promise<void> {
  if (mockServer.off) throw mockNoAnswer();
  mockServer.out.push(kind);
  const step = mockServer.says[kind].shift();
  if (step === 'hold') await new Promise<void>((go) => { mockServer.held.push(go); });
  if (step === 'lost') throw mockNoAnswer();
  if (typeof step === 'object') throw Object.assign(mockNoAnswer(), { response: { status: step.status, data: { code: step.code } } });
}
const mockCard = (photos: Array<{ key: string; width: number; height: number }>, words: boolean) => ({ card_type: 'photo', ref_id: null, snapshot: {
  photos: photos.map(({ key, width, height }) => ({ url: `https://files.example.com/${key}`, width, height })), expires_at: new Date(Date.now() + 900_000).toISOString(), words } });
async function mockPost(url: string, body: Record<string, unknown>) {
  if (url === '/messages/photos/upload-url') {
    await mockAnswers('link');
    const key = `key-${(mockPhone.ids += 1)}`;
    return { data: { upload_url: `https://store.example.org/${key}`, key, expires_at: new Date(Date.now() + 600_000).toISOString() } };
  }
  if (url !== '/messages') return { data: {} };
  await mockAnswers('send');
  mockServer.sent.push(body);
  let row = mockServer.rows.find((r) => r.client_message_id === body.client_message_id);
  if (!row) {
    const photos = body.photos as Parameters<typeof mockCard>[0] | undefined;
    row = { id: `srv-${mockServer.rows.length}`, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'client-1', read_at: null, body: body.body ?? 'Photo', created_at: new Date().toISOString(),
      client_message_id: body.client_message_id, card: photos ? mockCard(photos, !!body.body) : null };
    mockServer.rows.push(row);
  }
  return { data: row };
}
const mockUp: Array<[string, unknown]> = [];
const mockTo = (dir: string) => (path: string) => path.startsWith(dir);

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../testSupport/phoneWindows').HOST);
jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Current: 'current', Compatible: 'compatible' },
  launchImageLibraryAsync: (o: Record<string, unknown>) => { mockPhone.asked.push(o); mockPhone.over = !!jest.requireActual('../testSupport/phoneWindows').phone.up; return mockPhone.library(); },
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: (uri: string) => {
    const of = mockPhone.files.get(uri);
    let [w, h] = [of?.w ?? 0, of?.h ?? 0];
    const open = () => { let there = true; mockPhone.most = Math.max(mockPhone.most, (mockPhone.open += 1)); return () => { if (there) mockPhone.open -= 1; there = false; }; };
    const work = {
      release: open(),
      resize: ({ width, height }: { width?: number; height?: number }) => { const by = width ? width / w : (height as number) / h; [w, h] = [Math.round(w * by), Math.round(h * by)]; return work; },
      renderAsync: async () => {
        if (!of || of.bad) throw new Error('cannot read the picture');
        const [width, height] = [w, h];
        return { width, height, release: open(), saveAsync: async (o: object) => {
          if (mockPhone.full) throw new Error('no space left');
          const made = `file:///cache/ImageManipulator/${(mockPhone.ids += 1)}.jpg`;
          mockPhone.files.set(made, { w: width, h: height });
          mockPhone.saved.push({ width, height, ...o });
          return { uri: made, width, height };
        } };
      },
    };
    return work;
  } },
}));
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///doc/', FileSystemUploadType: { BINARY_CONTENT: 0 }, makeDirectoryAsync: async () => undefined,
  copyAsync: async ({ from, to }: { from: string; to: string }) => { const of = mockPhone.files.get(from); if (!of) throw new Error('no file'); mockPhone.files.set(to, of); },
  getInfoAsync: async (f: string) => { const of = mockPhone.files.get(f); return of ? { exists: true, size: of.w * of.h } : { exists: false }; },
  deleteAsync: async (f: string) => { [...mockPhone.files.keys()].filter(mockTo(f)).forEach((k) => mockPhone.files.delete(k)); },
  readDirectoryAsync: async (d: string) => [...mockPhone.files.keys()].filter(mockTo(d)).map((k) => k.slice(d.length)),
  createUploadTask: (_url: string, f: string) => ({ cancelAsync: async () => undefined, uploadAsync: async () => { mockUp.push([f, mockPhone.files.get(f)]); await mockAnswers('put'); return { status: 200 }; } }),
}));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../theme/tokens').lightTokens }) }));
const mockKept = new Map<string, string>();
jest.mock('../storage/mmkv', () => {
  const store = { getString: (k: string) => mockKept.get(k), getStringAsync: async (k: string) => mockKept.get(k), set: async (k: string, v: string) => { mockKept.set(k, v); }, delete: async (k: string) => { mockKept.delete(k); }, getAllKeys: async () => [...mockKept.keys()] };
  return { prefsStorage: store, cacheStorage: store };
});
const mockInbox = { thread_id: 't', kind: 'coach_client', coach_id: 'coach-9', client_id: 'client-1', last_message: null, counterpart: { user_id: 'coach-9', display_name: 'Coach Nine' }, unread_count: 0, muted: false, muted_until: null, pinned: false, blocked_by_me: false, last_activity_at: null };
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: { items: url === '/messages/inbox' ? [mockInbox] : [], next_cursor: null, total_unread: 0 } }), post: (u: string, b: Record<string, unknown>) => mockPost(u, b), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { coachReview: async () => ({ data: {} }), markRead: async () => ({ data: {} }), list: async ({ before }: { before?: string }) => {
    if (mockServer.off) throw mockNoAnswer();
    if (mockServer.alone) throw Object.assign(mockNoAnswer(), { response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } });
    return { data: { messages: mockServer.rows.filter((r) => !before || r.created_at < before) }, headers: mockServer.closed ? { 'x-conversation-closed': 'blocked_by_them' } : {} };
  } },
  profileApi: { get: async () => ({ data: {} }) },
}));
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
const mockFlags = { messaging_core_v2: true };
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: mockFlags }) }));
const mockUser = { id: 'client-1' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ ...mockUser }) }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => ({ ...mockUser }) }));
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
const mockTrack = jest.fn();
jest.mock('../lib/analytics', () => ({ track: (...a: unknown[]) => mockTrack(...a) }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'messages', name: 'Messages', params: undefined }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), isFocused: () => true, getParent: () => ({ navigate: jest.fn() }) }),
  useFocusEffect: (cb: () => void | (() => void)) => jest.requireActual('react').useEffect(() => cb(), [cb]),
}));

import MessagesScreen from '../screens/client/MessagesScreen';
import { featureFlags } from '../config/featureFlags';
import { colors, lightTokens } from '../theme/tokens';
import { useMessageOutboxDrain } from '../hooks/useMessageOutbox';
import { hydrateOutbox, readOutbox, releaseOutbox } from '../services/messageOutbox';
import { wipe } from '../services/chatPhotos';
import { queryClient } from '../services/queryClient';
import { authEvents } from '../utils/authEvents';
import { as, freshPhone, later } from '../testSupport/phoneWindows';
import { onPhone, type Part } from '../testSupport/phoneScreen';

const Drain = () => { useMessageOutboxDrain(); return null; };
const App = ({ page = true }: { page?: boolean }) => <><Drain />{page ? <MessagesScreen key={mockUser.id} /> : null}</>;
type U = Awaited<ReturnType<typeof render>>;
let u: U;
let alerts: jest.SpyInstance;
const open = async () => { u = await render(<App />); await later(100); };
const leave = async () => { await u.rerender(<App page={false} />); await later(10); };
const back = async () => { await u.rerender(<App />); await later(100); };
const signal = async (on: boolean) => {
  mockServer.off = !on;
  await act(async () => jest.requireMock('@react-native-community/netinfo').__setState({ isConnected: on, isInternetReachable: on }));
  await later(100);
};
const press = async (label: string | RegExp) => { await fireEvent.press(u.getByLabelText(label)); await later(10); };
const type = (words: string) => fireEvent.changeText(u.getByLabelText('Message text'), words);
/** The library hands these over: `[name, width, height]`, each a file of the picker's own. */
const choose = (...shots: Array<[string, number, number, 'bad'?]>) => { mockPhone.library = async () => {
  shots.forEach(([name, w, h, bad]) => mockPhone.files.set(`file:///cache/ImagePicker/${name}`, { w, h, bad: !!bad, place: 'somewhere' }));
  return { canceled: !shots.length, assets: shots.length ? shots.map(([name, width, height]) => ({ uri: `file:///cache/ImagePicker/${name}`, width, height, fileName: `Beach in Nice ${name}` })) : null };
}; };
const add = async () => { await press('Add photos'); await press('Photo library'); await later(400); };
const pick = async (n: number) => { choose(...Array.from({ length: n }, (_x, i): [string, number, number] => [`p${i}.heic`, 3000, 4000 - i])); await add(); };
const send = () => press('Send message');
const box = () => u.getByLabelText('Message text').props.value;
const canSend = () => !u.getByLabelText('Send message').props.accessibilityState.disabled;
const tray = () => u.queryAllByLabelText(/^Remove photo \d$/).map((x) => x.props.accessibilityLabel.slice(-1)).join('');
/** The files on the phone: those kept for the chat, and what was left behind in a cache. */
const kept = () => [...mockPhone.files.keys()].filter(mockTo('file:///doc/chat-photos/')).length;
const left = () => [...mockPhone.files.keys()].filter(mockTo('file:///cache/')).length;
const said = () => alerts.mock.calls.map(([title, text]) => [title, text]);
const photos = (kind: 'own' | 'image') => u.queryAllByTestId(new RegExp(`^chat-photo-${kind}-`));
const hold = async (label: string | RegExp) => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockClear().mockImplementation(() => undefined);
  await fireEvent(u.getByLabelText(label), 'longPress');
  await later(10);
  const [menu, chosen] = sheet.mock.calls[0];
  return { options: menu.options, choose: (what: string) => act(async () => chosen(menu.options.indexOf(what))) };
};
const options = async (label: RegExp) => { const menu = await hold(label); await menu.choose('Cancel'); return menu.options; };
const texts = () => mockServer.sent.map((m) => m.body ?? '-');

beforeEach(async () => {
  freshPhone();
  jest.setSystemTime(Date.parse('2026-12-25T18:00:00.000Z'));
  jest.replaceProperty(featureFlags, 'c3StyleB', true);
  Object.assign(mockPhone, { files: new Map(), full: false, open: 0, most: 0, saved: [], asked: [], over: null });
  Object.assign(mockServer, { sent: [], out: [], held: [], says: { link: [], put: [], send: [] }, off: false, closed: false, alone: false,
    rows: [{ id: 'm1', coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body: 'Send me your squat', created_at: '2026-12-25T17:00:00.000Z' }] });
  [mockUser.id, mockFlags.messaging_core_v2] = ['client-1', true];
  mockKept.clear();
  jest.requireMock('@react-native-community/netinfo').__reset();
  releaseOutbox();
  queryClient.clear();
  await AsyncStorage.clear();
  alerts = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => {
  await u.unmount();
  authEvents.emit('logout'); // no tray for the next test
  jest.useRealTimers();
  jest.restoreAllMocks();
});


beforeEach(() => { mockUp.length = 0; });
const report = (line: string) => process.stderr.write(`\n\u25CF LS ${line}\n`);
const retry = () => u.queryAllByLabelText('Not sent. Tap to send again');

it('LS-P1 Delete is chosen in a menu that was open when the signal came back: the photo does not reach the coach, or a word says that it goes', async () => {
  await open();
  await pick(1);
  await signal(false);
  await send();
  const menu = await hold(/^Photo\. Long press/);
  expect(menu.options).toContain('Delete');
  mockServer.says.link = ['hold'];
  await signal(true);
  await menu.choose('Delete');
  await act(async () => mockServer.held[0]());
  await later(200);
  report(`P1 after Delete: sent ${mockServer.sent.length}, said ${JSON.stringify(said())}, in the line ${readOutbox('client-1').length}`);
  expect(mockServer.sent.length === 0 || said().length > 0).toBe(true);
});

it('LS-P2 a photo waits, the client leaves this coach and joins another one: it does not go to the new coach without a tap', async () => {
  await open();
  await pick(1);
  await signal(false);
  await send();
  mockServer.alone = true;
  mockServer.says.link = [{ status: 409, code: 'NO_COACH_ASSIGNED' }];
  await signal(true);
  await later(100);
  const without = [!!u.queryByLabelText('Message text'), photos('own').length, readOutbox('client-1').length];
  mockServer.alone = false; // another coach now
  mockServer.rows = [];
  await signal(false);
  await signal(true);
  await later(100);
  report(`P2 without a coach [box, photos on the page, in the line] ${JSON.stringify(without)}; with the next coach, no tap: sent ${mockServer.sent.length}`);
  expect(mockServer.sent).toEqual([]);
});

const NO: Array<[Kind, { status: number; code?: string }]> = (['link', 'put', 'send'] as Kind[]).flatMap((kind) => [400, 403, 404, 409, 413, 429, 500].map((status) => [kind, { status }] as [Kind, { status: number }]));
it.each([...NO, ['send', { status: 422, code: 'messaging.photo.key_used' }], ['send', { status: 422, code: 'messaging.photo.has_location' }], ['send', { status: 422, code: 'messaging.photo.too_large' }], ['send', { status: 503, code: 'messaging.photo.storage_unavailable' }],
  ['send', { status: 409, code: 'messaging.idempotency_key_reused' }], ['link', { status: 401 }], ['link', { status: 503, code: 'messaging.feature_disabled' }]] as Array<[Kind, { status: number; code?: string }]>)(
  'LS-P3 a no on the %s, %j: a word stands there, one way on, once at most, and no file without a message', async (kind, no) => {
    await open();
    await pick(2);
    await type('form check');
    mockServer.says[kind] = [no, no, no, no];
    await send();
    await later(200);
    const first = { rows: retry().length, sending: !!u.queryByText(/Sending/), own: photos('own').length, said: said(), box: box(), kept: kept(), files: mockServer.sent.length };
    mockServer.says[kind] = [];
    if (retry().length) await fireEvent.press(retry()[0]);
    await later(200);
    const then = { mine: mockServer.rows.length - 1, box: box(), kept: kept(), left: left(), line: readOutbox('client-1').length, said: said().slice(first.said.length) };
    report(`P3 ${kind} ${no.status} ${no.code ?? ''} | first: rows ${first.rows} box "${first.box}" kept ${first.kept} said ${JSON.stringify(first.said)} | after a tap: on the server ${then.mine} box "${then.box}" kept ${then.kept} line ${then.line} said ${JSON.stringify(then.said)}`);
    // Either it arrived, once, with the box empty; or it was given back, words in the box, nothing kept and a sentence.
    if (then.mine) expect([then.mine, then.box, then.line, then.left]).toEqual([1, '', 0, 0]);
    else expect([then.box, then.kept, then.line, then.left, said().length > 0]).toEqual(['form check', 0, 0, 0, true]);
    expect([first.sending, new Set(mockServer.sent.map((m) => m.client_message_id)).size <= 1]).toEqual([false, true]);
  });

it('LS-P4 what leaves the phone is always the file written anew: no original, no place, no name of the picture, also when some cannot be made small', async () => {
  await open();
  choose(['IMG_1.heic', 8064, 6048], ['IMG_2.png', 1179, 2556, 'bad'], ['IMG_3.jpg', 800, 600]);
  await add();
  mockPhone.full = true;
  await add();
  mockPhone.full = false;
  expect(tray()).toBe('12');
  mockServer.says.put = ['lost'];
  await send();
  await press('Not sent. Tap to send again');
  await later(100);
  expect(mockUp).toHaveLength(3);
  mockUp.forEach(([f, shot]) => { expect(f).toMatch(/^file:\/\/\/doc\/chat-photos\/client-1\/[\w-]+\.jpg$/); expect(shot).toEqual({ w: expect.any(Number), h: expect.any(Number) }); });
  expect(JSON.stringify(mockServer.sent)).not.toMatch(/IMG_|Beach|somewhere/);
  expect(left()).toBe(0);
});

it('LS-P5 the package that writes it anew is not in this app: nothing leaves, it is told, and the picked file is gone', async () => {
  await open();
  const m = jest.requireMock('expo-image-manipulator');
  const real = m.ImageManipulator;
  m.ImageManipulator = undefined;
  await pick(1);
  m.ImageManipulator = real;
  report(`P5 said ${JSON.stringify(said())} left in the cache ${left()}`);
  expect([tray(), mockServer.out, said().length, left()]).toEqual(['', [], 1, 0]);
});

it.each(['the picture is being read', 'it is being written', 'it is being kept'])('LS-P6 sign-out while %s: the folder is wiped first, the event comes later, and no file and no tray is left', async (when) => {
  await open();
  await pick(1);
  let go: () => void = () => undefined;
  const wait = () => new Promise<void>((on) => { go = on; });
  const fs = jest.requireMock('expo-file-system/legacy');
  const copy = fs.copyAsync;
  const manipulate = jest.spyOn(jest.requireMock('expo-image-manipulator').ImageManipulator, 'manipulate');
  const real = manipulate.getMockImplementation() as never;
  manipulate.mockImplementation((...a: unknown[]) => {
    const work = (real as (...x: unknown[]) => { renderAsync: () => Promise<{ saveAsync: (o: object) => Promise<unknown> }> })(...a);
    const now = work.renderAsync;
    work.renderAsync = async () => {
      if (when.includes('read')) await wait();
      const image = await now();
      const save = image.saveAsync;
      image.saveAsync = async (o) => { if (when.includes('written')) await wait(); return save(o); };
      return image;
    };
    return work;
  });
  if (when.includes('kept')) fs.copyAsync = async (x: object) => { await wait(); return copy(x); };
  await pick(1);
  await act(async () => { await wipe('client-1'); });
  await act(async () => go());
  await later(10);
  await act(async () => { authEvents.emit('logout'); });
  await later(10);
  fs.copyAsync = copy;
  expect([tray(), kept(), left(), mockServer.out]).toEqual(['', 0, 0, []]);
});

it('LS-P7 the app is stopped while a photo is made small: the next start or the sign-out clears the picked originals from the cache', async () => {
  await open();
  const manipulate = jest.spyOn(jest.requireMock('expo-image-manipulator').ImageManipulator, 'manipulate');
  manipulate.mockImplementation(() => ({ release: () => undefined, renderAsync: () => new Promise(() => undefined) }));
  await pick(3); // stopped here
  await leave();
  releaseOutbox();
  await act(() => hydrateOutbox('client-1')); // the next start
  await later(100);
  const start = left();
  await act(async () => { await wipe('client-1'); authEvents.emit('logout'); });
  report(`P7 originals in the cache after the next start ${start}, after a sign-out ${left()}`);
  expect([start, left()]).toEqual([0, 0]);
});
