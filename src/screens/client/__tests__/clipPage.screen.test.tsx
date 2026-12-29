/**
 * CLIP-PAGE-M: the exercise's own page moves by itself and leaves the client's music on. The real page in a real navigator;
 * only the server (services/api) and the phone's video part are faked. No clip of anybody is in here: the addresses are made up.
 */
import React from 'react';
import { AppState, StyleSheet, Text, View, type AppStateStatus } from 'react-native';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackHeaderProps } from '@react-navigation/native-stack';
import { forgetPlayers, loads, players } from '../../../testSupport/fakeVideo';
import { authEvents } from '../../../utils/authEvents';
import { forgetFilms } from '../active-workout/line/clipFilms';
import { useClipSlot } from '../active-workout/line/clipSlot';
import ExerciseDetailScreen from '../ExerciseDetailScreen';

jest.mock('expo-video', () => jest.requireActual('../../../testSupport/fakeVideo').fakeVideo());
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...asked: unknown[]) => mockGet(...asked), defaults: { baseURL: 'http://test.local' } } }));
let mockStill = false;
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockStill }));
jest.mock('../../../ui/skeletons/Skeleton', () => ({ SkeletonScreen: () => null }));

const GOBLET = 'seed:legs-027';
const [LINK, NEXT] = [1, 2].map((n) => `https://files.example/legs-027.mp4?token=${n}`);
const STREAM = 'https://stream.example/coach.m3u8?token=1';
const FAILED = 'The demonstration did not load. Follow the instructions below.';
const PAGE = {
  id: 'c0a8012e-0000-4000-8000-000000000027', slug: 'goblet-squat', name: 'Goblet Squat', category: 'legs', primaryMuscle: 'quads', secondaryMuscles: ['glutes'],
  equipment: ['dumbbell'], difficulty: '', instructions: ['Hold one dumbbell at your chest.'], playbackUrl: LINK as string | null, gifUrl: null as string | null,
};
const LIFT = { workout_id: 'w', date: '2026-10-13', sets: 1, reps_per_set: [10], weight_per_set_lbs: [35], rpe: null, top_set: { weight_lbs: 35, reps: 10 }, est_1rm_lbs: null, volume_lbs: 350, coach_comments: [] };
const HISTORY = { best: { date: LIFT.date, top_set: LIFT.top_set }, first: { date: LIFT.date, top_set: LIFT.top_set }, sessions: [LIFT] };

/** What the server answers: the page, the history, and the exercise of our list with a new link. */
let page: typeof PAGE;
let again: () => Promise<unknown>;
let history: () => Promise<unknown>;
const asked = (part: string) => mockGet.mock.calls.filter(([url]) => String(url).startsWith(part)).length;

type Drawn = { props: { testID?: string }; children: Array<Drawn | string> | null };
type Pages = { ExerciseDetail: { idOrSlug: string }; Under: undefined; Over: undefined };
const Stack = createNativeStackNavigator<Pages>();
let nav = createNavigationContainerRef<Pages>();
let client: QueryClient;
let state: (next: AppStateStatus) => void = () => undefined;
/** A page of the workout, which asks for the same clip as the pages of LINE-CLIPS-M do. */
function Under() {
  const clip = useClipSlot({ exerciseId: GOBLET, exerciseName: 'Goblet Squat' });
  return <View testID="under">{clip?.draw?.({} as never, { panel: '#E1EAE2' } as never, {} as never)}</View>;
}
const Bar = ({ options }: NativeStackHeaderProps) => <View testID="bar">{options.headerRight?.({ canGoBack: true })}</View>;
const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function open(more: Partial<typeof PAGE> = {}, first: keyof Pages = 'ExerciseDetail'): Promise<void> {
  page = { ...PAGE, ...more };
  await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator initialRouteName={first}>
          <Stack.Screen name="Under" component={Under} />
          <Stack.Screen name="ExerciseDetail" component={ExerciseDetailScreen} initialParams={{ idOrSlug: 'goblet-squat' }} options={{ header: Bar }} />
          <Stack.Screen name="Over">{() => <Text>Over</Text>}</Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await settle(1);
}
const views = () => screen.queryAllByTestId('clip-view', { includeHiddenElements: true });
const picture = () => act(async () => { (views()[0].props.onFirstFrameRender as () => void)(); });
/** The clip of the page is loaded and its first picture stands there. */
const seen = async (at = 0) => { await players[at].loaded(); await picture(); };
const clip = () => screen.getByTestId('clip');
/** What stands on the page, from top to bottom. */
const NAMED: Record<string, string> = { clip: 'the clip', 'exercise-detail-player': "a coach's video", 'exercise-detail-animation': 'the animation' };
const PLACES = ['Goblet Squat', FAILED, 'Your history', 'MUSCLES', 'EQUIPMENT', 'HOW TO', ...Object.values(NAMED)];
const order = () => {
  const drawn: string[] = [];
  const walk = (part: Drawn | string): void => {
    if (typeof part === 'string') drawn.push(part);
    else [NAMED[part.props.testID ?? ''] ?? '', ...(part.children ?? [])].forEach(walk);
  };
  [screen.toJSON() as unknown as Drawn].flat().forEach(walk);
  return drawn.filter((word) => PLACES.includes(word));
};

