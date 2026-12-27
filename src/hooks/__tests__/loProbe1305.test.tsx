/** Throwaway probe of the outcome seat for #1305. Never merged. Names and ids are made up. */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { z } from 'zod';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: jest.fn(), delete: jest.fn() },
}));
import { useCoachCohorts, useCreateCohort, usePackageReach, coachCommunityKeys } from '../useCoachCommunity';
import { communityKeys, useCommunityMe } from '../useCommunity';
import { coachCommunityApi, type CoachCohort } from '../../api/coachCommunityApi';
import { coachSpaceTree, insideChoices, isSection, visibleRows, type TreeRow } from '../../screens/community/coachSpaceTree';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
// The server's own strict row at 127222cc and 5a0ca830 (community-cohort.dto.ts), copied field by field.
const ServerRow = z.object({
  id: z.string().uuid(), workspace_id: z.string().uuid(), name: z.string(), is_default: z.boolean(), is_default_space: z.boolean(),
  replies_enabled: z.boolean(), kind: z.enum(['chat', 'announcement', 'section']), posting_policy: z.enum(['all', 'coach']),
  visibility: z.enum(['public', 'clients', 'package', 'members']), description: z.string().nullable(),
  member_count: z.number().int().nonnegative(), my_role: z.enum(['student', 'coach', 'owner']),
  unread_count: z.number().int().min(0).max(99).optional(), parent_id: z.string().uuid().nullable(), sort_order: z.number().int(),
  package_ids: z.array(z.string()).nullable(),
}).strict();
const sp = (n: number, name: string, sort_order: number, x: Record<string, unknown> = {}) => ServerRow.parse({
  id: uuid(n), workspace_id: uuid(1), name, is_default: false, is_default_space: false, replies_enabled: true, kind: 'chat', posting_policy: 'all',
  visibility: 'clients', description: null, member_count: 24, my_role: 'coach', unread_count: 0, parent_id: null, sort_order, package_ids: [], ...x,
});
const sec = (n: number, name: string, o: number, x: Record<string, unknown> = {}) => sp(n, name, o, { kind: 'section', ...x });
/** GOAL_coach.png, page 1. */
const GOAL = [
  sp(10, 'Announcements', 0, { kind: 'announcement', posting_policy: 'coach' }), sp(11, 'Everyone', 1, { unread_count: 5 }),
  sec(12, 'Spring 8-week program', 2, { visibility: 'package', package_ids: ['pkg-a'] }),
  sp(13, 'Program chat', 3, { parent_id: uuid(12), unread_count: 2 }),
  sec(14, 'Weekly check-ins', 4, { parent_id: uuid(12) }),
  sp(15, 'Week 3', 5, { parent_id: uuid(14), unread_count: 2 }),
  sp(16, 'Food questions', 6, { parent_id: uuid(12) }),
  sec(17, '6-week reset', 7), sp(18, 'Reset chat', 8, { parent_id: uuid(17) }), sp(19, 'Meal swaps', 9, { parent_id: uuid(17) }),
  sec(20, 'Open to all', 10, { visibility: 'public' }), sp(21, 'Morning Mobility', 11, { parent_id: uuid(20), visibility: 'public' }),
];
let rows: unknown[] = GOAL;
let unreadTotal = 9;
let qc: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
beforeEach(() => {
  rows = GOAL; unreadTotal = 9;
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  mockPost.mockReset();
  mockGet.mockReset().mockImplementation(async (url: string) => {
    const path = url.split('?')[0];
    if (path === '/community/cohorts') return { data: { feature_flag_state: 'enabled', cohorts: rows } };
    if (path === '/community/me') return { data: { feature_flag_state: 'enabled', workspace_id: uuid(1), membership: null,
      flags: { community_api: true, community_dm: true, community_realtime: true, community_push: true, community_telemetry: true },
      unread: { cohort_messages: unreadTotal, dm_messages: 0, mentions: 0 } } };
    throw Object.assign(new Error('404'), { isAxiosError: true, response: { status: 404, data: {} } });
  });
});
afterEach(() => { qc.clear(); jest.useRealTimers(); });

