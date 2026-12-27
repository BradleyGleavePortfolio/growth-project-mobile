/** LS seat, round 1: attack on COACH-SPACE-DATA-M. Not for merge. */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a), delete: jest.fn() },
}));

import { coachCommunityApi, type CoachCohort } from '../../api/coachCommunityApi';
import { coachSpaceTree, insideChoices, visibleRows } from '../../screens/community/coachSpaceTree';
import { coachCommunityKeys, useCoachCohorts, useCreateCohort, usePackageReach } from '../useCoachCommunity';
import { communityKeys } from '../useCommunity';
import NetInfo from '@react-native-community/netinfo';
import { serializePersistedClient } from '../../services/queryClient';
import { dehydrate } from '@tanstack/react-query';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const server = (n: number, extra: Record<string, unknown> = {}) => ({
  id: uuid(n), workspace_id: WS, name: `S${n}`, is_default: false, is_default_space: false, replies_enabled: true, kind: 'chat', posting_policy: 'all',
  visibility: 'clients', description: null, member_count: 3, my_role: 'coach', unread_count: 4, parent_id: null, sort_order: n, package_ids: [], ...extra,
});
const c = (n: number | string, extra: Partial<CoachCohort> & Record<string, unknown> = {}): CoachCohort =>
  ({ id: typeof n === 'number' ? uuid(n) : n, name: String(n), member_count: 1, unread_count: 0, kind: 'chat', ...extra });
const names = (l: readonly CoachCohort[]) => coachSpaceTree(l).map((r) => [r.cohort.name, r.level]);
const down = (status = 0) => Object.assign(new Error('x'), { isAxiosError: true, response: status ? { status, data: {} } : undefined });

describe('reader', () => {
  const odd: unknown[] = [undefined, null, '', 'x', '7', {}, [], [null], true, false, -1, -0, 0.5, 99, 100, 1e21, Number.POSITIVE_INFINITY, Number.NaN, { a: 1 }];
  for (const f of ['unread_count', 'parent_id', 'sort_order', 'package_ids']) {
    it(`${f}: no odd value costs the list, and none leaks through in a wrong type`, async () => {
      const got: unknown[] = [];
      for (const v of odd) {
        mockGet.mockResolvedValueOnce({ data: { cohorts: [server(5, { [f]: v }), server(6)] } });
        const l = await coachCommunityApi.getCohorts();
        expect(l).toHaveLength(2);
        expect(l[1]).toMatchObject({ unread_count: 4, parent_id: null, sort_order: 6, package_ids: [] });
        const x = (l[0] as Record<string, unknown>)[f];
        got.push([String(JSON.stringify(v) ?? v), x]);
        if (f === 'unread_count') expect(Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 99).toBe(true);
        if (f === 'parent_id') expect(x === null || x === undefined || typeof x === 'string').toBe(true);
        if (f === 'sort_order') expect(x === undefined || typeof x === 'number').toBe(true);
        if (f === 'package_ids') expect(x == null || (Array.isArray(x) && x.every((i) => typeof i === 'string'))).toBe(true);
        expect(coachSpaceTree(l)).toHaveLength(2);
      }
      console.log(f, JSON.stringify(got));
    });
  }
  it('all four odd at once on every row of 200', async () => {
    mockGet.mockResolvedValueOnce({ data: { cohorts: Array.from({ length: 200 }, (_x, i) => server(i + 10, { unread_count: 'a', parent_id: {}, sort_order: [], package_ids: 3 })) } });
    const l = await coachCommunityApi.getCohorts();
    expect(l).toHaveLength(200);
    expect(coachSpaceTree(l).map((r) => r.cohort.id)).toEqual(l.map((x) => x.id));
  });
});

