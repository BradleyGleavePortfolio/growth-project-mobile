/**
 * LS lens, round 1 of growth-project-mobile#1147 (Roman's drafts page). G cases hold what the change does right: every
 * card keeps its own client's name and sends its own draft. E cases are red today, on main as on the change: the empty
 * sentence is said while a draft waits (the rule of growth-project-mobile#1145). S1 is red on the change only.
 */
import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../../../theme/tokens').lightTokens, colorScheme: 'light' }),
}));
const mockUser: { id: string; role: string } = { id: 'coach-1', role: 'coach' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockPatch = jest.fn();
const mockGetClients = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { patch: (...a: unknown[]) => mockPatch(...a), post: jest.fn(), get: jest.fn() },
  coachApi: {
    getClients: (...a: unknown[]) => mockGetClients(...a),
    getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }),
    getClientCheckIns: async () => ({ data: [] }),
  },
}));
jest.mock('../../../ui/layout/Screen', () => ({
  ...jest.requireActual('../../../ui/layout/Screen'),
  useScreenInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
const mockNavigate = jest.fn();
const mockFocus = { on: true };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, canGoBack: () => false, goBack: jest.fn() }),
  useIsFocused: () => mockFocus.on,
}));
const mockListPending = jest.fn();
jest.mock('../../../api/coachAiExecutionApi', () => {
  const actual = jest.requireActual('../../../api/coachAiExecutionApi');
  return { ...actual, coachAiExecutionApi: { ...actual.coachAiExecutionApi, listPending: () => mockListPending() } };
});

import PendingAiDraftsScreen from '../PendingAiDraftsScreen';
import { featureFlags } from '../../../config/featureFlags';
import { COACH_AI_PENDING_DRAFTS_QUERY_KEY } from '../../../hooks/usePendingAiDrafts';
import { useCoachStore } from '../../../store/coachStore';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { useClosedClientsStore } from '../../../store/closedClientsStore';
import { copilotApi } from '../../../api/copilotApi';

