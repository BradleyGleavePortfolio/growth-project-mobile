/**
 * PROFILE-PICTURE-M: the profile pictures this phone shows (jobs' contract: GET /me/people-pictures, and `avatar_url` on
 * the rows of a community).
 *
 * - The server's link ends after minutes and is a new one at every read, so a picture is kept under its KEY, the link
 *   without its query: a list that is read again draws the same file, nothing flickers and nothing loads twice.
 * - Who may see whom is the server's alone. A mark names a person; the ids of a page go out in one call. Who is not in the
 *   answer has no picture here any more, its file goes at once. With no answer the last one stands, or the initials.
 * - `people.json` beside the files says whose they are, so they stand with no signal too. It holds ids and file names,
 *   never a link. Everything is in the app's cache and goes at every sign-out.
 * - Nothing is asked for at the start of the app: the first page with a person on it asks. A server that knows no pictures
 *   says so once (404) and is not asked again until the app is opened anew; every page is as it was before.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { cacheDirectory, deleteAsync, downloadAsync, makeDirectoryAsync, moveAsync, readAsStringAsync, readDirectoryAsync, writeAsStringAsync } from 'expo-file-system/legacy';
import { authEvents } from '../utils/authEvents';

export type AskForPeople = (ids: string[]) => Promise<Record<string, string>>;

const folder = `${cacheDirectory}ProfilePictures/`;
const index = `${folder}people.json`;
/** The server's limit for one call. */
const AT_ONCE = 100;
/** More people than this and the folder starts anew. */
const MOST = 400;
const FRESH_MS = 10 * 60_000;
const AGAIN_MS = 60_000;

