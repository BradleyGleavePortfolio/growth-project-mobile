/** AIB-5 Ask AI: API client, copy, hook, and what the page shows of them (ASK-ROMAN-BESIDE-M: Roman's strip and the draft in the rows). Screen entry + undo: coachWorkoutBuilderUndo.test.tsx. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { aiBuilderApi, toAiBuilderError } from '../../../../api/aiBuilderApi';
import { own, RomanBeside } from '../../../../testSupport/romanBeside';
import { useAiBuilder } from '../useAiBuilder';
import { describeAiBuilderError } from '../aiBuilderCopy';
import { COACH_AI_CONSENT_COPY } from '../../../../lib/ai/coachAiConsentCopy';

const mockApi = { get: jest.fn(), post: jest.fn(), patch: jest.fn() };
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockApi.get(...a), post: (...a: unknown[]) => mockApi.post(...a), patch: (...a: unknown[]) => mockApi.patch(...a) },
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
let mockReduceMotion = false;
jest.mock('../../../../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => mockReduceMotion }));

const httpError = (status: number, data: unknown = {}) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const STATUS_ON = { state: 'on', create: true, edit: true, credits: { remaining_pct: 80, resets_at: null }, label: 'AI-suggested, coach-approved' };
const change = (id: string, kind: string, name: string, extra: object) => ({
  change_id: id, kind, op: {}, exercise: { id: name, name, thumbnail_url: null }, reason: `Reason ${id}.`, warnings: [], ...extra,
});
const PROPOSAL = {
  draft_id: 'draft-1', summary: '2 changes. Knee-friendly swaps.', dropped: [{ reason: 'not in your exercise library.' }], context_used: ['goal'], screening_flag: false,
  changes: [
    change('c1', 'changed', 'Goblet squat', { before: { exercise_external_id: 'seed:goblet-squat', order: 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135 }, after: { exercise_external_id: 'seed:goblet-squat', order: 1, sets: 3, reps_or_duration_seconds: 10, weight_lbs: 115 } }),
    change('c2', 'added', 'Glute bridge', { after: { exercise_external_id: 'glute-bridge', order: 2, sets: 2, reps_or_duration_seconds: 12 }, warnings: ['Loads the hip.'] }),
  ],
};

const ROWS = [own('r0', 'seed:back-squat'), own('r1', 'seed:goblet-squat', { reps_or_duration_seconds: 8, weight_lbs: 135 })];
const mockPrepare = jest.fn();
const mockOnApplied = jest.fn();
function Harness() {
  const ai = useAiBuilder({ planId: 'plan-1', isBlank: false, prepare: mockPrepare, onApplied: mockOnApplied });
  return <RomanBeside ai={ai} rows={ROWS} />;
}
type Screen = Awaited<ReturnType<typeof render>>;
const press = (s: Screen, id: string) => act(async () => { fireEvent.press(s.getByTestId(id)); });
/** The strip as it stands, then the field open. */
const opened = async () => {
  const s = await render(<Harness />);
  await waitFor(() => expect(s.getByTestId('ai-prompt-bar')).toBeTruthy());
  await press(s, 'ai-prompt-bar');
  return s;
};
async function proposeFromInput(s: Screen) {
  await act(async () => { fireEvent.changeText(s.getByTestId('ai-builder-input'), 'swap squats for something knee-friendly'); });
  await press(s, 'ai-builder-send');
}
const proposeCall = (fields: object) => expect(mockApi.post).toHaveBeenCalledWith('/ai/gateway/workout-builder/propose', expect.objectContaining(fields), expect.anything());

beforeEach(() => {
  [jest.clearAllMocks(), (mockReduceMotion = false), mockOnApplied.mockResolvedValue(undefined), mockApi.get.mockResolvedValue({ data: STATUS_ON }), mockPrepare.mockResolvedValue({ ok: true, lockToken: 'abcdefabcdefabcd' })];
});