const lines = (tree: TreeRow[]) => {
  const flat = (r: TreeRow) => r.level === 1 && !isSection(r.cohort);
  const say = (r: TreeRow) => `${isSection(r.cohort) ? '>' : r.cohort.kind === 'announcement' ? 'speaker' : r.cohort.visibility === 'public' ? 'globe' : '#'} ${r.cohort.name} L${r.level}${r.cohort.unread_count ? ` (${r.cohort.unread_count})` : ''}`;
  return [...tree.filter(flat).map(say), ...tree.filter((r) => !flat(r)).map(say)];
};

it('P1 every field of the server row arrives as sent, and the goal picture can be drawn from it', async () => {
  const list = await coachCommunityApi.getCohorts();
  expect(list).toEqual(GOAL);
  const tree = coachSpaceTree(list);
  expect(lines(visibleRows(tree, new Set([uuid(14)])))).toEqual([
    'speaker Announcements L1', '# Everyone L1 (5)', '> Spring 8-week program L1', '# Program chat L2 (2)', '> Weekly check-ins L2', '# Food questions L2',
    '> 6-week reset L1', '# Reset chat L2', '# Meal swaps L2', '> Open to all L1', 'globe Morning Mobility L2']);
  const under = tree.filter((r) => r.ancestors.includes(uuid(14))).reduce((n, r) => n + r.cohort.unread_count, 0);
  expect(under).toBe(2); // "2 new" on the folded section
  expect(insideChoices(list).map((r) => r.cohort.name)).toEqual(['Spring 8-week program', 'Weekly check-ins', '6-week reset', 'Open to all']);
});

it('P2 a space made later at the top level: where the plain tree puts it', async () => {
  rows = [...GOAL, sp(30, 'Later space', 12)];
  const tree = coachSpaceTree(await coachCommunityApi.getCohorts());
  console.log('P2 last rows', tree.slice(-3).map((r) => `${r.cohort.name} L${r.level}`));
  expect(tree[tree.length - 1].cohort.name).toBe('Later space');
});

it('P3 200 random lists with bad parents, loops, ties, gaps: each row once, siblings in order, the same answer twice', () => {
  let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let k = 0; k < 200; k += 1) {
    const n = 1 + rnd(60);
    const list = Array.from({ length: n }, (_, i) => ({ id: uuid(i), name: `s${i}`, member_count: 0, unread_count: 0, kind: ['chat', 'section', 'section', undefined][rnd(4)],
      parent_id: [null, undefined, uuid(rnd(n + 5)), uuid(rnd(n + 5)), 'x'][rnd(5)], ...(rnd(5) ? { sort_order: rnd(6) - 1 } : {}) })) as CoachCohort[];
    const frozen = JSON.stringify(list);
    const t = coachSpaceTree(list);
    expect(JSON.stringify(list)).toBe(frozen);
    expect(coachSpaceTree(list)).toEqual(t);
    expect(new Set(t.map((r) => r.cohort.id)).size).toBe(n);
    expect(t).toHaveLength(n);
    const at = new Map(t.map((r, i) => [r.cohort.id, i]));
    for (const r of t) {
      expect(r.level).toBe(r.ancestors.length + 1);
      if (r.parent) { expect(isSection(r.parent)).toBe(true); expect(at.get(r.parent.id) as number).toBeLessThan(at.get(r.cohort.id) as number); }
    }
    for (const p of t) {
      const kids = t.filter((r) => r.parent?.id === p.cohort.id).map((r) => r.cohort.sort_order ?? Infinity);
      expect([...kids].sort((a, b) => (a === b ? 0 : a - b))).toEqual(kids);
    }
    expect(visibleRows(t, new Set(t.filter((r) => isSection(r.cohort)).map((r) => r.cohort.id))).every((r) => r.level === 1)).toBe(true);
    expect(insideChoices(list).every((r) => r.level < 3)).toBe(true);
  }
});

