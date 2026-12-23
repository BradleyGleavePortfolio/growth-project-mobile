/**
 * PLAN-DAY-EXERCISE-M: one exercise of one day of a client's plan, over the tabs. Mounted for one visit. Whoever leaves it
 * in any way loses nothing and sends nothing: the day's page holds the draft and hears every change at once.
 *
 * A visit is ONE step for "Undo last change": each change is laid on the draft the page was opened with, never on the
 * change before it, so back at the first values the day gets that very draft again. Swap, an arrow and Remove are steps
 * of their own on top; after an arrow the page goes on from there. The rules are planDraft.ts's, none is added here.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Modal, Platform, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import StepperField from '../../../components/coach/workout-builder/StepperFieldM15placeforonlyone';
import HapticPressable from '../../../components/HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, schemeCard, spacing, typography, type SemanticTokens } from '../../../theme/tokens';
import { PrimaryButton, Screen, useWindowInsets } from '../../../ui';
import { noteRoom, noteToSave, readRowNote, type RowNote } from '../../../utils/coach/exerciseNote';
import { clientLine, restSpoken, restTrained, restWords, setsWords, weightWords, type NameOf, type Words } from '../../../utils/workout/changeLine';
import { useCoachItalic } from '../../client/workouts/workoutStyleC';
import ExerciseFindSheet from './ExerciseFindSheet';
import { canMove, canRemove, changeRow, moveRow, removeRow, roundsOf, SETS_MAX, swapRow, wasOf, type PlanDraft, type RowChange, type Way } from './planDraft';
import { getsOnExercise } from './planWords';

const LOAD_MAX = 2000; // the server's highest weight
/** The rest without its word, which stands beside it: "2:00". */
const restShown = (s: number): Words => (s === 0 ? { shown: 'none', spoken: 'none' } : { shown: restWords(s).slice(5), spoken: restSpoken(s).slice(5) });
const rowIn = (draft: PlanDraft, key: string) => draft.rows.find((r) => r.key === key);
const placeIn = (draft: PlanDraft, key: string) => `Exercise ${draft.rows.findIndex((r) => r.key === key) + 1} of ${draft.rows.length}`;
/** The row as it was read, or first given, when it holds the same exercise. */
const ownIn = (draft: PlanDraft, key: string) => {
  const row = rowIn(draft, key);
  const read = draft.day.exercises.find((r) => r.order === row?.from);
  return [read, read && { ...read, ...read.was }].filter((r) => r && r.exercise_external_id === row?.exercise_external_id);
};
/** What "none" is on this exercise: the 0 (body weight) it was read or first given with, on every other one null. */
function noWeight(draft: PlanDraft, key: string): number | null {
  const now = rowIn(draft, key)?.weight_lbs;
  if (!now) return now ?? null;
  return ownIn(draft, key).some((r) => r?.weight_lbs === 0) ? 0 : null;
}
/** The note's words, and apart from them the unit's word it begins with, also when the words were taken out before. */
function noteIn(draft: PlanDraft, key: string): RowNote {
  const notes = rowIn(draft, key)?.notes ?? null;
  return { ...readRowNote({ notes: notes ?? ownIn(draft, key)[0]?.notes ?? null }), ...(notes ? null : { notes }) };
}
/** How the page comes in. Null until the phone has said whether it wants less motion: until then it is not shown. */
function useEntrance() {
  const [entrance, setEntrance] = useState<'slide' | 'none' | null>(null);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((less) => setEntrance(less ? 'none' : 'slide'), () => setEntrance('slide'));
  }, []);
  return entrance;
}

/** `from`: what the changes of this visit are laid on. `now`: the day with them. */
interface Visit { from: PlanDraft; changed: RowChange; now: PlanDraft }
export interface PlanExercisePageProps {
  draft: PlanDraft;
  rowKey: string;
  letter: string;
  title: string; // the workout's name
  clientFirst: string | null;
  coachFirst: string | null;
  nameOf: NameOf; // undefined while the name loads
  onChange: (next: PlanDraft) => void;
  onClose: () => void;
}

