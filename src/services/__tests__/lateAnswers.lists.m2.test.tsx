(globalThis as { __BR?: string }).__BR = 'm2';
/**
 * LATE-ANSWERS-M, point a: a save of the first person that is answered after the sign-out never lands in the lists of the
 * next one, and nothing of it is shown or felt. The app's own queryClient and what sign-out does with it; the page is a
 * stand-in that does what the real ones do (groceryTwoPeople.test.tsx, directChatTwoPeople.test.tsx).
 */
import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { MutationCache, QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { queryClient, settleAndClearQueryCache } from '../queryClient';

const LIST = ['groceries', 'list'];
let ran: string[] = [];
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
const turns = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

type Answer = 'good' | 'bad';
const both = [['good', 'mutate()'], ['bad', 'mutate()'], ['good', 'await mutateAsync()'], ['bad', 'await mutateAsync()']] as const;
/** The first person saves "A2" on a slow line; `end` lets the answer come. */
async function savesOnASlowLine(how: (typeof both)[number][1]) {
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
      page.result.current.mutate(undefined, { onSuccess: () => { ran.push('given: good'); }, onError: () => { ran.push('given: bad'); } });
    } else page.result.current.mutateAsync().then(() => ran.push('after: good'), () => ran.push('after: bad'));
  });
  return { page, end: async (a: Answer) => { await act(async () => end(a)); await turns(); } };
}
afterEach(() => { queryClient.clear(); ran = []; });

it.each(both.flatMap(([a, h]) => (['open', 'drawn once more', 'gone'] as const).map((p) => [a, h, p] as const)))(
  'the first person has signed out, a %s late answer, %s, the page %s: the list of the next one stays, and nothing runs', async (answer, how, left) => {
    const { page, end } = await savesOnASlowLine(how);
    await act(async () => { await settleAndClearQueryCache(); }); // what sign-out does with the lists in memory
    queryClient.setQueryData(LIST, ['B']);
    if (left === 'drawn once more') await page.rerender(undefined);
    if (left === 'gone') await page.unmount();
    await end(answer);
    expect(queryClient.getQueryData(LIST)).toEqual(['B']);
    expect(ran).toEqual([]);
  });

it.each(both.flatMap(([a, h]) => (['open', 'left'] as const).map((p) => [a, h, p] as const)))('one person, as before: a %s answer, %s, the page %s', async (answer, how, left) => {
  const { page, end } = await savesOnASlowLine(how);
  if (left === 'left') await page.unmount();
  await end(answer);
  expect(queryClient.getQueryData(LIST)).toEqual(answer === 'good' ? ['A', 'A2'] : ['A']);
  // What was given to mutate() belongs to the open page alone (the package's own rule).
  const heard = how === 'await mutateAsync()' ? [`after: ${answer}`] : left === 'open' ? [`given: ${answer}`] : [];
  expect(ran).toEqual([answer === 'good' ? 'haptic' : 'box', 'settled', ...heard]);
});

it('the installed package waits for the function of the cache before it runs the page\'s: point a stands on this order', async () => {
  const order: string[] = [];
  const slowly = (what: string) => async () => { order.push(`${what} begins`); await new Promise((r) => setTimeout(r, 5)); order.push(`${what} ends`); };
  const client = new QueryClient({ mutationCache: new MutationCache({ onSuccess: slowly('cache'), onError: slowly('cache') }) });
  const save = (mutationFn: () => Promise<unknown>) => client.getMutationCache().build(client, {
    mutationFn, onSuccess: () => { order.push('page good'); }, onError: () => { order.push('page bad'); }, onSettled: () => { order.push('page settled'); },
  }).execute(undefined).then(() => order.push('caller'), () => order.push('caller'));
  for (const answer of ['good', 'bad']) {
    await save(async () => { if (answer === 'bad') throw new Error('no'); });
    expect(order.splice(0)).toEqual(['cache begins', 'cache ends', `page ${answer}`, 'page settled', 'caller']);
  }
  client.clear();
});