it('P4 does the number rise while the page stays open and /community/me already says more?', async () => {
  jest.useFakeTimers();
  const { result } = await renderHook(() => ({ list: useCoachCohorts(), me: useCommunityMe() }), { wrapper });
  const tick = async (ms: number, times: number) => { for (let i = 0; i < times; i += 1) await act(async () => { jest.advanceTimersByTime(ms); await Promise.resolve(); }); };
  await tick(10, 20);
  expect(result.current.list.isSuccess && result.current.me.isSuccess).toBe(true);
  const everyone = () => result.current.list.data?.find((c) => c.id === uuid(11))?.unread_count;
  const reads = (u: string) => mockGet.mock.calls.filter(([x]) => String(x).startsWith(u)).length;
  expect(everyone()).toBe(5);
  rows = GOAL.map((r) => (r.id === uuid(11) ? { ...r, unread_count: 30 } : r)); unreadTotal = 34;
  await tick(1_000, 600);
  console.log('P4 after 10 minutes: me says', qc.getQueryData<{ unread: { cohort_messages: number } }>(communityKeys.me())?.unread.cohort_messages, '(reads', reads('/community/me'), ') the list says', everyone(), '(reads', reads('/community/cohorts'), ')');
  await act(async () => { void result.current.list.refetch(); });
  await tick(10, 20);
  expect(everyone()).toBe(30); // read again: it rises
});

it('P5 two creates at once, the first refused: what the list shows, and where it ends', async () => {
  const { result } = await renderHook(() => ({ list: useCoachCohorts(), a: useCreateCohort(), b: useCreateCohort() }), { wrapper });
  await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
  const ends: { ok: (v: unknown) => void; no: (e: unknown) => void }[] = [];
  mockPost.mockImplementation(() => new Promise((ok, no) => { ends.push({ ok, no }); }));
  await act(async () => { result.current.a.mutate({ name: 'First', visibility: 'clients', parent_id: uuid(12) }); });
  await act(async () => { result.current.b.mutate({ name: 'Second', visibility: 'clients', parent_id: uuid(17) }); });
  await waitFor(() => expect(ends).toHaveLength(2));
  const names = () => (qc.getQueryData<CoachCohort[]>(coachCommunityKeys.cohorts()) ?? []).filter((c) => c.id.startsWith('optimistic:')).map((c) => c.name);
  expect(names()).toEqual(['Second', 'First']);
  await act(async () => ends[0].no(Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: {} } })));
  await waitFor(() => expect(result.current.a.isError).toBe(true));
  console.log('P5 after the first was refused, provisional rows:', names());
  const made = sp(31, 'Second', 13, { parent_id: uuid(17) });
  rows = [...GOAL, made];
  await act(async () => ends[1].ok({ data: { cohort: { ...made, created_at: '2026-12-27T00:00:00.000Z' } } }));
  await waitFor(() => expect(result.current.list.data?.some((c) => c.id === uuid(31))).toBe(true));
  expect(names()).toEqual([]);
  expect(result.current.list.data).toHaveLength(GOAL.length + 1);
});

it('P6 a list saved by the build in the store (all zeros, no names for the new fields) still draws, then the true numbers', async () => {
  const old = GOAL.map((r) => ({ ...r, unread_count: 0 }));
  qc.setQueryData(coachCommunityKeys.cohorts(), old, { updatedAt: Date.now() - 3_600_000 });
  const { result } = await renderHook(() => useCoachCohorts(), { wrapper });
  expect(result.current.data).toHaveLength(GOAL.length);
  await waitFor(() => expect(result.current.data?.find((c) => c.id === uuid(11))?.unread_count).toBe(5));
});

it('P7 the count of a picked set without a signal: nothing from an earlier visit, no number for a set never read, and it comes back', async () => {
  qc.setQueryData(communityKeys.me(), { feature_flag_state: 'enabled', workspace_id: uuid(1) });
  let up = false;
  mockGet.mockImplementation(async (_u: string, o?: { params?: { package_ids?: string } }) => {
    if (!up) throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
    return { data: { client_count: o?.params?.package_ids === 'a' ? 12 : 36 } };
  });
  const { result, rerender } = await renderHook((ids: string[]) => usePackageReach(ids), { wrapper, initialProps: ['a'] });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
  up = true;
  await act(async () => { await result.current.refetch(); });
  expect(result.current.data).toBe(12);
  up = false;
  await rerender(['a', 'b']);
  const shown = [result.current.data, result.current.isPlaceholderData, result.current.isError];
  await waitFor(() => expect(result.current.isError).toBe(true));
  console.log('P7 set changed without a signal: at first', shown, 'then', [result.current.data, result.current.isError]);
});
