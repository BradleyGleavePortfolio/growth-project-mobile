/** SEVERAL-GIVE-M: the client list's quiet line about something given that ended after the coach had left its page. */
import React, { useCallback } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useGiving } from '../../../store/givingStore';
import { useTheme } from '../../../theme/ThemeProvider';
import { typography } from '../../../theme/tokens';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import { failedIn, giveSeen, runLine, type Run } from './giving';

export function GivenLine({ onOpen }: { onOpen: (run: number) => void }) {
  const run = useGiving((st) => st.runs.filter((r) => !r.going && !r.seen).pop());
  return run ? <Line key={run.key} run={run} onOpen={onOpen} /> : null;
}

function Line({ run, onOpen }: { run: Run; onOpen: (run: number) => void }) {
  const { semanticColors: sc } = useTheme();
  const words = runLine(run);
  const missed = failedIn(run).length > 0;
  // Six seconds in sight, as after a message; with someone left out it stays until it is opened.
  useFocusEffect(useCallback(() => {
    AccessibilityInfo.announceForAccessibility(words);
    if (missed) return undefined;
    const gone = setTimeout(() => giveSeen(run.key), 6000);
    return () => clearTimeout(gone);
  }, [words, missed, run.key]));
  return (
    <View style={s.line} testID="lookup-given">
      <Ionicons name={missed ? 'alert-circle-outline' : 'checkmark-circle-outline'} size={20} color={sc.accent} />
      <Text style={[s.words, { color: sc.textPrimary }]}>{words}</Text>
      <TextLink label="What happened" size="small" tone="accent" underline={false} onPress={() => onOpen(run.key)} labelStyle={s.open} testID="lookup-given-open" />
    </View>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, marginTop: 14 },
  words: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', flexGrow: 1, flexShrink: 1, flexBasis: 150 },
  open: { fontFamily: 'Inter_600SemiBold' },
});