export default function PlanExercisePage({ draft, rowKey, letter, title, clientFirst, coachFirst, nameOf, onChange, onClose }: PlanExercisePageProps) {
  const { semanticColors: sc } = useTheme();
  const windowTop = useWindowInsets().top;
  const { fontScale } = useWindowDimensions();
  const entrance = useEntrance();
  const italic = useCoachItalic();
  const [visit, setVisit] = useState<Visit>({ from: draft, changed: {}, now: draft });
  const latest = useRef(visit); // a second tap can come before the first one is drawn
  const row = rowIn(visit.now, rowKey);
  // The box keeps its own words: the draft trims them at every letter.
  const [note, setNote] = useState(() => noteIn(draft, rowKey));
  const [finding, setFinding] = useState(false);
  const picked = useRef(false);
  if (!row) return null;

  const go = (next: Visit) => {
    const before = latest.current.now;
    latest.current = next;
    setVisit(next);
    if (next.now !== before) onChange(next.now);
  };
  const change = (part: RowChange) => {
    const { from, changed: before } = latest.current;
    const { sets, ...others } = { ...before, ...part };
    // The rows of a superset can differ in their sets: they get one number only when that number changes.
    const changed = sets === undefined || sets === roundsOf(from, rowKey) ? others : { ...others, sets };
    go({ from, changed, now: changeRow(from, rowKey, changed) });
  };
  const move = (way: Way) => {
    const now = moveRow(latest.current.now, rowKey, way);
    if (now === latest.current.now) return;
    go({ from: now, changed: {}, now });
    AccessibilityInfo.announceForAccessibility(placeIn(now, rowKey));
  };
  const swap = (id: string) => {
    const now = swapRow(latest.current.now, rowKey, id);
    go({ from: now, changed: {}, now });
    setNote(noteIn(now, rowKey));
    setFinding(false);
    picked.current = true;
    if (Platform.OS !== 'ios') onClose(); // an iPhone closes a page only once the sheet over it has gone (onGone)
  };
  const remove = () => {
    onChange(removeRow(latest.current.now, rowKey));
    onClose();
  };

  const s = makeStyles(sc);
  const [ink, muted, forest] = [{ color: sc.textPrimary }, { color: sc.textMuted }, { color: sc.accentText }];
  const name = nameOf(row.exercise_external_id);
  const rounds = roundsOf(visit.now, rowKey);
  const timed = row.unit === 'seconds';
  const sees = `${clientFirst || 'Your client'} sees`;
  const superset = rounds === null ? null : `Superset · ${rounds} ${rounds === 1 ? 'round' : 'rounds'}`;
  const sets = setsWords(row);
  const weight = row.weight_lbs ? weightWords(row.weight_lbs) : null;
  const mark = clientLine(row, { was: wasOf(visit.now, row), added: row.added }, coachFirst, nameOf);
  const tile = (look: object) => <View style={[s.tile, look]}><Text maxFontSizeMultiplier={1.3} style={[s.letter, ink]}>{letter}</Text></View>;
  const lines = (n: number) => n * typography.body.lineHeight * fontScale + 2 * spacing.md + 2;
  const nameOr = (words: React.ReactElement, bar: object) =>
    (name ? words : <View testID="plan-exercise-no-name" accessible accessibilityLabel="Loading exercise names" style={[s.loading, bar]} />);
  const arrow = (way: Way) => {
    const on = canMove(visit.now, rowKey, way);
    return (
      <HapticPressable accessibilityRole="button" accessibilityLabel={`Move ${way}`} accessibilityState={{ disabled: !on }} disabled={!on}
        onPress={() => move(way)} style={[s.outlined, s.square, !on && s.off]}>
        <Ionicons name={`arrow-${way}`} size={20} color={sc.accentText} />
      </HapticPressable>
    );
  };
  const bar = ( // it does not scroll, so its words stop growing at 160 percent
    <View style={[s.bar, { paddingTop: windowTop + spacing.xs }]}>
      <HapticPressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={s.square}>
        <Ionicons name="chevron-back" size={26} color={sc.textOnAccent} />
      </HapticPressable>
      <View style={s.flex}>
        <Text numberOfLines={2} maxFontSizeMultiplier={1.6} style={[typography.h4, { color: sc.textOnAccent }]}>{title}</Text>
        <Text maxFontSizeMultiplier={1.6} style={[typography.bodySmall, { color: sc.textOnMastheadMuted }]}>{getsOnExercise(clientFirst)}</Text>
      </View>
    </View>
  );

  return (
    <Modal visible={entrance !== null} animationType={entrance ?? 'slide'} presentationStyle="fullScreen" statusBarTranslucent
      backdropColor={sc.bgPrimary} onRequestClose={onClose} testID="plan-exercise">
      <StatusBar style="light" />
      <Screen inModal edges={['bottom']} header={bar} contentStyle={s.content} testID="plan-exercise-page"
        footer={<PrimaryButton label="Done" onPress={onClose} testID="plan-exercise-done" />}>
        <View style={s.top}>
          <View style={s.pulled} />
          {tile(s.leaf)}
          {nameOr(<Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[typography.h1, s.flex, { color: sc.textOnAccent }]}>{name}</Text>, s.nameBar)}
        </View>
        <View style={s.body}>
          <View style={[s.line, s.countBy]}>
            <Text style={[typography.bodyMd, s.grow, ink]}>Count by</Text>
            <View style={s.segments}>
              {(['reps', 'seconds'] as const).map((unit, i) => (
                <HapticPressable key={unit} accessibilityRole="button" accessibilityState={{ selected: row.unit === unit }} onPress={() => change({ unit })}
                  style={[s.segment, i === 0 ? s.segmentFirst : s.segmentLast, row.unit === unit && { backgroundColor: sc.accent }]}>
                  <Text style={[typography.bodyMd, s.strong, { color: row.unit === unit ? sc.textOnAccent : sc.textPrimary }]}>{i === 0 ? 'Reps' : 'Seconds'}</Text>
                </HapticPressable>
              ))}
            </View>
          </View>
          <View style={s.steppers}>
            <StepperField closer label={rounds === null ? 'Sets' : 'Rounds'} spoken={rounds === null ? 'sets' : 'rounds'} sc={sc}
              value={rounds ?? row.sets} step={1} min={1} max={SETS_MAX} onChange={(n) => change({ sets: n })} />
            <StepperField closer label={timed ? 'Seconds' : 'Reps'} spoken={timed ? 'seconds' : 'reps'} sc={sc} divider
              value={row.reps_or_duration_seconds} step={timed ? 5 : 1} min={1} onChange={(n) => change({ reps_or_duration_seconds: n })} />
            <StepperField closer label="Load in lb" spoken="load" weight="Load in pounds" sc={sc} divider
              value={row.weight_lbs ?? 0} step={5} max={LOAD_MAX} onChange={(n) => change({ weight_lbs: n || noWeight(latest.current.from, rowKey) })} />
            <StepperField closer label="Rest" spoken="rest" show={restShown} sc={sc} divider
              value={restTrained(row.rest_seconds)} step={15} onChange={(n) => change({ rest_seconds: n })} />
          </View>
          <Text style={[typography.bodyMd, s.noteLabel, ink]}>Note for your client</Text>
          <TextInput
            accessibilityLabel="Note for your client" placeholder="1 mile, easy pace" placeholderTextColor={sc.textMuted} testID="plan-exercise-note"
            value={note.notes ?? ''} maxLength={noteRoom(note)} multiline
            onChangeText={(notes) => { setNote({ ...note, notes }); change({ notes: noteToSave({ ...note, notes }) }); }}
            // The coach's voice, once its letters are there; the example in the empty box is not the coach's.
            style={[s.box, ink, note.notes && italic ? [s.voice, italic] : null, { minHeight: lines(1), maxHeight: lines(8) }]} // a longer note scrolls in its box
          />
          <View testID="plan-exercise-sees" accessible accessibilityLiveRegion="polite" style={s.sees}
            accessibilityLabel={[sees, letter, name, superset, sets.spoken, weight?.spoken, mark?.spoken].filter(Boolean).join(', ')}>
            <Text style={[typography.eyebrow, forest]}>{sees}</Text>
            <View style={s.seen}>
              {tile(s.mossTile)}
              <View style={s.flex}>
                {nameOr(<Text style={[typography.bodyMd, ink]}>{name}</Text>, { backgroundColor: sc.border })}
                {superset ? <Text style={[typography.bodySmall, muted]}>{superset}</Text> : null}
                <Text style={[typography.bodySmall, s.numbers, muted]}>{weight ? `${sets.shown} · ${weight.shown}` : sets.shown}</Text>
                {mark ? <Text style={[typography.bodySmall, s.numbers, s.strong, forest]}>{mark.shown}</Text> : null}
              </View>
            </View>
          </View>
          <View style={[s.line, s.actions]}>
            <HapticPressable accessibilityRole="button" onPress={() => { Keyboard.dismiss(); setFinding(true); }} style={[s.line, s.outlined, s.swap]}>
              <Ionicons name="swap-horizontal-outline" size={20} color={sc.accentText} />
              <Text style={[typography.bodyMd, s.strong, forest]}>Swap exercise</Text>
            </HapticPressable>
            <View style={[s.line, s.atEnd]}><Text style={[typography.bodyMd, ink]}>Reorder</Text>{arrow('up')}{arrow('down')}</View>
          </View>
          {canRemove(visit.now) ? (
            <View style={[s.line, s.wraps]}>
              <HapticPressable accessibilityRole="button" onPress={remove} containerStyle={s.fits} style={[s.line, s.last]}>
                <Ionicons name="trash-outline" size={20} color={sc.textPrimary} />
                <Text style={[typography.bodyMd, s.shrinks, ink]}>Remove from this day</Text>
              </HapticPressable>
              {/* An arrow inside a superset changes nothing else in sight. No live region: the arrow says it aloud (move). */}
              <Text style={[typography.bodySmall, s.atEnd, muted]}>{placeIn(visit.now, rowKey)}</Text>
            </View>
          ) : <View style={[s.line, s.last]}><Text style={[typography.bodySmall, muted]}>A workout needs one exercise.</Text><Text>{placeIn(visit.now, rowKey)}</Text></View>}
        </View>
      </Screen>
      <ExerciseFindSheet visible={finding} title={name ? `Swap ${name}` : 'Swap exercise'} purpose="swap" onPick={swap}
        onClose={() => setFinding(false)} onGone={() => { if (picked.current) onClose(); }} />
    </Modal>
  );
}

