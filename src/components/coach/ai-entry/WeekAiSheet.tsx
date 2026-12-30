/**
 * AIB-6 — week-level Ask Roman from the program editor: "Progress this week with Roman" / "Make this a deload week".
 * One propose per filled day (max 7), in day order, under one shared staged reveal; cards grouped by day with keep toggles;
 * Apply sends each day's kept change ids (a day with none kept is discarded). Nothing changes before Apply.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { footerBottomPadding, useScreenInsets } from '../../../ui';
import { useReduceMotion } from '../../../screens/client/wearables/components/useReduceMotion';
import { DAY_LABELS, type ProgramDay } from '../../../api/programsApi';
import {
  aiBuilderApi, applyAnswer, toAiBuilderError, type AiBuilderChange, type AiBuilderErrorCode, type AiBuilderProposal, type AiBuilderStatus,
} from '../../../api/aiBuilderApi';
import type { SendAnswer } from '../../../lib/ai/draftAnswer';
import {
  AI_STAGES, appliedToast, APPLY_LOST, applyLabel, describeAiBuilderError, DRAFT_WORDS, droppedLine, formatRow, KIND_LABELS, noCreditsCopy, PAUSED_COPY, QUICK_ACTIONS,
  SCREENING_COPY, UNNAMED_CHANGE,
} from '../ai-builder/aiBuilderCopy';
import { fireAiHaptic } from '../ai-builder/useAiBuilder';
import { sentOf } from '../ai-builder/romanDraft';
import CoachExerciseName from '../workout-builder/CoachExerciseName';
import AiRefusalNotice from '../../ai/AiRefusalNotice';

export type WeekAiAction = 'progress' | 'deload';
export const WEEK_AI_TITLES: Record<WeekAiAction, string> = {
  progress: 'Progress this week with Roman',
  deload: 'Make this a deload week',
};
const MAX_DAYS = 7;
/** Per-day refusals that leave the other days worth asking; anything else stops the run. */
const PER_DAY: AiBuilderErrorCode[] = ['no_safe_proposal', 'stale', 'contract'];

/** `lost`: the changes sent with an Apply of this day whose answer did not arrive; they may stand in the workout. */
type DayResult = { day: ProgramDay; proposal?: AiBuilderProposal; error?: string; lost?: number };
type Props = {
  action: WeekAiAction; week: number; days: ProgramDay[]; status: AiBuilderStatus | null;
  onClose: () => void; onApplied: (changes: number, days: number) => void;
};

/** Same rule as the builder sheet: paused and not_configured (a server switch) read as paused. */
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

/** Change ids restart at c0 in every proposal (b#809), so a keep choice is keyed by the day's plan as well; approve still gets bare ids. */
const selKey = (day: ProgramDay, changeId: string) => `${day.plan_id}:${changeId}`;

const dayTitle = (d: ProgramDay) => `${DAY_LABELS[d.day_index] ?? `Day ${d.day_index + 1}`}: ${d.name}`;

