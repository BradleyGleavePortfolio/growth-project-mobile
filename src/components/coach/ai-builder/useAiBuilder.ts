/**
 * useAiBuilder (AIB-5): idle -> thinking (staged reveal) -> review -> applying. Nothing reaches the plan before Apply.
 * ASK-ROMAN-BESIDE-M: in review the changes come in one after another (`shown`), and `acceptedIds` follows the rules of sentOf.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { aiBuilderApi, applyAnswer, toAiBuilderError, type AiBuilderInjuryArea, type AiBuilderProposal, type AiBuilderQuickAction, type AiBuilderRef, type AiBuilderStatus } from '../../../api/aiBuilderApi';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useReduceMotion } from '../../../screens/client/wearables/components/useReduceMotion';
import { AI_STAGES, aiStages, APPLY_LOST, describeAiBuilderError, WAIT_FOR_SAVE_COPY } from './aiBuilderCopy';
import { refsAfter, savedRefs, sentOf } from './romanDraft';

export type AiHaptic = 'light' | 'medium' | 'success' | 'warning' | 'error' | 'selection';

export function fireAiHaptic(kind: AiHaptic): void {
  void HapticService[kind === 'light' ? 'softImpact' : kind === 'medium' ? 'mediumImpact' : kind]();
}

const AI_STAGE_MS = 700; // staged reveal step; ticks capped at 5 per reveal
/** From one row of the draft to the next. The answer is whole by then, so a long one does not take longer than it must. */
export const rowStepMs = (rows: number) => (rows > 12 ? 150 : 200);

/** What the server calls the rows since the last Apply, by workout: Roman's own names, until the next save, which brings another token.
 * Without one of the two tokens (the page was opened again, or the answer was lost) the phone does not know. */
const appliedTo = new Map<string, { token?: string; refs: string[] | null }>();
function refsNow(planId: string, token: string | undefined, rows = 0): string[] | null {
  const last = appliedTo.get(planId);
  if (last && !(token && last.token)) return null;
  return last && last.token === token ? last.refs : savedRefs(rows);
}

export interface UseAiBuilderArgs {
  planId: string | undefined;
  isBlank: boolean;
  prepare: () => Promise<{ ok: boolean; lockToken?: string; rows?: number }>; // land pending edits; ok=false while one is unsaved. rows: how many exercises were saved
  onApplied: (ref: AiBuilderRef, count: number) => void | Promise<void>; // fold the server copy into the screen
  known?: AiBuilderStatus; // read by the page before this one: Roman stands there at once, and the status is read again
  held?: MutableRefObject<boolean>; // up from the tap that asks until the draft is gone: the page changes nothing meanwhile, also for two taps in one moment
  clientId?: string; // job 6: the client's copy; the server checks the coach-client link and consent and uses that client's limits
}

