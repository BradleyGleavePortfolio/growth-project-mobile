/** LS round 1, growth-project-mobile#1274: attacks. The real page, hook, queue read, api file and roster store; made up are the server's answers and who is signed in. */
import React from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../../../theme/tokens').lightTokens, colorScheme: 'light' }),
}));
const mockUser = { id: 'coach-1', role: 'coach', email: 'coach@example.org' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockPatch = jest.fn();
const mockQueue = jest.fn();
const mockGetClients = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { patch: (...a: unknown[]) => mockPatch(...a), post: jest.fn(), get: () => mockQueue() },
  coachApi: { getClients: (...a: unknown[]) => mockGetClients(...a), getUnreadCounts: async () => ({ data: { by_client: {} } }) },
}));
jest.mock('../../../ui/layout/Screen', () => ({
  ...jest.requireActual('../../../ui/layout/Screen'),
  useScreenInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
const mockFocus = { on: true };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), canGoBack: () => false, goBack: jest.fn() }),
  useIsFocused: () => mockFocus.on,
}));

import PendingAiDraftsScreen from '../PendingAiDraftsScreen';
import { featureFlags } from '../../../config/featureFlags';
import { useCoachStore } from '../../../store/coachStore';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { useClosedClientsStore } from '../../../store/closedClientsStore';
import { copilotApi } from '../../../api/copilotApi';
import { setUserCache } from '../../../lib/userCache';

const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';
const FOR_GOOD = 'This draft can no longer be approved. Reject it to clear the list.';
const NOT_WORKED = 'That did not work. Try again in a moment.';
const EMPTY = 'No pending drafts';
const KINDS = ['draft.assign_workout', 'draft.assign_meal_plan', 'draft.send_notification'];
type Decision = 'approve' | 'reject';
const client = (n: number) => ({ id: `client-${n}`, name: `First${n} Last${n}`, email: null, role: 'student', created_at: '2026-10-01T00:00:00.000Z', archived_at: null });
const draft = (id: string, n = 1, capability = KINDS[0]) => ({
  id, capability, status: 'pending', subject_user_id: `client-${n}`, tenant_coach_id: 'coach-1', created_at: '2026-12-22T09:00:00.000Z',
  payload: { notificationBody: 'Leg day.', body: 'Two left.', clientId: `client-${n}` },
});
const refused = (status: number, message: string, error = 'Forbidden') =>
  ({ isAxiosError: true, message: `Request failed with status code ${status}`, response: { status, data: { statusCode: status, message, error } } });
const LOST = { isAxiosError: true, code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' };
const later = <T,>() => { let yes!: (v: T) => void; let no!: (e: unknown) => void; const p = new Promise<T>((a, b) => { yes = a; no = b; }); return { p, yes, no }; };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let held: ReturnType<typeof draft>[];
const queue = () => ({ data: { items: [...held].reverse(), next_cursor: null } });
const drop = (id: string) => { held = held.filter((d) => d.id !== id); };
const idOf = (path: string) => path.split('/').pop() as string;
let qc: QueryClient;
type View = Awaited<ReturnType<typeof render>>;
const page = () => <QueryClientProvider client={qc}><PendingAiDraftsScreen /></QueryClientProvider>;
const go = (ms: number) => act(async () => { if (jest.isMockFunction(setTimeout) || (setTimeout as unknown as { clock?: unknown }).clock) await jest.advanceTimersByTimeAsync(ms); else await wait(ms); });
const button = (view: View, d: Decision, id: string) => view.getByTestId(`ai-draft-${d}-${id}`);
const has = (view: View, id: string) => view.queryByTestId(`ai-draft-approve-${id}`) !== null;
const tap = async (view: View, d: Decision, id: string) => { await fireEvent.press(button(view, d, id)); await go(5); };
const line = (view: View, id: string) => (view.queryByTestId(`ai-draft-failed-${id}`)?.props.children ?? null) as string | null;
const isBusy = (view: View, d: Decision, id: string) => has(view, id) && within(button(view, d, id)).queryByText(d === 'approve' ? 'Approving' : 'Rejecting') !== null;
const refresher = (view: View) => view.getByTestId('pending-ai-drafts-list').props.refreshControl.props as { refreshing: boolean; onRefresh: () => void };
const open = async (ids: string[]) => { const view = await render(page()); for (let i = 0; i < 40 && !ids.every((id) => has(view, id)); i += 1) await go(20); expect(ids.every((id) => has(view, id))).toBe(true); return view; };
const front = async (view: View, on: boolean) => { mockFocus.on = on; await view.rerender(page()); };

beforeEach(async () => {
  // the app's own defaults (services/queryClient.ts): one or two tries, 1 s then 2 s between them
  qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, gcTime: 600_000, refetchOnWindowFocus: false, retry: (n: number) => n < 2, retryDelay: (a: number) => Math.min(1000 * 2 ** a, 8000) }, mutations: { retry: false } } });
  jest.replaceProperty(featureFlags, 'clientPathCopilot', false);
  mockFocus.on = true;
  await setUserCache(mockUser);
  useCoachStore.getState().reset();
  useBlockedUsersStore.setState({ userId: 'coach-1', hydrated: true, blocked: [] });
  useClosedClientsStore.setState({ bySource: {} });
  held = [];
  mockQueue.mockReset().mockImplementation(async () => queue());
  mockGetClients.mockReset().mockResolvedValue({ data: Array.from({ length: 45 }, (_, i) => client(i + 1)) });
  mockPatch.mockReset().mockImplementation(async (path: string) => { drop(idOf(path)); return { data: {} }; });
});
afterEach(() => { jest.useRealTimers(); qc.clear(); jest.restoreAllMocks(); });

