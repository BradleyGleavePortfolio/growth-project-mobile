/** RUN-LOG-M: Train's rows for runs: the clock that runs, the runs of today with their numbers, and the way to log one. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { hourText, numbersText, runKind, unitFor, type SavedRun, type UnitSystem } from '../../../utils/run/runLog';
import type { RunAnswers } from '../../../utils/run/runAnswers';
import { runWords as w } from './runWords';

type Row = { title: string; line?: string; comment?: string; icon: 'chevron-forward' | 'checkmark' | 'time-outline'; onPress: () => void; testID: string };
function RunRow({ title, line, comment, icon, onPress, testID }: Row) {
  const sc = useTheme().semanticColors;
  return (
    <HapticPressable
      intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={[title, line, comment].filter(Boolean).join('. ')} testID={testID}
      style={({ pressed }: { pressed: boolean }) => [styles.row, { borderTopColor: sc.border, borderBottomColor: sc.border }, pressed && styles.pressed]}
    >
      <View style={styles.fill}>
        <Text style={[typography.h4, { color: sc.textPrimary }]}>{title}</Text>
        {line ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{line}</Text> : null}
        {comment ? <Text style={[typography.bodySmall, { color: sc.textPrimary }]}>{comment}</Text> : null}
      </View>
      <Ionicons name={icon} size={icon === 'checkmark' ? 20 : 18} color={icon === 'checkmark' ? sc.accentText : sc.textMuted} />
    </HapticPressable>
  );
}

/** Over the day: it goes on, so it is the first thing to come back to. */
export function RunningClock({ clock, onOpen }: { clock: RunAnswers | null; onOpen: () => void }): React.ReactElement | null {
  const kind = runKind(clock?.kind);
  if (!clock?.clock || !kind) return null;
  return (
    <View style={styles.rows}>
      <RunRow title={kind.word} line={clock.clock.pausedAt ? w.pausedSince : w.running(hourText(clock.clock.startedAt))} icon="time-outline" onPress={onOpen} testID="train-run-clock" />
    </View>
  );
}
export function TrainRuns({ runs, system, commentOf, onLog, onOpen }: {
  runs: readonly SavedRun[]; system: UnitSystem; commentOf: (run: SavedRun) => { coach: string; body: string } | null; onLog: () => void; onOpen: (run: SavedRun) => void;
}): React.ReactElement {
  return (
    <View style={styles.rows} testID="train-runs">
      {runs.map((run, i) => {
        const said = commentOf(run);
        return (
          <RunRow
            key={run.id ?? run.key ?? i} title={run.kind.word} line={numbersText(run, unitFor(run.kind, system))} comment={said ? `${said.coach}: ${said.body}` : undefined}
            icon="checkmark" onPress={() => onOpen(run)} testID={`train-run-${i}`}
          />
        );
      })}
      <RunRow title={w.log} icon="chevron-forward" onPress={onLog} testID="train-log-run" />
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { marginHorizontal: layout.gutter, marginTop: 16, marginBottom: 20 },
  row: { minHeight: 64, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, marginTop: -StyleSheet.hairlineWidth },
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
});
