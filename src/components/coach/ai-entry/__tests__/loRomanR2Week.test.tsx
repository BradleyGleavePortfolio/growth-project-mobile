/** LO lens, round 2 of growth-project-mobile#1231: a lost day of a week and the discard that settles it, attacked. */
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
const calls = () => mockApi.patch.mock.calls.map(([url, b]) => `${b.decision} ${String(url).split('/').pop()}`);
const yes = { data: { status: 'approved', materialised_ref: 'x' } };
const taken = { data: { status: 'rejected' } };
/** src/ai/gateway/ai-approval.service.ts: a discard that waits for the first Apply's transaction finds the draft claimed. */
const alreadyDecided = () => server.serverError(409, { message: 'Conflict Exception', error: 'AI_DRAFT_ALREADY_DECIDED' });
const overLimits = () => server.serverError(422, { code: 'SELECTION_OVER_LIMITS', message: 'Too many sets.', error: 'Unprocessable Entity' });
const tell = (what: string, value: unknown) => process.stdout.write(`LOR2|${what}|${JSON.stringify(value)}\n`);
const word = (v: View, id: string) => { const all: string[] = []; const walk = (n: unknown): void => { if (typeof n === 'string') all.push(n); else if (n && typeof n === 'object') ((n as { children?: unknown[] }).children ?? []).forEach(walk); }; const at = v.queryByTestId(id); if (at) walk(at); return all.join(' '); };

/** The week after a first Apply: the days of `lost` got no answer, the others were applied. */
const after = async (lost: number[]) => {
  const v = await render(<WeekAiSheet action="progress" week={0} days={[day(0, 'Push'), day(2, 'Legs'), day(4, 'Pull')]} status={STATUS} onClose={onClose} onApplied={onApplied} />);
  await waitFor(() => expect(v.getByTestId('week-ai-apply')).toBeTruthy());
  [0, 2, 4].forEach((d) => (lost.includes(d) ? mockApi.patch.mockRejectedValueOnce(server.noAnswer()) : mockApi.patch.mockResolvedValueOnce(yes)));
  await press(v, 'week-ai-apply');
  mockApi.patch.mockReset();
  onApplied.mockClear();
  return v;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.patch.mockReset();
  mockApi.post.mockReset().mockImplementation((_url: string, body: { plan_id: string }) => Promise.resolve(proposal(Number(body.plan_id.split('-')[1]))));
});

it('W1 the first Apply is still at work for the second tap and for the discard: the day stays, the third tap finds it applied, told once', async () => {
  const v = await after([2]);
  mockApi.patch.mockRejectedValueOnce(server.workoutMovedOn()).mockRejectedValueOnce(alreadyDecided()).mockRejectedValueOnce(server.alreadyApproved());
  await press(v, 'week-ai-apply');
  expect([!!v.queryByText(/[Nn]ot changed/), !!v.queryByText(LOST), onApplied.mock.calls.length, onClose.mock.calls.length]).toEqual([false, true, 0, 0]);
  await press(v, 'week-ai-apply');
  expect([calls(), onApplied.mock.calls, onClose.mock.calls.length]).toEqual([['approved draft-2', 'rejected draft-2', 'approved draft-2'], [[2, 1]], 1]);
});

it('W2 two lost days, one stands and one moved on: each says its own', async () => {
  const v = await after([0, 2]);
  mockApi.patch.mockRejectedValueOnce(server.workoutMovedOn()).mockRejectedValueOnce(server.alreadyApproved())
    .mockRejectedValueOnce(server.workoutMovedOn()).mockResolvedValueOnce(taken);
  await press(v, 'week-ai-apply');
  expect(v.getByTestId('week-ai-error')).toHaveTextContent('Applied 2 changes. The days below were not changed.');
  expect([!!v.queryByTestId('week-ai-day-0'), onApplied.mock.calls]).toEqual([false, [[2, 1]]]);
  expect(v.getByTestId('week-ai-day-2')).toHaveTextContent(/Not changed\. This workout changed on another screen/);
});

