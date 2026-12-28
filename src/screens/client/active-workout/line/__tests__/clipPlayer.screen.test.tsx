/**
 * LINE-CLIPS-M: a clip on a page of the workout, drawn by the page's own frame: it moves by itself, without sound, over and
 * over, next to the client's music, and only while the page is in front. Only the phone's video part is faked.
 */
import React from 'react';
import { AppState, StyleSheet, type AppStateStatus } from 'react-native';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { exerciseLibraryApi, type Exercise } from '../../../../../api/exerciseLibraryApi';
import { forgetPlayers, players } from '../../../../../testSupport/fakeVideo';
import { authEvents } from '../../../../../utils/authEvents';
import { forgetFilms } from '../clipFilms';
import { useClipSlot } from '../clipSlot';
import { LinePage, type LineDraw } from '../LinePage';

jest.mock('expo-video', () => jest.requireActual('../../../../../testSupport/fakeVideo').fakeVideo());
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: jest.fn(async () => { throw new Error('no signal'); }) } }));
let mockStill = false;
jest.mock('../../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockStill }));
let mockFront = true;
let mockHere: string[] = [];
const mockHeard: Record<string, Set<() => void>> = { focus: new Set(), blur: new Set() };
const mockNavigation = {
  navigate: jest.fn(), getState: () => ({ routeNames: mockHere }), isFocused: () => mockFront,
  addListener: (name: string, fn: () => void) => { mockHeard[name].add(fn); return () => { mockHeard[name].delete(fn); }; },
};
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation }));
/** Another page comes over this one, or goes away again. */
const front = (yes: boolean) => act(async () => { mockFront = yes; mockHeard[yes ? 'focus' : 'blur'].forEach((fn) => fn()); });

const GOBLET = 'seed:legs-027';
const link = 'https://files.example/legs-027.mp4?token=1';
let client: QueryClient;
let state: (next: AppStateStatus) => void = () => undefined;

const NUMBERS: LineDraw[] = [{ kind: 'name', text: 'Goblet Squat' }, { kind: 'lead', text: '35 lb, 10 times' }];
function Page({ dark }: { dark?: boolean }) {
  const clip = useClipSlot({ exerciseId: GOBLET, exerciseName: 'Goblet Squat' });
  return <LinePage page="now" dark={dark} top="dots" onTop={() => undefined} button={{ label: 'Done', onPress: () => undefined }} groups={clip ? [[clip], NUMBERS] : [NUMBERS]} />;
}
const tree = (dark = false) => (
  <QueryClientProvider client={client}>
    <SafeAreaProvider initialMetrics={{ insets: { top: 59, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 393, height: 852 } }}><Page dark={dark} /></SafeAreaProvider>
  </QueryClientProvider>
);
/** The page, with the clip in hand but its first picture not yet there. */
const open = async (dark = false) => {
  await render(tree(dark));
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
};
const has = (url: string | null) => client.setQueryData(['exercises', 'by-id', GOBLET], { id: GOBLET, video_url: url } as unknown as Exercise);
const hidden = { includeHiddenElements: true };
const view = () => screen.getByTestId('clip-view', hidden).props;
const cover = () => screen.queryByTestId('clip-cover', hidden);
/** The first picture of the clip stands on the page. */
const firstPicture = () => act(async () => { (view().onFirstFrameRender as () => void)(); });

