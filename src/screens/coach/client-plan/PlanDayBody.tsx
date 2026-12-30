/**
 * PLAN-DAY-PAGE-M: one day of one client under the green top, drawn from a draft (planDraft.ts), so that a day with the
 * coach's own unsent changes draws the same way (PLAN-DAY-SEND-M). No draft: a rest day, or the workouts to choose from.
 */
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, schemeCard, spacing, typography } from '../../../theme/tokens';
import { noteForClient } from '../../../utils/coach/exerciseNote';
import { prettifyExerciseName } from '../../../utils/workout/buildActiveWorkout';
import { coachLine, coachTakenOutLine, restSpoken, restWords, setsWords, weightWords } from '../../../utils/workout/changeLine';
import { TRAIN_COPY } from '../../client/train/TrainToday';
import { useCoachItalic, wsc } from '../../client/workouts/workoutStyleC';
import { blocksIn, canAdd, takenOut, wasOf, type DraftRow, type PlanDraft } from './planDraft';
import { keepsItsOwn, type LaterChoice } from './planLater';
import { MOVE, PUTS_BACK } from './planMove';
import type { PlanDay, PlanWeek } from './planTypes';
import { dayLine, letterAt, weekdayName, workoutName, workoutsOn } from './planWeek';
import { JUST_THIS_DAY, KEEPS_ITS_OWN, laterWords, leftOutWords, sentWords, TOO_MANY, type Reached } from './planSend';
import { getsOnDay } from './planWords';
import { WhichDaysCard } from './WhichDaysCard';

/** At the top of the day: there is something to send; it was sent; or the line of a request that did not save or took a change back. */
export type DayCard = 'unsent' | { sent: Reached } | { line: string } | null;
/** The later days the unsent change can go to as well. `set` null: just this day. `tooMany`: they could not all be named. */
export interface DayLater { choices: LaterChoice[]; set: LaterChoice | null; tooMany: boolean; onPick: (choice: LaterChoice | null) => void }
/** What a day that can be changed has to tap. `off`: a request is running. */
export interface DayTaps { off: boolean; onExercise: (key: string) => void; onNote: () => void; onAdd: () => void }

interface PlanDayBodyProps {
  week: PlanWeek; day: string;
  /** The open workout; null on a rest day and while one of two is still to be chosen. */
  draft: PlanDraft | null;
  first: string | null;
  names: Record<string, string>;
  onOpen: (workoutId: string) => void;
  card: DayCard;
  later: DayLater;
  onMessage: () => void;
  taps: DayTaps | null;
  /** PLAN-DAY-MOVE-M: the row that gives the workout another day; null where it cannot. */
  onMove: (() => void) | null;
  off: boolean;
}

/** How a workout ended, after its name or number where a day has two; an open one says nothing. */
const ending = (d: PlanDay): string => (d.state === 'done' ? ', done' : d.state === 'left_out' ? ', left out' : '');

