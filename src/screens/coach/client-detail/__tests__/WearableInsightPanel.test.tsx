/**
 * WearableInsightPanel — coach AI panel component tests (PR-HK-5a).
 *
 * The data hooks are mocked so each render path is deterministic. Covers:
 *   - loading skeleton (anti-spinner, R0),
 *   - empty branch literal copy + secondary line, NO confidence chip,
 *   - error branch sanitized copy + Retry,
 *   - expanded state renders all four fields + confidence chip label/%,
 *   - review sheet: open / edit-detection / dismiss,
 *   - what is sent is what the box holds: Roman's exact text is the only
 *     `approve`, any other byte is an `edit` (b#1058 OPERATOR RULING 2),
 *   - approve 'ok' → panel replaced by the forward hook; dismiss 'ok' → sheet
 *     closes and the card folds, with no "Sent" claim,
 *   - the server refusing an approve whose text is not Roman's (400) → the
 *     existing error line,
 *   - approve failure (e.g. 404 from a deploy/route regression) → sheet stays
 *     open and surfaces sanitized, recoverable error copy + a Retry CTA,
 *   - no banned strings.
 */

import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { render, fireEvent, waitFor, within } from '@testing-library/react-native';

const mockUseCoachInsight = jest.fn();
const mockMutate = jest.fn();
const mockUseApproveDraft = jest.fn();

jest.mock('../../../../hooks/useWearableInsight', () => ({
  useCoachInsight: (args: unknown) => mockUseCoachInsight(args),
  useApproveDraft: () => mockUseApproveDraft(),
}));

import {
  makeAccessibilitySubscription,
} from '../../../client/wearables/testSupport/accessibilityMocks';
import { WearableInsightPanel } from '../WearableInsightPanel';
import type { CoachInsight, EmptyInsight } from '../../../../api/wearableInsightsApi';

function fullInsight(overrides: Partial<CoachInsight> = {}): CoachInsight {
  return {
    observation: 'Deep sleep down 40% vs baseline this week',
    hypothesis: 'Possibly light exposure or late caffeine',
    suggested_action: 'Ask about evening routine changes',
    suggested_message_draft:
      'Hey, noticed your deep sleep dipped — anything change in your evenings recently? Happy to help you tweak the wind-down.',
    confidence_level: 'fairly_sure',
    source_metrics: ['SLEEP_DEEP_MIN', 'HRV_MS'],
    ...overrides,
  };
}

function emptyInsight(): EmptyInsight {
  return {
    observation: 'Not enough data yet — keep syncing.',
    confidence_level: 'i_think',
    source_metrics: [],
    is_empty: true,
  };
}

function queryState(over: Record<string, unknown>) {
  return {
    data: undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
    ...over,
  };
}

function approveState(over: Record<string, unknown> = {}) {
  return { mutate: mockMutate, isPending: false, ...over };
}

beforeEach(() => {
  mockUseCoachInsight.mockReset();
  mockMutate.mockReset();
  mockUseApproveDraft.mockReset();
  mockUseApproveDraft.mockReturnValue(approveState());
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true); // reduce-motion ON → instant expand, deterministic
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockReturnValue(makeAccessibilitySubscription());
});

const baseProps = {
  side: 'coach' as const,
  bucket: 'SLEEP_RECOVERY' as const,
  clientId: 'client-1',
};

describe('loading / empty / error states', () => {
  it('renders a skeleton (not a spinner) while loading', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ isLoading: true }));
    const { getByTestId, queryByTestId } = await render(
      <WearableInsightPanel {...baseProps} />,
    );
    expect(getByTestId('coach-insight-loading')).toBeTruthy();
    expect(queryByTestId('coach-insight-panel')).toBeNull();
  });

  it('renders the literal empty copy + secondary line and NO confidence chip', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: emptyInsight() }));
    const { getByTestId, getByText, queryByTestId } = await render(
      <WearableInsightPanel {...baseProps} />,
    );
    expect(getByTestId('coach-insight-empty')).toBeTruthy();
    expect(getByText('Not enough data yet')).toBeTruthy(); // the coach does not sync
    expect(
      getByText('Once there are about 3 days of data, Roman will flag patterns.'),
    ).toBeTruthy();
    expect(queryByTestId('coach-insight-confidence')).toBeNull();
  });

  it('renders sanitized error copy + Retry, and retry refetches', async () => {
    const refetch = jest.fn();
    mockUseCoachInsight.mockReturnValue(
      queryState({ isError: true, error: new Error('boom'), refetch }),
    );
    const { getByTestId } = await render(<WearableInsightPanel {...baseProps} />);
    expect(getByTestId('coach-insight-error')).toBeTruthy();
    await fireEvent.press(getByTestId('coach-insight-retry'));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("Roman's name and face (ASK-ROMAN-WORDS-M)", () => {
  it('while it loads and when it is there, a screen reader hears Roman, and the face stands in the star sign\'s place', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ isLoading: true }));
    const { getByTestId, rerender } = await render(<WearableInsightPanel {...baseProps} />);
    expect(getByTestId('coach-insight-loading').props.accessibilityLabel).toBe("Loading Roman's insight");
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    await rerender(<WearableInsightPanel {...baseProps} />);
    const panel = getByTestId('coach-insight-panel');
    expect(panel.props.accessibilityLabel).toMatch(/^Roman's insight, .+, tap to expand$/);
    expect(within(panel).getByTestId('roman-face', { includeHiddenElements: true })).toBeTruthy();
    expect(JSON.stringify((panel as unknown as { toJSON: () => unknown }).toJSON())).not.toMatch(/sparkles/);
  });
});

