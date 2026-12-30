/**
 * LINE-CLIPS-M: the players behind the clips, one for each clip. The next page of the same exercise takes the player over
 * (Now, Rest, Now), and the player keeps the clip for its own rounds (useCaching), so a workout loads each clip once: without
 * that Android loads it again for every round. A clip is never on two pages at once: the page in front has it.
 */
import { Platform } from 'react-native';
import { Paths } from 'expo-file-system';
import type * as ExpoVideo from 'expo-video';
import { authEvents } from '../../../../utils/authEvents';
import type { ClipShape } from './lineRules';

type VideoPart = typeof ExpoVideo;
let part: VideoPart | null | undefined;
/** The phone's video part, or null without it (its entry throws when the native half is not there): then no page has a clip. */
export function videoPart(): VideoPart | null {
  if (part === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      part = require('expo-video') as VideoPart;
    } catch {
      part = null;
    }
  }
  return part;
}

export interface Film {
  readonly id: string;
  player: ExpoVideo.VideoPlayer | null;
  state: 'loading' | 'ready' | 'none' | 'failed';
  shape: ClipShape;
}
/** Where the clip is: null when the exercise has none. `again`: the last address was refused. */
type Address = (again: boolean) => Promise<string | null>;
/** Tells the page how its clip is; null when another page took it. */
type Tell = (film: Film | null) => void;
interface Held extends Film { address: Address; link: string; tell: Tell | null; renewed: number }

/** Free players that wait for the next page, and how long they do. */
const SPARE = 2;
const SPARE_MS = 3 * 60_000;
/** A refused address is asked for again once, not over and over. */
const RENEW_MS = 50 * 60_000;

/** The one used last stands at the end. */
const films = new Map<string, Held>();
const shapes = new Map<string, ClipShape>();
const late = new Set<string>();
/** The last clip a page waited for did not come: no other page waits either, until one is loaded. */
let noSignal = false;
let latest: ClipShape = 'wide';
let clock: ReturnType<typeof setTimeout> | undefined;
/** The pages that ask for clips, in front or not. */
let pages = 0;
/** The links that have played. The player files its copy under the whole link, and the server's links change: a workout stays with these. */
const links = new Map<string, string>();
/** Copies from before this workout may lie on the phone: at first those of an app that was closed in the middle of one. */
let stale = true;
let emptied: Promise<void> = Promise.resolve();
/** Players a page wants to go, and those that were given back: the phone throws when one of them is spoken to. */
const going = new WeakSet<ExpoVideo.VideoPlayer>();
const gone = new WeakSet<ExpoVideo.VideoPlayer>();

/** Its first picture can be there in a moment. */
export const isReady = (id: string): boolean => films.get(id)?.state === 'ready';
/** It did not come in time, or not at all (no signal): no page waits for it again until it is loaded. One that has played can come without a signal. */
export const isLate = (id: string): boolean => !isReady(id) && (late.has(id) || (noSignal && !links.has(id)));
export const markLate = (id: string): void => {
  if (isReady(id)) return;
  late.add(id);
  noSignal = true;
};
/** Nothing more comes of it: the next set asks anew. */
export const isFailed = (id: string): boolean => films.get(id)?.state === 'failed';
export const play = (player: ExpoVideo.VideoPlayer, once = false): void => {
  going.add(player);
  player.loop = !once;
  player.play();
};
/** A page that closes may still hold a player that is gone. */
export const stop = (player: ExpoVideo.VideoPlayer): void => {
  going.delete(player);
  if (!gone.has(player)) player.pause();
};
/** Its shape, or before it was ever loaded that of the clip before it: most of them are alike. */
export const shapeOf = (id: string): ClipShape => shapes.get(id) ?? latest;

function change(film: Held, state: Film['state']): void {
  film.state = state;
  if (state === 'ready') {
    late.delete(film.id);
    // One that comes from its copy says nothing about the signal.
    if (film.link !== links.get(film.id)) noSignal = false;
    if (film.link.startsWith('http')) links.set(film.id, film.link);
  }
  if (state === 'failed') late.add(film.id);
  film.tell?.(film);
}

function measure(film: Held, size?: { width: number; height: number } | null): void {
  if (!size?.width || !size.height) return;
  latest = size.width / size.height > 1.25 ? 'wide' : 'square';
  shapes.set(film.id, latest);
  film.shape = latest;
}

/** A workout's clips are 15 to 30 MB. */
const LEAST_FREE = 100 * 1024 * 1024;
/** On a full iPhone writing the copy closes the app (expo-video 56.1.4); Android passes over a copy that does not fit. */
const hasRoom = () => Platform.OS !== 'ios' || Paths.availableDiskSpace >= LEAST_FREE;
const sourceOf = (link: string): ExpoVideo.VideoSource => ({ uri: link, useCaching: link.startsWith('http') && hasRoom() });

