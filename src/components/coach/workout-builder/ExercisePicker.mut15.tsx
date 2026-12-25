/**
 * BUILDER-PICKER-M: the page that adds exercises to a workout (K3 C_picker), over the tabs, mounted for one visit. The coach
 * looks by muscle, equipment, name and what was added lately, ticks as many as wanted, and the button at the foot hands them
 * over in the order of the ticks. Back hands over nothing. The list is in the phone (exerciseSearch): every letter answers at
 * once, with no connection too.
 */
import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, Modal, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import HapticPressable from '../../HapticPressable';
import { MUSCLES } from '../../../screens/client/active-workout/ExerciseImage';
import { mast } from '../../../screens/client/workouts/workoutStyleC';
import { useEntrance, useToldOnIphone } from '../../../screens/coach/client-plan/PlanExercisePage';
import type { DraftExerciseRow } from '../../../screens/coach/CoachWorkoutBuilderScreen';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography, type SemanticTokens } from '../../../theme/tokens';
import { footerBottomPadding, PrimaryButton, useScreenInsets, useWindowInsets } from '../../../ui';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import { keepRecentExercises, readRecentExercises } from '../../../utils/coach/recentExercises';
import { exerciseById, exerciseByName, PICKER_ROWS, pickExercises, type PickerExercise } from '../../../utils/workout/exerciseSearch';

export interface ExercisePickerProps {
  visible: boolean; // false: it leaves
  onGone: () => void; // the phone's word that it has gone
  title: string; // the workout's name; '' while it has none
  under?: string; // the week and the day, once the top of the builder knows them (BUILDER-TOP-M)
  rows: Pick<DraftExerciseRow, 'exercise_external_id'>[]; // what the workout holds
  ofProgram: boolean;
  busy: boolean; // a save or an undo runs: nothing can be added now
  onAdd: (exercises: PickerExercise[]) => boolean; // false: not taken, and the page stays with its ticks
  onSupport: () => void;
  onClose: () => void;
}

const ALL = MUSCLES[0];
/** The catalog's heading for an exercise of the workout. */
const muscleOf = (row: Pick<DraftExerciseRow, 'exercise_external_id'>) => {
  const muscle = exerciseById(row.exercise_external_id)?.muscle ?? ALL;
  return MUSCLES.includes(muscle) ? muscle : ALL;
};
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const used = new Map<string, number>();
PICKER_ROWS.forEach(({ equipment }) => used.set(equipment, (used.get(equipment) ?? 0) + 1));
/** What a pill lets the coach choose from; the kinds of equipment the list has, the frequent ones first. */
const CHOICES = { muscle: MUSCLES, equipment: [ALL, ...[...used.keys()].sort((a, b) => (used.get(b) ?? 0) - (used.get(a) ?? 0))] };
type Kind = keyof typeof CHOICES;

/** A line of the list: a small heading, an exercise, or a choice of the open pill. */
type Line = { key: string; head?: string; exercise?: PickerExercise; choice?: string };

/**
 * What answers: the rows of the chosen muscle, and while something is typed those of every other muscle under them. An exercise
 * that is called just what is typed comes first in any case: on Legs ten rows of its kind would stand over "deadlift".
 */
function answersTo(q: string, muscle: string, equipment: string): Line[] {
  const rows = equipment === ALL ? PICKER_ROWS : PICKER_ROWS.filter((row) => row.equipment === equipment);
  const ofMuscle = pickExercises(rows, q, muscle);
  const named = q && ofMuscle.length ? exerciseByName(PICKER_ROWS, q) : undefined;
  const found = named && rows.includes(named) ? [named, ...ofMuscle.filter((row) => row !== named)] : ofMuscle;
  const others = q && muscle !== ALL ? pickExercises(rows, q, ALL).filter((row) => row.muscle !== muscle && row !== found[0]) : [];
  const under = (head: string, group: PickerExercise[]): Line[] => (group.length ? [{ key: head, head }, ...group.map((exercise) => ({ key: exercise.id, exercise }))] : []);
  return [...under(`${found.length} ${found.length === 1 ? 'result' : 'results'}`, found), ...under('Other muscles', others)];
}

/** Whether the keyboard is up. An iPhone says so before it moves, Android after. */
function useKeyboardUp() {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const when = Platform.OS === 'ios' ? 'Will' : 'Did';
    const told = [Keyboard.addListener(`keyboard${when}Show`, () => setUp(true)), Keyboard.addListener(`keyboard${when}Hide`, () => setUp(false))];
    return () => told.forEach((one) => one.remove());
  }, []);
  return up;
}

