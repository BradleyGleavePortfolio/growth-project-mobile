/**
 * LO round 1 on CHAT-PHOTO-M: what the photo library copied for the chat is on the phone after the sign-out.
 *
 * expo-image-picker 56.0.25 (ios/MediaHandler.swift, handleMultipleMedia; ios/ImagePickerUtils.swift, asyncMap) copies the
 * chosen photos one after another to Caches/ImagePicker, the originals with place and time. When one of them cannot be
 * fetched from the cloud it rejects as a whole, and the copies made before it stay. The app is told no path, and
 * neither the sweep nor the sign-out looks in that folder. The phone's folders and its library are pretend ones here;
 * pickFromLibrary, makeSmall and the sign-out are the real ones.
 */
import type * as PhotosModule from '../chatPhotos';

const A = 'client-A';
const CACHE = 'file:///app/Library/Caches/';
const mockPhone = { files: new Set<string>(), uid: 'client-A', saved: new Map<string, string>(), library: (async () => ({ canceled: true, assets: null })) as () => Promise<object>, render: (async () => undefined) as () => Promise<void> };

jest.mock('../api', () => ({ __esModule: true, default: { post: async () => ({ data: {} }) }, usersApi: { updatePushToken: async () => ({ data: {} }) }, profileApi: {} }));
jest.mock('expo-image-picker', () => ({ UIImagePickerPreferredAssetRepresentationMode: { Current: 'current' }, launchImageLibraryAsync: () => mockPhone.library() }));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: () => ({ release: () => undefined, renderAsync: async () => { await mockPhone.render(); throw new Error('not reached'); } }) },
}));
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///app/Documents/', cacheDirectory: 'file:///app/Library/Caches/', FileSystemUploadType: { BINARY_CONTENT: 0 },
  makeDirectoryAsync: async () => undefined,
  copyAsync: async ({ to }: { to: string }) => { mockPhone.files.add(to); },
  getInfoAsync: async (f: string) => (mockPhone.files.has(f) ? { exists: true, size: 1 } : { exists: false }),
  deleteAsync: async (f: string) => { [...mockPhone.files].filter((k) => k.startsWith(f)).forEach((k) => mockPhone.files.delete(k)); },
  readDirectoryAsync: async (d: string) => [...mockPhone.files].filter((k) => k.startsWith(d)).map((k) => k.slice(d.length)),
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'id-1' }));
jest.mock('../../lib/userCache', () => ({ readUserCacheSync: () => (mockPhone.uid ? { id: mockPhone.uid } : null), readUserCache: async () => (mockPhone.uid ? { id: mockPhone.uid } : null), clearUserCache: async () => { mockPhone.uid = ''; } }));
jest.mock('../../tutorial/tutorialEvents', () => ({ emitTutorialSignal: jest.fn() }));
jest.mock('../sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('../../offline/sync/sync-engine', () => ({ deleteWorkoutLogsForUser: async () => 0, countQueuedWorkouts: async () => 0, pushQueuedWorkouts: async () => undefined }));
jest.mock('../../db/fastingDb', () => ({ getActiveFast: async () => null, getFastingHistory: async () => [] }));

const copied = (name: string) => { const file = `${CACHE}ImagePicker/${name}`; mockPhone.files.add(file); return file; };
const left = () => [...mockPhone.files].filter((f) => f.startsWith(CACHE));
const signOut = async () => {
  const out = (require('../authActions') as typeof import('../authActions')).signOut(A);
  await jest.advanceTimersByTimeAsync(30_000);
  await out;
};
let photos: typeof PhotosModule;
beforeEach(() => {
  jest.useFakeTimers();
  jest.resetModules();
  mockPhone.files.clear();
  mockPhone.uid = A;
  photos = require('../chatPhotos');
});
afterEach(() => { jest.useRealTimers(); });

it('one of three photos cannot be fetched from the cloud: the originals of the others are gone after the sign-out', async () => {
  mockPhone.library = async () => { copied('one.heic'); copied('two.heic'); throw new Error('Failed to read an image'); };
  await expect(photos.pickFromLibrary(3)).rejects.toThrow();
  await signOut();
  expect(left()).toEqual([]);
});

it('the app is closed while the first of three is made small: the originals are gone after the sign-out', async () => {
  mockPhone.library = async () => ({ canceled: false, assets: ['one.heic', 'two.heic', 'three.heic'].map((name) => ({ uri: copied(name), width: 3000, height: 4000 })) });
  mockPhone.render = () => new Promise<void>(() => undefined); // never ends: the app is closed here
  const [first] = await photos.pickFromLibrary(3);
  photos.makeSmall(A, first).catch(() => undefined); // ends by itself after 30 s, in the closed app nobody hears it
  jest.resetModules(); // opened again
  photos = require('../chatPhotos');
  await photos.sweep(A, () => false);
  await signOut();
  expect(left()).toEqual([]);
});
