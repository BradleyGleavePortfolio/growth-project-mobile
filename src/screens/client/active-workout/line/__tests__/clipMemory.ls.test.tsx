/**
 * LS seat, round 1: the clips of the "Line by line" pages under odd and wrong input: a phone that loses its signal, a page
 * under another one, an iPhone's order of events, twenty exercises in a hurry. Only the network and the video part are faked.
 */
import React from 'react';
import { Platform } from 'react-native';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Exercise } from '../../../../../api/exerciseLibraryApi';
import { forgetPlayers, players } from '../../../../../testSupport/fakeVideo';
import { forgetFilms } from '../clipFilms';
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

beforeEach(() => {
  jest.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockRead.mockReset().mockImplementation(async (id: string) => ({ data: answer(id, link(id)) }));
  forgetPlayers();
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); });

const asked = jest.fn();
beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  asked.mockReset().mockImplementation(async () => ({ ok: true, status: 200, blob: async () => 'bytes' }));
  Object.assign(global, {
    fetch: asked,
    FileReader: class { result = ''; onload?: () => void; readAsDataURL(what: string) { this.result = `data:video/mp4;base64,${what}`; void Promise.resolve().then(() => this.onload?.()); } },
  });
});
afterEach(() => { jest.restoreAllMocks(); });

it('on Android a clip is read once and goes round from memory', async () => {
  known(GOBLET, link(GOBLET));
  const { result, rerender } = await open(goblet);
  await settle(); await settle();
  expect(players[0].links).toEqual(['data:video/mp4;base64,bytes']);
  await players[0].loaded();
  await rerender({ exercise: ex(GOBLET, 'Goblet Squat', 1) });
  await settle();
  expect(asked).toHaveBeenCalledTimes(1);
  expect(result.current?.player).toBe(players[0]);
});

it('a refused link is read again once', async () => {
  known(GOBLET, link(GOBLET, 1));
  mockRead.mockResolvedValue({ data: answer(GOBLET, link(GOBLET, 2)) });
  asked.mockResolvedValueOnce({ ok: false, status: 400 });
  await open(goblet);
  await settle(); await settle(); await settle();
  expect(asked.mock.calls.map(([one]) => one)).toEqual([link(GOBLET, 1), link(GOBLET, 2)]);
  expect(players).toHaveLength(1);
});
