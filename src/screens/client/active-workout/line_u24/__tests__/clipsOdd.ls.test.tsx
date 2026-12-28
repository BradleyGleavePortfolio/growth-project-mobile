/**
 * LS seat, round 1: the clips of the "Line by line" pages under odd and wrong input: a phone that loses its signal, a page
 * under another one, an iPhone's order of events, twenty exercises in a hurry. Only the network and the video part are faked.
 */
import React from 'react';
import { TextInput } from 'react-native';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Exercise } from '../../../../../api/exerciseLibraryApi';
import { forgetPlayers, players } from '../../../../../testSupport/fakeVideo';
import { forgetFilms } from '../clipFilms';
import { useClipSlot } from '../clipSlot';
import { LinePage, type LineDraw } from '../LinePage';
import { useClip, type ClipOf } from '../useClips';

jest.mock('expo-video', () => jest.requireActual('../../../../../testSupport/fakeVideo').fakeVideo());
const mockRead = jest.fn();
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => mockRead(id) } }));
/** Each page of a test has its own: whether it is the one in front. */
const placeOf = () => { const place = { front: true, isFocused: () => place.front, addListener: () => () => undefined }; return place; };
const mockPlace = React.createContext(placeOf());
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => jest.requireActual('react').useContext(mockPlace),
}));

const GOBLET = 'seed:legs-027';
const POSE = 'seed:mob-009';
const link = (id: string, n = 1) => `https://files.example/${id.replace('seed:', '')}.mp4?token=${n}`;
const answer = (id: string, url: string | null) => ({ id, name: id, video_url: url }) as unknown as Exercise;
const ex = (exerciseId: string, exerciseName: string, done = 0): ClipOf => ({
  exerciseId, exerciseName, sets: [0, 1, 2].map((n) => ({ reps: 10, weight: 35, completed: n < done })),
});
const goblet = ex(GOBLET, 'Goblet Squat');

let client: QueryClient;
const ago = (minutes: number) => ({ updatedAt: Date.now() - minutes * 60_000 });
const known = (id: string, url: string | null, minutes = 1) => client.setQueryData(['exercises', 'by-id', id], answer(id, url), ago(minutes));
const open = (first: ClipOf | null, place = placeOf()) => renderHook(({ exercise }: { exercise: ClipOf | null }) => useClip(exercise), {
  initialProps: { exercise: first },
  wrapper: ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}><mockPlace.Provider value={place}>{children}</mockPlace.Provider></QueryClientProvider>
  ),
});
const settle = () => act(async () => { await Promise.resolve(); await jest.advanceTimersByTimeAsync(0); });
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  jest.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockRead.mockReset().mockImplementation(async (id: string) => ({ data: answer(id, link(id)) }));
  forgetPlayers();
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); });

const noSignal = () => mockRead.mockRejectedValue(new Error('Network Error'));
/** The clip was refused or did not load, and no new link could be read. */
const failsForGood = async (n: number) => { await players[n].fails(); await settle(); await wait(2000); };

describe('a clip that did not load, on two pages at once', () => {
  it('the page before the workout goes away without an error after the open workout took the clip', async () => {
    known(GOBLET, link(GOBLET), 10); // read on the way to the gym
    noSignal();
    const under = placeOf();
    const start = await open(goblet, under);
    await settle();
    await failsForGood(0);
    expect(start.result.current).toBeNull();
    // Start: the workout opens over it, on the same exercise.
    under.front = false;
    await start.rerender({ exercise: goblet });
    const now = await open(goblet);
    await settle();
    await now.unmount();
    // The page under it closes. A player that was given back throws on both systems when it is told to pause.
    await expect(start.unmount()).resolves.not.toThrow();
  });
});

describe('a clip that plays', () => {
  it('stays for the set when the signal goes: the page does not close up under a hand', async () => {
    known(GOBLET, link(GOBLET), 10);
    const { result } = await open(goblet);
    await settle();
    await players[0].loaded();
    await act(async () => result.current?.onFirstPicture());
    await wait(60_000);
    expect(result.current).not.toBeNull();
    // Android reads the clip again for each round; now it can not.
    noSignal();
    await failsForGood(0);
    expect(result.current).not.toBeNull();
  });
});

