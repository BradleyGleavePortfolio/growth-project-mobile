/**
 * LINE-CLIPS-M: which clip belongs to an exercise, and what a page does while it does not know. Only the network and the
 * phone's video part are faked.
 */
import React from 'react';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Exercise } from '../../../../../api/exerciseLibraryApi';
import { forgetPlayers, players } from '../../../../../testSupport/fakeVideo';
import { forgetFilms } from '../clipFilms';
import { clipSource, listIdOf, useClip, type ClipOf } from '../useClips';

let mockMissing = false;
jest.mock('expo-video', () => {
  if (mockMissing) throw new Error("Cannot find native module 'ExpoVideo'");
  return jest.requireActual('../../../../../testSupport/fakeVideo').fakeVideo();
});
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
/** The server takes a moment, as it does. */
const slowly = (url: string | null) => mockRead.mockImplementation((id: string) => new Promise((done) => { setTimeout(() => done({ data: answer(id, url) }), 300); }));
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  jest.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockRead.mockReset().mockImplementation(async (id: string) => ({ data: answer(id, link(id)) }));
  forgetPlayers();
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); });

// First in the file: afterwards the video part is there.
it('a phone without the video part: every page is without a clip, and nothing breaks', async () => {
  mockMissing = true;
  known(GOBLET, link(GOBLET));
  const { result } = await open(goblet);
  expect(result.current).toBeNull();
  await settle();
  expect(mockRead).not.toHaveBeenCalled();
  mockMissing = false;
});

describe('the exercise in our list', () => {
  it("reads the list's id, words for an id, and the name of an id the phone or a coach made", () => {
    expect(listIdOf(goblet)).toBe(GOBLET);
    expect(listIdOf({ exerciseId: 'childs-pose', exerciseName: 'Stretch' })).toBe(POSE);
    expect(listIdOf({ exerciseId: 'manual:goblet-squat', exerciseName: 'goblet squats' })).toBe(GOBLET);
    expect(listIdOf({ exerciseId: 'ex_9fk2', exerciseName: "Child's Pose" })).toBe(POSE);
    expect(listIdOf({ exerciseId: '3f0c1d2e-0000-4000-8000-1234567890ab', exerciseName: 'Goblet Squat' })).toBe(GOBLET);
  });

  it('a name the list does not know has no clip, and nothing is asked for it', async () => {
    expect(listIdOf({ exerciseId: 'ex_1', exerciseName: 'Sled Push With Sam' })).toBeNull();
    expect(listIdOf({ exerciseId: '', exerciseName: '' })).toBeNull();
    const { result } = await open(ex('ex_1', 'Sled Push With Sam'));
    await settle();
    expect(result.current).toBeNull();
    expect(mockRead).not.toHaveBeenCalled();
    expect(players).toHaveLength(0);
  });
});

describe('the address in an answer', () => {
  it('is one MP4 file, and never a stream or an open page', () => {
    expect(clipSource(answer(GOBLET, link(GOBLET)))).toBe(link(GOBLET));
    expect(clipSource(answer(GOBLET, ` ${link(GOBLET)} `))).toBe(link(GOBLET));
    for (const other of [null, '', 'https://stream.example/a.m3u8', 'https://stream.example/a.m3u8?file=b.mp4', 'http://files.example/a.mp4', 'https://video.example/watch?v=1']) {
      expect(clipSource(answer(GOBLET, other))).toBeNull();
    }
    expect(clipSource(undefined)).toBeNull();
  });
});

