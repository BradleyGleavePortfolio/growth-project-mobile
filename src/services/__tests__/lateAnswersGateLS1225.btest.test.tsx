/**
 * LS lens, round 1 on growth-project-mobile#1225: the save that would be swallowed for one person, and the answer that would
 * still get through, on the app's own queryClient under the real PersistedQueryCacheGate.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { QueryClientProvider, useMutation } from '@tanstack/react-query';
import { queryClient, settleAndClearQueryCache } from '../queryClient';
import { PersistedQueryCacheGate } from '../PersistedQueryCacheGate';
import { authEvents } from '../../utils/authEvents';

const LIST = ['groceries', 'list'];
const list = () => queryClient.getQueryData(LIST);
const turns = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
let heard: string[] = [];
let ends: Record<string, (good: boolean) => void> = {};
let save: (row: string) => void = () => undefined;
let onceSaved: (() => unknown) | undefined;

/** A page of `who`: a save writes its row and says so; `first` starts one as the page comes. */
function Page({ who, first }: { who: string; first?: string }) {
  const m = useMutation({
    mutationFn: (row: string) => new Promise<string>((ok, no) => { ends[row] = (good) => (good ? ok(row) : no(new Error('Network Error'))); }),
    onMutate: () => ({ before: queryClient.getQueryData<string[]>(LIST) }),
    onSuccess: (row) => { queryClient.setQueryData<string[]>(LIST, (old) => [...(old ?? []), row]); heard.push(`${who} saved ${row}`); return onceSaved?.(); },
    onError: (_e, row, kept) => { queryClient.setQueryData(LIST, kept?.before); heard.push(`${who} box ${row}`); },
    onSettled: (_d, _e, row) => { heard.push(`${who} settled ${row}`); },
  });
  save = (row) => { m.mutateAsync(row).then(() => heard.push(`${who} after ${row}`), () => heard.push(`${who} after ${row}`)); };
  React.useEffect(() => { if (first) save(first); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
const App = ({ id, first }: { id: string | null; first?: string }) => (
  <QueryClientProvider client={queryClient}><PersistedQueryCacheGate userId={id}>{id ? <Page key={id} who={id} first={first} /> : null}</PersistedQueryCacheGate></QueryClientProvider>
);
beforeEach(() => { heard = []; ends = {}; onceSaved = undefined; });
afterEach(() => { queryClient.clear(); });

it.each([['good', true], ['bad', false]] as const)('one person: a coach code is added or setup ends while a save waits (auth events, the same account): a %s answer is heard in full', async (_w, good) => {
  const app = await render(<App id="A" />);
  await turns();
  queryClient.setQueryData(LIST, ['A1']);
  await act(async () => save('A2'));
  await act(async () => { authEvents.emit('login'); authEvents.emit(); });
  await app.rerender(<App id="A" />);
  await turns();
  await act(async () => ends.A2(good));
  await turns();
  expect(list()).toEqual(good ? ['A1', 'A2'] : ['A1']);
  expect(heard).toEqual([good ? 'A saved A2' : 'A box A2', 'A settled A2', 'A after A2']);
  await app.unmount();
});

it.each([['through the sign-in page', true], ['straight from one account to the next', false]] as const)('the first save of the next person, made as the first page comes, is kept and heard; the late one of the first is not: %s', async (_w, signInPage) => {
  const app = await render(<App id="A" />);
  await turns();
  await act(async () => save('A2'));
  if (signInPage) {
    await act(async () => { await settleAndClearQueryCache(); }); // signOut
    await app.rerender(<App id={null} />);
    await turns();
  }
  await app.rerender(<App id="B" first="B1" />);
  await turns(60);
  expect(Object.keys(ends)).toEqual(['A2', 'B1']);
  await act(async () => ends.A2(true));
  await turns();
  await act(async () => ends.B1(true));
  await turns();
  expect(list()).toEqual(['B1']);
  expect(heard).toEqual(['B saved B1', 'B settled B1', 'B after B1']);
  await app.unmount();
});

it.each([['good', true], ['bad', false]] as const)('between the emptied cache and the sign-in page: a save the first person still starts there, a %s answer once the next one is in', async (_w, good) => {
  const app = await render(<App id="A" />);
  await turns();
  await act(async () => { await settleAndClearQueryCache(); }); // signOut has emptied the cache, the page still stands
  await act(async () => save('A2'));
  await act(async () => { authEvents.emit('logout'); });
  await app.rerender(<App id={null} />);
  await turns();
  await app.rerender(<App id="B" />);
  await turns();
  queryClient.setQueryData(LIST, ['B1']);
  await act(async () => ends.A2(good));
  await turns();
  expect(list()).toEqual(['B1']);
  expect(heard).toEqual([]);
  await app.unmount();
});

it('a page that waits for a new read after its save, and the sign-out in that wait: nothing of it runs once the next person is there', async () => {
  const app = await render(<App id="A" />);
  await turns();
  queryClient.setQueryData(LIST, ['A1']);
  onceSaved = () => queryClient.fetchQuery({ queryKey: ['slow'], queryFn: () => new Promise(() => undefined) }).catch(() => undefined);
  await act(async () => save('A2'));
  await act(async () => ends.A2(true));
  await turns();
  expect(heard).toEqual(['A saved A2']);
  await act(async () => { await settleAndClearQueryCache(); });
  await app.rerender(<App id={null} />);
  await turns();
  const before = [...heard];
  await app.rerender(<App id="B" />);
  await turns();
  queryClient.setQueryData(LIST, ['B1']);
  await turns(60);
  expect(list()).toEqual(['B1']);
  expect(heard).toEqual(before);
  await app.unmount();
});
