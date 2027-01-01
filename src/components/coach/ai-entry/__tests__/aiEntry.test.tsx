/** AIB-6: entry visibility, week-level Ask AI grouped by day, revision history chips, client Workouts tab entry (plan section 6). */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { lightTokens } from '../../../../theme/tokens';
import { RomanWeek } from '../../../../testSupport/romanWeek';
import RevisionHistorySheet, { revisionLine } from '../RevisionHistorySheet';
import { useAiEntryStatus } from '../useAiEntryStatus';
import { WorkoutsTab } from '../../../../screens/coach/client-detail/WorkoutsTab';
import { ROMAN_DISCLOSURE_LINES } from '../../../roman/romanVoice';
import type { ProgramDay } from '../../../../api/programsApi';
import type { AiBuilderStatus } from '../../../../api/aiBuilderApi';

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

const httpError = (status: number, data: unknown = {}) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const status = (state: AiBuilderStatus['state']): AiBuilderStatus => ({ state, create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: 'AI-suggested, coach-approved' });
const day = (d: number, name: string): ProgramDay => ({
  week_index: 0, day_index: d, plan_id: `plan-${d}`, name, type: 'strength', duration_estimate_minutes: null, exercise_count: 4, updated_at: '2026-10-06T00:00:00Z',
});
const proposal = (d: number, ids: string[]) => ({
  draft_id: `draft-${d}`, summary: `Day ${d} progressed.`, dropped: [], context_used: [], screening_flag: false,
  changes: ids.map((id) => ({
    change_id: id, kind: 'changed', op: {}, exercise: { id, name: `Lift ${id}`, thumbnail_url: null }, reason: 'One step up.', warnings: [],
    before: { sets: 3, reps_or_duration_seconds: 8 }, after: { sets: 3, reps_or_duration_seconds: 9 },
  })),
});
const press = (s: Awaited<ReturnType<typeof render>>, id: string) => act(async () => { fireEvent.press(s.getByTestId(id)); });

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.patch.mockResolvedValue({ data: { status: 'approved' } });
});

describe('a week with Roman', () => {
  it('asks once per filled day in day order, and keeps each day\'s choices apart (ids restart at c0)', async () => {
    mockApi.post
      .mockResolvedValueOnce({ data: proposal(0, ['c0']) })
      .mockResolvedValueOnce({ data: proposal(3, ['c0', 'c1']) });
    const onApplied = jest.fn();
    const s = await render(<RomanWeek days={[day(3, 'Pull'), day(0, 'Push')]} status={status('on')} onApplied={onApplied} />);
    await press(s, 'week-ai-progress');
    await waitFor(() => expect(s.getByTestId('week-ai-apply')).toBeTruthy());
    expect(mockApi.post.mock.calls.map((c) => c[1].plan_id)).toEqual(['plan-0', 'plan-3']);
    expect(mockApi.post.mock.calls[0][1]).toEqual(expect.objectContaining({ mode: 'edit', quick_action: 'progress' }));
    expect(s.getByTestId('week-ai-day-0')).toHaveTextContent(/Lift c0/);
    expect(s.getByTestId('week-ai-day-3')).toHaveTextContent(/Lift c1/);
    expect(s.getByText('Apply 3 changes')).toBeTruthy();

    // Monday's c0 out must leave Thursday's c0 in.
    const cross = (d: number, id: string) => within(s.getByTestId(`week-ai-day-${d}`)).getByTestId(`ai-keep-${id}`);
    await act(async () => { fireEvent.press(cross(0, 'c0')); });
    expect([cross(0, 'c0'), cross(3, 'c0')].map((c) => c.props.accessibilityLabel)).toEqual(['Use change: Lift c0', 'Take out this change: Lift c0']);
    expect(s.getByTestId('roman-words').props.children).toBe('That change is out. Two are left.');
    await act(async () => { fireEvent.press(cross(3, 'c1')); });
    expect([s.getByText('Apply 1 change'), mockApi.patch.mock.calls.length]).toEqual([expect.anything(), 0]);
    await press(s, 'week-ai-apply');
    expect(mockApi.patch).toHaveBeenCalledWith('/ai/gateway/drafts/draft-0', { decision: 'rejected' });
    expect(mockApi.patch).toHaveBeenCalledWith('/ai/gateway/drafts/draft-3', { decision: 'approved', accepted_change_ids: ['c0'] });
    expect(mockApi.patch).toHaveBeenCalledTimes(2);
    expect(onApplied).toHaveBeenCalledWith(0);
    expect(s.getByTestId('roman-words').props.children).toBe('Applied 1 change across 1 day in week 1.');
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
  });

  it('what Roman is stands under the two choices, and the face says it while a day is asked for', async () => {
    mockApi.post.mockReturnValue(new Promise(() => undefined));
    const s = await render(<RomanWeek days={[day(0, 'Push')]} status={status('on')} />);
    expect([s.getByTestId('roman-disclosure').props.children, mockApi.post.mock.calls.length]).toEqual([ROMAN_DISCLOSURE_LINES, 0]);
    await press(s, 'week-ai-deload');
    expect([s.getByRole('image').props.accessibilityLabel, s.getByTestId('roman-words').props.children, !!s.getByText('Each day can take a minute.')]).toEqual(['Roman, AI assistant', 'Fewer sets this week.', true]);
  });

  it('paused: the strip says so, offers no choice and asks nothing', async () => {
    const s = await render(<RomanWeek days={[day(0, 'Push')]} status={status('paused')} />);
    expect(s.getByTestId('week-ai-blocked')).toHaveTextContent('Ask Roman is paused for maintenance. Your workouts are unchanged.');
    expect([s.queryByTestId('week-ai-progress'), mockApi.post.mock.calls.length]).toEqual([null, 0]);
  });

  it('out of credits on the first day stops the run with the specific copy, and offers no second try', async () => {
    mockApi.post.mockRejectedValueOnce(httpError(403, { code: 'COACH_AI_BUDGET_EXHAUSTED' }));
    const s = await render(<RomanWeek days={[day(0, 'Push'), day(2, 'Legs')]} status={status('on')} />);
    await press(s, 'week-ai-progress');
    await waitFor(() => expect(s.getByTestId('week-ai-blocked')).toHaveTextContent(/AI credits for this month are used up/));
    expect(mockApi.post).toHaveBeenCalledTimes(1);
    expect([s.queryByTestId('week-ai-apply'), s.queryByTestId('week-ai-progress')]).toEqual([null, null]);
  });

  it('no day has a change: each says why, its draft is turned down, and the coach can ask again', async () => {
    mockApi.post.mockResolvedValueOnce({ data: proposal(0, []) }).mockRejectedValueOnce(httpError(422));
    const s = await render(<RomanWeek days={[day(0, 'Push'), day(2, 'Legs')]} status={status('on')} />);
    await press(s, 'week-ai-progress');
    await waitFor(() => expect(s.getByTestId('week-ai-error')).toHaveTextContent('No changes for this week.'));
    expect(s.getByTestId('week-ai-day-0')).toHaveTextContent('Day 0 progressed.');
    expect(s.getByTestId('week-ai-day-2')).toHaveTextContent(/^No safe change found/);
    expect([mockApi.patch.mock.calls, !!s.getByTestId('week-ai-progress')]).toEqual([[['/ai/gateway/drafts/draft-0', { decision: 'rejected' }]], true]);
  });
});

