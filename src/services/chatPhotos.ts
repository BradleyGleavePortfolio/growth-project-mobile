/**
 * CHAT-PHOTO-LINE-M: a photo of the coach and client chat while it is only on this phone, for both sides' pages.
 *
 * - pickFromLibrary() and makeSmall() bring one in (CHAT-PHOTO-M): a small JPEG written anew, the picker's file deleted.
 *   What a pick that fails or an app that is closed in the middle leaves goes too (services/pickedPhotos).
 * - keep() copies that JPEG to documentDirectory/chat-photos/<account id>/ under a random name. Only that NAME is ever
 *   saved: the path of the app's folder changes with an update.
 * - A file goes when nobody needs it. The line (services/messageOutbox) drops it when its message is on the server or
 *   leaves the line; a tray or a page that shows it holds it, and a held file goes when it is let go. What an app that
 *   was closed left behind goes at the next start (sweep), and a sign-out deletes the account's whole folder (wipe).
 * - upload() asks for a link and puts the bytes there. The link and the key are in memory only: never saved, never
 *   logged, never in an event or an error.
 */
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { copyAsync, createUploadTask, deleteAsync, documentDirectory, FileSystemUploadType, getInfoAsync, makeDirectoryAsync, readDirectoryAsync, type UploadTask } from 'expo-file-system/legacy';
import { MessagingApiError, messagingV2Api, threadBase, toMessagingError, type SentPhoto, type ThreadScope } from '../api/messagingV2Api';
import { readUserCacheSync } from '../lib/userCache';

export interface ChatPhoto {
  name: string;
  width: number;
  height: number;
  size: number;
}

/** The server takes at most three photos in a message. */
export const MAX_PHOTOS = 3;
const LONGEST_SIDE = 1600;
/** The server's limit (backend IMAGE_MAX_BYTES). */
const MAX_BYTES = 10_485_760;
/** The server's limit for a side, in pixels (backend ChatPhotoDto). */
const MAX_SIDE = 10_000;
const UPLOAD_MS = 60_000;
/** A little more than the longest seen on a busy iPhone with scripts/patch-expo-image-manipulator-priority.js (27 s, expo/expo#54734). */
const WRITE_MS = 30_000;
/** What writeAnew and makeSmall reject with when the phone's own step did not answer: an iPhone may hold such work back. */
export const TOO_SLOW = new Error('picture not written in time');
/** The server takes a key for ten minutes after its link; a photo that is up is not sent again within eight. */
const KEY_KEPT_MS = 8 * 60_000;
/** The code of an upload, or of the send after it, that broke because the app went to the back or the phone was locked: no failure. */
export const UPLOAD_PAUSED = 'messaging.photo.paused';

const folder = (account: string) => `${documentDirectory}chat-photos/${account}/`;
/** Where a kept photo is now, to show it. Never save it. */
export const uri = (account: string, name: string): string => folder(account) + name;

const held = new Set<string>();
/** Dropped while held: it goes when it is let go. */
const dropped = new Set<string>();
/** What is up already, by file: for which chat, under which key, and when its link was asked for. */
const up = new Map<string, { chat: string; key: string; asked: number }>();
const inAir = new Set<() => void>();

const erase = (path: string) => Promise.resolve().then(() => deleteAsync(path, { idempotent: true })).catch(() => undefined);
const sizeOf = async (path: string): Promise<number> => {
  const info = await getInfoAsync(path).catch(() => null);
  return info?.exists ? info.size : 0;
};

/** The picker's JPEG, kept for this account and held for the tray that asked. Rejects, with no file left, if the phone is full. */
export async function keep(account: string, from: string, width: number, height: number): Promise<ChatPhoto> {
  const name = `${randomUUID()}.jpg`;
  const to = uri(account, name);
  held.add(to);
  try {
    await makeDirectoryAsync(folder(account), { intermediates: true });
    await copyAsync({ from, to });
    const size = await sizeOf(to);
    if (size && held.has(to)) return { name, width, height, size }; // not held any more: a sign-out came in between
  } catch {
    // Said below: the system's own words hold the path.
  }
  held.delete(to);
  await erase(to);
  throw new Error('chat photo not kept');
}