export default function ExercisePicker({ visible, onGone, title, under, rows, ofProgram, busy, onAdd, onSupport, onClose }: ExercisePickerProps) {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => makeStyles(sc), [sc]);
  const entrance = useEntrance();
  const [windowTop, bottom] = [useWindowInsets().top, useScreenInsets().bottom];
  const up = useKeyboardUp();
  const [typed, setTyped] = useState('');
  // It opens on the muscle of the last exercise, or goes there when it is open before the workout has been read.
  const [first, setFirst] = useState<string | null>(rows.length ? null : ALL);
  if (visible && first === null && rows.length) setFirst(muscleOf(rows[rows.length - 1]));
  const [wanted, setWanted] = useState<Partial<Record<Kind, string>>>({});
  const chosen: Record<Kind, string> = { muscle: wanted.muscle ?? first ?? ALL, equipment: wanted.equipment ?? ALL };
  const [choosing, setChoosing] = useState<Kind | null>(null);
  const [ticks, setTicks] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    let here = true;
    void readRecentExercises().then((ids) => { if (here) setRecent(ids); });
    return () => { here = false; };
  }, []);
  const box = useRef<TextInput>(null);
  const list = useRef<FlatList<Line>>(null);

  // The box first, the list right after it: a letter is never late. Signs alone ask for nothing.
  const late = useDeferredValue(typed).trim();
  const q = /[\p{L}\p{N}]/u.test(late) ? late : '';
  const { muscle, equipment } = chosen;
  const answers = useMemo(() => answersTo(q, muscle, equipment), [q, muscle, equipment]);
  const lately = useMemo(() => recent.flatMap((id) => exerciseById(id) ?? []), [recent]);
  const there = useMemo(() => new Set(rows.map((row) => exerciseById(row.exercise_external_id)?.id)), [rows]);
  const lines: Line[] = choosing ? [{ key: 'head', head: capital(choosing) }, ...CHOICES[choosing].map((choice) => ({ key: choice, choice }))] : answers;
  // Nothing answers: the line names what hides it, when it is the equipment.
  const hides = !answers.length && equipment !== ALL && (!q || answersTo(q, ALL, ALL).length > 0);
  const none = q ? `No ${hides ? `${capital(equipment)} ` : ''}exercise matches “${q}”.${hides ? '' : ' Try a shorter word.'}` : `No ${capital(equipment)} exercise for ${muscle}.`;
  useToldOnIphone(answers[0]?.head ?? none, !choosing);

  // With the keyboard up there is room for a few answers only. So while something is typed they stand at the top of the list, and
  // Recent, which is over them, a pull away. A list the coach has moved stays where it is until something else is asked.
  const [answersAt, moved] = [useRef(0), useRef(false)];
  const toPlace = () => { if (!moved.current) list.current?.scrollToOffset({ offset: up && q && !choosing ? answersAt.current + spacing.sm : 0, animated: false }); };
  useEffect(() => {
    moved.current = false;
    toPlace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, muscle, equipment, choosing]);

  const tick = useCallback((id: string) => setTicks((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id])), []);
  const choose = (kind: Kind, choice: string) => { setWanted((now) => ({ ...now, [kind]: choice })); setChoosing(null); };
  const added = useRef(false); // of two taps at once the first counts
  const add = () => {
    if (added.current || !onAdd(ticks.flatMap((id) => exerciseById(id) ?? []))) return;
    added.current = true;
    void keepRecentExercises(ticks);
    Keyboard.dismiss();
    onClose();
  };
  const back = () => (choosing ? setChoosing(null) : onClose());

  const pill = (kind: Kind, words: string) => {
    const [picked, open] = [chosen[kind] !== ALL, choosing === kind];
    return (
      <HapticPressable testID={`picker-${kind}`} accessibilityRole="button" accessibilityLabel={words} accessibilityState={{ expanded: open }} containerStyle={s.whole}
        onPress={() => { Keyboard.dismiss(); setChoosing(open ? null : kind); }} style={[s.pill, picked && s.pillPicked]}>
        <Text maxFontSizeMultiplier={1.6} style={[s.pillWords, { color: picked ? mast.ground : mast.ink }]}>{words}</Text>
        {picked ? null : <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={12} color={mast.ink} />}
      </HapticPressable>
    );
  };
  const line = ({ item: { head, exercise, choice = ALL } }: { item: Line }) => {
    if (head) return <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.head}>{head}</Text>;
    if (exercise) return <Exercise exercise={exercise} ticked={ticks.includes(exercise.id)} here={there.has(exercise.id) ? `In this ${ofProgram ? 'day' : 'workout'}` : null} onTick={tick} s={s} />;
    if (!choosing) return null;
    const [picked, words] = [choice === chosen[choosing], choice === ALL ? `All ${choosing === 'muscle' ? 'muscles' : 'equipment'}` : capital(choice)];
    return (
      <HapticPressable accessibilityRole="radio" accessibilityLabel={words} accessibilityState={{ checked: picked }} onPress={() => choose(choosing, choice)} style={s.row}>
        <Text style={[s.name, s.flex]}>{words}</Text>
        {picked ? <Ionicons name="checkmark" size={22} color={sc.accentText} /> : null}
      </HapticPressable>
    );
  };

  return (
    <Modal visible={visible && entrance !== null} onDismiss={onGone} animationType={entrance ?? 'slide'} presentationStyle="fullScreen" statusBarTranslucent
      backdropColor={sc.bgPrimary} onRequestClose={back} testID="exercise-picker">
      <StatusBar style="light" />
      <KeyboardAvoidingView style={s.page} testID="exercise-picker-page">
        <View testID="picker-mast" style={[s.mast, { paddingTop: windowTop + spacing.xs }]}>
          <View style={s.bar}>
            <HapticPressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={s.square}>
              <Ionicons name="chevron-back" size={26} color={mast.ink} />
            </HapticPressable>
            <View style={s.flex}>
              <Text accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.6} style={s.title}>{title ? `Add to ${title}` : 'Add to this workout'}</Text>
              {under ? <Text maxFontSizeMultiplier={1.6} style={s.under}>{under}</Text> : null}
            </View>
          </View>
          <View style={s.search}>
            <Ionicons name="search-outline" size={18} color={mast.ink} />
            <TextInput ref={box} accessibilityLabel="Search exercise catalog" value={typed} maxLength={100} maxFontSizeMultiplier={1.6} autoCorrect={false} autoCapitalize="none"
              onChangeText={(text) => { setTyped(text); setChoosing(null); }} onFocus={() => setChoosing(null)} returnKeyType="search"
              placeholder="bench press, squat, ..." placeholderTextColor={mast.muted} cursorColor={mast.chosen} selectionColor={mast.chosen} style={s.box} />
            {typed ? (
              <HapticPressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => { setTyped(''); box.current?.focus(); }} style={s.square}>
                <Ionicons name="close-outline" size={24} color={mast.ink} />
              </HapticPressable>
            ) : null}
          </View>
          <View style={s.pills}>
            {pill('muscle', `Muscle: ${capital(muscle)}`)}
            {pill('equipment', equipment === ALL ? 'Equipment' : `Equipment: ${capital(equipment)}`)}
          </View>
        </View>
        <FlatList ref={list} testID="picker-list" initialNumToRender={choosing ? lines.length : 10} data={lines} renderItem={line} keyExtractor={({ key }) => key} style={s.flex} contentContainerStyle={s.list}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
          onLayout={toPlace} onScrollBeginDrag={() => { moved.current = true; }}
          ListHeaderComponent={lately.length && !choosing ? (
            <View onLayout={(e) => { answersAt.current = e.nativeEvent.layout.height; }}><Recent exercises={lately} ticks={ticks} onTick={tick} s={s} /></View>
          ) : null}
          ListEmptyComponent={(
            <View style={s.none}>
              <Text accessibilityLiveRegion="polite" style={s.noneWords}>{none}</Text>
              {hides ? (
                <HapticPressable accessibilityRole="button" onPress={() => choose('equipment', ALL)} style={s.lift}><Text style={s.link}>All equipment</Text></HapticPressable>
              ) : null}
            </View>
          )}
          ListFooterComponent={choosing ? null : (
            <HapticPressable testID="picker-support" accessibilityRole="button" onPress={onSupport} style={s.support}><Text style={s.link}>Not here? Ask support to add it.</Text></HapticPressable>
          )} />
        <View testID="picker-foot" style={[s.foot, { paddingBottom: up ? spacing.sm : footerBottomPadding(bottom) }]}>
          <PrimaryButton label={ticks.length ? `Add ${ticks.length} ${ticks.length === 1 ? 'exercise' : 'exercises'}` : 'Add exercises'}
            disabled={!ticks.length} loading={busy && ticks.length > 0} onPress={add} testID="picker-add" />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type Styles = ReturnType<typeof makeStyles>;
