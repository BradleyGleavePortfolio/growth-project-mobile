/**
 * PLAN-DAY-PAGE-M: one day of one client under the green top, drawn from a draft (planDraft.ts), so that a day with the
 * coach's own unsent changes draws the same way (PLAN-DAY-SEND-M). No draft: a rest day, or the workouts to choose from.
 */
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useExerciseNames } from '../../../hooks/useExerciseNames';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, schemeCard, spacing, typography } from '../../../theme/tokens';
import { noteForClient } from '../../../utils/coach/exerciseNote';
import { prettifyExerciseName } from '../../../utils/workout/buildActiveWorkout';
import { coachLine, coachTakenOutLine, restSpoken, restWords, setsWords, weightWords, type NameOf } from '../../../utils/workout/changeLine';
import { TRAIN_COPY } from '../../client/train/TrainToday';
import { useCoachItalic, wsc } from '../../client/workouts/workoutStyleC';
import { blocksIn, takenOut, wasOf, type DraftRow, type PlanDraft } from './planDraft';
import type { PlanDay, PlanWeek } from './planTypes';
import { dayLine, letterAt, weekdayName, workoutName, workoutsOn } from './planWeek';

interface PlanDayBodyProps {
  week: PlanWeek; day: string;
  /** The open workout; null on a rest day and while one of two is still to be chosen. */
  draft: PlanDraft | null;
  first: string | null;
  onOpen: (workoutId: string) => void;
}

