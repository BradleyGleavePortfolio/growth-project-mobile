/**
 * DRAFTS-ANSWERS-M: what became of Approve and Decline on Roman's drafts page, card by card.
 *
 * Each tap is one save in the app's mutation cache, by its draft's id: it runs while the coach answers another card, it
 * is still known when the page is left and opened again, and a sign-out empties it. A save that failed ends with its
 * sentence. One the server took, or had decided before, ends with the list read that began after it. Taken, its card
 * leaves the kept list at once; decided before, it is still being answered until that read, so it never stands there as
 * if nobody had tapped.
 *
 * REFINE-2-3: how each answer ended is told to the page that is open then (answerEnded, useDoneLine), also when it was
 * tapped before the page was left. The plan changes' own cards (PathChangeDraftCard) tell theirs the same way.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { hashKey, useMutation, useMutationState, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { coachAiExecutionApi } from '../../api/coachAiExecutionApi';
import type { AiActionDraftRow, ListPendingResponse } from '../../api/types/coachAiExecution';
import { COACH_AI_PENDING_DRAFTS_QUERY_KEY as LIST } from '../../hooks/usePendingAiDrafts';
import { isConnectionFailure } from '../../ui/states/QuietStates';

export type DraftDecision = 'approve' | 'reject';
/** On its way with one of the two, or failed with one sentence. */
export interface DraftAnswer { busy?: DraftDecision; failed?: string }
/** `to`: the client's first name. */
interface Tap { id: string; decision: DraftDecision; to: string; tappedAt: number }

/** One answer has ended. `line`: what an approval the server took did; null for every other end. */
export interface AnswerEnd { id: string; tappedAt: number; line: string | null }
const hearers = new Set<(end: AnswerEnd) => void>();
export const answerEnded = (end: AnswerEnd): void => hearers.forEach((hear) => hear(end));

const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';
const FOR_GOOD = 'This draft can no longer be approved. Decline it to clear the list.';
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
    mutationFn: async ({ id, decision, to, tappedAt }: Tap): Promise<string | null> => {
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
      // An approved workout, meal plan or nudge reaches the client (backend materialisers): "Sent to" is true of all three.
      answerEnded({ id, tappedAt, line: taken && decision === 'approve' ? `Sent to ${to}` : null });
      if (!list) return failed;
      if (!(await list)?.drafts?.some((d) => d.id === id)) return null;
      answerEnded({ id, tappedAt, line: null });
      return NOT_WORKED;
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
  const answer = useCallback((id: string, decision: DraftDecision, to: string) => {
    if (qc.isMutating({ mutationKey: ANSWERS, predicate: (m) => (m.state.variables as Tap | undefined)?.id === id })) return;
    mutate({ id, decision, to, tappedAt: Date.now() });
  }, [qc, mutate]);
  return { answers, answer };
}

/**
 * The line for the last approval the server took, spoken once. It stays until an answer tapped after it came has ended,
 * or the page is left (`front` false); one answer's end takes back its own line too.
 */
export function useDoneLine(front: boolean): string | null {
  const [done, setDone] = useState<{ id: string; line: string; cameAt: number } | null>(null);
  useEffect(() => {
    if (!front) return undefined;
    const hear = ({ id, tappedAt, line }: AnswerEnd) => {
      if (line) AccessibilityInfo.announceForAccessibility(line);
      setDone((old) => (line ? { id, line, cameAt: Date.now() } : old && (old.id === id || old.cameAt <= tappedAt) ? null : old));
    };
    hearers.add(hear);
    return () => { hearers.delete(hear); setDone(null); };
  }, [front]);
  return done?.line ?? null;
}
