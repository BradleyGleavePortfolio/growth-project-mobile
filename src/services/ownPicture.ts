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
import { profilePictureApi, type OwnPicture } from '../api/profilePictureApi';
import { readUserCacheSync } from '../lib/userCache';
import { authEvents } from '../utils/authEvents';
import { pickSquare, TOO_SLOW, writeAnew } from './chatPhotos';
import { clearPicked, readsPicked } from './pickedPhotos';
import { learnPicture, mayAsk, noAnswerFrom, picturesKnown } from './profilePictures';

/** The largest a mark is drawn is 64 pt; the coach's picture also stands on the page an invite link opens. */
const SIDE = 800;
const UPLOAD_MS = 60_000;

interface Mine {
  account: string | null;
  own: OwnPicture | null;
  busy: null | 'checking' | 'removing' | 'switching';
  /** The picture on its way, from this phone. */
  coming: string | null;
  /** What went wrong: this phone could not read or keep the picture, or the server's answer. The page has the words. */
  trouble: 'unusable' | 'full' | Error | null;
}
const NOTHING: Mine = { account: null, own: null, busy: null, coming: null, trouble: null };
let mine = NOTHING;
let picking = false;
/** The read on its way: the parts of one page share it. A change or a sign-out drops it, its answer would be an old one. */
let reading: Promise<void> | null = null;
const pages = new Set<() => void>();
const set = (change: Partial<Mine>) => { if (change.busy) reading = null; mine = { ...mine, ...change }; pages.forEach((draw) => draw()); };
const listen = (draw: () => void) => { pages.add(draw); return () => { pages.delete(draw); }; };
readsPicked(() => ({ picking, files: mine.coming ? [mine.coming] : [] }));
const erase = (file: string) => Promise.resolve().then(() => deleteAsync(file, { idempotent: true })).catch(() => undefined);

/** The marks of this account follow; with `url` null there is a picture and no link just now: the last one stands. */
const learn = async (account: string, { picture }: OwnPicture) => {
  if (!picture || picture.url) await learnPicture(account, picture?.url ?? null);
};
const me = () => readUserCacheSync()?.id ?? null;
const still = (account: string) => mine.account === account && me() === account;

/** Read for this account; a read that fails leaves what was known. */
export function readOwnPicture(): Promise<void> {
  const account = me();
  if (!account || !mayAsk() || (mine.account === account && mine.busy)) return Promise.resolve();
  if (mine.account === account && reading) return reading;
  if (mine.account !== account) set({ ...NOTHING, account });
  const run: Promise<void> = profilePictureApi.own().then((own) => {
    if (!still(account) || reading !== run) return;
    picturesKnown();
    set({ own });
    void learn(account, own);
  }).catch(noAnswerFrom) // not read: the page offers nothing new until it is
    .finally(() => { if (reading === run) reading = null; });
  reading = run;
  return run;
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
    const from = await pickSquare();
    if (!from) return;
    if (!still(account)) { await erase(from); return; }
    set({ busy: 'checking', trouble: null });
    const small = await writeAnew(from, SIDE, true).catch((err) => { if (err === TOO_SLOW) throw err; return undefined; });
    if (small) made = small.uri;
    if (!still(account)) return;
    if (!small) { set({ trouble: small === null ? 'unusable' : 'full' }); return; }
    set({ coming: small.uri });
    const own = await send(account, small.uri);
    if (!own || !still(account)) return;
    await learn(account, own); // the page goes from the phone's file to the kept one in one step
    if (still(account)) set({ own });
  } catch (err) {
    if (still(account)) set({ trouble: err instanceof Error ? err : new Error('picture') });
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
    if (still(account)) set({ trouble: err instanceof Error ? err : new Error('picture') });
  } finally {
    if (mine.account === account) set({ busy: null });
  }
}
export const removeOwnPicture = (): Promise<void> => change('removing', profilePictureApi.remove);
/** The switch moves at once and goes back when the server did not hear it. A lost answer: the own picture says what it holds. */
export async function showOwnPicture(on: boolean): Promise<void> {
  const before = mine.own;
  if (!before || mine.busy) return;
  set({ own: { ...before, show_in_community: on } });
  await change('switching', () => profilePictureApi.showInCommunity(on).catch(async (err) => {
    const own = err instanceof CommunityApiError && err.status === 0 ? await profilePictureApi.own() : null;
    if (own?.show_in_community !== on) throw err;
    return own;
  }));
  if (mine.trouble && mine.own) set({ own: { ...mine.own, show_in_community: before.show_in_community } });
}

/** The page closed: what went wrong was read there and does not stand on the next one. */
export const forgetTrouble = (): void => { if (mine.trouble) set({ trouble: null }); };

/** This account's own picture, read when the page opens. */
export function useOwnPicture(): Mine {
  const now = useSyncExternalStore(listen, () => mine);
  useEffect(() => { void readOwnPicture(); }, []);
  return now;
}
try {
  authEvents.on('logout', () => { const file = mine.coming; reading = null; mine = NOTHING; set({}); if (file) void erase(file); });
} catch {
  // A test double without named events.
}
