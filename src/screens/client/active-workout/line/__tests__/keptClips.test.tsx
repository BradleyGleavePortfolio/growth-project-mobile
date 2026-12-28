/**
 * LINE-CLIPS-M: how the pages use the files on the phone (clipFiles.test.ts has the files themselves): Start and the open
 * workout bring the clips of all their exercises, and a clip that lies on the phone plays without a signal.
 */
import React from 'react';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { forgetPlayers, players } from '../../../../../testSupport/fakeVideo';
import { forgetFilms, markLate } from '../clipFilms';
import { useClip, useKeptClips, type ClipOf } from '../useClips';

jest.mock('expo-video', () => jest.requireActual('../../../../../testSupport/fakeVideo').fakeVideo());
const mockRead = jest.fn();
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => mockRead(id) } }));
const mockNavigation = { isFocused: () => true, addListener: () => () => undefined };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation }));
const mockFiles = new Map<string, string>();
const mockKeep = jest.fn();
jest.mock('../clipFiles', () => ({ keptClip: (id: string) => mockFiles.get(id) ?? null, dropClip: (id: string) => mockFiles.delete(id), keepClips: (...asked: unknown[]) => mockKeep(...asked) }));

const GOBLET = 'seed:legs-027';
const goblet: ClipOf = { exerciseId: GOBLET, exerciseName: 'Goblet Squat' };
const FILE = 'file:///cache/exercise-clips/legs-027.mp4';
const LINK = 'https://files.example/legs-027.mp4?token=1';
let client: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(0); });

beforeEach(() => {
  jest.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockRead.mockReset().mockRejectedValue(new Error('no signal'));
  mockKeep.mockClear();
  mockFiles.clear();
  forgetPlayers();
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); });

it('without a signal the file on the phone plays, and the server is not asked', async () => {
  mockFiles.set(GOBLET, FILE);
  markLate(GOBLET); // its link did not come before the file did
  const { result } = await renderHook(() => useClip(goblet), { wrapper });
  expect(result.current).not.toBeNull();
  await settle();
  expect(players[0].links).toEqual([FILE]);
  expect(players[0].caching).toBe(false); // it lies on the phone already
  expect(result.current?.player).toBe(players[0]);
  expect(mockRead).not.toHaveBeenCalled();
});

it('a file that does not play is let go, and the link takes its place', async () => {
  mockFiles.set(GOBLET, FILE);
  mockRead.mockResolvedValue({ data: { id: GOBLET, video_url: LINK } });
  const { result } = await renderHook(() => useClip(goblet), { wrapper });
  await settle();
  await players[0].fails();
  await settle();
  expect(mockFiles.size).toBe(0);
  expect(players[0].links).toEqual([FILE, LINK]);
  expect(result.current).not.toBeNull();
});

it('Start and the open workout ask for all their clips once, in the order of the exercises', async () => {
  const exercises: ClipOf[] = [{ exerciseId: 'wall-slide', exerciseName: 'Wall Slide' }, goblet, { exerciseId: 'ex_1', exerciseName: 'Sled Push With Sam' }];
  const { rerender } = await renderHook(({ rows }: { rows: ClipOf[] }) => useKeptClips(rows), { wrapper, initialProps: { rows: exercises } });
  await rerender({ rows: exercises.map((one) => ({ ...one })) });
  expect(mockKeep).toHaveBeenCalledTimes(1);
  expect(mockKeep.mock.calls[0][0]).toEqual(['seed:mob-006', GOBLET]);
  const address = mockKeep.mock.calls[0][1] as (id: string, again: boolean) => Promise<string | null>;
  mockRead.mockResolvedValue({ data: { id: GOBLET, video_url: LINK } });
  await expect(address(GOBLET, false)).resolves.toBe(LINK);
  await rerender({ rows: [goblet] });
  expect(mockKeep).toHaveBeenCalledTimes(2);
});