export function PlanDayBody({ week, day, draft, first, onOpen }: PlanDayBodyProps) {
  const sc = useTheme().semanticColors;
  const on = workoutsOn(week, day);
  const quiet = { color: sc.textMuted };
  const title = draft ? workoutName(draft.day) : on.length ? `${weekdayName(day)} has ${on.length} workouts.` : 'Rest day';
  return (
    <View>
      <Text maxFontSizeMultiplier={1.3} style={[typography.eyebrow, s.eyebrow, quiet]}>{dayLine(day, week.today)}</Text>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[typography.h1, s.title, { color: sc.textPrimary }]} testID="plan-day-title">{title}</Text>
      {draft ? (
        <>
          <View style={on.length > 1 && s.others}>
            {on.filter((w) => w.id !== draft.day.id).map((w) => (
              <Pressable key={w.id} onPress={() => onOpen(w.id)} accessibilityRole="button" accessibilityLabel={`Also on this day: ${workoutName(w)}`} style={s.also}>
                <Text style={[typography.bodySmall, s.shrink, quiet]}>
                  Also on this day: <Text style={[s.strong, { color: sc.accentText }]}>{workoutName(w)}</Text>
                </Text>
                <Ionicons name="chevron-forward" size={16} color={sc.accentText} />
              </Pressable>
            ))}
          </View>
          <StateCard day={draft.day} first={first} />
          <Exercises draft={draft} first={first} />
        </>
      ) : on.map((w, i) => {
        const count = TRAIN_COPY.exercises(w.exercises.length);
        return (
          <Pressable
            key={w.id} onPress={() => onOpen(w.id)} accessibilityRole="button" accessibilityLabel={`${workoutName(w)}, ${count}`}
            style={[s.pick, i === on.length - 1 && s.last, { borderColor: sc.border }]}
          >
            <View style={s.grow}>
              <Text style={[typography.h3, { color: sc.textPrimary }]}>{workoutName(w)}</Text>
              <Text style={[typography.bodySmall, quiet]}>{count}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={sc.textPrimary} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Why a day is not to be changed. */
function StateCard({ day, first }: { day: PlanDay; first: string | null }) {
  const sc = useTheme().semanticColors;
  const text = [typography.bodySmall, { color: sc.textPrimary }];
  const Who = first ?? 'Your client';
  if (day.state !== 'done' && day.state !== 'left_out' && day.can_change) return null;
  return (
    <View style={[schemeCard, s.card]} testID="plan-day-card">
      {day.state === 'done' ? (
        <>
          <Text style={[typography.h4, { color: sc.textPrimary }]}>Done.</Text>
          <Text style={text}>{`What ${first ?? 'your client'} did is under Recent workouts.`}</Text>
          {day.kept_earlier ? <Text style={[text, s.kept, { borderTopColor: sc.border }]}>{`${Who} trained the version from before your change.`}</Text> : null}
        </>
      ) : <Text style={text}>{day.state === 'left_out' ? `${Who} left this day out.` : 'This workout cannot be changed here.'}</Text>}
    </View>
  );
}

/** The exercises with letters, as on the client's page, with the marks of what is changed for this client. */
function Exercises({ draft, first }: { draft: PlanDraft; first: string | null }) {
  const sc = useTheme().semanticColors;
  const gone = useMemo(() => takenOut(draft), [draft]);
  const ids = useMemo(() => [...gone, ...draft.rows.flatMap((r) => [r.exercise_external_id, wasOf(draft, r)?.exercise_external_id ?? r.exercise_external_id])], [draft, gone]);
  const { names } = useExerciseNames(ids);
  const known: NameOf = (id) => names[id];
  const nameOf = (r: DraftRow) => names[r.exercise_external_id] ?? prettifyExerciseName(r.exercise_external_id);
  const out = coachTakenOutLine(gone, known, draft.rows.map((r) => r.exercise_external_id));
  return (
    <View>
      {blocksIn(draft.rows).map((rows, i) => {
        const superset = rows.length > 1;
        const joined = rows.map(nameOf).join(' + ');
        const rounds = TRAIN_COPY.rounds(Math.max(...rows.map((r) => r.sets)));
        return (
          <View key={rows[0].key} style={[s.block, { borderTopColor: sc.border }]} testID={`plan-block-${letterAt(i)}`}>
            <View style={[s.letter, { borderColor: sc.data.moss }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
              <Text maxFontSizeMultiplier={1.15} style={[typography.h3, { color: sc.textPrimary }]}>{letterAt(i)}</Text>
            </View>
            <View style={[s.grow, superset && s.inner]}>
              {superset ? (
                <View accessible accessibilityLabel={`${joined}, ${TRAIN_COPY.superset}, ${rounds}`}>
                  <Text style={[typography.h4, { color: sc.textPrimary }]}>{joined}</Text>
                  <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{`${TRAIN_COPY.superset} · `}<Text style={[s.strong, { color: sc.textPrimary }]}>{rounds}</Text></Text>
                </View>
              ) : null}
              {rows.map((r) => <Exercise key={r.key} row={r} name={nameOf(r)} inner={superset} mark={coachLine(r, { was: wasOf(draft, r), added: r.added }, first, known)} />)}
            </View>
          </View>
        );
      })}
      {out ? <Text style={[typography.bodySmall, s.out, { borderTopColor: sc.border, color: sc.textPrimary }]}>{out}</Text> : null}
    </View>
  );
}

/** One exercise, said in one piece. */
function Exercise({ row, name, inner, mark }: { row: DraftRow; name: string; inner: boolean; mark: ReturnType<typeof coachLine> }) {
  const sc = useTheme().semanticColors;
  const italic = useCoachItalic();
  const sets = setsWords(row);
  const weight = row.weight_lbs ? weightWords(row.weight_lbs) : null;
  const note = noteForClient(row.notes);
  const said = [[name, sets.spoken, weight?.spoken, restSpoken(row.rest_seconds)].filter(Boolean).join(', '), note, mark?.spoken];
  return (
    <View accessible accessibilityLabel={said.filter(Boolean).map((t) => t?.replace(/\.$/, '')).join('. ')} style={mark && [schemeCard, s.changed, inner && s.changedInner]}>
      <Text style={[inner ? typography.bodySmall : typography.h4, inner && s.strong, { color: sc.textPrimary }]}>{name}</Text>
      <Text style={[typography.bodySmall, s.numbers, { color: sc.textMuted }]}>
        <Text style={[s.strong, { color: sc.textPrimary }]}>{sets.shown}</Text>
        {`${weight ? ` · ${weight.shown}` : ''} · ${restWords(row.rest_seconds)}`}
      </Text>
      {note ? <Text style={[typography.h3, italic, { color: sc.textPrimary }]}>{note}</Text> : null}
      {mark ? <Text style={[typography.bodySmall, s.strong, { color: sc.accentText }]}>{mark.shown}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1 },
  shrink: { flexShrink: 1 },
  strong: { fontFamily: 'Inter_600SemiBold' },
  numbers: { fontVariant: ['tabular-nums'] },
  eyebrow: { marginTop: spacing.lg },
  title: { marginBottom: spacing.xs },
  others: { marginTop: -spacing.sm },
  also: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: layout.touchMin },
  card: { borderRadius: radius.card, paddingVertical: 14, paddingHorizontal: spacing.lg, marginTop: spacing.xs, marginBottom: spacing.md },
  kept: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: spacing.md, paddingTop: spacing.md },
  pick: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 78, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.md },
  last: { borderBottomWidth: StyleSheet.hairlineWidth },
  block: { flexDirection: 'row', alignItems: 'flex-start', gap: wsc.letterGap, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.md },
  letter: { width: wsc.letterChip, height: wsc.letterChip, borderRadius: radius.control, borderWidth: wsc.letterLine, alignItems: 'center', justifyContent: 'center' },
  inner: { gap: spacing.md },
  changed: {
    borderTopRightRadius: radius.card, borderBottomRightRadius: radius.card,
    marginLeft: -2, marginVertical: -spacing.sm, paddingVertical: 10, paddingLeft: 11, paddingRight: spacing.md,
  },
  changedInner: { marginVertical: 0 }, // the superset's own gap stands around it
  out: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 14, paddingLeft: wsc.letterChip + wsc.letterGap },
});
