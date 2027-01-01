/**
 * OWN-WORKOUT-M: Train's ways to an own workout. Without a workout of the coach they lead; under one they are a single quiet row, so
 * the coach's stays first and whole. One that is open stands in their place: there is never a second beside it.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import HapticPressable from '../../../components/HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui';
import { hourText } from '../../../utils/run/runLog';
import type { OpenOwn } from '../../../utils/own/ownSteps';
import { byExercise, ownName, saidOf, type SavedOwn } from '../../../utils/own/ownWorkout';
import { RunRow } from '../run/TrainRuns';
import { ownWords as w } from './ownWords';

export interface OwnWays { open: OpenOwn | null; onStart: () => void; onWrite: () => void }
const since = ({ w: own }: OpenOwn) => (own.from === null ? w.notFinished : w.openSince(hourText(own.from)));

export function OwnLead({ open, onStart, onWrite }: OwnWays): React.ReactElement {
  const sc = useTheme().semanticColors;
  if (open) {
    return (
      <>
        <PrimaryButton label={w.goOn} onPress={onStart} testID="own-go-on" />
        <Text style={[typography.bodySmall, styles.note, { color: sc.textMuted }]}>{since(open)}</Text>
      </>
    );
  }
  return (
    <>
      <PrimaryButton label={w.start} onPress={onStart} testID="own-start" />
      <HapticPressable
        intent="light" onPress={onWrite} accessibilityRole="button" accessibilityLabel={w.write} testID="own-write"
        style={({ pressed }: { pressed: boolean }) => [styles.write, { borderColor: sc.textMuted }, pressed && styles.pressed]}
      >
        <Text style={[typography.bodyMd, styles.center, { color: sc.textPrimary }]}>{w.write}</Text>
      </HapticPressable>
    </>
  );
}

/** Under the coach's workout: one row, a way at each end of it; large letters put them under each other. */
export function OwnQuiet({ open, onStart, onWrite }: OwnWays): React.ReactElement {
  const sc = useTheme().semanticColors;
  if (open) return <RunRow title={w.goOn} line={since(open)} icon="time-outline" onPress={onStart} testID="own-go-on" />;
  const way = (words: string, onPress: () => void, testID: string) => (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={({ pressed }) => [styles.way, pressed && styles.pressed]}>
      <Text style={[typography.bodyMd, { color: sc.textPrimary }]}>{words}</Text>
    </Pressable>
  );
  return <View style={[styles.quiet, { borderBottomColor: sc.border }]}>{way(w.start, onStart, 'own-start')}{way(w.write, onWrite, 'own-write')}</View>;
}

/** The own workouts of today, each with its tick. */
export function OwnToday({ own, onOpen }: { own: readonly SavedOwn[]; onOpen: (one: SavedOwn) => void }): React.ReactElement {
  return <>{own.map((one, i) => <RunRow key={one.key || one.id || i} title={ownName(one.rounds)} line={one.min ? `${one.min} min` : undefined} icon="checkmark" onPress={() => onOpen(one)} testID={`train-own-${i}`} />)}</>;
}
/** One of them among the workouts before: every exercise with what was done. */
export function OwnLines({ own }: { own: SavedOwn }): React.ReactElement {
  const sc = useTheme().semanticColors;
  return (
    <>
      {own.min ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{`${own.min} min`}</Text> : null}
      {byExercise(own.rounds).map(({ x, at }) => <Text key={x} style={[typography.bodySmall, { color: sc.textPrimary }]}>{`${x}: ${saidOf(own.rounds, at)}`}</Text>)}
      {own.words ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{own.words}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  write: { minHeight: 54, borderRadius: radius.button, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.gutter, marginTop: 12 },
  note: { marginTop: 8 },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.6 },
  quiet: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  way: { minHeight: 56, justifyContent: 'center' },
});
