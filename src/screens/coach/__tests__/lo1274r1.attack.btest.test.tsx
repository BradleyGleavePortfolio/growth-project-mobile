/** LO-1274-r1: attack cases of the review, a throwaway file. */
import React from 'react';
import { StyleSheet } from 'react-native';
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
jest.mock('../../../api/programsApi', () => ({ programsApi: { assignableClients: async () => [] } }));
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
import { COACH_AI_PENDING_DRAFTS_QUERY_KEY as KEY } from '../../../hooks/usePendingAiDrafts';
import { useCoachStore } from '../../../store/coachStore';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { useClosedClientsStore } from '../../../store/closedClientsStore';
import { copilotApi } from '../../../api/copilotApi';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { queryClient, settleAndClearQueryCache } from '../../../services/queryClient';

const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';
const FOR_GOOD = 'This draft can no longer be approved. Reject it to clear the list.';
const NOT_WORKED = 'That did not work. Try again in a moment.';
const EMPTY = 'No pending drafts';
const KINDS = ['draft.assign_workout', 'draft.assign_meal_plan', 'draft.send_notification'];
type Decision = 'approve' | 'reject';

const client = (n: number, name = `First${n} Last${n}`) => ({ id: `client-${n}`, name, email: null, role: 'student', created_at: '2026-10-01T00:00:00.000Z', archived_at: null });
const draft = (id: string, n = 1, capability = KINDS[0]) => ({
  id, capability, status: 'pending', subject_user_id: `client-${n}`, tenant_coach_id: 'coach-1', created_at: '2026-12-22T09:00:00.000Z',
  payload: { notificationBody: 'Leg day.', body: 'Two left.', clientId: `client-${n}` },
});
const refused = (status: number, message: string, error = 'Forbidden', code?: string) =>
  ({ isAxiosError: true, message: `Request failed with status code ${status}`, response: { status, data: { statusCode: status, message, error, code } } });
const LOST = { isAxiosError: true, code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' };
const later = <T,>() => { let yes!: (v: T) => void; let no!: (e: unknown) => void; const p = new Promise<T>((a, b) => { yes = a; no = b; }); return { p, yes, no }; };

/** What the server holds. A decided draft leaves it, whoever decided. */
let held: ReturnType<typeof draft>[];
const queue = () => ({ data: { items: [...held].reverse(), next_cursor: null } });
const drop = (id: string) => { held = held.filter((d) => d.id !== id); };
const idOf = (path: string) => path.split('/').pop() as string;

const note = (s: string) => { process.stdout.write(`\nLO-MEASURE ${s}\n`); };
let qc: QueryClient;
type View = Awaited<ReturnType<typeof render>>;
const page = () => <QueryClientProvider client={qc}><PendingAiDraftsScreen /></QueryClientProvider>;
const tick = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const readAgain = () => act(async () => { await qc.refetchQueries({ queryKey: KEY }); }); // what the 30 second read does
const open = async (ids: string[]) => {
  const view = await render(page());
  await waitFor(() => ids.forEach((id) => expect(view.getByTestId(`ai-draft-approve-${id}`)).toBeTruthy()));
  return view;
};
const button = (view: View, d: Decision, id: string) => view.getByTestId(`ai-draft-${d}-${id}`);
const tap = async (view: View, d: Decision, id: string) => { await fireEvent.press(button(view, d, id)); await tick(5); };
const isOff = (view: View, d: Decision, id: string) => button(view, d, id).props.accessibilityState?.disabled === true;
const line = (view: View, id: string) => (view.queryByTestId(`ai-draft-failed-${id}`)?.props.children ?? null) as string | null;
const front = async (view: View, on: boolean) => { mockFocus.on = on; await view.rerender(page()); };
const refresher = (view: View) => view.getByTestId('pending-ai-drafts-list').props.refreshControl.props as { refreshing: boolean; onRefresh: () => void };

beforeEach(async () => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 1 } } });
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
afterEach(() => { qc.clear(); jest.restoreAllMocks(); });


