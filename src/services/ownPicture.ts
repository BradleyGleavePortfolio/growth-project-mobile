/**
 * PROFILE-PICTURE-M: this account's own profile picture, for You and for the coach's Settings. In memory only.
 *
 * The phone's own library (no permission), its own square crop, then a small JPEG written anew (chatPhotos.writeAnew: no
 * place, no time), a link, one upload, and the save. The server looks at the picture before it saves it, and a picture it
 * refuses leaves the one before. All of this goes on when the page is left; a sign-out stops it. Every file made on the
 * way goes, whatever happens.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { deleteAsync, FileSystemUploadType, getInfoAsync, uploadAsync } from 'expo-file-system/legacy';
import { CommunityApiError } from '../api/apiCall';
import { describeCommunityFailure } from '../api/communityErrors';
import { profilePictureApi, type OwnPicture } from '../api/profilePictureApi';
import { readUserCacheSync } from '../lib/userCache';
import { authEvents } from '../utils/authEvents';
import { writeAnew } from './chatPhotos';
import { clearPicked, readsPicked } from './pickedPhotos';
import { learnPicture } from './profilePictures';

/** The largest a mark is drawn is 64 pt; the coach's picture also stands on the page an invite link opens. */
const SIDE = 800;
const UPLOAD_MS = 60_000;

export const PICTURE_WORDS = {
  refused: "This photo can't be used. It didn't pass the automatic check.",
  unusable: "This photo can't be used. Choose another one.",
  noAnswer: 'Pictures cannot be checked right now. Yours was not saved. Try again in a minute.',
  notSaved: 'The request could not be completed. Try again in a moment.',
  full: 'Free up some space on the device if it is full, then try again.',
};

interface Mine {
  account: string | null;
  own: OwnPicture | null;
  busy: null | 'checking' | 'removing' | 'switching';
  /** The picture on its way, from this phone. */
  coming: string | null;
  trouble: string | null;
}
const NOTHING: Mine = { account: null, own: null, busy: null, coming: null, trouble: null };
let mine = NOTHING;
let picking = false;
const pages = new Set<() => void>();
const set = (change: Partial<Mine>) => { mine = { ...mine, ...change }; pages.forEach((draw) => draw()); };
const listen = (draw: () => void) => { pages.add(draw); return () => { pages.delete(draw); }; };
readsPicked(() => ({ picking, files: mine.coming ? [mine.coming] : [] }));
const erase = (file: string) => Promise.resolve().then(() => deleteAsync(file, { idempotent: true })).catch(() => undefined);

/** The marks of this account follow; with `url` null there is a picture and no link just now: the last one stands. */
const learn = async (account: string, { picture }: OwnPicture) => {
  if (!picture || picture.url) await learnPicture(account, picture?.url ?? null);
};
const me = () => readUserCacheSync()?.id ?? null;
const still = (account: string) => mine.account === account && me() === account;

/** What went wrong, in the words a community photo has today where they fit. */
function wordsFor(err: unknown): string {
  const status = err instanceof CommunityApiError ? err.status : -1;
  const code = ((err as { cause?: { response?: { data?: { code?: unknown } } } })?.cause?.response?.data)?.code;
  // The describer also puts the 911 and 988 line first when the check was worried about the person.
  if (code === 'PHOTO_NOT_ALLOWED') return describeCommunityFailure(err, 'send_photo').message.replace("This photo can't be posted.", "This photo can't be used.");
  if (code === 'profile.picture.not_jpeg' || code === 'profile.picture.too_large' || code === 'profile.picture.has_location') return PICTURE_WORDS.unusable;
  if (status === 0 || status === 429) return describeCommunityFailure(err, 'send_photo').message;
  return status === 503 ? PICTURE_WORDS.noAnswer : PICTURE_WORDS.notSaved;
}

/** Read for this account; a read that fails leaves what was known. */
export async function readOwnPicture(): Promise<void> {
  const account = me();
  if (!account || (mine.account === account && mine.busy)) return;
  if (mine.account !== account) set({ ...NOTHING, account });
  try {
    const own = await profilePictureApi.own();
    if (!still(account) || mine.busy) return;
    set({ own });
    void learn(account, own);
  } catch {
    // Not read: the page offers nothing new until it is.
  }
}