export function useAiBuilder({ planId, isBlank, prepare, onApplied, known, held, clientId }: UseAiBuilderArgs) {
  const reduceMotion = useReduceMotion();
  // value null = route absent (404): the ONLY hide case. error = status unreadable: the entry stays visible with a retry.
  const [status, setStatus] = useState<{ loaded: boolean; value?: AiBuilderStatus | null; error?: string; checking?: boolean }>({ loaded: !!known, value: known });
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

  const [phase, drawPhase] = useState<'idle' | 'thinking' | 'review' | 'applying'>('idle');
  const setPhase = useCallback((next: typeof phase) => {
    if (held) held.current = next !== 'idle';
    drawPhase(next);
  }, [held]);
  const [stage, setStage] = useState(0);
  const [stages, setStages] = useState<readonly string[]>(AI_STAGES); // U1: the labels match what the server screens for this ask
  const [proposal, setProposal] = useState<AiBuilderProposal | null>(null);
  const [refs, setRefs] = useState<string[] | null>(null); // the server's names of the rows this draft was made for
  const [kept, setKept] = useState<Record<string, boolean>>({});
  const [shown, setShown] = useState(0); // how many changes of the draft stand in the plan so far
  const [lastOut, setLastOut] = useState<string | null>(null); // the change that was taken out last; null once one was put back
  const [error, setError] = useState<string | null>(null);
  const [romanOff, setRomanOff] = useState(false); // COACH-AI-CONSENT: the coach's own Roman is off; the page shows CAC-5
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
    if (e.code === 'no_credits' || e.code === 'paused') loadStatus(); // Roman rests from now on, not only for this ask
  }, [loadStatus]);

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
        setRefs(refsNow(planId, ready.lockToken, ready.rows));
        setKept(Object.fromEntries(res.changes.map((c) => [c.change_id, true])));
        setLastOut(null);
        setShown(reduceMotion ? res.changes.length : Math.min(1, res.changes.length));
        setPhase('review');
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
    [planId, prepare, isBlank, stopStages, fail, setPhase, clientId, reduceMotion],
  );

  const all = proposal?.changes.length ?? 0;
  const full = shown >= all;
  // One change after another, each with a tick for the first five; without motion all at once.
  useEffect(() => {
    if (!proposal || !shown) return undefined;
    if (shown <= 5 || full) fireAiHaptic('light');
    if (full) return undefined;
    const next = setTimeout(() => setShown((s) => s + 1), rowStepMs(all));
    return () => clearTimeout(next);
  }, [proposal, shown, full, all]);

  const toggle = useCallback((changeId: string) => {
    if (busy.current) return;
    fireAiHaptic(kept[changeId] ? 'warning' : 'selection');
    setLastOut(kept[changeId] ? changeId : null);
    if (!lost.current) setError(null); // "Tap Apply again" stays true
    setKept((cur) => ({ ...cur, [changeId]: !cur[changeId] }));
  }, [kept]);

  const acceptedIds = useMemo(() => (proposal ? sentOf(proposal.changes, (id) => !!kept[id]) : []), [proposal, kept]);

  /** On the page already, and wanted. */
  const isIn = (id: string) => acceptedIds.includes(id) && !!proposal?.changes.slice(0, shown).some((c) => c.change_id === id);

  /** The changes stand in the workout; `ref` is empty when only a second answer said so, and then their ids are not known for sure. */
  const landed = useCallback((ref: AiBuilderRef, count: number) => {
    const sent = proposal?.changes.filter((c) => acceptedIds.includes(c.change_id)) ?? [];
    if (planId) appliedTo.set(planId, { token: ref?.lock_token, refs: ref && refs ? refsAfter(refs, sent) : null });
    return onApplied(ref, count);
  }, [proposal, acceptedIds, planId, refs, onApplied]);

  const apply = useCallback(async () => {
    if (!proposal?.draft_id || phase !== 'review' || !full || acceptedIds.length === 0 || busy.current) return false;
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
    await landed(ref, count); // the draft stands until the page has the workout as it is now
    setProposal(null);
    setPhase('idle');
    return true;
  }, [proposal, phase, full, acceptedIds, landed, fail, setPhase]);

  /** Discard, Stop, or the page left: also in the middle of an ask, whose answer is then turned down. */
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
      if (applyAnswer(err) === 'sent') await landed(null, count);
    }
  }, [proposal, acceptedIds, landed, stopStages, setPhase]);

  /** What Roman said has been read. */
  const hush = useCallback(() => { setError(null); setRomanOff(false); }, []);

  return { visible: status.loaded && status.value !== null, status: status.value ?? null, statusError: status.error ?? null, checking: !!status.checking, retryStatus: loadStatus, phase, stage, stages, proposal, refs, kept, shown, full, lastOut, isIn, acceptedIds, error, unanswered: error === APPLY_LOST, romanOff, propose, toggle, apply, discard, hush };
}

export type AiBuilderController = ReturnType<typeof useAiBuilder>;
