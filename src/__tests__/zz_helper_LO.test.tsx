import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, useQuery, useMutation } from '@tanstack/react-query';
import { allAnswered, drawn } from '../testSupport/answers';
const mk = (o = {}) => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, ...o }, mutations: { gcTime: Infinity } } });
const say = (view: { toJSON: () => unknown }) => JSON.stringify(view.toJSON()).match(/"children":\["([^"]*)"\]/g)?.join(' ') ?? '';
const macro = (n: number) => async () => { for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0)); return 'ok' + n; };
function One({ k = 'a', fn, ...o }: { k?: string; fn: () => Promise<unknown> } & Record<string, unknown>) { const q = useQuery({ queryKey: [k], queryFn: fn, ...o }); return <Text>{q.data !== undefined ? String(q.data) : q.isError ? 'failed' : 'loading'}</Text>; }
function Chain({ n, delay }: { n: number; delay?: number }) {
  const [at, setAt] = React.useState(0);
  const q = useQuery({ queryKey: ['c', at], queryFn: async () => at });
  React.useEffect(() => { if (q.data === undefined || at >= n) return; if (delay === undefined) setAt(at + 1); else { const id = setTimeout(() => setAt(at + 1), delay); return () => clearTimeout(id); } }, [q.data, at, n, delay]);
  return <Text>{`at ${at} ${q.data ?? 'loading'}`}</Text>;
}
const on = async (c: QueryClient, el: React.ReactElement) => render(<QueryClientProvider client={c}>{el}</QueryClientProvider>);
it('A plain answer, both', async () => { for (const w of [drawn, allAnswered]) { const c = mk(); const v = await on(c, <One fn={async () => 'here'} />); await w(c); expect(say(v)).toContain('here'); await v.unmount(); } });
it('B a chain of 12 reads by effects, both', async () => { for (const w of [drawn, allAnswered]) { const c = mk(); const v = await on(c, <Chain n={12} />); await w(c); expect(say(v)).toContain('at 12 12'); await v.unmount(); } });
it.each([1, 2, 3, 5, 20])('C an answer %d rounds of the clock away: allAnswered', async (n) => { const c = mk(); const v = await on(c, <One fn={macro(n)} />); await allAnswered(c); expect(say(v)).toContain('ok' + n); });
it.each([1, 2, 3, 5, 20])('D the same: drawn (says what it does)', async (n) => { const c = mk(); const v = await on(c, <One fn={macro(n)} />); await drawn(c); console.log('drawn', n, say(v)); });
it.each([0, 5, 16, 30])('E the next read asked %d ms after an answer by the page own timer: allAnswered (says what it does)', async (d) => { const c = mk(); const v = await on(c, <Chain n={3} delay={d} />); await allAnswered(c); console.log('own timer', d, say(v)); });
it('F never answered: how long, what word', async () => { const c = mk(); await on(c, <One k="never" fn={() => new Promise(() => undefined)} />); const t = Date.now(); let e = ''; await allAnswered(c).catch((x) => { e = String(x); }); console.log('never', Date.now() - t, 'ms', e); expect(e).toContain('never'); });
it('G two clients, the second never', async () => { const [a, b] = [mk(), mk()]; await on(a, <One fn={async () => 1} />); await on(b, <One k="b" fn={() => new Promise(() => undefined)} />); await expect(allAnswered(a, b)).rejects.toThrow('["b"]'); });
it('H retry with the library own pause of a second: named as never answered?', async () => { const c = mk({ retry: 1 }); let n = 0; const v = await on(c, <One k="again" fn={async () => { n += 1; if (n === 1) throw new Error('x'); return 'second'; }} />); let e = ''; const t = Date.now(); await allAnswered(c).catch((x) => { e = String(x); }); console.log('retry 1 s:', Date.now() - t, 'ms', e || 'answered', say(v)); });
it('I asks again without end', async () => { const c = mk(); function Loop() { const q = useQuery({ queryKey: ['l'], queryFn: async () => 1 }); const { refetch, dataUpdatedAt, isFetching } = q; React.useEffect(() => { if (!isFetching) void refetch(); }, [isFetching, dataUpdatedAt, refetch]); return <Text>loop</Text>; } const v = await on(c, <Loop />); const before = (c.getQueryCache() as unknown as { listeners: Set<unknown> }).listeners.size; await expect(drawn(c)).rejects.toThrow('without end'); console.log('listeners left', (c.getQueryCache() as unknown as { listeners: Set<unknown> }).listeners.size - before); await v.unmount(); });
it('J paused by no connection: ends, page still loading', async () => { const { onlineManager } = jest.requireActual('@tanstack/react-query'); onlineManager.setOnline(false); try { const c = mk(); const v = await on(c, <One fn={async () => 'x'} />); await allAnswered(c); console.log('offline', say(v)); } finally { onlineManager.setOnline(true); } });
it('K a save: plain answer drawn; answer two rounds away', async () => { for (const n of [0, 2]) { const c = mk(); let go: () => void = () => undefined; function Save() { const m = useMutation({ mutationFn: macro(n) }); go = () => m.mutate(); return <Text>{m.isSuccess ? 'saved' : m.isPending ? 'saving' : 'idle'}</Text>; } const v = await on(c, <Save />); await act(async () => go()); await allAnswered(c); console.log('save', n, say(v)); } });
it('L no client given', async () => { await drawn(); await allAnswered(); });
