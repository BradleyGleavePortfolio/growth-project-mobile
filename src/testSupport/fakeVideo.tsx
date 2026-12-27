/**
 * LINE-CLIPS-M: the video part of the phone (expo-video) for tests. Each player keeps what the app asked of it and does
 * nothing by itself: a test says when a clip is loaded, when its first picture stands there, and when it fails. Test code only.
 * Use: jest.mock('expo-video', () => jest.requireActual('<path>/testSupport/fakeVideo').fakeVideo());
 */
import React from 'react';
import { View } from 'react-native';
import { act, screen } from '@testing-library/react-native';

type Heard = (payload: Record<string, unknown>) => void;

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
  private heard: Record<string, Heard[]> = {};
  constructor(link: string) { this.links = [link]; }
  play() { this.use(); this.playing = true; }
  pause() { this.use(); this.playing = false; }
  async replaceAsync(link: string) { this.use(); this.links.push(link); }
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
export const forgetPlayers = () => { players.length = 0; };

function VideoView(props: Record<string, unknown>) {
  return <View testID="clip-view" {...props} />;
}

export const fakeVideo = () => ({
  __esModule: true,
  createVideoPlayer: (link: string) => { const made = new FakePlayer(link); players.push(made); return made; },
  VideoView,
});

/** The first picture of the clip stands on the page. */
export const firstPicture = () => act(async () => { (screen.getByTestId('clip-view', { includeHiddenElements: true }).props.onFirstFrameRender as () => void)(); });