describe('tree', () => {
  it('fuzz: each listed id once, own section above it, same list same tree, input untouched', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) % n; };
    let deep = 0;
    for (let round = 0; round < 3000; round++) {
      const n = 1 + rnd(12);
      const list = Array.from({ length: n }, (_x, i) => c(i + 1, {
        kind: rnd(2) ? 'section' : 'chat', parent_id: rnd(3) ? uuid(1 + rnd(n + 2)) : null, sort_order: rnd(4) ? rnd(3) : undefined }));
      const before = JSON.stringify(list);
      const t = coachSpaceTree(list);
      expect(JSON.stringify(list)).toBe(before);
      expect(t.map((r) => r.cohort.id).sort()).toEqual(list.map((x) => x.id).sort());
      expect(coachSpaceTree(list)).toEqual(t);
      t.forEach((r, i) => {
        expect(r.level).toBe(r.ancestors.length + 1);
        deep = Math.max(deep, r.level);
        if (r.parent) { expect(r.parent.kind).toBe('section'); expect(r.cohort.parent_id).toBe(r.parent.id); expect(t.findIndex((q) => q.cohort.id === r.parent?.id)).toBeLessThan(i); }
      });
      const all = new Set(list.map((x) => x.id));
      expect(visibleRows(t, all).every((r) => r.level === 1)).toBe(true);
      expect(insideChoices(list).every((r) => r.level < 3)).toBe(true);
    }
    console.log('deepest level drawn', deep);
  });
  it('REPORT: five levels, a child listed before its loop, one id twice', () => {
    const S = { kind: 'section' };
    console.log('five', JSON.stringify(names([c(1, S), c(2, { ...S, parent_id: uuid(1) }), c(3, { ...S, parent_id: uuid(2) }), c(4, { ...S, parent_id: uuid(3) }), c(5, { parent_id: uuid(4) })])));
    console.log('loop with chat first', JSON.stringify(names([c(9, { parent_id: uuid(1) }), c(1, { ...S, parent_id: uuid(2) }), c(2, { ...S, parent_id: uuid(1) })])));
    console.log('twice', JSON.stringify(names([c('optimistic:A', { name: 'a1' }), c('optimistic:A', { name: 'a2' })])));
    console.log('two communities', JSON.stringify(names([c(1, { sort_order: 0 }), c(2, { sort_order: 1 }), c(3, { sort_order: 0 }), c(4, { sort_order: 1 })])));
  });
  it('200 spaces in 40 sections: quick', () => {
    const list = Array.from({ length: 200 }, (_x, i) => c(i + 1, i < 40 ? { kind: 'section', sort_order: i } : { parent_id: uuid(1 + (i % 40)), sort_order: i }));
    const t0 = Date.now(); for (let i = 0; i < 100; i++) coachSpaceTree(list);
    console.log('100 x 200 rows ms', Date.now() - t0);
  });
});

