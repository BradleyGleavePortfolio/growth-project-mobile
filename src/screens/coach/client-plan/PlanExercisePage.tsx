/**
 * PLAN-DAY-EXERCISE-M: one exercise of one day of a client's plan, over the tabs. Mounted for one visit. Whoever leaves it
 * in any way loses nothing and sends nothing: the day's page holds the draft and hears every change at once.
 *
 * A visit is ONE step for "Undo last change": each change is laid on the draft the page was opened with, never on the
 * change before it, so back at the first values the day gets that very draft again. Swap, an arrow and Remove are steps
 * of their own on top; after an arrow the page goes on from there. The rules are planDraft.ts's, none is added here.
 *
 * BUILDER-ROWS-0-M: the look stands apart (ExercisePageLook). The workout builder draws its exercises with it too.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Modal, Platform, StyleSheet, Text, TextInput, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import StepperField from '../../../components/coach/workout-builder/StepperField';
import HapticPressable from '../../../components/HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, schemeCard, schemeCardOutline, spacing, typography, type SemanticTokens } from '../../../theme/tokens';
import { PrimaryButton, Screen, useWindowInsets } from '../../../ui';
import { noteExample, noteRoom, noteToSave, readRowNote, type RowNote } from '../../../utils/coach/exerciseNote';
import { clientLine, restSpoken, restTrained, restWords, setsWords, weightWords, type NameOf, type Words } from '../../../utils/workout/changeLine';
import { timeSpoken, timeStep, timeText, type ExerciseUnit } from '../../../utils/workout/exerciseUnit';
import { otherCount } from '../../../utils/workout/startingCount';
import { useCoachItalic } from '../../client/workouts/workoutStyleC';
import ExerciseFindSheet from './ExerciseFindSheet';
import { canMove, canRemove, changeRow, moveRow, removeRow, roundsOf, SETS_MAX, swapRow, wasOf, type DraftRow, type PlanDraft, type RowChange, type Way } from './planDraft';
import { getsOnExercise } from './planWords';

const LOAD_MAX = 2000; // the server's highest weight
/** The rest without its word, which stands beside it: "2:00". */
const restShown = (s: number): Words => (s === 0 ? { shown: 'none', spoken: 'none' } : { shown: restWords(s).slice(5), spoken: restSpoken(s).slice(5) });
/** From a minute up. Under it the number stands beside the word "Seconds", ready to type. */
const timeShown = (s: number): Words | null => (s < 60 ? null : { shown: timeText(s), spoken: timeSpoken(s) });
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
export function useEntrance() {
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
  const [visit, setVisit] = useState<Visit>({ from: draft, changed: {}, now: draft });
  const latest = useRef(visit); // a second tap can come before the first one is drawn
  const row = rowIn(visit.now, rowKey);
  // The box keeps its own words: the draft trims them at every letter.
  const [note, setNote] = useState(() => noteIn(draft, rowKey));
  if (!row) return null;

  const go = (next: Visit) => {
    const before = latest.current.now;
    latest.current = next;
    setVisit(next);
    if (next.now !== before) onChange(next.now);
  };
  const change = (part: RowChange) => {
    const { from, changed: before } = latest.current;
    const { sets, ...others } = { ...before, ...part, ...(part.weight_lbs === 0 ? { weight_lbs: noWeight(from, rowKey) } : null) };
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
  };
  const remove = () => {
    onChange(removeRow(latest.current.now, rowKey));
    onClose();
  };
  return (
    <ExercisePageLook id="plan-exercise" title={title} under={getsOnExercise(clientFirst)} letter={letter} name={nameOf(row.exercise_external_id)} row={row} rounds={roundsOf(visit.now, rowKey)}
      note={{ value: note.notes ?? '', max: noteRoom(note), label: 'Note for your client', spoken: 'Note for your client', example: noteExample(row.exercise_external_id) }}
      clientFirst={clientFirst} mark={clientLine(row, { was: wasOf(visit.now, row), added: row.added }, coachFirst, nameOf)}
      can={{ up: canMove(visit.now, rowKey, 'up'), down: canMove(visit.now, rowKey, 'down') }} place={placeIn(visit.now, rowKey)} remove={canRemove(visit.now) ? 'Remove from this day' : null}
      onChange={change} onNote={(notes) => { setNote({ ...note, notes }); change({ notes: noteToSave({ ...note, notes }) }); }} onMove={move} onSwap={swap} onRemove={remove} onClose={onClose} />
  );
}

