/**
 * LO seat, mobile#1326 round 1, B1, B2 and C1: which clip belongs to an exercise, and what a page does while it does not know. Only the network and the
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


it('LO B1: a clip that failed on the page under this one does not break that page when it closes', async () => {
  known(GOBLET, link(GOBLET, 1));
  mockRead.mockRejectedValue(new Error('no signal'));
  const place = placeOf();
  const start = await open(goblet, place);
  await settle();
  await players[0].fails();
  await wait(5000);
  expect(start.result.current).toBeNull();
  // The client taps Start: the workout opens over it and asks for the same exercise.
  place.front = false;
  await start.rerender({ exercise: goblet });
  const now = await open(goblet);
  await settle();
  await now.unmount();
  // Back from the workout: the page before it closes.
  await expect((async () => { await start.unmount(); })()).resolves.toBeUndefined();
});

it('LO B2: the signal goes while the clip moves: the page of this set stays as it is', async () => {
  known(GOBLET, link(GOBLET, 1));
  mockRead.mockRejectedValue(new Error('no signal'));
  const { result } = await open(goblet);
  await settle();
  await players[0].loaded();
  await act(async () => result.current?.onFirstPicture());
  await wait(20_000);
  expect(result.current).not.toBeNull();
  await players[0].fails();
  await wait(5000);
  expect(result.current).not.toBeNull();
});

it('LO B2b: while a new link is awaited without a signal, the next page does not open with an empty frame', async () => {
  known(GOBLET, link(GOBLET, 1));
  mockRead.mockImplementation(() => new Promise((_, no) => { setTimeout(() => no(new Error('timeout')), 30_000); }));
  const now = await open(goblet);
  await settle();
  await players[0].loaded();
  await act(async () => now.result.current?.onFirstPicture());
  await players[0].fails();
  await now.unmount();
  const rest = await open(ex(GOBLET, 'Goblet Squat', 1));
  expect(rest.result.current).toBeNull();
});

it('LO C: a short gap at the first set does not cost the clip for the whole exercise (one slot for all pages)', async () => {
  known(GOBLET, link(GOBLET, 1));
  mockRead.mockRejectedValue(new Error('no signal'));
  const { result, rerender } = await open(goblet);
  await settle();
  await players[0].fails();
  await wait(5000);
  expect(result.current).toBeNull();
  mockRead.mockResolvedValue({ data: answer(GOBLET, link(GOBLET, 2)) });
  await rerender({ exercise: ex(GOBLET, 'Goblet Squat', 1) });
  await settle();
  expect(players.length).toBe(2);
});
