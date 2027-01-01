/** OWN-WORKOUT-M: a workout of the client's own, as the coach reads it: whose it is, its day, and each exercise with what was done of it. */
import React from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, spacing } from '../../../theme/tokens';
import { nearDay, ownName, type SavedOwn } from '../../../utils/own/ownWorkout';
import { instantDay } from '../../../utils/workout/workoutDay';
import { OwnLines } from '../../client/own/TrainOwn';

export function CoachOwnCard({ own, first, look }: { own: SavedOwn; first?: string; look: Record<'heading' | 'body' | 'meta', TextStyle> }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text style={[look.heading, styles.name]}>{ownName(own.rounds)}</Text>
        <View style={[styles.chip, { backgroundColor: sc.surface.sage }]}><Text style={[look.meta, { color: sc.textPrimary }]}>{`Added by ${first ?? 'the client'}`}</Text></View>
      </View>
      <Text style={look.meta}>{nearDay(own.day, instantDay(Date.now()))}</Text>
      <OwnLines own={own} look={look} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md, rowGap: spacing.xs },
  name: { flexShrink: 1 },
  chip: { borderRadius: radius.chip, paddingHorizontal: spacing.md, paddingVertical: 4 },
});
