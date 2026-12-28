/**
 * COACH-SPACE-DATA-M: "My app knows how many new messages wait in each space, and which spaces sit inside which section."
 * The real hooks over the real coachCommunityApi; only the server (services/api) is played. Names and ids are made up.
 */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
require('@tanstack/react-query').notifyManager.setScheduler((cb: () => void) => setTimeout(cb, 60));

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: jest.fn(), delete: jest.fn() },
}));

import { useSpaceChat } from '../../components/community/space-chat/useSpaceChat';
import { coachSpaceTree } from '../../screens/community/coachSpaceTree';
import { coachCommunityKeys, useCoachCohorts, useCreateCohort, usePackageReach } from '../useCoachCommunity';
import { communityKeys } from '../useCommunity';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const EVERYONE = uuid(12);
const SPRING = uuid(13);
const PROGRAM = uuid(14);
const MESSAGE = uuid(90);
const REACH = `/community/workspaces/${WS}/package-reach`;
const ME = { feature_flag_state: 'enabled', workspace_id: WS };
const space = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, workspace_id: WS, name, member_count: 12, is_default: false, kind: 'chat', posting_policy: 'all', visibility: 'clients',
  my_role: 'coach', unread_count: 0, parent_id: null, sort_order: 0, package_ids: [], ...extra,
});

/** The server's spaces: Everyone, then the section Spring plan with Program chat inside it. */
let spaces: ReturnType<typeof space>[];
let qc: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const gets = (url: string) => mockGet.mock.calls.filter(([u]) => u === url);
const tree = (list: Parameters<typeof coachSpaceTree>[0] = []) => coachSpaceTree(list).map((r) => [r.cohort.name, r.level]);

beforeEach(() => {
  spaces = [
    space(PROGRAM, 'Program chat', { parent_id: SPRING, unread_count: 2, visibility: 'package', package_ids: ['pkg-a'] }),
    space(SPRING, 'Spring plan', { kind: 'section', sort_order: 1, visibility: 'package', package_ids: ['pkg-a'] }),
    space(EVERYONE, 'Everyone', { unread_count: 5 }),
  ];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  mockPost.mockReset();
  mockGet.mockReset().mockImplementation(async (url: string) => {
    const path = url.split('?')[0];
    if (path === '/community/cohorts') return { data: { feature_flag_state: 'enabled', cohorts: spaces } };
    if (path === '/community/me') return { data: ME };
    if (path === REACH) return { data: { client_count: 36 } };
    if (path === `/community/cohorts/${EVERYONE}/read`) return { data: { last_read_message_id: null, last_read_at: null } };
    if (path === `/community/cohorts/${EVERYONE}/messages`) return { data: { messages: [], next_before: null } };
    throw Object.assign(new Error('HTTP 404'), { isAxiosError: true, response: { status: 404, data: {} } });
  });
});
afterEach(() => qc.clear());