function newPlayer(film: Held, link: string): ExpoVideo.VideoPlayer {
  const player = videoPart()!.createVideoPlayer(sourceOf(link));
  // Silent, and next to the client's music: it never takes the sound for itself, nor a place on the lock screen.
  player.muted = true;
  player.loop = true;
  player.audioMixingMode = 'mixWithOthers';
  player.staysActiveInBackground = false;
  player.showNowPlayingNotification = false;
  player.allowsExternalPlayback = false;
  // The workout alone says how long the screen stays on (useScreenStaysOn).
  player.keepScreenOnWhilePlaying = false;
  player.addListener('sourceLoad', ({ availableVideoTracks }) => {
    measure(film, availableVideoTracks[0]?.size);
    film.tell?.(film); // an iPhone may say how large the picture is after it said "ready"
  });
  player.addListener('statusChange', ({ status }) => {
    if (status === 'readyToPlay') {
      if (going.has(player)) player.play(); // an iPhone stands still after a new link
      if (film.state === 'ready') return;
      measure(film, player.videoTrack?.size);
      change(film, 'ready');
    } else if (status === 'error') {
      if (Date.now() - film.renewed < RENEW_MS) return change(film, 'failed');
      film.renewed = Date.now();
      // The page that shows it stays as it is; no other one waits for it until it is there again.
      film.state = 'loading';
      late.add(film.id);
      void load(film, true);
    }
  });
  return player;
}

async function load(film: Held, again: boolean): Promise<void> {
  try {
    const link = (!again && links.get(film.id)) || (await film.address(again));
    if (link && !film.player) await empty();
    if (films.get(film.id) !== film) return;
    if (!link) return change(film, 'none');
    film.link = link;
    if (film.player) await film.player.replaceAsync(sourceOf(link));
    else {
      film.player = newPlayer(film, link);
      film.tell?.(film);
    }
  } catch (error) {
    if (films.get(film.id) !== film) return;
    // Only "not found" is about this clip; a server that is down is as good as no signal.
    if ((error as { response?: { status?: number } } | null)?.response?.status !== 404) noSignal = true;
    change(film, 'failed');
  }
}

/** The page that still holds it is told first. */
function drop(film: Held): void {
  films.delete(film.id);
  film.tell?.(null);
  film.tell = null;
  if (!film.player) return;
  gone.add(film.player);
  film.player.release();
}

/** Keeps the free players that were used last. Without a player, or failed, it takes no place. */
function keep(count: number): void {
  [...films.values()].filter((film) => !film.tell && (!film.player || film.state === 'failed')).forEach(drop);
  const free = [...films.values()].filter((film) => !film.tell);
  free.slice(0, Math.max(0, free.length - count)).forEach(drop);
}

/** Deletes the copies from before, and never those of this workout with them. The phone refuses while any player is left; then the next time does it. */
function empty(): Promise<void> {
  emptied = emptied.then(async () => {
    const video = videoPart();
    if (!video) stale = false;
    if (!video || !stale || links.size || [...films.values()].some((film) => film.player)) return;
    const size = () => video.getCurrentVideoCacheSize();
    // An iPhone gives up after each clip it has deleted (expo-video 56.1.4 looks for its second file twice): on while it gets less.
    for (let was = Infinity, now = size(); now > 0 && now < was; now = size()) {
      was = now;
      await video.clearVideoCacheAsync().catch(() => undefined);
    }
    stale = size() > 0;
  }).catch(() => undefined); // never in the way of a clip, or of a sign out
  return emptied;
}

/** An iPhone lets go of its players a moment after they were given back: a few times, a second apart. */
async function emptySoon(): Promise<void> {
  stale = true;
  links.clear();
  late.clear();
  noSignal = false; // the next workout may have one
  for (let times = 0; stale && times < 5; times += 1) {
    if (times) await new Promise((next) => { setTimeout(next, 1000); });
    await empty();
  }
}

/** Three minutes after the last clip its players go, and after the last page the copies too. */
function windDown(): void {
  clearTimeout(clock);
  clock = setTimeout(() => {
    keep(0);
    if (!pages) void emptySoon();
  }, SPARE_MS);
}

/** A page that asks for clips is open; what it gets back closes it. */
export function openPage(): () => void {
  pages += 1;
  return () => {
    pages -= 1;
    if (!pages) windDown();
  };
}

/** Signed out: nothing stays. */
authEvents.on('logout', () => {
  [...films.values()].forEach(drop);
  clearTimeout(clock);
  void emptySoon();
});

/** The page in front takes the clip, loaded or not; what it gets back gives it up again. */
export function takeFilm(id: string, address: Address, tell: Tell): () => void {
  let film = films.get(id);
  if (film && film.state !== 'ready' && film.state !== 'loading') {
    drop(film);
    film = undefined;
  }
  const before = film?.tell;
  const mine: Held = film ?? { id, player: null, state: 'loading', shape: shapeOf(id), address, link: '', tell, renewed: 0 };
  films.delete(id);
  films.set(id, mine);
  Object.assign(mine, { address, tell });
  before?.(null);
  tell(mine);
  if (!film) void load(mine, false);
  return () => {
    if (mine.tell !== tell) return;
    mine.tell = null;
    if (mine.player) stop(mine.player);
    keep(SPARE);
    windDown();
  };
}

/** For tests: as when the app has just been opened. */
export function forgetFilms(): void {
  clearTimeout(clock);
  films.clear();
  shapes.clear();
  late.clear();
  links.clear();
  [noSignal, pages, stale, emptied] = [false, 0, true, Promise.resolve()];
  latest = 'wide';
  part = undefined;
}