describe('a page with a field in use', () => {
  it('the number a client is typing stays in its field when the clip goes', async () => {
    known(GOBLET, link(GOBLET), 10);
    const made = jest.fn();
    const Field = () => { React.useEffect(() => { made(); }, []); return <TextInput testID="field" />; };
    const Page = ({ typing }: { typing: boolean }) => {
      const clip = useClipSlot(goblet);
      const numbers: LineDraw = { kind: 'lead', text: '35 lb, 10 times', draw: () => <Field /> };
      return <LinePage page="now" top="dots" onTop={() => undefined} typing={typing} button={{ label: 'Done', onPress: () => undefined }} groups={clip ? [[clip], [numbers]] : [[numbers]]} />;
    };
    const tree = (typing: boolean) => (
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={{ insets: { top: 59, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 393, height: 852 } }}><Page typing={typing} /></SafeAreaProvider>
      </QueryClientProvider>
    );
    const view = await render(tree(false));
    await settle();
    await players[0].loaded();
    await act(async () => { (screen.getByTestId('clip-view', { includeHiddenElements: true }).props.onFirstFrameRender as () => void)(); });
    await wait(5000);
    await act(async () => { view.rerender(tree(true)); }); // the keyboard is up, the clip steps aside
    expect(made).toHaveBeenCalledTimes(1);
    noSignal();
    await failsForGood(0);
    expect(made).toHaveBeenCalledTimes(1); // made anew, the field lets go of the keyboard
  });
});

describe('a gym without a signal', () => {
  it('only the first page waits for a clip; the next exercise opens without an empty frame', async () => {
    known(GOBLET, link(GOBLET), 10);
    known(POSE, link(POSE), 10);
    noSignal();
    const { result, rerender } = await open(goblet);
    await settle();
    await wait(1600);
    expect(result.current).toBeNull();
    await rerender({ exercise: ex(POSE, "Child's Pose") });
    expect(result.current).toBeNull();
  });
});

describe('one hook for all pages of the workout (LineWorkout asks for the clip, as agreed)', () => {
  it('a clip that did not load for the first set is tried again for a later one', async () => {
    known(GOBLET, link(GOBLET), 10);
    noSignal();
    const { result, rerender } = await open(goblet);
    await settle();
    await failsForGood(0);
    expect(result.current).toBeNull();
    mockRead.mockReset().mockImplementation(async (id: string) => ({ data: answer(id, link(id, 2)) })); // the signal is back
    await rerender({ exercise: ex(GOBLET, 'Goblet Squat', 1) });
    await settle();
    await rerender({ exercise: ex(GOBLET, 'Goblet Squat', 2) });
    await settle();
    expect(players.length + mockRead.mock.calls.length).toBeGreaterThan(2);
  });
});

describe('an iPhone', () => {
  it('says how large the picture is after it says that it is ready: the page still gets a square frame', async () => {
    known(GOBLET, link(GOBLET));
    const { result } = await open(goblet);
    await settle();
    // expo-video 56, VideoPlayerObserver.swift: "ready" comes from the buffer, the tracks from a task of their own.
    const player = players[0] as unknown as { videoTrack: unknown; say: (name: string, payload: Record<string, unknown>) => void };
    await act(async () => player.say('statusChange', { status: 'readyToPlay' }));
    player.videoTrack = { size: { width: 1080, height: 1080 } };
    await act(async () => player.say('sourceLoad', { availableVideoTracks: [player.videoTrack] }));
    expect(result.current?.shape).toBe('square');
  });
});

describe('three exercises back to back, two without a clip', () => {
  it('the clip of the first is loaded once, not once for each round', async () => {
    known(GOBLET, link(GOBLET));
    known(POSE, null);
    known('seed:legs-001', null);
    const { result, rerender } = await open(goblet);
    for (const round of [0, 1, 2]) {
      await rerender({ exercise: ex(GOBLET, 'Goblet Squat', round) });
      await settle();
      if (!round) await players[0].loaded();
      expect(result.current?.player).toBe(players[0]);
      for (const id of [POSE, 'seed:legs-001']) { await rerender({ exercise: ex(id, 'x', round) }); await settle(); }
    }
    expect(players).toHaveLength(1);
  });
});

describe('twenty exercises in a hurry', () => {
  it('the clip in front is always that of its exercise, three players at most, none left behind', async () => {
    const all = [[GOBLET, 'Goblet Squat'], [POSE, "Child's Pose"], ...Array.from({ length: 18 }, (_, n) => [`seed:legs-0${String(n + 1).padStart(2, '0')}`, `x${n}`])]
      .filter(([id], n, rows) => rows.findIndex(([one]) => one === id) === n);
    all.forEach(([id]) => known(id, link(id)));
    const { result, rerender, unmount } = await open(ex(all[0][0], all[0][1]));
    for (let turn = 0; turn < 3; turn += 1) {
      for (const [id, name] of all) {
        await rerender({ exercise: ex(id, name) });
        const shown = result.current?.player as unknown as { links: string[]; released: boolean } | null | undefined;
        if (shown) { expect(shown.released).toBe(false); expect(shown.links[0]).toBe(link(id)); }
        if (turn) await settle();
        const later = result.current?.player as unknown as { links: string[] } | null | undefined;
        if (later) expect(later.links[0]).toBe(link(id));
      }
    }
    await settle();
    expect(players.filter((one) => !one.released).length).toBeLessThanOrEqual(3);
    await unmount();
    await wait(3 * 60_000 + 10);
    expect(players.filter((one) => !one.released)).toHaveLength(0);
  });
});
