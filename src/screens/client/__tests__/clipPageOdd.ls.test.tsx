/**
 * LS seat, round 1 of growth-project-mobile#1352: the exercise's own page under late, lost, half loaded and doubled input.
 * The real page in a real navigator; only the server (services/api) and the phone's video part are faked. Addresses are made up.
 */
import React from 'react';
import { AppState, Platform, Text, View, type AppStateStatus } from 'react-native';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackHeaderProps } from '@react-navigation/native-stack';
import { forgetPlayers, players } from '../../../testSupport/fakeVideo';
import { authEvents } from '../../../utils/authEvents';
import { PICKER_ROWS } from '../../../utils/workout/exerciseSearch';
import { forgetFilms } from '../active-workout/line/clipFilms';
import { useClipSlot } from '../active-workout/line/clipSlot';
import { listIdOf } from '../active-workout/line/useClips';
import ExerciseDetailScreen from '../ExerciseDetailScreen';

jest.mock('expo-video', () => jest.requireActual('../../../testSupport/fakeVideo').fakeVideo());
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...asked: unknown[]) => mockGet(...asked), defaults: { baseURL: 'http://test.local' } } }));
let mockStill = false;
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockStill }));
jest.mock('../../../ui/skeletons/Skeleton', () => ({ SkeletonScreen: () => null }));

const FAILED = 'The demonstration did not load. Follow the instructions below.';
const rows = PICKER_ROWS.slice(0, 40);
const link = (id: string, n = 1) => `https://files.example/${id.replace('seed:', '')}.mp4?token=${n}`;
const notFound = () => Object.assign(new Error('not found'), { response: { status: 404 } });
const noSignal = () => new Error('Network Error');
type Row = { id: string; name: string };
const pageOf = (row: Row, playbackUrl: string | null) => ({ id: row.id, slug: row.id, name: row.name, category: 'legs', primaryMuscle: 'quads', secondaryMuscles: [], equipment: ['dumbbell'], difficulty: '', instructions: ['Stand tall.'], playbackUrl, gifUrl: null });
const GOBLET = PICKER_ROWS.find((row) => row.name === 'Goblet Squat')!;

let catalog: (id: string) => Promise<unknown>;
let byId: (id: string) => Promise<unknown>;
type Pages = { ExerciseDetail: { idOrSlug: string }; Under: undefined; Over: undefined };
const Stack = createNativeStackNavigator<Pages>();
let nav = createNavigationContainerRef<Pages>();
let client: QueryClient;
let state: (next: AppStateStatus) => void = () => undefined;
function Under() {
  const clip = useClipSlot({ exerciseId: GOBLET.id, exerciseName: GOBLET.name });
  return <View testID="under">{clip?.draw?.({} as never, { panel: '#E1EAE2' } as never, {} as never)}</View>;
}
const Bar = ({ options }: NativeStackHeaderProps) => <View testID="bar">{options.headerRight?.({ canGoBack: true })}</View>;
const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function open(first: keyof Pages = 'ExerciseDetail', id: string = GOBLET.id): Promise<void> {
  await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator initialRouteName={first}>
          <Stack.Screen name="Under" component={Under} />
          <Stack.Screen name="ExerciseDetail" component={ExerciseDetailScreen} initialParams={{ idOrSlug: id }} options={{ header: Bar }} />
          <Stack.Screen name="Over">{() => <Text>Over</Text>}</Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await settle(1);
}
const views = () => screen.queryAllByTestId('clip-view', { includeHiddenElements: true });
const picture = () => act(async () => { views().forEach((one) => (one.props.onFirstFrameRender as () => void)()); });
const seen = async (at = 0) => { await players[at].loaded(); await picture(); };
const clip = () => screen.getByTestId('clip');
const full = () => screen.queryByTestId('clip-full');
const cover = () => screen.queryByTestId('clip-cover', { includeHiddenElements: true });
const line = () => screen.queryByText(FAILED);
const moving = () => players.filter((one) => one.playing && !one.released).length;
const held = () => players.filter((one) => !one.released).length;
const go = (id: string) => act(async () => nav.navigate('ExerciseDetail', { idOrSlug: id }));