describe('the coach\'s list', () => {
  it('carries the server\'s number for each space, and the sections and their order', async () => {
    const { result } = await renderHook(() => useCoachCohorts(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((c) => [c.name, c.unread_count])).toEqual([['Program chat', 2], ['Spring plan', 0], ['Everyone', 5]]);
    expect(tree(result.current.data)).toEqual([['Everyone', 1], ['Spring plan', 1], ['Program chat', 2]]);
  });

  it('a space\'s number falls once the coach has read it: the read mark reads the list again', async () => {
    const { result } = await renderHook(() => ({ list: useCoachCohorts(), chat: useSpaceChat(EVERYONE, 'coach-1', true, false) }), { wrapper });
    const waiting = () => result.current.list.data?.find((c) => c.id === EVERYONE)?.unread_count;
    await waitFor(() => expect(waiting()).toBe(5));
    await waitFor(() => expect(result.current.chat.readCursor).toBeTruthy());
    mockPost.mockImplementation(async () => {
      spaces = spaces.map((s) => (s.id === EVERYONE ? { ...s, unread_count: 0 } : s));
      return { data: {} };
    });
    await act(async () => { expect(await result.current.chat.markRead(MESSAGE)).toBe(true); });
    expect(mockPost).toHaveBeenCalledWith(`/community/cohorts/${EVERYONE}/read`, { message_id: MESSAGE });
    await waitFor(() => expect(waiting()).toBe(0));
    expect(result.current.list.data?.find((c) => c.id === PROGRAM)?.unread_count).toBe(2);
  });
});

describe('a space the coach just made', () => {
  const make = async () => {
    const { result } = await renderHook(() => ({ list: useCoachCohorts(), create: useCreateCohort() }), { wrapper });
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    let answer: { ok: () => void; fail: () => void } | undefined;
    mockPost.mockImplementation(() => new Promise((resolve, reject) => {
      answer = {
        ok: () => {
          const row = space(uuid(20), 'Food questions', { parent_id: SPRING, sort_order: 1 });
          spaces = [...spaces, row];
          resolve({ data: { cohort: { ...row, created_at: '2026-12-27T00:00:00.000Z' } } });
        },
        fail: () => reject(Object.assign(new Error('HTTP 500'), { isAxiosError: true, response: { status: 500, data: {} } })),
      };
    }));
    await act(async () => { result.current.create.mutate({ name: 'Food questions', kind: 'chat', visibility: 'clients', parent_id: SPRING }); });
    await waitFor(() => expect(answer).toBeDefined());
    return { result, answer: answer as unknown as { ok: () => void; fail: () => void } };
  };

  it('sits in its section at once, under its provisional id, then as the server\'s row', async () => {
    const { result, answer } = await make();
    // The list tells the screen on React Query's next tick, so the row is waited for (COACH-NEW-SPACE-M: read at once, this
    // case was red now and then on a busy machine).
    await waitFor(() => expect(result.current.list.data?.[0]).toMatchObject({ id: 'optimistic:Food questions', parent_id: SPRING, unread_count: 0 }));
    const placed = [['Everyone', 1], ['Spring plan', 1], ['Program chat', 2], ['Food questions', 2]];
    expect(tree(result.current.list.data)).toEqual(placed);
    await act(async () => answer.ok());
    await waitFor(() => expect(result.current.list.data?.map((c) => c.id)).toEqual([PROGRAM, SPRING, EVERYONE, uuid(20)]));
    expect(tree(result.current.list.data)).toEqual(placed);
  });

  it('leaves its section again when the server refuses it, before the list is read again', async () => {
    const { result, answer } = await make();
    mockGet.mockReturnValue(new Promise(() => undefined)); // the list never answers: only the rollback takes the row out
    await act(async () => answer.fail());
    await waitFor(() => expect(result.current.create.isError).toBe(true));
    expect(result.current.list.data?.map((c) => c.id)).toEqual([PROGRAM, SPRING, EVERYONE]);
  });

  it('at the top level the provisional row names no section', async () => {
    mockPost.mockReturnValue(new Promise(() => undefined));
    const { result } = await renderHook(() => useCreateCohort(), { wrapper });
    await act(async () => { result.current.mutate({ name: 'Winter' }); });
    expect(qc.getQueryData<object[]>(coachCommunityKeys.cohorts())?.[0]).not.toHaveProperty('parent_id');
  });
});

describe('usePackageReach: how many clients a set of packages opens a space to', () => {
  it('none picked reads nothing; a set is read once, whatever the order of the taps', async () => {
    qc.setQueryData(communityKeys.me(), ME);
    const { result, rerender } = await renderHook((ids: string[]) => usePackageReach(ids), { wrapper, initialProps: [] as string[] });
    expect(result.current.fetchStatus).toBe('idle');
    expect(gets(REACH)).toEqual([]);
    await rerender(['pkg-b', 'pkg-a']);
    await waitFor(() => expect(result.current.data).toBe(36));
    await rerender(['pkg-a', 'pkg-b']);
    expect(gets(REACH)).toEqual([[REACH, { params: { package_ids: 'pkg-a,pkg-b' } }]]);
  });

  // COACH-NEW-SPACE-M (review of mobile#1305, C2): "36 clients get access now" is said of the picked packages only.
  it("while the count of a set is not known there is no number, never another set's; also when it is read again after a lost connection", async () => {
    qc.setQueryData(communityKeys.me(), ME);
    const base = mockGet.getMockImplementation() as (url: string, config?: unknown) => Promise<unknown>;
    let answerB: () => Promise<unknown> = () => new Promise(() => undefined);
    mockGet.mockImplementation((url: string, config?: { params?: { package_ids?: string } }) =>
      (url === REACH && config?.params?.package_ids === 'pkg-b' ? answerB() : base(url, config)));
    const seen: { id: string; count?: number }[] = [];
    // As the page does, the render reads the number and whether the read failed (React Query draws again for what is read).
    const useRead = (ids: string[]) => { const q = usePackageReach(ids); seen.push({ id: ids[0], count: q.data }); return { count: q.data, failed: q.isError, refetch: q.refetch }; };
    const { result, rerender } = await renderHook(useRead, { wrapper, initialProps: ['pkg-a'] });
    await waitFor(() => expect(result.current.count).toBe(36));
    answerB = async () => { throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }); };
    await rerender(['pkg-b']);
    await waitFor(() => expect(result.current.failed).toBe(true));
    let say: (v: unknown) => void = () => undefined;
    answerB = () => new Promise((resolve) => { say = resolve; });
    await act(async () => { void result.current.refetch(); });
    expect(result.current.count).toBeUndefined();
    await act(async () => { say({ data: { client_count: 2 } }); });
    await waitFor(() => expect(result.current.count).toBe(2));
    expect([...new Set(seen.filter((x) => x.id === 'pkg-b').map((x) => x.count))]).toEqual([undefined, 2]);
  });

  it('the count is never saved to the phone', async () => {
    qc.setQueryData(communityKeys.me(), ME);
    const { result } = await renderHook(() => usePackageReach(['pkg-a']), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(qc.getQueryCache().find({ queryKey: [...coachCommunityKeys.all, 'reach', WS, 'pkg-a'] })?.meta).toEqual({ persist: false });
  });
});