export interface ExercisePageLookProps {
  id: string; // its test names begin with it
  title: string;
  under: string | null; // the line under the title
  call?: { hint: string; onPress: () => void }; // that line asks for a tap: then the title and it are one button
  letter: string;
  name: string | null | undefined; // none while it loads
  row: Pick<DraftRow, 'sets' | 'reps_or_duration_seconds' | 'unit' | 'weight_lbs' | 'rest_seconds'>;
  rounds: number | null; // null outside a superset
  note: { value: string; max: number; label: string; spoken: string; example?: string };
  clientFirst: string | null;
  mark?: Words | null;
  /** The arrows of a client's own day. The workout builder has them on its list (BUILDER-ORDER-M). */
  can?: Record<Way, boolean>;
  place?: string | null;
  remove: string | null; // the words of its button; null where the exercise has to stay
  /** The workout builder's page (K3 C_row): what it has beside a client's day, and what is off while a save or an undo runs. */
  drawn?: { i: number; facts: string | null; card: ViewStyle; load: boolean; buttonsOff: boolean; boxesOff: boolean; held: boolean; dim: boolean };
  onChange: (part: RowChange) => void; // a load of 0 is none
  onNote: (text: string) => void;
  onMove?: (way: Way) => void;
  onSwap: (exerciseId: string) => void; // the look closes the page by itself after it: the owner does not
  onRemove: () => void;
  onClose: () => void;
}
/** An iPhone has no live region: it is told what the client sees once the taps have stopped. */
export function useToldOnIphone(words: string, tell: boolean) {
  const told = useRef(words);
  useEffect(() => {
    if (!tell || Platform.OS !== 'ios' || told.current === words) return undefined;
    const t = setTimeout(() => { told.current = words; AccessibilityInfo.announceForAccessibility(words); }, 600);
    return () => clearTimeout(t);
  }, [words, tell]);
}

