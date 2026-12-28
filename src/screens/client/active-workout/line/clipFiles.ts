/**
 * LINE-CLIPS-M: the clips of a workout as files on the phone, loaded ahead, so they play in a gym without a signal. OFF: a job
 * of its own turns it on (KEEP_CLIPS). Until then the player's own copy (clipFilms.ts) lasts for one workout.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { authEvents } from '../../../../utils/authEvents';

export const KEEP_CLIPS: boolean = false;

const MOST_BYTES = 300 * 1024 * 1024;
const OLD_MS = 30 * 24 * 60 * 60_000;
const AT_ONCE = 2;

/** The address of a clip, or null when the exercise has none. `again`: the last one was refused. */
type Address = (id: string, again: boolean) => Promise<string | null>;

let on = KEEP_CLIPS;
let waiting: string[] = [];
let busy = new Set<string>();
/** Goes up at every sign out: what was on its way then is not kept. */
let turn = 0;

const folder = () => new Directory(Paths.cache, 'exercise-clips');
const nameOf = (id: string) => id.replace(/^seed:/, '');
const fileOf = (id: string) => new File(folder(), `${nameOf(id)}.mp4`);
const remove = (file: File | Directory) => { if (file.exists) file.delete(); };

/** Where the clip lies on this phone, or null. An old one still plays; it is fetched again when there is a signal. */
export function keptClip(id: string): string | null {
  if (!on) return null;
  const file = fileOf(id);
  return file.exists ? file.uri : null;
}
/** It does not play: the next page asks the server again. */
export function dropClip(id: string): void {
  if (on) remove(fileOf(id));
}

const isKept = (id: string): boolean => {
  const file = fileOf(id);
  return file.exists && Date.now() - (file.lastModified ?? 0) < OLD_MS;
};

/** Over the limit the oldest files go first. */
function makeRoom(): void {
  const files = folder().list().filter((one): one is File => one instanceof File);
  let bytes = files.reduce((sum, file) => sum + file.size, 0);
  files.sort((a, b) => (a.lastModified ?? 0) - (b.lastModified ?? 0)).forEach((file) => {
    if (bytes <= MOST_BYTES) return;
    bytes -= file.size;
    file.delete();
  });
}

/** One clip, to a name of its own until it is whole: half a file is never played. */
async function fetchClip(id: string, address: Address): Promise<void> {
  const mine = turn;
  const part = new File(folder(), `${nameOf(id)}-${mine}.part`);
  const get = async (again: boolean): Promise<boolean> => {
    const link = await address(id, again);
    if (mine !== turn) return false;
    if (!link) {
      remove(fileOf(id)); // the exercise has no clip any more
      return false;
    }
    folder().create({ intermediates: true, idempotent: true });
    remove(part);
    await File.downloadFileAsync(link, part);
    return true;
  };
  try {
    // A link that has ended is refused with one of the 400s: a new one, once.
    const there = await get(false).catch((error: unknown) => (/\b4\d\d\b/.test(String((error as Error)?.message)) ? get(true) : Promise.reject(error)));
    if (there && mine === turn && part.size > 0) {
      remove(fileOf(id));
      part.rename(`${nameOf(id)}.mp4`);
      makeRoom();
    }
  } finally {
    // After a rename `part` is the whole file.
    if (part.uri.endsWith('.part')) remove(part);
  }
}

function next(address: Address): void {
  while (busy.size < AT_ONCE && waiting.length) {
    const id = waiting.shift()!;
    const mine = busy;
    mine.add(id);
    // No signal or no room: the clip comes from its link, and the next workout tries again.
    void fetchClip(id, address).catch(() => undefined).finally(() => {
      mine.delete(id);
      if (mine === busy) next(address);
    });
  }
}

/** Brings the clips of a workout to the phone, the first exercise first, two at a time. */
export function keepClips(ids: ReadonlyArray<string>, address: Address): void {
  if (!on) return;
  waiting = [...new Set(ids)].filter((id) => !busy.has(id) && !isKept(id));
  next(address);
}

/** Signed out: nothing stays. */
authEvents.on('logout', () => {
  turn += 1;
  waiting = [];
  busy = new Set();
  // Never in the way of a sign out.
  try { remove(folder()); } catch { /* none, or the phone holds it for a moment */ }
});

/** For tests: as when the app has just been opened, with the switch as given. */
export function clipsKept(yes: boolean): void {
  turn += 1;
  on = yes;
  waiting = [];
  busy = new Set();
}
