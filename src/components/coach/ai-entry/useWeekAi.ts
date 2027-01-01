/**
 * ROMAN-WEEK (AIB-6, then ASK-ROMAN-BESIDE-M part 2): a whole week with Roman on the program's own page. One ask for each filled
 * day (7 at most), in day order; each day's answer is there as soon as it has come. Every day answers for itself: one that failed
 * leaves the others, one whose Apply got no answer keeps its draft and its choices. Nothing changes before Apply, and there is no
 * Undo for a whole week.
 */
import { useEffect, useRef, useState } from 'react';
import { aiBuilderApi, applyAnswer, toAiBuilderError, type AiBuilderErrorCode, type AiBuilderProposal, type AiBuilderStatus } from '../../../api/aiBuilderApi';
import type { ProgramDay } from '../../../api/programsApi';
import type { SendAnswer } from '../../../lib/ai/draftAnswer';
import { appliedToast, APPLY_LOST, describeAiBuilderError, noCreditsCopy, notChanged, PAUSED_COPY, QUICK_ACTIONS, WEEK_WORDS, weekApplied } from '../ai-builder/aiBuilderCopy';
import type { DraftShown } from '../ai-builder/RomanDraftRows';
import { sentOf } from '../ai-builder/romanDraft';
import { fireAiHaptic } from '../ai-builder/useAiBuilder';

export type WeekAiAction = 'progress' | 'deload';
const MAX_DAYS = 7;
/** Per-day refusals that leave the other days worth asking; anything else stops the run. */
const PER_DAY: AiBuilderErrorCode[] = ['no_safe_proposal', 'stale', 'contract'];
/** Roman rests from now on, not only for this ask. */
const RESTS: AiBuilderErrorCode[] = ['no_credits', 'paused', 'not_available'];

/** `lost`: the changes sent with an Apply of this day whose answer did not arrive; they may stand in the workout. */
export type WeekDay = { day: ProgramDay; proposal?: AiBuilderProposal; error?: string; lost?: number };

/** Same rule as the builder's strip: paused and not_configured (a server switch) read as paused. */
export function blockedCopy(status: AiBuilderStatus | null): string | null {
  const st = status?.state;
  if (st === 'paused' || st === 'not_configured') return PAUSED_COPY;
  return st === 'no_credits' ? noCreditsCopy(status?.credits.resets_at ?? null) : null;
}

/** Turns a day's draft down; 'sent' when its changes stand already, because an Apply before it did arrive, 'unknown' when
 * they may. Any other failed reject leaves the draft pending server-side (it expires). */
async function quietDiscard(draftId: string): Promise<SendAnswer> {
  try {
    await aiBuilderApi.discard(draftId);
    return 'notSent';
  } catch (err) {
    return applyAnswer(err, true);
  }
}