/** One exercise as a page over the page that opened it: it draws what it is given and says what was tapped, nothing more. */
export function ExercisePageLook({ id, title, under, call, letter, name, row, rounds, note, clientFirst, mark, can, place, remove, drawn, onChange, onNote, onMove, onSwap, onRemove, onClose }: ExercisePageLookProps) {
  const { semanticColors: sc } = useTheme();
  const windowTop = useWindowInsets().top;
  const { width, fontScale } = useWindowDimensions();
  const entrance = useEntrance();
  const italic = useCoachItalic();
  const [finding, setFinding] = useState(false);
  const picked = useRef(false);
  const swap = (to: string) => {
    onSwap(to);
    setFinding(false);
    picked.current = true;
    if (Platform.OS !== 'ios') onClose(); // an iPhone closes a page only once the sheet over it has gone (onGone)
  };
  const find = () => { Keyboard.dismiss(); setFinding(true); };
  // COACH-BUILDS: 8 reps are not 8 seconds. Each unit keeps its own number for this visit, so a tap on the other one and back changes nothing.
  const counts = useRef<Partial<Record<ExerciseUnit, number>>>({});
  const counted = useRef({ unit: row.unit, count: row.reps_or_duration_seconds });
  counted.current = { unit: row.unit, count: row.reps_or_duration_seconds };
  const countBy = (unit: ExerciseUnit) => {
    const now = counted.current; // a second tap can come before the first one is drawn
    if (unit === now.unit) return;
    counts.current[now.unit] = now.count;
    const count = counts.current[unit] ?? otherCount(unit, now.count);
    counted.current = { unit, count };
    onChange({ unit, reps_or_duration_seconds: count });
  };

  const s = makeStyles(sc);
  const [ink, muted, forest] = [{ color: sc.textPrimary }, { color: sc.textMuted }, { color: sc.accentText }];
  const [off, dim] = [drawn?.buttonsOff, drawn?.dim ?? false];
  const part = (words: string) => (drawn ? `row-${drawn.i}-${words}` : undefined);
  // The number has the drawing's 94 points where every label still stands beside its buttons: not at 320 wide, nor with larger text.
  const fields = drawn ? { big: width >= 360 * Math.max(1, fontScale) ? 94 : 76, editable: !drawn.boxesOff, held: drawn.held } : { closer: true };
  // The words are 58 wide, the buttons beside them and the edges of the page 253. Where they have no room the label stays "Rest": its line would turn.
  const typing = width >= 253 + 58 * fontScale ? 'Rest (s)' : undefined;
  const timed = row.unit === 'seconds';
  const sees = `${clientFirst || 'Your client'} sees`;
  const superset = rounds === null ? null : `Superset · ${rounds} ${rounds === 1 ? 'round' : 'rounds'}`;
  const sets = setsWords(row);
  const weight = row.weight_lbs ? weightWords(row.weight_lbs) : null;
  const seen = [sees, letter, name, superset, sets.spoken, weight?.spoken, mark?.spoken].filter(Boolean).join(', ');
  useToldOnIphone(seen, !!drawn);
  const tile = (look: object) => <View style={[s.tile, look]}><Text maxFontSizeMultiplier={1.3} style={[s.letter, ink]}>{letter}</Text></View>;
  const lines = (n: number) => n * typography.body.lineHeight * fontScale + 2 * spacing.md + 2;
  const nameOr = (words: React.ReactElement, bar: object) =>
    (name ? words : <View testID={`${id}-no-name`} accessible accessibilityLabel="Loading exercise names" style={[s.loading, bar]} />);
  const arrow = (way: Way) => {
    const on = !!can?.[way] && !off;
    return (
      <HapticPressable accessibilityRole="button" accessibilityLabel={`Move ${way}`} accessibilityState={{ disabled: !on }} disabled={!on}
        onPress={() => onMove?.(way)} style={[s.outlined, s.square, (!can?.[way] || dim) && s.off]}>
        <Ionicons name={`arrow-${way}`} size={20} color={sc.accentText} />
      </HapticPressable>
    );
  };
  const heading = (
    <>
      <Text numberOfLines={2} maxFontSizeMultiplier={1.6} style={[typography.h4, { color: sc.textOnAccent }]}>{title}</Text>
      {under ? <Text testID={`${id}-line`} accessibilityLiveRegion={drawn && 'polite'} maxFontSizeMultiplier={1.6} style={[typography.bodySmall, { color: sc.textOnMastheadMuted }]}>{under}</Text> : null}
    </>
  );
  const bar = ( // it does not scroll, so its words stop growing at 160 percent
    <View style={[s.bar, { paddingTop: windowTop + spacing.xs }]}>
      <HapticPressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={s.square}>
        <Ionicons name="chevron-back" size={26} color={sc.textOnAccent} />
      </HapticPressable>
      {call ? (
        <HapticPressable testID={`${id}-call`} accessibilityRole="button" accessibilityLabel={`${title}, ${under}`} accessibilityHint={call.hint} onPress={call.onPress}
          containerStyle={s.flex}>{heading}</HapticPressable>
      ) : <View style={s.flex}>{heading}</View>}
      {drawn ? (
        <HapticPressable accessibilityRole="button" accessibilityLabel="Swap exercise" disabled={off} onPress={find} style={[s.square, s.swapSign, dim && s.off]}>
          <Ionicons name="swap-horizontal-outline" size={26} color={sc.textOnAccent} />
        </HapticPressable>
      ) : null}
    </View>
  );
  const nameLine = nameOr(<Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[typography.h1, !drawn && s.flex, { color: sc.textOnAccent }]}>{name}</Text>, s.nameBar);
  const removal = remove ? (
    <HapticPressable accessibilityRole="button" disabled={off} onPress={onRemove} containerStyle={drawn ? [s.grow, s.fits, { flexShrink: 0, flexBasis: 130 * fontScale }] : s.fits}
      style={[s.line, s.last, dim && s.off]}>
      <Ionicons name="trash-outline" size={20} color={sc.textPrimary} />
      <Text style={[drawn ? [typography.bodySmall, s.strong] : typography.bodyMd, s.shrinks, ink]}>{remove}</Text>
    </HapticPressable>
  ) : null;
  const reorder = <View style={[s.line, s.atEnd]}><Text style={[typography.bodyMd, ink]}>Reorder</Text>{arrow('up')}{arrow('down')}</View>;
  // An arrow inside a superset changes nothing else in sight. No live region: the arrow says it aloud (move).
  const standing = place ? <Text style={[typography.bodySmall, s.atEnd, muted]}>{place}</Text> : null;

  return (
    <Modal visible={entrance !== null} animationType={entrance ?? 'slide'} presentationStyle="fullScreen" statusBarTranslucent
      backdropColor={sc.bgPrimary} onRequestClose={onClose} testID={id}>
      <StatusBar style="light" />
      <Screen inModal edges={['bottom']} header={bar} contentStyle={s.content} testID={`${id}-page`}
        footer={<PrimaryButton label="Done" onPress={onClose} testID={`${id}-done`} />}>
        <View style={s.top}>
          <View style={s.pulled} />
          {tile(s.leaf)}
          {drawn ? (
            <View style={s.flex}>
              {nameLine}
              {drawn.facts ? <Text testID={`${id}-facts`} maxFontSizeMultiplier={1.6} style={[typography.bodySmall, { color: sc.textOnMastheadMuted }]}>{drawn.facts}</Text> : null}
            </View>
          ) : nameLine}
        </View>
        <View style={s.body}>
          <View style={[s.line, s.countBy]}>
            <Text style={[typography.bodyMd, s.grow, ink]}>Count by</Text>
            <View testID={part('count-by')} style={[s.segments, dim && s.off]}>
              {(['reps', 'seconds'] as const).map((unit, i) => (
                <HapticPressable key={unit} testID={part(`count-${unit}`)} accessibilityRole="button" accessibilityState={{ selected: row.unit === unit }} disabled={off} onPress={() => countBy(unit)}
                  style={[s.segment, i === 0 ? s.segmentFirst : s.segmentLast, row.unit === unit && { backgroundColor: sc.accent }]}>
                  <Text style={[typography.bodyMd, s.strong, { color: row.unit === unit ? sc.textOnAccent : drawn ? sc.accentText : sc.textPrimary }]}>{i === 0 ? 'Reps' : 'Seconds'}</Text>
                </HapticPressable>
              ))}
            </View>
          </View>
          <View testID={part('steppers')} style={[s.steppers, drawn?.card]}>
            <StepperField {...fields} label={rounds === null ? 'Sets' : 'Rounds'} spoken={rounds === null ? 'sets' : 'rounds'} sc={sc}
              value={rounds ?? row.sets} step={1} min={1} max={SETS_MAX} onChange={(n) => onChange({ sets: n })} />
            <StepperField {...fields} label={timed ? 'Seconds' : 'Reps'} spoken={timed ? 'seconds' : 'reps'} sc={sc} divider
              value={row.reps_or_duration_seconds} step={timed ? timeStep : 1} show={timed ? timeShown : undefined} min={1} onChange={(n) => onChange({ reps_or_duration_seconds: n })} />
            {drawn?.load === false ? null : <StepperField {...fields} label="Load in lb" spoken="load" weight="Load in pounds" sc={sc} divider
              value={row.weight_lbs ?? 0} step={5} max={LOAD_MAX} onChange={(n) => onChange({ weight_lbs: n })} />}
            <StepperField {...fields} label="Rest" typing={typing} spoken="rest" show={restShown} sc={sc} divider
              value={restTrained(row.rest_seconds)} step={15} onChange={(n) => onChange({ rest_seconds: n })} />
          </View>
          <Text style={[typography.bodyMd, s.noteLabel, ink]}>{note.label}</Text>
          <TextInput
            accessibilityLabel={note.spoken} placeholder={note.example} placeholderTextColor={sc.textMuted} testID={part('note') ?? `${id}-note`}
            value={note.value} maxLength={note.max} multiline editable={!drawn?.boxesOff} onChangeText={onNote}
            // The coach's voice, once its letters are there; the example in the empty box is not the coach's.
            style={[s.box, ink, note.value && italic ? [s.voice, italic] : null, { minHeight: lines(1), maxHeight: lines(8) }]} // a longer note scrolls in its box
          />
          <View testID={`${id}-sees`} accessible accessibilityLiveRegion="polite" style={s.sees} accessibilityLabel={seen}>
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
          {drawn ? <View style={[s.line, s.actions]}>{removal}</View> : (
            <>
              <View style={[s.line, s.actions]}>
                <HapticPressable accessibilityRole="button" onPress={find} style={[s.line, s.outlined, s.swap]}>
                  <Ionicons name="swap-horizontal-outline" size={20} color={sc.accentText} />
                  <Text style={[typography.bodyMd, s.strong, forest]}>Swap exercise</Text>
                </HapticPressable>
                {reorder}
              </View>
              {removal ? <View style={[s.line, s.wraps]}>{removal}{standing}</View>
                : <View style={[s.line, s.last]}><Text style={[typography.bodySmall, muted]}>A workout needs one exercise.</Text></View>}
            </>
          )}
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
    sees: { borderWidth: StyleSheet.hairlineWidth, ...schemeCardOutline, ...schemeCard, backgroundColor: sc.bgSurface,
      borderTopRightRadius: radius.card, borderBottomRightRadius: radius.card, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginTop: spacing.sm },
    seen: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
    actions: { flexWrap: 'wrap', marginVertical: spacing.sm },
    outlined: { ...middle, minHeight: layout.touchMin, borderWidth: 1, borderColor: sc.accent, borderRadius: radius.button },
    swap: { paddingHorizontal: spacing.md },
    swapSign: { marginRight: -10 }, // the sign itself ends near the margin, as Back begins there
    atEnd: { marginStart: 'auto' },
    wraps: { flexWrap: 'wrap' },
    off: { opacity: 0.4 },
    last: { minHeight: layout.touchMin },
    // Very large words turn inside their button, which is never wider than the page.
    fits: { maxWidth: '100%' },
    shrinks: { flexShrink: 1 },
  });
};
