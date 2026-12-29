/**
 * LINE-CLIPS-JOIN-M: a phone that is full, a server that is down, and a clip that failed while another page was over it. Only
 * the network, the phone's free space and its video part are faked. (The three of the other seat: clipsRound2.ls.test.tsx.)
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
let mockFree: number | null = 0;
jest.mock('expo-file-system', () => ({ Paths: { get availableDiskSpace() { return mockFree; } }, Directory: class { exists = false; }, File: class { exists = false; } }));
const mockRead = jest.fn();
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => mockRead(id) } }));
let mockFront = true;
const mockLook = new Set<() => void>();
const mockNavigation = { isFocused: () => mockFront, addListener: (_name: string, look: () => void) => { mockLook.add(look); return () => { mockLook.delete(look); }; } };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation }));

const [GOBLET, POSE, ROW] = ['seed:legs-027', 'seed:mob-009', 'seed:pull-004'];
const MB = 1024 * 1024;
const link = (id: string, n = 1) => `https://files.example/${id.replace('seed:', '')}.mp4?token=${n}`;
const answer = (id: string, url: string | null) => ({ id, name: id, video_url: url }) as unknown as Exercise;
const ex = (exerciseId: string, done = 0): ClipOf => ({ exerciseId, exerciseName: exerciseId, sets: [0, 1, 2].map((n) => ({ reps: 10, weight: 35, completed: n < done })) });
let client: QueryClient;
const known = (id: string) => client.setQueryData(['exercises', 'by-id', id], answer(id, link(id)));
const open = (first: ClipOf) => renderHook(({ exercise }: { exercise: ClipOf }) => useClip(exercise), {
  initialProps: { exercise: first },
  wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
});
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const inFront = (yes: boolean) => act(async () => { mockFront = yes; [...mockLook].forEach((look) => look()); });

beforeEach(() => {
  jest.useFakeTimers();
  [mockFront, mockFree] = [true, 5000 * MB];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockRead.mockReset().mockImplementation(async (id: string) => ({ data: answer(id, link(id, 2)) }));
  forgetPlayers();
  known(POSE); // this phone knows that there are clips
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

it.each<[string, 'ios' | 'android', number | null, boolean]>([
  ['an iPhone with room keeps its own copy', 'ios', 5000 * MB, true],
  ['a full iPhone keeps none: its video part would close the app over the first byte that does not fit', 'ios', 20 * MB, false],
  ['nor does one that does not say how full it is', 'ios', null, false],
  ['a full Android phone passes over a copy that does not fit by itself', 'android', 20 * MB, true],
])('%s', async (_what, os, free, copy) => {
  jest.replaceProperty(Platform, 'OS', os);
  mockFree = free;
  known(GOBLET);
  const page = await open(ex(GOBLET));
  await wait(0);
  expect(players[0].caching).toBe(copy);
  await players[0].loaded();
  expect(page.result.current?.player).toBe(players[0]);
  // The link ended: the new one keeps to the same rule.
  await players[0].fails();
  await wait(0);
  expect([players[0].links, players[0].caching]).toEqual([[link(GOBLET), link(GOBLET, 2)], copy]);
});

it.each([
  [404, true], [403, false], [408, false], [429, false], [500, false], [503, false],
])('the server answers %s for one clip: the next new exercise waits for its own: %s', async (status, waits) => {
  mockRead.mockImplementation(() => new Promise((_done, fail) => { setTimeout(() => fail(Object.assign(new Error(`HTTP ${status}`), { response: { status } })), 100); }));
  const page = await open(ex(GOBLET));
  await wait(1300); // asked twice, a second apart, but not after a 404
  expect(page.result.current).toBeNull();
  await page.rerender({ exercise: ex(ROW) });
  expect(page.result.current !== null).toBe(waits);
});

it('a clip that failed while it moved keeps its last picture when another page was over it, until the next set asks anew', async () => {
  known(GOBLET);
  const page = await open(ex(GOBLET));
  await wait(0);
  await players[0].loaded();
  await act(async () => page.result.current?.onFirstPicture());
  mockRead.mockRejectedValue(new Error('no signal'));
  await players[0].fails();
  await wait(1200);
  expect(page.result.current?.player).toBe(players[0]);
  await inFront(false);
  await inFront(true);
  await wait(1200);
  expect([page.result.current?.player === (players[0] as unknown), players[0].released, players.length]).toEqual([true, false, 1]);
  mockRead.mockReset().mockImplementation(async (id: string) => ({ data: answer(id, link(id, 3)) }));
  await page.rerender({ exercise: ex(GOBLET, 1) });
  await wait(0);
  expect([players[0].released, players[1].links]).toEqual([true, [link(GOBLET)]]);
});

it('so does one that went on from the set before and failed at this one', async () => {
  known(GOBLET);
  const page = await open(ex(GOBLET));
  await wait(0);
  await players[0].loaded();
  await act(async () => page.result.current?.onFirstPicture());
  await page.rerender({ exercise: ex(GOBLET, 1) });
  mockRead.mockRejectedValue(new Error('no signal'));
  await players[0].fails();
  await wait(1200);
  await inFront(false);
  await inFront(true);
  await wait(1200);
  expect([page.result.current?.player === (players[0] as unknown), players[0].released, players.length]).toEqual([true, false, 1]);
  // It is asked for anew at the next set.
  await page.rerender({ exercise: ex(GOBLET, 2) });
  await wait(0);
  expect([players[0].released, players.length]).toEqual([true, 2]);
});
