/**
 * LINE-CLIPS-M: how often a clip is loaded, and what stays on the phone. The player keeps a clip for its own rounds
 * (useCaching), so a workout loads each clip once; after the last page nothing of it is left. Only the network and the
 * phone's video part are faked, the emptying as strict as on an iPhone.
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

const [GOBLET, POSE, ROW, NONE] = ['seed:legs-027', 'seed:mob-009', 'seed:legs-002', 'seed:legs-001'];
const MINUTE = 60_000;
const link = (id: string, n = 1) => `https://files.example/${id.replace('seed:', '')}.mp4?token=${n}`;
const answer = (id: string, url: string | null) => ({ id, name: id, video_url: url }) as unknown as Exercise;
const ex = (exerciseId: string, done = 0): ClipOf => ({ exerciseId, exerciseName: exerciseId, sets: [0, 1, 2].map((n) => ({ reps: 10, weight: 35, completed: n < done })) });

let client: QueryClient;
const known = (id: string, url: string | null, minutes = 0) => client.setQueryData(['exercises', 'by-id', id], answer(id, url), { updatedAt: Date.now() - minutes * MINUTE });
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
  [GOBLET, POSE, ROW].forEach((id) => known(id, link(id)));
  known(NONE, null);
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); });

/** Opens the exercise on the page and lets its clip load, as far as it has to. */
async function see(page: Awaited<ReturnType<typeof open>>, id: string, done = 0): Promise<void> {
  const before = players.length;
  await page.rerender({ exercise: ex(id, done) });
  await settle();
  if (players.length > before) await last().loaded();
}

describe('a clip is loaded once for a workout', () => {
  it('the player keeps it for its rounds, its sets and its return', async () => {
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].loaded();
    expect(players[0].caching).toBe(true);
    for (const round of [0, 1, 2]) for (const id of [POSE, ROW, 'seed:legs-003', GOBLET]) {
      if (!round) known('seed:legs-003', link('seed:legs-003'));
      await see(page, id, round);
    }
    expect([...loads].sort()).toEqual([GOBLET, POSE, ROW, 'seed:legs-003'].map((id) => link(id)).sort());
  });

  it('also after an hour, when the server has a new link for it', async () => {
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].loaded();
    for (const id of [POSE, ROW]) await see(page, id);
    known('seed:legs-003', link('seed:legs-003'));
    await see(page, 'seed:legs-003'); // three others since: the first one's player is gone
    expect(players[0].released).toBe(true);
    await wait(70 * MINUTE);
    known(GOBLET, link(GOBLET, 2)); // read again in the meantime, by a page that wanted the name
    await see(page, GOBLET, 1);
    expect(last().links).toEqual([link(GOBLET, 1)]);
    expect(loads.filter((one) => one.includes('legs-027'))).toHaveLength(1);
  });

  it('a kept link that no longer plays is read again once', async () => {
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].loaded();
    await act(async () => page.result.current?.onFirstPicture());
    await wait(70 * MINUTE);
    await players[0].fails();
    await settle();
    expect(players[0].links).toEqual([link(GOBLET, 1), link(GOBLET, 2)]);
    expect(players[0].caching).toBe(true);
    expect(page.result.current).not.toBeNull();
  });

  it('and without a signal it comes back at once, while the others open without a frame', async () => {
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].loaded();
    for (const id of [POSE, ROW]) await see(page, id);
    known('seed:legs-003', link('seed:legs-003'));
    await page.rerender({ exercise: ex('seed:legs-003') });
    expect(page.result.current).not.toBeNull(); // the first one that does not come: it waits, 1.5 seconds
    await wait(1500);
    expect(page.result.current).toBeNull();
    known('seed:legs-009', link('seed:legs-009'));
    await page.rerender({ exercise: ex('seed:legs-009') });
    expect(page.result.current).toBeNull();
    await page.rerender({ exercise: ex(GOBLET, 1) });
    expect(page.result.current).not.toBeNull(); // it lies on the phone
  });

  it('twenty minutes on an exercise without a clip do not cost the others theirs', async () => {
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].loaded();
    await see(page, NONE);
    await wait(20 * MINUTE);
    expect(players[0].released).toBe(true); // no player waits that long
    expect([...kept.keys()]).toEqual([link(GOBLET)]);
    await see(page, GOBLET, 1);
    expect(loads).toHaveLength(1);
  });
});