const OS = Platform.OS;
beforeEach(() => {
  jest.useFakeTimers();
  mockStill = false;
  forgetPlayers();
  nav = createNavigationContainerRef<Pages>();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const row = (id: string) => PICKER_ROWS.find((one) => one.id === id)!;
  catalog = async (id) => ({ data: pageOf(row(id), link(id)) });
  byId = async (id) => ({ data: { id, name: row(id).name, video_url: link(id, 2) } });
  mockGet.mockReset().mockImplementation((url: string) => {
    const id = decodeURIComponent(url.split('/').pop()!);
    if (url.startsWith('/exercise-catalog/')) return catalog(id);
    if (url.startsWith('/workouts/exercise-history')) return Promise.reject(noSignal());
    return byId(id);
  });
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((name, fn) => {
    if (name === 'change') state = (next) => { AppState.currentState = next; (fn as (to: AppStateStatus) => void)(next); };
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); Platform.OS = OS; jest.useRealTimers(); jest.restoreAllMocks(); });

describe('which clip belongs to a page', () => {
  it('every exercise of our list is found by its id, and by its name alone, as itself', () => {
    const wrong = PICKER_ROWS.filter((row) => listIdOf({ exerciseId: row.id, exerciseName: row.name }) !== row.id
      || listIdOf({ exerciseId: 'c0a8012e-0000-4000-8000-000000000027', exerciseName: row.name }) !== row.id);
    expect(wrong.map((row) => row.name)).toEqual([]);
  });

  it.each([
    ['upper case', 'https://files.example/A.MP4', 'clip'],
    ['mp4 only in the words after the question mark', 'https://stream.example/a.m3u8?file=b.mp4', 'coach'],
    ['a stream behind a folder of that name', 'https://stream.example/a.mp4/list.m3u8', 'coach'],
    ['no https', 'http://files.example/a.mp4', 'coach'],
    ['empty', '', 'none'],
  ])('%s', async (_name, url, kind) => {
    catalog = async () => ({ data: pageOf(GOBLET, url) });
    await open();
    expect([!!screen.queryByTestId('clip'), !!screen.queryByTestId('exercise-detail-player')]).toEqual([kind === 'clip', kind === 'coach']);
    if (kind === 'clip') expect(players[0].links).toEqual([url.trim()]);
    if (kind === 'clip') expect(players[0].caching).toBe(true);
  });
});

describe('late', () => {
  it('a workout page that still waits for its answer does not hold up the page that has the link', async () => {
    byId = () => new Promise(() => undefined); // GET /exercises/:id hangs on a weak signal
    await open('Under');
    await go(GOBLET.id);
    await settle(1);
    expect(clip()).toBeTruthy();
    await settle(10_000);
    expect(players.map((one) => one.links[0])).toEqual([link(GOBLET.id)]);
  });

  it('and when that answer never comes the page does not say that the demonstration did not load', async () => {
    let refuse: (error: Error) => void = () => undefined;
    byId = () => new Promise((_done, no) => { refuse = no; });
    await open('Under');
    await go(GOBLET.id);
    await settle(1);
    await act(async () => refuse(noSignal()));
    await settle(1500); // the phone asks once more
    await act(async () => refuse(noSignal()));
    await settle(10);
    expect(line()).toBeNull();
  });

  it('closed in the middle of loading: nothing plays, and nothing is made after it', async () => {
    let send: (answer: unknown) => void = () => undefined;
    catalog = () => new Promise((done) => { send = done; });
    await open('Under');
    byId = async () => { throw notFound(); };
    await go(GOBLET.id);
    await act(async () => nav.goBack());
    const before = players.length;
    await act(async () => send({ data: pageOf(GOBLET, link(GOBLET.id)) }));
    await settle(5000);
    expect([players.length, moving()]).toEqual([before, 0]);
  });
});

describe('lost', () => {
  it('a clip that has moved and is then lost for good leaves a word or a picture, also after a tap', async () => {
    await open();
    await seen();
    byId = async () => { throw noSignal(); };
    await players[0].fails();
    await settle(2000);
    if (screen.queryByTestId('clip')) await fireEvent.press(clip());
    await settle(2000);
    if (full()) await fireEvent.press(full()!);
    await settle(2000);
    expect(!!line() || !cover()).toBe(true); // a word, or a picture: not an empty frame with neither
  });

  it('comes back when the signal does, at the latest when the page is opened again', async () => {
    await open('Under');
    await go(GOBLET.id);
    await settle(1);
    byId = async () => { throw noSignal(); };
    await players[0].fails();
    await settle(2000);
    expect(line()).toBeTruthy();
    await act(async () => nav.goBack());
    byId = async (id) => ({ data: { id, name: GOBLET.name, video_url: link(id, 3) } });
    await go(GOBLET.id);
    await settle(3000);
    expect(clip()).toBeTruthy();
    await seen(players.length - 1);
    expect(moving()).toBe(1);
  });

  it('a new link that comes while the app is away does not play there', async () => {
    await open();
    await seen();
    await act(async () => state('background'));
    await players[0].fails();
    await settle();
    await players[0].loaded();
    expect(moving()).toBe(0);
    await act(async () => state('active'));
    expect(moving()).toBe(1);
  });
});

describe('twice', () => {
  it.each(['ios', 'android'] as const)('%s: many quick taps never leave the page without its clip, and one film plays', async (os) => {
    Platform.OS = os;
    await open();
    await seen();
    for (let i = 0; i < 7; i += 1) {
      await fireEvent.press(full() ?? clip());
      expect(views().length).toBeLessThanOrEqual(1);
      await settle(60);
    }
    if (full()) await fireEvent.press(full()!);
    await settle(1000);
    expect(views()).toHaveLength(1);
    await picture();
    expect([players.length, moving()]).toEqual([1, 1]);
  });

  it('two taps on the frame in the same moment open it once', async () => {
    await open();
    await seen();
    await act(async () => { fireEvent.press(clip()); fireEvent.press(clip()); });
    expect(screen.queryAllByTestId('clip-full')).toHaveLength(1);
  });
});

describe('many', () => {
  it('forty exercises in a hurry: one plays, at most four are held, and all go after the last page', async () => {
    await open('Under');
    for (const row of rows) {
      await go(row.id);
      await settle(1);
      const mine = players[players.length - 1];
      if (mine && !mine.released && row !== rows[7]) { await mine.loaded(); await picture(); }
      expect(moving()).toBeLessThanOrEqual(1);
      expect(held()).toBeLessThanOrEqual(4); // the page of the workout under it, two spare, and this one
      await act(async () => nav.goBack());
      expect(moving()).toBeLessThanOrEqual(1);
    }
    await cleanup();
    await settle(3 * 60_000 + 10_000);
    expect([moving(), held()]).toEqual([0, 0]);
  });

  it('another exercise on the same open page: its own clip, and the one before stands still', async () => {
    await open();
    await seen();
    await act(async () => nav.setParams({ idOrSlug: rows[3].id } as never));
    await settle(1);
    await seen(1);
    expect(players[1].links).toEqual([link(rows[3].id)]);
    expect([players[0].playing, players[1].playing]).toEqual([false, true]);
    expect(clip().props.accessibilityLabel).toBe(`${rows[3].name}, how it goes`);
  });
});

describe('something else comes', () => {
  it('a sign out while it stands full screen: no player stays, no error', async () => {
    await open();
    await seen();
    await fireEvent.press(clip());
    await picture();
    await act(async () => authEvents.emit('logout'));
    expect([moving(), held()]).toEqual([0, 0]);
    await cleanup();
  });

  it('reduced motion turned on and off while it plays, on the page and full screen', async () => {
    await open();
    await seen();
    mockStill = true;
    await act(async () => state('inactive'));
    await act(async () => state('active'));
    expect(moving()).toBe(0);
    await fireEvent.press(clip());
    await picture();
    expect([moving(), players[0].loop]).toEqual([1, false]);
    mockStill = false;
    await act(async () => state('inactive'));
    await act(async () => state('active'));
    expect([moving(), players[0].loop]).toEqual([1, true]);
  });

  it("a coach's own video closed while it plays is given back", async () => {
    catalog = async () => ({ data: pageOf(GOBLET, 'https://stream.example/a.m3u8') });
    await open('Under');
    await go(GOBLET.id);
    await settle(1);
    const mine = players.find((one) => one.audioMixingMode === 'auto')!;
    await fireEvent.press(within(screen.getByTestId('bar')).getByLabelText('Play demonstration'));
    expect(mine.playing).toBe(true);
    await act(async () => nav.goBack());
    await settle(1);
    expect(mine.released).toBe(true);
  });
});