describe('hooks', () => {
  let qc: QueryClient;
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  let list: () => Promise<{ data: unknown }>;
  let reach: () => Promise<{ data: unknown }>;
  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    list = async () => ({ data: { cohorts: [server(5), server(6)] } });
    reach = async () => ({ data: { client_count: 36 } });
    mockPost.mockReset(); mockPatch.mockReset();
    mockGet.mockReset().mockImplementation(async (url: string) => {
      if (url === '/community/cohorts') return list();
      if (url === '/community/me') return { data: { feature_flag_state: 'enabled', workspace_id: WS } };
      if (url.endsWith('/package-reach')) return reach();
      throw down(404);
    });
  });
  afterEach(() => qc.clear());
  const ids = () => qc.getQueryData<CoachCohort[]>(coachCommunityKeys.cohorts())?.map((x) => x.id);

  it('REPORT: two creates at once, the first refused, the second refused, no signal for the list after', async () => {
    const { result } = await renderHook(() => ({ l: useCoachCohorts(), a: useCreateCohort(), b: useCreateCohort() }), { wrapper });
    await waitFor(() => expect(result.current.l.isSuccess).toBe(true));
    const no: Array<() => void> = [];
    mockPost.mockImplementation(() => new Promise((_r, j) => { no.push(() => j(down(500))); }));
    await act(async () => { result.current.a.mutate({ name: 'A', parent_id: uuid(5) }); });
    await act(async () => { result.current.b.mutate({ name: 'B', parent_id: uuid(5) }); });
    await waitFor(() => expect(no).toHaveLength(2));
    console.log('both waiting', ids());
    list = async () => { throw down(); };
    await act(async () => no[0]()); await waitFor(() => expect(result.current.a.isError).toBe(true));
    console.log('A refused', ids());
    await act(async () => no[1]()); await waitFor(() => expect(result.current.b.isError).toBe(true));
    console.log('B refused too', ids());
    list = async () => ({ data: { cohorts: [server(5), server(6)] } });
    await act(async () => { await result.current.l.refetch(); });
    expect(ids()).toEqual([uuid(5), uuid(6)]);
  });

  it('a create refused as 400 invalid parent leaves nothing behind, and a create answer with odd fields is a success', async () => {
    const { result } = await renderHook(() => ({ l: useCoachCohorts(), a: useCreateCohort() }), { wrapper });
    await waitFor(() => expect(result.current.l.isSuccess).toBe(true));
    mockPost.mockRejectedValueOnce(down(400));
    list = () => new Promise(() => undefined);
    await act(async () => { result.current.a.mutate({ name: 'A', parent_id: uuid(77) }); });
    await waitFor(() => expect(result.current.a.isError).toBe(true));
    expect(ids()).toEqual([uuid(5), uuid(6)]);
  });

  it('the number rises and falls with each read of the list, and a read that fails keeps the last one', async () => {
    const { result } = await renderHook(() => { const q = useCoachCohorts(); return { data: q.data, isError: q.isError, isSuccess: q.isSuccess, refetch: q.refetch }; }, { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const read = async (n: unknown) => { list = async () => ({ data: { cohorts: [server(5, { unread_count: n }), server(6)] } }); await act(async () => { await result.current.refetch(); }); await waitFor(() => expect(result.current.data?.[0].unread_count).toBe(n)); return result.current.data?.[0].unread_count; };
    expect(await read(9)).toBe(9); expect(await read(99)).toBe(99); expect(await read(0)).toBe(0); expect(await read(3)).toBe(3);
    list = async () => { throw down(); };
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data?.[0].unread_count).toBe(3);
  });

  it('what goes to the phone: the list, not the count of clients', async () => {
    qc.setQueryData(communityKeys.me(), { feature_flag_state: 'enabled', workspace_id: WS });
    const { result } = await renderHook(() => ({ l: useCoachCohorts(), r: usePackageReach(['pkg-a']) }), { wrapper });
    await waitFor(() => expect(result.current.r.data).toBe(36));
    await waitFor(() => expect(result.current.l.isSuccess).toBe(true));
    const text = serializePersistedClient({ buster: 'x', timestamp: 1, clientState: dehydrate(qc, { shouldDehydrateQuery: (q) => q.meta?.persist !== false && q.state.status !== 'pending' }) });
    expect(text).not.toContain('reach');
    expect(text).toContain('unread_count');
  });

  it('no signal: a set read before keeps its number, a new set fails with none', async () => {
    qc.setQueryData(communityKeys.me(), { feature_flag_state: 'enabled', workspace_id: WS });
    const { result, rerender } = await renderHook((p: string[]) => usePackageReach(p), { wrapper, initialProps: ['pkg-a'] });
    await waitFor(() => expect(result.current.data).toBe(36));
    reach = async () => { throw down(); };
    await rerender(['pkg-b']);
    console.log('while the new set is read', result.current.data, result.current.isPlaceholderData);
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    await rerender(['pkg-a']);
    expect(result.current.data).toBe(36);
  });

  it('a saved layout whose answer has one odd row is told as a failure', async () => {
    mockPatch.mockResolvedValueOnce({ data: { spaces: [{ id: uuid(5), parent_id: null, sort_order: 0 }, { id: uuid(6), parent_id: null, sort_order: null }] } });
    await expect(coachCommunityApi.saveLayout(WS, [{ id: uuid(5), parent_id: null, sort_order: 0 }])).rejects.toMatchObject({ kind: 'contract' });
  });

  it('sign-out: a create of the first person that ends late, and a read that ends late, put nothing in the next person\'s list', async () => {
    const { queryClient, settleAndClearQueryCache } = jest.requireActual('../../services/queryClient');
    qc = queryClient;
    const { result, unmount } = await renderHook(() => ({ l: useCoachCohorts(), a: useCreateCohort() }), { wrapper });
    await waitFor(() => expect(result.current.l.isSuccess).toBe(true));
    let fail: () => void = () => undefined;
    mockPost.mockImplementation(() => new Promise((_r, j) => { fail = () => j(down(500)); }));
    await act(async () => { result.current.a.mutate({ name: 'A', parent_id: uuid(5) }); });
    await waitFor(() => expect(mockPost).toHaveBeenCalled());
    let late: () => void = () => undefined;
    list = () => new Promise((r) => { late = () => r({ data: { cohorts: [server(5, { unread_count: 77 })] } }); });
    await act(async () => { void result.current.l.refetch(); });
    list = async () => ({ data: { cohorts: [server(8, { unread_count: 1 })] } }); // from here on the token is the next person's
    await act(async () => { await settleAndClearQueryCache(queryClient); });
    await unmount();
    expect(ids() ?? []).not.toContain(uuid(5));
    const next = await renderHook(() => useCoachCohorts(), { wrapper });
    await waitFor(() => expect(next.result.current.isSuccess).toBe(true));
    await act(async () => { late(); fail(); await new Promise((r) => setTimeout(r, 50)); });
    expect(ids()).toEqual([uuid(8)]);
    await next.unmount();
    await settleAndClearQueryCache(queryClient);
  });

  it('a list read already on its way when the coach makes a space does not bring the old list back over it', async () => {
    const { result } = await renderHook(() => ({ l: useCoachCohorts(), a: useCreateCohort() }), { wrapper });
    await waitFor(() => expect(result.current.l.isSuccess).toBe(true));
    let late: () => void = () => undefined;
    list = () => new Promise((r) => { late = () => r({ data: { cohorts: [server(5), server(6)] } }); });
    await act(async () => { void result.current.l.refetch(); });
    mockPost.mockImplementation(() => new Promise(() => undefined));
    await act(async () => { result.current.a.mutate({ name: 'A', kind: 'section' }); });
    await act(async () => { late(); await new Promise((r) => setTimeout(r, 20)); });
    expect(ids()?.[0]).toBe('optimistic:A');
    expect(insideChoices(qc.getQueryData<CoachCohort[]>(coachCommunityKeys.cohorts()) ?? [])).toEqual([]);
  });

  it('back online with no package picked, or with the community switched off: no read', async () => {
    const heard: Array<(s: unknown) => void> = [];
    (NetInfo.addEventListener as jest.Mock).mockImplementation((cb: (s: unknown) => void) => { heard.push(cb); return () => undefined; });
    const net = async (up: boolean) => { await act(async () => { heard.forEach((h) => h({ isConnected: up, isInternetReachable: up, type: up ? 'wifi' : 'none' })); }); };
    for (const [me, picked, want] of [[{ feature_flag_state: 'enabled', workspace_id: WS }, [], 0], [{ feature_flag_state: 'disabled', workspace_id: WS }, ['p'], 0], [{ feature_flag_state: 'enabled', workspace_id: WS }, ['p'], 2]] as Array<[object, string[], number]>) {
      qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      qc.setQueryData(communityKeys.me(), me);
      mockGet.mockClear();
      const v = await renderHook(() => usePackageReach(picked), { wrapper });
      await net(true); await net(false); await net(true);
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect([picked, mockGet.mock.calls.filter(([u]) => String(u).endsWith('/package-reach')).length]).toEqual([picked, want]);
      await v.unmount();
    }
  });
  it('REPORT: the platform owner reads every community in one list', () => {
    const of = (w: string, k: number) => [c(k, { name: `${w} Announcements`, sort_order: 0, workspace_id: w }), c(k + 1, { name: `${w} Everyone`, sort_order: 1, workspace_id: w }), c(k + 2, { name: `${w} Plan`, kind: 'section', sort_order: 2, workspace_id: w }), c(k + 3, { name: `${w} Plan chat`, parent_id: uuid(k + 2), sort_order: 3, workspace_id: w })];
    console.log('owner', JSON.stringify(names([...of('A', 10), ...of('B', 20)])));
  });
});