describe('expanded state', () => {
  it('reveals all four fields and the confidence chip label + percentage', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    const { getByTestId, getByText, queryByTestId } = await render(
      <WearableInsightPanel {...baseProps} />,
    );
    // Confidence chip is always visible (collapsed).
    expect(getByText('Fairly sure (70%)')).toBeTruthy();
    // Collapsed: expanded block absent.
    expect(queryByTestId('coach-insight-expanded')).toBeNull();

    await fireEvent.press(getByTestId('coach-insight-panel'));

    expect(getByTestId('coach-insight-expanded')).toBeTruthy();
    // WEAR-AI-LABELS: a plain label, never the internal field name "Hypothesis".
    expect(getByText('Possible reason')).toBeTruthy();
    expect(getByText('Possibly light exposure or late caffeine')).toBeTruthy();
    expect(getByText('Ask about evening routine changes')).toBeTruthy();
    expect(getByText(/noticed your deep sleep dipped/)).toBeTruthy();
    expect(getByTestId('coach-insight-review-cta')).toBeTruthy();
    // SPEAK-13: open, its two buttons stand beside what is spoken as one element, and nobody is told to open it.
    for (const name of ['coach-insight-readmore', 'coach-insight-review-cta']) {
      for (let up = getByTestId(name).parent; up; up = up.parent) expect(up.props.accessible).not.toBe(true);
    }
    expect(getByTestId('coach-insight-panel').props.accessibilityLabel).toMatch(/^Roman's insight, [^,]+, [^]+(?<!, tap to expand)$/);
  });
});