describe('a bad line, on the clock', () => {
  it('T1 measure: approved after 3 s, then every list read hangs 30 s and dies: how long the card says Approving, and what else is said', async () => {
    held = [draft('a'), draft('b', 2)];
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'performance'] });
    const view = await open(['a', 'b']);
    let good = false;
    mockQueue.mockImplementation(async () => { if (good) { await wait(1000); return queue(); } await wait(30_000); throw LOST; });
    mockPatch.mockImplementation(async (path: string) => { await wait(3000); drop(idOf(path)); return { data: {} }; });
    await fireEvent.press(button(view, 'approve', 'a'));
    await go(4000);
    expect(held.map((d) => d.id)).toEqual(['b']); // the server took it
    const busy: number[] = [];
    const words = new Set<string>();
    for (let s = 10; s <= 300; s += 10) { await go(10_000); if (isBusy(view, 'approve', 'a')) busy.push(s); view.queryAllByRole('alert').forEach((n) => words.add(String(n.props.children))); }
    const reads = mockQueue.mock.calls.length;
    good = true;
    let more = 0;
    while (has(view, 'a') && more < 200) { more += 1; await go(1000); }
    // eslint-disable-next-line no-console
    console.log(`LS-MEASURE T1 busy at ${busy.length} of 30 looks in 300 s; reads ${reads}; other words ${JSON.stringify([...words])}; gone ${more} s after the line is back; b approve ready ${has(view, 'b')}`);
    expect(busy).toHaveLength(30);
    expect(has(view, 'a')).toBe(false);
  }, 60_000);

  it('T1b measure: the same and a pull once the line is back', async () => {
    held = [draft('a'), draft('b', 2)];
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'performance'] });
    const view = await open(['a', 'b']);
    let good = false;
    mockQueue.mockImplementation(async () => { if (good) { await wait(500); return queue(); } await wait(30_000); throw LOST; });
    await fireEvent.press(button(view, 'approve', 'a'));
    await go(45_000);
    expect(isBusy(view, 'approve', 'a')).toBe(true);
    await act(async () => { refresher(view).onRefresh(); });
    await go(100);
    expect(refresher(view).refreshing).toBe(true);
    let wheel = 0;
    while (refresher(view).refreshing && wheel < 200) { wheel += 1; await go(1000); }
    good = true;
    await act(async () => { refresher(view).onRefresh(); });
    let more = 0;
    while (has(view, 'a') && more < 100) { more += 1; await go(200); }
    // eslint-disable-next-line no-console
    console.log(`LS-MEASURE T1b wheel stood ${wheel} s on a dead line; gone ${more * 200} ms after a pull on a good one`);
    expect(has(view, 'a')).toBe(false);
    await go(1000);
    expect(refresher(view).refreshing).toBe(false);
  }, 60_000);

  it('T2 measure: reads of the client list in five minutes in front, real 30 s poll: one client never on it, a dead list, two kinds of row', async () => {
    const run = async (answer: () => Promise<unknown>, rows: ReturnType<typeof draft>[]) => {
      jest.useRealTimers();
      qc.clear();
      useCoachStore.getState().reset();
      mockGetClients.mockReset().mockImplementation(answer);
      mockQueue.mockReset().mockImplementation(async () => queue());
      held = rows;
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'performance'] });
      const view = await render(page());
      await go(1000);
      for (let s = 0; s < 300; s += 10) await go(10_000);
      const out = [mockQueue.mock.calls.length, mockGetClients.mock.calls.length];
      await view.unmount();
      jest.useRealTimers();
      return out;
    };
    const never = await run(async () => ({ data: [client(1)] }), [draft('a', 1), draft('x', 70)]);
    const dead = await run(async () => { throw LOST; }, [draft('a', 1), draft('x', 70)]);
    const all = await run(async () => ({ data: [client(1), client(70)] }), [draft('a', 1), draft('x', 70)]);
    // eslint-disable-next-line no-console
    console.log(`LS-MEASURE T2 [drafts reads, client list reads] never on it ${never}; list dead ${dead}; both on it ${all}`);
    expect(never[0]).toBeGreaterThanOrEqual(10);
    expect(never[1]).toBe(1);
    expect(all[1]).toBe(1);
  }, 60_000);
});

