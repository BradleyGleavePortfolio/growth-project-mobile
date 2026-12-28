/** Seat LS probes of src/testSupport/answers.ts. Never merge. */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { onlineManager, QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { allAnswered, drawn } from '../testSupport/answers';

jest.setTimeout(60_000);
const make = (retry: false | number = false, retryDelay = 1000) => new QueryClient({ defaultOptions: { queries: { retry, retryDelay, gcTime: Infinity } } });
const real = setTimeout;
const after = (ms: number, value = 'here') => new Promise<string>((ok) => real(() => ok(value), ms));
function Read({ ask, name = 'r', enabled = true, every }: { ask: () => Promise<string>; name?: string; enabled?: boolean; every?: number }) {
  const q = useQuery({ queryKey: [name], queryFn: ask, enabled, refetchInterval: every });
  return <Text testID={name}>{q.isError ? 'failed' : q.data ?? 'loading'}</Text>;
}
const show = async (client: QueryClient, what: React.ReactNode) => render(<QueryClientProvider client={client}>{what}</QueryClientProvider>);
const outcome = async (step: () => Promise<unknown>) => { const t = performance.now(); let said = 'ends'; try { await step(); } catch (e) { said = (e as Error).message; } return { said, ms: Math.round(performance.now() - t) }; };

it.each([1, 5, 50, 300, 900, 1500, 3000])('a read that takes %i ms on the real clock', async (ms) => {
  const client = make();
  const view = await show(client, <Read ask={() => after(ms)} />);
  const o = await outcome(() => allAnswered(client));
  console.log(`PROBE read ${ms} ms: ${JSON.stringify(o)} page: ${view.getByTestId('r').props.children}`);
  await act(async () => { await after(ms); });
  await view.unmount(); client.clear();
});
it('five reads, each asked because of the one before', async () => {
  const client = make();
  function Chain() { const a = useQuery({ queryKey: ['a'], queryFn: async () => 1 }); const b = useQuery({ queryKey: ['b'], queryFn: async () => 2, enabled: !!a.data }); const c = useQuery({ queryKey: ['c'], queryFn: async () => 3, enabled: !!b.data });
    const d = useQuery({ queryKey: ['d'], queryFn: async () => 4, enabled: !!c.data }); const e = useQuery({ queryKey: ['e'], queryFn: async () => 5, enabled: !!d.data }); return <Text testID="r">{String(e.data)}</Text>; }
  const view = await show(client, <Chain />);
  await drawn(client);
  expect(view.getByTestId('r').props.children).toBe('5');
  await view.unmount(); client.clear();
});
it('a read asked one real timer after an answer (a pause of 0, 1, 5, 30 ms in the page)', async () => {
  for (const pause of [0, 1, 5, 30]) {
    const client = make();
    function Later() { const a = useQuery({ queryKey: ['a'], queryFn: async () => 1 }); const [go, setGo] = React.useState(false);
      React.useEffect(() => { if (a.data) { const t = setTimeout(() => setGo(true), pause); return () => clearTimeout(t); } return undefined; }, [a.data]);
      const b = useQuery({ queryKey: ['b'], queryFn: async () => 2, enabled: go }); return <Text testID="r">{String(b.data)}</Text>; }
    const view = await show(client, <Later />);
    await allAnswered(client);
    console.log(`PROBE page pause ${pause}: page says ${view.getByTestId('r').props.children}`);
    await act(async () => { await after(60); });
    await view.unmount(); client.clear();
  }
});
it('a read that fails and is asked again after 1 s, as the app does', async () => {
  const client = make(1, 1000); let n = 0;
  const view = await show(client, <Read ask={async () => { n += 1; if (n === 1) throw new Error('no'); return 'second'; }} />);
  const o = await outcome(() => allAnswered(client));
  console.log(`PROBE retry 1 s: ${JSON.stringify(o)} page: ${view.getByTestId('r').props.children}`);
  await act(async () => { await after(1200); });
  await view.unmount(); client.clear();
});
it('no connection: a read that waits for it is not answered', async () => {
  const client = make(); onlineManager.setOnline(false);
  const view = await show(client, <Read ask={async () => 'here'} />);
  const o = await outcome(() => allAnswered(client));
  console.log(`PROBE paused: ${JSON.stringify(o)} page: ${view.getByTestId('r').props.children}`);
  onlineManager.setOnline(true); await act(async () => { await after(20); }); await view.unmount(); client.clear();
});
it('a save that takes 20 ms, and the read after it', async () => {
  const client = make();
  function Save() { const m = useMutation({ mutationFn: () => after(20, 'saved') }); return <Text testID="r" onPress={() => m.mutate()}>{m.isPending ? 'saving' : m.data ?? 'idle'}</Text>; }
  const view = await show(client, <Save />);
  await fireEvent.press(view.getByTestId('r'));
  await allAnswered(client);
  console.log(`PROBE save 20 ms: page: ${view.getByTestId('r').props.children}, saves out: ${client.isMutating()}`);
  await act(async () => { await after(60); });
  await view.unmount(); client.clear();
});
it('never answered: named, and the listeners', async () => {
  const client = make();
  const view = await show(client, <Read ask={() => new Promise(() => undefined)} />);
  const o = await outcome(() => allAnswered(client));
  console.log(`PROBE never: ${JSON.stringify(o)} listeners of the cache left: ${(client.getQueryCache() as unknown as { listeners: Set<unknown> }).listeners.size}`);
  await view.unmount(); client.clear();
});
it('a page that asks without end: named, and the listeners', async () => {
  const client = make();
  function Loop() { const q = useQuery({ queryKey: ['loop'], queryFn: async () => 1 }); React.useEffect(() => { if (q.dataUpdatedAt || q.data) void q.refetch(); }); return <Text>{q.dataUpdatedAt}</Text>; }
  const view = await show(client, <Loop />);
  const o = await outcome(() => drawn(client));
  console.log(`PROBE loop: ${JSON.stringify(o)} listeners left: ${(client.getQueryCache() as unknown as { listeners: Set<unknown> }).listeners.size}`);
  await view.unmount(); client.clear();
});