export function PlanDayBody({ week, day, draft, first, names, onOpen, card, later, onMessage, taps, onMove, off }: PlanDayBodyProps) {
  const sc = useTheme().semanticColors;
  const on = workoutsOn(week, day);
  const quiet = { color: sc.textMuted };
  // Refused because the client left the day out: the card of the day says just that.
  const twice = draft?.day.state === 'left_out' && !!card && typeof card === 'object' && 'line' in card && card.line === leftOutWords(first);
  const title = draft ? workoutName(draft.day) : on.length ? `${weekdayName(day)} has ${on.length} workouts.` : 'Rest day';
  return (
    <View>
      <Text maxFontSizeMultiplier={1.3} style={[typography.eyebrow, s.eyebrow, quiet]}>{dayLine(day, week.today)}</Text>
      <View style={s.head}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[typography.h1, s.title, { color: sc.textPrimary }]} testID="plan-day-title">{title}</Text>
        {draft && taps ? (
          <Pressable onPress={taps.onNote} disabled={taps.off} accessibilityRole="button" style={[s.noteLink, taps.off && s.off]} testID="plan-note-open">
            <Text maxFontSizeMultiplier={1.6} style={[typography.bodySmall, s.strong, { color: sc.accentText }]}>{draft.note ? 'Edit note' : 'Add a note'}</Text>
          </Pressable>
        ) : null}
      </View>
      {draft ? (
        <>
          <View style={on.length > 1 && s.others}>
            {on.filter((w) => w.id !== draft.day.id).map((w) => (
              <Pressable key={w.id} onPress={() => onOpen(w.id)} accessibilityRole="button" accessibilityLabel={`Also on this day: ${workoutName(w)}${ending(w)}`} style={s.also}>
                <Text style={[typography.bodySmall, s.shrink, quiet]}>
                  Also on this day: <Text style={[s.strong, { color: sc.accentText }]}>{workoutName(w)}</Text>{ending(w)}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={sc.accentText} />
              </Pressable>
            ))}
          </View>
          <SendCard card={twice || (card === 'unsent' && later.choices.length) ? null : card} tooMany={later.tooMany} first={first} onMessage={onMessage} />
          {later.choices.length ? (
            <WhichDaysCard
              rows={[{ key: 'day', title: JUST_THIS_DAY }, ...later.choices.map((c) => ({ key: c.kind, ...laterWords(c, (id) => names[id] ?? prettifyExerciseName(id)) }))]}
              set={later.set?.kind ?? 'day'} onPick={(key) => later.onPick(later.choices.find((c) => c.kind === key) ?? null)}
              words={[...(keepsItsOwn(draft) ? [KEEPS_ITS_OWN] : []), getsOnDay(first)]} off={taps?.off === true}
            />
          ) : null}
          <StateCard day={draft.day} first={first} moves={!!onMove} />
          <Exercises draft={draft} first={first} names={names} taps={taps} onMove={onMove} off={off} />
        </>
      ) : <SendCard card={card} tooMany={false} first={first} onMessage={onMessage} />}
      {draft ? null : on.map((w, i) => {
        const count = `${TRAIN_COPY.exercises(w.exercises.length)}${ending(w)}`;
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

/** The words about sending the day, in one place at its top. */
function SendCard({ card, tooMany, first, onMessage }: { card: DayCard; tooMany: boolean; first: string | null; onMessage: () => void }) {
  const sc = useTheme().semanticColors;
  const text = [typography.bodySmall, { color: sc.textPrimary }];
  if (!card) return null;
  if (card === 'unsent' || 'line' in card) {
    return (
      <View style={[s.card, s.quiet, { backgroundColor: schemeCard.backgroundColor, borderColor: sc.border }]} testID="plan-send-card">
        {card === 'unsent' && tooMany ? <Text style={text}>{TOO_MANY}</Text> : null}
        <Text style={text}>{card === 'unsent' ? getsOnDay(first) : card.line}</Text>
      </View>
    );
  }
  const [title, ...lines] = sentWords(first, card.sent);
  const message = `Message ${first ?? 'your client'}`;
  return (
    <View style={[schemeCard, s.card, s.sent]} testID="plan-send-card">
      <Text style={[typography.h4, s.strong, { color: sc.textPrimary }]}>{title}</Text>
      {lines.map((l, i) => <Text key={l} style={[text, i > 0 && s.next]}>{l}</Text>)}
      <Pressable onPress={onMessage} accessibilityRole="button" accessibilityLabel={message} style={s.also}>
        <Text style={[typography.bodySmall, s.shrink, s.strong, { color: sc.accentText }]}>{message}</Text>
        <Ionicons name="chevron-forward" size={16} color={sc.accentText} />
      </Pressable>
    </View>
  );
}

/** Why a day is not to be changed. */
function StateCard({ day, first, moves }: { day: PlanDay; first: string | null; moves: boolean }) {
  const sc = useTheme().semanticColors;
  const text = [typography.bodySmall, { color: sc.textPrimary }];
  const Who = first ?? 'Your client';
  if (day.state !== 'done' && day.state !== 'left_out' && day.can_change) return null;
  return (
    <View style={[schemeCard, s.card]} testID="plan-day-card">
      {day.state === 'done' ? (
        <>
          <Text style={[typography.h4, { color: sc.textPrimary }]}>Done.</Text>
          <Text style={text}>{`${Who}'s latest workouts are under Recent workouts.`}</Text>
          {day.kept_earlier ? <Text style={[text, s.kept, { borderTopColor: sc.border }]}>{`${Who} trained the version from before your change.`}</Text> : null}
        </>
      ) : <Text style={text}>{day.state === 'left_out' ? leftOutWords(first) : 'This workout cannot be changed here.'}</Text>}
      {day.state === 'left_out' && moves ? <Text style={text}>{PUTS_BACK}</Text> : null}
    </View>
  );
}

/** The exercises with letters, as on the client's page, with the marks of what is changed for this client. */
function Exercises({ draft, first, names, taps, onMove, off }: Pick<PlanDayBodyProps, 'first' | 'names' | 'taps' | 'onMove' | 'off'> & { draft: PlanDraft }) {
  const sc = useTheme().semanticColors;
  const gone = useMemo(() => takenOut(draft), [draft]);
  const known = (id: string): string | undefined => names[id];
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
              {rows.map((r) => (
                <Exercise
                  key={r.key} row={r} name={nameOf(r)} inner={superset} mark={coachLine(r, { was: wasOf(draft, r), added: r.added }, first, known)}
                  onPress={taps ? () => taps.onExercise(r.key) : null} off={taps?.off === true}
                />
              ))}
            </View>
          </View>
        );
      })}
      {out ? <Text style={[typography.bodySmall, s.out, { borderTopColor: sc.border, color: sc.textPrimary }]}>{out}</Text> : null}
      {(taps && canAdd(draft)) || onMove ? (
        <View style={[s.rows, { borderTopColor: sc.border }]}>
          {taps && canAdd(draft) ? <Row icon="add" size={22} label="Add exercise" color={sc.accentText} onPress={taps.onAdd} off={taps.off} /> : null}
          {onMove ? <Row icon="calendar-outline" size={20} label={MOVE} color={sc.textPrimary} onPress={onMove} off={off} /> : null}
        </View>
      ) : null}
    </View>
  );
}