const makeStyles = (sc: SemanticTokens) => {
  const middle = { alignItems: 'center', justifyContent: 'center' } as const;
  const hairline = { borderWidth: StyleSheet.hairlineWidth, borderColor: sc.border } as const;
  const inner = radius.input - 1.5; // the corners inside the outline of "Count by"
  return StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    grow: { flexGrow: 1 },
    line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    square: { ...middle, width: layout.touchMin, height: layout.touchMin },
    strong: { fontFamily: 'Inter_600SemiBold' },
    numbers: { fontVariant: ['tabular-nums'] },
    // The spaces are this small so that the whole page, "Remove from this day" too, stands in one view on an iPhone 14
    // (390 by 844) with normal text; planExerciseLayout.test.tsx measures it.
    content: { paddingHorizontal: 0, paddingBottom: spacing.xs },
    // Back stands where it stands on the page of the day.
    bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: sc.surface.masthead, paddingLeft: layout.gutter - 14, paddingRight: layout.gutter, paddingBottom: spacing.xs },
    top: {
      flexDirection: 'row', gap: spacing.md, backgroundColor: sc.surface.masthead, paddingHorizontal: layout.gutter, paddingTop: spacing.xs,
      paddingBottom: spacing.md, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet,
    },
    // An iPhone page can be pulled down past its top: it is green there too.
    pulled: { position: 'absolute', top: -600, height: 601, left: 0, right: 0, backgroundColor: sc.surface.masthead },
    tile: { ...middle, minWidth: 28, minHeight: 28, borderRadius: radius.control, paddingHorizontal: spacing.xs, alignSelf: 'flex-start' },
    leaf: { backgroundColor: sc.data.leaf, marginTop: 6 },
    mossTile: { borderWidth: 1, borderColor: sc.data.moss },
    letter: { ...typography.h3, fontSize: 18, lineHeight: 24 },
    loading: { height: 18, width: '60%', borderRadius: radius.control, marginVertical: spacing.xs },
    nameBar: { height: 28, marginVertical: 6, backgroundColor: sc.surface.forestBand },
    body: { paddingHorizontal: layout.gutter },
    countBy: { flexWrap: 'wrap', marginVertical: spacing.sm },
    segments: { flexDirection: 'row', borderWidth: 1.5, borderColor: sc.accent, borderRadius: radius.input },
    segment: { ...middle, minHeight: layout.touchMin, paddingHorizontal: spacing.lg },
    segmentFirst: { borderTopLeftRadius: inner, borderBottomLeftRadius: inner },
    segmentLast: { borderTopRightRadius: inner, borderBottomRightRadius: inner },
    steppers: { ...hairline, backgroundColor: schemeCard.backgroundColor, borderRadius: radius.card, paddingHorizontal: spacing.lg },
    noteLabel: { marginTop: spacing.xs },
    box: { ...typography.body, ...hairline, backgroundColor: sc.bgSurface, borderRadius: radius.input, padding: spacing.md, textAlignVertical: 'top' },
    voice: { fontSize: 19 }, // on the line of the body text, so the box stays as high
    sees: { ...schemeCard, backgroundColor: sc.bgSurface, borderTopRightRadius: radius.card, borderBottomRightRadius: radius.card, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginTop: spacing.sm },
    seen: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
    actions: { flexWrap: 'wrap', marginVertical: spacing.sm },
    outlined: { ...middle, minHeight: layout.touchMin, borderWidth: 1, borderColor: sc.accent, borderRadius: radius.button },
    swap: { paddingHorizontal: spacing.md },
    atEnd: { marginStart: 'auto' },
    wraps: { flexWrap: 'wrap' },
    off: { opacity: 0.4 },
    last: { minHeight: layout.touchMin },
    // Very large words turn inside their button, which is never wider than the page.
    fits: { maxWidth: '100%' },
    shrinks: { flexShrink: 1 },
  });
};
