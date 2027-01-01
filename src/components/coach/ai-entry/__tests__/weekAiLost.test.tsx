/** ROMAN-REFUSED-M, ROMAN-WEEK: a week with Roman when the answer of a day never arrives. Each day answers for itself; the server's own answers. */
import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as server from '../../../../testSupport/romanAnswers';
import type { ProgramDay } from '../../../../api/programsApi';
import type { AiBuilderStatus } from '../../../../api/aiBuilderApi';
import { RomanWeek } from '../../../../testSupport/romanWeek';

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
    changes: ['c0', 'c1'].map((id) => ({
      change_id: id, kind: 'changed', op: {}, exercise: { id, name: `Lift ${id}`, thumbnail_url: null }, reason: 'One step up.', warnings: [],
      before: { exercise_external_id: id, sets: 3, reps_or_duration_seconds: 8 }, after: { exercise_external_id: id, sets: 3, reps_or_duration_seconds: 9 },
    })),
  },
});
const onApplied = jest.fn();
type View = Awaited<ReturnType<typeof render>>;
const press = (v: View, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
const has = (v: View, ...ids: string[]) => ids.map((id) => !!v.queryByTestId(id));
/** The cross of one change in one day, or the way back. */
const cross = (v: View, d: number, id: string) => within(v.getByTestId(`week-ai-day-${d}`)).getByTestId(`ai-keep-${id}`);
const out = (v: View, d: number, id: string) => act(async () => { fireEvent.press(cross(v, d, id)); });
const words = (v: View) => v.getByTestId('roman-words').props.children;
/** What each PATCH was, as "approved draft-0". */
const calls = () => mockApi.patch.mock.calls.map(([url, b]) => `${b.decision} ${String(url).split('/').pop()}`);
const week = async (clients?: number) => {
  const v = await render(<RomanWeek clients={clients} days={[day(0, 'Push'), day(2, 'Legs'), day(4, 'Pull')]} status={STATUS} onApplied={onApplied} />);
  await press(v, 'week-ai-progress');
  await waitFor(() => expect(v.getByTestId('week-ai-apply')).toBeTruthy());
  return v;
};
const yes = { data: { status: 'approved', materialised_ref: 'x' } };

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.patch.mockReset().mockResolvedValue(yes);
  mockApi.post.mockReset().mockImplementation((_url: string, body: { plan_id: string }) => Promise.resolve(proposal(Number(body.plan_id.split('-')[1]))));
});

it('LAST-MENDS 4: before Apply and after it, that clients on the program keep their copies; nobody on it: not a word', async () => {
  const says = 'Clients already on this program keep their own copies. Change theirs from each client.';
  const v = await week(2);
  expect(v.getByTestId('week-ai-copies')).toHaveTextContent(says);
  await press(v, 'week-ai-apply');
  expect([words(v), !!v.queryByText(says)]).toEqual(['Applied 6 changes across 3 days in week 1.', true]);
  await v.unmount();
  expect(has(await week(0), 'week-ai-copies')).toEqual([false]);
});