interface RowProps { icon: 'add' | 'calendar-outline'; size: number; label: string; color: string; onPress: () => void; off: boolean }
const Row = ({ icon, size, label, color, onPress, off }: RowProps) => (
  <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={label} style={[s.row, off && s.off]}>
    <View style={s.sign}><Ionicons name={icon} size={size} color={color} /></View>
    <Text style={[typography.bodySmall, s.shrink, s.strong, { color }]}>{label}</Text>
  </Pressable>
);

interface ExerciseProps { row: DraftRow; name: string; inner: boolean; mark: ReturnType<typeof coachLine>; onPress: (() => void) | null; off: boolean }
/** One exercise, said in one piece; a button of its own where the day can be changed. */
function Exercise({ row, name, inner, mark, onPress, off }: ExerciseProps) {
  const sc = useTheme().semanticColors;
  const italic = useCoachItalic();
  const sets = setsWords(row);
  const weight = row.weight_lbs ? weightWords(row.weight_lbs) : null;
  const note = noteForClient(row.notes);
  const said = [[name, sets.spoken, weight?.spoken, restSpoken(row.rest_seconds)].filter(Boolean).join(', '), note, mark?.spoken];
  const label = said.filter(Boolean).map((t) => t?.replace(/\.$/, '')).join('. ');
  const look = mark && [schemeCard, s.changed, inner && s.changedInner];
  const lines = (
    <>
      <Text style={[inner ? typography.bodySmall : typography.h4, inner && s.strong, { color: sc.textPrimary }]}>{name}</Text>
      <Text style={[typography.bodySmall, s.numbers, { color: sc.textMuted }]}>
        <Text style={[s.strong, { color: sc.textPrimary }]}>{sets.shown}</Text>
        {`${weight ? ` · ${weight.shown}` : ''} · ${restWords(row.rest_seconds)}`}
      </Text>
      {note ? <Text style={[typography.h3, italic, { color: sc.textPrimary }]}>{note}</Text> : null}
      {mark ? <Text style={[typography.bodySmall, s.strong, { color: sc.accentText }]}>{mark.shown}</Text> : null}
    </>
  );
  if (!onPress) return <View accessible accessibilityLabel={label} style={look}>{lines}</View>;
  return <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={label} style={[s.tap, look]}>{lines}</Pressable>;
}

const s = StyleSheet.create({
  grow: { flex: 1 },
  shrink: { flexShrink: 1 },
  strong: { fontFamily: 'Inter_600SemiBold' },
  numbers: { fontVariant: ['tabular-nums'] },
  eyebrow: { marginTop: spacing.lg },
  // A long name takes the line for itself and the note's button turns under it: words that may shrink would never turn.
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, marginBottom: spacing.xs },
  title: { flexGrow: 1, flexShrink: 0, maxWidth: '100%' },
  noteLink: { minHeight: layout.touchMin, justifyContent: 'flex-end', paddingBottom: spacing.sm }, // on the line of a one-line name
  off: { opacity: 0.38 },
  others: { marginTop: -spacing.sm },
  also: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: layout.touchMin },
  card: { borderRadius: radius.card, paddingVertical: 14, paddingHorizontal: spacing.lg, marginTop: spacing.xs, marginBottom: spacing.md },
  quiet: { borderWidth: 1, paddingVertical: 11 },
  next: { marginTop: 6 },
  sent: { paddingBottom: spacing.xs }, // the button under the words has its own room
  tap: { minHeight: layout.touchMin },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: wsc.letterGap, minHeight: layout.touchMin },
  sign: { width: wsc.letterChip, alignItems: 'center' },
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