describe('what the page does', () => {
  it('known to have none: the page is without one from the first moment, and stays so', async () => {
    known(GOBLET, null);
    const { result } = await open(goblet);
    expect(result.current).toBeNull();
    await settle();
    await wait(5000);
    expect(result.current).toBeNull();
    expect(players).toHaveLength(0);
  });

  it('nothing known, and this phone never saw a clip: no empty frame while it asks', async () => {
    const { result } = await open(goblet);
    expect(result.current).toBeNull();
    await settle();
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(players).toHaveLength(1);
    // The clip does not push itself in during this set.
    await players[0].loaded();
    expect(result.current).toBeNull();
  });

  it('nothing known, on a phone that has seen a clip: the frame stands there at once and fills', async () => {
    known(POSE, link(POSE));
    slowly(link(GOBLET));
    const { result } = await open(goblet);
    expect(result.current).toMatchObject({ id: GOBLET, player: null });
    await wait(300);
    await players[0].loaded();
    expect(result.current?.player).toBe(players[0]);
    await act(async () => result.current?.onFirstPicture());
    await wait(60_000);
    expect(result.current).not.toBeNull();
  });

  it('the server says none while the frame waits: the page closes up at once', async () => {
    known(POSE, link(POSE));
    slowly(null);
    const { result } = await open(goblet);
    expect(result.current).not.toBeNull();
    await wait(300);
    expect(result.current).toBeNull();
  });

  it('no picture within 1.5 seconds: without one for this set, with it from the next', async () => {
    known(GOBLET, link(GOBLET));
    const { result, rerender } = await open(goblet);
    await settle();
    await wait(1400);
    expect(result.current).not.toBeNull();
    await wait(200);
    expect(result.current).toBeNull();
    await players[0].loaded();
    await wait(5000);
    expect(result.current).toBeNull();
    await rerender({ exercise: ex(GOBLET, 'Goblet Squat', 1) });
    expect(result.current?.player).toBe(players[0]);
    expect(players).toHaveLength(1);
  });

  it('the next set of the same exercise goes on with the clip that plays', async () => {
    known(GOBLET, link(GOBLET));
    const { result, rerender } = await open(goblet);
    await settle();
    await players[0].loaded();
    await act(async () => result.current?.onFirstPicture());
    await rerender({ exercise: ex(GOBLET, 'Goblet Squat', 1) });
    await wait(5000);
    expect(result.current?.player).toBe(players[0]);
    expect(players).toHaveLength(1);
  });

  it('no signal: only the first page waits for it, the next ones are without a clip from the start', async () => {
    known(GOBLET, link(GOBLET));
    const first = await open(goblet);
    await settle();
    await wait(1600);
    await first.unmount();
    const next = await open(ex(GOBLET, 'Goblet Squat', 1));
    expect(next.result.current).toBeNull();
    await settle();
    await players[0].loaded();
    await next.unmount();
    expect((await open(ex(GOBLET, 'Goblet Squat', 2))).result.current).not.toBeNull();
  });

  it('a square clip gives a square frame, and the next page has it from the start', async () => {
    known(GOBLET, link(GOBLET));
    const first = await open(goblet);
    expect(first.result.current?.shape).toBe('wide');
    await settle();
    await players[0].loaded(1080, 1080);
    expect(first.result.current?.shape).toBe('square');
    await first.unmount();
    expect((await open(goblet)).result.current?.shape).toBe('square');
  });
});

describe('the link', () => {
  it('an hour-old link is read again before it is used', async () => {
    known(GOBLET, link(GOBLET, 1), 55);
    mockRead.mockResolvedValue({ data: answer(GOBLET, link(GOBLET, 2)) });
    await open(goblet);
    await settle();
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(players[0].links).toEqual([link(GOBLET, 2)]);
  });

  it('a younger one is used as it is', async () => {
    known(GOBLET, link(GOBLET, 1), 40);
    await open(goblet);
    await settle();
    expect(mockRead).not.toHaveBeenCalled();
    expect(players[0].links).toEqual([link(GOBLET, 1)]);
  });

  it('a refused link is read again once; refused twice, the page is without a clip', async () => {
    known(GOBLET, link(GOBLET, 1));
    mockRead.mockResolvedValue({ data: answer(GOBLET, link(GOBLET, 2)) });
    const { result } = await open(goblet);
    await settle();
    await players[0].fails();
    await settle();
    expect(players[0].links).toEqual([link(GOBLET, 1), link(GOBLET, 2)]);
    expect(result.current).not.toBeNull();
    await players[0].fails();
    await settle();
    expect(result.current).toBeNull();
    expect(mockRead).toHaveBeenCalledTimes(1);
  });
});

describe('one clip, one player', () => {
  beforeEach(() => { known(GOBLET, link(GOBLET)); known(POSE, link(POSE)); });

  it('the next page of the same exercise takes the player over; nothing is loaded twice', async () => {
    const now = await open(goblet);
    await settle();
    await players[0].loaded();
    await now.unmount();
    const rest = await open(ex(GOBLET, 'Goblet Squat', 1));
    await settle();
    expect(rest.result.current?.player).toBe(players[0]);
    expect(players).toHaveLength(1);
  });

  it('a page under it gives the player up, and has it back when it is in front again', async () => {
    const place = placeOf();
    const start = await open(goblet, place);
    await settle();
    await players[0].loaded();
    place.front = false;
    await start.rerender({ exercise: goblet });
    const now = await open(goblet);
    await settle();
    expect(now.result.current?.player).toBe(players[0]);
    expect(start.result.current).toMatchObject({ player: null });
    await now.unmount();
    place.front = true;
    await start.rerender({ exercise: { ...goblet } });
    await settle();
    expect(start.result.current?.player).toBe(players[0]);
  });

  it('two wait in reserve, and three minutes later none is left', async () => {
    for (const [id, name] of [[GOBLET, 'Goblet Squat'], [POSE, "Child's Pose"], ['seed:legs-001', 'x'], ['seed:legs-002', 'y']]) {
      known(id, link(id));
      const page = await open(ex(id, name));
      await settle();
      await players[players.length - 1].loaded();
      await page.unmount();
    }
    expect(players.map((one) => one.released)).toEqual([true, true, false, false]);
    await wait(3 * 60_000 + 10);
    expect(players.every((one) => one.released)).toBe(true);
  });
});