describe('a card that lies', () => {
  it.each([KINDS[0], KINDS[1]])('T3 EXPECTED RED %s: the server gives it to the client and answers 409 AI_DRAFT_ALREADY_DECIDED with the draft still pending (ai-approval.service.ts:884-950): the card must not say that it did not work', async (kind) => {
    held = [draft('a', 1, kind)];
    const given = new Set<string>();
    mockPatch.mockImplementation(async (path: string, body: { decision: string }) => {
      if (body.decision === 'approved') { given.add(idOf(path)); throw refused(409, 'Conflict Exception', 'AI_DRAFT_ALREADY_DECIDED'); }
      drop(idOf(path)); return { data: {} };
    });
    const view = await open(['a']);
    await tap(view, 'approve', 'a');
    for (let i = 0; i < 30 && isBusy(view, 'approve', 'a'); i += 1) await go(20);
    expect(given.has('a')).toBe(true);
    expect(line(view, 'a')).not.toBe(NOT_WORKED);
  });

  it('T4 EXPECTED RED: Approve got no answer and went through; Reject after it gets "Draft already approved": the card goes and nothing says that the client has it', async () => {
    held = [draft('a'), draft('b', 2)];
    const view = await open(['a', 'b']);
    mockPatch.mockRejectedValueOnce(LOST);
    mockQueue.mockRejectedValueOnce(refused(500, 'x')).mockRejectedValueOnce(refused(500, 'x')); // the list after it fails too: the card stands
    await tap(view, 'approve', 'a');
    for (let i = 0; i < 30 && line(view, 'a') === null; i += 1) await go(20);
    expect(line(view, 'a')).toBe(NO_ANSWER);
    drop('a');
    mockPatch.mockRejectedValueOnce(refused(403, 'Draft already approved'));
    await tap(view, 'reject', 'a');
    for (let i = 0; i < 100 && has(view, 'a'); i += 1) await go(20);
    expect(has(view, 'a')).toBe(false);
    expect(view.queryAllByRole('alert').length + view.queryAllByText(/approved/i).length).toBeGreaterThan(0);
  });

  it('T5: a draft that answers 500 for good leaves a way out: three Approves say it, Reject goes through', async () => {
    held = [draft('a')];
    mockPatch.mockImplementation(async (path: string, body: { decision: string }) => {
      if (body.decision === 'approved') throw refused(500, 'Internal Server Error Exception', 'AI_MATERIALISATION_FAILED');
      drop(idOf(path)); return { data: {} };
    });
    const view = await open(['a']);
    for (let i = 0; i < 3; i += 1) { await tap(view, 'approve', 'a'); await waitFor(() => expect(line(view, 'a')).toBe(NOT_WORKED)); }
    await tap(view, 'reject', 'a');
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    expect(mockPatch).toHaveBeenCalledTimes(4);
  });

  it('T6: ten cards answered in one moment, each with its own answer in a mixed order: each line stands on its own card', async () => {
    const want: Record<string, string | null> = {};
    held = Array.from({ length: 10 }, (_, i) => draft(`d${i}`, i + 1, KINDS[i % 3]));
    const view = await open(['d0', 'd9']);
    const answers: [unknown, string | null][] = [[LOST, NO_ANSWER], [refused(422, 'x'), FOR_GOOD], [refused(500, 'x'), NOT_WORKED], [null, null], [refused(404, 'x'), null]];
    mockPatch.mockImplementation(async (path: string) => {
      const id = idOf(path); const i = Number(id.slice(1)); const [err, words] = answers[i % 5]; want[id] = words;
      await wait((i * 37) % 90);
      if (err === null || words === null) drop(id);
      if (err) throw err;
      return { data: {} };
    });
    await act(async () => { for (let i = 0; i < 10; i += 1) button(view, 'approve', `d${i}`).props.onClick?.({ stopPropagation: () => undefined }); });
    for (let i = 0; i < 60; i += 1) await go(20);
    const got = Object.fromEntries(Object.keys(want).map((id) => [id, has(view, id) ? line(view, id) : null]));
    expect(got).toEqual(want);
    Object.entries(want).forEach(([id, words]) => expect([id, has(view, id)]).toEqual([id, words !== null]));
    expect(mockPatch).toHaveBeenCalledTimes(10);
  });

  it('T7: the page open twice, Approve on one and Reject on the other in one moment: one answer goes out, both say the same', async () => {
    held = [draft('a')];
    const slow = later<unknown>();
    mockPatch.mockReturnValueOnce(slow.p);
    const view = await render(<QueryClientProvider client={qc}><PendingAiDraftsScreen /><PendingAiDraftsScreen /></QueryClientProvider>);
    await waitFor(() => expect(view.getAllByTestId('ai-draft-approve-a')).toHaveLength(2));
    const [one] = view.getAllByTestId('ai-draft-approve-a');
    const [, two] = view.getAllByTestId('ai-draft-reject-a');
    await act(async () => { one.props.onClick?.({ stopPropagation: () => undefined }); two.props.onClick?.({ stopPropagation: () => undefined }); });
    expect(mockPatch).toHaveBeenCalledTimes(1);
    expect(view.getAllByText('Approving')).toHaveLength(2);
    expect(view.queryByText('Rejecting')).toBeNull();
    await act(async () => { slow.no(LOST); });
    await waitFor(() => expect(view.getAllByText(NO_ANSWER)).toHaveLength(2));
  });

  it('T8 EXPECTED RED: on an iPhone the failure is spoken once (iOS has no live region; the check-in sheet of this same page says its line itself)', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    held = [draft('a')];
    mockPatch.mockRejectedValue(LOST);
    const view = await open(['a']);
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(line(view, 'a')).toBe(NO_ANSWER));
    expect(said.mock.calls.map((c) => c[0])).toEqual([NO_ANSWER]);
  });

  it('T9 EXPECTED RED: a refusal that Reject meets too (403, a draft cannot be decided by its requester): the card must not send the coach to Reject', async () => {
    held = [draft('a')];
    mockPatch.mockRejectedValue(refused(403, 'A draft cannot be decided by its requester'));
    const view = await open(['a']);
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(line(view, 'a')).not.toBeNull());
    expect(line(view, 'a')).not.toBe(FOR_GOOD);
  });
});

