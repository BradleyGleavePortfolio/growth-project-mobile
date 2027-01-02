/** RUN-LOG-M: Train's rows for runs: the clock that runs, the runs of today with their numbers, and the ways to start one and to log one. */
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { usePreferences } from '../../../hooks/usePreferences';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { numbersText, runKind, runSentence, unitFor, type SavedRun } from '../../../utils/run/runLog';
import type { LiveRun } from '../../../utils/run/live/types';
import { useLiveRun } from '../../../utils/run/live/useLiveRun';
import { liveLine } from './LiveRun';
import { runWords as w } from './runWords';
import { useRunComment } from './useRuns';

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
export function RunningClock({ userId, onOpen }: { userId: string | undefined; onOpen: () => void }): React.ReactElement | null {
  const { run } = useLiveRun(userId);
  return run?.clock ? <RunningRow run={run} onOpen={onOpen} /> : null;
}
/** Its units are asked for here: a day without a run asks for none. */
function RunningRow({ run, onOpen }: { run: LiveRun; onOpen: () => void }) {
  const system = usePreferences().prefs.units;
  return (
    <View style={styles.rows}>
      <RunRow title={runKind(run.kind)?.word ?? run.kind} line={liveLine(run, system)} icon="time-outline" onPress={onOpen} testID="train-run-clock" />
    </View>
  );
}
/** No second run while one goes on. */
function StartRow({ userId, onStart }: { userId: string | undefined; onStart: () => void }) {
  return useLiveRun(userId).run?.clock ? null : <RunRow title={w.start} icon="chevron-forward" onPress={onStart} testID="train-start-run" />;
}
/** A run on Train. Its units and the coach's line are asked for here, so a day without a run asks for neither. */
function LoggedRun({ run, coached, onPress, testID }: { run: SavedRun; coached: boolean; onPress: () => void; testID: string }) {
  const system = usePreferences().prefs.units;
  const said = useRunComment(run, coached);
  return <RunRow title={run.kind.word} line={numbersText(run, unitFor(run.kind, system))} comment={said ? `${said.coach}: ${said.body}` : undefined} icon="checkmark" onPress={onPress} testID={testID} />;
}
/** The same of a run among the workouts before it: one sentence, and what the coach wrote back. */
export function RunLines({ run, coached, style }: { run: SavedRun; coached: boolean; style: StyleProp<TextStyle> }): React.ReactElement {
  const system = usePreferences().prefs.units;
  const said = useRunComment(run, coached);
  const sentence = runSentence(run, system);
  return (
    <>
      {sentence ? <Text style={style}>{sentence}</Text> : null}
      {said ? <Text style={style}>{`${said.coach}: ${said.body}`}</Text> : null}
    </>
  );
}
export function TrainRuns({ runs, userId, coached, onStart, onLog, onOpen }: { runs: readonly SavedRun[]; userId: string | undefined; coached: boolean; onStart: () => void; onLog: () => void; onOpen: (run: SavedRun) => void }): React.ReactElement {
  return (
    <View style={styles.rows} testID="train-runs">
      {runs.map((run, i) => <LoggedRun key={run.id ?? run.key ?? i} run={run} coached={coached} onPress={() => onOpen(run)} testID={`train-run-${i}`} />)}
      <StartRow userId={userId} onStart={onStart} />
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
