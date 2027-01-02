/**
 * OWN-WORKOUT-M: Train's ways to an own workout. Without a workout of the coach they lead; under one they are a single quiet row, so
 * the coach's stays first and whole. One that is open stands in their place: there is never a second beside it.
 */
import React from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { PhysicianStart } from '../../../components/workout/PhysicianStart';
import type { PhysicianOk } from '../../../hooks/usePhysicianOk';
import { usePreferences } from '../../../hooks/usePreferences';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import { PrimaryButton, QuietTextButton } from '../../../ui';
import { hourText } from '../../../utils/run/runLog';
import type { OpenOwn } from '../../../utils/own/ownSteps';
import { byExercise, saidOf, type SavedOwn } from '../../../utils/own/ownWorkout';
import { ownWords as w } from './ownWords';

export interface OwnWays {
  open: OpenOwn | null; onStart: () => void; onWrite: () => void;
  /** None while the coach's workout over it starts with the physician's line: once on a page is enough. */
  physician?: PhysicianOk;
}
const since = ({ w: own }: OpenOwn) => (own.from === null ? w.notFinished : w.openSince(hourText(own.from)));

/** A row under the day: what was done, with its tick, or the way back into what is open. */
function Row({ title, line, icon, onPress, testID }: { title: string; line: string; icon: 'checkmark' | 'time-outline'; onPress: () => void; testID: string }) {
  const sc = useTheme().semanticColors;
  return (
    <HapticPressable
      intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={[title, line].filter(Boolean).join('. ')} testID={testID}
      style={({ pressed }: { pressed: boolean }) => [styles.row, { borderTopColor: sc.border, borderBottomColor: sc.border }, pressed && styles.pressed]}
    >
      <View style={styles.fill}>
        <Text style={[typography.h4, { color: sc.textPrimary }]}>{title}</Text>
        {line ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{line}</Text> : null}
      </View>
      <Ionicons name={icon} size={20} color={icon === 'checkmark' ? sc.accentText : sc.textMuted} />
    </HapticPressable>
  );
}

export function OwnLead({ open, onStart, onWrite, physician }: OwnWays): React.ReactElement {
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
      <PhysicianStart physician={physician} on="own">
        {(quiet) => <PrimaryButton wrap label={w.start} onPress={onStart} tone={quiet ? 'outline' : 'forest'} testID="own-start" />}
      </PhysicianStart>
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
export function OwnQuiet({ open, onStart, onWrite, physician }: OwnWays): React.ReactElement {
  const sc = useTheme().semanticColors;
  if (open) return <Row title={w.goOn} line={since(open)} icon="time-outline" onPress={onStart} testID="own-go-on" />;
  return (
    <View style={[styles.ways, { borderBottomColor: sc.border }, physician?.waits && styles.waits]}>
      <PhysicianStart physician={physician} on="own">
        {() => (
          <View style={styles.quiet}>
            <QuietTextButton label={w.start} onPress={onStart} size="small" underline testID="own-start" style={styles.way} />
            <QuietTextButton label={w.write} onPress={onWrite} size="small" underline testID="own-write" style={styles.way} />
          </View>
        )}
      </PhysicianStart>
    </View>
  );
}

/** The own workouts of today, each with its tick. */
export function OwnToday({ own, onOpen }: { own: readonly SavedOwn[]; onOpen: (one: SavedOwn) => void }): React.ReactElement | null {
  if (!own.length) return null;
  return (
    <View style={styles.today} testID="train-own-today">
      {own.map((one, i) => (
        <Row
          key={one.key || one.id || i} title={w.saved('Today', one.savedAt)} line={[one.min ? `${one.min} min` : '', ...byExercise(one.rounds).map(({ x }) => x)].filter(Boolean).join(', ')}
          icon="checkmark" onPress={() => onOpen(one)} testID={`train-own-${i}`}
        />
      ))}
    </View>
  );
}
/** One of them among the workouts before, or as its coach reads it: every exercise with what was done. */
export function OwnLines({ own, look }: { own: SavedOwn; look?: Record<'body' | 'meta', TextStyle> }): React.ReactElement {
  const sc = useTheme().semanticColors;
  const system = usePreferences().prefs.units;
  const { body, meta } = look ?? { body: typography.bodySmall, meta: [typography.bodySmall, { color: sc.textMuted }] };
  return (
    <>
      {own.min ? <Text style={meta}>{`${own.min} min`}</Text> : null}
      {byExercise(own.rounds).map(({ x, at }) => <Text key={x} style={[body, { color: sc.textPrimary }]}>{`${x}: ${saidOf(own.rounds, at, system)}`}</Text>)}
      {own.words ? <Text style={look ? body : meta}>{look ? `Client note: ${own.words}` : own.words}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  write: { minHeight: 54, borderRadius: radius.button, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.gutter, marginTop: 12 },
  note: { marginTop: 8 },
  fill: { flex: 1 },
  way: { maxWidth: '100%' },
  ways: { marginHorizontal: -4, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  waits: { paddingVertical: 20 },
  today: { marginHorizontal: layout.gutter, marginBottom: 24 },
  row: { minHeight: 64, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, marginTop: -StyleSheet.hairlineWidth },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.6 },
  quiet: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, minHeight: 56, alignItems: 'center', marginHorizontal: -4 },
});
