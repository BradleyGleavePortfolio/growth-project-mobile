/**
 * DRAFTS-ANSWERS-M: what became of Approve and Reject on Roman's drafts page, card by card.
 *
 * Each tap is one save in the app's mutation cache, by its draft's id: it runs while the coach answers another card, it
 * is still known when the page is left and opened again, and a sign-out empties it. A save that failed ends with its
 * sentence. One the server took, or had decided before, ends with the list read that began after it. Taken, its card
 * leaves the kept list at once; decided before, it is still being answered until that read, so it never stands there as
 * if nobody had tapped.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { hashKey, useMutation, useMutationState, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { coachAiExecutionApi } from '../../api/coachAiExecutionApi';
import type { AiActionDraftRow, ListPendingResponse } from '../../api/types/coachAiExecution';
import { COACH_AI_PENDING_DRAFTS_QUERY_KEY as LIST } from '../../hooks/usePendingAiDrafts';
import { isConnectionFailure } from '../../ui/states/QuietStates';

export type DraftDecision = 'approve' | 'reject';
/** On its way with one of the two, or failed with one sentence. */
export interface DraftAnswer { busy?: DraftDecision; failed?: string }
interface Tap { id: string; decision: DraftDecision }

const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';
const FOR_GOOD = 'This draft can no longer be approved. Reject it to clear the list.';
const NOT_WORKED = 'That did not work. Try again in a moment.';

const ANSWERS = ['coach-draft-answer'] as const;

/** The sentence for a refused or lost answer; null when the draft was decided before or is gone (backend ai-approval.service.ts, decide). */
function failureOf(err: unknown, decision: DraftDecision): string | null {
  if (isConnectionFailure(err)) return NO_ANSWER;
  const { status = 0, data } = (err as { response?: { status?: number; data?: { message?: unknown; error?: unknown } } } | null)?.response ?? {};
  if (status === 404) return null;
  if (status === 403 && /^Draft already /.test(String(data?.message))) return null;
  if (status === 409 && (data?.error === 'AI_DRAFT_ALREADY_DECIDED' || data?.error === 'AI_DRAFT_RACE_IN_FLIGHT')) return null;
  return decision === 'approve' && [400, 403, 409, 422].includes(status) ? FOR_GOOD : NOT_WORKED;
}

/** The list as the next read that lands brings it. */
const nextList = (qc: QueryClient) => new Promise<ListPendingResponse | undefined>((done) => {
  const stop = qc.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || e.query.queryHash !== hashKey(LIST) || e.action.type !== 'success' || e.action.manual) return;
    stop();
    done(e.query.state.data as ListPendingResponse | undefined);
  });
});

/** `rows`: the drafts the page holds now. What was said on a card goes with the card. */
export function useDraftAnswers(rows: readonly AiActionDraftRow[] | undefined) {
  const qc = useQueryClient();
  const { mutate } = useMutation({
    mutationKey: ANSWERS,
    gcTime: Infinity,
    mutationFn: async ({ id, decision }: Tap): Promise<string | null> => {
      let failed: string | null = null;
      let taken = false;
      try {
        await (decision === 'approve' ? coachAiExecutionApi.approveDraft(id) : coachAiExecutionApi.rejectDraft(id));
        taken = true;
      } catch (err) {
        failed = failureOf(err, decision);
      }
      const list = failed ? null : nextList(qc);
      // A read that began before this answer may still hold the draft: it is thrown away, also while the page is not in front.
      void qc.cancelQueries({ queryKey: LIST });
      // The list keeps the time of its last read: this is no look of the page.
      if (taken) {
        qc.setQueryData<ListPendingResponse>(LIST, (old) => old?.drafts && { ...old, drafts: old.drafts.filter((d) => d.id !== id) },
          { updatedAt: qc.getQueryState(LIST)?.dataUpdatedAt });
      }
      void qc.invalidateQueries({ queryKey: LIST });
      if (!list) return failed;
      return (await list)?.drafts?.some((d) => d.id === id) ? NOT_WORKED : null;
    },
  });
  const taps = useMutationState({
    filters: { mutationKey: ANSWERS },
    select: ({ state }) => ({ tap: state.variables as Tap | undefined, busy: state.status === 'pending', failed: state.data as string | null | undefined }),
  });
  // By draft, in the order of the taps: the last one counts.
  const answers = useMemo(() => new Map(taps.flatMap(({ tap, busy, failed }): [string, DraftAnswer][] =>
    (tap ? [[tap.id, busy ? { busy: tap.decision } : { failed: failed ?? undefined }]] : []))), [taps]);

  useEffect(() => {
    if (!rows) return;
    for (const m of qc.getMutationCache().findAll({ mutationKey: ANSWERS, predicate: ({ state }) => state.status !== 'pending' })) {
      if (!rows.some((d) => d.id === (m.state.variables as Tap | undefined)?.id)) qc.getMutationCache().remove(m);
    }
  }, [qc, rows, taps]);

  /** One answer at a time for one card. */
  const answer = useCallback((id: string, decision: DraftDecision) => {
    if (qc.isMutating({ mutationKey: ANSWERS, predicate: (m) => (m.state.variables as Tap | undefined)?.id === id })) return;
    mutate({ id, decision });
  }, [qc, mutate]);
  return { answers, answer };
}
