/**
 * COACH-DRAFTS-NAMES-M: a coach approves a workout, a meal plan or a message for a person, so every card on Roman's
 * drafts page names that person: the roster's full name on the card and in the spoken label of the card and of both
 * buttons, as the check-in card already does. A roster that was not read yet is read here. Until it answers, and for a
 * client it does not hold, the card says "Client"; a client with no saved name is "Client (their email)" (DECISION
 * 7947519213). No id, whole or cut, is drawn or spoken. VoiceOver: a View with `accessible` is one element on an
 * iPhone and hides what is inside it, so no parent of Approve and Reject carries it.
 * The real PendingAiDraftsScreen and the real coachStore; services/api and the drafts queue mocked at their edge.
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
import type { RosterClient } from '../../../utils/coach/clientRoster';

const A = 'c4a1b2c3-0000-4000-8000-000000000001';
const B = 'd5e6f7a8-0000-4000-8000-000000000002';
const LONE = 'e9f0a1b2-0000-4000-8000-000000000003';
/** A GET /coach/clients row. */
const row = (id: string, name: string | null, email: string | null = null, archived = false) => ({
  id, name, email, role: 'student', created_at: '2026-10-01T00:00:00.000Z', archived_at: archived ? '2026-12-01T00:00:00.000Z' : null,
});
/** The roster the phone already holds (an earlier page read it). */
const held = (id: string, firstName: string, lastName: string, email = '') =>
  ({ id, role: 'client', email, passwordHash: '', firstName, lastName, status: 'active', createdAt: '', updatedAt: '' }) as unknown as RosterClient;
const PAYLOAD: Record<string, Record<string, unknown>> = {
  'draft.assign_workout': { workoutPlanId: 'plan', scheduledFor: '2026-12-24T09:00:00.000Z', notificationBody: 'Leg day is ready.' },
  'draft.assign_meal_plan': { dailyMealPlanId: 'meals', startsOn: '2026-12-24' },
  'draft.send_notification': { kind: 'coach_nudge', body: 'Two sessions left this week.' },
};
const draft = (id: string, client: string | null, capability = 'draft.assign_workout') => ({
  id, capability, status: 'pending', subject_user_id: client, tenant_coach_id: 'coach-1', created_at: '2026-12-22T09:00:00.000Z',
  payload: { ...PAYLOAD[capability], clientId: client },
});
const checkIn = (id: string, client: string) => ({
  id, capability: 'draft.coach_message', status: 'pending', subject_user_id: client, tenant_coach_id: 'coach-1', created_at: '2026-12-22T10:00:00.000Z',
  payload: { clientId: client, body: 'Thanks for checking in.' }, provenance: [{ source: 'check_in', ref: 'ci-1', date: '2026-12-21' }],
});

type Node = { type?: unknown; props?: Record<string, unknown>; parent?: Node | null; children?: unknown[] } | string | null;
/** Every text the tree draws or speaks (never a testID). */
function said(node: Node, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  if (!node || typeof node === 'string') return out;
  for (const key of ['accessibilityLabel', 'accessibilityHint', 'placeholder']) {
    const v = node.props?.[key];
    if (typeof v === 'string') out.push(v);
  }
  for (const child of node.children ?? []) said(child as Node, out);
  return out;
}
const noIdIn = (root: unknown) => {
  const all = said(root as Node).join('\n');
  for (const id of [A, B, LONE]) expect(all).not.toContain(id.slice(0, 6));
  expect(all).not.toMatch(/client [0-9a-f]{4,}/i);
  expect(all).not.toMatch(/undefined|null/);
};

let qc: QueryClient;
const page = () => <QueryClientProvider client={qc}><PendingAiDraftsScreen /></QueryClientProvider>;
const draw = async () => render(page());
/** The card, its two buttons and its spoken header say `who`. */
async function names(view: Awaited<ReturnType<typeof draw>>, id: string, title: string, who: string) {
  await waitFor(() => expect(view.getByTestId(`ai-draft-approve-${id}`).props.accessibilityLabel).toBe(`Approve ${title} for ${who}`));
  expect(view.getByTestId(`ai-draft-reject-${id}`).props.accessibilityLabel).toBe(`Reject ${title} for ${who}`);
  expect(view.getAllByLabelText(`${title} for ${who}`).length).toBeGreaterThan(0);
  expect(view.getAllByText(`For ${who}`).length).toBeGreaterThan(0);
}

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.replaceProperty(featureFlags, 'clientPathCopilot', false);
  mockUser.role = 'coach';
  mockFocus.on = true;
  useCoachStore.getState().reset();
  useBlockedUsersStore.setState({ userId: 'coach-1', hydrated: true, blocked: [] });
  useClosedClientsStore.setState({ bySource: {} });
  mockGetClients.mockReset().mockResolvedValue({ data: [] });
  mockListPending.mockReset();
  mockPatch.mockReset().mockResolvedValue({ data: { id: 'w', status: 'approved' } });
  mockNavigate.mockReset();
});
afterEach(() => {
  qc.clear();
  jest.restoreAllMocks();
});