const uuid = (n: number) => `${(0xa1b2c300 + n).toString(16)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (id: string, name: string | null, email: string | null = null, archived = false) => ({
  id, name, email, role: 'student', created_at: '2026-10-01T00:00:00.000Z', archived_at: archived ? '2026-12-01T00:00:00.000Z' : null,
});
const draft = (id: string, client: string | null, capability = 'draft.assign_workout') => ({
  id, capability, status: 'pending', subject_user_id: client, tenant_coach_id: 'coach-1', created_at: '2026-12-22T09:00:00.000Z',
  payload: { workoutPlanId: 'p', scheduledFor: '2026-12-24T09:00:00.000Z', notificationBody: 'Leg day.', body: 'Two left.', clientId: client },
});
const checkIn = (id: string, client: string) => ({
  id, capability: 'draft.coach_message', status: 'pending', subject_user_id: client, tenant_coach_id: 'coach-1', created_at: '2026-12-22T10:00:00.000Z',
  payload: { clientId: client, body: `Words for ${id}.` }, provenance: [{ source: 'check_in', ref: 'ci-1', date: '2026-12-21' }],
});
let qc: QueryClient;
const page = () => <QueryClientProvider client={qc}><PendingAiDraftsScreen /></QueryClientProvider>;
const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const later = () => { let done: (v: unknown) => void = () => undefined; const p = new Promise((r) => { done = r; }); return { p, done }; };

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.replaceProperty(featureFlags, 'clientPathCopilot', false);
  mockUser.id = 'coach-1';
  mockUser.role = 'coach';
  mockFocus.on = true;
  useCoachStore.getState().reset();
  useBlockedUsersStore.setState({ userId: 'coach-1', hydrated: true, blocked: [] });
  useClosedClientsStore.setState({ bySource: {} });
  mockGetClients.mockReset().mockResolvedValue({ data: [] });
  mockListPending.mockReset();
  mockPatch.mockReset().mockResolvedValue({ data: { id: 'w', status: 'approved' } });
});
afterEach(() => { qc.clear(); jest.restoreAllMocks(); });

const label = (view: Awaited<ReturnType<typeof render>>, id: string): string => String(view.getByTestId(`ai-draft-approve-${id}`).props.accessibilityLabel);

describe('LS round 1: every card names its own client and sends its own draft', () => {
  it('G1: 45 clients, the queue comes back in another order and shorter: every card keeps its own name and sends its own draft', async () => {
    const N = 45;
    const names = Array.from({ length: N }, (_, i) => `First${i % 9} Last${i}`);
    mockGetClients.mockResolvedValue({ data: names.map((n, i) => row(uuid(i), n)) });
    const all = names.map((_, i) => draft(`w${i}`, uuid(i)));
    mockListPending.mockResolvedValue({ drafts: all.slice(0, 8) });
    const view = await render(page());
    await waitFor(() => expect(label(view, 'w0')).toBe('Approve Workout suggestion for First0 Last0'));
    const check = (ids: number[]) => ids.forEach((i) => {
      expect(label(view, `w${i}`)).toBe(`Approve Workout suggestion for ${names[i]}`);
      expect(view.getByText(`For ${names[i]}`)).toBeTruthy();
    });
    check([0, 1, 2, 3, 4, 5, 6, 7]);
    mockListPending.mockResolvedValue({ drafts: [7, 3, 44, 5, 1].map((i) => all[i]) });
    await act(async () => { await qc.invalidateQueries({ queryKey: COACH_AI_PENDING_DRAFTS_QUERY_KEY }); });
    await waitFor(() => expect(view.getByTestId('ai-draft-approve-w44')).toBeTruthy());
    check([7, 3, 44, 5, 1]);
    await fireEvent.press(view.getByTestId('ai-draft-approve-w44'));
    await waitFor(() => expect(mockPatch).toHaveBeenCalledWith('/ai/gateway/drafts/w44', { decision: 'approved' }));
    expect(mockPatch).toHaveBeenCalledTimes(1);
  });

  it('G2: a client leaves in the middle (roster read again without them): their card says "Client", the others keep their names', async () => {
    mockGetClients.mockResolvedValue({ data: [row(uuid(1), 'Ana Lopez'), row(uuid(2), 'Ben Ito')] });
    mockListPending.mockResolvedValue({ drafts: [draft('a', uuid(1)), draft('b', uuid(2))] });
    const view = await render(page());
    await waitFor(() => expect(label(view, 'a')).toContain('Ana Lopez'));
    mockGetClients.mockResolvedValue({ data: [row(uuid(2), 'Ben Ito')] });
    await act(async () => { await useCoachStore.getState().loadClients('coach-1', 'active', { silent: true }); });
    await waitFor(() => expect(label(view, 'a')).toBe('Approve Workout suggestion for Client'));
    expect(label(view, 'b')).toBe('Approve Workout suggestion for Ben Ito');
  });

  it('G3: an older roster answer lands after a newer one: no card ever takes another name', async () => {
    const slow = later();
    const seen = new Set<string>();
    mockGetClients.mockReturnValueOnce(slow.p);
    mockListPending.mockResolvedValue({ drafts: [draft('a', uuid(1)), draft('b', uuid(2))] });
    const view = await render(page());
    await waitFor(() => expect(mockGetClients).toHaveBeenCalledTimes(1));
    mockGetClients.mockResolvedValue({ data: [row(uuid(2), 'Ben Ito'), row(uuid(1), 'Ana Lopez')] });
    await act(async () => { await useCoachStore.getState().loadClients('coach-1', 'all', { silent: true }); });
    await waitFor(() => expect(label(view, 'a')).toContain('Ana Lopez'));
    seen.add(label(view, 'a'));
    await act(async () => { slow.done({ data: [row(uuid(2), 'Ben Ito')] }); });
    seen.add(label(view, 'a'));
    await waitFor(() => expect(label(view, 'a')).toContain('Ana Lopez'));
    expect([...seen].filter((s) => /Ben/.test(s))).toEqual([]);
    expect(label(view, 'b')).toContain('Ben Ito');
  });

  it('G4: quick taps on one card and then on another: nothing goes out for a card but its own draft', async () => {
    mockGetClients.mockResolvedValue({ data: [row(uuid(1), 'Ana Lopez'), row(uuid(2), 'Ben Ito')] });
    mockListPending.mockResolvedValue({ drafts: [draft('a', uuid(1)), draft('b', uuid(2))] });
    const hold = later();
    mockPatch.mockReturnValue(hold.p);
    const view = await render(page());
    await waitFor(() => expect(label(view, 'a')).toContain('Ana Lopez'));
    await fireEvent.press(view.getByTestId('ai-draft-approve-a'));
    await fireEvent.press(view.getByTestId('ai-draft-approve-a'));
    await fireEvent.press(view.getByTestId('ai-draft-approve-b'));
    expect(new Set(mockPatch.mock.calls.map((c) => c[0]))).toEqual(new Set(['/ai/gateway/drafts/a']));
    await act(async () => { hold.done({ data: {} }); });
  });

  it('G5: the reply sheet stays on its own client while the queue and the roster are read again, and Send goes to that draft', async () => {
    mockGetClients.mockResolvedValue({ data: [row(uuid(1), 'Ana Lopez'), row(uuid(2), 'Ben Ito')] });
    mockListPending.mockResolvedValue({ drafts: [checkIn('a', uuid(1)), checkIn('b', uuid(2))] });
    const view = await render(page());
    await waitFor(() => expect(view.getByText('Ana Lopez')).toBeTruthy());
    await fireEvent.press(within(view.getByTestId('checkin-draft-card-a')).getByLabelText('Review draft'));
    expect(await view.findByText("Roman's draft for Ana")).toBeTruthy();
    mockListPending.mockResolvedValue({ drafts: [checkIn('b', uuid(2))] });
    await act(async () => { await qc.invalidateQueries({ queryKey: COACH_AI_PENDING_DRAFTS_QUERY_KEY }); });
    mockGetClients.mockResolvedValue({ data: [row(uuid(2), 'Ben Ito')] });
    await act(async () => { await useCoachStore.getState().loadClients('coach-1', 'active', { silent: true }); });
    expect(view.queryByText("Roman's draft for Ben")).toBeNull();
    expect(view.getByTestId('checkin-draft-text').props.children).toBe('Words for a.');
  });
});

describe('LS round 1: the empty sentence on a page that stays mounted under its tab', () => {
  const EMPTY = 'No pending drafts';
  it('E1: opened empty, a draft arrives, another tab and back: it is read again at once', async () => {
    mockListPending.mockResolvedValue({ drafts: [] });
    const view = await render(page());
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    mockFocus.on = false;
    await view.rerender(page());
    const n = mockListPending.mock.calls.length;
    mockGetClients.mockResolvedValue({ data: [row(uuid(1), 'Ana Lopez')] });
    mockListPending.mockResolvedValue({ drafts: [draft('a', uuid(1))] });
    mockFocus.on = true;
    await view.rerender(page());
    await tick(60);
    expect(mockListPending.mock.calls.length).toBeGreaterThan(n);
    expect(view.queryByText(EMPTY)).toBeNull();
  });

  it('E2: back on the page while that read runs, it does not say "No pending drafts"', async () => {
    mockListPending.mockResolvedValue({ drafts: [] });
    const view = await render(page());
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    mockFocus.on = false;
    await view.rerender(page());
    await act(async () => { await qc.invalidateQueries({ queryKey: COACH_AI_PENDING_DRAFTS_QUERY_KEY }); }); // two minutes later, or after a new draft
    mockListPending.mockReturnValue(later().p);
    const n = mockListPending.mock.calls.length;
    mockFocus.on = true;
    await view.rerender(page());
    await tick();
    expect(mockListPending.mock.calls.length).toBe(n + 1);
    expect(view.queryByText(EMPTY)).toBeNull();
  });

  it('E3: a client\'s plan change arrives while the coach is on another tab: back on the page, it does not say "No pending drafts" while the read runs', async () => {
    jest.replaceProperty(featureFlags, 'clientPathCopilot', true);
    const read = jest.spyOn(copilotApi, 'pathChangeDrafts').mockResolvedValue([]);
    mockListPending.mockResolvedValue({ drafts: [] });
    const view = await render(page());
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    mockFocus.on = false;
    await view.rerender(page());
    const n = read.mock.calls.length;
    read.mockReturnValue(later().p as never);
    mockFocus.on = true;
    await view.rerender(page());
    await tick();
    expect(read.mock.calls.length).toBe(n + 1);
    expect(view.queryByText(EMPTY)).toBeNull();
  });
});

describe('LS round 1: another coach on the same phone', () => {
  it('S1: the phone signs out with this page in view: the emptied list starts no read that lands with the next coach', async () => {
    mockGetClients.mockResolvedValue({ data: [row(uuid(1), 'Ana Lopez')] });
    mockListPending.mockResolvedValue({ drafts: [draft('a', uuid(1))] });
    const view = await render(page());
    await waitFor(() => expect(label(view, 'a')).toContain('Ana Lopez'));
    await tick();
    const late = later();
    mockGetClients.mockReturnValue(late.p);
    await act(async () => { useCoachStore.getState().reset(); });
    await view.unmount(); // 'logout': the coach pages go, the next coach signs in
    await act(async () => { late.done({ data: [row(uuid(1), 'Ana Lopez')] }); });
    expect(useCoachStore.getState().clients).toEqual([]);
  });
});