describe('RevisionHistorySheet', () => {
  it('lists revisions newest first with author chips', async () => {
    mockApi.get.mockResolvedValueOnce({ data: [
      { revision_index: 2, author_kind: 'ai', cause: 'ai_apply', created_at: '2026-10-06T18:00:00Z', summary: 'AI-suggested, coach-approved: 2 changed. 5 exercises.' },
      { revision_index: 1, author_kind: 'coach', cause: 'autosave', created_at: '2026-10-06T17:00:00Z', summary: 'Edited: 1 added. 5 exercises.' },
    ] });
    const s = await render(<RevisionHistorySheet planId="plan-1" onClose={jest.fn()} sc={lightTokens} />);
    await waitFor(() => expect(s.getByTestId('revision-2')).toBeTruthy());
    expect(mockApi.get).toHaveBeenCalledWith('/workout-plans/plan-1/revisions', { params: { limit: 20 } });
    // ASK-ROMAN-BESIDE-M: the chip says who, the line what, without the server's label; also to a screen reader.
    expect(s.getByTestId('revision-2')).toHaveTextContent(/^Roman.*Edited: 2 changed\. 5 exercises\.$/);
    expect(s.getByTestId('revision-2').props.accessibilityLabel).toMatch(/^Roman, .*\. Edited: 2 changed\. 5 exercises\.$/);
    expect(s.getByTestId('revision-1')).toHaveTextContent(/^Coach/);
  });

  it('the first version Roman made has no list of changes: the count stays', () => {
    expect(revisionLine({ cause: 'ai_apply', summary: 'AI-suggested, coach-approved. 6 exercises.' })).toBe('Edited. 6 exercises.');
    expect(revisionLine({ cause: 'undo', summary: 'Restored an earlier version. 5 exercises.' })).toBe('Restored an earlier version. 5 exercises.');
  });

  it('a backend without the route says so instead of an empty list', async () => {
    mockApi.get.mockRejectedValueOnce(httpError(404));
    const s = await render(<RevisionHistorySheet planId="plan-1" onClose={jest.fn()} sc={lightTokens} />);
    await waitFor(() => expect(s.getByTestId('revision-history-unavailable')).toBeTruthy());
  });
});

describe('entry points', () => {
  function Probe() {
    const { visible } = useAiEntryStatus();
    return <Text testID="probe">{visible ? 'shown' : 'hidden'}</Text>;
  }
  it('status 404 hides the entry; paused keeps it visible', async () => {
    mockApi.get.mockRejectedValueOnce(httpError(404));
    const hidden = await render(<Probe />);
    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith('/ai/gateway/workout-builder/status'));
    await act(async () => { await Promise.resolve(); });
    expect(hidden.getByTestId('probe')).toHaveTextContent('hidden');
    mockApi.get.mockResolvedValueOnce({ data: status('paused') });
    const paused = await render(<Probe />);
    await waitFor(() => expect(paused.getByTestId('probe')).toHaveTextContent('shown'));
  });

  it('client Workouts tab offers a program built with Roman for the client by first name', async () => {
    const onBuild = jest.fn();
    type TabProps = Parameters<typeof WorkoutsTab>[0];
    const fake = <T,>(v: unknown): T => v as T; // test seam: proxies stand in for theme colors and styles
    const s = await render(
      <WorkoutsTab workoutSessions={[]} clientName="Sam Lee" onBuildWithAi={onBuild}
        colors={fake<TabProps['colors']>(new Proxy({}, { get: () => '#123456' }))} styles={fake<TabProps['styles']>(new Proxy({}, { get: () => ({}) }))} />,
    );
    expect(s.getByText('Build a program for Sam with Roman')).toBeTruthy();
    await press(s, 'workouts-build-with-ai');
    expect(onBuild).toHaveBeenCalledTimes(1);
  });
});
