/** ROMAN-REFUSED-M: Ask AI on one workout when an answer comes late or never. The real strip, rows, hook and calls; the server's own answers. */
import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as server from '../../../../testSupport/romanAnswers';
import { own, RomanBeside } from '../../../../testSupport/romanBeside';
import { useAiBuilder } from '../useAiBuilder';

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

const LOST = 'The answer did not arrive. Tap Apply again. Nothing is applied twice.';
const LONG = 'This is taking longer than usual. Ask again in a minute.';
const NO_SIGNAL = 'No connection. Your workout is unchanged. Check your connection and ask again.';
const row = (order: number, sets: number) => ({ exercise_external_id: `lift-${order}`, order, sets, reps_or_duration_seconds: 10, rest_seconds: 60 });
const change = (id: string, order: number) => ({ change_id: id, kind: 'changed', op: {}, exercise: { id, name: `Lift ${id}`, thumbnail_url: null }, reason: 'One step up.', warnings: [], before: row(order, 3), after: row(order, 4) });
const proposal = (id = 'draft-1') => ({
  data: { draft_id: id, summary: `Summary of ${id}.`, dropped: [], context_used: [], screening_flag: false, changes: [change('c0', 0), change('c1', 1)] },
});
const onApplied = jest.fn();
const ROWS = [own('r0', 'lift-0'), own('r1', 'lift-1')];
const prepare = jest.fn(async () => ({ ok: true }));
function Builder() {
  const ai = useAiBuilder({ planId: 'plan-1', isBlank: false, prepare, onApplied });
  return <RomanBeside ai={ai} rows={ROWS} />;
}
type View = Awaited<ReturnType<typeof render>>;
const press = (v: View, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
const open = async () => {
  const v = await render(<Builder />);
  await waitFor(() => expect(v.getByTestId('ai-prompt-bar')).toBeTruthy());
  await press(v, 'ai-prompt-bar');
  return v;
};
const reviewed = async () => {
  const v = await open();
  await press(v, 'ai-chip-deload');
  await waitFor(() => expect(v.getByTestId('ai-builder-apply')).toBeTruthy());
  return v;
};
/** What stands on the page of a change: the numbers with it, or the coach's own. */
const sets = (v: View, id: string) => within(v.getByTestId(`ai-change-${id}`)).getByText(/\u00d7 10 \u00b7/).props.children[0].props.children;
const line = (v: View) => v.queryByTestId('ai-builder-error')?.props.children ?? null;
const applies = () => mockApi.patch.mock.calls.filter(([, b]) => b.decision === 'approved').map(([, b]) => b.accepted_change_ids);
const discards = () => mockApi.patch.mock.calls.filter(([, b]) => b.decision === 'rejected').length;

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.get.mockReset().mockResolvedValue({ data: { state: 'on', create: true, edit: true, credits: { remaining_pct: 80, resets_at: null }, label: 'AI-suggested, coach-approved' } });
  mockApi.post.mockReset().mockResolvedValue(proposal());
  mockApi.patch.mockReset().mockResolvedValue({ data: { status: 'approved', materialised_ref: 'plan-1' } });
});

describe('asking', () => {
  it('waits two minutes for the answer', async () => {
    await reviewed();
    expect(mockApi.post.mock.calls[0][2]).toEqual(expect.objectContaining({ timeout: 120_000 }));
  });

  it.each([['ECONNABORTED', LONG], ['ETIMEDOUT', LONG], ['ERR_NETWORK', NO_SIGNAL]])('%s has its own sentence', async (code, words) => {
    mockApi.post.mockRejectedValueOnce(server.noAnswer(code));
    const v = await open();
    await press(v, 'ai-chip-deload');
    await waitFor(() => expect(line(v)).toBe(words));
  });

  it('two quick taps ask once', async () => {
    mockApi.post.mockReturnValue(new Promise(() => undefined));
    const v = await open();
    const chip = v.getByTestId('ai-chip-deload');
    await act(async () => { fireEvent.press(chip); fireEvent.press(chip); });
    expect(mockApi.post).toHaveBeenCalledTimes(1);
  });

  it.each([['arrives', (r: { ok: (v: unknown) => void }) => r.ok(proposal('draft-old')), 1], ['fails', (r: { no: (e: unknown) => void }) => r.no(server.noAnswer()), 0]])(
    'stopped in the middle of the wait: the next ask starts clean, and the old answer that %s writes nothing into it', async (_n, settle, turnedDown) => {
      const old: { ok: (v: unknown) => void; no: (e: unknown) => void } = { ok: () => undefined, no: () => undefined };
      mockApi.post.mockReturnValueOnce(new Promise((ok, no) => { Object.assign(old, { ok, no }); }));
      const v = await open();
      await press(v, 'ai-chip-deload');
      await press(v, 'ai-builder-stop');
      expect(v.queryByTestId('ai-builder-thinking')).toBeNull();
      mockApi.post.mockResolvedValueOnce(proposal('draft-new'));
      await press(v, 'ai-prompt-bar');
      await press(v, 'ai-chip-progress');
      await waitFor(() => expect(v.getByText('Summary of draft-new.')).toBeTruthy());
      await act(async () => (settle as (r: typeof old) => void)(old));
      expect([!!v.getByText('Summary of draft-new.'), line(v), discards()]).toEqual([true, null, turnedDown]);
    });
});