export default function WeekAiSheet({ action, week, days, status, onClose, onApplied }: Props) {
  const { semanticColors: sc } = useTheme();
  const reduceMotion = useReduceMotion();
  const insets = useScreenInsets();
  const blocked = blockedCopy(status);
  const queue = useRef([...days].sort((a, b) => a.day_index - b.day_index).slice(0, MAX_DAYS)).current;
  const [phase, setPhase] = useState<'thinking' | 'review' | 'applying'>(blocked ? 'review' : 'thinking');
  const [answered, setAnswered] = useState(0);
  const [results, setResults] = useState<DayResult[]>([]);
  const [kept, setKept] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [romanOff, setRomanOff] = useState(false); // COACH-AI-CONSENT: the coach's own Roman is off; CAC-5 shows
  const [run, setRun] = useState(0); // the week is asked again after Allow
  const live = useRef(true);
  const busy = useRef(false); // one Apply at a time, also for two taps in one moment
  const scroll = useRef<ScrollView>(null);
  useEffect(() => () => void (live.current = false), []);

  useEffect(() => {
    if (blocked) return;
    void (async () => {
      fireAiHaptic('medium');
      const out: DayResult[] = [];
      for (const day of queue) {
        try {
          const proposal = await aiBuilderApi.propose({
            mode: 'edit', plan_id: day.plan_id, instruction: QUICK_ACTIONS[action].instruction, quick_action: action,
          });
          out.push({ day, proposal });
        } catch (err) {
          const e = toAiBuilderError(err);
          const copy = describeAiBuilderError(e.code, e.resetsAt);
          if (!PER_DAY.includes(e.code)) {
            if (live.current) setError(copy);
            if (live.current) setRomanOff(e.code === 'coach_consent_required');
            break;
          }
          out.push({ day, error: copy });
        }
        if (!live.current) return; // closed mid-run: unapplied drafts expire server-side, no plan changed
        setAnswered(out.length);
      }
      const ids = out.flatMap((r) => r.proposal?.changes.map((c) => selKey(r.day, c.change_id)) ?? []);
      setResults(out);
      setKept(Object.fromEntries(ids.map((id) => [id, true])));
      setPhase('review');
      if (out.some((r) => r.error) || !ids.length) fireAiHaptic('error');
      ids.slice(0, 5).forEach((_, i) => setTimeout(() => fireAiHaptic('light'), i * 60));
    })();
    // Runs once per sheet (again after Allow on CAC-5): the week and action are fixed while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  const askAgain = () => { setRomanOff(false); setError(null); setAnswered(0); setPhase('thinking'); setRun((r) => r + 1); };

  const pending = results.filter((r) => r.proposal);
  /** By the same rules as the builder: a new order goes only with all the others (ASK-ROMAN-BESIDE-M). */
  const accepted = (r: DayResult) => (r.proposal ? sentOf(r.proposal.changes, (id) => !!kept[selKey(r.day, id)]) : []);
  const n = pending.reduce((sum, r) => sum + accepted(r).length, 0);

  /** Turns the days that are left down. One whose lost Apply did arrive is told to the page, so it never shows an old workout. */
  const discardAll = async () => {
    const stood = await Promise.all(pending.map(async (r) => {
      const stands = !!r.proposal?.draft_id && (await quietDiscard(r.proposal.draft_id)) === 'sent';
      return stands ? r.lost ?? accepted(r).length : 0;
    }));
    const applied = stood.filter(Boolean);
    if (applied.length) onApplied(applied.reduce((sum, c) => sum + c, 0), applied.length);
  };
  const close = () => {
    if (phase === 'applying') return;
    if (pending.length) fireAiHaptic('warning');
    void discardAll();
    onClose();
  };
  const toggle = (id: string) => {
    fireAiHaptic(kept[id] ? 'warning' : 'selection');
    setKept((cur) => ({ ...cur, [id]: !cur[id] }));
  };

  const apply = async () => {
    if (phase !== 'review' || n === 0 || busy.current) return;
    busy.current = true;
    setPhase('applying');
    setError(null);
    let changes = 0;
    let applied = 0;
    const left: DayResult[] = [];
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
        } else if (answer === 'unknown') left.push({ ...r, lost: r.lost ?? ids.length }); // the proposal and its ticks stay
        else {
          const e = toAiBuilderError(err);
          left.push({ day: r.day, error: `Not changed. ${describeAiBuilderError(e.code, e.resetsAt)}` });
        }
      }
    }
    busy.current = false;
    if (!live.current) return;
    if (changes) onApplied(changes, applied);
    if (!left.length) {
      fireAiHaptic('success');
      return onClose();
    }
    fireAiHaptic('error');
    setResults(left);
    setPhase('review');
    const done = changes ? `${appliedToast(changes)} ` : '';
    if (left.some((r) => r.proposal)) setError(done + APPLY_LOST);
    else if (done) setError(`${done}The days below were not changed.`);
    scroll.current?.scrollTo({ y: 0, animated: false }); // the line stands on top; Apply stays pinned under the days
  };

  const screening = pending.some((r) => r.proposal?.screening_flag);
  return (
    <Modal visible transparent animationType={reduceMotion ? 'fade' : 'slide'} onRequestClose={close}>
      <View style={[styles.backdrop, { backgroundColor: sc.overlay }]}>
        <View testID="week-ai-sheet" style={[styles.sheet, { backgroundColor: sc.bgPrimary, borderColor: sc.border, paddingBottom: footerBottomPadding(insets.bottom) }]}>
          <View style={[styles.handle, { backgroundColor: sc.border }]} accessible={false} />
          <View style={styles.row}>
            <View style={styles.grow}>
              <Text accessibilityRole="header" style={[typography.h2, { color: sc.textPrimary }]}>{`Week ${week + 1}: ${WEEK_AI_TITLES[action]}`}</Text>
              <Text testID="week-ai-who" style={[typography.caption, { color: sc.textMuted }]}>Roman, AI assistant</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={12} disabled={phase === 'applying'}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
              <Text style={[typography.bodyMd, { color: sc.accentText }]}>Close</Text>
            </Pressable>
          </View>
          <ScrollView ref={scroll} contentContainerStyle={{ paddingBottom: spacing.lg }}>
            {blocked ? <Text testID="week-ai-blocked" style={[typography.body, { color: sc.textPrimary }]}>{blocked}</Text> : null}
            {phase === 'thinking' ? (
              <View testID="week-ai-thinking" accessibilityLiveRegion="polite" style={styles.stages}>
                <Text style={[typography.bodyMd, { color: sc.textPrimary }]}>
                  {`Day ${Math.min(answered + 1, queue.length)} of ${queue.length}: ${queue[answered] ? dayTitle(queue[answered]) : ''}`}
                </Text>
                {AI_STAGES.map((label) => <Text key={label} style={[typography.body, { color: sc.textMuted }]}>{label}</Text>)}
                <ActivityIndicator color={sc.accentText} accessibilityLabel="Asking Roman about each day" />
              </View>
            ) : null}
            {romanOff ? (
              <AiRefusalNotice refusal={{ kind: 'coach_consent_required' }} audience="coach" surface="draft" onRetry={askAgain} compact testID="week-ai-roman-off" />
            ) : error ? <Text testID="week-ai-error" accessibilityRole="alert" style={[typography.body, styles.alert, { color: sc.textPrimary, borderColor: sc.accentText }]}>{error}</Text> : null}
            {screening ? <Text style={[typography.body, styles.alert, { color: sc.textPrimary, borderColor: sc.accentText }]}>{SCREENING_COPY}</Text> : null}
            {phase !== 'thinking' ? results.map((r, di) => (
              <View key={r.day.plan_id} testID={`week-ai-day-${r.day.day_index}`} style={styles.day}>
                <Text accessibilityRole="header" style={[typography.bodyMd, { color: sc.textPrimary }]}>{dayTitle(r.day)}</Text>
                {r.error ? <Text style={[typography.caption, { color: sc.textMuted }]}>{r.error}</Text> : null}
                {r.proposal ? <Text style={[typography.caption, { color: sc.textMuted }]}>{r.proposal.summary}</Text> : null}
                {r.proposal?.changes.map((c, i) => (
                  <WeekChangeRow key={c.change_id} id={selKey(r.day, c.change_id)} change={c} kept={accepted(r).includes(c.change_id)} waits={!!kept[selKey(r.day, c.change_id)]}
                    delay={reduceMotion ? 0 : (di * 3 + i) * 60} reduceMotion={reduceMotion} onToggle={toggle} />
                ))}
                {r.proposal?.dropped.length ? (
                  <Text style={[typography.caption, { color: sc.textMuted }]}>{droppedLine(r.proposal.dropped.length, r.proposal.dropped[0]?.reason ?? null)}</Text>
                ) : null}
              </View>
            )) : null}
          </ScrollView>
          {pending.length ? (
            <View style={styles.row}>
              <Pressable testID="week-ai-discard" accessibilityRole="button" accessibilityLabel="Discard all suggestions" onPress={close}
                disabled={phase === 'applying'} style={({ pressed }) => [styles.button, styles.outline, { borderColor: sc.border }, pressed && styles.pressed]}>
                <Text style={[typography.bodyMd, { color: sc.textPrimary }]}>Discard</Text>
              </Pressable>
              <Pressable testID="week-ai-apply" accessibilityRole="button" accessibilityLabel={applyLabel(n)}
                accessibilityState={{ disabled: phase !== 'review' || !n }} disabled={phase !== 'review' || !n} onPress={() => void apply()}
                style={({ pressed }) => [styles.button, styles.grow, { backgroundColor: n ? sc.accent : sc.disabledBg }, pressed && styles.pressed]}>
                <Text style={[typography.bodyMd, { color: n ? sc.textOnAccent : sc.textOnDisabled }]}>{phase === 'applying' ? 'Applying' : applyLabel(n)}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

/** `waits`: it is wanted, and goes in again with the others it needs. */
type RowProps = { id: string; change: AiBuilderChange; kept: boolean; waits: boolean; delay: number; reduceMotion: boolean; onToggle: (id: string) => void };
function WeekChangeRow({ id, change, kept, waits, delay, reduceMotion, onToggle }: RowProps) {
  const { semanticColors: sc } = useTheme();
  const anim = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return anim.setValue(1);
    Animated.timing(anim, { toValue: 1, duration: 220, delay, useNativeDriver: true }).start();
  }, [anim, delay, reduceMotion]);
  const kind = KIND_LABELS[change.kind];
  const removedId = change.exercise ? null : change.before?.exercise_external_id; // b#809: exercise is null for remove/reorder/meta
  const name = change.exercise?.name ?? UNNAMED_CHANGE[change.kind] ?? 'Exercise';
  const titleStyle = [typography.bodyMd, styles.grow, { color: sc.textPrimary }, change.kind === 'removed' && styles.strike];
  const before = formatRow(change.before);
  const after = formatRow(change.after);
  const delta = before && after ? `${before} -> ${after}` : after || before;
  return (
    <Animated.View testID={`week-ai-change-${id}`} style={[styles.card, { borderColor: sc.border, opacity: anim }]}>
      <View style={styles.row}>
        <Text style={[typography.caption, styles.badge, { color: sc.accentText, borderColor: sc.accentText }]}>{kind}</Text>
        {removedId ? <CoachExerciseName id={removedId} fallback={removedId} prefix="" style={titleStyle} /> : <Text numberOfLines={2} style={titleStyle}>{name}</Text>}
        <Switch testID={`week-ai-keep-${id}`} value={kept} disabled={waits && !kept} onValueChange={() => onToggle(id)}
          accessibilityLabel={`Keep this change: ${kind} ${name}${delta ? `, ${delta}` : ''}. ${change.reason}`} />
      </View>
      {delta ? <Text style={[typography.body, { color: sc.textPrimary }]}>{delta}</Text> : null}
      <Text style={[typography.caption, { color: sc.textMuted }]}>{change.reason}</Text>
      {change.warnings.map((w) => <Text key={w} style={[typography.caption, { color: sc.textPrimary }]}>{`Warning: ${w}`}</Text>)}
      {!kept ? <Text style={[typography.caption, { color: sc.textMuted }]}>{waits ? DRAFT_WORDS.needsAll : 'Not applied.'}</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', minHeight: '50%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0, paddingHorizontal: layout.gutter, paddingTop: spacing.sm },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: radius.chip, marginBottom: spacing.md },
  pressed: { opacity: 0.7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  grow: { flex: 1 },
  stages: { gap: spacing.xs, marginVertical: spacing.md },
  alert: { borderLeftWidth: 3, paddingLeft: spacing.sm, marginVertical: spacing.sm },
  day: { gap: spacing.xs, marginBottom: spacing.md },
  close: { minHeight: 44, justifyContent: 'center' },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.md, gap: spacing.xs },
  badge: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  strike: { textDecorationLine: 'line-through' },
  button: { borderRadius: radius.button, minHeight: 48, justifyContent: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.lg, alignItems: 'center' },
  outline: { borderWidth: 1 },
});