interface Ticking { onTick: (id: string) => void; s: Styles }

const Exercise = memo(function Exercise({ exercise: { id, name, muscle, equipment }, ticked, here, onTick, s }: Ticking & { exercise: PickerExercise; ticked: boolean; here: string | null }) {
  return (
    <HapticPressable testID={`pick-${id}`} accessibilityRole="checkbox" accessibilityState={{ checked: ticked }} onPress={() => onTick(id)} style={s.row}
      accessibilityLabel={[name, muscle, equipment, here && `already ${here.toLowerCase()}`].filter(Boolean).join(', ')}>
      <View style={s.flex}>
        <Text style={s.name}>{name}</Text>
        <Text style={s.facts}>{`${capital(muscle)} \u00b7 ${capital(equipment)}`}{here ? <> {'\u00b7'} <Text style={s.here}>{here}</Text></> : null}</Text>
      </View>
      <View style={[s.check, ticked && s.checkOn]}>{ticked ? <Ionicons name="checkmark" size={16} color={s.pickedWords.color} /> : null}</View>
    </HapticPressable>
  );
});

/** Two lines of pills at most: the first that would stand on a third one goes, and all after it. */
function Recent({ exercises, ticks, onTick, s }: Ticking & { exercises: PickerExercise[]; ticks: string[] }) {
  const [most, setMost] = useState(exercises.length);
  const tops = useRef<number[]>([]);
  const stands = (i: number, top: number) => {
    tops.current[i] = top;
    const third = tops.current.findIndex((one) => new Set(tops.current.filter((other) => other < one)).size > 1);
    if (third > 0) setMost((now) => Math.min(now, third));
  };
  return (
    <>
      <Text accessibilityRole="header" style={s.head}>Recent</Text>
      <View testID="picker-recent" style={s.recent}>
        {exercises.slice(0, most).map(({ id, name }, i) => {
          const ticked = ticks.includes(id);
          return (
            <View key={id} onLayout={(e) => stands(i, e.nativeEvent.layout.y)} style={s.whole}>
              <HapticPressable testID={`recent-${id}`} accessibilityRole="checkbox" accessibilityState={{ checked: ticked }} onPress={() => onTick(id)} style={[s.pill, s.recentPill, ticked && s.checkOn]}>
                <Text style={[s.pillWords, s.recentWords, ticked && s.pickedWords]}>{name}</Text>
              </HapticPressable>
            </View>
          );
        })}
      </View>
    </>
  );
}