it('day 2 lost: its changes and choices stay, the applied days are not sent again, and "already approved" counts', async () => {
  const v = await week();
  await out(v, 2, 'c1');
  mockApi.patch.mockResolvedValueOnce(yes).mockRejectedValueOnce(server.noAnswer()).mockResolvedValueOnce(yes);
  await press(v, 'week-ai-apply');
  expect(onApplied.mock.calls).toEqual([[0]]); // the page reads the week again, the draft still stands
  expect(v.getByTestId('week-ai-error')).toHaveTextContent(`Applied 4 changes. ${LOST}`);
  expect(has(v, 'week-ai-day-0', 'week-ai-day-2', 'week-ai-day-4')).toEqual([false, true, false]);
  expect([cross(v, 2, 'c0').props.accessibilityLabel, cross(v, 2, 'c1').props.accessibilityLabel, !!v.getByText('Apply 1 change')]).toEqual(['Take out this change: Lift c0', 'Use change: Lift c1', true]);
  mockApi.patch.mockRejectedValueOnce(server.alreadyApproved());
  await press(v, 'week-ai-apply');
  expect(calls()).toEqual(['approved draft-0', 'approved draft-2', 'approved draft-4', 'approved draft-2']);
  expect([onApplied.mock.calls.length, words(v), ...has(v, 'week-ai-apply')]).toEqual([2, 'Applied 5 changes across 3 days in week 1.', false]);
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

it('all lost: nothing says "not changed"', async () => {
  const v = await week();
  mockApi.patch.mockRejectedValue(server.noAnswer());
  await press(v, 'week-ai-apply');
  expect(v.getByTestId('week-ai-error')).toHaveTextContent(LOST);
  expect([!!v.queryByText(/[Nn]ot changed/), onApplied.mock.calls.length, ...has(v, 'week-ai-apply')]).toEqual([false, 0, true]);
});

it('refused days beside one that was applied: how many, and no second ask, which would take that day one step further', async () => {
  const v = await week();
  mockApi.patch.mockResolvedValueOnce(yes).mockRejectedValue(server.workoutMovedOn());
  await press(v, 'week-ai-apply');
  expect(v.getByTestId('week-ai-error')).toHaveTextContent('Applied 2 changes. Two days were not changed.');
  expect(has(v, 'week-ai-progress', 'week-ai-apply', 'week-ai-close')).toEqual([false, false, true]);
});

it('lost and then discarded: the days whose discard gets "already approved" are told to the page, and Roman says so', async () => {
  const v = await week();
  mockApi.patch.mockRejectedValue(server.noAnswer());
  await press(v, 'week-ai-apply');
  mockApi.patch.mockReset().mockRejectedValueOnce(server.alreadyApproved()).mockResolvedValue({ data: { status: 'rejected' } });
  await press(v, 'week-ai-discard');
  await waitFor(() => expect(words(v)).toBe('Applied 2 changes across 1 day in week 1.'));
  expect([calls(), onApplied.mock.calls.length]).toEqual([['rejected draft-0', 'rejected draft-2', 'rejected draft-4'], 1]);
});

it('lost, then every change of that day taken out: the changes stand, so the page is told', async () => {
  const v = await week();
  mockApi.patch.mockResolvedValueOnce(yes).mockResolvedValueOnce(yes).mockRejectedValueOnce(server.noAnswer());
  await press(v, 'week-ai-apply');
  await out(v, 4, 'c0');
  await out(v, 4, 'c1');
  mockApi.patch.mockRejectedValueOnce(server.alreadyApproved());
  await press(v, 'week-ai-discard');
  await waitFor(() => expect(words(v)).toBe('Applied 6 changes across 3 days in week 1.'));
  expect(onApplied).toHaveBeenCalledTimes(2);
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
    expect([words(v), !!v.queryByText(/[Nn]ot changed/)]).toEqual(['Applied 6 changes across 3 days in week 1.', false]);
  });

  it('the discard is taken: the workout did move on, "Not changed" with its reason', async () => {
    const v = await lostThenMovedOn((p) => p.mockResolvedValueOnce({ data: { status: 'rejected' } }));
    expect(v.getByTestId('week-ai-day-2')).toHaveTextContent(/Not changed\. This workout changed on another screen/);
    expect([v.getByTestId('week-ai-error').props.children, onApplied.mock.calls.length, ...has(v, 'week-ai-apply', 'week-ai-progress')]).toEqual(['One day was not changed.', 1, false, false]);
  });

  it('no answer to the discard: the changes may stand, so the day keeps its draft and the line', async () => {
    const v = await lostThenMovedOn((p) => p.mockRejectedValueOnce(server.noAnswer()));
    expect(v.getByTestId('week-ai-error')).toHaveTextContent(LOST);
    expect([!!v.queryByText(/Not changed/), !!v.getByText('Apply 2 changes')]).toEqual([false, true]);
  });
});

it('a change taken out after the lost Apply of a day that did arrive: the changes that stand are counted', async () => {
  const v = await week();
  mockApi.patch.mockResolvedValueOnce(yes).mockResolvedValueOnce(yes).mockRejectedValueOnce(server.noAnswer()).mockRejectedValueOnce(server.alreadyApproved());
  await press(v, 'week-ai-apply');
  await out(v, 4, 'c0');
  expect(v.getByTestId('week-ai-error')).toHaveTextContent(`Applied 4 changes. ${LOST}`); // it stays true
  await press(v, 'week-ai-apply');
  expect(words(v)).toBe('Applied 6 changes across 3 days in week 1.');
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

it('Stop while a day is asked: what is there is turned down, and the answer that comes late too; nothing is applied', async () => {
  let late: (answer: unknown) => void = () => undefined;
  mockApi.post.mockReset().mockResolvedValueOnce(proposal(0)).mockReturnValueOnce(new Promise((done) => { late = done; }));
  const v = await render(<RomanWeek days={[day(0, 'Push'), day(2, 'Legs'), day(4, 'Pull')]} status={STATUS} onApplied={onApplied} />);
  await press(v, 'week-ai-progress');
  await waitFor(() => expect(v.getByTestId('week-ai-day-0')).toBeTruthy());
  await press(v, 'week-ai-stop');
  await act(async () => { late(proposal(2)); });
  expect([calls(), mockApi.post.mock.calls.length, ...has(v, 'roman-week-strip', 'week-ai-day-0', 'week-ai-day-2')]).toEqual([['rejected draft-0', 'rejected draft-2'], 2, false, false, false]);
});
