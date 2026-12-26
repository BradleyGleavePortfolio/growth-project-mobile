/**
 * DRAFTS-ANSWERS-M: Approve and Reject on Roman's drafts page say what became of them, on the card they were tapped on,
 * and "No pending drafts" is said only after the page has looked.
 * The real page, hook, queue read, api file and roster store. Made up are services/api (the server's own answers, in the
 * shape its error filter gives them: message, error, code), who is signed in, and which tab is in front.
 */
import React from 'react';
import { AccessibilityInfo, AppState, Platform, StyleSheet, type AppStateStatus } from 'react-native';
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
import { COACH_AI_PENDING_DRAFTS_QUERY_KEY as KEY } from '../../../hooks/usePendingAiDrafts';
import { useCoachStore } from '../../../store/coachStore';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { useClosedClientsStore } from '../../../store/closedClientsStore';
import { copilotApi } from '../../../api/copilotApi';
import { clearUserCache, setUserCache } from '../../../lib/userCache';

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

describe('what the server answers is said on the card, for each kind of draft', () => {
  it.each<[string, unknown, string, string]>([
    ['no answer', LOST, NO_ANSWER, NO_ANSWER],
    ['403, not allowed', refused(403, 'Draft is outside your tenant'), FOR_GOOD, NOT_WORKED],
    ['400', refused(400, 'This draft cannot be edited.', 'BadRequest', 'PAYLOAD_EDIT_UNSUPPORTED'), FOR_GOOD, NOT_WORKED],
    ['409, the workout changed', refused(409, 'This workout changed on another screen. Reload it and ask again.', 'Conflict', 'REVISION_STALE'), FOR_GOOD, NOT_WORKED],
    ['422', refused(422, 'Too many sets.', 'UnprocessableEntity', 'SELECTION_OVER_LIMITS'), FOR_GOOD, NOT_WORKED],
    ['429', refused(429, 'Too many requests', 'ThrottlerException'), NOT_WORKED, NOT_WORKED],
    ['500, it could not be carried out', refused(500, 'Internal Server Error Exception', 'AI_MATERIALISATION_FAILED'), NOT_WORKED, NOT_WORKED],
  ])('%s: the card stays and says it, and its buttons are ready', async (_name, answer, onApprove, onReject) => {
    for (const [decision, words] of [['approve', onApprove], ['reject', onReject]] as const) {
      held = KINDS.map((k, i) => draft(`${decision}${i}`, i + 1, k));
      mockPatch.mockRejectedValue(answer);
      const ids = held.map((d) => d.id);
      const view = await open(ids);
      for (const id of ids) await tap(view, decision, id);
      await waitFor(() => ids.forEach((id) => expect(line(view, id)).toBe(words)));
      for (const id of ids) {
        const said = view.getByTestId(`ai-draft-failed-${id}`);
        expect([said.props.accessibilityLiveRegion, said.props.accessibilityRole]).toEqual(['polite', 'alert']);
        expect([isOff(view, 'approve', id), isOff(view, 'reject', id)]).toEqual([false, false]);
      }
      await view.unmount();
      qc.clear();
    }
  });

  it.each<[string, unknown]>([
    ['403, approved before', refused(403, 'Draft already approved')],
    ['403, rejected before', refused(403, 'Draft already rejected')],
    ['409, decided in the same moment', refused(409, 'Conflict Exception', 'AI_DRAFT_ALREADY_DECIDED')],
    ['409, another approver is at it', refused(409, 'Conflict Exception', 'AI_DRAFT_RACE_IN_FLIGHT')],
    ['404', refused(404, 'AI draft not found', 'NotFound')],
  ])('%s: the card goes and nothing is said; should it still stand, it says so', async (_name, answer) => {
    held = [draft('gone'), draft('stands', 2, KINDS[1]), draft('no', 3, KINDS[2])];
    mockPatch.mockImplementation(async (path: string) => { if (idOf(path) !== 'stands') drop(idOf(path)); throw answer; });
    const view = await open(['gone', 'stands', 'no']);
    await tap(view, 'approve', 'gone');
    await tap(view, 'reject', 'no');
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-gone') ?? view.queryByTestId('ai-draft-approve-no')).toBeNull());
    expect(view.queryByRole('alert')).toBeNull();
    held = [draft('late'), ...held.filter((d) => d.id === 'stands')];
    await readAgain();
    await waitFor(() => expect(button(view, 'approve', 'late')).toBeTruthy());
    const list = later<unknown>();
    mockQueue.mockReturnValueOnce(list.p);
    await tap(view, 'approve', 'late');
    expect(within(button(view, 'approve', 'late')).getByText('Approving')).toBeTruthy(); // the list is still on its way
    expect(view.queryByRole('alert')).toBeNull();
    await act(async () => { list.yes(queue()); });
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-late')).toBeNull());
    await tap(view, 'approve', 'stands');
    await waitFor(() => expect(line(view, 'stands')).toBe(NOT_WORKED));
    expect(isOff(view, 'approve', 'stands')).toBe(false);
    await act(async () => { await qc.invalidateQueries({ queryKey: KEY }); });
    expect(line(view, 'stands')).toBe(NOT_WORKED);
  });
});