const makeStyles = (sc: SemanticTokens) => {
  const middle = { alignItems: 'center', justifyContent: 'center' } as const;
  const hairline = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border } as const;
  return StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    page: { flex: 1, backgroundColor: sc.bgPrimary },
    // The green top does not scroll. Back stands where it stands on the page of one exercise.
    mast: { backgroundColor: mast.ground, paddingHorizontal: layout.gutter, paddingBottom: 14, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
    bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginLeft: -14 },
    square: { ...middle, width: layout.touchMin, height: layout.touchMin },
    title: { ...typography.h4, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 16, color: mast.ink },
    under: { ...typography.bodySmall, fontSize: 13, color: mast.muted },
    search: {
      flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, marginTop: 6, paddingLeft: spacing.lg, paddingRight: 3,
      borderWidth: 1, borderColor: mast.line, borderRadius: radius.input, backgroundColor: mast.field,
    },
    box: { ...typography.body, flex: 1, minWidth: 0, minHeight: layout.touchMin, paddingVertical: 0, color: mast.ink },
    // A pill is as wide as its words and turns to the next line whole.
    whole: { flexShrink: 0, maxWidth: '100%' },
    pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: 10 },
    pill: { flexDirection: 'row', alignItems: 'center', gap: 1, minHeight: layout.touchMin, paddingHorizontal: 14, borderWidth: 1, borderColor: mast.line, borderRadius: radius.chip },
    pillPicked: { backgroundColor: mast.chosen, borderColor: mast.chosen },
    pillWords: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', fontWeight: '500', flexShrink: 1 },
    list: { paddingHorizontal: layout.gutter, paddingBottom: spacing.md },
    head: { ...typography.eyebrow, color: sc.textMuted, paddingTop: spacing.lg, paddingBottom: 6 },
    recent: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    recentPill: { borderColor: sc.border },
    recentWords: { color: sc.textPrimary },
    row: { ...hairline, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.rowMinHeight, paddingVertical: 6 },
    name: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0, color: sc.textPrimary },
    facts: { ...typography.bodySmall, fontSize: 13, lineHeight: 20, color: sc.textMuted },
    here: { fontFamily: 'Inter_600SemiBold', color: sc.accentText },
    check: { ...middle, width: 26, height: 26, borderWidth: 1, borderColor: sc.data.planned, borderRadius: radius.chip },
    checkOn: { backgroundColor: sc.accent, borderColor: sc.accent },
    pickedWords: { color: sc.textOnAccent },
    none: { paddingTop: spacing.lg, gap: spacing.md, alignItems: 'flex-start' },
    noneWords: { ...typography.body, color: sc.textPrimary },
    lift: { ...middle, minHeight: layout.touchMin, paddingHorizontal: spacing.lg, borderWidth: 1, borderColor: sc.accent, borderRadius: radius.button },
    link: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', fontWeight: '500', color: sc.accentText },
    support: { minHeight: layout.rowMinHeight, justifyContent: 'center' },
    foot: { paddingHorizontal: layout.gutter, paddingTop: layout.footerTopGap },
  });
};
