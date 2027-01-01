/**
 * LINE-CLIPS-M: the video part of the phone (expo-video) for tests. Each player keeps what the app asked of it and does
 * nothing by itself: a test says when a clip is loaded, when its first picture stands there, and when it fails. Test code only.
 * Use: jest.mock('expo-video', () => jest.requireActual('<path>/testSupport/fakeVideo').fakeVideo());
 */
import React, { act, useEffect, useState } from 'react'; // not the testing library's: this file stands beside the app's code (declaredDependencies.test.ts)
import { View } from 'react-native';

type Heard = (payload: Record<string, unknown>) => void;
type Source = string | { uri?: string; useCaching?: boolean };
const linkIn = (source: Source): string => (typeof source === 'string' ? source : source.uri ?? '');

/** The player's own copies on the phone (useCaching), each under its whole link, and what came over the network. */
export const kept = new Map<string, number>();
export const loads: string[] = [];

export class FakePlayer {
  // As the phone sets them, so a test sees what the app changed.
  muted = false;
  loop = false;
  audioMixingMode = 'auto';
  staysActiveInBackground = false;
  showNowPlayingNotification = false;
  keepScreenOnWhilePlaying = true;
  allowsExternalPlayback = true;
  currentTime = 0;
  playing = false;
  released = false;
  videoTrack: { size: { width: number; height: number } } | null = null;
  links: string[];
  caching: boolean;
  private heard: Record<string, Heard[]> = {};
  constructor(source: Source) {
    this.links = [linkIn(source)];
    this.caching = typeof source === 'object' && !!source.useCaching;
  }
  play() { this.use(); this.playing = true; }
  pause() { this.use(); this.playing = false; }
  async replaceAsync(source: Source) {
    this.use();
    this.links.push(linkIn(source));
    this.caching = typeof source === 'object' && !!source.useCaching;
  }
  release() { this.released = true; }
  addListener(name: string, fn: Heard) {
    (this.heard[name] ??= []).push(fn);
    return { remove: () => { this.heard[name] = this.heard[name].filter((one) => one !== fn); } };
  }
  /** A real one throws too: its native part is gone. */
  private use() { if (this.released) throw new Error('the player was given back'); }
  private say(name: string, payload: Record<string, unknown>) { (this.heard[name] ?? []).forEach((fn) => fn(payload)); }
  /** The clip is there, with the size of its picture. */
  async loaded(width = 1280, height = 720) {
    this.videoTrack = { size: { width, height } };
    const link = this.links[this.links.length - 1];
    if (!kept.has(link)) loads.push(link);
    if (this.caching) kept.set(link, 1_800_000);
    await act(async () => {
      this.say('sourceLoad', { availableVideoTracks: [this.videoTrack] });
      this.say('statusChange', { status: 'readyToPlay' });
    });
  }
  /** The link was refused, or the file is no clip. */
  async fails() { await act(async () => this.say('statusChange', { status: 'error', error: { message: 'Response code: 403' } })); }
}

/** Every player the app made since the last `forgetPlayers`, in order. */
export const players: FakePlayer[] = [];
export const forgetPlayers = () => { players.length = 0; loads.length = 0; kept.clear(); };

/** Refused while any player is left. An iPhone deletes a clip and then stumbles over its second file, so each call takes one (expo-video 56.1.4). */
async function clearVideoCacheAsync(): Promise<void> {
  if (players.some((one) => !one.released)) throw new Error('Cannot clear cache while there are active players');
  const [first] = kept.keys();
  if (first === undefined) return;
  kept.delete(first);
  throw new Error('no such file');
}

/** The hook makes a player of its own, for null too, and gives it back with its page. */
function useVideoPlayer(source: Source | null, setup?: (player: FakePlayer) => void): FakePlayer {
  const [player] = useState(() => {
    const made = new FakePlayer(source ?? '');
    players.push(made);
    setup?.(made);
    return made;
  });
  useEffect(() => () => player.release(), [player]);
  return player;
}

function VideoView(props: Record<string, unknown>) {
  return <View testID="clip-view" {...props} />;
}

export const fakeVideo = () => ({
  __esModule: true,
  createVideoPlayer: (source: Source) => { const made = new FakePlayer(source); players.push(made); return made; },
  useVideoPlayer,
  clearVideoCacheAsync,
  getCurrentVideoCacheSize: () => [...kept.values()].reduce((sum, bytes) => sum + bytes, 0),
  VideoView,
});
