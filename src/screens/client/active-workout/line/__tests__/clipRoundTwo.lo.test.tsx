/**
 * LO seat, mobile#1326 round 2: a whole workout, a sign out and a sign in, a copy that the phone took away, a server that is down.
 * Only the network and the phone's video part are faked (a player that was given back throws, as the phone's own does).
 */
import React from 'react';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Exercise } from '../../../../../api/exerciseLibraryApi';
import { forgetPlayers, kept, loads, players } from '../../../../../testSupport/fakeVideo';
import { authEvents } from '../../../../../utils/authEvents';
import { forgetFilms } from '../clipFilms';
import { useClip, type ClipOf } from '../useClips';

jest.mock('expo-video', () => jest.requireActual('../../../../../testSupport/fakeVideo').fakeVideo());
const mockRead = jest.fn();
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => mockRead(id) } }));
const placeOf = () => {
  const heard = new Set<() => void>();
  const place = {
    front: true,
    isFocused: () => place.front,
    addListener: (_: string, fn: () => void) => { heard.add(fn); return () => heard.delete(fn); },
    set: (front: boolean) => act(async () => { place.front = front; heard.forEach((fn) => fn()); }),
  };
  return place;
};
const mockPlace = React.createContext(placeOf());
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => jest.requireActual('react').useContext(mockPlace),
}));

const EIGHT = Array.from({ length: 8 }, (_, n) => `seed:legs-10${n}`);
const [A, B, C, D] = EIGHT;
const NONE = 'seed:legs-001';
const MINUTE = 60_000;
let token = 1;
const link = (id: string, n = 1) => `https://files.example/${id.replace('seed:', '')}.mp4?token=${n}`;
const answer = (id: string, url: string | null) => ({ id, name: id, video_url: url }) as unknown as Exercise;
const ex = (exerciseId: string, done = 0): ClipOf => ({ exerciseId, exerciseName: exerciseId, sets: [0, 1, 2, 3, 4, 5].map((n) => ({ reps: 10, weight: 35, completed: n < done })) });

let client: QueryClient;
const known = (id: string, url: string | null, minutes = 0) => client.setQueryData(['exercises', 'by-id', id], answer(id, url), { updatedAt: Date.now() - minutes * MINUTE });
const open = (first: ClipOf, place = placeOf()) => renderHook(({ exercise }: { exercise: ClipOf }) => useClip(exercise), {
  initialProps: { exercise: first },
  wrapper: ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}><mockPlace.Provider value={place}>{children}</mockPlace.Provider></QueryClientProvider>
  ),
});
type Page = Awaited<ReturnType<typeof open>>;
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const settle = () => wait(0);
const last = () => players[players.length - 1];
const alive = () => players.filter((one) => !one.released).length;
const pictured = (page: Page) => act(async () => page.result.current?.onFirstPicture());
async function see(page: Page, id: string, done = 0): Promise<void> {
  const before = players.length;
  await page.rerender({ exercise: ex(id, done) });
  await settle();
  if (players.length > before) await last().loaded();
  await pictured(page);
}

beforeEach(() => {
  jest.useFakeTimers();
  token = 1;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockRead.mockReset().mockImplementation(async (id: string) => ({ data: answer(id, id === NONE ? null : link(id, token)) }));
  forgetPlayers();
  EIGHT.forEach((id) => known(id, link(id)));
  known(NONE, null);
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); });

it('eight exercises in turns for two and a half hours, new links all the time: eight loads, three players at most, nothing left', async () => {
  const page = await open(ex(A));
  await settle();
  await last().loaded();
  await pictured(page);
  for (let round = 0; round < 5; round += 1) {
    token += 1;
    for (const id of [...EIGHT, NONE]) {
      if (id !== NONE && round % 2) known(id, link(id, token)); // another page read the exercise again
      await see(page, id, round);
      if (id !== NONE) expect((page.result.current?.player as unknown as { links: string[] }).links[0]).toBe(link(id));
      expect(alive()).toBeLessThanOrEqual(3);
      await wait(200_000);
    }
  }
  expect(loads).toHaveLength(8);
  await page.unmount();
  await wait(3 * MINUTE + 10_000);
  expect(alive()).toBe(0);
  expect(kept.size).toBe(0);
});

