/**
 * LATE-ANSWERS-M, point a: two people use one phone. A save of the first person that is answered after the sign-out never
 * lands in the lists of the next one, and nothing of it is shown or felt. The app's own queryClient and what sign-out
 * does with it (settleAndClearQueryCache); the page is a stand-in that does what the real ones do: a new row in a list
 * whose key is the same for everybody, the old list back after a refusal, a box and a haptic. The real pages:
 * groceryTwoPeople.test.tsx and directChatTwoPeople.test.tsx.
 */
import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { MutationCache, QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { queryClient, settleAndClearQueryCache } from '../queryClient';

const LIST = ['groceries', 'list'];
let ran: string[] = [];
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
const turns = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

type How = 'mutate()' | 'await mutateAsync()';
type Answer = 'good' | 'bad';
/** The first person saves "A2" on a slow line; `end` lets the answer come. */
async function savesOnASlowLine(how: How) {
  let end: (a: Answer) => void = () => undefined;
  const asked = new Promise<string>((ok, no) => { end = (a) => (a === 'good' ? ok('A2') : no(new Error('Network Error'))); });
  queryClient.setQueryData(LIST, ['A']);
  const page = await renderHook(() => useMutation({
    mutationFn: () => asked,
    onMutate: () => ({ before: queryClient.getQueryData<string[]>(LIST) }),
    onSuccess: (row) => { queryClient.setQueryData<string[]>(LIST, (old) => [...(old ?? []), row]); ran.push('haptic'); },
    onError: (_err, _vars, kept) => { queryClient.setQueryData(LIST, kept?.before); ran.push('box'); },
    onSettled: () => { ran.push('settled'); },
  }), { wrapper });
  await act(async () => {
    if (how === 'mutate()') {
      page.result.current.mutate(undefined, {
        onSuccess: () => { ran.push('given: good'); }, onError: () => { ran.push('given: bad'); }, onSettled: () => { ran.push('given: settled'); },
      });
    } else page.result.current.mutateAsync().then(() => ran.push('after: good'), () => ran.push('after: bad'));
  });
  return { page, end: async (a: Answer) => { await act(async () => end(a)); await turns(); } };
}
/** What sign-out does with the lists in memory; then the next person's own list is read. */
async function theNextPersonSignsIn() {
  await act(async () => { await settleAndClearQueryCache(); });
  queryClient.setQueryData(LIST, ['B']);
}

beforeEach(() => { ran = []; });
afterEach(() => { queryClient.clear(); });

const HOW: How[] = ['mutate()', 'await mutateAsync()'];
const both = (['good', 'bad'] as Answer[]).flatMap((answer) => HOW.map((how) => [answer, how] as const));

describe('the first person has signed out: the list of the next one stays, and nothing runs', () => {
  it.each(both.flatMap(([a, h]) => (['open', 'drawn once more', 'gone'] as const).map((p) => [a, h, p] as const)))(
    'a %s late answer, %s, the page %s', async (answer, how, left) => {
      const { page, end } = await savesOnASlowLine(how);
      await theNextPersonSignsIn();
      if (left === 'drawn once more') await page.rerender(undefined);
      if (left === 'gone') await page.unmount();
      await end(answer);
      expect(queryClient.getQueryData(LIST)).toEqual(['B']);
      expect(ran).toEqual([]);
    });

  it('the next person\'s own save still lands, while the one of the first person is on its way', async () => {
    const first = await savesOnASlowLine('mutate()');
    await theNextPersonSignsIn();
    await first.page.unmount();
    const second = await savesOnASlowLine('mutate()');
    await first.end('bad');
    expect(ran).toEqual([]);
    await second.end('good');
    expect(queryClient.getQueryData(LIST)).toEqual(['A', 'A2']);
    expect(ran).toEqual(['haptic', 'settled', 'given: good', 'given: settled']);
  });
});

describe('one person: every answer lands, as before', () => {
  const heard = { 'mutate()': (a: Answer) => [`given: ${a}`, 'given: settled'], 'await mutateAsync()': (a: Answer) => [`after: ${a}`] };
  it.each(both)('a %s answer, %s, the page open', async (answer, how) => {
    const { end } = await savesOnASlowLine(how);
    await end(answer);
    expect(queryClient.getQueryData(LIST)).toEqual(answer === 'good' ? ['A', 'A2'] : ['A']);
    expect(ran).toEqual([answer === 'good' ? 'haptic' : 'box', 'settled', ...heard[how](answer)]);
  });
  it.each(both)('a %s answer, %s, the page left before it', async (answer, how) => {
    const { page, end } = await savesOnASlowLine(how);
    await page.unmount();
    await end(answer);
    expect(queryClient.getQueryData(LIST)).toEqual(answer === 'good' ? ['A', 'A2'] : ['A']);
    // What was given to mutate() belongs to the open page alone (the package's own rule).
    expect(ran).toEqual([answer === 'good' ? 'haptic' : 'box', 'settled', ...(how === 'mutate()' ? [] : heard[how](answer))]);
  });
});

it('the installed package waits for the function of the cache before it runs the page\'s: point a stands on this order', async () => {
  const order: string[] = [];
  const slowly = (what: string) => async () => { order.push(`${what} begins`); await new Promise((r) => setTimeout(r, 5)); order.push(`${what} ends`); };
  const client = new QueryClient({ mutationCache: new MutationCache({ onSuccess: slowly('cache'), onError: slowly('cache') }) });
  const save = (mutationFn: () => Promise<unknown>) => client.getMutationCache().build(client, {
    mutationFn, onSuccess: () => { order.push('page good'); }, onError: () => { order.push('page bad'); }, onSettled: () => { order.push('page settled'); },
  }).execute(undefined).then(() => order.push('caller'), () => order.push('caller'));
  await save(async () => 'ok');
  expect(order.splice(0)).toEqual(['cache begins', 'cache ends', 'page good', 'page settled', 'caller']);
  await save(async () => { throw new Error('no'); });
  expect(order).toEqual(['cache begins', 'cache ends', 'page bad', 'page settled', 'caller']);
  client.clear();
});