/** The phone's own library, which asks no permission: `most` photos at most, in the order they were tapped. None: closed. */
export async function pickFromLibrary(most: number): Promise<string[]> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const picker = require('expo-image-picker') as typeof import('expo-image-picker'); // native code, first needed at a tap
  const chosen = await ((globalThis as any).__pick ?? picker.launchImageLibraryAsync)({
    mediaTypes: ['images'], allowsEditing: false, quality: 1, exif: false,
    preferredAssetRepresentationMode: picker.UIImagePickerPreferredAssetRepresentationMode.Current,
    allowsMultipleSelection: most > 1, selectionLimit: most, orderedSelection: true,
  });
  const files = chosen.canceled ? [] : chosen.assets.map((asset) => asset.uri);
  await Promise.all(files.splice(most).map(erase)); // never more than was asked for: nothing after this counts them
  return files;
}

/** PROFILE-PICTURE-M: one picture of the library through the phone's own square crop. Null: closed. */
export async function pickSquare(): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const picker = require('expo-image-picker') as typeof import('expo-image-picker');
  const chosen = await ((globalThis as any).__pick ?? picker.launchImageLibraryAsync)({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1, exif: false });
  return chosen.canceled ? null : chosen.assets[0]?.uri ?? null;
}

/**
 * The picker's file as a JPEG of its own, written anew from the pixels: place, time and camera data are gone, a screenshot
 * and an HEIC become a JPEG too. Never larger than it was. Null for a picture that cannot be read; rejects when the phone
 * is full. The picker's file goes in every case. One at a time: a photo of 48 megapixels takes 200 MB while it is open.
 * `square` (PROFILE-PICTURE-M): its middle, where a phone's own cropping did not make it a square.
 * IPHONE-PHOTO: it ends by itself after WRITE_MS, with TOO_SLOW; what is written after that goes.
 */
export async function writeAnew(from: string, longest: number, square = false): Promise<Written | null> {
  const written = write(from, longest, square);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(TOO_SLOW);
      void erase(from);
      void written.then((late) => late && erase(late.uri), () => undefined);
    }, WRITE_MS);
  });
  try {
    return await Promise.race([written, tooSlow]);
  } finally {
    clearTimeout(timer);
  }
}

type Written = { uri: string; width: number; height: number };
async function write(from: string, longest: number, square: boolean): Promise<Written | null> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const open: Array<{ release: () => void }> = [];
  const use = <T extends { release: () => void }>(it: T): T => { open.push(it); return it; };
  try {
    let image: import('expo-image-manipulator').ImageRef;
    try {
      const work = use(ImageManipulator.manipulate(from));
      image = use(await work.renderAsync());
      if (square && image.width !== image.height) {
        const side = Math.min(image.width, image.height);
        image = use(await work.crop({ originX: Math.floor((image.width - side) / 2), originY: Math.floor((image.height - side) / 2), width: side, height: side }).renderAsync());
      }
      const { width, height } = image;
      if (Math.max(width, height) > longest) image = use(await work.resize(width > height ? { width: longest } : { height: longest }).renderAsync());
    } catch {
      return null;
    }
    const { width, height } = image;
    return { uri: (await image.saveAsync({ compress: 0.75, format: SaveFormat.JPEG })).uri, width, height };
  } finally {
    open.forEach((it) => it.release());
    await erase(from);
  }
}

/** One photo of the library for the chat (writeAnew), kept for this account. */
export async function makeSmall(account: string, from: string): Promise<ChatPhoto | null> {
  const made = await writeAnew(from, LONGEST_SIDE);
  if (!made) return null;
  try {
    return await keep(account, made.uri, made.width, made.height);
  } finally {
    await erase(made.uri);
  }
}

/** A tray or a page needs these files: they stay until it lets them go. */
export function hold(account: string, names: string[]): void {
  names.forEach((name) => held.add(uri(account, name)));
}

export function letGo(account: string, names: string[]): void {
  for (const file of names.map((name) => uri(account, name))) {
    held.delete(file);
    if (dropped.delete(file)) void erase(file);
  }
}

/** Nobody sends these any more: the files go now, a held one when it is let go. */
export function drop(account: string, names: string[]): void {
  forgetUploads(account, names);
  for (const file of names.map((name) => uri(account, name))) {
    if (held.has(file)) dropped.add(file);
    else void erase(file);
  }
}

