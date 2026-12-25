/** LO-1274-r1: how long a card waits, by the clock; a throwaway file. */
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


describe('LO: the line goes dark right after the server took the answer', () => {
  it('the wait on "Approving", with the app\'s own times (30 s a request, one retry, a read each 30 s)', async () => {
    qc = new QueryClient({ defaultOptions: { queries: { retryDelay: (n) => Math.min(1000 * 2 ** n, 8000) } } });
    held = [draft('a'), draft('b', 2)];
    let dark = false;
    mockQueue.mockImplementation(() => new Promise((yes, no) => { if (dark) setTimeout(() => no(LOST), 30000); else { const now = queue(); setTimeout(() => yes(now), 300); } }));
    const view = await open(['a', 'b']);
    mockPatch.mockImplementation(async (path: string) => { drop(idOf(path)); dark = true; setTimeout(() => { dark = false; }, 40000); return { data: {} }; });
    await tap(view, 'approve', 'a');
    const t = Date.now();
    const seen = new Set<string>();
    while (view.queryByTestId('ai-draft-approve-a') && Date.now() - t < 150000) {
      seen.add([view.queryByText('Approving') ? 'Approving' : 'Approve', view.queryByRole('alert') ? 'a line' : 'no line', isOff(view, 'reject', 'a') ? 'both off' : 'ready'].join(', '));
      await tick(500);
    }
    note(`dark for 40 s right after a 200: the card stood for ${Math.round((Date.now() - t) / 1000)} s and said: ${[...seen].join(' | ')}`);
    expect(view.queryByTestId('ai-draft-approve-a')).toBeNull();
  }, 170000);
});
