/** LO attack (throwaway): the second Apply meets the first one still in its transaction. The server answers that with a write
 * conflict: 409 gateway_concurrent_edit_retry (live-create.shared.ts, coercePrismaWriteConflict, P2034), the same name as a workout
 * that moved on. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as server from '../../../../testSupport/romanAnswers';
import type { ProgramDay } from '../../../../api/programsApi';
import type { AiBuilderStatus } from '../../../../api/aiBuilderApi';
import WeekAiSheet from '../WeekAiSheet';

const mockApi = { get: jest.fn(), post: jest.fn(), patch: jest.fn() };
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockApi.get(...a), post: (...a: unknown[]) => mockApi.post(...a), patch: (...a: unknown[]) => mockApi.patch(...a) },
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('../../../../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens }) }));

const LOST = 'The answer did not arrive. Tap Apply again. Nothing is applied twice.';
const STATUS: AiBuilderStatus = { state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: 'AI-suggested, coach-approved' };
const day = (d: number, name: string): ProgramDay => ({
  week_index: 0, day_index: d, plan_id: `plan-${d}`, name, type: 'strength', duration_estimate_minutes: null, exercise_count: 4, updated_at: '2026-10-06T00:00:00Z',
});
const proposal = (d: number) => ({
  data: {
    draft_id: `draft-${d}`, summary: `Day ${d} progressed.`, dropped: [], context_used: [], screening_flag: false,
    changes: ['c0', 'c1'].map((id) => ({ change_id: id, kind: 'changed', op: {}, exercise: { id, name: `Lift ${id}`, thumbnail_url: null }, reason: 'One step up.', warnings: [], before: null, after: null })),
  },
});
const onApplied = jest.fn();
const onClose = jest.fn();
type View = Awaited<ReturnType<typeof render>>;
const press = (v: View, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
/** What each PATCH was, as "approved draft-0". */
const calls = () => mockApi.patch.mock.calls.map(([url, b]) => `${b.decision} ${String(url).split('/').pop()}`);
const week = async () => {
  const v = await render(<WeekAiSheet action="progress" week={0} days={[day(0, 'Push'), day(2, 'Legs'), day(4, 'Pull')]} status={STATUS} onClose={onClose} onApplied={onApplied} />);
  await waitFor(() => expect(v.getByTestId('week-ai-apply')).toBeTruthy());
  return v;
};
const yes = { data: { status: 'approved', materialised_ref: 'x' } };

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.patch.mockReset().mockResolvedValue(yes);
  mockApi.post.mockReset().mockImplementation((_url: string, body: { plan_id: string }) => Promise.resolve(proposal(Number(body.plan_id.split('-')[1]))));
});

it('LO6 the week: a day whose changes stand is never called "Not changed", and the page is told', async () => {
  const v = await week();
  mockApi.patch.mockReset().mockResolvedValueOnce(yes).mockRejectedValueOnce(server.noAnswer()).mockResolvedValueOnce(yes); // day 2 did arrive and is still at work
  await press(v, 'week-ai-apply');
  mockApi.patch.mockRejectedValueOnce(server.workoutMovedOn()); // the write conflict with that first one
  await press(v, 'week-ai-apply');
  mockApi.patch.mockRejectedValue(server.alreadyApproved());
  const said = v.queryByText(/Not changed/)?.props.children;
  await act(async () => { fireEvent.press(v.getByLabelText('Close')); });
  expect({ said, told: onApplied.mock.calls.length, calls: calls() }).toEqual({ said: undefined, told: 2, calls: expect.anything() });
});
