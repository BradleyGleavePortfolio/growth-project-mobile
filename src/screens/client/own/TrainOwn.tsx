/**
 * OWN-WORKOUT-M: Train's ways to an own workout. Without a workout of the coach they lead; under one they are a single quiet row, so
 * the coach's stays first and whole. One that is open stands in their place: there is never a second beside it.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import HapticPressable from '../../../components/HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import { PrimaryButton, QuietTextButton } from '../../../ui';
import { hourText } from '../../../utils/run/runLog';
import type { OpenOwn } from '../../../utils/own/ownSteps';
import { byExercise, saidOf, type SavedOwn } from '../../../utils/own/ownWorkout';
import { RunRow } from '../run/TrainRuns';
import { useWorkoutComment } from '../run/useRuns';
import { ownWords as w } from './ownWords';

export interface OwnWays { open: OpenOwn | null; onStart: () => void; onWrite: () => void }
const since = ({ w: own }: OpenOwn) => (own.from === null ? w.notFinished : w.openSince(hourText(own.from)));

export function OwnLead({ open, onStart, onWrite }: OwnWays): React.ReactElement {
  const sc = useTheme().semanticColors;
  if (open) {
    return (
      <>
        <PrimaryButton wrap label={w.goOn} onPress={onStart} testID="own-go-on" />
        <Text style={[typography.bodySmall, styles.note, { color: sc.textMuted }]}>{since(open)}</Text>
      </>
    );
  }
  return (
    <>
      <PrimaryButton wrap label={w.start} onPress={onStart} testID="own-start" />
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
  return (
    <View style={[styles.quiet, { borderBottomColor: sc.border }]}>
      <QuietTextButton label={w.start} onPress={onStart} size="small" underline testID="own-start" />
      <QuietTextButton label={w.write} onPress={onWrite} size="small" underline testID="own-write" />
    </View>
  );
}

/** The own workouts of today, each with its tick. */
export function OwnToday({ own, coached, onOpen }: { own: readonly SavedOwn[]; coached: boolean; onOpen: (one: SavedOwn) => void }): React.ReactElement {
  return <>{own.map((one, i) => <OwnRow key={one.key || one.id || i} own={one} coached={coached} onPress={() => onOpen(one)} testID={`train-own-${i}`} />)}</>;
}
function OwnRow({ own, coached, onPress, testID }: { own: SavedOwn; coached: boolean; onPress: () => void; testID: string }) {
  const said = useWorkoutComment(own.rounds[0]?.x ?? '', own.id, coached);
  return <RunRow title={w.saved('Today', own.savedAt)} line={[own.min ? `${own.min} min` : '', ...byExercise(own.rounds).map(({ x }) => x)].filter(Boolean).join(', ')} comment={said ? `${said.coach}: ${said.body}` : undefined} icon="checkmark" onPress={onPress} testID={testID} />;
}
/** One of them among the workouts before: every exercise with what was done. */
export function OwnLines({ own, coached }: { own: SavedOwn; coached: boolean }): React.ReactElement {
  const sc = useTheme().semanticColors;
  const said = useWorkoutComment(own.rounds[0]?.x ?? '', own.id, coached);
  return (
    <>
      {own.min ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{`${own.min} min`}</Text> : null}
      {byExercise(own.rounds).map(({ x, at }) => <Text key={x} style={[typography.bodySmall, { color: sc.textPrimary }]}>{`${x}: ${saidOf(own.rounds, at)}`}</Text>)}
      {own.words ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{own.words}</Text> : null}
      {said ? <Text style={[typography.bodySmall, { color: sc.textPrimary }]}>{`${said.coach}: ${said.body}`}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  write: { minHeight: 54, borderRadius: radius.button, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.gutter, marginTop: 12 },
  note: { marginTop: 8 },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.6 },
  quiet: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, minHeight: 56, alignItems: 'center', marginHorizontal: -4, borderBottomWidth: StyleSheet.hairlineWidth },
});