/** The files an app that was closed left behind: those of this account that `named` does not know and nobody holds. */
export async function sweep(account: string, named: (name: string) => boolean): Promise<void> {
  try {
    const names = await readDirectoryAsync(folder(account));
    drop(account, names.filter((name) => !named(name) && !held.has(uri(account, name))));
  } catch {
    // No folder: this account kept no photo here yet.
  }
}

/** Sign-out: the account's whole folder, held files too, and every upload still in the air. Never rejects. */
export async function wipe(account: string): Promise<void> {
  stopUploads();
  up.clear();
  for (const files of [held, dropped]) files.forEach((file) => file.startsWith(folder(account)) && files.delete(file));
  await erase(folder(account));
}

/** The next try of these photos asks for new links. */
export function forgetUploads(account: string, names: string[]): void {
  names.forEach((name) => up.delete(uri(account, name)));
}

export function stopUploads(): void {
  inAir.forEach((stop) => stop());
}

const noAnswer = () => toMessagingError(null);
/** Refused here as the server would: this file can never go. The words are the space chat's. */
const cannotGo = (code: string) => new MessagingApiError('http', 422, code, "This photo can't be used. Choose another one.");

/**
 * One photo to the server: the link, then one PUT of its bytes, 60 s at most while the app is in front. Answers what the
 * send needs; rejects with a MessagingApiError: the server's own refusal of the link, 'network' for no answer (with
 * UPLOAD_PAUSED when the app was in the back meanwhile), or a 422 for a file that can never go. `still` is asked after
 * each step: once it says no, nothing more goes out.
 */
export async function upload(
  scope: ThreadScope,
  account: string,
  { name, width, height }: ChatPhoto,
  still: () => boolean = () => readUserCacheSync()?.id === account,
): Promise<SentPhoto> {
  const file = uri(account, name);
  const chat = threadBase(scope);
  const asked = Date.now();
  const before = up.get(file);
  if (before?.chat === chat && asked - before.asked < KEY_KEPT_MS) return { key: before.key, width, height };
  const size = await sizeOf(file);
  if (!size) throw cannotGo('messaging.photo.gone');
  if (size > MAX_BYTES || Math.max(width, height) > MAX_SIDE) throw cannotGo('messaging.photo.too_large');

  let wasBack = AppState.currentState === 'background';
  let over = false;
  let task: UploadTask | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: () => void = () => undefined;
  const stopped = new Promise<null>((resolve) => {
    stop = () => {
      over = true; // also when the link is still asked for: there is no upload to stop yet, and none starts
      void task?.cancelAsync().catch(() => undefined);
      resolve(null);
    };
  });
  const count = () => {
    clearTimeout(timer);
    timer = setTimeout(stop, UPLOAD_MS);
  };
  // iPhone goes on with an upload while the app is in the back, so its time stands still there.
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'background') {
      wasBack = true;
      clearTimeout(timer);
    } else if (state === 'active' && wasBack) count();
  });
  if (!wasBack) count();
  inAir.add(stop);
  try {
    const link = await messagingV2Api.createPhotoUpload(scope, size);
    // Looked at again: iPhone closes the app when an upload starts from a file that is gone.
    if (!(await sizeOf(file)) || over || !still()) throw noAnswer();
    task = createUploadTask(link.upload_url, file, { httpMethod: 'PUT', uploadType: FileSystemUploadType.BINARY_CONTENT, headers: { 'Content-Type': 'image/jpeg' } });
    const answer = await Promise.race([task.uploadAsync().catch(() => null), stopped]);
    if (!answer || answer.status < 200 || answer.status > 299 || !still()) throw noAnswer();
    up.set(file, { chat, key: link.key, asked });
    return { key: link.key, width, height };
  } catch (err) {
    const error = toMessagingError(err);
    if (error.kind === 'http') throw error;
    // An answer that cannot be read is no answer either: 'contract' would say that the server has the message.
    throw wasBack ? new MessagingApiError('network', 0, UPLOAD_PAUSED, noAnswer().userMessage) : noAnswer();
  } finally {
    clearTimeout(timer);
    app.remove();
    inAir.delete(stop);
  }
}
