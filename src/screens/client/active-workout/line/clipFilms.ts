/**
 * LINE-CLIPS-M: the players behind the clips, one for each clip. The next page of the same exercise takes the player over
 * (Now, Rest, Now), so a clip is loaded once and not for every set. It is never on two pages at once: the page in front has it.
 */
import type * as ExpoVideo from 'expo-video';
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
interface Held extends Film { address: Address; tell: Tell | null; renewed: number }

/** Free players that wait for the next page, and how long they do. */
const SPARE = 2;
const SPARE_MS = 3 * 60_000;
/** A refused address is asked for again once, not over and over. */
const RENEW_MS = 50 * 60_000;

/** The one used last stands at the end. */
const films = new Map<string, Held>();
const shapes = new Map<string, ClipShape>();
const late = new Set<string>();
let latest: ClipShape = 'wide';
let clock: ReturnType<typeof setTimeout> | undefined;

/** Its first picture can be there in a moment. */
export const isReady = (id: string): boolean => films.get(id)?.state === 'ready';
/** It did not come in time, or not at all (no signal): no page waits for it again until it is loaded. */
export const isLate = (id: string): boolean => late.has(id);
export const markLate = (id: string): void => { if (!isReady(id)) late.add(id); };
/** Its shape, or before it was ever loaded that of the clip before it: most of them are alike. */
export const shapeOf = (id: string): ClipShape => shapes.get(id) ?? latest;

function change(film: Held, state: Film['state']): void {
  film.state = state;
  if (state === 'ready') late.delete(film.id);
  if (state === 'failed') late.add(film.id);
  film.tell?.(film);
}

function measure(film: Held, size?: { width: number; height: number } | null): void {
  if (!size?.width || !size.height) return;
  latest = size.width / size.height > 1.25 ? 'wide' : 'square';
  shapes.set(film.id, latest);
  film.shape = latest;
}

function newPlayer(film: Held, link: string): ExpoVideo.VideoPlayer {
  const player = videoPart()!.createVideoPlayer(link);
  // Silent, and next to the client's music: it never takes the sound for itself, nor a place on the lock screen.
  player.muted = true;
  player.loop = true;
  player.audioMixingMode = 'mixWithOthers';
  player.staysActiveInBackground = false;
  player.showNowPlayingNotification = false;
  player.allowsExternalPlayback = false;
  // The workout alone says how long the screen stays on (useScreenStaysOn).
  player.keepScreenOnWhilePlaying = false;
  player.addListener('sourceLoad', ({ availableVideoTracks }) => measure(film, availableVideoTracks[0]?.size));
  player.addListener('statusChange', ({ status }) => {
    if (status === 'readyToPlay' && film.state !== 'ready') {
      measure(film, player.videoTrack?.size);
      change(film, 'ready');
    } else if (status === 'error') {
      if (Date.now() - film.renewed < RENEW_MS) return change(film, 'failed');
      film.renewed = Date.now();
      void load(film, true);
    }
  });
  return player;
}

async function load(film: Held, again: boolean): Promise<void> {
  try {
    const link = await film.address(again);
    if (films.get(film.id) !== film) return;
    if (!link) return change(film, 'none');
    if (film.player) await film.player.replaceAsync(link);
    else {
      film.player = newPlayer(film, link);
      film.tell?.(film);
    }
  } catch {
    if (films.get(film.id) === film) change(film, 'failed');
  }
}

function drop(film: Held): void {
  films.delete(film.id);
  film.player?.release();
}

/** Keeps the free players that were used last. */
function keep(count: number): void {
  const free = [...films.values()].filter((film) => !film.tell);
  free.slice(0, Math.max(0, free.length - count)).forEach(drop);
}

/** The page in front takes the clip, loaded or not; what it gets back gives it up again. */
export function takeFilm(id: string, address: Address, tell: Tell): () => void {
  let film = films.get(id);
  if (film && film.state !== 'ready' && film.state !== 'loading') {
    drop(film);
    film = undefined;
  }
  const before = film?.tell;
  const mine: Held = film ?? { id, player: null, state: 'loading', shape: shapeOf(id), address, tell, renewed: 0 };
  films.delete(id);
  films.set(id, mine);
  Object.assign(mine, { address, tell });
  before?.(null);
  tell(mine);
  if (!film) void load(mine, false);
  return () => {
    if (mine.tell !== tell) return;
    mine.tell = null;
    mine.player?.pause();
    keep(SPARE);
    clearTimeout(clock);
    clock = setTimeout(() => keep(0), SPARE_MS);
  };
}

/** For tests: as when the app has just been opened. */
export function forgetFilms(): void {
  clearTimeout(clock);
  films.clear();
  shapes.clear();
  late.clear();
  latest = 'wide';
  part = undefined;
}