it('the page before the workout stays open under it: the copies go after the last of the two', async () => {
  const under = placeOf();
  const start = await open(ex(A), under);
  await settle();
  await last().loaded();
  await pictured(start);
  await under.set(false);
  const now = await open(ex(A));
  await settle();
  expect(now.result.current?.player).toBe(players[0]);
  expect(start.result.current?.player ?? null).toBeNull();
  await now.unmount();
  await wait(4 * MINUTE);
  expect(kept.size).toBe(1);
  await under.set(true);
  await settle();
  if (players.length > 1) await last().loaded();
  expect(loads).toHaveLength(1);
  await start.unmount();
  await wait(3 * MINUTE + 10_000);
  expect(kept.size).toBe(0);
});

it('a sign out with two pages open, a sign in one second later: no error, nothing of the first person left, the new clip stays whole', async () => {
  const under = placeOf();
  const start = await open(ex(A), under);
  await settle();
  await last().loaded();
  await pictured(start);
  await under.set(false);
  const now = await open(ex(A));
  await settle();
  await see(now, B);
  expect(kept.size).toBe(2);
  await act(async () => authEvents.emit('logout'));
  await now.unmount();
  await start.unmount();
  await wait(1000);
  expect(kept.size).toBe(0);
  const next = await open(ex(C));
  await settle();
  await last().loaded();
  await pictured(next);
  await wait(10 * MINUTE);
  expect([...kept.keys()]).toEqual([link(C)]);
  expect(last().released).toBe(false);
  expect(next.result.current?.player).toBe(last());
});

it('the phone took the copy away and the first link has ended: one more load, by a new link', async () => {
  const page = await open(ex(A));
  await settle();
  await last().loaded();
  for (const id of [B, C, D]) await see(page, id);
  await wait(70 * MINUTE);
  kept.clear();
  token = 9;
  await page.rerender({ exercise: ex(A, 1) });
  await settle();
  expect(last().links).toEqual([link(A)]);
  await last().fails();
  await settle();
  expect(last().links).toEqual([link(A), link(A, 9)]);
  await last().loaded();
  await see(page, B, 1);
  await see(page, A, 2);
  expect(page.result.current?.player).toBeTruthy();
  expect(loads.filter((one) => one.includes('legs-100'))).toHaveLength(2);
});

it('a clip that has played but does not come back is waited for once, not at every set', async () => {
  const page = await open(ex(A));
  await settle();
  await last().loaded();
  for (const id of [B, C, D]) await see(page, id);
  kept.clear();
  mockRead.mockRejectedValue(new Error('no signal'));
  await page.rerender({ exercise: ex(A, 1) });
  expect(page.result.current).not.toBeNull();
  await wait(1500);
  expect(page.result.current).toBeNull();
  await page.rerender({ exercise: ex(A, 2) });
  expect(page.result.current).toBeNull();
  await see(page, NONE);
  await page.rerender({ exercise: ex(A, 2) });
  expect(page.result.current).toBeNull();
});

it('a file this phone cannot play costs one read and one player for each set, not more', async () => {
  const page = await open(ex(A));
  await settle();
  for (let done = 0; done < 5; done += 1) {
    if (done) { await page.rerender({ exercise: ex(A, done) }); await settle(); }
    expect(page.result.current === null).toBe(done > 0);
    await last().fails();
    await settle();
    await last().fails();
    await settle();
    await wait(30_000);
    expect(page.result.current).toBeNull();
  }
  expect(mockRead.mock.calls.length).toBeLessThanOrEqual(5);
  expect(players.length).toBeLessThanOrEqual(5);
  expect(alive()).toBeLessThanOrEqual(1);
});

it('LO R2 a: the server is down (503): only the first exercise shows the short empty frame', async () => {
  mockRead.mockRejectedValue(Object.assign(new Error('unavailable'), { response: { status: 503 } }));
  [A, B].forEach((id) => known(id, link(id), 55)); // too old to be used unread
  const page = await open(ex(A));
  expect(page.result.current).not.toBeNull();
  await wait(1200);
  expect(page.result.current).toBeNull();
  await page.rerender({ exercise: ex(B) });
  expect(page.result.current).toBeNull();
});

it('LO R2 b: a clip that failed while it moved keeps its last picture also when another page was over it', async () => {
  mockRead.mockRejectedValue(new Error('no signal'));
  const place = placeOf();
  const page = await open(ex(A), place);
  await settle();
  await last().loaded();
  await pictured(page);
  await last().fails();
  await settle();
  expect(page.result.current?.player).toBe(players[0]);
  await place.set(false);
  await place.set(true);
  await settle();
  await last().fails();
  await wait(5000);
  // Its last picture, or no frame; not a frame with nothing in it for the rest of the set.
  const clip = page.result.current;
  expect(clip === null || (clip.player as unknown) === players[0]).toBe(true);
});
