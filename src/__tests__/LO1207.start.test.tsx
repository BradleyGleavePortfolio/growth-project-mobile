/* LO lens, growth-project-mobile#1207 round 1. Throwaway: never merge. */
const mockSecure: Record<string, string | null> = {};
const mockAuthChanged: (() => void)[] = [];
const mockNet: { mode: string; frames: unknown[] } = { mode: 'answers', frames: [] };
const mockWho = () => String(mockSecure.supabase_token ?? 'nobody').replace('session of ', '');
const mockAnswer = (key: unknown) => {
  const who = mockWho();
  const mode = mockNet.mode;
  if (mode === 'hangs') return new Promise(() => undefined);
  if (mode === 'fails') return Promise.reject(new Error('Network Error'));
  return new Promise((r) => setTimeout(() => r(`fresh ${JSON.stringify(key)} of ${who}`), mode === 'slow' ? 5000 : 200));
};
jest.mock('../services/secureStorage', () => ({
  secureStorage: {
    getItem: jest.fn(async (k: string) => mockSecure[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { mockSecure[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete mockSecure[k]; }),
  },
}));
jest.mock('../services/authActions', () => ({ signOut: jest.fn(async () => {}) }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(async () => { if (mockNet.mode === 'hangs') return new Promise(() => undefined); if (mockNet.mode === 'fails') throw new Error('Network Error'); return { data: { is_complete: true } }; }),
    post: jest.fn(async () => ({ data: {} })),
  },
  authApi: { me: jest.fn(async () => { if (mockNet.mode === 'answers') return { data: {} }; throw new Error('Network Error'); }) },
}));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: { getInitialURL: jest.fn(async () => null), addEventListener: jest.fn(() => ({ remove: jest.fn() })), openURL: jest.fn(async () => true) },
}));
jest.mock('@react-navigation/native', () => {
  const React = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    NavigationContainer: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    createNavigationContainerRef: () => ({ isReady: () => true, navigate: jest.fn(), resetRoot: jest.fn(), addListener: jest.fn(() => () => {}), getCurrentRoute: () => undefined, current: null }),
  };
});
jest.mock('../navigation/AuthNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-auth' }, 'auth');
});
const mockPage = (id: string) => () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { useQuery, useInfiniteQuery } = jest.requireActual('@tanstack/react-query');
  const keys = [['me'], ['home'], ['habits'], ['plan', 'today'], ['workouts', 'history']];
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const frame = keys.map((queryKey) => { const q = useQuery({ queryKey, queryFn: () => mockAnswer(queryKey) }); return [queryKey.join('.'), q.data ?? null, q.status]; });
  const feed = useInfiniteQuery({ queryKey: ['feed'], queryFn: ({ pageParam }: { pageParam: number }) => mockAnswer(['feed', pageParam]), initialPageParam: 0, getNextPageParam: (_l: unknown, all: unknown[]) => (all.length < 2 ? all.length : undefined) });
  frame.push(['feed', feed.data?.pages ?? null, feed.status]);
  mockNet.frames.push(frame);
  return React.createElement(Text, { testID: id }, JSON.stringify(frame));
};
jest.mock('../navigation/CoachNavigator', () => () => mockPage('nav-coach')());
jest.mock('../navigation/ClientNavigator', () => () => mockPage('nav-client')());
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../navigation/CoachWizardNavigator', () => () => null);
jest.mock('../navigation/Day1OnboardingNavigator', () => () => null);
jest.mock('../components/OfflineBanner', () => () => null);
jest.mock('../components/PackageSelectionSheet', () => () => null);
jest.mock('../screens/client/Day1WinScreen', () => () => null);
jest.mock('../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn() }));
jest.mock('../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../services/firstWinApi', () => ({ firstWinApi: { getStatus: jest.fn().mockResolvedValue({ data: { completed: true } }) }, WinType: {} }));
jest.mock('../services/foodLogQueue', () => ({ flush: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../hooks/useFoodLogQueueSync', () => ({ useFoodLogQueueSync: jest.fn() }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }), isEffectivelyOnline: () => true }));
jest.mock('../utils/authEvents', () => ({
  authEvents: { onAuthChange: jest.fn((run: () => void) => { mockAuthChanged.push(run); return () => {}; }), on: jest.fn(() => () => {}), emit: jest.fn() },
}));
jest.mock('../screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../lib/packagePromptGate', () => ({ packagePromptDueAtStart: jest.fn(async () => false) }));
jest.mock('../entitlements/EntitlementProvider', () => ({ EntitlementProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({ DunningLockoutProvider: ({ children }: { children: unknown }) => children }));

import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MutationObserver, QueryClient, QueryClientProvider, onlineManager, useQuery } from '@tanstack/react-query';
import RootNavigator from '../navigation/RootNavigator';
import * as HEAD from '../services/queryClient';
import * as M1200 from '../services/queryClient.m1200';
import * as PRE1200 from '../services/queryClient.pre1200';
import { PersistedQueryCacheGate } from '../services/PersistedQueryCacheGate';
import { openCacheValue, sealCacheValue } from '../services/queryCacheCrypto';

const { queryClient, persisterKeyForUser } = HEAD;
const WRITERS: Record<string, typeof HEAD> = { 'before #1200': PRE1200 as never, '#1200': M1200 as never, 'this head': HEAD };
const COACH = { id: 'user-A', email: 'a@example.com', role: 'coach', name: 'Ana Example' };
const OTHER = { id: 'user-B', email: 'b@example.com', role: 'coach', name: 'Bea Example' };
const CLIENT = { id: 'user-C', email: 'c@example.com', role: 'student', name: 'Cleo Example', profile: { onboarding_completed: true, date_of_birth: '1990-04-04' } };
type Person = { id: string; email: string; role: string; name: string };
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const BASE = Date.UTC(2026, 11, 24, 9, 0, 0);
const H = 3600_000;
const out: string[] = [];
const say = (line: string) => out.push(`LOOUT ${line}`);
const later = <T,>(value: T, ms: number) => new Promise<T>((r) => setTimeout(() => r(value), ms));
const failAfter = (ms: number) => new Promise<never>((_, no) => setTimeout(() => no(new Error('Network Error')), ms));

async function signedIn(person: Person | null) {
  if (person) mockSecure.supabase_token = `session of ${person.id}`;
  else delete mockSecure.supabase_token;
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(person));
  if (person?.role === 'student') {
    await AsyncStorage.setItem('onboarding_complete', 'true');
    await AsyncStorage.setItem(`onboarding_done:${person.id}`, 'true');
  }
}
const start = async () => {
  mockNet.frames.length = 0;
  return render(<QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>);
};
type Screen = Awaited<ReturnType<typeof start>>;
const stands = (r: Screen) => {
  for (const id of ['nav-coach', 'nav-client', 'nav-auth', 'startup-error-line', 'persisted-cache-pending', 'startup-pending']) if (r.queryByTestId(id)) return id;
  return 'nothing';
};
async function closed() {
  await cleanup();
  await act(async () => { await pass(3000); });
  await HEAD.retireAndDrainIdentityPersistences();
  queryClient.clear();
  mockAuthChanged.length = 0;
}
const fileOf = async (id: string) => { const v = await AsyncStorage.getItem(persisterKeyForUser(id)); return v ? JSON.parse(await openCacheValue(v)) : null; };

/** A person's evening: five pages known, then the session, then the app is gone. */
type Session = (c: QueryClient) => void;
async function leave(W: typeof HEAD, who: Person, session: Session, endAfter: number) {
  const client = new QueryClient({ defaultOptions: W.queryClient.getDefaultOptions() });
  const kept = W.createIdentityPersistence(who.id, { client });
  const r = kept.restore(); await pass(20); await r;
  for (const k of [['me'], ['home'], ['habits'], ['plan', 'today']]) client.setQueryData(k, `known ${k.join('.')} of ${who.id}`);
  client.setQueryData(['feed'], { pages: [`known feed 0 of ${who.id}`], pageParams: [0] });
  await pass(31_000); // everything is older than the 30 seconds it counts as fresh, and written
  session(client);
  await pass(endAfter);
  kept.retire(); await pass(50); await kept.drain({ timeoutMs: 1 }).catch(() => undefined);
  client.clear();
}
const ask = (c: QueryClient, queryKey: unknown[], queryFn: () => Promise<unknown>, more = {}) => void c.prefetchQuery({ queryKey, queryFn, staleTime: 0, ...more });
const SESSIONS: Record<string, [Session, number[]]> = {
  'gym, no signal, a page never loaded': [(c) => { ask(c, ['home'], () => failAfter(5)); ask(c, ['workouts', 'history'], () => failAfter(5)); }, [200, 1200, 2500, 6000]],
  'gym, weak signal, each try ends at 30 s': [(c) => { ask(c, ['workouts', 'history'], () => failAfter(30_000)); }, [20_000, 31_500, 70_000, 100_000]],
  'slow line, five reads, one hangs': [(c) => {
    ask(c, ['workouts', 'history'], () => new Promise(() => undefined));
    ask(c, ['home'], () => later('known home of user-A', 100)); ask(c, ['habits'], () => later('known habits of user-A', 300));
    void c.fetchInfiniteQuery({ queryKey: ['feed'], queryFn: () => new Promise(() => undefined), initialPageParam: 0, staleTime: 0 } as never).catch(() => undefined);
  }, [150, 1200, 5000]],
  'the library is told the signal is gone, a save waits': [(c) => {
    onlineManager.setOnline(false);
    ask(c, ['workouts', 'history'], () => later('never', 1)); ask(c, ['home'], () => later('never', 1));
    void new MutationObserver(c, { mutationKey: ['save'], scope: { id: 's' }, mutationFn: async () => 1 }).mutate(undefined as never).catch(() => undefined);
  }, [1200]],
};

beforeEach(async () => {
  jest.useFakeTimers({ now: BASE });
  mockNet.mode = 'answers';
  await AsyncStorage.clear();
  queryClient.clear();
  mockAuthChanged.length = 0;
});
afterEach(async () => {
  await closed();
  jest.restoreAllMocks();
  onlineManager.setOnline(true);
  jest.useRealTimers();
});
afterAll(() => { process.stdout.write(`${out.join('\n')}\n`); });

const lists: Record<string, Record<string, unknown[]>> = {};
for (const [sName, [session, ends]] of Object.entries(SESSIONS)) {
  for (const [wName, W] of Object.entries(WRITERS)) {
    it(`start: ${sName} | written ${wName}`, async () => {
      const who: Person = sName.startsWith('gym') ? CLIENT : COACH;
      const nav = who.role === 'student' ? 'nav-client' : 'nav-coach';
      for (const end of ends) {
        jest.setSystemTime(BASE); onlineManager.setOnline(true);
        await AsyncStorage.clear();
        await signedIn(who);
        await leave(W, who, session, end);
        onlineManager.setOnline(true);
        const raw = (await AsyncStorage.getItem(persisterKeyForUser(who.id)))!;
        const file = await fileOf(who.id);
        const bad = JSON.stringify(file).includes('"promise":{}');
        (lists[`${sName} @${end}`] ??= {})[wName] = file.clientState.queries.map((q: any) => [q.queryHash, q.state.status, q.state.data ?? null, q.state.error ?? null, q.state.dataUpdatedAt]);
        // Control: the build before this one, reading what stands there.
        const old = new QueryClient(); let oldSays = 'opens';
        const oldKept = M1200.createIdentityPersistence(who.id, { client: old });
        await oldKept.restore().catch((e: Error) => { oldSays = `shut (${e.message})`; });
        oldKept.retire(); await oldKept.drain({ timeoutMs: 1 }); old.clear();
        say(`${sName} | ${wName} | closed after ${end} ms | bad file ${bad} | #1200 reads it: ${oldSays} | mutations ${file.clientState.mutations.length} | reads ${file.clientState.queries.map((q: any) => `${q.queryKey.join('.')}:${q.state.status}`).join(' ')}`);
        for (const [hours, net] of [[0, 'answers'], [10, 'answers'], [10, 'fails'], [23.5, 'hangs'], [25, 'answers']] as [number, string][]) {
          jest.setSystemTime(file.timestamp + hours * H);
          await AsyncStorage.setItem(persisterKeyForUser(who.id), raw);
          mockNet.mode = net;
          const r = await start();
          let opened = 0;
          for (; opened < 30_000 && stands(r) !== nav; opened += 100) await act(async () => { await pass(100); });
          expect([sName, wName, end, hours, net, stands(r)]).toEqual([sName, wName, end, hours, net, nav]);
          const first = mockNet.frames[0] as [string, unknown, string][];
          const kept = hours < 24;
          expect([hours, first.slice(0, 4).map(([k, d]) => [k, d])]).toEqual([hours, ['me', 'home', 'habits', 'plan.today'].map((k) => [k, kept ? `known ${k} of ${who.id}` : null])]);
          expect(first[4].slice(1)).toEqual([null, 'pending']);
          expect(first[5][1]).toEqual(kept ? [`known feed 0 of ${who.id}`] : null);
          await act(async () => { await pass(8000); });
          const last = mockNet.frames[mockNet.frames.length - 1] as [string, unknown, string][];
          if (net === 'answers') {
            const want = [['me'], ['home'], ['habits'], ['plan', 'today'], ['workouts', 'history']].map((k) => [`fresh ${JSON.stringify(k)} of ${who.id}`, ...(hours === 0 ? [`known ${k.join('.')} of ${who.id}`] : [])]);
            last.slice(0, 5).forEach(([, d], i) => expect(want[i]).toContain(d));
            expect(last[4][1]).toBe(want[4][0]);
          }
          else expect(last.slice(0, 4).map(([, d]) => d)).toEqual(first.slice(0, 4).map(([, d]) => d));
          if (hours !== 0 || net !== 'answers') say(`   ${hours} h, network ${net}: opens after ${opened} ms, never loaded page ends ${last[4][2]}`);
          await closed();
        }
      }
    });
  }
}

it('name by name: written now against before', () => {
  for (const [what, by] of Object.entries(lists)) {
    const answered = (l: unknown[]) => l.filter((q) => (q as unknown[])[1] !== 'pending');
    const norm = (l: unknown[]) => l.map((q) => (q as unknown[]).slice(0, 4));
    expect([what, norm(by['this head'])]).toEqual([what, norm(answered(by['#1200']))]);
    expect([what, norm(by['this head'])]).toEqual([what, norm(answered(by['before #1200']))]);
    say(`names ${what} | gone: ${by['#1200'].filter((q) => (q as unknown[])[1] === 'pending').map((q) => (q as unknown[])[0]).join(' ') || 'none'}`);
  }
});

const good = (who: Person) => ({ buster: HEAD.QUERY_CACHE_BUSTER, timestamp: Date.now(), clientState: { mutations: [], queries: ['me', 'home'].map((k) => ({ dehydratedAt: Date.now(), queryKey: [k], queryHash: JSON.stringify([k]), state: { data: `known ${k} of ${who.id}`, dataUpdateCount: 1, dataUpdatedAt: Date.now(), error: null, errorUpdateCount: 0, errorUpdatedAt: 0, fetchFailureCount: 0, fetchFailureReason: null, fetchMeta: null, isInvalidated: false, status: 'success', fetchStatus: 'idle' } })) as any[] } }) as any;
const BROKEN: Record<string, (who: Person) => Promise<string>> = {
  'null among the reads': async (w) => { const f = good(w); f.clientState.queries.push(null); return sealCacheValue(JSON.stringify(f)); },
  'a promise beside a read': async (w) => { const f = good(w); f.clientState.queries.push({ queryKey: ['x'], queryHash: '["x"]', state: { status: 'pending', dataUpdatedAt: 0 }, promise: {} }); return sealCacheValue(JSON.stringify(f)); },
  'a promise beside an answered read': async (w) => { const f = good(w); f.clientState.queries[1].promise = {}; return sealCacheValue(JSON.stringify(f)); },
  'a read without a state': async (w) => { const f = good(w); delete f.clientState.queries[1].state; return sealCacheValue(JSON.stringify(f)); },
  'state null': async (w) => { const f = good(w); f.clientState.queries[1].state = null; return sealCacheValue(JSON.stringify(f)); },
  'no list': async (w) => { const f = good(w); delete f.clientState.queries; return sealCacheValue(JSON.stringify(f)); },
  'the list is an object': async (w) => { const f = good(w); f.clientState.queries = {}; return sealCacheValue(JSON.stringify(f)); },
  'clientState null': async (w) => sealCacheValue(JSON.stringify({ ...good(w), clientState: null })),
  'JSON null': async () => sealCacheValue('null'),
  'JSON number': async () => sealCacheValue('5'),
  'half the JSON': async (w) => { const t = JSON.stringify(good(w)); return sealCacheValue(t.slice(0, t.length / 2)); },
  'half the seal': async (w) => { const t = await sealCacheValue(JSON.stringify(good(w))); return t.slice(0, t.length / 2); },
  'plain rubbish': async () => '{"buster":',
  'empty': async () => '',
  'plain file with a promise': async (w) => { const f = good(w); f.clientState.queries.push({ queryKey: ['x'], queryHash: '["x"]', state: { status: 'pending', dataUpdatedAt: 0 }, promise: {} }); return JSON.stringify(f); },
};
const change = async (person: Person | null) => { await signedIn(person); await act(async () => { mockAuthChanged.forEach((run) => run()); await pass(1); }); };
const framesText = () => JSON.stringify(mockNet.frames);

it.each(Object.keys(BROKEN))('two people, a broken file for each: %s', async (kind) => {
  for (const road of ['signs out first', 'straight in']) {
    await AsyncStorage.clear();
    mockNet.mode = 'slow';
    await signedIn(COACH);
    await AsyncStorage.setItem(persisterKeyForUser(COACH.id), await BROKEN[kind](COACH));
    await AsyncStorage.setItem(persisterKeyForUser(OTHER.id), await BROKEN[kind](OTHER));
    const r = await start();
    await act(async () => { await pass(3000); });
    expect([kind, road, stands(r)]).toEqual([kind, road, 'nav-coach']);
    const firstA = JSON.stringify(mockNet.frames[0]);
    expect(firstA).not.toContain('user-B');
    if (road === 'signs out first') {
      await change(null);
      await act(async () => { await pass(1000); });
      expect(stands(r)).toBe('nav-auth');
      expect((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('TGP_RQ_CACHE'))).toEqual([]);
      await AsyncStorage.setItem(persisterKeyForUser(OTHER.id), await BROKEN[kind](OTHER));
    }
    mockNet.frames.length = 0;
    await change(OTHER);
    await act(async () => { await pass(500); });
    mockNet.frames.splice(0, mockNet.frames.length, ...mockNet.frames.filter((f) => JSON.stringify(f) !== firstA || !firstA.includes('user-A')));
    await act(async () => { await pass(20_000); });
    expect([kind, road, stands(r)]).toEqual([kind, road, 'nav-coach']);
    const page = r.getByTestId('nav-coach').props.children as string;
    expect(page).not.toContain('user-A');
    expect(framesText()).not.toContain('user-A');
    expect(page).toMatch(/(fresh \[\\\\"home\\\\"\]|known home) of user-B/);
    expect(JSON.stringify(await fileOf(OTHER.id))).not.toContain('user-A');
    if (road === 'signs out first') say(`two people | ${kind} | first page of the first person: ${JSON.stringify((JSON.parse(firstA) as unknown[][]).slice(0, 2).map((x) => x[1]))}`);
    await closed();
  }
});

it('400 files with one place changed at random: the gate opens on each', async () => {
  let seed = 1207;
  const roll = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  class Fence extends React.Component<{ children: React.ReactNode }, { e: string | null }> { state = { e: null }; static getDerivedStateFromError(e: Error) { return { e: e.message }; } render() { return this.state.e ? null : this.props.children; } }
  const marks = { n: 0 }; const Opened = () => { marks.n += 1; return null; };
  const Page = jest.requireMock('../navigation/CoachNavigator') as React.ComponentType;
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  let failed = 0; const crashes: Record<string, number> = {};
  await signedIn(COACH);
  for (let i = 0; i < 400; i += 1) {
    const f = good(COACH);
    f.clientState.queries.push({ ...f.clientState.queries[0], queryKey: ['feed'], queryHash: '["feed"]', queryType: 'infinite', state: { ...f.clientState.queries[0].state, data: { pages: ['known feed'], pageParams: [0] } } });
    const places: [any, string][] = [];
    const walk = (o: any) => { if (o && typeof o === 'object') for (const k of Object.keys(o)) { places.push([o, k]); walk(o[k]); } };
    walk(f);
    const [o, k] = places[roll(places.length)];
    const how = roll(7);
    if (how === 0) delete o[k]; else o[k] = [null, 0, 'x', {}, [], true][how - 1];
    await AsyncStorage.setItem(persisterKeyForUser(COACH.id), await sealCacheValue(JSON.stringify(f)));
    mockNet.frames.length = 0;
    const seen: string[] = []; const before = marks.n;
    const r = await render(<QueryClientProvider client={queryClient}><PersistedQueryCacheGate userId={COACH.id} renderRestoring={() => null}><Opened /><Fence ref={(x) => { if (x?.state.e) seen.push(x.state.e); }}><Page /></Fence></PersistedQueryCacheGate></QueryClientProvider>);
    await act(async () => { await pass(300); });
    const opened = marks.n > before;
    expect([i, k, how, opened]).toEqual([i, k, how, true]);
    void queryClient.invalidateQueries({ queryKey: ['home'] });
    await act(async () => { await pass(300); });
    if (!r.queryByTestId('nav-coach')) { failed += 1; crashes[`${k} -> ${how === 0 ? 'gone' : JSON.stringify([null, 0, 'x', {}, [], true][how - 1])}`] = (crashes[`${k} -> ${how === 0 ? 'gone' : JSON.stringify([null, 0, 'x', {}, [], true][how - 1])}`] ?? 0) + 1; }
    await closed();
  }
  say(`400 changed files: gate open 400, a page broke afterwards ${failed}: ${JSON.stringify(crashes)}`);
});

it.each([['a broken file', 0], ['a file of the day before', 30]])('the removal never answers, %s: what the person sees, and the way on', async (what, hours) => {
  await signedIn(COACH);
  const raw = hours ? await sealCacheValue(JSON.stringify(good(COACH))) : await BROKEN['null among the reads'](COACH);
  await AsyncStorage.setItem(persisterKeyForUser(COACH.id), raw);
  jest.setSystemTime(BASE + (hours as number) * H);
  const spy = jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(() => new Promise(() => undefined));
  const r = await start();
  await act(async () => { await pass(20_000); });
  const one = stands(r);
  if (one === 'startup-error-line') {
    say(`hung removal | ${what} | texts and buttons: ${JSON.stringify(r.root ? r.queryAllByRole('button').map((b) => b.props.accessibilityLabel ?? 'button') : [])}`);
    await act(async () => { fireEvent.press(r.getByTestId('startup-error-retry')); await pass(20_000); });
  }
  const two = stands(r);
  spy.mockRestore();
  await cleanup(); queryClient.clear(); mockAuthChanged.length = 0;
  const again = await start();
  await act(async () => { await pass(5000); });
  say(`hung removal | ${what} | after 20 s: ${one} | Try again, 20 s more: ${two} | the app started anew, storage well: ${stands(again)}`);
});

it('a read above the gate, under way while a broken file is removed, and while the restore throws', async () => {
  for (const how of ['broken file', 'restore throws']) {
    await AsyncStorage.clear(); await signedIn(COACH);
    const f = good(COACH);
    f.clientState.queries.unshift({ ...f.clientState.queries[0], queryKey: ['users', 'founding-number'], queryHash: '["users","founding-number"]', state: { ...f.clientState.queries[0].state, data: 'known number', dataUpdatedAt: Date.now() - 1000 } });
    if (how === 'broken file') f.clientState.queries.push(null);
    await AsyncStorage.setItem(persisterKeyForUser(COACH.id), await sealCacheValue(JSON.stringify(f)));
    if (how === 'restore throws') jest.spyOn(HEAD, 'createIdentityPersistence').mockImplementationOnce(() => { throw new Error('x'); });
    const seen: string[] = [];
    const Above = ({ children }: { children: React.ReactNode }) => { const q = useQuery({ queryKey: ['users', 'founding-number'], queryFn: () => later('fresh number', 3000), retry: false }); seen.push(`${q.data ?? '-'}/${q.fetchStatus}`); return <>{children}</>; };
    const r = await render(<QueryClientProvider client={queryClient}><Above><RootNavigator /></Above></QueryClientProvider>);
    await act(async () => { await pass(12_000); });
    say(`above the gate | ${how} | page ${stands(r)} | frames ${seen.filter((x, i) => x !== seen[i - 1]).join(' ')}`);
    await closed();
  }
});

it('closed at any moment on a slow phone, 160 starts in a row, broken files among them: each start opens', async () => {
  let seed = 24121207;
  const roll = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  await signedIn(COACH);
  const key = persisterKeyForUser(COACH.id);
  const real = { get: AsyncStorage.getItem.bind(AsyncStorage), set: AsyncStorage.setItem.bind(AsyncStorage), remove: AsyncStorage.removeItem.bind(AsyncStorage) };
  const slow = () => new Promise((r) => setTimeout(r, 10 + roll(400)));
  let checked = 0; let broken = 0; let withFile = 0; let raw: string | null = null;
  const kinds = Object.keys(BROKEN);
  for (let i = 0; i < 160; i += 1) {
    if (roll(6) === 0) { broken += 1; raw = await BROKEN[kinds[roll(kinds.length)]](COACH); }
    if (raw === null) await real.remove(key); else await real.set(key, raw);
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (k: string) => { await slow(); return real.get(k); });
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => { await slow(); return real.set(k, v); });
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (k: string) => { await slow(); return real.remove(k); });
    mockNet.mode = ['answers', 'fails', 'hangs', 'slow'][roll(4)];
    const r = await start();
    if (i % 3 === 0) {
      await act(async () => { await pass(12_000); });
      checked += 1;
      expect([i, mockNet.mode, stands(r)]).toEqual([i, mockNet.mode, 'nav-coach']);
      expect(framesText()).not.toContain('user-B');
    }
    await act(async () => { await pass(roll(6000)); });
    raw = await real.get(key); // the phone ends the app here
    await cleanup(); mockAuthChanged.length = 0;
    const done = HEAD.retireAndDrainIdentityPersistences({ timeoutMs: 1 }); await pass(3000); await done;
    queryClient.clear(); jest.restoreAllMocks(); await pass(3000);
    if (raw?.startsWith('tgp-aes1:')) { const text = await openCacheValue(raw).catch(() => ''); if (text.includes('"dehydratedAt"')) { withFile += 1; } }
  }
  say(`closed at any moment: 160 starts, ${broken} with a broken file, ${checked} looked at after 12 s, all open; ${withFile} left a file`);
});