beforeEach(() => {
  jest.useFakeTimers();
  mockStill = false;
  forgetPlayers();
  nav = createNavigationContainerRef<Pages>();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  again = async () => ({ data: { id: GOBLET, name: 'Goblet Squat', video_url: NEXT } });
  history = async () => ({ data: HISTORY });
  mockGet.mockReset().mockImplementation((url: string) => {
    if (url.startsWith('/exercise-catalog/')) return Promise.resolve({ data: page });
    if (url.startsWith('/workouts/exercise-history')) return history();
    return again();
  });
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((name, fn) => {
    if (name === 'change') state = (next) => { AppState.currentState = next; (fn as (to: AppStateStatus) => void)(next); };
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('an exercise with a clip', () => {
  it('moves by itself, over and over, without a control', async () => {
    await open();
    expect(clip()).toBeTruthy(); // the frame is there with the page
    await seen();
    expect(players).toHaveLength(1);
    expect([players[0].playing, players[0].loop]).toEqual([true, true]);
    expect(views()[0].props.nativeControls).toBe(false);
    expect(within(screen.getByTestId('bar')).queryByTestId('exercise-detail-play')).toBeNull();
    expect(screen.queryByTestId('exercise-detail-player')).toBeNull();
  });

  it("leaves the client's music on: silent, beside other sound, no place on the lock screen", async () => {
    await open();
    await seen();
    expect(players[0]).toMatchObject({ muted: true, audioMixingMode: 'mixWithOthers', showNowPlayingNotification: false, staysActiveInBackground: false });
  });

  it('plays the link it came with, and asks the server for no other', async () => {
    await open();
    await seen();
    expect(players[0].links).toEqual([LINK]);
    expect(asked('/exercises/')).toBe(0);
  });

  it('waits for a slow clip as long as it takes, in its frame, without a word', async () => {
    await open();
    await settle(20_000);
    expect(clip()).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();
    await seen();
    expect(players[0].playing).toBe(true);
  });

  it('stops when the app goes away or another page comes, and goes on after that', async () => {
    await open();
    await seen();
    await act(async () => state('background'));
    expect(players[0].playing).toBe(false);
    await act(async () => state('active'));
    expect(players[0].playing).toBe(true);
    await act(async () => nav.navigate('Over'));
    expect(players[0].playing).toBe(false);
    await act(async () => nav.goBack());
    expect(players[0].playing).toBe(true);
  });

  it('is left without a player that plays on, and nothing of it stays', async () => {
    await open({}, 'Under');
    await act(async () => nav.navigate('ExerciseDetail', { idOrSlug: 'goblet-squat' }));
    await settle(1);
    await seen();
    await act(async () => nav.goBack());
    await cleanup();
    expect(players.some((one) => one.playing)).toBe(false);
    await settle(3 * 60_000 + 10_000);
    expect(players.every((one) => one.released)).toBe(true);
  });

  it('opened from the workout goes on with the clip that is there, loaded once', async () => {
    await open({}, 'Under');
    client.setQueryData(['exercises', 'by-id', GOBLET], { id: GOBLET, video_url: NEXT });
    await cleanup();
    forgetFilms();
    forgetPlayers();
    await open({}, 'Under');
    await players[0].loaded();
    await act(async () => nav.navigate('ExerciseDetail', { idOrSlug: 'goblet-squat' }));
    await settle(1);
    await picture();
    expect(players).toHaveLength(1);
    expect(players[0].playing).toBe(true);
    expect(loads).toHaveLength(1);
  });

  it('is one thing for a screen reader; the title comes first, then the clip, the history and the muscles', async () => {
    await open();
    await seen();
    expect(clip().props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Goblet Squat, how it goes', accessibilityHint: 'Opens full screen' });
    expect(order()).toEqual(['Goblet Squat', 'the clip', 'Your history', 'MUSCLES', 'EQUIPMENT', 'HOW TO']);
  });

  it('stands in a frame of its own shape, corners 16', async () => {
    await open();
    const frame = () => StyleSheet.flatten(screen.getByTestId('exercise-detail-clip').props.style);
    await players[0].loaded(1280, 720);
    expect(frame()).toMatchObject({ width: '100%', borderRadius: 16, overflow: 'hidden' });
    expect(1 / Number(frame().aspectRatio)).toBeCloseTo(0.6667, 3);
    await players[0].loaded(720, 720);
    await act(async () => authEvents.emit('nothing'));
    expect(1 / Number(frame().aspectRatio)).toBeCloseTo(0.905, 3);
  });
});

describe("the clip stands above the client's history", () => {
  const REST = ['MUSCLES', 'EQUIPMENT', 'HOW TO'];

  it('while it loads, while it moves, and with a hundred workouts', async () => {
    history = async () => ({ data: { ...HISTORY, sessions: Array.from({ length: 100 }, (_, i) => ({ ...LIFT, workout_id: `w${i}` })) } });
    await open();
    expect(order()).toEqual(['Goblet Squat', 'the clip', 'Your history', ...REST]);
    await seen();
    expect(screen.getByTestId('exercise-history-row-99')).toBeTruthy();
    expect(order()).toEqual(['Goblet Squat', 'the clip', 'Your history', ...REST]);
  });

  it('a history that comes late goes under it, and the clip plays on', async () => {
    let send: (answer: unknown) => void = () => undefined;
    history = () => new Promise((done) => { send = done; });
    await open();
    await seen();
    expect(order()).toEqual(['Goblet Squat', 'the clip', ...REST]);
    await act(async () => send({ data: HISTORY }));
    expect(order()).toEqual(['Goblet Squat', 'the clip', 'Your history', ...REST]);
    expect(players).toHaveLength(1);
    expect([players[0].playing, players[0].released]).toEqual([true, false]);
  });

  it('with reduced motion too', async () => {
    mockStill = true;
    await open();
    await seen();
    expect(order()).toEqual(['Goblet Squat', 'the clip', 'Your history', ...REST]);
  });

  it('and when it did not load, the line stands in its place', async () => {
    again = async () => { throw new Error('no signal'); };
    await open();
    await players[0].fails();
    await settle(2000);
    expect(order()).toEqual(['Goblet Squat', FAILED, 'Your history', ...REST]);
  });

  it.each([
    ["a coach's own video", { playbackUrl: STREAM }, ["a coach's video"]],
    ['an animation', { playbackUrl: null, gifUrl: 'https://files.example/legs-027.gif' }, ['the animation']],
    ['no clip', { playbackUrl: null }, []],
  ])('%s keeps the place of today, under the history', async (_name, more, shown) => {
    await open(more);
    expect(order()).toEqual(['Goblet Squat', 'Your history', ...shown, ...REST]);
  });
});

describe('full screen', () => {
  const full = () => screen.queryByTestId('clip-full');

  it('a tap opens it on the dark green, never cut, and a second closes it; the clip goes on in both', async () => {
    await open();
    await seen();
    expect(full()).toBeNull();
    await fireEvent.press(clip());
    expect(StyleSheet.flatten(full()!.props.style)).toMatchObject({ backgroundColor: '#1E2F25' });
    expect(views()).toHaveLength(1); // one player, one view: an Android phone shows it in the last one only
    expect(views()[0].props).toMatchObject({ contentFit: 'contain', nativeControls: false });
    await picture();
    expect([players[0].playing, players[0].loop]).toEqual([true, true]);
    expect(full()!.props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Close' });
    await fireEvent.press(full()!);
    expect(views()).toHaveLength(1);
    expect(views()[0].props.contentFit).toBe('cover');
    await picture();
    expect(players[0].playing).toBe(true);
    expect(players).toHaveLength(1);
  });

  it("the phone's back button closes it, and the page stays", async () => {
    await open();
    await seen();
    await fireEvent.press(clip());
    await fireEvent(screen.getByTestId('clip-full'), 'requestClose'); // the Modal's: Android Back
    expect(views()[0].props.contentFit).toBe('cover');
    expect(screen.getByText('Goblet Squat')).toBeTruthy();
  });

  it('stops when the app goes away', async () => {
    await open();
    await seen();
    await fireEvent.press(clip());
    await picture();
    await act(async () => state('background'));
    expect(players[0].playing).toBe(false);
  });
});

describe('with reduced motion', () => {
  beforeEach(() => { mockStill = true; });

  it('the first picture stands still, and a tap plays it once', async () => {
    await open();
    await seen();
    expect([players[0].playing, players[0].currentTime]).toEqual([false, 0]);
    await fireEvent.press(clip());
    expect(players[0].playing).toBe(false);
    await picture();
    expect([players[0].playing, players[0].loop]).toEqual([true, false]);
    players[0].playing = false; // its one run is over
    players[0].currentTime = 6;
    await fireEvent.press(screen.getByTestId('clip-full'));
    await picture();
    expect([players[0].playing, players[0].currentTime]).toEqual([false, 0]);
  });

  it('a clip that ran once goes over and over again for a page with motion', async () => {
    await open();
    await seen();
    await fireEvent.press(clip());
    await picture();
    await fireEvent.press(screen.getByTestId('clip-full'));
    await cleanup();
    mockStill = false;
    await open();
    await picture();
    expect([players[0].playing, players[0].loop]).toEqual([true, true]);
  });
});

describe('a link that no longer plays', () => {
  it('is asked for again once, without a word, and the clip goes on', async () => {
    await open();
    await seen();
    await settle(65 * 60_000);
    await players[0].fails();
    await settle();
    expect(players[0].links).toEqual([LINK, NEXT]);
    expect(asked('/exercises/')).toBe(1);
    await players[0].loaded();
    expect(players[0].playing).toBe(true);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it("twice: today's line, and no frame", async () => {
    await open();
    await players[0].fails();
    await settle();
    expect(screen.queryByText(FAILED)).toBeNull();
    await players[0].fails();
    expect(screen.getByText(FAILED)).toBeTruthy();
    expect(screen.queryByTestId('clip')).toBeNull();
    expect(screen.getByText('Hold one dumbbell at your chest.')).toBeTruthy();
  });

  it("and no answer to the question for a new one: today's line", async () => {
    again = async () => { throw Object.assign(new Error('not found'), { response: { status: 404 } }); };
    await open();
    await players[0].fails();
    await settle(2000);
    expect(screen.getByText(FAILED)).toBeTruthy();
  });

  it('after it had moved, and the client comes back from another page: it is asked for once more, and moves again', async () => {
    await open();
    await seen();
    again = async () => { throw new Error('no signal'); };
    await players[0].fails();
    await settle(2000);
    await act(async () => nav.navigate('Over'));
    again = async () => ({ data: { id: GOBLET, name: 'Goblet Squat', video_url: NEXT } });
    await act(async () => nav.goBack());
    await settle(1);
    expect(players).toHaveLength(2);
    await seen(1);
    expect(players.map((one) => [one.playing, one.released])).toEqual([[false, true], [true, false]]);
  });

  it('while it stands full screen closes that too', async () => {
    await open();
    await players[0].loaded();
    await fireEvent.press(clip());
    await players[0].fails();
    await settle();
    await players[0].fails();
    expect(screen.queryByTestId('clip-full')).toBeNull();
    expect(screen.getByText(FAILED)).toBeTruthy();
  });
});

describe("what stays as it is", () => {
  it.each([
    ['a stream on an exercise of our list', { playbackUrl: STREAM }],
    ['a file on an exercise that is not in our list', { name: 'Sam taught me this', playbackUrl: LINK }],
  ])("a coach's own video, %s: sound, controls, one run, and it starts by a tap", async (_name, more) => {
    await open(more);
    const view = screen.getByTestId('exercise-detail-player');
    expect(view.props).toMatchObject({ allowsPictureInPicture: true, fullscreenOptions: { enable: true } });
    expect(view.props.nativeControls).not.toBe(false);
    expect(players).toHaveLength(1);
    expect(players[0]).toMatchObject({ playing: false, loop: false, muted: false, audioMixingMode: 'auto', caching: false });
    await fireEvent.press(within(screen.getByTestId('bar')).getByLabelText('Play demonstration'));
    expect(players[0].playing).toBe(true);
    await players[0].fails();
    expect(screen.getByText(FAILED)).toBeTruthy();
    expect(within(screen.getByTestId('bar')).queryByTestId('exercise-detail-play')).toBeNull();
  });

  it('no clip: no frame and no player, which would keep the phone from emptying its copies', async () => {
    await open({ playbackUrl: null });
    expect(screen.queryByTestId('clip')).toBeNull();
    expect(screen.queryByTestId('exercise-detail-player')).toBeNull();
    expect(players).toHaveLength(0);
    expect(screen.getByText('HOW TO')).toBeTruthy();
  });

  it('an animation: drawn as before, with the sign in the bar', async () => {
    await open({ playbackUrl: null, gifUrl: 'https://files.example/legs-027.gif' });
    expect(screen.getByTestId('exercise-detail-animation')).toBeTruthy();
    expect(within(screen.getByTestId('bar')).getByLabelText('Show demonstration')).toBeTruthy();
    expect(players).toHaveLength(0);
  });
});
