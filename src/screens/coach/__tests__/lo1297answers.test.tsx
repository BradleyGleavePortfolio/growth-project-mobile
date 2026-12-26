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


const listeners = new Set<(state: AppStateStatus) => void>();
const comesBack = () => act(async () => { [...listeners].forEach((heard) => heard('active')); });
const said = jest.mocked(AccessibilityInfo.announceForAccessibility);
const cards = (view: View) => ['a', 'b', 'c'].filter((id) => view.queryByTestId(`ai-draft-approve-${id}`));
describe('LO round 1', () => {
  beforeEach(() => {
    said.mockClear(); listeners.clear();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, heard) => { listeners.add(heard); return { remove: () => { listeners.delete(heard); } } as ReturnType<typeof AppState.addEventListener>; });
  });

  it('called away while Approve is on its way: the read of the return, begun before the answer, never brings the card back', async () => {
    held = [draft('a'), draft('b', 2)];
    const view = await open(['a', 'b']);
    const [answer, old] = [later<unknown>(), later<unknown>()];
    const before = queue();
    mockPatch.mockReturnValueOnce(answer.p);
    await tap(view, 'approve', 'a');
    mockQueue.mockReturnValueOnce(old.p);
    await comesBack();
    expect(cards(view)).toEqual(['a', 'b']);
    await act(async () => { drop('a'); answer.yes({ data: {} }); });
    await tick();
    expect(cards(view)).toEqual(['b']);
    await act(async () => { old.yes(before); });
    await tick();
    expect([cards(view), view.queryByRole('alert')]).toEqual([['b'], null]);
  });

  it('three cards answered one after the other before any list lands: all go, none comes back, and "No pending drafts" waits for the list', async () => {
    held = [draft('a'), draft('b', 2), draft('c', 3)];
    const view = await open(['a', 'b', 'c']);
    await front(view, false);
    const list = later<unknown>();
    mockQueue.mockImplementation(() => list.p);
    await front(view, true);
    for (const id of ['a', 'b', 'c']) await tap(view, id === 'b' ? 'reject' : 'approve', id);
    await tick();
    expect(cards(view)).toEqual([]);
    await act(async () => { list.yes(queue()); });
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('the last card is taken, and no list can be read after it, also when the app comes back: a way to try again, never a wheel without an end', async () => {
    held = [draft('a')];
    const view = await open(['a']);
    mockQueue.mockRejectedValue(LOST);
    await tap(view, 'approve', 'a');
    await tick(60);
    expect(cards(view)).toEqual([]);
    await comesBack();
    await tick(60);
    expect(view.queryByTestId('pending-ai-drafts-loading')).toBeNull();
    expect(view.getByTestId('pending-ai-drafts-error')).toBeTruthy();
    expect(view.queryByText(EMPTY)).toBeNull();
    mockQueue.mockImplementation(async () => queue());
    await comesBack();
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
  });

  it('VoiceOver: the line of a draft the server took and still lists is spoken once, and a good answer speaks nothing', async () => {
    held = [draft('a'), draft('b', 2)];
    const view = await open(['a', 'b']);
    await tap(view, 'reject', 'b');
    await tick();
    expect(said).not.toHaveBeenCalled();
    mockPatch.mockResolvedValue({ data: {} }); // taken, and still in the list
    await tap(view, 'approve', 'a');
    await waitFor(() => expect(line(view, 'a')).toBe(NOT_WORKED));
    await readAgain(); await comesBack(); await tick();
    expect(said.mock.calls).toEqual([[NOT_WORKED]]);
  });
});