it.each([['too many tries', server.tooMany], ['no signal', () => server.noAnswer()], ['a breakdown', server.brokeDown], ['a race', server.raceInFlight], ['the first one at work', server.applyAtWork]])(
  'W3 after a lost Apply, %s: no discard goes, the proposal stays', async (_n, err) => {
    const v = await after([2]);
    mockApi.patch.mockRejectedValueOnce(err());
    await press(v, 'week-ai-apply');
    expect([calls(), !!v.queryByText(LOST), !!v.queryByText(/[Nn]ot changed/), !!v.queryByTestId('week-ai-keep-plan-2:c0')]).toEqual([['approved draft-2'], true, false, true]);
  });

it.each([['more than the limits', overLimits], ['turned down elsewhere', server.alreadyRejected], ["the client's switch", server.clientSwitchOff]])(
  'W4 after a lost Apply, %s: the discard settles it first', async (_n, err) => {
    const v = await after([2]);
    mockApi.patch.mockRejectedValueOnce(err()).mockRejectedValueOnce(server.alreadyApproved());
    await press(v, 'week-ai-apply');
    expect([calls(), onApplied.mock.calls, onClose.mock.calls.length]).toEqual([['approved draft-2', 'rejected draft-2'], [[2, 1]], 1]);
  });

it('W5 turned down elsewhere, and the discard hears the same: not changed, in which words', async () => {
  const v = await after([2]);
  mockApi.patch.mockRejectedValueOnce(server.alreadyRejected()).mockRejectedValueOnce(server.alreadyRejected());
  await press(v, 'week-ai-apply');
  tell('W5 the day says', word(v, 'week-ai-day-2'));
  expect(!!v.queryByText(/Not changed/)).toBe(true);
});

it('W6 a day that was never lost: a workout that moved on sends no discard, as before', async () => {
  const v = await render(<WeekAiSheet action="progress" week={0} days={[day(0, 'Push')]} status={STATUS} onClose={onClose} onApplied={onApplied} />);
  await waitFor(() => expect(v.getByTestId('week-ai-apply')).toBeTruthy());
  mockApi.patch.mockRejectedValueOnce(server.workoutMovedOn());
  await press(v, 'week-ai-apply');
  expect(calls()).toEqual(['approved draft-0']);
  expect(v.getByTestId('week-ai-day-0')).toHaveTextContent(/Not changed/);
});

it('W7 two lost days; every tick of one is taken off, and its discard gets no answer: does the day still stand on the sheet', async () => {
  const v = await after([2, 4]);
  await act(async () => { fireEvent(v.getByTestId('week-ai-keep-plan-4:c0'), 'valueChange', false); });
  await act(async () => { fireEvent(v.getByTestId('week-ai-keep-plan-4:c1'), 'valueChange', false); });
  mockApi.patch.mockRejectedValue(server.noAnswer());
  await press(v, 'week-ai-apply');
  tell('W7 the day whose ticks are off still stands', !!v.queryByTestId('week-ai-day-4'));
  expect([calls(), !!v.queryByText(LOST)]).toEqual([['approved draft-2', 'rejected draft-4'], true]);
});

it('W8 while the discard settles the day, Close and Discard do nothing and a second tap sends nothing', async () => {
  const v = await after([2]);
  let settle!: (r: unknown) => void;
  mockApi.patch.mockRejectedValueOnce(server.workoutMovedOn()).mockReturnValueOnce(new Promise((r) => { settle = r; }));
  await press(v, 'week-ai-apply');
  await waitFor(() => expect(calls()).toHaveLength(2));
  await press(v, 'week-ai-apply');
  await press(v, 'week-ai-discard');
  await act(async () => { fireEvent.press(v.getByLabelText('Close')); });
  expect([calls().length, onClose.mock.calls.length]).toEqual([2, 0]);
  await act(async () => settle(taken));
  expect([!!v.queryByText(/Not changed/), onApplied.mock.calls.length]).toEqual([true, 0]);
});