describe('review sheet', () => {
  async function openSheet() {
    const utils = await render(<WearableInsightPanel {...baseProps} />);
    await fireEvent.press(utils.getByTestId('coach-insight-panel'));
    await fireEvent.press(utils.getByTestId('coach-insight-review-cta'));
    return utils;
  }

  it('opens with the draft prefilled and dismiss calls the mutation with action dismiss', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    const { getByTestId } = await openSheet();
    expect(getByTestId('coach-insight-draft-input').props.value).toContain(
      'noticed your deep sleep dipped',
    );
    await fireEvent.press(getByTestId('coach-insight-dismiss'));
    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'dismiss', draftBody: '' }),
      expect.any(Object),
    );
  });

  it('enables Edit-then-send only after the text is edited', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    const { getByTestId } = await openSheet();
    const editBtn = getByTestId('coach-insight-edit-send');
    expect(editBtn.props.accessibilityState.disabled).toBe(true);

    await fireEvent.changeText(
      getByTestId('coach-insight-draft-input'),
      'A clearly different message from the coach',
    );
    expect(
      getByTestId('coach-insight-edit-send').props.accessibilityState.disabled,
    ).toBe(false);
  });

  // One rule for every send path: Roman's text byte for byte is the only
  // `approve`; any other byte is the coach's `edit`, sent exactly as typed.
  const ORIGINAL = fullInsight().suggested_message_draft;
  it.each([
    ['unchanged', ORIGINAL, 'approve'],
    ['with a trailing space', `${ORIGINAL} `, 'edit'],
    ['with a leading line break', `\n${ORIGINAL}`, 'edit'],
    ['with one word changed', ORIGINAL.replace('Hey', 'Hi'), 'edit'],
  ] as const)('text %s: only %s can send, with exactly that text', async (_case, text, action) => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    const { getByTestId } = await openSheet();
    await fireEvent.changeText(getByTestId('coach-insight-draft-input'), text);
    const approveBtn = getByTestId('coach-insight-approve');
    const editBtn = getByTestId('coach-insight-edit-send');
    expect(approveBtn.props.accessibilityState.disabled).toBe(action !== 'approve');
    expect(editBtn.props.accessibilityState.disabled).toBe(action !== 'edit');

    await fireEvent.press(approveBtn);
    await fireEvent.press(editBtn);
    expect(mockMutate).toHaveBeenCalledTimes(1);
    expect(mockMutate.mock.calls[0][0]).toEqual({
      clientId: 'client-1',
      bucket: 'SLEEP_RECOVERY',
      action,
      draftBody: text,
    });
  });

  it('a successful dismiss closes the sheet and folds the card, never claiming a send', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    mockMutate.mockImplementation((_vars, opts) => {
      opts.onSuccess({
        status: 'ok',
        draft_id: '11111111-1111-1111-1111-111111111111',
        materialised_at: '2026-05-20T10:00:00Z',
      });
    });
    const { getByTestId, queryByTestId, queryByText } = await openSheet();
    await fireEvent.press(getByTestId('coach-insight-dismiss'));
    await waitFor(() => expect(queryByTestId('coach-insight-draft-input')).toBeNull());
    expect(queryByTestId('coach-insight-sent')).toBeNull();
    expect(queryByText(/^Sent to/)).toBeNull();
    expect(getByTestId('coach-insight-panel').props.accessibilityState.expanded).toBe(false);
    expect(queryByTestId('coach-insight-expanded')).toBeNull();
  });

  it("the server refusing an approve whose text is not Roman's (400), and the read brings nothing new: the existing error line", async () => {
    const refetch = jest.fn(async () => ({ data: fullInsight(), isError: false }));
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight(), refetch }));
    const mismatch = Object.assign(new Error('Request failed with status code 400'), {
      isAxiosError: true,
      response: { status: 400, data: { error: 'WEARABLE_SUGGESTION_MISMATCH' } },
    });
    mockMutate.mockImplementation((_vars, opts) => {
      opts.onError(mismatch);
    });
    const { getByTestId, getByText, queryByTestId } = await openSheet();
    await fireEvent.press(getByTestId('coach-insight-approve'));
    await waitFor(() => expect(getByTestId('coach-insight-sheet-error')).toBeTruthy());
    expect(getByText("Couldn't send right now. Try again.")).toBeTruthy();
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(getByTestId('coach-insight-draft-input')).toBeTruthy();
    expect(queryByTestId('coach-insight-sent')).toBeNull();
  });

  it('Approve & send sends the ORIGINAL body with action approve', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    const { getByTestId } = await openSheet();
    await fireEvent.press(getByTestId('coach-insight-approve'));
    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'approve',
        draftBody: fullInsight().suggested_message_draft,
      }),
      expect.any(Object),
    );
  });

  it('on ok result, replaces the panel with the forward hook', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    // Drive the mutation's onSuccess with an ok response.
    mockMutate.mockImplementation((_vars, opts) => {
      opts.onSuccess({
        status: 'ok',
        draft_id: '11111111-1111-1111-1111-111111111111',
        materialised_at: '2026-05-20T10:00:00Z',
      });
    });
    const { getByTestId, getByText, unmount } = await openSheet();
    await fireEvent.press(getByTestId('coach-insight-approve'));
    await waitFor(() => expect(getByTestId('coach-insight-sent')).toBeTruthy());
    expect(getByText('Sent to your client')).toBeTruthy();
    // Unmount clears the forward-hook timer (no dangling handle, #32).
    unmount();
  });

  it('on a 404 (HK-6a live: a real failure, not a fallback), surfaces recoverable error + retry, sheet stays open', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    // Simulate the api propagating a 404 axios error (deploy/route regression)
    // — it must reach onError, NOT be coerced into a success that closes the
    // sheet.
    const notFound = Object.assign(new Error('Request failed with status code 404'), {
      isAxiosError: true,
      response: { status: 404 },
    });
    mockMutate.mockImplementation((_vars, opts) => {
      opts.onError(notFound);
    });
    const { getByTestId, getByText, queryByTestId } = await openSheet();
    await fireEvent.press(getByTestId('coach-insight-approve'));
    await waitFor(() =>
      expect(getByTestId('coach-insight-sheet-error')).toBeTruthy(),
    );
    // Generic, recoverable copy — never raw internals, never a fake success.
    expect(getByText("Couldn't send right now. Try again.")).toBeTruthy();
    expect(getByTestId('coach-insight-sheet-retry')).toBeTruthy();
    // The sheet stays open (forward-hook "sent" surface NOT shown).
    expect(queryByTestId('coach-insight-sent')).toBeNull();
    // Primary CTA is re-enabled (not stuck disabled) so the coach can retry.
    expect(
      getByTestId('coach-insight-approve').props.accessibilityState.disabled,
    ).toBe(false);
  });

  // ROMAN-REFUSED-M: a send without an answer may have gone, so it has no Retry any more (wearableInsightLost.test.tsx).
  it('on an approve with no answer, says that it may have gone, with no retry', async () => {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    mockMutate.mockImplementation((_vars, opts) => {
      opts.onError(new Error('network blew up'));
    });
    const { getByTestId, queryByTestId } = await openSheet();
    await fireEvent.press(getByTestId('coach-insight-approve'));
    await waitFor(() =>
      expect(getByTestId('coach-insight-sheet-error')).toBeTruthy(),
    );
    expect(queryByTestId('coach-insight-sheet-retry')).toBeNull();
  });
});

