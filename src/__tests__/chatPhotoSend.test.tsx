/**
 * CHAT-PHOTO-M: a client sends photos to the coach. The page, the line of unsent messages, the files' service and the api
 * module are the real ones. The phone (its folders, its library, what makes a picture small, one window at a time) and the
 * server are pretend ones that keep what they were given. "The app is closed": page and drain are gone, the line is read anew.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActionSheetIOS, Alert, AppState, DeviceEventEmitter, Keyboard, PanResponder, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

type Shot = { w: number; h: number; bad?: boolean };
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
  documentDirectory: 'file:///doc/', cacheDirectory: 'file:///cache/', FileSystemUploadType: { BINARY_CONTENT: 0 }, makeDirectoryAsync: async () => undefined,
  copyAsync: async ({ from, to }: { from: string; to: string }) => { const of = mockPhone.files.get(from); if (!of) throw new Error('no file'); mockPhone.files.set(to, of); },
  getInfoAsync: async (f: string) => { const of = mockPhone.files.get(f); return of ? { exists: true, size: of.w * of.h } : { exists: false }; },
  deleteAsync: async (f: string) => { [...mockPhone.files.keys()].filter(mockTo(f)).forEach((k) => mockPhone.files.delete(k)); },
  readDirectoryAsync: async (d: string) => [...mockPhone.files.keys()].filter(mockTo(d)).map((k) => k.slice(d.length)),
  createUploadTask: () => ({ cancelAsync: async () => undefined, uploadAsync: async () => { await mockAnswers('put'); return { status: 200 }; } }),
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
  default: { get: async (url: string) => ({ data: url === '/v1/clients/me/coach' ? { id: 'coach-9', name: 'Coach Nine' } : { items: url === '/messages/inbox' ? [mockInbox] : [], next_cursor: null, total_unread: 0 } }), post: (u: string, b: Record<string, unknown>) => mockPost(u, b), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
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
import { forestPop, lightTokens } from '../theme/tokens';
import { useMessageOutboxDrain } from '../hooks/useMessageOutbox';
import { hydrateOutbox, releaseOutbox } from '../services/messageOutbox';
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
  shots.forEach(([name, w, h, bad]) => mockPhone.files.set(`file:///cache/ImagePicker/${name}`, { w, h, bad: !!bad }));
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

describe('the plus', () => {
  it.each<[string, () => void, boolean]>([
    ['an iPhone, the store look, newer messaging, an open chat', () => undefined, true], ['the older look', () => { jest.replaceProperty(featureFlags, 'c3StyleB', false); }, false],
    ['older messaging', () => { mockFlags.messaging_core_v2 = false; }, false], ['a Samsung', () => as('android'), true], ['a closed chat', () => { mockServer.closed = true; }, false], ['no answer yet', () => { mockServer.off = true; }, false],
  ])('%s', async (_name, make, there) => {
    make();
    await open();
    expect(!!u.queryByLabelText('Add photos')).toBe(there);
  });

  it('opens the drawn sheet, the keyboard goes first; scrim, Cancel, a swipe and Escape lead out and open nothing', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    const swipes = jest.spyOn(PanResponder, 'create');
    await open();
    const swipe = async (dy: number) => {
      const own = swipes.mock.results.findIndex((r) => r.value.panHandlers.onResponderRelease === u.getByTestId('photo-sheet').props.onResponderRelease);
      await act(async () => { swipes.mock.calls[own][0].onPanResponderRelease?.({} as never, { dy, dx: 0 } as never); });
    };
    const ways = [() => fireEvent.press(u.getByTestId('photo-sheet-scrim', { includeHiddenElements: true })), () => press('Cancel'), () => swipe(80), () => act(async () => u.getByTestId('photo-sheet').props.onAccessibilityEscape())];
    for (const out of ways) {
      await press('Add photos');
      expect([dismiss.mock.calls.length > 0, !!u.getByText('Add to your message'), !!u.getByLabelText('Photo library'), !!u.queryByLabelText('Take a photo')]).toEqual([true, true, true, false]);
      await swipe(10);
      await later(400);
      expect(u.getByText('Add to your message')).toBeTruthy();
      await out();
      await later(400);
      expect(!!u.queryByText('Add to your message')).toBe(false);
    }
    expect(mockPhone.asked).toEqual([]);
  });
});

describe('picking', () => {
  // LO round 1, B1: an iPhone closes the library at once and then fetches the photos, one that is only in the cloud too.
  it('words are sent while the phone still fetches the photos: they are not thrown away without a word', async () => {
    await open();
    choose(['1.heic', 900, 900], ['2.heic', 900, 900]);
    const assets = await mockPhone.library();
    let hand: () => void = () => undefined;
    mockPhone.library = async () => { await new Promise<void>((go) => { hand = go; }); return assets; };
    try {
      await add();
      await later(20_000);
      await type('This is my plate');
      if (canSend()) await send();
      await later(50);
    } finally {
      await act(async () => hand());
    }
    await later(200);
    expect(tray()).toBe('12');
  });

  it.each<[string, () => Promise<object>, string, unknown[]]>([
    ['they come', async () => { choose(['1.heic', 900, 900], ['2.heic', 900, 900]); return mockPhone.library(); }, '123', []],
    ['closed without a choice', async () => ({ canceled: true, assets: null }), '1', []],
    ['one cannot be fetched', async () => { mockPhone.files.set('file:///cache/ImagePicker/one.heic', { w: 900, h: 900 }); throw new Error('Failed to read an image'); }, '1', [['Photo not added', 'The request could not be completed. Try again in a moment.']]],
  ])('a pick is being made from the tap on, and the page shows it: Send and the plus are off, words can be written; then %s', async (_name, end, shows, alerted) => {
    await open();
    await pick(1);
    let hand: () => void = () => undefined;
    mockPhone.library = async () => { await new Promise<void>((go) => { hand = go; }); return end(); };
    await add();
    const look = () => [tray(), u.queryAllByLabelText('Loading').length, canSend(), !u.getByLabelText('Add photos').props.accessibilityState.disabled];
    expect(look()).toEqual(['1', 1, false, false]);
    await type('This is my plate');
    await later(20_000);
    expect([look(), said()]).toEqual([['1', 1, false, false], []]);
    await act(async () => hand());
    await later(100);
    expect([look(), box(), said(), left()]).toEqual([[shows, 0, true, shows !== '123'], 'This is my plate', alerted, 0]);
    await send();
    await later(10);
    expect(mockServer.sent.map((m) => [m.body, (m.photos as object[]).length])).toEqual([['This is my plate', shows.length]]);
  });

  it('as many as are free, in the order they were tapped, and only when the sheet has gone; with three the plus is off', async () => {
    await open();
    choose(['a.heic', 3000, 4000]);
    await add();
    expect([mockPhone.asked[0], mockPhone.over, tray()]).toEqual([{ mediaTypes: ['images'], allowsEditing: false, quality: 1, exif: false, preferredAssetRepresentationMode: 'current', allowsMultipleSelection: true, selectionLimit: 3, orderedSelection: true }, false, '1']);
    choose(['b.heic', 1000, 1100], ['c.png', 1000, 1200]);
    await add();
    expect([mockPhone.asked[1].selectionLimit, tray(), mockPhone.saved]).toEqual([2, '123', [1200, 1000, 1000].map((width, i) => ({ width, height: [1600, 1100, 1200][i], compress: 0.75, format: 'jpeg' }))]);
    expect(u.getByLabelText('Add photos').props.accessibilityState).toEqual({ disabled: true });
    await press('Remove photo 1');
    await add();
    expect(mockPhone.asked[2]).toMatchObject({ allowsMultipleSelection: false, selectionLimit: 1 });
  });

  // On Android the library is a window of the phone over the app, which is in the back meanwhile.
  it('a Samsung: the app is in the back while the library is open; two photos and the words go as one message, a JPEG written anew each, and no original is left', async () => {
    as('android');
    const heard = jest.spyOn(AppState, 'addEventListener');
    const goTo = (state: string) => heard.mock.calls.forEach(([, fn]) => fn(state as never));
    await open();
    choose(['a.heic', 3000, 4000], ['b.png', 1080, 2340]);
    const assets = mockPhone.library;
    mockPhone.library = async () => { goTo('background'); await new Promise<void>((go) => { setTimeout(go, 200); }); goTo('active'); return assets(); };
    await add();
    await type('Before and after');
    await send();
    await later(100);
    expect(mockPhone.saved).toEqual([{ width: 1200, height: 1600, compress: 0.75, format: 'jpeg' }, { width: 738, height: 1600, compress: 0.75, format: 'jpeg' }]);
    expect([mockServer.sent.map((m) => [m.body, (m.photos as object[]).length]), left(), said()]).toEqual([[['Before and after', 2]], 0, []]);
  });

  it('three is the most, also when the library hands over more than it was asked for: the first ones stay, the files of the others go, and one message carries three', async () => {
    await open();
    await pick(1);
    await pick(4);
    expect([mockPhone.asked[1].selectionLimit, tray(), mockPhone.saved.map((made) => (made as { height: number }).height), kept(), left()]).toEqual([2, '123', [1600, 1600, 1600], 3, 0]);
    expect([u.getByLabelText('Add photos').props.accessibilityState, said()]).toEqual([{ disabled: true }, []]);
    await send();
    await later(10);
    expect(mockServer.sent.map((m) => (m.photos as object[]).length)).toEqual([3]);
  });

  it.each([['closed without a choice', () => choose()], ['the picker did not open', () => { mockPhone.library = async () => { throw new Error('busy'); }; }]])('%s', async (_name, make) => {
    await open();
    make();
    await add();
    expect([tray(), canSend(), said()]).toEqual(['', false, _name.startsWith('closed') ? [] : [['Photo not added', 'The request could not be completed. Try again in a moment.']]]);
    await pick(1);
    expect(tray()).toBe('1');
  });

  it.each<[string, number, number, number, number]>([
    ['48 megapixels', 8064, 6048, 1600, 1200], ['a panorama', 16000, 2000, 1600, 200], ['a screenshot', 1179, 2556, 738, 1600], ['a small one is never made larger', 800, 600, 800, 600], ['as large as it may be', 1600, 1600, 1600, 1600],
  ])('%s leaves as a JPEG of its own, one after another, and nothing is left behind', async (_name, w, h, width, height) => {
    await open();
    choose(['1.png', w, h], ['2.heic', w, h], ['3.tiff', w, h]);
    await add();
    expect(mockPhone.saved).toEqual(Array(3).fill({ width, height, compress: 0.75, format: 'jpeg' }));
    expect([mockPhone.open, mockPhone.most <= 3, left(), kept()]).toEqual([0, true, 0, 3]);
    await send();
    expect((mockServer.sent[0].photos as object[])[0]).toEqual({ key: expect.any(String), width, height });
  });

  it('one that cannot be read is told once, the others come; a full phone is told and nothing is sent', async () => {
    await open();
    choose(['1.heic', 900, 900], ['2.heic', 900, 900, 'bad'], ['3.heic', 900, 900, 'bad']);
    await add();
    expect([tray(), said(), left()]).toEqual(['1', [['Photo not added', "This photo can't be used. Take a new photo or choose another one."]], 0]);
    mockPhone.full = true;
    await pick(2);
    expect([tray(), said()[1], left(), kept(), mockServer.out]).toEqual(['1', ['Photo not added', 'Free up some space on the device if it is full, then try again.'], 0, 1, []]);
  });
});

describe('a step of the phone that never answers', () => {
  it('ends by itself: it is said once, the photo before it stays and can go, no file is left, also when the step answers after all, and the next pick works', async () => {
    await open();
    choose(['1.heic', 900, 900], ['2.heic', 900, 900], ['3.heic', 900, 900]);
    const manipulator = jest.requireMock('expo-image-manipulator').ImageManipulator;
    const real = manipulator.manipulate;
    let answer: () => void = () => undefined;
    jest.spyOn(manipulator, 'manipulate').mockImplementation(((file: string) => {
      const work = real(file);
      if (!file.endsWith('2.heic')) return work;
      const now = work.renderAsync;
      work.renderAsync = async () => { const image = await now(); await new Promise<void>((go) => { answer = go; }); return image; };
      return work;
    }) as never);
    await add();
    expect([tray(), canSend(), said()]).toEqual(['1', false, []]); // it still waits for the second one
    await later(30_000);
    expect([tray(), canSend(), said(), left()]).toEqual(['1', true, [['Photo not added', 'The request could not be completed. Try again in a moment.']], 0]);
    await act(async () => answer());
    await later(0);
    expect([tray(), said().length, left(), kept()]).toEqual(['1', 1, 0, 1]);
    await pick(1);
    expect([tray(), said().length, kept()]).toEqual(['12', 1, 2]);
  });
});

describe('the tray', () => {
  it('Send is forest with a photo alone, and off while a picture is still being made; an x takes one out with its file', async () => {
    await open();
    const look = () => [canSend(), StyleSheet.flatten(u.getByLabelText('Send message').props.style).backgroundColor];
    expect(look()).toEqual([false, forestPop.sage]);
    let hand: () => void = () => undefined;
    choose(['1.heic', 900, 900], ['2.heic', 900, 900], ['3.heic', 900, 900]);
    const assets = await mockPhone.library();
    mockPhone.library = async () => { await new Promise<void>((go) => { hand = go; }); return assets; };
    const render3 = jest.spyOn(jest.requireMock('expo-image-manipulator').ImageManipulator, 'manipulate');
    const real = render3.getMockImplementation() as never;
    render3.mockImplementation((...a: unknown[]) => { const work = (real as (...x: unknown[]) => { renderAsync: () => Promise<unknown> })(...a); const now = work.renderAsync; work.renderAsync = async () => { await new Promise((go) => { setTimeout(go, 500); }); return now(); }; return work; });
    await add();
    await type('hello');
    await act(async () => hand());
    await later(100);
    expect([tray(), canSend(), u.getByLabelText('Add photos').props.accessibilityState.disabled]).toEqual(['', false, true]);
    await later(500);
    expect([tray(), canSend(), u.getByLabelText('Add photos').props.accessibilityState.disabled]).toEqual(['1', false, true]);
    await later(1000);
    await type('');
    expect([tray(), look()]).toEqual(['123', [true, lightTokens.accent]]);
    const files = () => u.getAllByTestId(/^photo-tray-\d$/).map((p) => p.props.source.uri);
    const [first, , third] = files();
    await press('Remove photo 2');
    expect([tray(), files(), kept()]).toEqual(['12', [first, third], 2]);
  });

  it('stays with the half-typed words while the page is left, also when it was left with the picker open, and a read of the line leaves its files', async () => {
    await open();
    await pick(1);
    await type('Is this deep');
    let hand: (v: object) => void = () => undefined;
    mockPhone.library = () => new Promise((go) => { hand = go; });
    await add();
    await leave();
    mockPhone.files.set('file:///cache/ImagePicker/late.heic', { w: 900, h: 900 });
    await act(async () => hand({ canceled: false, assets: [{ uri: 'file:///cache/ImagePicker/late.heic', width: 900, height: 900 }] }));
    releaseOutbox();
    await act(() => hydrateOutbox('client-1'));
    await back();
    expect([tray(), box(), kept(), left()]).toEqual(['12', 'Is this deep', 2, 0]);
  });

  it('is of one account: another person on this phone sees none of it', async () => {
    await open();
    await pick(1);
    mockUser.id = 'client-2';
    await back();
    expect(tray()).toBe('');
    mockUser.id = 'client-1';
    await back();
    expect(tray()).toBe('1');
  });

  it.each<[string, () => Promise<void>]>([
    ['the coach has left', async () => { mockServer.alone = true; await act(async () => mockPing.arrives()); }],
    ['the chat closes', async () => { mockServer.closed = true; await act(async () => mockPing.arrives()); }],
    ['a sign-out', async () => { await act(async () => { authEvents.emit('logout'); }); }],
    ['another sign-in', async () => { mockUser.id = 'client-2'; await act(async () => { authEvents.emit('login'); }); await back(); }],
  ])('%s: it is let go with its files, one still on its way from the library too', async (_name, end) => {
    await open();
    await pick(2);
    let hand: (v: object) => void = () => undefined;
    mockPhone.library = () => new Promise((go) => { hand = go; });
    await add();
    await end();
    await later(10);
    const late = ['late', 'bad'].map((name) => ({ uri: `file:///cache/ImagePicker/${name}.heic`, width: 900, height: 900 }));
    late.forEach(({ uri }, i) => mockPhone.files.set(uri, { w: 900, h: 900, bad: i > 0 }));
    await act(async () => hand({ canceled: false, assets: late }));
    await later(100);
    expect([tray(), kept(), left(), mockServer.out, said()]).toEqual(['', 0, 0, [], []]);
  });
});

describe('sent', () => {
  it.each([[1, 'Is this deep enough?', false], [3, '', false], [2, 'Like this?', true]])('%i photo(s), words "%s", an answer: %s. One message, box and tray empty at once', async (n, words, quotes) => {
    await open();
    if (quotes) await (await hold(/Message: Send me your squat/)).choose('Reply');
    await pick(n);
    await type(words);
    mockServer.says.link = ['hold'];
    await send();
    expect([box(), tray(), !!u.queryByLabelText(/^Replying to Coach/), !!u.queryByText(words || 'nobody wrote this'), !!u.getByText(/ · Sending…$/)]).toEqual(['', '', false, !!words, true]);
    await act(async () => mockServer.held[0]());
    await later(100);
    expect(mockServer.sent).toEqual([{ client_message_id: expect.any(String), ...(words && { body: words }), ...(quotes && { reply_to_id: 'm1' }), photos: Array(n).fill({ key: expect.any(String), width: expect.any(Number), height: 1600 }) }]);
    expect([!!u.queryByText(/Sending/), !!u.getByText('Sent'), mockServer.out.length]).toEqual([false, true, 2 * n + 1]);
  });

  it('two taps on Send, and a tap on a failed one while it goes again, make one message; words written after it stay behind it', async () => {
    await open();
    await pick(2);
    const tap = u.getByLabelText('Send message').props;
    mockServer.says.send = ['lost', 'hold'];
    await act(async () => { const go = tap.onClick ?? tap.onPress; go({}); go({}); });
    await later(50);
    await type('after');
    await send();
    expect([texts(), !!u.getByText('Waiting to send')]).toEqual([[], true]);
    await press('Not sent. Tap to send again');
    expect([!!u.getByText(/Sending…/), !!u.queryByLabelText('Not sent. Tap to send again')]).toEqual([true, false]);
    await fireEvent.press(u.getByLabelText(/^You\. Message: after/));
    await act(async () => mockServer.held[0]());
    await later(100);
    expect([texts(), mockServer.rows.length, kept()]).toEqual([['-', 'after'], 3, 2]);
  });

  it('words alone say nothing while they go, as today', async () => {
    await open();
    await type('hello');
    mockServer.says.send = ['hold'];
    await send();
    expect([!!u.getByText('hello'), !!u.queryByText(/Sending…/), box()]).toEqual([true, false, '']);
    await act(async () => mockServer.held[0]());
    await later(10);
    expect(texts()).toEqual(['hello']);
  });

  it("the phone's own file stands from the first moment until the server's picture is there, in the same place, and then goes", async () => {
    await open();
    await pick(2);
    mockServer.says.send = ['hold'];
    await send();
    const [mine, shape] = [photos('own').map((p) => p.props.source.uri), StyleSheet.flatten(u.getByTestId(/^chat-photo-pending_.*-0$/).props.style)];
    expect([mine.length, mine.every(mockTo('file:///doc/chat-photos/client-1/')), photos('image').length]).toEqual([2, true, 0]);
    await act(async () => mockServer.held[0]());
    await later(100);
    expect([photos('own').map((p) => p.props.source.uri), photos('image').length, kept()]).toEqual([mine, 2, 2]);
    expect(StyleSheet.flatten(u.getByTestId('chat-photo-srv-1-0').props.style)).toEqual(shape);
    await fireEvent(photos('image')[0], 'load', { nativeEvent: {} });
    expect([photos('own').length, kept()]).toEqual([2, 2]);
    await fireEvent(photos('image')[1], 'load', { nativeEvent: {} });
    await later(10);
    expect([photos('own').length, photos('image').length, kept()]).toEqual([0, 2, 0]);
  });

  it('the chat stands open in two tabs: each shows the file until its own picture is there, and it goes with the last one', async () => {
    u = await render(<><Drain /><MessagesScreen key="home" /><MessagesScreen key="messages" /></>);
    await later(100);
    choose(['1.heic', 900, 900]);
    await fireEvent.press(u.getAllByLabelText('Add photos')[0]);
    await press('Photo library');
    await later(400);
    expect(tray()).toBe('11');
    await fireEvent.press(u.getAllByLabelText('Send message')[0]);
    await later(100);
    expect([tray(), mockServer.sent.length, photos('own').length, photos('image').length]).toEqual(['', 1, 2, 2]);
    await fireEvent(photos('image')[0], 'load', { nativeEvent: {} });
    await later(10);
    expect([photos('own').length, kept()]).toEqual([1, 1]);
    await fireEvent(photos('image')[1], 'load', { nativeEvent: {} });
    await later(10);
    expect([photos('own').length, kept()]).toEqual([0, 0]);
  });

  it('two phones of one account: what the other one sent comes from the server, beside what waits here, each once', async () => {
    await open();
    await pick(1);
    await signal(false);
    await send();
    mockServer.rows.push({ id: 'other', coach_id: 'coach-9', client_id: 'client-1', sender_id: 'client-1', body: 'Photo', client_message_id: 'of-the-other-phone', created_at: '2026-12-25T18:00:00.050Z', card: mockCard([{ key: 'k', width: 900, height: 900 }], false) });
    await signal(true);
    await later(100);
    expect([mockServer.sent.length, photos('image').length, photos('own').length, !!u.queryByTestId('chat-photo-own-other-0')]).toEqual([1, 2, 1, false]);
  });

  it('a page that is left before the picture came keeps no file, and neither does a log or an event', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => undefined));
    await open();
    await pick(3);
    mockServer.says.put = ['lost'];
    await send();
    await press('Not sent. Tap to send again');
    await later(100);
    await leave();
    expect([mockServer.sent.length, kept(), left()]).toEqual([1, 0, 0]);
    expect(JSON.stringify([logs.map((l) => l.mock.calls), mockTrack.mock.calls, [...mockKept]])).not.toMatch(/file:|chat-photos|\.jpg|example/);
  });
});

describe('it does not go', () => {
  it('airplane mode, three photos, the app closed for a day: they wait and go by themselves with the signal, once', async () => {
    await open();
    await pick(3);
    await signal(false);
    await type('day one');
    await send();
    const edge = () => StyleSheet.flatten(photos('own')[0].parent?.props.style);
    expect([!!u.getByText('Waiting to send'), photos('own').length, edge().borderStyle]).toEqual([true, 3, 'dashed']);
    await u.unmount();
    await later(24 * 60 * 60_000);
    await open();
    expect([kept(), mockServer.sent]).toEqual([3, []]);
    await signal(true);
    await later(100);
    expect([texts(), mockServer.rows.length, !!u.queryByText('Waiting to send')]).toEqual([['day one'], 2, false]);
  });

  it('refused for good: it is said, the words go back to the box, the files go; one refused while no page was open does so at a tap', async () => {
    const no = { status: 422, code: 'messaging.photo.not_jpeg' };
    const told = ['Message not sent', "This photo can't be sent. Choose another one."];
    await open();
    await pick(2);
    await type('Is this deep enough?');
    mockServer.says.send = [no, no];
    await send();
    expect([said(), box(), kept(), photos('own').length]).toEqual([[told], 'Is this deep enough?', 0, 0]);
    await pick(1);
    mockServer.says.link = ['hold'];
    await send();
    await leave();
    await act(async () => mockServer.held[0]());
    await back();
    expect(said()).toHaveLength(1);
    await press('Not sent. Tap to send again');
    expect([said(), box(), kept(), mockServer.rows.length]).toEqual([[told, told], 'Is this deep enough?', 0, 1]);
  });

  it('Delete stands beside Send again while it failed or waits, for a photo only and not on its way; it goes with its files, the next ones follow', async () => {
    await open();
    await pick(2);
    mockServer.says.link = ['hold', 'lost'];
    await send();
    const row = /^You\. 2 photos\. Long press/;
    expect(await options(row)).toEqual(['Send again', 'Cancel']);
    await act(async () => mockServer.held[0]());
    await later(100);
    await type('after');
    await send();
    expect(await options(/^You\. Message: after/)).toEqual(['Send again', 'Copy', 'Cancel']);
    const menu = await hold(row);
    expect(menu.options).toEqual(['Send again', 'Delete', 'Cancel']);
    await menu.choose('Delete');
    await later(100);
    expect([texts(), kept(), photos('own').length]).toEqual([['after'], 0, 0]);
    await signal(false);
    await pick(1);
    await type('words');
    await send();
    expect(await options(/^You\. Photo\. Message: words/)).toEqual(['Send again', 'Copy', 'Delete', 'Cancel']);
  });

  it.each<[Kind, boolean]>([['link', true], ['put', true], ['send', false]])('Delete from a menu that was opened while it waited, tapped when the signal is back and it is on its way (%s): taken out while only its photos go up (%s), else it goes and the row says so', async (kind, away) => {
    await open();
    await signal(false);
    await pick(2);
    await send();
    await type('after');
    await send();
    const menu = await hold(/^You\. 2 photos\. Long press/);
    mockServer.says[kind] = ['hold'];
    await signal(true);
    await menu.choose('Delete');
    await later(10);
    expect([photos('own').length, said()]).toEqual([away ? 0 : 2, []]);
    await act(async () => mockServer.held[0]());
    await later(100);
    expect([texts(), kept(), photos('own').length, u.queryByText(/Sending|Not sent/), said()]).toEqual(away ? [['after'], 0, 0, null, []] : [['-', 'after'], 2, 2, null, []]);
  });

  it('a tap on the picture of one that failed sends it again, as a tap on words does; one on its way opens at full size', async () => {
    await open();
    await pick(2);
    mockServer.says.send = ['lost', 'hold'];
    await send();
    const picture = () => u.getByTestId(/^chat-photo-pending_.*-0$/);
    expect(picture().props.accessibilityHint).toBe('Not sent. Tap to send again');
    await fireEvent.press(picture());
    await later(10);
    expect([!!u.getByText(/Sending…/), !!u.queryByTestId('chat-photo-viewer'), picture().props.accessibilityHint]).toEqual([true, false, 'Opens the photo full size']);
    await fireEvent.press(picture());
    expect(u.getByTestId('chat-photo-viewer')).toBeTruthy();
    await act(async () => mockServer.held[0]());
    await later(100);
    expect([texts(), mockServer.rows.length]).toEqual([['-'], 2]);
  });

  it('a chat that closes while three photos wait: closed as for a text, they stay on the phone, and go once at a tap when it is open again', async () => {
    await open();
    await pick(3);
    await signal(false);
    await send();
    mockServer.closed = true;
    mockServer.says.link = [{ status: 403, code: 'messaging.blocked' }];
    await signal(true);
    await later(100);
    expect([!!u.queryByLabelText('Message text'), !!u.queryByLabelText('Add photos'), kept(), said(), mockServer.sent]).toEqual([false, false, 3, [], []]);
    mockServer.closed = false;
    await act(async () => mockPing.arrives());
    await later(100);
    await press('Not sent. Tap to send again');
    await later(100);
    expect([texts(), mockServer.rows.length, !!u.queryByText('Not sent. Tap to send again')]).toEqual([['-'], 2, false]);
  });
});

describe("in the phone's own engine", () => {
  type Glass = { width: number; height: number };
  /** As the phone draws it: a window nobody asked for is not there. */
  const drawn = (part: Part): Part => ({ ...part, type: part.type === 'RCTModalHostView' ? 'Modal' : part.type,
    children: (part.children ?? []).filter((c) => typeof c === 'string' || c.type !== 'RCTModalHostView' || c.props.visible).map((c) => (typeof c === 'string' ? c : drawn(c))) });
  const laid = (glass: Glass, fontScale: number) => {
    const all = onPhone([drawn(u.toJSON() as unknown as Part)], { ...glass, fontScale });
    const end = (p: { y: number; height: number }) => p.y + p.height;
    return { all, end, at: (is: string) => all.find(({ part }) => [part.props.accessibilityLabel, part.props.testID].includes(is))! };
  };

  it.each([[320, 1], [320, 1.3], [320, 2], [375, 1], [390, 1], [390, 2]])('%i wide, text %f: plus, box and Send in one row, only the box gives way; three photos in a row, each x a full tap', async (width, text) => {
    await open();
    await pick(3);
    await type('Is this deep enough? It felt fine until the last two.');
    const { at } = laid({ width, height: 844 }, text);
    const [plus, field, go] = [at('Add photos'), at('Message text'), at('Send message')];
    expect([plus.width, plus.height, go.width, go.height, plus.x, go.x + go.width]).toEqual([44, 44, 44, 44, 16, width - 10]);
    expect([Math.round(field.x), Math.round(field.width)]).toEqual([68, width - 130]);
    const pictures = [1, 2, 3].map((i) => [at(`photo-tray-${i - 1}`), at(`Remove photo ${i}`)]);
    pictures.forEach(([p, x], i) => {
      expect([p.width, p.height, x.width, x.height, p.x]).toEqual([72, 72, 44, 44, 16 + i * 84]);
      expect(p.y + p.height).toBeLessThanOrEqual(field.y - 8 - 8); // the line over the box, and air over the line
      expect(x.x + x.width).toBeLessThanOrEqual(width);
    });
    expect(StyleSheet.flatten(plus.part.props.style as object as { backgroundColor: string }).backgroundColor).toBe(forestPop.sage);
  });

  it.each([[390, 844, 336, 1], [375, 667, 260, 1], [320, 568, 253, 2]])('%i by %i, keyboard %i, text %f: tray, box and Send end above the keyboard, and some of the chat is in sight', async (width, height, keys, text) => {
    await open();
    await pick(3);
    await type('one\ntwo\nthree\nfour');
    const glass = { width, height };
    type Host = { props: Record<string, unknown>; children: Host[] };
    const find = (el: Host): Host | undefined => (typeof el.props?.onLayout === 'function' ? el : (el.children ?? []).map(find).find(Boolean));
    const view = find(u.container as unknown as Host)!;
    const own = laid(glass, text).all.find(({ part }) => typeof part.props.onLayout === 'function')!;
    await act(async () => { (view.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 0, y: own.y, width: own.width, height: own.height } }, persist: () => undefined }); });
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys } }); });
    const { at, end } = laid(glass, text);
    for (const part of ['photo-tray-0', 'Add photos', 'Message text', 'Send message']) expect(end(at(part))).toBeLessThanOrEqual(height - keys);
    expect(at('Remove photo 1').y - end(at('c3b-header'))).toBeGreaterThanOrEqual(0);
  });

  it.each([[320, 1.3], [320, 2], [390, 1]])('the sheet, %i wide at text %f: tile and Cancel are on the screen, their words whole', async (width, text) => {
    await open();
    await press('Add photos');
    const { at } = laid({ width, height: 568 }, text);
    for (const is of ['Photo library', 'Cancel']) {
      expect(at(is).height).toBeGreaterThanOrEqual(44);
      expect(at(is).y + at(is).height).toBeLessThanOrEqual(568);
      expect(at(is).x + at(is).width).toBeLessThanOrEqual(width);
    }
  });
});