describe('applying', () => {
  it.each([['no answer', server.noAnswer()], ['a time-out', server.noAnswer('ECONNABORTED')], ['a breakdown', server.materialiseFailed()], ['the first Apply still at work', server.applyAtWork()]])(
    '%s: the draft and what was taken out of it stay; "already approved" on the next tap counts as applied', async (_n, err) => {
      const v = await reviewed();
      await press(v, 'ai-keep-c1');
      mockApi.patch.mockRejectedValueOnce(err);
      await press(v, 'ai-builder-apply');
      expect([line(v), onApplied.mock.calls.length, !!v.getByText('Apply 1 change')]).toEqual([LOST, 0, true]);
      expect([sets(v, 'c0'), sets(v, 'c1')]).toEqual(['4 \u00d7 10', '3 \u00d7 10']);
      mockApi.patch.mockRejectedValueOnce(server.alreadyApproved());
      await press(v, 'ai-builder-apply');
      expect([onApplied.mock.calls, v.queryByTestId('ai-builder-review'), applies()]).toEqual([[[null, 1]], null, [['c0'], ['c0']]]);
    });

  it('lost, tapped again and applied: once on the page, one call each tap', async () => {
    const v = await reviewed();
    mockApi.patch.mockRejectedValueOnce(server.noAnswer());
    await press(v, 'ai-builder-apply');
    await press(v, 'ai-builder-apply');
    expect([onApplied.mock.calls, applies().length]).toEqual([[[null, 2]], 2]);
  });

  it('ticks changed after a lost Apply that did arrive: the page is told of the changes that stand', async () => {
    const v = await reviewed();
    mockApi.patch.mockRejectedValueOnce(server.noAnswer()).mockRejectedValueOnce(server.alreadyApproved());
    await press(v, 'ai-builder-apply');
    await press(v, 'ai-keep-c1');
    await press(v, 'ai-builder-apply');
    expect([onApplied.mock.calls, applies()]).toEqual([[[null, 2]], [['c0', 'c1'], ['c0']]]);
  });

  it('an answer that cannot be read is no proof either way: the changes may stand', async () => {
    const v = await reviewed();
    mockApi.patch.mockResolvedValueOnce({ data: { nothing: 'known' } });
    await press(v, 'ai-builder-apply');
    expect([line(v), onApplied.mock.calls.length]).toEqual([LOST, 0]);
  });

  it('lost and then turned down: the discard that gets "already approved" has the page read the workout again', async () => {
    const v = await reviewed();
    mockApi.patch.mockRejectedValueOnce(server.noAnswer()).mockRejectedValueOnce(server.alreadyApproved());
    await press(v, 'ai-builder-apply');
    await press(v, 'ai-builder-discard');
    await waitFor(() => expect(onApplied.mock.calls).toEqual([[null, 2]]));
    expect([applies().length, discards()]).toEqual([1, 1]);
  });

  it('lost, turned down, and the discard is taken: nothing was applied and nothing is read again', async () => {
    const v = await reviewed();
    mockApi.patch.mockRejectedValueOnce(server.noAnswer()).mockResolvedValueOnce({ data: { status: 'rejected' } });
    await press(v, 'ai-builder-apply');
    await press(v, 'ai-builder-discard');
    expect([discards(), onApplied.mock.calls.length]).toEqual([1, 0]);
  });

  it('a workout that moved on, and a refusal, say what they said before', async () => {
    const v = await reviewed();
    mockApi.patch.mockRejectedValueOnce(server.workoutMovedOn()).mockRejectedValueOnce(server.alreadyRejected());
    await press(v, 'ai-builder-apply');
    expect(line(v)).toMatch(/changed on another screen/);
    await press(v, 'ai-builder-apply');
    expect(line(v)).toBe('This account cannot use Ask Roman on this workout.');
    expect(onApplied).not.toHaveBeenCalled();
  });

  it('two quick taps apply once, and nothing is taken out or turned down while the answer is on its way', async () => {
    let done!: (r: unknown) => void;
    const v = await reviewed();
    mockApi.patch.mockReturnValueOnce(new Promise((r) => { done = r; }));
    const button = v.getByTestId('ai-builder-apply');
    await act(async () => { fireEvent.press(button); fireEvent.press(button); });
    await press(v, 'ai-builder-discard');
    await press(v, 'ai-keep-c1');
    expect([applies().length, discards(), sets(v, 'c1'), !!v.getByText('Applying')]).toEqual([1, 0, '4 \u00d7 10', true]);
    await act(async () => done({ data: { status: 'approved', materialised_ref: 'plan-1' } }));
    expect([onApplied.mock.calls, v.queryByTestId('ai-builder-review')]).toEqual([[[null, 2]], null]);
  });

  it('the draft stands until the page has the workout as it is now', async () => {
    let laid!: () => void;
    onApplied.mockReturnValueOnce(new Promise<void>((r) => { laid = r; }));
    const v = await reviewed();
    await press(v, 'ai-builder-apply');
    expect([!!v.getByTestId('ai-builder-review'), !!v.getByText('Applying')]).toEqual([true, true]);
    await act(async () => laid());
    expect(v.queryByTestId('ai-builder-review')).toBeNull();
  });
});