beforeEach(() => {
  jest.useFakeTimers();
  [mockStill, mockFront, mockHere] = [false, true, ['WorkoutMain', 'ActiveWorkout', 'ExerciseDetail']];
  mockNavigation.navigate.mockClear();
  forgetPlayers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  has(link);
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((name, fn) => {
    if (name === 'change') state = (next) => { AppState.currentState = next; (fn as (to: AppStateStatus) => void)(next); };
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

it('plays by itself on its first picture, without sound, over and over', async () => {
  await open();
  await players[0].loaded();
  expect(players[0].playing).toBe(false);
  await firstPicture();
  expect(players[0]).toMatchObject({ playing: true, muted: true, loop: true });
});

it("leaves the client's music on, takes no place on the lock screen and does not hold the screen on", async () => {
  await open();
  expect(players[0]).toMatchObject({
    audioMixingMode: 'mixWithOthers', staysActiveInBackground: false, showNowPlayingNotification: false, keepScreenOnWhilePlaying: false, allowsExternalPlayback: false,
  });
});

it('has no controls, fills its frame, and is drawn so that it keeps its round corners on Android', async () => {
  await open();
  await players[0].loaded();
  expect(view()).toMatchObject({ nativeControls: false, contentFit: 'cover', surfaceType: 'textureView' });
  expect(StyleSheet.flatten(view().style)).toMatchObject({ width: '100%', height: '100%' });
});

it.each([[false, '#E1EAE2'], [true, '#2C4A36']])('until the first picture the frame stands there in its own color, dark %s: %s', async (dark, color) => {
  await open(dark);
  expect(StyleSheet.flatten(screen.getByTestId('line-clip').props.style).backgroundColor).toBe(color);
  await players[0].loaded();
  expect(StyleSheet.flatten(cover()?.props.style).backgroundColor).toBe(color);
  expect(screen.queryByRole('progressbar', hidden)).toBeNull();
  await firstPicture();
  expect(cover()).toBeNull();
});

it('stops when the app goes away and goes on when it is back', async () => {
  await open();
  await players[0].loaded();
  await firstPicture();
  await act(async () => state('background'));
  expect(players[0].playing).toBe(false);
  await act(async () => state('active'));
  expect(players[0].playing).toBe(true);
});

it('stops when another page comes over it', async () => {
  await open();
  await players[0].loaded();
  await firstPicture();
  await front(false);
  expect(players[0].playing).toBe(false);
  await front(true);
  expect(players[0].playing).toBe(true);
});

it('goes on after its link was read again, on an iPhone too, but not while another page is over it', async () => {
  (exerciseLibraryApi.getById as jest.Mock).mockResolvedValueOnce({ data: { id: GOBLET, video_url: `${link}2` } });
  await open();
  await players[0].loaded();
  await firstPicture();
  await players[0].fails();
  players[0].playing = false; // an iPhone does not go on by itself
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  expect(players[0].links).toEqual([link, `${link}2`]);
  await players[0].loaded();
  expect(players[0].playing).toBe(true);
  await front(false);
  await players[0].loaded();
  expect(players[0].playing).toBe(false);
});

it('a sign out while it plays takes the player away without an error', async () => {
  await open();
  await players[0].loaded();
  await firstPicture();
  expect(players[0].playing).toBe(true);
  await expect(act(async () => authEvents.emit('logout'))).resolves.toBeUndefined();
  expect(players[0].released).toBe(true);
  expect(screen.getByText('Goblet Squat')).toBeTruthy();
});

it('with reduced motion the first picture stands still', async () => {
  mockStill = true;
  await open();
  await players[0].loaded();
  await firstPicture();
  expect(cover()).toBeNull();
  expect(players[0]).toMatchObject({ playing: false, currentTime: 0 });
});

it('is one thing for a screen reader, and a tap opens "How to do it"', async () => {
  await open();
  const clip = screen.getByRole('button', { name: 'Goblet Squat, how it goes' });
  fireEvent.press(clip);
  expect(mockNavigation.navigate).toHaveBeenCalledWith('ExerciseDetail', { idOrSlug: GOBLET });
  expect(screen.getByText('35 lb, 10 times')).toBeTruthy();
});

it('where the exercise has no page of its own to go to, the clip is a picture and no button', async () => {
  mockHere = ['HomeMain', 'WorkoutAssignmentDetail'];
  await open();
  expect(screen.queryByRole('button', { name: 'Goblet Squat, how it goes' })).toBeNull();
  expect(screen.getByRole('image', { name: 'Goblet Squat, how it goes' })).toBeTruthy();
});

it('never marks a clip as one that may lose its sides', async () => {
  let slot: LineDraw | null = null;
  const Probe = () => { slot = useClipSlot({ exerciseId: GOBLET, exerciseName: 'Goblet Squat' }); return null; };
  await render(<QueryClientProvider client={client}><Probe /></QueryClientProvider>);
  expect(slot).toMatchObject({ kind: 'clip', shape: 'wide' });
  expect((slot as LineDraw | null)?.sidesMayGo).toBeFalsy();
});

it('no clip: the page without one, no frame, and nothing is played', async () => {
  has(null);
  await open();
  expect(screen.queryByTestId('line-clip')).toBeNull();
  expect(screen.getByText('Goblet Squat')).toBeTruthy();
  expect(players).toHaveLength(0);
});

it('no exercise in front: no clip, and nothing breaks', async () => {
  let slot: unknown = 'not asked';
  const Probe = () => { slot = useClipSlot(undefined); return null; };
  await render(<QueryClientProvider client={client}><Probe /></QueryClientProvider>);
  expect(slot).toBeNull();
});