describe('COACH-DRAFTS-NAMES-M: the draft cards name the client', () => {
  it('N1: the roster is on the phone: the workout, the meal plan and the message each name their client, with no roster read', async () => {
    useCoachStore.setState({ clients: [held(A, 'Jordan', 'Reyes'), held(B, 'Jordan', 'Okafor')] });
    mockListPending.mockResolvedValue({ drafts: [draft('w', A), draft('m', B, 'draft.assign_meal_plan'), draft('n', A, 'draft.send_notification')] });
    const view = await draw();
    await names(view, 'w', 'Workout suggestion', 'Jordan Reyes');
    await names(view, 'm', 'Meal plan suggestion', 'Jordan Okafor'); // the same first name: the full name tells them apart
    await names(view, 'n', 'Check-in nudge', 'Jordan Reyes');
    noIdIn(view.root);
    expect(mockGetClients).not.toHaveBeenCalled();
  });

  it('N2: the page is opened first: the cards say "Client" until the roster it reads answers, then the names', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockGetClients.mockReturnValue(new Promise((r) => { answer = r; }));
    mockListPending.mockResolvedValue({ drafts: [draft('w', A), checkIn('c', B)] });
    const view = await draw();
    await names(view, 'w', 'Workout suggestion', 'Client');
    expect(within(view.getByTestId('checkin-draft-card-c')).getByText('Client')).toBeTruthy();
    noIdIn(view.root);
    await waitFor(() => expect(mockGetClients).toHaveBeenCalledTimes(1));
    await act(async () => { answer({ data: [row(A, 'Jordan Reyes'), row(B, 'Sam Okafor')] }); });
    await names(view, 'w', 'Workout suggestion', 'Jordan Reyes');
    expect(within(view.getByTestId('checkin-draft-card-c')).getByText('Sam Okafor')).toBeTruthy();
    expect(view.queryByText('For Client')).toBeNull();
    noIdIn(view.root);
  });

  it('N3: the roster read fails: "Client", the buttons still work, and the next pull reads the roster again', async () => {
    mockGetClients.mockRejectedValueOnce(new Error('Network Error'));
    mockListPending.mockResolvedValue({ drafts: [draft('w', A)] });
    const view = await draw();
    await names(view, 'w', 'Workout suggestion', 'Client');
    await waitFor(() => expect(useCoachStore.getState().loadError).not.toBeNull());
    expect(mockGetClients).toHaveBeenCalledTimes(1);
    mockGetClients.mockResolvedValue({ data: [row(A, 'Jordan Reyes')] });
    await act(async () => { view.getByTestId('pending-ai-drafts-list').props.refreshControl.props.onRefresh(); });
    await names(view, 'w', 'Workout suggestion', 'Jordan Reyes');
    await fireEvent.press(view.getByTestId('ai-draft-approve-w'));
    await waitFor(() => expect(mockPatch).toHaveBeenCalledWith('/ai/gateway/drafts/w', { decision: 'approved' }));
  });

  it('N4: a client the roster does not hold, and a draft with no client: "Client", and the roster is not read in a loop', async () => {
    mockGetClients.mockResolvedValue({ data: [row(A, 'Jordan Reyes')] });
    mockListPending.mockResolvedValue({ drafts: [draft('w', LONE), draft('m', null, 'draft.assign_meal_plan'), draft('n', A, 'draft.send_notification')] });
    const view = await draw();
    await names(view, 'n', 'Check-in nudge', 'Jordan Reyes');
    await names(view, 'w', 'Workout suggestion', 'Client');
    await names(view, 'm', 'Meal plan suggestion', 'Client');
    noIdIn(view.root);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(mockGetClients.mock.calls.length).toBeLessThanOrEqual(2); // one read, one more once the queue was read again
  });

  it('N5: no saved name: "Client (their email)", and "Client" alone with no email; the check-in card and its sheet say the same', async () => {
    useCoachStore.setState({ clients: [held(A, '', '', 'pat@example.org'), held(B, '', '')] });
    mockListPending.mockResolvedValue({ drafts: [draft('w', A), draft('m', B, 'draft.assign_meal_plan'), checkIn('c', A)] });
    const view = await draw();
    await names(view, 'w', 'Workout suggestion', 'Client (pat@example.org)');
    await names(view, 'm', 'Meal plan suggestion', 'Client');
    expect(within(view.getByTestId('checkin-draft-card-c')).getByText('Client (pat@example.org)')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Review draft'));
    expect(await view.findByText("Roman's draft for Client")).toBeTruthy();
    expect(view.getByText('Client (pat@example.org) · Check-in')).toBeTruthy();
    noIdIn(view.root);
    expect(mockGetClients).not.toHaveBeenCalled();
  });

  it('N6: a name the server sends as "Client (their email)" is drawn as sent', async () => {
    mockGetClients.mockResolvedValue({ data: [row(A, 'Client (pat@example.org)', 'pat@example.org')] });
    mockListPending.mockResolvedValue({ drafts: [draft('w', A)] });
    const view = await draw();
    await names(view, 'w', 'Workout suggestion', 'Client (pat@example.org)');
  });

  it('N7: the phone holds the active list only: an archived client with a draft is named too', async () => {
    useCoachStore.setState({ clients: [held(A, 'Jordan', 'Reyes')] });
    mockGetClients.mockImplementation(async (status: string) => ({ data: [row(A, 'Jordan Reyes'), ...(status === 'all' ? [row(B, 'Sam Okafor', null, true)] : [])] }));
    mockListPending.mockResolvedValue({ drafts: [draft('w', B)] });
    const view = await draw();
    await names(view, 'w', 'Workout suggestion', 'Sam Okafor');
  });

  it('N8: the check-in card and its sheet show no id for a client the roster does not hold', async () => {
    mockListPending.mockResolvedValue({ drafts: [checkIn('c', LONE)] });
    const view = await draw();
    expect(within(await view.findByTestId('checkin-draft-card-c')).getByText('Client')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Review draft'));
    expect(await view.findByText("Roman's draft for Client")).toBeTruthy();
    expect(view.getByText('Client · Check-in')).toBeTruthy();
    noIdIn(view.root);
  });

  it('N9: VoiceOver: the header is one spoken element; Approve, Reject and the preview sit under no accessible parent', async () => {
    useCoachStore.setState({ clients: [held(A, 'Jordan', 'Reyes')] });
    mockListPending.mockResolvedValue({ drafts: [draft('w', A)] });
    const view = await draw();
    await names(view, 'w', 'Workout suggestion', 'Jordan Reyes');
    // Named by their testID, never the elements themselves: a failure would print the whole tree.
    const parents = (el: unknown) => {
      const out: string[] = [];
      for (let p = (el as { parent?: Node }).parent; p && typeof p !== 'string'; p = p.parent) if (p.props?.accessible === true) out.push(String(p.props.testID ?? p.type));
      return out;
    };
    expect(parents(view.getByTestId('ai-draft-approve-w'))).toEqual([]);
    expect(parents(view.getByTestId('ai-draft-reject-w'))).toEqual([]);
    expect(parents(view.getByText(/Leg day is ready/))).toEqual([]);
    const header = view.getByLabelText('Workout suggestion for Jordan Reyes');
    expect(header.props.accessible).toBe(true);
    for (const words of ['Workout suggestion', 'For Jordan Reyes', 'AI draft']) expect(within(header).getByText(words)).toBeTruthy();
    expect(within(header).queryByText('Approve')).toBeNull();
  });

  it('N10: a session that is not a coach reads no roster', async () => {
    mockUser.role = 'client';
    qc.setQueryData(COACH_AI_PENDING_DRAFTS_QUERY_KEY, { drafts: [draft('w', A)] });
    const view = await draw();
    expect(view.getByTestId('pending-ai-drafts-screen-restricted')).toBeTruthy();
    expect(mockGetClients).not.toHaveBeenCalled();
  });

  it('N11: another page fills the shared roster (Clients on Archived): read again only once the coach is back on this page', async () => {
    useCoachStore.setState({ clients: [held(A, 'Jordan', 'Reyes')] });
    mockGetClients.mockResolvedValue({ data: [row(A, 'Jordan Reyes'), row(B, 'Sam Okafor', null, true)] });
    mockListPending.mockResolvedValue({ drafts: [draft('w', A)] });
    const view = await draw();
    await names(view, 'w', 'Workout suggestion', 'Jordan Reyes');
    mockFocus.on = false;
    await view.rerender(page());
    await act(async () => { useCoachStore.setState({ clients: [held(B, 'Sam', 'Okafor')] }); });
    expect(mockGetClients).not.toHaveBeenCalled(); // or this page would undo the list the coach is looking at
    mockFocus.on = true;
    await view.rerender(page());
    await names(view, 'w', 'Workout suggestion', 'Jordan Reyes');
    expect(mockGetClients.mock.calls.map((c) => c[0])).toEqual(['all']);
  });
});
