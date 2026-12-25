/** ROMAN-REFUSED-M: a week with Ask AI when the answer of a day never arrives. Each day answers for itself; the server's own answers. */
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

it('day 2 lost: its cards and ticks stay, the applied days are not sent again, and "already approved" counts', async () => {
  const v = await week();
  await act(async () => { fireEvent(v.getByTestId('week-ai-keep-plan-2:c1'), 'valueChange', false); });
  mockApi.patch.mockResolvedValueOnce(yes).mockRejectedValueOnce(server.noAnswer()).mockResolvedValueOnce(yes);
  await press(v, 'week-ai-apply');
  expect([onApplied.mock.calls, onClose.mock.calls.length]).toEqual([[[4, 2]], 0]);
  expect(v.getByTestId('week-ai-error')).toHaveTextContent(`Applied 4 changes. ${LOST}`);
  expect(['week-ai-day-0', 'week-ai-day-2', 'week-ai-day-4'].map((id) => !!v.queryByTestId(id))).toEqual([false, true, false]);
  expect([v.getByTestId('week-ai-keep-plan-2:c0').props.value, v.getByTestId('week-ai-keep-plan-2:c1').props.value, !!v.getByText('Apply 1 change')]).toEqual([true, false, true]);
  mockApi.patch.mockRejectedValueOnce(server.alreadyApproved());
  await press(v, 'week-ai-apply');
  expect(calls()).toEqual(['approved draft-0', 'approved draft-2', 'approved draft-4', 'approved draft-2']);
  expect([onApplied.mock.calls[1], onClose.mock.calls.length]).toEqual([[1, 1], 1]);
});

it('each day answers for itself: one lost, one refused, one applied', async () => {
  const v = await week();
  mockApi.patch.mockRejectedValueOnce(server.materialiseFailed()).mockRejectedValueOnce(server.workoutMovedOn()).mockResolvedValueOnce(yes);
  await press(v, 'week-ai-apply');
  expect(v.getByTestId('week-ai-error')).toHaveTextContent(`Applied 2 changes. ${LOST}`);
  expect(v.getByTestId('week-ai-day-2')).toHaveTextContent(/Not changed\. This workout changed on another screen/);
  expect(v.getByTestId('week-ai-day-0')).toHaveTextContent(/Day 0 progressed/);
  expect(v.getByTestId('week-ai-day-0')).not.toHaveTextContent(/Not changed/);
});

it('all lost: nothing says "were not changed"', async () => {
  const v = await week();
  mockApi.patch.mockRejectedValue(server.noAnswer());
  await press(v, 'week-ai-apply');
  expect(v.getByTestId('week-ai-error')).toHaveTextContent(LOST);
  expect([!!v.queryByText(/[Nn]ot changed/), onApplied.mock.calls.length, onClose.mock.calls.length]).toEqual([false, 0, 0]);
});

it('refused days alone read as before', async () => {
  const v = await week();
  mockApi.patch.mockResolvedValueOnce(yes).mockRejectedValue(server.workoutMovedOn());
  await press(v, 'week-ai-apply');
  expect(v.getByTestId('week-ai-error')).toHaveTextContent('Applied 2 changes. The days below were not changed.');
});

it('lost and then closed: the days whose discard gets "already approved" are told to the page', async () => {
  const v = await week();
  mockApi.patch.mockRejectedValue(server.noAnswer());
  await press(v, 'week-ai-apply');
  mockApi.patch.mockReset().mockRejectedValueOnce(server.alreadyApproved()).mockResolvedValue({ data: { status: 'rejected' } });
  await press(v, 'week-ai-discard');
  await waitFor(() => expect(onApplied.mock.calls).toEqual([[2, 1]]));
  expect([calls(), onClose.mock.calls.length]).toEqual([['rejected draft-0', 'rejected draft-2', 'rejected draft-4'], 1]);
});