interface Args {
  days: ProgramDay[]; // of the whole program
  status: AiBuilderStatus | null;
  onApplied: (week: number) => void; // workouts of this week are other ones now: the page reads them again
}
export function useWeekAi({ days, status, onApplied }: Args) {
  const [week, setWeek] = useState<number | null>(null); // null: no strip
  const [action, setAction] = useState<WeekAiAction>('progress');
  const [phase, setPhase] = useState<'choosing' | 'thinking' | 'review' | 'applying' | 'done'>('choosing');
  const [queue, setQueue] = useState<ProgramDay[]>([]);
  const [results, setResults] = useState<WeekDay[]>([]);
  /** Change ids restart at c0 in every proposal (b#809), so a choice is kept by the day's plan as well; approve still gets bare ids. */
  const [kept, setKept] = useState<Record<string, Record<string, boolean>>>({});
  const [lastOut, setLastOut] = useState<{ name: string | null } | null>(null); // taken out last; null once one was put back
  const [error, setError] = useState<string | null>(null);
  const [resting, setResting] = useState<string | null>(null);
  const [romanOff, setRomanOff] = useState(false); // COACH-AI-CONSENT: the coach's own Roman is off; CAC-5 shows
  const [done, setDone] = useState<string | null>(null);
  const run = useRef(0); // each ask, each Discard and the page's end start the next one: a late answer of an older one writes nothing here
  const busy = useRef(false); // one ask or one Apply at a time, also for two taps in one moment
  const stand = useRef({ changes: 0, days: 0 }); // what this ask has put into the week so far
  useEffect(() => () => void (run.current += 1), []);

  const accepted = (r: WeekDay) => (r.proposal ? sentOf(r.proposal.changes, (id) => !!kept[r.day.plan_id]?.[id]) : []);
  const pending = results.filter((r) => r.proposal);
  const n = pending.reduce((sum, r) => sum + accepted(r).length, 0);

  const clear = () => { setQueue([]); setResults([]); setKept({}); setLastOut(null); setError(null); setRomanOff(false); setDone(null); };
  const open = (next: number) => { fireAiHaptic('light'); clear(); setWeek(next); setPhase('choosing'); };
  const close = () => { clear(); setWeek(null); };

  const ask = async (next: WeekAiAction) => {
    if (week === null || busy.current) return;
    busy.current = true;
    const mine = ++run.current;
    const asked = days.filter((d) => d.week_index === week).sort((a, b) => a.day_index - b.day_index).slice(0, MAX_DAYS);
    fireAiHaptic('medium');
    clear();
    stand.current = { changes: 0, days: 0 };
    setAction(next); setQueue(asked); setPhase('thinking');
    const out: WeekDay[] = [];
    for (const day of asked) {
      try {
        const proposal = await aiBuilderApi.propose({ mode: 'edit', plan_id: day.plan_id, instruction: QUICK_ACTIONS[next].instruction, quick_action: next });
        if (mine !== run.current) return void (proposal.draft_id && quietDiscard(proposal.draft_id)); // stopped meanwhile: nobody will see it
        out.push({ day, proposal });
        setKept((cur) => ({ ...cur, [day.plan_id]: Object.fromEntries(proposal.changes.map((c) => [c.change_id, true])) }));
        fireAiHaptic('light');
      } catch (err) {
        if (mine !== run.current) return;
        const e = toAiBuilderError(err);
        // The builder's own line for this tells the coach what else to write, and here is no field.
        const copy = e.code === 'no_safe_proposal' ? WEEK_WORDS.noSafe : describeAiBuilderError(e.code, e.resetsAt);
        fireAiHaptic('error');
        if (!PER_DAY.includes(e.code)) {
          setError(copy);
          setRomanOff(e.code === 'coach_consent_required');
          if (RESTS.includes(e.code)) setResting(copy);
          break;
        }
        out.push({ day, error: copy });
      }
      setResults([...out]);
    }
    busy.current = false;
    if (out.some((r) => r.proposal?.changes.length)) return setPhase('review');
    // Nothing to say yes to: the days say why, and the coach can ask again.
    out.forEach((r) => r.proposal?.draft_id && void quietDiscard(r.proposal.draft_id));
    setResults(out.map(({ day, proposal, error: why }) => ({ day, error: why ?? proposal?.summary })));
    setError((is) => is ?? WEEK_WORDS.none);
    setPhase('choosing');
  };

  const tell = (changes: number, applied: number) => {
    stand.current = { changes: stand.current.changes + changes, days: stand.current.days + applied };
    if (week !== null) onApplied(week);
  };
  /** The line that stays once all is settled; nothing was applied: the strip goes. */
  const settle = () => {
    if (week === null || !stand.current.changes) return close();
    clear();
    setDone(weekApplied(stand.current.changes, stand.current.days, week));
    setPhase('done');
  };

  /** Stop, Discard, or the page left. A day whose lost Apply did arrive is told to the page, so it never shows an old workout. */
  const discard = async () => {
    if (phase === 'applying') return;
    fireAiHaptic('warning');
    const mine = ++run.current;
    busy.current = false;
    settle();
    const stood = (await Promise.all(pending.map(async (r) => {
      const stands = !!r.proposal?.draft_id && (await quietDiscard(r.proposal.draft_id)) === 'sent';
      return stands ? r.lost ?? accepted(r).length : 0;
    }))).filter(Boolean);
    if (!stood.length) return;
    tell(stood.reduce((sum, c) => sum + c, 0), stood.length);
    if (mine === run.current) { setWeek(week); settle(); }
  };

  const apply = async () => {
    if (phase !== 'review' || n === 0 || busy.current) return;
    busy.current = true;
    const mine = run.current;
    setPhase('applying');
    setError(null);
    let changes = 0;
    let applied = 0;
    const left: WeekDay[] = [];
    for (const r of pending) {
      const ids = accepted(r);
      const draftId = r.proposal?.draft_id;
      if (!draftId) continue; // explain-only replies write no draft; week actions never send explain
      try {
        if (ids.length) await aiBuilderApi.apply(draftId, ids);
        else if ((await quietDiscard(draftId)) !== 'sent') continue;
        changes += ids.length || (r.lost ?? 0);
        applied += 1;
      } catch (err) {
        let answer = applyAnswer(err, r.lost !== undefined);
        // After a lost Apply the discard settles it: the server says "moved on" also when this one met the first at work.
        if (r.lost !== undefined && answer !== 'sent' && answer !== 'unknown') answer = await quietDiscard(draftId);
        if (answer === 'sent') {
          changes += r.lost ?? ids.length;
          applied += 1;
        } else if (answer === 'unknown') left.push({ ...r, lost: r.lost ?? ids.length }); // the proposal and its choices stay
        else {
          const e = toAiBuilderError(err);
          left.push({ day: r.day, error: `Not changed. ${describeAiBuilderError(e.code, e.resetsAt)}` });
        }
      }
    }
    busy.current = false;
    if (changes) tell(changes, applied);
    if (mine !== run.current) return; // the page is gone
    fireAiHaptic(left.length ? 'error' : 'success');
    if (!left.length) return settle();
    const so = changes ? `${appliedToast(changes)} ` : '';
    setResults(left);
    setLastOut(null);
    if (left.some((r) => r.proposal)) setPhase('review');
    // Refused days alone. Asked again, a week would take a second step on the days that did change.
    else setPhase(stand.current.changes ? 'done' : 'choosing');
    setError(so + (left.some((r) => r.proposal) ? APPLY_LOST : notChanged(left.length)));
  };

  const toggle = (r: WeekDay, id: string) => {
    if (busy.current) return;
    const plan = r.day.plan_id;
    const out = !!kept[plan]?.[id];
    const change = r.proposal?.changes.find((c) => c.change_id === id);
    fireAiHaptic(out ? 'warning' : 'selection');
    setLastOut(out ? { name: change?.kind === 'added' ? change.exercise?.name ?? null : null } : null);
    if (!pending.some((p) => p.lost)) setError(null); // "Tap Apply again" stays true
    setKept((cur) => ({ ...cur, [plan]: { ...cur[plan], [id]: !out } }));
  };

  const works = week !== null && (phase === 'thinking' || phase === 'review' || phase === 'applying');
  /** The day Roman is on now, by its plan. */
  const on = works && phase === 'thinking' ? queue[results.length]?.plan_id : undefined;
  const of = (planId: string | undefined) => (week === null ? undefined : results.find((r) => r.day.plan_id === planId));
  const draftOf = (r: WeekDay): DraftShown => ({
    proposal: r.proposal ?? null, phase: phase === 'applying' ? 'applying' : 'review', shown: r.proposal?.changes.length ?? 0, full: true,
    kept: kept[r.day.plan_id] ?? {}, isIn: (id) => accepted(r).includes(id), toggle: (id) => toggle(r, id),
  });
  return {
    week, action, phase, works, on, asked: queue.length, results, n, accepted, of, draftOf, lastOut, error, done, romanOff,
    blocked: blockedCopy(status) ?? resting, screening: pending.some((r) => r.proposal?.screening_flag), unanswered: pending.some((r) => r.lost !== undefined),
    open, close, ask, again: () => void ask(action), discard, apply,
  };
}
export type WeekAi = ReturnType<typeof useWeekAi>;
