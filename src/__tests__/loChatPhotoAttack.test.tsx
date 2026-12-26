/**
 * CHAT-PHOTO-M: a client sends photos to the coach. The page, the line of unsent messages, the files' service and the api
 * module are the real ones. The phone (its folders, its library, what makes a picture small, one window at a time) and the
 * server are pretend ones that keep what they were given. "The app is closed": page and drain are gone, the line is read anew.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActionSheetIOS, Alert, DeviceEventEmitter, Keyboard, PanResponder, StyleSheet } from 'react-native';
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
  documentDirectory: 'file:///doc/', FileSystemUploadType: { BINARY_CONTENT: 0 }, makeDirectoryAsync: async () => undefined,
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
import { hydrateOutbox, releaseOutbox } from '../services/messageOutbox';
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


const obs = (what: string, v: unknown) => process.stdout.write(`LO-OBS ${what}: ${JSON.stringify(v)}\n`);
const drawn = (n: unknown): string[] => (Array.isArray(n) ? n.flatMap(drawn) : n && typeof n === 'object' ? [(n as { type: string }).type, ...drawn((n as { children: unknown }).children)] : []);
const turning = () => drawn(u.toJSON()).some((t) => /Activity/.test(t));

describe('LO the library', () => {
  it('LO1 photos that the phone still fetches from the cloud: the page shows it, Send waits for them', async () => {
    await open();
    choose(['1.heic', 900, 900], ['2.heic', 900, 900]);
    const assets = await mockPhone.library();
    let hand: () => void = () => undefined;
    mockPhone.library = async () => { await new Promise<void>((go) => { hand = go; }); return assets; };
    let seen = { spinner: false, plusOff: false };
    let free = false;
    let asked = 0;
    let went: unknown[] = [];
    try {
      await add();
      await later(20_000);
      seen = { spinner: turning(), plusOff: u.getByLabelText('Add photos').props.accessibilityState.disabled };
      await type('This is my plate');
      free = canSend();
      if (!seen.plusOff) { await press('Add photos'); await press('Photo library'); await later(400); }
      asked = mockPhone.asked.length;
      if (free) await send();
      await later(50);
      went = texts();
    } finally {
      await act(async () => hand());
    }
    await later(200);
    obs('cloud', { ...seen, canSendMeanwhile: free, libraryOpenedAgain: asked, went, trayAfter: tray(), box: box(), said: said() });
    expect([seen.spinner || seen.plusOff, free]).toEqual([true, false]);
  });

  it('LO2 one of three cannot be fetched (no signal): nothing of the others stays on the phone after a sign-out', async () => {
    await open();
    mockPhone.library = async () => { // MediaHandler.handleMultipleMedia: one after another; the first that fails ends it
      mockPhone.files.set('file:///cache/ImagePicker/one.heic', { w: 900, h: 900 });
      mockPhone.files.set('file:///cache/ImagePicker/two.heic', { w: 900, h: 900 });
      throw new Error('FailedToReadImageException');
    };
    await add();
    const before = [tray(), said(), left()];
    await act(async () => { await wipe('client-1'); authEvents.emit('logout'); });
    await later(100);
    obs('one of three not fetched', { before, leftAfterSignOut: left() });
    expect(left()).toBe(0);
  });
});

describe('LO on the way', () => {
  it('LO3 the signal goes after the first of three: Waiting, then all three in one message, the first not sent again, the words behind it', async () => {
    await open();
    await pick(3);
    mockServer.says.link = ['hold', 'hold'];
    await send();
    await act(async () => mockServer.held[0]());
    await later(50);
    const one = [...mockServer.out];
    await signal(false);
    await act(async () => mockServer.held[1]());
    await later(50);
    await type('after');
    await send();
    const waiting = [u.queryAllByText('Waiting to send').length, u.queryAllByText(/Sending…/).length, said()];
    await signal(true);
    await later(200);
    obs('signal in the middle', { one, waiting, out: mockServer.out, sent: mockServer.sent.map((m) => [m.body ?? '-', (m.photos as object[] | undefined)?.length ?? 0]) });
    expect(waiting).toEqual([2, 0, []]);
    expect(mockServer.sent.map((m) => [m.body ?? '-', (m.photos as object[] | undefined)?.length ?? 0])).toEqual([['-', 3], ['after', 0]]);
    expect(mockServer.out.filter((k) => k === 'put')).toHaveLength(3);
    expect([mockServer.rows.length, u.queryAllByText(/Sending…|Waiting to send|Not sent/).length]).toEqual([3, 0]);
  });

  it('LO4 the coach has left while a photo waits, and the client has a coach again: the row does not say Sending while nothing goes', async () => {
    await open();
    await pick(1);
    await signal(false);
    await send();
    mockServer.alone = true;
    mockServer.says.link = [{ status: 409, code: 'NO_COACH_ASSIGNED' }];
    await signal(true);
    await later(100);
    const gone = [!!u.queryByLabelText('Message text'), kept(), said()];
    mockServer.alone = false;
    await act(async () => mockPing.arrives());
    await later(5 * 60_000);
    const row = [!!u.queryByText(/Sending…/), !!u.queryByText('Waiting to send'), !!u.queryByText(/Not sent/), mockServer.sent.length];
    obs('coach left and came back', { gone, sendingWaitingNotSentSent: row, out: mockServer.out });
    expect(row[0] && row[3] === 0).toBe(false);
  });

  it('LO5 Delete from a menu that was opened while it waited, tapped when it already goes', async () => {
    await open();
    await pick(1);
    await signal(false);
    await send();
    const menu = await hold(/^Photo\. Long press/);
    mockServer.says.link = ['hold'];
    await signal(true);
    await menu.choose('Delete');
    await later(50);
    const during = [!!u.queryByText(/Sending…/), said()];
    await act(async () => mockServer.held[0]());
    await later(100);
    obs('Delete too late', { options: menu.options, during, sent: mockServer.sent.length, said: said() });
    expect(mockServer.rows).toHaveLength(2);
  });

  it('LO6 a new photo behind one that failed waits; Delete on the failed one lets it go; each goes once', async () => {
    await open();
    await pick(1);
    mockServer.says.link = [{ status: 503, code: 'messaging.photo.storage_unavailable' }];
    await send();
    await pick(2);
    await type('two');
    await send();
    const states = [u.queryAllByText('Not sent. Tap to send again').length, u.queryAllByText('Waiting to send').length];
    await (await hold(/^Photo\. Long press/)).choose('Delete');
    await later(100);
    obs('behind a failed one', { states, sent: texts(), kept: kept() });
    expect([states, texts(), mockServer.rows.length]).toEqual([[1, 1], ['two'], 2]);
  });
});

describe('LO the largest text', () => {
  type Glass = { width: number; height: number };
  /** As the phone draws it: a window nobody asked for is not there. */
  const drawn = (part: Part): Part => ({ ...part, type: part.type === 'RCTModalHostView' ? 'Modal' : part.type,
    children: (part.children ?? []).filter((c) => typeof c === 'string' || c.type !== 'RCTModalHostView' || c.props.visible).map((c) => (typeof c === 'string' ? c : drawn(c))) });
  const laid = (glass: Glass, fontScale: number) => {
    const all = onPhone([drawn(u.toJSON() as unknown as Part)], { ...glass, fontScale });
    const end = (p: { y: number; height: number }) => p.y + p.height;
    return { all, end, at: (is: string) => all.find(({ part }) => [part.props.accessibilityLabel, part.props.testID].includes(is))! };
  };


  it.each([[320, 568], [375, 667], [390, 844]])('LO7 %i by %i at 310 percent: the sheet and the row stay on the screen', async (width, height) => {
    await open();
    await pick(3);
    await type('Is this deep enough?');
    const page = laid({ width, height }, 3.1);
    const place = (is: string) => { const p = page.at(is); return p && [Math.round(p.x), Math.round(p.y), Math.round(p.width), Math.round(p.height)]; };
    const row = ['Add photos', 'Message text', 'Send message', 'photo-tray-0', 'Remove photo 3'].map((is) => [is, place(is)]);
    await press('Remove photo 1');
    await press('Add photos');
    const sheet = laid({ width, height }, 3.1);
    const s = ['photo-sheet', 'Photo library', 'Cancel'].map((is) => { const p = sheet.at(is); return [is, p && [Math.round(p.x), Math.round(p.y), Math.round(p.width), Math.round(p.height)]]; });
    obs(`310 percent ${width}x${height}`, { row, sheet: s });
    const cancel = sheet.at('Cancel');
    expect(cancel.y + cancel.height).toBeLessThanOrEqual(height);
    expect(sheet.at('photo-sheet').y).toBeGreaterThanOrEqual(0);
  });
});
