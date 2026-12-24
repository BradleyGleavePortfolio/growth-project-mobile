import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, onlineManager } from '@tanstack/react-query';
import { createIdentityPersistence, persisterKeyForUser, queryClient } from '../queryClient';
import { readLeft } from '../../testSupport/leftCache';
const never = () => new Promise<never>(() => undefined);
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const K = { queryKey: ['r'], queryFn: never as () => Promise<unknown> };
const S: Record<string, (c: QueryClient) => void> = {
  'one read alone, no answer': (c) => void c.prefetchQuery(K),
  'one read, another answered at 100ms': (c) => { void c.prefetchQuery(K); setTimeout(() => c.setQueryData(['o'], 1), 100); },
  'waits for signal (library pause)': (c) => { onlineManager.setOnline(false); void c.prefetchQuery(K); },
  'app without signal: fails at once, tried again': (c) => void c.prefetchQuery({ ...K, queryFn: () => Promise.reject(new Error('Network Error')) }),
  'app, weak signal: every try fails at 30 s': (c) => void c.prefetchQuery({ ...K, queryFn: () => new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 30_000)) }),
  'disabled read (never fetched), another answered': (c) => { c.getQueryCache().build(c, { queryKey: ['off'] } as never); c.setQueryData(['o'], 1); },
};
it.each(Object.keys(S))('%s', async (name) => {
  jest.useFakeTimers();
  const out: string[] = [];
  for (const quiet of [true, false]) for (const after of [100, 500, 900, 1050, 1500, 2500, 3500, 5000, 29_000, 31_500, 60_000, 95_000]) {
    await AsyncStorage.clear(); onlineManager.setOnline(true);
    const c = new QueryClient({ defaultOptions: queryClient.getDefaultOptions() });
    const p = createIdentityPersistence('u', { client: c }); await p.restore();
    c.setQueryData(['me'], 1); await pass(quiet ? 1500 : 500);
    if (!quiet) { c.setQueryData(['me'], 2); }
    S[name](c); await pass(after); p.retire(); await pass(50); await p.drain(); c.clear(); onlineManager.setOnline(true);
    const file = await readLeft('u');
    const held = file.clientState.queries.map((q: any) => `${q.queryKey[0]}:${q.state.status}/${q.state.fetchStatus}${'promise' in q ? '+promise' : ''}`).join(',');
    const n = new QueryClient(); const r = createIdentityPersistence('u', { client: n });
    const outcome = await r.restore().catch((e: Error) => `SHUT(${e.message})`); r.retire(); await r.drain(); n.clear();
    out.push(`${quiet ? 'quiet' : 'busy'} ${after}ms ${outcome} [${held}]`);
  }
  // eslint-disable-next-line no-console
  console.log('PROBE', name, '\n' + out.join('\n'));
  jest.useRealTimers();
  void persisterKeyForUser;
});