describe('an old answer, the last card and the wheel', () => {
  it('T10: the last card approved with the plan changes read hanging: quiet loading, never "No pending drafts", and it ends when that read dies', async () => {
    jest.replaceProperty(featureFlags, 'clientPathCopilot', true);
    held = [draft('a')];
    const read = jest.spyOn(copilotApi, 'pathChangeDrafts').mockResolvedValue([]);
    const first = await open(['a']);
    await go(30);
    await first.unmount(); // both answers kept, a few moments old
    const slow = later<never[]>();
    read.mockReturnValue(slow.p);
    const view = await open(['a']);
    await tap(view, 'approve', 'a');
    for (let i = 0; i < 30 && has(view, 'a'); i += 1) await go(20);
    expect(has(view, 'a')).toBe(false);
    expect(view.queryByText(EMPTY)).toBeNull();
    expect(view.getByTestId('pending-ai-drafts-loading')).toBeTruthy();
    await act(async () => { slow.yes([]); });
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('T11: tabs changed five times on an empty page while the look hangs: one read, no "No pending drafts", and no wheel', async () => {
    const view = await render(page());
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    const n = mockQueue.mock.calls.length;
    const slow = later<unknown>();
    mockQueue.mockReturnValue(slow.p);
    for (let i = 0; i < 5; i += 1) { await front(view, false); await go(5); await front(view, true); await go(5); expect(view.queryByText(EMPTY)).toBeNull(); expect(refresher(view).refreshing).toBe(false); }
    expect(mockQueue.mock.calls.length - n).toBe(1);
    await act(async () => { slow.yes(queue()); });
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('T12: a pull while an answer comes in: the wheel ends, the answered card goes, the failure of the other stays', async () => {
    held = [draft('a'), draft('b', 2)];
    const view = await open(['a', 'b']);
    mockPatch.mockRejectedValueOnce(refused(500, 'x'));
    await tap(view, 'approve', 'b');
    await waitFor(() => expect(line(view, 'b')).toBe(NOT_WORKED));
    const [answer, old] = [later<unknown>(), later<unknown>()];
    mockPatch.mockReturnValueOnce(answer.p);
    await tap(view, 'approve', 'a');
    mockQueue.mockReturnValueOnce(old.p);
    await act(async () => { refresher(view).onRefresh(); });
    expect(refresher(view).refreshing).toBe(true);
    const before = queue();
    await act(async () => { drop('a'); answer.yes({ data: {} }); });
    await waitFor(() => expect(has(view, 'a')).toBe(false));
    await act(async () => { old.yes(before); });
    await go(20);
    expect(has(view, 'a')).toBe(false);
    expect(refresher(view).refreshing).toBe(false);
    expect(line(view, 'b')).toBe(NOT_WORKED);
  });

  it('T13: order, count, tiles and the heights of the card as before while one card is answered', async () => {
    held = [draft('a'), draft('b', 2, KINDS[1]), draft('c', 3, KINDS[2])];
    const view = await open(['a', 'b', 'c']);
    const cards = () => view.getAllByTestId(/^ai-draft-card-/).map((c) => [c.props.testID, StyleSheet.flatten(c.props.style)]);
    const before = cards();
    mockPatch.mockReturnValueOnce(later().p);
    await tap(view, 'reject', 'b');
    expect(isBusy(view, 'reject', 'b')).toBe(true);
    expect(cards()).toEqual(before);
    expect(view.getByText('3 drafts to review')).toBeTruthy();
    expect(view.getAllByTestId(/^ai-draft-card-/).map((c) => c.props.testID)).toEqual(['ai-draft-card-draft.assign_workout', 'ai-draft-card-draft.assign_meal_plan', 'ai-draft-card-draft.send_notification']);
  });

  it('T14: an answer of the coach who signed out lands while the next coach\'s first read runs: the next coach still gets the list, with no line of the first', async () => {
    held = [draft('a')];
    const [answer, first] = [later<unknown>(), later<unknown>()];
    mockPatch.mockReturnValueOnce(answer.p);
    const one = await open(['a']);
    await tap(one, 'approve', 'a');
    await one.unmount();
    qc.clear();
    held = [draft('z', 3)];
    mockQueue.mockReturnValueOnce(first.p);
    const two = await render(page());
    await go(10);
    expect(has(two, 'z')).toBe(false);
    await act(async () => { answer.no(refused(500, 'x')); });
    for (let i = 0; i < 40 && !has(two, 'z'); i += 1) await go(20);
    expect(has(two, 'z')).toBe(true);
    expect(two.queryAllByRole('alert')).toHaveLength(0);
    expect(isBusy(two, 'approve', 'z')).toBe(false);
  });

  it('T15: a failure stays when the page is left for another and opened again, and goes when the list says that the draft is gone', async () => {
    held = [draft('a'), draft('b', 2)];
    mockPatch.mockRejectedValueOnce(LOST);
    const one = await open(['a', 'b']);
    await tap(one, 'approve', 'a');
    await waitFor(() => expect(line(one, 'a')).toBe(NO_ANSWER));
    await go(30);
    await one.unmount();
    drop('a'); // it had gone through
    const slow = later<unknown>();
    mockQueue.mockReturnValueOnce(slow.p);
    const two = await open(['a', 'b']);
    expect(line(two, 'a')).toBe(NO_ANSWER);
    expect(line(two, 'b')).toBeNull();
    await act(async () => { refresher(two).onRefresh(); });
    await act(async () => { slow.yes(queue()); });
    await waitFor(() => expect(has(two, 'a')).toBe(false));
    expect(two.queryAllByRole('alert')).toHaveLength(0);
    expect(qc.getMutationCache().getAll()).toHaveLength(0);
  });
});
