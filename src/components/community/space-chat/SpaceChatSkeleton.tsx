/**
 * CHAT-LOOK-M (drawing S2_s01_loading): the shape of messages while the space's first page loads: five rows, a 40 pt tile
 * and two bars, in sage and still (no turning circle, nothing for Reduce Motion to stop). Each part stands where
 * SpaceChatRow puts its tile, name and words, so nothing moves when they come.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { forestPop as fp, spacing } from '../../../theme/tokens';

/** The name's and the words' widths, row by row. */
const ROWS: readonly (readonly [`${number}%`, `${number}%`])[] = [['32%', '78%'], ['40%', '58%'], ['28%', '88%'], ['36%', '66%'], ['30%', '50%']];

export default function SpaceChatSkeleton({ testID }: { testID?: string }): React.ReactElement {
  return (
    <View style={s.list} accessible accessibilityRole="progressbar" accessibilityLabel="Loading messages" testID={testID}>
      {ROWS.map(([name, words]) => (
        <View key={words} style={s.row} testID="space-chat-loading-row">
          <View style={s.tile} testID="space-chat-loading-tile" />
          <View style={s.main}>
            <View style={[s.bar, { width: name }]} testID="space-chat-loading-bar" />
            <View style={[s.bar, { width: words }]} testID="space-chat-loading-bar" />
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  list: { flex: 1, paddingVertical: spacing.sm, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 10, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  tile: { width: 40, height: 40, borderRadius: 12, backgroundColor: fp.sage },
  main: { flex: 1, gap: 10, paddingTop: 3 },
  bar: { height: 14, borderRadius: 7, backgroundColor: fp.sage },
});