describe('nothing of it stays on the phone', () => {
  it('after the last page the copies go, all of them', async () => {
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].loaded();
    for (const id of [POSE, ROW]) await see(page, id);
    expect(kept.size).toBe(3);
    await page.unmount();
    await wait(2 * MINUTE);
    expect(kept.size).toBe(3); // the page may come back
    await wait(MINUTE + 10_000);
    expect(kept.size).toBe(0);
  });

  it('what an app that was closed in a workout left goes before the first clip', async () => {
    kept.set(link('seed:legs-009'), 1_800_000);
    kept.set(link('seed:legs-010'), 1_800_000);
    await open(ex(GOBLET));
    await settle();
    expect(kept.size).toBe(0);
    expect(players).toHaveLength(1);
    await players[0].loaded();
    expect([...kept.keys()]).toEqual([link(GOBLET)]);
  });

  it('a sign out empties it, with a page still open', async () => {
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].loaded();
    await act(async () => authEvents.emit('logout'));
    expect(players[0].released).toBe(true);
    expect(page.result.current?.player ?? null).toBeNull(); // the page was told
    await expect((async () => { await page.unmount(); })()).resolves.toBeUndefined();
    await wait(1000);
    expect(kept.size).toBe(0);
  });

  it('a player that lets go a little late (an iPhone) does not keep it from being emptied', async () => {
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].loaded();
    await page.unmount();
    const other = new FakePlayer('https://files.example/lesson.mp4');
    players.push(other);
    await wait(3 * MINUTE + 1500);
    expect(kept.size).toBe(1);
    other.released = true;
    await wait(3000);
    expect(kept.size).toBe(0);
  });

  it('while another page keeps its video open the clip plays all the same, and the emptying waits for the next time', async () => {
    kept.set(link('seed:legs-009'), 1_800_000);
    const lesson = new FakePlayer('https://files.example/lesson.mp4');
    players.push(lesson);
    const page = await open(ex(GOBLET));
    await settle();
    await last().loaded();
    expect(page.result.current?.player).toBe(last());
    lesson.released = true;
    await page.unmount();
    await wait(3 * MINUTE + 10_000);
    expect(kept.size).toBe(0);
  });
});

describe('a clip that failed', () => {
  it('that already moved leaves the page at the next set, not before, and comes back when there is a signal', async () => {
    mockRead.mockRejectedValue(new Error('no signal'));
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].loaded();
    await act(async () => page.result.current?.onFirstPicture());
    await players[0].fails();
    await wait(5000);
    expect(page.result.current?.player).toBe(players[0]); // on its last picture
    await page.rerender({ exercise: ex(GOBLET, 1) });
    expect(page.result.current).toBeNull();
    await settle();
    mockRead.mockResolvedValue({ data: answer(GOBLET, link(GOBLET, 2)) });
    await page.rerender({ exercise: ex(GOBLET, 2) });
    await settle();
    await last().loaded();
    expect(page.result.current).toBeNull(); // not under a hand
    await page.rerender({ exercise: ex(GOBLET, 3) });
    expect(page.result.current?.player).toBe(last());
  });

  it('because the server does not know it costs the next exercise nothing', async () => {
    client.removeQueries({ queryKey: ['exercises', 'by-id', GOBLET] });
    mockRead.mockRejectedValue(Object.assign(new Error('not found'), { response: { status: 404 } }));
    const page = await open(ex(GOBLET));
    await settle();
    expect(page.result.current).toBeNull();
    await page.rerender({ exercise: ex(POSE) });
    expect(page.result.current).not.toBeNull();
  });

  it('because its page was left, or the client signed out, says nothing about the signal', async () => {
    client.removeQueries({ queryKey: ['exercises', 'by-id', GOBLET] });
    mockRead.mockImplementation(() => new Promise((_, no) => { setTimeout(() => no(new Error('cancelled')), 300); }));
    const page = await open(ex(GOBLET));
    await see(page, POSE);
    await act(async () => page.result.current?.onFirstPicture());
    await wait(3000);
    await page.rerender({ exercise: ex(ROW) });
    expect(page.result.current).not.toBeNull();
  });

  it('because nobody answers: the next exercise opens without a frame, also when the first one gave up before its time', async () => {
    mockRead.mockRejectedValue(new Error('no signal'));
    [GOBLET, POSE].forEach((id) => known(id, link(id), 55)); // too old to be used unread
    const page = await open(ex(GOBLET));
    expect(page.result.current).not.toBeNull();
    await wait(1200);
    expect(page.result.current).toBeNull();
    await page.rerender({ exercise: ex(POSE) });
    expect(page.result.current).toBeNull();
  });

  it('or was late: once a clip comes, the next exercise waits for its own again', async () => {
    const page = await open(ex(GOBLET));
    await wait(1500);
    expect(page.result.current).toBeNull();
    await players[0].loaded();
    await page.rerender({ exercise: ex(POSE) });
    expect(page.result.current).not.toBeNull();
  });

  it('on the last page: nothing speaks to its player afterwards', async () => {
    mockRead.mockRejectedValue(new Error('no signal'));
    const page = await open(ex(GOBLET));
    await settle();
    await players[0].fails();
    await settle();
    await expect((async () => { await page.unmount(); await wait(4 * MINUTE); })()).resolves.toBeUndefined();
    expect(players.every((one) => one.released)).toBe(true);
  });
});