it('lost, then every tick of that day taken off: the changes stand, so the page is told', async () => {
  const v = await week();
  mockApi.patch.mockResolvedValueOnce(yes).mockResolvedValueOnce(yes).mockRejectedValueOnce(server.noAnswer());
  await press(v, 'week-ai-apply');
  await act(async () => { fireEvent(v.getByTestId('week-ai-keep-plan-4:c0'), 'valueChange', false); });
  await act(async () => { fireEvent(v.getByTestId('week-ai-keep-plan-4:c1'), 'valueChange', false); });
  mockApi.patch.mockRejectedValueOnce(server.alreadyApproved());
  await press(v, 'week-ai-discard');
  await waitFor(() => expect(onApplied.mock.calls).toEqual([[4, 2], [2, 1]]));
});

describe('after a lost Apply the server says that the workout moved on: the discard settles whether the changes stand', () => {
  const lostThenMovedOn = async (settles: (p: jest.Mock) => void) => {
    const v = await week();
    mockApi.patch.mockResolvedValueOnce(yes).mockRejectedValueOnce(server.noAnswer()).mockResolvedValueOnce(yes);
    await press(v, 'week-ai-apply');
    mockApi.patch.mockReset().mockRejectedValueOnce(server.workoutMovedOn()); // also what a second Apply gets that meets the first one at work
    settles(mockApi.patch);
    await press(v, 'week-ai-apply');
    expect(calls()).toEqual(['approved draft-2', 'rejected draft-2']);
    return v;
  };

  it('"already approved": it was the first Apply; the day counts as applied and is never called "Not changed"', async () => {
    const v = await lostThenMovedOn((p) => p.mockRejectedValueOnce(server.alreadyApproved()));
    expect([onApplied.mock.calls, onClose.mock.calls.length, !!v.queryByText(/Not changed/)]).toEqual([[[4, 2], [2, 1]], 1, false]);
  });

  it('the discard is taken: the workout did move on, "Not changed" with its reason', async () => {
    const v = await lostThenMovedOn((p) => p.mockResolvedValueOnce({ data: { status: 'rejected' } }));
    expect(v.getByTestId('week-ai-day-2')).toHaveTextContent(/Not changed\. This workout changed on another screen/);
    expect([!!v.queryByTestId('week-ai-apply'), onApplied.mock.calls.length, onClose.mock.calls.length]).toEqual([false, 1, 0]);
  });

  it('no answer to the discard: the changes may stand, so the day keeps its proposal and the line', async () => {
    const v = await lostThenMovedOn((p) => p.mockRejectedValueOnce(server.noAnswer()));
    expect(v.getByTestId('week-ai-error')).toHaveTextContent(LOST);
    expect([!!v.queryByText(/Not changed/), !!v.getByText('Apply 2 changes'), onClose.mock.calls.length]).toEqual([false, true, 0]);
  });
});

it('a tick taken off after the lost Apply of a day that did arrive: the changes that stand are counted', async () => {
  const v = await week();
  mockApi.patch.mockResolvedValueOnce(yes).mockResolvedValueOnce(yes).mockRejectedValueOnce(server.noAnswer()).mockRejectedValueOnce(server.alreadyApproved());
  await press(v, 'week-ai-apply');
  await act(async () => { fireEvent(v.getByTestId('week-ai-keep-plan-4:c0'), 'valueChange', false); });
  await press(v, 'week-ai-apply');
  expect(onApplied.mock.calls).toEqual([[4, 2], [2, 1]]);
});

it('the credits run out in the middle of the week: the days before stay to apply, no day after is asked', async () => {
  mockApi.post.mockReset().mockResolvedValueOnce(proposal(0)).mockRejectedValueOnce(server.creditsUsedUp());
  const v = await week();
  expect(v.getByTestId('week-ai-error')).toHaveTextContent(/AI credits for this month are used up/);
  expect([mockApi.post.mock.calls.length, !!v.getByText('Apply 2 changes')]).toEqual([2, true]);
});

it('two quick taps apply each day once', async () => {
  const v = await week();
  const button = v.getByTestId('week-ai-apply');
  await act(async () => { fireEvent.press(button); fireEvent.press(button); });
  expect(calls()).toEqual(['approved draft-0', 'approved draft-2', 'approved draft-4']);
});
