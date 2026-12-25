/** useAiBuilder (AIB-5): idle -> thinking (staged reveal) -> review -> applying. Nothing reaches the plan before Apply. */
import { useCallback, useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { aiBuilderApi, applyAnswer, toAiBuilderError, type AiBuilderInjuryArea, type AiBuilderProposal, type AiBuilderQuickAction, type AiBuilderRef, type AiBuilderStatus } from '../../../api/aiBuilderApi';
import { AI_STAGES, aiStages, APPLY_LOST, describeAiBuilderError, WAIT_FOR_SAVE_COPY } from './aiBuilderCopy';

export type AiHaptic = 'light' | 'medium' | 'success' | 'warning' | 'error' | 'selection';

/** Haptics are decoration: an unsupported device (web, simulator) must never break a tap. */
export function fireAiHaptic(kind: AiHaptic): void {
  void (async () => {
    try {
      const { ImpactFeedbackStyle: I, NotificationFeedbackType: N } = Haptics;
      await (kind === 'selection' ? Haptics.selectionAsync()
        : kind === 'light' || kind === 'medium' ? Haptics.impactAsync(kind === 'light' ? I.Light : I.Medium)
        : Haptics.notificationAsync(kind === 'success' ? N.Success : kind === 'warning' ? N.Warning : N.Error));
    } catch {
      // No haptic engine on this device: nothing to do.
    }
  })();
}

const AI_STAGE_MS = 700; // staged reveal step; card ticks capped at 5 per reveal

export interface UseAiBuilderArgs {
  planId: string | undefined;
  isBlank: boolean;
  prepare: () => Promise<{ ok: boolean; lockToken?: string }>; // land pending edits; ok=false while one is unsaved
  onApplied: (ref: AiBuilderRef, count: number) => void | Promise<void>; // fold the server copy into the screen
  clientId?: string; // job 6: the client's copy; the server checks the coach-client link and consent and uses that client's limits
}

export function useAiBuilder({ planId, isBlank, prepare, onApplied, clientId }: UseAiBuilderArgs) {
  // value null = route absent (404): the ONLY hide case. error = status unreadable: the entry stays visible with a retry.
  const [status, setStatus] = useState<{ loaded: boolean; value?: AiBuilderStatus | null; error?: string; checking?: boolean }>({ loaded: false });
  const live = useRef(true);
  const loadStatus = useCallback(() => {
    setStatus((s) => ({ ...s, checking: true }));
    void Promise.resolve().then(() => aiBuilderApi.getStatus()).then(
      (value) => live.current && setStatus({ loaded: true, value }),
      (err: unknown) => live.current && setStatus({ loaded: true, error: describeAiBuilderError(toAiBuilderError(err).code) }),
    );
  }, []);
  useEffect(() => {
    live.current = true;
    loadStatus();
    return () => void (live.current = false);
  }, [loadStatus]);

  const [phase, setPhase] = useState<'idle' | 'thinking' | 'review' | 'applying'>('idle');
  const [stage, setStage] = useState(0);
  const [stages, setStages] = useState<readonly string[]>(AI_STAGES); // U1: the labels match what the server screens for this ask
  const [proposal, setProposal] = useState<AiBuilderProposal | null>(null);
  const [kept, setKept] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [romanOff, setRomanOff] = useState(false); // COACH-AI-CONSENT: the coach's own Roman is off; the sheet shows CAC-5
  const run = useRef(0); // each ask and each discard starts the next one: a late answer of an older one writes nothing here
  const busy = useRef(false); // one ask or one Apply at a time, also for two taps in one moment
  const lost = useRef(0); // the changes sent with an Apply whose answer did not arrive; 0 = none
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopStages = useCallback(() => void (timer.current && clearInterval(timer.current)), []);
  useEffect(() => stopStages, [stopStages]);

  const fail = useCallback((err: unknown) => {
    const e = toAiBuilderError(err);
    fireAiHaptic('error');
    setError(describeAiBuilderError(e.code, e.resetsAt));
    setRomanOff(e.code === 'coach_consent_required');
  }, []);

  const propose = useCallback(
    async (args: { instruction: string; quickAction?: AiBuilderQuickAction; injuryArea?: AiBuilderInjuryArea }) => {
      if (!planId || busy.current) return;
      busy.current = true;
      const mine = ++run.current;
      lost.current = 0;
      fireAiHaptic('medium');
      setRomanOff(false);
      setError(null); setProposal(null); setPhase('thinking'); setStage(0); setStages(aiStages(!!args.injuryArea || !!clientId)); stopStages();
      timer.current = setInterval(() => setStage((s) => Math.min(s + 1, AI_STAGES.length - 1)), AI_STAGE_MS);
      try {
        const ready = await prepare();
        if (mine !== run.current) return;
        if (!ready.ok) {
          setError(WAIT_FOR_SAVE_COPY);
          return setPhase('idle');
        }
        const res = await aiBuilderApi.propose({
          mode: isBlank ? 'create' : 'edit', plan_id: planId, lock_token: ready.lockToken,
          instruction: args.instruction.trim(), quick_action: args.quickAction, injury_area: args.injuryArea, client_id: clientId,
        });
        if (mine !== run.current) { // closed meanwhile: nobody will see this proposal
          if (res.draft_id) await aiBuilderApi.discard(res.draft_id).catch(() => undefined);
          return;
        }
        setProposal(res);
        setKept(Object.fromEntries(res.changes.map((c) => [c.change_id, true])));
        setPhase('review');
        res.changes.slice(0, 5).forEach((_, i) => setTimeout(() => fireAiHaptic('light'), i * 60));
      } catch (err) {
        if (mine !== run.current) return;
        fail(err);
        setPhase('idle');
      } finally {
        if (mine === run.current) {
          stopStages();
          busy.current = false;
        }
      }
    },
    [planId, prepare, isBlank, stopStages, fail, clientId],
  );

  const toggle = useCallback((changeId: string) => {
    fireAiHaptic(kept[changeId] ? 'warning' : 'selection');
    setKept((cur) => ({ ...cur, [changeId]: !cur[changeId] }));
  }, [kept]);

  const acceptedIds = proposal ? proposal.changes.filter((c) => kept[c.change_id]).map((c) => c.change_id) : [];

  const apply = useCallback(async () => {
    if (!proposal?.draft_id || phase !== 'review' || acceptedIds.length === 0 || busy.current) return false;
    busy.current = true;
    setPhase('applying');
    setError(null);
    let ref: AiBuilderRef = null;
    let count = acceptedIds.length;
    try {
      ref = (await aiBuilderApi.apply(proposal.draft_id, acceptedIds)).materialised_ref ?? null;
    } catch (err) {
      const answer = applyAnswer(err, lost.current > 0);
      if (answer !== 'sent') {
        fail(err);
        if (answer === 'unknown') {
          lost.current ||= count;
          setError(APPLY_LOST);
        } else lost.current = 0;
        setPhase('review');
        return false;
      }
      count = lost.current || count; // the Apply before this one stands, with the ticks it was sent with
    } finally {
      busy.current = false;
    }
    fireAiHaptic('success');
    lost.current = 0;
    setProposal(null);
    setPhase('idle');
    await onApplied(ref, count);
    return true;
  }, [proposal, phase, acceptedIds, onApplied, fail]);

  /** Discard, or the sheet closed: also in the middle of an ask, whose answer is then turned down. */
  const discard = useCallback(async () => {
    fireAiHaptic('warning');
    const count = lost.current || acceptedIds.length;
    run.current += 1; busy.current = false; lost.current = 0; stopStages();
    setProposal(null); setPhase('idle'); setError(null);
    if (!proposal?.draft_id) return; // explain writes no draft: nothing to reject
    try {
      await aiBuilderApi.discard(proposal.draft_id);
    } catch (err) {
      // An Apply before it did arrive: the page reads the workout again. Any other failure leaves the draft pending
      // server-side (it expires).
      if (applyAnswer(err) === 'sent') await onApplied(null, count);
    }
  }, [proposal, acceptedIds, onApplied, stopStages]);

  return { visible: status.loaded && status.value !== null, status: status.value ?? null, statusError: status.error ?? null, checking: !!status.checking, retryStatus: loadStatus, phase, stage, stages, proposal, kept, acceptedIds, error, romanOff, propose, toggle, apply, discard };
}

export type AiBuilderController = ReturnType<typeof useAiBuilder>;