describe('aiBuilderApi + copy', () => {
  it('status 404 (current production backend) is null, so the entry hides; every refusal maps to one code and line, never first person, an exclamation or purchase wording', async () => {
    mockApi.get.mockRejectedValueOnce(httpError(404));
    await expect(aiBuilderApi.getStatus()).resolves.toBeNull();
    expect(toAiBuilderError(httpError(402, { code: 'COACH_AI_BUDGET_EXHAUSTED', budget: { period_end: '2026-11-01' } }))).toEqual(expect.objectContaining({ code: 'no_credits', resetsAt: '2026-11-01' }));
    const cases: [number, object, string][] = [
      [403, { code: 'COACH_AI_BUDGET_EXHAUSTED' }, 'no_credits'], [403, { code: 'ai_consent_required' }, 'consent_required'],
      [409, {}, 'stale'], [422, {}, 'no_safe_proposal'], [422, { code: 'SELECTION_OVER_LIMITS', message: 'More than 12 hard sets for one muscle in a workout.' }, 'over_limits'], [429, {}, 'rate_limited'], [503, { code: 'AI_PAUSED' }, 'paused'], [503, { code: 'AI_NOT_CONFIGURED' }, 'server'],
    ];
    for (const [status, body, code] of cases) expect(toAiBuilderError(httpError(status, body)).code).toBe(code);
    expect(toAiBuilderError(new Error('socket')).code).toBe('network');
    for (const c of ['no_credits', 'consent_required', 'stale', 'no_safe_proposal', 'over_limits', 'paused', 'rate_limited', 'forbidden', 'network', 'contract', 'server'] as const) {
      expect(describeAiBuilderError(c, null)).not.toMatch(/!|\b(I|we|We|my|our)\b|Something went wrong|top up|buy|purchase/);
    }
  });
});

describe('each refusal, word for word (ASK-ROMAN-WORDS-M)', () => {
  it.each([
    ['paused', 'Ask Roman is paused for maintenance. Your workouts are unchanged.'],
    ['not_available', 'Ask Roman is paused for maintenance. Your workouts are unchanged.'],
    ['forbidden', 'This account cannot use Ask Roman on this workout.'],
    ['contract', "Roman's answer arrived in a format this app version cannot read. Your workout is unchanged."],
    ['server', 'Roman did not answer. Your workout is unchanged. Ask again in a minute.'],
    // As before, byte for byte: the consent, the credits and what named no AI.
    ['consent_required', 'This client has not allowed AI to use their data. Edit by hand, or build from a template without client data.'],
    ['coach_consent_required', COACH_AI_CONSENT_COPY.off.body],
    ['no_credits', 'AI credits for this month are used up. They reset at the start of the next billing period.'],
    ['stale', 'This workout changed on another screen. Reload it and ask again.'],
    ['no_safe_proposal', 'No safe change found for that request. Try: swap squats for a knee-friendly option.'],
    ['over_limits', 'Those changes together go past a training limit for this workout. Keep the matching removal too, or take out an addition.'],
    ['rate_limited', 'That is a lot of requests in an hour. Try again in a few minutes.'],
    ['timeout', 'This is taking longer than usual. Ask again in a minute.'],
    ['network', 'No connection. Your workout is unchanged. Check your connection and ask again.'],
  ] as const)('%s', (code, words) => expect(describeAiBuilderError(code)).toBe(words));
  it('the credits name the day they reset', () => {
    expect(describeAiBuilderError('no_credits', '2026-11-01T12:00:00Z')).toBe('AI credits for this month are used up. They reset on November 1.');
  });
});

