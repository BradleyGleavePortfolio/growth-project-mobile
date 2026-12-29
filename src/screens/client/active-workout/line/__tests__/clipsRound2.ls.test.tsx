/**
 * LS seat, round 2: the player's own copy of a clip, and what counts as "no signal", under odd input. Only the network and the
 * phone's video part are faked.
 */
import React from 'react';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Exercise } from '../../../../../api/exerciseLibraryApi';
import { FakePlayer, forgetPlayers, kept, loads, players } from '../../../../../testSupport/fakeVideo';
import { authEvents } from '../../../../../utils/authEvents';
import { forgetFilms } from '../clipFilms';
import { useClip, type ClipOf } from '../useClips';

jest.mock('expo-video', () => jest.requireActual('../../../../../testSupport/fakeVideo').fakeVideo());
const mockRead = jest.fn();
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => mockRead(id) } }));
const mockNavigation = { isFocused: () => true, addListener: () => () => undefined };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation }));

const MINUTE = 60_000;
const NONE = 'seed:legs-001';
const ids = Array.from({ length: 12 }, (_, n) => `seed:legs-0${String(n + 2).padStart(2, '0')}`);
const link = (id: string, n = 1) => `https://files.example/${id.replace('seed:', '')}.mp4?token=${n}`;
const answer = (id: string, url: string | null) => ({ id, name: id, video_url: url }) as unknown as Exercise;
const ex = (exerciseId: string, done = 0): ClipOf => ({ exerciseId, exerciseName: exerciseId, sets: [0, 1, 2].map((n) => ({ reps: 10, weight: 35, completed: n < done })) });

let client: QueryClient;
const known = (id: string, url: string | null) => client.setQueryData(['exercises', 'by-id', id], answer(id, url));
const open = (first: ClipOf) => renderHook(({ exercise }: { exercise: ClipOf }) => useClip(exercise), {
  initialProps: { exercise: first },
  wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
});
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const settle = () => wait(0);
const last = () => players[players.length - 1];

beforeEach(() => {
  jest.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockRead.mockReset().mockImplementation(async (id: string) => ({ data: answer(id, link(id, 2)) }));
  forgetPlayers();
  ids.forEach((id) => known(id, link(id)));
  known(NONE, null);
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); });

async function see(page: Awaited<ReturnType<typeof open>>, id: string, done = 0): Promise<void> {
  const before = players.length;
  await page.rerender({ exercise: ex(id, done) });
  await settle();
  if (players.length > before) await last().loaded();
}

it('without a signal: a clip that comes from the phone itself does not make the next new exercise wait', async () => {
  const page = await open(ex(ids[0]));
  await settle();
  await players[0].loaded();
  for (const id of ids.slice(1, 4)) await see(page, id);
  expect(players[0].released).toBe(true);
  // The signal goes. The first new exercise may wait; it does not come.
  mockRead.mockRejectedValue(new Error('no signal'));
  await page.rerender({ exercise: ex(ids[5]) });
  await wait(1500);
  expect(page.result.current).toBeNull();
  // Back to the first one: it comes from its copy.
  await see(page, ids[0], 1);
  expect(page.result.current?.player).toBe(last());
  // The next new one: the page knows by now.
  await page.rerender({ exercise: ex(ids[6]) });
  expect(page.result.current).toBeNull();
});

it('a workout without a signal does not cost the next workout the clip of its first set', async () => {
  mockRead.mockRejectedValue(new Error('no signal'));
  const gym = await open(ex(ids[0]));
  await wait(1500);
  expect(gym.result.current).toBeNull();
  await gym.unmount();
  await wait(24 * 60 * MINUTE);
  mockRead.mockReset().mockImplementation(async (id: string) => ({ data: answer(id, link(id, 2)) }));
  known(ids[1], link(ids[1], 2));
  const home = await open(ex(ids[1]));
  expect(home.result.current).not.toBeNull();
});

it('copies that could not be deleted at the start do not take this workout\'s own with them later', async () => {
  kept.set(link('seed:legs-040'), 1_800_000);
  const lesson = new FakePlayer('https://files.example/lesson.mp4'); // a page in another tab
  players.push(lesson);
  const page = await open(ex(ids[0]));
  await settle();
  await last().loaded();
  lesson.released = true;
  await see(page, NONE);
  await wait(10 * MINUTE);
  await see(page, ids[1]);
  await see(page, ids[0], 1);
  expect(loads.filter((one) => one === link(ids[0]))).toHaveLength(1);
});

it('twelve exercises, three rounds, a rest of four minutes now and then: each clip is loaded once, and nothing is left', async () => {
  const page = await open(ex(NONE));
  await settle();
  for (const round of [0, 1, 2]) for (const [n, id] of ids.entries()) {
    await see(page, id, round);
    if (n % 5 === 4) { await see(page, NONE, round); await wait(4 * MINUTE); }
  }
  expect([...loads].sort()).toEqual(ids.map((id) => link(id)).sort());
  expect(players.filter((one) => !one.released).length).toBeLessThanOrEqual(3);
  await page.unmount();
  await wait(3 * MINUTE + 10_000);
  expect(kept.size).toBe(0);
  expect(players.every((one) => one.released)).toBe(true);
});

it('two pages with one clip, a sign out, then both close: no error, nothing left', async () => {
  const under = await open(ex(ids[0]));
  await settle();
  await players[0].loaded();
  const over = await open(ex(ids[0]));
  await settle();
  await act(async () => over.result.current?.onFirstPicture());
  await act(async () => authEvents.emit('logout'));
  await expect((async () => { await over.unmount(); await under.unmount(); await wait(4 * MINUTE); })()).resolves.toBeUndefined();
  expect(kept.size).toBe(0);
  expect(players.every((one) => one.released)).toBe(true);
});
