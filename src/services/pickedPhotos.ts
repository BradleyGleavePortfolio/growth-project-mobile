/**
 * CHAT-PHOTO-M: the copies the phone's photo library leaves in the app's cache (Caches/ImagePicker), and the pictures the
 * coach chat makes small there (Caches/ImageManipulator).
 *
 * Who picked a photo deletes its copy (chatPhotos, spaceChatPhotos, mealPhoto). What nobody deletes is left by a pick that
 * failed in the middle, because the library then names no file, and by an app that was closed: for the coach chat these are
 * originals, with their place and time. They go here: at the start of the app (App.tsx), after each pick for the coach chat
 * and at every sign-out. Each door says what it still reads, and that stays. Nobody waits for it, and it never rejects.
 * CUPBOARD-KEY-M: at a sign-out also the copies of files a coach picked (Caches/DocumentPicker: a list of addresses, a PDF), the
 * money file made for taxes (Caches/money-exports, lib/money/csvFile) and the voice notes that were recorded and not sent (expo-audio:
 * Caches/ExpoAudio on an iPhone, cache/Audio on Android), and on Android each picture that was loaded (coach chat, meals), which
 * React Native's Image keeps in cache/image_cache (Fresco; it makes its folders anew with the next picture). At the start and
 * after a pick they stay: an upload may read one.
 */
import { cacheDirectory, deleteAsync, readDirectoryAsync } from 'expo-file-system/legacy';
import { authEvents } from '../utils/authEvents';

/** `picking`: a pick is open, and nobody can name its files yet. `files`: what is still to be read. */
type Reader = () => { picking: boolean; files: string[] };
const readers: Reader[] = [];
/** For each door that opens the library or the camera. */
export const readsPicked = (reader: Reader): void => { readers.push(reader); };

const nameOf = (file: string) => file.slice(file.lastIndexOf('/') + 1);

/** Signed out, the copy of a pick that is still open goes too: its door lets it go when it ends. */
export async function clearPicked(signedOut = false): Promise<void> {
  for (const folder of ['ImagePicker/', 'ImageManipulator/', ...(signedOut ? ['DocumentPicker/', 'money-exports/', 'ExpoAudio/', 'Audio/', 'image_cache/'] : [])]) {
    try {
      const names = await readDirectoryAsync(`${cacheDirectory}${folder}`);
      const doors = readers.map((door) => door()); // asked after the wait: a file that came since is not among the names
      if (!signedOut && doors.some((door) => door.picking)) return;
      const read = new Set(doors.flatMap((door) => door.files.map(nameOf)));
      await Promise.all(names.filter((name) => !read.has(name)).map((name) => deleteAsync(`${cacheDirectory}${folder}${name}`, { idempotent: true })));
    } catch {
      // No such folder, or a file the phone will not erase: it goes the next time.
    }
  }
}
try {
  authEvents.on('logout', () => { void clearPicked(true); }); // what the doors held is let go by then: this waits first
} catch {
  // A test double without named events.
}
