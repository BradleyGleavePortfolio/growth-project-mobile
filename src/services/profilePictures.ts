/**
 * PROFILE-PICTURE-M: the profile pictures this phone shows. The server sends a link that ends and is a new one at every
 * read, so a picture is kept under its KEY, which is the link without its signature: a list that is read again draws the
 * same file, nothing flickers and nothing loads twice, and with no signal the last one stands. The links are never saved
 * here, never logged. The files are in the app's cache and go at every sign-out.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { cacheDirectory, deleteAsync, downloadAsync, makeDirectoryAsync, moveAsync, readDirectoryAsync } from 'expo-file-system/legacy';
import { authEvents } from '../utils/authEvents';

const folder = `${cacheDirectory}ProfilePictures/`;
/** More than this and the folder starts anew: nobody looks at so many people. */
const MOST = 400;
const AGAIN_MS = 60_000;

/** The file a link's picture is kept in; null for anything that is no secure link. */
export function pictureName(link: string | null | undefined): string | null {
  const path = /^https:\/\/[^/?#]+\/([^?#]+)/.exec(link ?? '')?.[1];
  return path ? `${path.replace(/\.jpe?g$/i, '').replace(/[^A-Za-z0-9]+/g, '-').slice(-150)}.jpg` : null;
}

const there = new Set<string>();
const coming = new Set<string>();
const missed = new Map<string, { link: string; at: number }>();
const pages = new Set<() => void>();
let life = 0; // moves on at every sign-out: what comes for the last account is not kept
let listed: Promise<void> | undefined;
let cleared: Promise<unknown> = Promise.resolve(); // the next account's folder is made after the last one's is gone

const draw = () => pages.forEach((page) => page());
const listen = (page: () => void) => { pages.add(page); return () => { pages.delete(page); }; };
const erase = (path: string) => Promise.resolve().then(() => deleteAsync(path, { idempotent: true })).catch(() => undefined);

/** What an earlier start of the app left here, once. */
const list = () => (listed ??= (async () => {
  const mine = life;
  try {
    await cleared;
    await makeDirectoryAsync(folder, { intermediates: true });
    const names = (await readDirectoryAsync(folder)).filter((name) => name.endsWith('.jpg'));
    if (mine !== life) return;
    if (names.length > MOST) await Promise.all(names.map((name) => erase(folder + name)));
    else if (names.length) { names.forEach((name) => there.add(name)); draw(); }
  } catch {
    // No folder: every picture comes anew.
  }
})());

async function bring(name: string, link: string): Promise<void> {
  const before = missed.get(name);
  if (coming.has(name) || (before?.link === link && Date.now() - before.at < AGAIN_MS)) return;
  coming.add(name);
  const mine = life;
  const half = `${folder}${name}.${mine}.part`;
  try {
    await list();
    if (there.has(name) || mine !== life) return;
    const answer = await downloadAsync(link, half);
    if (answer.status !== 200) throw new Error('no picture');
    if (mine !== life) return;
    await moveAsync({ from: half, to: folder + name });
    if (mine !== life) { void erase(folder + name); return; }
    missed.delete(name);
    there.add(name);
    draw();
  } catch {
    if (mine === life) missed.set(name, { link, at: Date.now() });
  } finally {
    void erase(half);
    if (mine === life) coming.delete(name);
  }
}

/** The picture behind this link as a file of this phone, or null while there is none: then the initials stand. */
export function usePicture(link: string | null | undefined): { uri: string; lost: () => void } | null {
  const name = pictureName(link);
  const here = useSyncExternalStore(listen, () => !!name && there.has(name));
  useEffect(() => { if (name && link && !here) void bring(name, link); }, [name, link, here]);
  // `lost`: the phone cleared its cache under the app, or the file is no picture.
  return name && here ? { uri: folder + name, lost: () => {
    if (!there.delete(name)) return;
    missed.set(name, { link: link ?? '', at: Date.now() });
    void erase(folder + name);
    draw();
  } } : null;
}

/** Sign-out: every picture of everybody, and what is still on its way. Never rejects. */
export async function clearPictures(): Promise<void> {
  life += 1;
  listed = undefined;
  [there, coming].forEach((names) => names.clear());
  missed.clear();
  draw();
  cleared = erase(folder);
  await cleared;
}
try {
  authEvents.on('logout', () => { void clearPictures(); });
} catch {
  // A test double without named events.
}
