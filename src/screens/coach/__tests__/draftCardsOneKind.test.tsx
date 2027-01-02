/**
 * REFINE-3-2 (walk 2, LOOK 9): Roman's drafts are one kind of card, as on Before the call: white with a hairline. Approve
 * always stands first, and the one word for no is Decline. What a button does is as before.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lightTokens, radius } from '../../../theme/tokens';

const mockPatch = jest.fn();
const mockRows = jest.fn();
const mockPath = jest.fn();
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true, useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, addListener: () => () => undefined }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { patch: (...a: unknown[]) => mockPatch(...a), post: jest.fn(), get: async () => ({ data: {} }) } }));
jest.mock('../../../api/coachAiExecutionApi', () => {
  const actual = jest.requireActual('../../../api/coachAiExecutionApi');
  return { ...actual, coachAiExecutionApi: { ...actual.coachAiExecutionApi, listPending: () => mockRows() } };
});
jest.mock('../../../api/copilotApi', () => {
  const actual = jest.requireActual('../../../api/copilotApi');
  return { ...actual, copilotApi: { ...actual.copilotApi, pathChangeDrafts: () => mockPath() } };
});
jest.mock('../../../api/programsApi', () => ({ programsApi: { assignableClients: async () => [{ id: 'c-1', name: 'Ben Carter' }] } }));

import PendingAiDraftsScreen from '../PendingAiDraftsScreen';
import { featureFlags } from '../../../config/featureFlags';

const row = (id: string, capability: string, payload: object, provenance: object[] = []) => ({
  id, capability, status: 'pending', subject_user_id: 'c-1', tenant_coach_id: 'coach-1', created_at: '2026-11-13T09:00:00.000Z', payload, provenance,
});
const CARDS = ['path-draft-p-1', 'checkin-draft-card-r-1', 'ai-draft-card-draft.assign_workout', 'ai-draft-card-draft.assign_meal_plan', 'ai-draft-card-draft.send_notification'];
let qc: QueryClient;

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.replaceProperty(featureFlags, 'clientPathCopilot', true);
  mockPatch.mockReset().mockResolvedValue({ data: {} });
  mockPath.mockResolvedValue([{ id: 'p-1', clientId: 'c-1', sentAt: '2026-11-13T09:00:00.000Z', reason: 'Hungry in the evenings.', change: { kind: 'set_calorie_target', target_id: 't', from_kcal: 2100, to_kcal: 2250 } }]);
  mockRows.mockResolvedValue({ drafts: [
    row('r-1', 'draft.coach_message', { clientId: 'c-1', body: 'Thanks for checking in.' }, [{ source: 'check_in', ref: 'ci-1', count: 1, hash: 'h', origin: 'local', date: '2026-11-03' }]),
    row('w-1', 'draft.assign_workout', { workoutPlanId: 'w', scheduledFor: '2026-11-20T09:00:00.000Z' }),
    row('m-1', 'draft.assign_meal_plan', { mealPlanId: 'm', startsOn: '2026-11-20' }),
    row('n-1', 'draft.send_notification', { title: 'Hello', body: 'How is the week?' }),
  ] });
});
afterEach(() => { qc.clear(); jest.restoreAllMocks(); });

const open = async () => {
  const view = await render(<QueryClientProvider client={qc}><PendingAiDraftsScreen /></QueryClientProvider>);
  for (const id of CARDS) await view.findByTestId(id);
  return view;
};

it('every draft stands on the same white card with a hairline, signed by Roman', async () => {
  const view = await open();
  const looks = CARDS.map((id) => StyleSheet.flatten(view.getByTestId(id).props.style));
  expect(looks[0]).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderColor: lightTokens.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card });
  for (const look of looks) expect(look).toEqual(looks[0]);
  for (const id of CARDS) expect(within(view.getByTestId(id)).getByText('Drafted by Roman')).toBeTruthy();
});

it('Approve stands first and Decline, the one word for no, last; Decline turns the draft down as before', async () => {
  const view = await open();
  for (const id of CARDS.filter((c) => !c.startsWith('checkin'))) {
    const words = within(view.getByTestId(id)).getAllByText(/^(Approve|Edit|Decline|Reject)$/).map((w) => w.props.children);
    expect(words).toEqual(id.startsWith('path') ? ['Approve', 'Edit', 'Decline'] : ['Approve', 'Decline']);
  }
  await fireEvent.press(view.getByLabelText('Decline Workout suggestion for Client'));
  await waitFor(() => expect(mockPatch.mock.calls).toEqual([['/ai/gateway/drafts/w-1', { decision: 'rejected' }]]));
});