/** The file a link's picture is kept in; null for anything that is no secure link. */
export function pictureName(link: string | null | undefined): string | null {
  const path = /^https:\/\/[^/?#]+\/([^?#]+)/.exec(link ?? '')?.[1];
  return path ? `${path.replace(/\.jpe?g$/i, '').replace(/[^A-Za-z0-9]+/g, '-').slice(-150)}.jpg` : null;
}

/** Whose pictures these are; null while the server knows none. */
let account: string | null = null;
let ask: AskForPeople | null = null;
/** Whether this server knows pictures: null until it has answered. */
let knows: boolean | null = null;
/** Each person asked about: the file of their picture, or none, and when the server last said so. */
const people = new Map<string, { name: string | null; at: number }>();
/** How often the server has said something of a person: the last word counts, whichever picture is here first. */
const said = new Map<string, number>();
const there = new Set<string>();
const coming = new Map<string, Promise<void>>();
const missed = new Map<string, { link: string; at: number }>();
const queue = new Set<string>();
const pages = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let round = 0; // moves on when every mark on the page has to ask again
let out = false; // from a sign-out to the next account: pages that are still up load nothing again
let life = 0; // moves on at every sign-out: what comes for the last account is not kept
let listed: Promise<void> | undefined;
let cleared: Promise<unknown> = Promise.resolve(); // the next account's folder is made after the last one's is gone
let writing: Promise<unknown> = Promise.resolve();

const draw = () => pages.forEach((page) => page());
const listen = (page: () => void) => { pages.add(page); return () => { pages.delete(page); }; };
const erase = (path: string) => Promise.resolve().then(() => deleteAsync(path, { idempotent: true })).catch(() => undefined);

const readIndex = async (): Promise<{ account: string; people: Record<string, string> } | null> => {
  try {
    return JSON.parse(await readAsStringAsync(index));
  } catch {
    return null;
  }
};

/** What an earlier start of the app left here, once: the pictures of `people.json`. Every other file goes. */
const list = () => (listed ??= (async () => {
  const mine = life;
  await cleared;
  try {
    await makeDirectoryAsync(folder, { intermediates: true });
    const names = (await readDirectoryAsync(folder)).filter((name) => name !== 'people.json');
    const left = names.length && names.length <= MOST ? await readIndex() : null;
    if (mine !== life) return;
    const known = left && (!account || left.account === account) ? left.people : {};
    for (const [id, name] of Object.entries(known)) {
      if (!names.includes(name)) continue;
      there.add(name);
      if (!people.has(id)) people.set(id, { name, at: 0 });
    }
    await Promise.all(names.filter((name) => !there.has(name) && !coming.has(name)).map((name) => erase(folder + name)));
    draw();
  } catch {
    // No list: every picture comes anew.
  }
})());

function write(): void {
  const mine = life;
  writing = writing.then(async () => {
    if (mine !== life || !account) return;
    const known = Object.fromEntries([...people].flatMap(([id, { name }]) => (name && there.has(name) ? [[id, name]] : [])));
    await writeAsStringAsync(index, JSON.stringify({ account, people: known }));
    if (mine !== life) await erase(index);
  }).catch(() => undefined);
}

/** The picture behind this link, onto the phone. Never rejects. */
function bring(name: string, link: string): Promise<void> {
  const before = missed.get(name);
  if (out || there.has(name) || (before?.link === link && Date.now() - before.at < AGAIN_MS)) return Promise.resolve();
  const on = coming.get(name);
  if (on) return on;
  const mine = life;
  const half = `${folder}${name}.${mine}.part`;
  const run = (async () => {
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
  })();
  coming.set(name, run);
  return run;
}

/** What the server says of one person now: their picture, or none. The one before stands until the new one is here. */
async function put(id: string, link: string | null): Promise<void> {
  const mine = life;
  const name = pictureName(link);
  const word = (said.get(id) ?? 0) + 1;
  said.set(id, word);
  if (name && link) await bring(name, link);
  if (mine !== life || said.get(id) !== word) return;
  const before = people.get(id)?.name;
  if (name && !there.has(name)) { people.set(id, { name: before ?? null, at: 0 }); return; } // asked again by the next page
  people.set(id, { name, at: Date.now() });
  if (before && before !== name && there.delete(before)) void erase(folder + before);
  draw();
  write();
}

const fresh = (id: string): boolean => Date.now() - (people.get(id)?.at ?? 0) < FRESH_MS;

async function askNow(): Promise<void> {
  timer = undefined;
  await list();
  const mine = life;
  queue.forEach((id) => { if (fresh(id)) queue.delete(id); });
  const ids = [...queue].slice(0, AT_ONCE);
  ids.forEach((id) => queue.delete(id));
  if (queue.size) timer = setTimeout(() => { void askNow(); }, 0);
  if (!ids.length || !ask) return;
  const asked = Date.now();
  try {
    const links = await ask(ids);
    if (mine === life) {
      picturesKnown();
      // Not over what was learned since (this account's new picture, a block).
      await Promise.all(ids.filter((id) => (people.get(id)?.at ?? 0) < asked).map((id) => put(id, links[id] ?? null)));
    }
  } catch (err) {
    if (mine === life) noAnswerFrom(err); // what is there stands, and the next page asks again
  }
}

function want(id: string): void {
  if (!mayAsk() || fresh(id)) return;
  queue.add(id);
  timer ??= setTimeout(() => { void askNow(); }, 50); // the rows of one page go out together
}

/** The signed-in account, and how to ask the server for some people's pictures. */
export function openPictures(of: string, reader: AskForPeople): void {
  if (account === of && ask) return;
  account = of;
  ask = reader;
  out = false;
  knows = null;
  round += 1;
  void list();
  draw();
}
export const mayAsk = (): boolean => !!ask && knows !== false;
/** It has answered: for the pages that draw a mark only with a server that knows pictures. */
export const usePicturesOpen = (): boolean => useSyncExternalStore(listen, () => !!ask && knows === true);
export function picturesKnown(): void {
  if (!ask || knows) return;
  knows = true;
  draw();
}
/** 404 on either address of the pictures: a server from before them. Any other failure says nothing. */
export function noAnswerFrom(err: unknown): void {
  if (knows === null && (err as { status?: unknown } | null)?.status === 404) knows = false;
}

/** Every person a page shows is asked about again: the app came back, or a block was made or lifted. */
export function askAgain(forget: string[] = [], all = false): void {
  if (!ask) return;
  if (!all && knows === false) knows = null; // the app came back: perhaps to a newer server
  if (all) people.forEach((person) => { person.at = 0; });
  for (const id of forget) {
    const name = people.get(id)?.name;
    people.set(id, { name: null, at: Date.now() });
    said.set(id, (said.get(id) ?? 0) + 1);
    if (name && there.delete(name)) void erase(folder + name);
  }
  round += 1;
  draw();
  if (forget.length) write();
}

/** This account's own picture has changed: it stands on every page as soon as it is on the phone. */
export const learnPicture = (id: string, link: string | null): Promise<void> => (id === account ? put(id, link) : Promise.resolve());

/**
 * The picture of a person as a file of this phone, or null: then the initials stand. By `personId` where the page knows
 * who it is; by `link` where the row brings its own answer (a community), and until the server has answered for the person.
 */
export function usePicture(personId: string | null | undefined, link?: string | null): { uri: string; lost: () => void } | null {
  const turn = useSyncExternalStore(listen, () => round);
  const who = personId || null;
  const linked = pictureName(link);
  const name = useSyncExternalStore(listen, () => {
    const known = who ? people.get(who) : undefined;
    const file = known?.name ?? (known?.at ? null : linked);
    return file && there.has(file) ? file : null;
  });
  useEffect(() => { if (who) want(who); }, [who, turn]);
  useEffect(() => { if (linked && link && !name) void bring(linked, link); }, [linked, link, name, turn]);
  // `lost`: the phone cleared its cache under the app, or the file is no picture.
  return name ? { uri: folder + name, lost: () => {
    if (!there.delete(name)) return;
    if (who) people.set(who, { name: null, at: 0 });
    void erase(folder + name);
    missed.set(name, { link: link ?? '', at: Date.now() });
    draw();
  } } : null;
}

/** Sign-out: every picture of everybody, and what is on its way. Never rejects. */
export async function clearPictures(): Promise<void> {
  life += 1;
  out = true;
  clearTimeout(timer);
  timer = undefined;
  listed = undefined;
  account = ask = knows = null;
  [there, coming, people, said, missed, queue].forEach((kept) => kept.clear());
  draw();
  cleared = erase(folder);
  await cleared;
}
try {
  authEvents.on('logout', () => { void clearPictures(); });
} catch {
  // A test double without named events.
}