describe('one card at a time', () => {
  it.each<[Decision, Decision, string, string]>([['approve', 'reject', 'Approving', 'Reject'], ['reject', 'approve', 'Rejecting', 'Approve']])(
    '%s: its two buttons are off until the card goes, the tapped one says so, and the next card is ready', async (decision, other, busy, still) => {
      held = [draft('a'), draft('b', 2)];
      const answer = later<unknown>();
      mockPatch.mockReturnValueOnce(answer.p);
      const view = await open(['a', 'b']);
      await waitFor(() => expect(button(view, decision, 'a').props.accessibilityLabel).toContain('First1 Last1'));
      const label = button(view, decision, 'a').props.accessibilityLabel;
      await tap(view, decision, 'a');
      const answered = () => {
        expect(within(button(view, decision, 'a')).getByText(busy)).toBeTruthy();
        const first = within(button(view, decision, 'a')).getByText(decision === 'approve' ? 'Approve' : 'Reject'); // keeps its room, unseen
        expect(StyleSheet.flatten(first.props.style).opacity).toBe(0);
        expect(StyleSheet.flatten(button(view, other, 'a').props.style).opacity).toBe(0.5);
        expect(within(button(view, other, 'a')).getByText(still)).toBeTruthy();
        expect([isOff(view, 'approve', 'a'), isOff(view, 'reject', 'a')]).toEqual([true, true]);
      };
      answered();
      expect(button(view, decision, 'a').props.accessibilityLabel).toBe(label);
      expect([isOff(view, 'approve', 'b'), isOff(view, 'reject', 'b')]).toEqual([false, false]);
      const list = later<unknown>();
      mockQueue.mockReturnValueOnce(list.p);
      await act(async () => { drop('a'); answer.yes({ data: {} }); });
      await tick();
      const gone = () => {
        expect(view.queryByTestId('ai-draft-approve-a')).toBeNull(); // the server took it: the card leaves at once, the list is still on its way
        expect(view.getByText('1 draft to review')).toBeTruthy();
        expect(view.queryByRole('alert')).toBeNull();
        expect([isOff(view, 'approve', 'b'), isOff(view, 'reject', 'b')]).toEqual([false, false]);
      };
      gone();
      await act(async () => { list.yes(queue()); });
      await tick();
      gone();
    });

  it('the first card fails while the second goes through', async () => {
    held = [draft('a'), draft('b', 2, KINDS[1])];
    const slow = later<unknown>();
    mockPatch.mockReturnValueOnce(slow.p);
    const view = await open(['a', 'b']);
    await tap(view, 'approve', 'a');
    await tap(view, 'approve', 'b');
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-b')).toBeNull());
    expect(isOff(view, 'approve', 'a')).toBe(true);
    await act(async () => { slow.no(LOST); });
    await waitFor(() => expect(line(view, 'a')).toBe(NO_ANSWER));
    expect(mockPatch.mock.calls.map((c) => idOf(c[0]))).toEqual(['a', 'b']);
  });

  it('a lost answer, tapped again: the line goes with the tap, "Draft already approved" takes the card away, and nothing is said', async () => {
    held = [draft('a')];
    const again = later<unknown>();
    mockPatch.mockRejectedValueOnce(LOST).mockReturnValueOnce(again.p);
    const view = await open(['a']);
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(line(view, 'a')).toBe(NO_ANSWER));
    await tap(view, 'approve', 'a');
    expect(view.queryByRole('alert')).toBeNull();
    await act(async () => { drop('a'); again.no(refused(403, 'Draft already approved')); });
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('a failure stays over the 30 second read and a pull, and goes with the card when its client is blocked', async () => {
    held = [draft('a', 1, KINDS[2]), draft('b', 2)];
    mockPatch.mockRejectedValue(refused(500, 'Internal Server Error Exception', 'AI_MATERIALISATION_FAILED'));
    const view = await open(['a', 'b']);
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(line(view, 'a')).toBe(NOT_WORKED));
    await readAgain();
    await act(async () => { refresher(view).onRefresh(); });
    await tick();
    expect(line(view, 'a')).toBe(NOT_WORKED);
    const blocked = (ids: string[]) => act(async () => { useBlockedUsersStore.setState({ blocked: ids.map((id) => ({ id })) as never }); });
    await blocked(['client-1']);
    expect(view.queryByTestId('ai-draft-approve-a')).toBeNull();
    expect(view.queryByRole('alert')).toBeNull();
    await blocked([]);
    expect(isOff(view, 'approve', 'a')).toBe(false);
    expect(line(view, 'a')).toBeNull(); // a card that comes back is a new card
  });

  it('the page is left while an answer runs and opened again: the card still says so, and then what became of it', async () => {
    held = [draft('a'), draft('b', 2)];
    const slow = later<unknown>();
    mockPatch.mockReturnValueOnce(slow.p);
    const first = await open(['a', 'b']);
    await tap(first, 'approve', 'a');
    await first.unmount();
    const view = await open(['a', 'b']);
    expect(within(button(view, 'approve', 'a')).getByText('Approving')).toBeTruthy();
    await tap(view, 'approve', 'a');
    expect(mockPatch).toHaveBeenCalledTimes(1);
    await act(async () => { slow.no(LOST); });
    await waitFor(() => expect(line(view, 'a')).toBe(NO_ANSWER));
  });

  it('another tab while an answer runs: a list asked for before the answer never says that the draft did not go', async () => {
    held = [draft('a'), draft('b', 2)];
    const [slow, old] = [later<unknown>(), later<unknown>()];
    mockPatch.mockReturnValueOnce(slow.p);
    const view = await open(['a', 'b']);
    await tap(view, 'approve', 'a');
    mockQueue.mockReturnValueOnce(old.p);
    await act(async () => { void qc.refetchQueries({ queryKey: KEY }); });
    const before = queue();
    await front(view, false);
    await act(async () => { drop('a'); slow.yes({ data: {} }); });
    await act(async () => { old.yes(before); });
    await front(view, true);
    expect(view.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-a')).toBeNull());
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('answered well while a list read that began before runs, and every read after it fails: the card is gone and stays gone, also when the page is opened again', async () => {
    held = [draft('a'), draft('b', 2)];
    const [first, slow, old, before] = [await open(['a', 'b']), later<unknown>(), later<unknown>(), queue()];
    mockPatch.mockReturnValueOnce(slow.p);
    await tap(first, 'approve', 'a');
    mockQueue.mockReturnValueOnce(old.p).mockRejectedValue(LOST);
    await act(async () => { void qc.refetchQueries({ queryKey: KEY }); });
    await act(async () => { drop('a'); slow.yes({ data: {} }); });
    await act(async () => { old.yes(before); });
    await tick(60);
    const left = (view: View) => ['a', 'b'].filter((id) => view.queryByTestId(`ai-draft-approve-${id}`));
    expect(left(first)).toEqual(['b']);
    await first.unmount();
    const view = await open(['b']);
    expect([left(view), view.queryByRole('alert')]).toEqual([['b'], null]);
  });

  it('answered well, and the next list still holds the draft: the card comes back and says so', async () => {
    held = [draft('a'), draft('b', 2)];
    mockPatch.mockResolvedValue({ data: {} }); // the server keeps it
    const view = await open(['a', 'b']);
    const list = later<unknown>();
    mockQueue.mockReturnValueOnce(list.p);
    await tap(view, 'approve', 'a');
    expect(view.queryByTestId('ai-draft-approve-a')).toBeNull();
    await act(async () => { list.yes(queue()); });
    await waitFor(() => expect(line(view, 'a')).toBe(NOT_WORKED));
  });

  it('the only card is answered well before any list was read since the page came to the front: "No pending drafts" waits for the list', async () => {
    held = [draft('a')];
    const view = await open(['a']);
    await front(view, false);
    await act(async () => { await qc.invalidateQueries({ queryKey: KEY }); });
    const [read, list] = [later<unknown>(), later<unknown>()];
    mockQueue.mockReturnValueOnce(read.p).mockReturnValueOnce(list.p);
    await front(view, true);
    await tap(view, 'approve', 'a');
    expect(view.queryByTestId('ai-draft-approve-a')).toBeNull();
    expect(view.queryByText(EMPTY)).toBeNull();
    expect(view.getByTestId('pending-ai-drafts-loading')).toBeTruthy();
    await act(async () => { list.yes(queue()); });
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('decided before, and the read after it fails: the card stays on "Approving" until the list says it is gone', async () => {
    held = [draft('a'), draft('b', 2)];
    mockPatch.mockRejectedValue(refused(403, 'Draft already approved'));
    const view = await open(['a', 'b']);
    mockQueue.mockRejectedValueOnce(LOST).mockRejectedValueOnce(LOST); // the queue read tries twice
    await tap(view, 'approve', 'a');
    await tick(60);
    await act(async () => { // neither the app's own note in the list nor another read is the list's answer
      qc.setQueryData(KEY, (old: { drafts: unknown[] }) => ({ ...old, drafts: [...old.drafts] }));
      await qc.fetchQuery({ queryKey: ['another'], queryFn: async () => 1 });
    });
    await tick();
    expect(within(button(view, 'approve', 'a')).getByText('Approving')).toBeTruthy();
    expect(view.queryByRole('alert')).toBeNull();
    drop('a');
    await readAgain();
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-a')).toBeNull());
  });

  it('three taps: the last answer is the one that counts', async () => {
    held = [draft('a')];
    mockPatch.mockRejectedValueOnce(LOST).mockRejectedValueOnce(refused(409, 'Conflict Exception', 'AI_DRAFT_RACE_IN_FLIGHT')).mockRejectedValueOnce(refused(422, 'Too many sets.'));
    const view = await open(['a']);
    for (const words of [NO_ANSWER, NOT_WORKED, FOR_GOOD]) {
      await tap(view, 'approve', 'a');
      await waitFor(() => expect(line(view, 'a')).toBe(words));
    }
    await tap(view, 'reject', 'a');
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('ten cards as fast as a thumb can, twice and on both buttons: each goes out once, and all go', async () => {
    held = Array.from({ length: 40 }, (_, i) => draft(`d${i}`, i + 1, KINDS[i % 3]));
    const view = await open(['d0', 'd9']);
    await act(async () => {
      for (let i = 0; i < 10; i += 1) {
        for (const d of ['approve', 'reject', 'approve'] as const) button(view, d, `d${i}`).props.onClick?.({ stopPropagation: () => undefined });
      }
    });
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-d9')).toBeNull());
    expect(mockPatch.mock.calls.map((c) => [idOf(c[0]), c[1].decision])).toEqual(Array.from({ length: 10 }, (_, i) => [`d${i}`, 'approved']));
    expect(view.getByText('30 drafts to review')).toBeTruthy();
    expect(view.queryByRole('alert')).toBeNull();
  });
});

describe('an iPhone speaks the line of a failed answer', () => {
  const said = jest.mocked(AccessibilityInfo.announceForAccessibility); // the setup of react-native has it made up
  beforeEach(() => { said.mockClear(); });

  it('once for each failure, and only with the page in front', async () => {
    held = [draft('a'), draft('b', 2)];
    mockPatch.mockRejectedValue(LOST);
    const view = await open(['a', 'b']);
    expect(said).not.toHaveBeenCalled();
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(said.mock.calls).toEqual([[NO_ANSWER]]));
    await readAgain();
    await front(view, false);
    await front(view, true);
    expect(said).toHaveBeenCalledTimes(1);
    const [again, slow] = [later<unknown>(), later<unknown>()];
    mockPatch.mockReturnValueOnce(again.p);
    await tap(view, 'approve', 'a');
    await act(async () => { again.no(LOST); }); // the same words again: a new failure
    await waitFor(() => expect(said).toHaveBeenCalledTimes(2));
    mockPatch.mockReturnValueOnce(slow.p);
    await tap(view, 'reject', 'b');
    await front(view, false);
    await act(async () => { slow.no(refused(500, 'Internal Server Error Exception')); });
    await waitFor(() => expect(line(view, 'b')).toBe(NOT_WORKED));
    expect(said).toHaveBeenCalledTimes(2);
    await front(view, true);
    expect(said.mock.calls[2]).toEqual([NOT_WORKED]);
  });

  it('Android reads the live line itself', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    held = [draft('a')];
    mockPatch.mockRejectedValue(LOST);
    const view = await open(['a']);
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(line(view, 'a')).toBe(NO_ANSWER));
    expect(said).not.toHaveBeenCalled();
  });
});

describe('the app comes back to the front with this page open', () => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  const comesBack = () => act(async () => { [...listeners].forEach((heard) => heard('active')); });
  beforeEach(() => {
    listeners.clear();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, heard) => {
      listeners.add(heard);
      return { remove: () => { listeners.delete(heard); } } as ReturnType<typeof AppState.addEventListener>;
    });
  });

  it('an empty page looks anew: one read at once, and "No pending drafts" only when it has ended', async () => {
    const view = await render(page());
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    const n = mockQueue.mock.calls.length;
    const read = later<unknown>();
    mockQueue.mockReturnValueOnce(read.p);
    await comesBack();
    await tick();
    expect(mockQueue).toHaveBeenCalledTimes(n + 1);
    expect(view.queryByText(EMPTY)).toBeNull();
    expect(view.getByTestId('pending-ai-drafts-loading')).toBeTruthy();
    held = [draft('a')];
    await act(async () => { read.yes(queue()); });
    await waitFor(() => expect(view.getByTestId('ai-draft-approve-a')).toBeTruthy());
  });

  it('a page with cards reads both lists at once, and its cards stay in sight meanwhile', async () => {
    jest.replaceProperty(featureFlags, 'clientPathCopilot', true);
    const path = jest.spyOn(copilotApi, 'pathChangeDrafts').mockResolvedValue([]);
    held = [draft('a')];
    const view = await open(['a']);
    await tick();
    const [n, m, read] = [mockQueue.mock.calls.length, path.mock.calls.length, later<unknown>()];
    mockQueue.mockReturnValueOnce(read.p);
    await comesBack();
    await tick();
    expect([mockQueue.mock.calls.length, path.mock.calls.length]).toEqual([n + 1, m + 1]);
    expect(view.getByTestId('ai-draft-approve-a')).toBeTruthy();
    held = [draft('late', 2), draft('a')];
    await act(async () => { read.yes(queue()); });
    await waitFor(() => expect(view.getByTestId('ai-draft-approve-late')).toBeTruthy());
  });
});

describe('"No pending drafts" only after a look', () => {
  const empty = async () => { const view = await render(page()); await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy()); return view; };
  const looking = (view: View) => { expect(view.queryByText(EMPTY)).toBeNull(); expect(view.getByTestId('pending-ai-drafts-loading')).toBeTruthy(); };

  it('E1: opened empty, a draft arrives, another tab and back: it is read at once', async () => {
    const view = await empty();
    await front(view, false);
    const read = later<unknown>();
    mockQueue.mockReturnValueOnce(read.p);
    await front(view, true);
    await tick();
    looking(view);
    held = [draft('a')];
    await act(async () => { read.yes(queue()); });
    await waitFor(() => expect(view.getByTestId('ai-draft-approve-a')).toBeTruthy());
  });

  it('E2: an old answer that is read again anyway: one read, and the quiet loading state until it answers', async () => {
    const view = await empty();
    await front(view, false);
    await act(async () => { await qc.invalidateQueries({ queryKey: KEY }); });
    const n = mockQueue.mock.calls.length;
    const read = later<unknown>();
    mockQueue.mockReturnValueOnce(read.p);
    await front(view, true);
    await tick();
    expect(mockQueue).toHaveBeenCalledTimes(n + 1);
    looking(view);
    await act(async () => { read.yes(queue()); });
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('E3: a client\'s plan change is on its way: nothing is said before that read has answered too', async () => {
    jest.replaceProperty(featureFlags, 'clientPathCopilot', true);
    const read = jest.spyOn(copilotApi, 'pathChangeDrafts').mockResolvedValue([]);
    const view = await empty();
    await front(view, false);
    const [n, slow] = [read.mock.calls.length, later<never[]>()];
    read.mockReturnValue(slow.p);
    await front(view, true);
    await tick();
    expect(read).toHaveBeenCalledTimes(n + 1);
    looking(view);
    await act(async () => { slow.yes([]); });
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('the look at the drafts fails while the plan changes are still on their way: it says so at once', async () => {
    jest.replaceProperty(featureFlags, 'clientPathCopilot', true);
    jest.spyOn(copilotApi, 'pathChangeDrafts').mockReturnValue(later<never[]>().p);
    mockQueue.mockRejectedValue(LOST);
    const view = await render(page());
    await waitFor(() => expect(view.getByTestId('pending-ai-drafts-error-retry')).toBeTruthy());
  });

  it('the look at the plan changes fails: that is said, not that nothing waits', async () => {
    jest.replaceProperty(featureFlags, 'clientPathCopilot', true);
    const read = jest.spyOn(copilotApi, 'pathChangeDrafts').mockResolvedValue([]);
    const view = await empty();
    await front(view, false);
    read.mockRejectedValueOnce(LOST);
    await front(view, true);
    await waitFor(() => expect(view.getByTestId('pending-ai-drafts-error-retry')).toBeTruthy());
    expect(view.queryByText(EMPTY)).toBeNull();
    await fireEvent.press(view.getByTestId('pending-ai-drafts-error-retry'));
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('a look that fails says so and offers Try again; the look after it answers', async () => {
    const view = await empty();
    await front(view, false);
    mockQueue.mockRejectedValueOnce(LOST).mockRejectedValueOnce(LOST); // the queue read tries twice
    await front(view, true);
    await waitFor(() => expect(view.getByText('Pending AI drafts could not load. Check your connection, then try again.')).toBeTruthy());
    expect(view.queryByText(EMPTY)).toBeNull();
    await front(view, false);
    const read = later<unknown>();
    mockQueue.mockReturnValueOnce(read.p);
    await front(view, true); // and the next time the page comes to the front it looks again, with no old failure in sight
    await tick();
    looking(view);
    mockQueue.mockRejectedValueOnce(LOST);
    await act(async () => { read.no(LOST); });
    await fireEvent.press(await view.findByTestId('pending-ai-drafts-error-retry'));
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('the 30 second read behind an empty page changes nothing; a pull shows its own spinner', async () => {
    const view = await empty();
    const read = later<unknown>();
    mockQueue.mockReturnValueOnce(read.p);
    await act(async () => { void qc.refetchQueries({ queryKey: KEY }); });
    await tick();
    expect(view.getByText(EMPTY)).toBeTruthy();
    expect(refresher(view).refreshing).toBe(false);
    await act(async () => { read.yes(queue()); });
    const pull = later<unknown>();
    mockQueue.mockReturnValueOnce(pull.p);
    await act(async () => { refresher(view).onRefresh(); });
    await tick();
    expect(refresher(view).refreshing).toBe(true);
    await act(async () => { pull.yes(queue()); });
    await waitFor(() => expect(refresher(view).refreshing).toBe(false));
  });

  it('a list with cards stays in sight while it is read again', async () => {
    held = [draft('a')];
    const view = await open(['a']);
    await front(view, false);
    await act(async () => { await qc.invalidateQueries({ queryKey: KEY }); });
    mockQueue.mockReturnValue(later().p);
    await front(view, true);
    await tick();
    expect(view.getByTestId('ai-draft-approve-a')).toBeTruthy();
    expect(view.queryByTestId('pending-ai-drafts-loading')).toBeNull();
  });
});

describe('names and the roster', () => {
  it('a client who never comes onto the list is asked for once, not with every read, until another unknown client comes', async () => {
    mockGetClients.mockResolvedValue({ data: [client(1)] });
    held = [draft('a', 1), draft('x', 70)];
    const view = await open(['a', 'x']);
    await waitFor(() => expect(button(view, 'approve', 'a').props.accessibilityLabel).toContain('First1 Last1'));
    for (let i = 0; i < 3; i += 1) { await readAgain(); await tick(); }
    expect(mockGetClients).toHaveBeenCalledTimes(1);
    held = [...held, draft('y', 71)];
    await readAgain();
    await waitFor(() => expect(mockGetClients).toHaveBeenCalledTimes(2));
    await readAgain();
    await tick();
    expect(mockGetClients).toHaveBeenCalledTimes(2);
  });

  it('a client found once and gone from the list again (another page read the active ones) is asked for again', async () => {
    held = [draft('a')];
    const view = await open(['a']);
    await waitFor(() => expect(button(view, 'approve', 'a').props.accessibilityLabel).toContain('First1 Last1'));
    await act(async () => { useCoachStore.setState({ clients: [] }); });
    await waitFor(() => expect(mockGetClients).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(button(view, 'approve', 'a').props.accessibilityLabel).toContain('First1 Last1'));
  });

  it('a read of the list that failed is made again with the next answer', async () => {
    mockGetClients.mockRejectedValueOnce(LOST);
    held = [draft('a')];
    const view = await open(['a']);
    await tick();
    await readAgain();
    await waitFor(() => expect(button(view, 'approve', 'a').props.accessibilityLabel).toContain('First1 Last1'));
    expect(mockGetClients).toHaveBeenCalledTimes(2);
  });

  it('a row this page does not draw has no client list read', async () => {
    mockGetClients.mockResolvedValue({ data: [] });
    held = [draft('m', 70, 'draft.coach_message')];
    const view = await render(page());
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    expect(mockGetClients).not.toHaveBeenCalled();
  });

  it('S1: signed out with this page in view: the emptied list starts no read that lands with the next coach', async () => {
    held = [draft('a')];
    const view = await open(['a']);
    await waitFor(() => expect(button(view, 'approve', 'a').props.accessibilityLabel).toContain('First1 Last1'));
    const [late, answer] = [later<unknown>(), later<unknown>()];
    mockGetClients.mockReturnValue(late.p);
    mockPatch.mockReturnValueOnce(answer.p);
    await tap(view, 'approve', 'a'); // and an answer is on its way
    await clearUserCache(); // the order of authActions.signOut: the saved person, the stores, the queries, 'logout'
    await act(async () => { useCoachStore.getState().reset(); });
    qc.clear();
    await view.unmount();
    await act(async () => { answer.no(LOST); });
    await setUserCache({ ...mockUser, id: 'coach-2' });
    await act(async () => { late.yes({ data: [client(1)] }); });
    expect(useCoachStore.getState().clients).toEqual([]);
    mockGetClients.mockResolvedValue({ data: [client(9)] });
    await act(async () => { await useCoachStore.getState().loadClients('coach-2', 'all', { silent: true }); });
    expect(useCoachStore.getState().clients.map((c) => c.id)).toEqual(['client-9']);
  });
});