const words = (view: View) => [EMPTY, 'Approving', 'Rejecting', 'Approve', 'Reject', NO_ANSWER, FOR_GOOD, NOT_WORKED].filter((w) => view.queryAllByText(w).length > 0);
const cards = (view: View) => view.queryAllByTestId(/^ai-draft-approve-/).length;
const busyCards = (view: View) => view.queryAllByText('Approving').length;

describe('LO: twelve drafts on a train', () => {
  it('nine cards, mixed answers: each card says its own, those that went through leave, the count follows', async () => {
    held = Array.from({ length: 9 }, (_, i) => draft(`d${i}`, i + 1, KINDS[i % 3]));
    const how: Record<string, unknown> = { d1: LOST, d3: refused(403, 'x'), d5: refused(500, 'Internal Server Error Exception', 'AI_MATERIALISATION_FAILED'), d7: refused(503, 'Service Unavailable') };
    mockPatch.mockImplementation(async (path: string) => {
      const id = idOf(path); await new Promise((r) => setTimeout(r, 10 + 7 * Number(id.slice(1))));
      if (how[id]) throw how[id]; drop(id); return { data: {} };
    });
    const view = await open(['d0', 'd8']);
    for (let i = 0; i < 9; i += 1) await tap(view, i === 8 ? 'reject' : 'approve', `d${i}`);
    await waitFor(() => expect(cards(view)).toBe(4));
    expect(['d1', 'd3', 'd5', 'd7'].map((id) => line(view, id))).toEqual([NO_ANSWER, FOR_GOOD, NOT_WORKED, NOT_WORKED]);
    expect(view.getByText('4 drafts to review')).toBeTruthy();
    // the way out of each: Reject is ready and takes the card away
    mockPatch.mockImplementation(async (path: string) => { drop(idOf(path)); return { data: {} }; });
    for (const id of ['d1', 'd3', 'd5', 'd7']) { expect(isOff(view, 'reject', id)).toBe(false); await tap(view, 'reject', id); }
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('nine in a row on a slow list (400 ms a read, a tap each 120 ms): how many cards wait on "Approving"', async () => {
    held = Array.from({ length: 9 }, (_, i) => draft(`d${i}`, i + 1, KINDS[i % 3]));
    const view = await open(['d0', 'd8']);
    mockPatch.mockImplementation(async (path: string) => { await new Promise((r) => setTimeout(r, 40)); drop(idOf(path)); return { data: {} }; });
    mockQueue.mockImplementation(async () => { const now = queue(); await new Promise((r) => setTimeout(r, 400)); return now; });
    const seen: string[] = [];
    for (let i = 0; i < 9; i += 1) { await tap(view, 'approve', `d${i}`); await tick(110); seen.push(`${busyCards(view)}of${cards(view)}`); }
    note(`nine in a row, after each tap (approving of cards): ${seen.join(' ')}`);
    const t = Date.now();
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy(), { timeout: 5000 });
    note(`all nine gone ${Date.now() - t} ms after the last tap`);
    expect(mockPatch).toHaveBeenCalledTimes(9);
  });

  it('Reject after an Approve whose answer was lost: what the page says when the draft was approved', async () => {
    held = [draft('a'), draft('b', 2)];
    const view = await open(['a', 'b']);
    mockPatch.mockImplementationOnce(async () => { throw LOST; });
    mockQueue.mockRejectedValueOnce(LOST).mockRejectedValueOnce(LOST); // the read after it is lost too
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(line(view, 'a')).toBe(NO_ANSWER));
    await tick(30);
    const no = later<unknown>();
    mockPatch.mockReturnValueOnce(no.p);
    await tap(view, 'reject', 'a');
    expect(view.getByText('Rejecting')).toBeTruthy();
    await act(async () => { drop('a'); no.no(refused(403, 'Draft already approved')); });
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-a')).toBeNull());
    note(`Reject answered "Draft already approved": the page then holds ${JSON.stringify(words(view))}, alert ${view.queryByRole('alert') ? 'yes' : 'no'}`);
  });

  it('answered well, every read after it fails: a pull is the way out, and its wheel stops', async () => {
    held = [draft('a'), draft('b', 2)];
    const view = await open(['a', 'b']);
    mockQueue.mockRejectedValue(LOST);
    await tap(view, 'approve', 'a');
    await tick(50);
    note(`approved, the read after it failed: ${JSON.stringify(words(view))}`);
    expect([isOff(view, 'approve', 'a'), isOff(view, 'reject', 'a')]).toEqual([true, true]);
    await act(async () => { refresher(view).onRefresh(); });
    expect(refresher(view).refreshing).toBe(true);
    await waitFor(() => expect(refresher(view).refreshing).toBe(false)); // a pull that fails stops too
    expect(view.getByText('Approving')).toBeTruthy();
    mockQueue.mockImplementation(async () => queue());
    await act(async () => { refresher(view).onRefresh(); });
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-a')).toBeNull());
    await waitFor(() => expect(refresher(view).refreshing).toBe(false));
  });

  it('a pull while an answer lands: the wheel turns, stops, and the card goes', async () => {
    held = [draft('a'), draft('b', 2)];
    const [ans, old] = [later<unknown>(), later<unknown>()];
    mockPatch.mockReturnValueOnce(ans.p);
    const view = await open(['a', 'b']);
    await tap(view, 'approve', 'a');
    mockQueue.mockReturnValueOnce(old.p);
    await act(async () => { refresher(view).onRefresh(); });
    expect(refresher(view).refreshing).toBe(true);
    await act(async () => { drop('a'); ans.yes({ data: {} }); });
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-a')).toBeNull());
    await waitFor(() => expect(refresher(view).refreshing).toBe(false));
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('a lost answer that did take effect: the read after it takes the card away', async () => {
    held = [draft('a'), draft('b', 2)];
    const view = await open(['a', 'b']);
    mockPatch.mockImplementationOnce(async (path: string) => { drop(idOf(path)); throw LOST; });
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-a')).toBeNull());
    expect(view.queryByRole('alert')).toBeNull();
    expect(mockPatch).toHaveBeenCalledTimes(1);
  });
});

describe('LO: does it ever say nothing waits when something does', () => {
  it('the last card of a kept list is answered: the words in order', async () => {
    held = [draft('a')];
    qc.setQueryData(KEY, { drafts: held }, { updatedAt: Date.now() });
    const view = await open(['a']);
    const seen: string[] = [];
    const look = () => { const w = `${words(view).join('+') || '-'}${view.queryByTestId('pending-ai-drafts-loading') ? '+bars' : ''}`; if (seen[seen.length - 1] !== w) seen.push(w); };
    look();
    mockPatch.mockImplementation(async (path: string) => { await new Promise((r) => setTimeout(r, 30)); drop(idOf(path)); return { data: {} }; });
    mockQueue.mockImplementation(async () => { const now = queue(); await new Promise((r) => setTimeout(r, 30)); return now; });
    await fireEvent.press(button(view, 'approve', 'a'));
    for (let i = 0; i < 30; i += 1) { look(); await tick(5); }
    note(`last card: ${seen.join(' > ')}`);
    expect(seen[seen.length - 1]).toBe(EMPTY);
  });

  it('a plan change waits, the kept answer of the drafts is empty, a draft came in: what the page says on coming back', async () => {
    jest.replaceProperty(featureFlags, 'clientPathCopilot', true);
    jest.spyOn(copilotApi, 'pathChangeDrafts').mockResolvedValue([{ id: 'p1', clientId: 'client-3', reason: 'Slower week.', sentAt: '2026-12-22T09:00:00.000Z', change: { kind: 'set_calorie_target', target_id: 't1', from_kcal: 2100, to_kcal: 2250 } }]);
    const view = await render(page());
    await waitFor(() => expect(view.getByTestId('path-change-drafts')).toBeTruthy());
    await waitFor(() => expect(view.getByText('1 draft to review')).toBeTruthy());
    await front(view, false);
    held = [draft('new')];
    const n = mockQueue.mock.calls.length;
    await front(view, true);
    await tick(100);
    note(`plan change waiting, back on the page: drafts read again at once ${mockQueue.mock.calls.length > n}, headline ${view.queryByText('1 draft to review') ? '1 draft to review' : 'other'}, new card ${view.queryByTestId('ai-draft-approve-new') ? 'there' : 'not there'}, says nothing waits ${!!view.queryByText(EMPTY)}`);
    expect(view.queryByText(EMPTY)).toBeNull();
  });

  it('the empty page is left: what stands there while it slides away', async () => {
    const view = await render(page());
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    await front(view, false);
    note(`left while empty: ${JSON.stringify(words(view))} bars ${!!view.queryByTestId('pending-ai-drafts-loading')}`);
  });
});

describe('LO: the app\'s own store of requests, and sign-out', () => {
  it('with the app\'s own client: goes, says, and nothing of one coach on the page of the next', async () => {
    qc = queryClient;
    qc.setDefaultOptions({ ...qc.getDefaultOptions(), queries: { ...qc.getDefaultOptions().queries, retryDelay: 1 } });
    held = [draft('a'), draft('b', 2), draft('c', 3)];
    const view = await open(['a', 'b', 'c']);
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-a')).toBeNull());
    mockPatch.mockRejectedValueOnce(LOST);
    await tap(view, 'approve', 'b');
    await waitFor(() => expect(line(view, 'b')).toBe(NO_ANSWER));
    const slow = later<unknown>();
    mockPatch.mockReturnValueOnce(slow.p);
    await tap(view, 'approve', 'c');
    await clearUserCache();
    await act(async () => { useCoachStore.getState().reset(); await settleAndClearQueryCache(); });
    await view.unmount();
    await setUserCache({ ...mockUser, id: 'coach-2' });
    const next = await open(['b', 'c']);
    expect(next.queryByRole('alert')).toBeNull();
    expect(next.queryByText('Approving')).toBeNull();
    await act(async () => { slow.no(LOST); });
    await tick(50);
    expect(next.queryByRole('alert')).toBeNull();
    expect(cards(next)).toBe(2);
    await next.unmount();
  });

  it('nobody signed in: the client list is not read, and no page is left loading; signed in again it is', async () => {
    await clearUserCache();
    await useCoachStore.getState().loadClients('coach-1');
    expect(mockGetClients).not.toHaveBeenCalled();
    expect(useCoachStore.getState()).toMatchObject({ isLoading: false, loadError: null, clients: [] });
    await setUserCache({ ...mockUser, id: 'coach-2' });
    await useCoachStore.getState().loadClients('coach-2');
    expect(useCoachStore.getState().clients).toHaveLength(45);
  });

  it('an archived client\'s draft, Home reads the active ones between: one read a visit', async () => {
    mockGetClients.mockImplementation(async (status: string) => ({ data: status === 'all' ? [client(1), client(70)] : [client(1)] }));
    held = [draft('a', 1), draft('x', 70)];
    const view = await open(['a', 'x']);
    await waitFor(() => expect(button(view, 'approve', 'x').props.accessibilityLabel).toContain('First70 Last70'));
    for (let i = 0; i < 2; i += 1) {
      await front(view, false);
      await act(async () => { await useCoachStore.getState().loadClients('coach-1', 'active', { silent: true }); });
      await front(view, true);
      await waitFor(() => expect(button(view, 'approve', 'x').props.accessibilityLabel).toContain('First70 Last70'));
      await readAgain(); await tick();
    }
    note(`client list reads, one visit and two returns: ${mockGetClients.mock.calls.filter((c) => c[0] === 'all').length} of the whole list`);
    expect(mockGetClients.mock.calls.filter((c) => c[0] === 'all').length).toBe(3);
  });
});
