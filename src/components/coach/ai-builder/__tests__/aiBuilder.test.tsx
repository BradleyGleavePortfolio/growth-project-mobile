/** AIB-5 Ask AI: API client, copy, sheet + hook (plan section 6). Screen entry + undo: coachWorkoutBuilderUndo.test.tsx. */
import React from 'react';
import { Animated, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { aiBuilderApi, toAiBuilderError } from '../../../../api/aiBuilderApi';
import { lightTokens } from '../../../../theme/tokens';
import AiBuilderSheet from '../AiBuilderSheet';
import { useAiBuilder } from '../useAiBuilder';
import { describeAiBuilderError } from '../aiBuilderCopy';
import { COACH_AI_CONSENT_COPY } from '../../../../lib/ai/coachAiConsentCopy';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';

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
    change('c1', 'changed', 'Goblet squat', { before: { sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135 }, after: { sets: 3, reps_or_duration_seconds: 10, weight_lbs: 115 } }),
    change('c2', 'added', 'Glute bridge', { after: { sets: 2, reps_or_duration_seconds: 12 }, warnings: ['Loads the hip.'] }),
  ],
};

const mockPrepare = jest.fn();
const mockOnApplied = jest.fn();
function Harness() {
  const ai = useAiBuilder({ planId: 'plan-1', isBlank: false, prepare: mockPrepare, onApplied: mockOnApplied });
  return <AiBuilderSheet open onClose={jest.fn()} ai={ai} isBlank={false} sc={lightTokens} />;
}
type Screen = Awaited<ReturnType<typeof render>>;
const press = (s: Screen, id: string) => act(async () => { fireEvent.press(s.getByTestId(id)); });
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
    ['over_limits', 'Those changes together go past a training limit for this workout. Keep the matching removal too, or untick an addition.'],
    ['rate_limited', 'That is a lot of requests in an hour. Try again in a few minutes.'],
    ['timeout', 'This is taking longer than usual. Ask again in a minute.'],
    ['network', 'No connection. Your workout is unchanged. Check your connection and ask again.'],
  ] as const)('%s', (code, words) => expect(describeAiBuilderError(code)).toBe(words));
  it('the credits name the day they reset', () => {
    expect(describeAiBuilderError('no_credits', '2026-11-01T12:00:00Z')).toBe('AI credits for this month are used up. They reset on November 1.');
  });
});