async function send(account: string, file: string): Promise<OwnPicture | null> {
  const size = await getInfoAsync(file).then((info) => (info.exists ? info.size : 0));
  const link = await profilePictureApi.uploadLink(size);
  // Looked at again: iPhone closes the app when an upload starts from a file that is gone.
  if (!still(account) || !(await getInfoAsync(file)).exists) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const put = await Promise.race([
    uploadAsync(link.upload_url, file, { httpMethod: 'PUT', uploadType: FileSystemUploadType.BINARY_CONTENT, headers: { 'Content-Type': 'image/jpeg' } }).catch(() => null),
    new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), UPLOAD_MS); }),
  ]);
  clearTimeout(timer);
  if (!still(account)) return null;
  if (!put) throw new CommunityApiError('network', 0, 'offline', { isAxiosError: true });
  if (put.status < 200 || put.status > 299) throw new CommunityApiError('server', put.status, 'picture not uploaded');
  try {
    return await profilePictureApi.save(link.key);
  } catch (err) {
    // The answer was lost, the picture may be saved: the same key once more says so, and saves nothing twice.
    if (!(err instanceof CommunityApiError) || err.status !== 0 || !still(account)) throw err;
    return profilePictureApi.save(link.key);
  }
}

/** The library with its square crop, then the whole way. What did not work is said on the page. */
export async function addOwnPicture(): Promise<void> {
  const account = me();
  if (!account || picking || mine.busy || mine.account !== account) return;
  picking = true;
  let made: string | undefined;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const picker = require('expo-image-picker') as typeof import('expo-image-picker'); // native code, first needed at a tap
    const chosen = await picker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1, exif: false });
    const from = chosen.canceled ? null : chosen.assets[0]?.uri;
    if (!from) return;
    if (!still(account)) { await erase(from); return; }
    set({ busy: 'checking', trouble: null });
    const small = await writeAnew(from, SIDE, true).catch(() => undefined);
    if (small) made = small.uri;
    if (!still(account)) return;
    if (!small) { set({ trouble: small === null ? PICTURE_WORDS.unusable : PICTURE_WORDS.full }); return; }
    set({ coming: small.uri });
    const own = await send(account, small.uri);
    if (!own || !still(account)) return;
    await learn(account, own); // the page goes from the phone's file to the kept one in one step
    if (still(account)) set({ own });
  } catch (err) {
    if (still(account)) set({ trouble: wordsFor(err) });
  } finally {
    picking = false;
    if (mine.account === account) set({ busy: null, coming: null });
    if (made) await erase(made);
    void clearPicked();
  }
}

async function change(busy: 'removing' | 'switching', ask: () => Promise<OwnPicture>): Promise<void> {
  const account = me();
  if (!account || mine.busy || mine.account !== account) return;
  set({ busy, trouble: null });
  try {
    const own = await ask();
    if (!still(account)) return;
    await learn(account, own);
    set({ own });
  } catch (err) {
    if (still(account)) set({ trouble: wordsFor(err) });
  } finally {
    if (mine.account === account) set({ busy: null });
  }
}
export const removeOwnPicture = (): Promise<void> => change('removing', profilePictureApi.remove);
/** The switch moves at once and goes back when the server did not hear it. */
export async function showOwnPicture(on: boolean): Promise<void> {
  const before = mine.own;
  if (!before || mine.busy) return;
  set({ own: { ...before, show_in_community: on } });
  await change('switching', () => profilePictureApi.showInCommunity(on));
  if (mine.trouble && mine.own) set({ own: { ...mine.own, show_in_community: before.show_in_community } });
}

/** This account's own picture, read when the page opens. `on`: the server knows pictures. */
export function useOwnPicture(on: boolean): Mine {
  const now = useSyncExternalStore(listen, () => mine);
  useEffect(() => { if (on) void readOwnPicture(); }, [on]);
  return now;
}
try {
  authEvents.on('logout', () => { const file = mine.coming; mine = NOTHING; set({}); if (file) void erase(file); });
} catch {
  // A test double without named events.
}