describe('Retry semantics (F4 — replay the failed action + its body)', () => {
  /** Open the sheet, with the first mutate attempt failing via onError. */
  async function openSheetWithFailingFirstAttempt() {
    mockUseCoachInsight.mockReturnValue(queryState({ data: fullInsight() }));
    // First attempt is refused (a send with no answer has no Retry); later attempts succeed quietly (no further onError).
    mockMutate.mockImplementationOnce((_vars, opts) => {
      opts.onError(Object.assign(new Error('Request failed with status code 429'), { isAxiosError: true, response: { status: 429 } }));
    });
    const utils = await render(<WearableInsightPanel {...baseProps} />);
    await fireEvent.press(utils.getByTestId('coach-insight-panel'));
    await fireEvent.press(utils.getByTestId('coach-insight-review-cta'));
    return utils;
  }

  it('Approve fails → user edits the body → Retry replays approve with the ORIGINAL body', async () => {
    const { getByTestId } = await openSheetWithFailingFirstAttempt();
    const original = fullInsight().suggested_message_draft;

    await fireEvent.press(getByTestId('coach-insight-approve'));
    await waitFor(() =>
      expect(getByTestId('coach-insight-sheet-error')).toBeTruthy(),
    );

    // User edits the draft AFTER the failure — Retry must NOT pick this up.
    await fireEvent.changeText(
      getByTestId('coach-insight-draft-input'),
      'A totally different message typed after the failure',
    );

    await fireEvent.press(getByTestId('coach-insight-sheet-retry'));

    expect(mockMutate).toHaveBeenCalledTimes(2);
    const secondCall = mockMutate.mock.calls[1][0];
    expect(secondCall.action).toBe('approve');
    expect(secondCall.draftBody).toBe(original);
  });

  it('Dismiss fails → Retry replays dismiss (NOT approve) with an empty body', async () => {
    const { getByTestId } = await openSheetWithFailingFirstAttempt();

    await fireEvent.press(getByTestId('coach-insight-dismiss'));
    await waitFor(() =>
      expect(getByTestId('coach-insight-sheet-error')).toBeTruthy(),
    );

    await fireEvent.press(getByTestId('coach-insight-sheet-retry'));

    expect(mockMutate).toHaveBeenCalledTimes(2);
    const secondCall = mockMutate.mock.calls[1][0];
    expect(secondCall.action).toBe('dismiss');
    expect(secondCall.draftBody).toBe('');
  });

  it('Edit fails → Retry replays edit with the body sent at failure time, not a later edit', async () => {
    const { getByTestId } = await openSheetWithFailingFirstAttempt();
    const bodyAtFailure = 'Edited message at the moment of the failed send';

    await fireEvent.changeText(
      getByTestId('coach-insight-draft-input'),
      bodyAtFailure,
    );
    await fireEvent.press(getByTestId('coach-insight-edit-send'));
    await waitFor(() =>
      expect(getByTestId('coach-insight-sheet-error')).toBeTruthy(),
    );

    // A further edit after the failure must not leak into the replay.
    await fireEvent.changeText(
      getByTestId('coach-insight-draft-input'),
      'Yet another edit made after the failure',
    );

    await fireEvent.press(getByTestId('coach-insight-sheet-retry'));

    expect(mockMutate).toHaveBeenCalledTimes(2);
    const secondCall = mockMutate.mock.calls[1][0];
    expect(secondCall.action).toBe('edit');
    expect(secondCall.draftBody).toBe(bodyAtFailure);
  });
});
