/**
 * CHAT-PHOTO-M, B2 of LO and C3 of LS: what the photo library left in the app's cache goes, and never a file that is still
 * read. The three doors that open the library are the real ones: the tray of the coach chat, the space chat's photos and the
 * meal photo. The phone's folders, its library and the server are pretend ones that keep what they were given.
 */
import { Alert } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';

const mockPicker = 'file:///app/Library/Caches/ImagePicker/';
const mockPhone = {
  files: new Set<string>(), library: (async () => ({ canceled: true, assets: null })) as () => Promise<object>,
  refuses: '', never: false, sent: [] as string[], put: 200, link: undefined as Promise<void> | undefined, minutes: 10,
};
jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Current: 'current', Compatible: 'compatible' },
  launchImageLibraryAsync: () => mockPhone.library(),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: () => ({ release: () => undefined, renderAsync: async () => ({ width: 900, height: 900, release: () => undefined, saveAsync: async () => {
    const uri = 'file:///app/Library/Caches/ImageManipulator/made.jpg';
    mockPhone.files.add(uri);
    return { uri };
  } }) }) },
}));
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///app/Documents/', cacheDirectory: 'file:///app/Library/Caches/', FileSystemUploadType: { BINARY_CONTENT: 0 },
  makeDirectoryAsync: async () => undefined,
  copyAsync: async ({ to }: { to: string }) => { mockPhone.files.add(to); },
  getInfoAsync: async (f: string) => (mockPhone.files.has(f) ? { exists: true, size: 1000 } : { exists: false }),
  deleteAsync: async (f: string) => {
    if (mockPhone.never) await new Promise(() => undefined);
    if (mockPhone.refuses && f.endsWith(mockPhone.refuses)) throw new Error('this phone says no');
    [...mockPhone.files].filter((k) => k.startsWith(f)).forEach((k) => mockPhone.files.delete(k));
  },
  readDirectoryAsync: async (d: string) => {
    const names = [...mockPhone.files].filter((k) => k.startsWith(d)).map((k) => k.slice(d.length));
    if (!names.length) throw new Error('no such folder');
    return names;
  },
  uploadAsync: async (_link: string, f: string) => { mockPhone.sent.push(mockPhone.files.has(f) ? f.replace(/.*\//, '') : 'a file that is gone'); return { status: mockPhone.put }; },
}));
jest.mock('../api', () => ({
  __esModule: true,
  default: {
    post: async () => { await mockPhone.link; return { data: { upload_url: 'https://store.example.org/up', key: 'k1', expires_at: new Date(Date.now() + mockPhone.minutes * 60_000).toISOString() } }; },
    get: async () => ({ data: {} }), put: async () => ({ data: {} }), delete: async () => ({ data: {} }),
  },
}));
jest.mock('../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] };
  return { cacheStorage: store, prefsStorage: store };
});
jest.mock('../../store/clientStore', () => ({ useClientStore: { getState: () => ({ selectedDate: '2026-12-26' }) } }));
jest.mock('../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'me-1' }) }));
jest.mock('../sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));

import { useChatPhotoTray, type PhotoTray } from '../../components/messaging/ChatPhotoAdd';
import { registerChatTransport } from '../../components/community/space-chat/one-to-one/chatTransports';
import { pickSpacePhoto, retrySpacePhoto, useSpacePhotos } from '../../components/community/space-chat/spaceChatPhotos';
import { authEvents } from '../../utils/authEvents';
import { chooseMealPhoto, mealPhotoAfterSave } from '../../utils/log/mealPhoto';
import { clearPicked } from '../pickedPhotos';

const settle = () => act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => { setTimeout(r, 0); }); });
const copied = (...names: string[]) => { names.forEach((name) => mockPhone.files.add(mockPicker + name)); return { canceled: false, assets: names.map((name) => ({ uri: mockPicker + name, width: 900, height: 900, mimeType: 'image/jpeg' })) }; };
const cache = () => [...mockPhone.files].filter((f) => f.includes('/Caches/')).map((f) => f.replace(/.*\//, '')).sort();
let alerts: jest.SpyInstance;
let offs: Array<() => void>;
let tray: { current: PhotoTray };

/** A pick for the coach chat; the library ends it as told. */
const chatPick = async (end: () => object) => { mockPhone.library = async () => end(); await act(async () => tray.current.add()); await settle(); };
/** Three were chosen and the second cannot be fetched: the library has copied the first, and names no file. */
const chatPickFails = () => chatPick(() => { copied('left.heic'); throw new Error('Failed to read an image'); });
/** A gate: what waits for it, and what opens it. */
const gate = () => { let go: () => void = () => undefined; const shut = new Promise<void>((r) => { go = r; }); return { shut, go }; };

beforeEach(async () => {
  Object.assign(mockPhone, { files: new Set(), library: async () => ({ canceled: true, assets: null }), refuses: '', never: false, sent: [], put: 200, link: undefined, minutes: 10 });
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  alerts = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  offs = [registerChatTransport('dm', {
    send: async () => ({ id: 's1' }), onRefused: () => undefined, reread: () => undefined,
    issueUploadLink: async () => ({ url: 'https://store.example.org/up', key: 'k1', expiresAt: Date.now() + 600_000 }), createPhoto: async () => ({ id: 's2' }),
  })];
  const page = await renderHook(() => useChatPhotoTray('me-1', 'client:coach', false));
  tray = page.result;
});
afterEach(async () => {
  Object.assign(mockPhone, { refuses: '', never: false });
  await act(async () => { authEvents.emit('logout'); });
  await settle();
  offs.forEach((off) => off());
  alerts.mockRestore();
  expect(mockPhone.sent).not.toContain('a file that is gone'); // iPhone closes the app when an upload starts from such a file
});

const spaceRow = async () => (await renderHook(() => useSpacePhotos('dm:t-1', 'me-1', true, [], false))).result.current.rows[0];
const meal = () => mealPhotoAfterSave({ date: '2026-12-26', meal_type: 'lunch' }, 'entry-1');
/** Each door with a file it still reads, and what it does with it after that. */
const DOORS: Array<[string, () => Promise<() => unknown>]> = [
  ['a photo of the space chat that was not sent and waits for Try again', async () => {
    mockPhone.library = async () => copied('theirs.jpg');
    mockPhone.put = 500;
    await pickSpacePhoto('dm:t-1', 'me-1', true);
    await settle();
    mockPhone.put = 200;
    return async () => retrySpacePhoto((await spaceRow()).id);
  }],
  ['a meal photo that waits for its food', async () => {
    mockPhone.library = async () => copied('theirs.jpg');
    mockPhone.minutes = -1; // its link has run out when the food comes: the file goes up again
    await chooseMealPhoto('lunch', 'library');
    return meal;
  }],
  ['a meal photo that goes up again for a food just saved', async () => {
    mockPhone.library = async () => copied('theirs.jpg');
    mockPhone.minutes = -1;
    await chooseMealPhoto('lunch', 'library');
    const link = gate();
    mockPhone.link = link.shut;
    meal();
    await settle();
    return link.go;
  }],
];
/** A pick of another door that is still open: its copy is there, and nobody can name it yet. */
const OPEN: Array<[string, () => Promise<unknown>]> = [
  ['the space chat', () => pickSpacePhoto('dm:t-1', 'me-1', true)],
  ['a meal', () => chooseMealPhoto('lunch', 'library')],
];
const opened = async (pick: () => Promise<unknown>) => {
  const { shut, go } = gate();
  mockPhone.library = async () => { const chosen = copied('theirs.jpg'); await shut; return chosen; };
  const done = pick();
  await settle();
  return async () => { go(); await done; await settle(); };
};

describe('at the start of the app and after a pick for the coach chat', () => {
  it('what a closed app or a pick that failed in the middle left goes, in both folders, and the photos kept for the chat stay', async () => {
    copied('one.heic', 'two.heic');
    mockPhone.files.add('file:///app/Library/Caches/ImageManipulator/made.jpg');
    mockPhone.files.add('file:///app/Library/Caches/other.bin');
    mockPhone.files.add('file:///app/Documents/chat-photos/me-1/kept.jpg');
    await clearPicked();
    expect([...mockPhone.files]).toEqual(['file:///app/Library/Caches/other.bin', 'file:///app/Documents/chat-photos/me-1/kept.jpg']);
    mockPhone.files.delete('file:///app/Library/Caches/other.bin');
    await chatPickFails();
    expect([cache(), alerts.mock.calls]).toEqual([[], [['Photo not added', 'The request could not be completed. Try again in a moment.']]]);
    await expect(clearPicked()).resolves.toBeUndefined(); // no such folder
  });

  it.each(DOORS)('%s keeps its file, and can still use it', async (_name, opens) => {
    const use = await opens();
    const before = mockPhone.sent.length;
    await chatPickFails();
    await clearPicked();
    expect(cache()).toEqual(['theirs.jpg']);
    await use();
    await settle();
    expect(mockPhone.sent.slice(before)).toEqual(['theirs.jpg']);
  });

  it.each(OPEN)('a pick for %s that is still open: nothing goes until it has its file, and what is left goes after the next pick', async (_name, pick) => {
    const end = await opened(pick);
    await chatPickFails();
    await clearPicked();
    expect(cache()).toEqual(['left.heic', 'theirs.jpg']);
    await end();
    expect([mockPhone.sent, mockPhone.files.has(`${mockPicker}theirs.jpg`)]).toEqual([['theirs.jpg'], true]);
    await chatPick(() => ({ canceled: true, assets: null }));
    expect(cache()).toEqual(['theirs.jpg']);
  });
});

it('a pick for the coach chat that is still open keeps its copies when the app draws itself anew, and its photos come into the tray', async () => {
  const { shut, go } = gate();
  mockPhone.library = async () => { const chosen = copied('one.heic', 'two.heic'); await shut; return chosen; };
  await act(async () => tray.current.add());
  await clearPicked();
  expect([cache(), tray.current.making]).toEqual([['one.heic', 'two.heic'], 1]);
  go();
  await settle();
  expect([tray.current.photos.length, tray.current.making, cache()]).toEqual([2, 0, []]);
});

describe('at a sign-out', () => {
  const signOut = async () => { await act(async () => { authEvents.emit('logout'); }); await settle(); };

  it.each(DOORS)('%s: no original and no file of anybody is left, and nothing starts from a file that is gone', async (_name, opens) => {
    const use = await opens();
    copied('left.heic');
    await signOut();
    if (_name.includes('just saved')) use();
    await settle();
    expect(cache()).toEqual([]);
  });

  it.each(OPEN)('a pick for %s that is still open: its copy and what was left go, and it sends nothing when it ends', async (_name, pick) => {
    const end = await opened(pick);
    copied('left.heic');
    await signOut();
    expect(cache()).toEqual([]);
    await end();
    expect([cache(), mockPhone.sent]).toEqual([[], []]);
  });

  it('three photos of the coach chat still come from the library: when they are there they go, and nothing is said', async () => {
    const { shut, go } = gate();
    mockPhone.library = async () => { copied('one.heic'); await shut; copied('two.heic'); throw new Error('Failed to read an image'); };
    await act(async () => tray.current.add());
    await signOut();
    expect(cache()).toEqual([]);
    go();
    await settle();
    expect([cache(), alerts.mock.calls]).toEqual([[], []]);
  });
});

describe('a phone that will not erase', () => {
  it('one file refused: the others go, nobody hears of it, and the next pick works', async () => {
    copied('one.heic', 'two.heic', 'three.heic');
    mockPhone.refuses = 'two.heic';
    await expect(clearPicked()).resolves.toBeUndefined();
    expect(cache()).toEqual(['two.heic']);
    await chatPick(() => copied('next.heic'));
    expect([tray.current.photos.length, tray.current.making, alerts.mock.calls]).toEqual([1, 0, []]);
  });

  it('an answer that never comes: the sentence of the failed pick comes at once, and another pick can begin', async () => {
    mockPhone.never = true;
    await chatPickFails();
    expect([alerts.mock.calls.length, tray.current.making]).toEqual([1, 0]);
    const library = jest.fn(() => ({ canceled: true, assets: null }));
    await chatPick(library);
    expect(library).toHaveBeenCalledTimes(1);
  });
});