describe('AiBuilderSheet + useAiBuilder', () => {
  it('cards show kind, before -> after, reason and warnings; keep toggles drive Apply N; Apply sends accepted ids with a success haptic', async () => {
    mockApi.post.mockResolvedValueOnce({ data: PROPOSAL });
    const ref = { plan_id: 'plan-1', revision_index: 4, lock_token: 'abababababababab' };
    mockApi.patch.mockResolvedValueOnce({ data: { status: 'approved', materialised_ref: ref } });
    const s = await render(<Harness />);
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-review')).toBeTruthy());
    proposeCall({ mode: 'edit', plan_id: 'plan-1', lock_token: 'abcdefabcdefabcd' });
    for (const t of ['Changed', 'Added', '3 x 8 @ 135 lb -> 3 x 10 @ 115 lb', 'Reason c1.', 'Warning: Loads the hip.', '1 suggestion removed: not in your exercise library.', 'Apply 2 changes']) {
      expect(s.getByText(t)).toBeTruthy();
    }
    await act(async () => { fireEvent(s.getByTestId('ai-keep-c2'), 'valueChange', false); });
    expect(s.getByText('Apply 1 change')).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('warning');
    await press(s, 'ai-builder-apply');
    expect(mockApi.patch).toHaveBeenCalledWith('/ai/gateway/drafts/draft-1', { decision: 'approved', accepted_change_ids: ['c1'] });
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
    expect(mockOnApplied).toHaveBeenCalledWith(ref, 1);
  });

  it('no lock token yet: propose still goes out and sends none; Discard rejects the draft with a warning haptic', async () => {
    [mockPrepare.mockResolvedValueOnce({ ok: true }), mockApi.post.mockResolvedValueOnce({ data: PROPOSAL }), mockApi.patch.mockResolvedValueOnce({ data: { status: 'rejected' } })];
    const s = await render(<Harness />);
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-discard')).toBeTruthy());
    expect(JSON.parse(JSON.stringify(mockApi.post.mock.calls[0][1]))).not.toHaveProperty('lock_token');
    await press(s, 'ai-builder-discard');
    expect(mockApi.patch).toHaveBeenCalledWith('/ai/gateway/drafts/draft-1', { decision: 'rejected' });
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('warning');
  });

  it('chips: light haptic + quick action; the injury chip asks for the area first; explain (b#809 draft_id null) ends with Done, no draft call', async () => {
    mockApi.post.mockResolvedValue({ data: { ...PROPOSAL, draft_id: null, changes: [], summary: 'Upper body push, 6 exercises.' } });
    const s = await render(<Harness />);
    await waitFor(() => expect(s.getByTestId('ai-chip-deload')).toBeTruthy());
    expect(s.queryByTestId('ai-injury-knee')).toBeNull();
    await press(s, 'ai-chip-swap_for_injury');
    await press(s, 'ai-injury-knee');
    expect(Haptics.impactAsync).toHaveBeenCalledWith('light');
    proposeCall({ quick_action: 'swap_for_injury', injury_area: 'knee' });
    await waitFor(() => expect(s.getByText('Upper body push, 6 exercises.')).toBeTruthy());
    await press(s, 'ai-builder-discard');
    expect(mockApi.patch).not.toHaveBeenCalled();
  });

  it('b#809 shapes (c0984e2a exercise null, 8b82ead8 id "" label): remove/reorder/meta render (Reduce Motion: no stagger); the approve row (materialised_ref = plan id) re-reads, no error', async () => {
    mockReduceMotion = true;
    const timing = jest.spyOn(Animated, 'timing');
    const before = { client_ref: 'r0', exercise_external_id: 'seed:back-squat', sets: 3, reps_or_duration_seconds: 8, rest_seconds: 90, weight_lbs: null, superset_group_id: null, notes: null };
    const changes = [change('c0', 'removed', '', { exercise: null, before, after: null }), ...['moved', 'meta'].map((k, i) => change(`c${i + 1}`, k, '', { exercise: k === 'meta' ? { id: '', name: 'Workout details', thumbnail_url: null } : null, before: null, after: null }))];
    mockApi.post.mockResolvedValueOnce({ data: { ...PROPOSAL, changes, context_used: ['exercise_library', 'current_workout'], credits_remaining_pct: null } });
    mockApi.patch.mockResolvedValueOnce({ data: { id: 'draft-1', capability: 'draft.edit_workout_plan', status: 'approved', materialised_ref: 'plan-1', payload: { diff: [] }, decided_at: '2026-10-07T01:00:00.000Z' } });
    const s = await render(<Harness />);
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-review')).toBeTruthy());
    for (const t of ['Back Squat', 'New order', 'Workout details', 'Using your exercise library, this workout', 'Apply 3 changes']) expect(s.getByText(t)).toBeTruthy();
    await press(s, 'ai-builder-apply');
    [expect(mockOnApplied).toHaveBeenCalledWith(null, 3), expect(s.queryByTestId('ai-builder-error')).toBeNull(), expect(timing).not.toHaveBeenCalled()];
    timing.mockRestore();
  });

  it.each([
    [httpError(402, { code: 'COACH_AI_BUDGET_EXHAUSTED' }), /^AI credits for this month are used up\./],
    [httpError(403, { code: 'ai_consent_required' }), /has not allowed AI to use their data/],
    [httpError(409), /changed on another screen/],
    [httpError(422, { code: 'AI_NO_SAFE_PROPOSAL' }), /No safe change found/],
  ])('a refused proposal shows its own copy and an error haptic (%#)', async (err, copy) => {
    mockApi.post.mockRejectedValueOnce(err);
    const s = await render(<Harness />);
    await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-error').props.children).toMatch(copy));
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('error');
  });

  it.each([
    ['no injury area', null, /Checking training limits$/, /Checking limits and injuries/],
    ['the knee', 'knee', /Checking limits and injuries$/, /Checking training limits/],
  ])('U1 (AIB-FINISH-127): with %s chosen the thinking stage reads only what the server checks', async (_label, area, shown, hidden) => {
    let finish!: (v: unknown) => void;
    mockApi.post.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })); // held in the thinking state
    const s = await render(<Harness />);
    await waitFor(() => expect(s.getByTestId('ai-chip-swap_for_injury')).toBeTruthy());
    if (area) {
      await press(s, 'ai-chip-swap_for_injury');
      await press(s, `ai-injury-${area}`);
    } else await proposeFromInput(s);
    await waitFor(() => expect(s.getByTestId('ai-builder-thinking')).toBeTruthy());
    [expect(s.getByText(shown)).toBeTruthy(), expect(s.queryByText(hidden)).toBeNull()];
    await act(async () => { finish({ data: PROPOSAL }); });
    await waitFor(() => expect(s.getByTestId('ai-builder-review')).toBeTruthy());
  });

  it.each(['paused', 'not_configured'])('status %s: paused copy, no prompt or chips, nothing proposed', async (state) => {
    mockApi.get.mockResolvedValueOnce({ data: { ...STATUS_ON, state } });
    const s = await render(<Harness />);
    await waitFor(() => expect(s.getByTestId('ai-builder-blocked').props.children).toBe('Ask Roman is paused for maintenance. Your workouts are unchanged.'));
    expect(s.queryByTestId('ai-builder-input') ?? s.queryByTestId('ai-chip-deload') ?? s.queryByTestId('ai-builder-retry')).toBeNull();
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('the head is Roman: the face, "Ask Roman", "AI assistant" under it, and the same name on every button', async () => {
    const s = await render(<Harness />);
    await waitFor(() => expect(s.getByTestId('ai-builder-input')).toBeTruthy());
    const head = within(s.getByTestId('ai-builder-head'));
    const face = head.getByTestId('roman-face', { includeHiddenElements: true });
    expect([face.props.accessibilityElementsHidden, face.props.importantForAccessibility]).toEqual([true, 'no-hide-descendants']);
    expect(StyleSheet.flatten(within(face).getByLabelText('Roman', { includeHiddenElements: true }).props.style)).toMatchObject({ width: 40, height: 40, borderWidth: 0 });
    expect([head.getByRole('header').props.children, !!head.getByText('AI assistant')]).toEqual(['Ask Roman', true]);
    expect(s.getByTestId('ai-builder-input').props.placeholder).toBe('Ask Roman to change this workout');
    expect([!!s.getByLabelText('Close Ask Roman'), s.getByTestId('ai-builder-send').props.accessibilityLabel]).toEqual([true, 'Send to Roman']);
  });

  it.each([[320, 1.3], [320, 1.9], [320, 2], [340, 2], [360, 2], [412, 2]])('%i wide, text at %f: no word of the head breaks, and all of it is inside the sheet', async (width, fontScale) => {
    const s = await render(<Harness />);
    await waitFor(() => expect(s.getByTestId('ai-builder-input')).toBeTruthy());
    const head = (s.getByTestId('ai-builder-head') as unknown as { toJSON: () => Part }).toJSON();
    const wide = (tree: Part, room: number) => onPhone([tree], { width: room, height: 500, fontScale }).filter(({ part }) => part.type === 'Text');
    const alone = (part: Part, word: string) => wide({ type: 'View', props: { style: { alignItems: 'flex-start' } }, children: [{ ...part, children: [word] }] }, 2000)[0].width;
    const room = width - 48;
    const texts = wide(head, room).map((one) => ({ ...one, said: (one.part.children ?? []).join('') }));
    expect(texts.map(({ said }) => said)).toEqual(['Ask Roman', 'AI assistant', 'Close']);
    for (const one of texts) expect([one.said, one.x + one.width <= room + 0.5, one.said.split(' ').filter((word) => alone(one.part, word) > one.width + 0.5)]).toEqual([one.said, true, []]);
  });

  it('status unreadable (network): specific copy and a retry; the prompt returns once status loads', async () => {
    mockApi.get.mockRejectedValueOnce(new Error('socket'));
    const s = await render(<Harness />);
    await waitFor(() => expect(s.getByTestId('ai-builder-blocked').props.children).toMatch(/^No connection\./));
    expect(s.queryByTestId('ai-builder-input')).toBeNull();
    expect(within(s.getByRole('button', { name: 'Try again' })).getByText('Try again')).toBeTruthy(); // heard as it reads
    await press(s, 'ai-builder-retry');
    await waitFor(() => expect(s.getByTestId('ai-builder-input')).toBeTruthy());
    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });
});
