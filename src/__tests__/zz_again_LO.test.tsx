import React from 'react';
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { allAnswered, drawn } from '../testSupport/answers';
function Again({ stop = Infinity }: { stop?: number }) { const [n, setN] = React.useState(0); const q = useQuery({ queryKey: ['again', n], queryFn: async () => n }); React.useEffect(() => { if (q.data === n && n < stop) setN(n + 1); }, [q.data, n, stop]); return <Text testID="n">{n}</Text>; }
const on = async (stop?: number) => { const c = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }); const v = await render(<QueryClientProvider client={c}><Again stop={stop} /></QueryClientProvider>); return { c, v }; };
const heard = (c: QueryClient) => (c.getQueryCache() as unknown as { listeners: Set<unknown> }).listeners.size;
it.each([['drawn', drawn], ['allAnswered', allAnswered]] as const)('%s: a page that asks again without end', async (name, wait) => {
  const { c, v } = await on(); const before = heard(c); const t = Date.now(); let word = 'ended without a word';
  await wait(c).catch((e: Error) => { word = e.message; });
  console.log(name, Date.now() - t, 'ms', word, 'reads', v.getByTestId('n').props.children, 'listeners left', heard(c) - before);
  await v.unmount();
  expect(word).toContain('never comes to rest');
});
it('150 reads one after another end by themselves', async () => { const { c, v } = await on(150); await drawn(c); expect(v.getByTestId('n').props.children).toBe(150); await v.unmount(); });