describe('the strip and the draft + useAiBuilder', () => {
  it('a change stands in its own row with what was, the reason on a tap, and warnings; the cross drives Apply N; Apply sends what is in with a success haptic', async () => {
    mockApi.post.mockResolvedValueOnce({ data: PROPOSAL });
    const ref = { plan_id: 'plan-1', revision_index: 4, lock_token: 'abababababababab' };
    mockApi.patch.mockResolvedValueOnce({ data: { status: 'approved', materialised_ref: ref } });
    const s = await opened();
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-apply')).toBeTruthy());
    proposeCall({ mode: 'edit', plan_id: 'plan-1', lock_token: 'abcdefabcdefabcd' });
    const [changed, added] = [within(s.getByTestId('ai-change-c1')), within(s.getByTestId('ai-change-c2'))];
    [changed.getByText('Goblet Squat'), changed.getByText(/^3 \u00d7 10 \u00b7 115 lb/), changed.getByText('was 3 \u00d7 8 \u00b7 135 lb'), added.getByText('Glute bridge'), added.getByText('Warning: Loads the hip.')].forEach((el) => expect(el).toBeTruthy());
    for (const text of ['1 suggestion removed: not in your exercise library.', 'Here are 2 changes. Take out what you do not want.', 'Apply 2 changes']) expect(s.getByText(text)).toBeTruthy();
    expect(changed.queryByText('Reason c1.')).toBeNull(); // read out always, shown on a tap
    const row = changed.getByLabelText(/Goblet Squat.*was 3 sets of 8.*Reason c1\.$/);
    await act(async () => { fireEvent.press(row); });
    expect(changed.getByText('Reason c1.')).toBeTruthy();
    expect(s.getByTestId('ai-keep-c2').props.accessibilityLabel).toBe('Take out Glute bridge');
    await press(s, 'ai-keep-c2');
    [expect(s.getByText('Apply 1 change')).toBeTruthy(), expect(s.getByText('The glute bridge is out. One is left.')).toBeTruthy(), expect(added.getByText('Put back')).toBeTruthy()];
    expect(StyleSheet.flatten(added.getByText('Glute bridge').props.style).textDecorationLine).toBe('line-through');
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('warning');
    await press(s, 'ai-keep-c2');
    expect(s.getByText('Apply 2 changes')).toBeTruthy();
    await press(s, 'ai-keep-c2');
    await press(s, 'ai-builder-apply');
    expect(mockApi.patch).toHaveBeenCalledWith('/ai/gateway/drafts/draft-1', { decision: 'approved', accepted_change_ids: ['c1'] });
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
    expect(mockOnApplied).toHaveBeenCalledWith(ref, 1);
  });

  it('no lock token yet: propose still goes out and sends none; Discard rejects the draft with a warning haptic, and the words stay in the field', async () => {
    [mockPrepare.mockResolvedValueOnce({ ok: true }), mockApi.post.mockResolvedValueOnce({ data: PROPOSAL }), mockApi.patch.mockResolvedValueOnce({ data: { status: 'rejected' } })];
    const s = await opened();
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-discard')).toBeTruthy());
    expect(JSON.parse(JSON.stringify(mockApi.post.mock.calls[0][1]))).not.toHaveProperty('lock_token');
    await press(s, 'ai-builder-discard');
    expect(mockApi.patch).toHaveBeenCalledWith('/ai/gateway/drafts/draft-1', { decision: 'rejected' });
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('warning');
    expect(within(s.getByTestId('ai-prompt-bar')).getByText('swap squats for something knee-friendly')).toBeTruthy();
  });

  it('chips: light haptic + quick action; the injury chip asks for the area first; explain (b#809 draft_id null) ends with Done, no draft call', async () => {
    mockApi.post.mockResolvedValue({ data: { ...PROPOSAL, draft_id: null, changes: [], summary: 'Upper body push, 6 exercises.' } });
    const s = await opened();
    expect(s.queryByTestId('ai-injury-knee')).toBeNull();
    await press(s, 'ai-chip-swap_for_injury');
    expect(s.queryByTestId('ai-chip-deload')).toBeNull(); // one row: the areas stand in the place of the other wishes
    await press(s, 'ai-injury-knee');
    expect(Haptics.impactAsync).toHaveBeenCalledWith('light');
    proposeCall({ quick_action: 'swap_for_injury', injury_area: 'knee' });
    await waitFor(() => expect(s.getByTestId('roman-words').props.children).toBe('Upper body push, 6 exercises.'));
    [expect(s.queryByTestId('ai-builder-apply')).toBeNull(), expect(s.getByText('Done')).toBeTruthy()];
    await press(s, 'ai-builder-discard');
    expect(mockApi.patch).not.toHaveBeenCalled();
  });

  it('b#809 shapes (c0984e2a exercise null, 8b82ead8 id "" label): remove/reorder/meta stand on the page; the approve row (materialised_ref = plan id) re-reads, no error', async () => {
    mockReduceMotion = true;
    const before = { client_ref: 'r0', order: 0, exercise_external_id: 'seed:back-squat', sets: 3, reps_or_duration_seconds: 8, rest_seconds: 90, weight_lbs: null, superset_group_id: null, notes: null };
    const changes = [change('c0', 'removed', '', { exercise: null, before, after: null }), ...['moved', 'meta'].map((k, i) => change(`c${i + 1}`, k, '', { exercise: k === 'meta' ? { id: '', name: 'Workout details', thumbnail_url: null } : null, before: null, after: null }))];
    mockApi.post.mockResolvedValueOnce({ data: { ...PROPOSAL, changes, context_used: ['exercise_library', 'current_workout'], credits_remaining_pct: null } });
    mockApi.patch.mockResolvedValueOnce({ data: { id: 'draft-1', capability: 'draft.edit_workout_plan', status: 'approved', materialised_ref: 'plan-1', payload: { diff: [] }, decided_at: '2026-10-07T01:00:00.000Z' } });
    const s = await opened();
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-review')).toBeTruthy());
    const gone = within(s.getByTestId('ai-change-c0'));
    [gone.getByText('Back Squat'), gone.getByText('Roman takes this out')].forEach((el) => expect(el).toBeTruthy());
    for (const text of ['New order', 'Workout details', 'Using your exercise library, this workout', 'Apply 3 changes']) expect(s.getByText(text)).toBeTruthy();
    await press(s, 'ai-builder-apply');
    [expect(mockOnApplied).toHaveBeenCalledWith(null, 3), expect(s.queryByTestId('ai-builder-error')).toBeNull()];
  });

  it('new minutes and a new name are read from `op`; an op the phone does not know is still shown, and never turns the answer away', async () => {
    const changes = [
      change('c0', 'meta', '', { exercise: null, op: { op: 'plan_meta', name: 'Legs and hips', duration_estimate_minutes: 40 } }),
      change('c1', 'meta', '', { exercise: null, op: ['something', 'new'] }), change('c2', 'moved', '', { exercise: null, op: { ordered_client_refs: 7 } }),
    ];
    mockApi.post.mockResolvedValueOnce({ data: { ...PROPOSAL, changes } });
    const s = await opened();
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-apply')).toBeTruthy());
    const line = within(s.getByTestId('ai-change-c0'));
    for (const text of ['New name', 'Legs and hips', 'was Push day A', 'New minutes', '40 min', 'was 45 min']) expect(line.getByText(text)).toBeTruthy();
    await press(s, 'ai-keep-c0');
    [expect(line.getByText('Push day A')).toBeTruthy(), expect(line.getByText('Use change')).toBeTruthy(), expect(line.queryByText('Legs and hips')).toBeNull()]; // the coach's own again, nothing struck through
    [expect(s.getByTestId('ai-change-c1')).toBeTruthy(), expect(within(s.getByTestId('ai-change-c2')).getByText('Needs all the other changes.')).toBeTruthy()];
    expect(s.getByText('Apply 1 change')).toBeTruthy(); // the odd order waits for all the others
  });

  it('a removal or a change that is not wanted shows the row plain, not struck through, with "Use change"', async () => {
    mockReduceMotion = true;
    const before = { order: 0, exercise_external_id: 'seed:back-squat', sets: 3, reps_or_duration_seconds: 10, rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null };
    mockApi.post.mockResolvedValueOnce({ data: { ...PROPOSAL, changes: [change('c0', 'removed', '', { exercise: null, before }), PROPOSAL.changes[1]] } });
    const s = await opened();
    await proposeFromInput(s);
    const line = within(await waitFor(() => s.getByTestId('ai-change-c0')));
    const name = () => StyleSheet.flatten(line.getByText('Back Squat').props.style).textDecorationLine;
    expect(name()).toBe('line-through');
    await press(s, 'ai-keep-c0');
    [expect(name()).toBeUndefined(), expect(line.queryByText('Roman takes this out')).toBeNull(), expect(line.getByText('Use change')).toBeTruthy()];
    [expect(line.getByText(/^3 \u00d7 10/)).toBeTruthy(), expect(s.getByText('That change is out. One is left.')).toBeTruthy()];
    expect(s.getByTestId('ai-keep-c0').props.accessibilityLabel).toBe('Use change: Back Squat');
  });

  it.each([
    [httpError(402, { code: 'COACH_AI_BUDGET_EXHAUSTED' }), /^AI credits for this month are used up\./],
    [httpError(403, { code: 'ai_consent_required' }), /has not allowed AI to use their data/],
    [httpError(409), /changed on another screen/],
    [httpError(422, { code: 'AI_NO_SAFE_PROPOSAL' }), /No safe change found/],
  ])('a refused proposal shows its own copy and an error haptic, over the field with the coach\'s own words (%#)', async (err, copy) => {
    mockApi.post.mockRejectedValueOnce(err);
    const s = await opened();
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-error').props.children).toMatch(copy));
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('error');
    expect(within(s.getByTestId('ai-prompt-bar')).getByText('swap squats for something knee-friendly')).toBeTruthy();
  });

  it('credits that ran out with this ask: Roman rests from then on, as the server now says', async () => {
    mockApi.post.mockRejectedValueOnce(httpError(402, { code: 'COACH_AI_BUDGET_EXHAUSTED' }));
    const s = await opened();
    mockApi.get.mockResolvedValueOnce({ data: { ...STATUS_ON, state: 'no_credits', credits: { remaining_pct: 0, resets_at: '2026-11-01T12:00:00Z' } } });
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-blocked').props.children).toBe('AI credits for this month are used up. They reset on November 1.'));
    expect(s.queryByTestId('ai-prompt-bar')).toBeNull();
  });

  it.each([
    ['no injury area', null, /Checking training limits$/, /Checking limits and injuries/],
    ['the knee', 'knee', /Checking limits and injuries$/, /Checking training limits/],
  ])('U1 (AIB-FINISH-127): with %s chosen the thinking stage reads only what the server checks', async (_label, area, shown, hidden) => {
    let finish!: (v: unknown) => void;
    mockApi.post.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })); // held in the thinking state
    const s = await opened();
    if (area) {
      await press(s, 'ai-chip-swap_for_injury');
      await press(s, `ai-injury-${area}`);
    } else await proposeFromInput(s);
    await waitFor(() => expect(within(s.getByTestId('ai-builder-thinking')).getByText(shown)).toBeTruthy(), { timeout: 3_000 });
    [expect(s.getByText('This can take a minute.')).toBeTruthy(), expect(s.getByText('Stop')).toBeTruthy(), expect(s.queryByText(hidden)).toBeNull()];
    expect(s.getByTestId('ai-waiting-rows', { includeHiddenElements: true })).toBeTruthy();
    await act(async () => { finish({ data: PROPOSAL }); });
    await waitFor(() => expect(s.getByTestId('ai-builder-review')).toBeTruthy());
  });

  it.each(['paused', 'not_configured'])('status %s: paused copy, no prompt or chips, nothing proposed', async (state) => {
    mockApi.get.mockResolvedValueOnce({ data: { ...STATUS_ON, state } });
    const s = await render(<Harness />);
    await waitFor(() => expect(s.getByTestId('ai-builder-blocked').props.children).toBe('Ask Roman is paused for maintenance. Your workouts are unchanged.'));
    expect(s.queryByTestId('ai-prompt-bar') ?? s.queryByTestId('ai-builder-input') ?? s.queryByTestId('ai-chip-deload') ?? s.queryByTestId('ai-builder-retry')).toBeNull();
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('Roman stands there: the face says who it is, and the same name is on every button', async () => {
    const s = await opened();
    const face = within(s.getByLabelText('Roman, AI assistant')).getByLabelText('Roman', { includeHiddenElements: true });
    expect(StyleSheet.flatten(face.props.style)).toMatchObject({ width: 56, height: 56, borderWidth: 0 });
    expect(s.getByTestId('ai-builder-input').props.placeholder).toBe('Ask Roman to change this workout');
    expect(s.getByTestId('ai-builder-send').props.accessibilityLabel).toBe('Send to Roman');
  });

  it('status unreadable (network): specific copy and a retry; the field returns once status loads', async () => {
    mockApi.get.mockRejectedValueOnce(new Error('socket'));
    const s = await render(<Harness />);
    await waitFor(() => expect(s.getByTestId('ai-builder-blocked').props.children).toMatch(/^No connection\./));
    expect(s.queryByTestId('ai-prompt-bar')).toBeNull();
    expect(within(s.getByRole('button', { name: 'Try again' })).getByText('Try again')).toBeTruthy(); // heard as it reads
    await press(s, 'ai-builder-retry');
    await waitFor(() => expect(s.getByTestId('ai-prompt-bar')).toBeTruthy());
    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });
});
