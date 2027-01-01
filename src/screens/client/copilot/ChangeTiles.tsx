/** Now -> Suggested, the one fact of a plan change (CP-A-20), shared by the client's card and the coach's row. */
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { forestPop, pathTint, radius, typography } from '../../../theme/tokens';
import { COPILOT_COPY as C } from './pathChangeWords';
import { ledger } from './ledger';

/** Style A's change tiles on the client's card (.ba; Sol B-G2, Opus B-878R2-G2). */
const BA = { now: '#F5F6F1', nextLine: '#D2E2B4' } as const;

/** REFINE-2-3: from this letter size on, the two tiles stand one under the other, and the coach's Approve and Edit too. At 110 percent a number no longer fits beside the other on a phone 360 wide. */
export const CHANGE_STACKS_FROM = 1.1;
export const useChangeStacks = (): boolean => useWindowDimensions().fontScale >= CHANGE_STACKS_FROM;
/** How far a value grows: "7,000 kcal" then still stands on one line of a 320 pt phone. */
const VALUE_GROWS = 2;

/**
 * `inset`: the tiles sit on the coach's grey panel, so Now is white there and its own look stays. The client's card
 * draws style A's tiles: Now #F5F6F1, Suggested leaf with the #D2E2B4 hairline, both labels 12 in #5A5A56 with no
 * tracking, both values 15.5 semibold in ink, a 20 moss arrow.
 */
export function ChangeTiles({ from, to, inset = false }: { from: string; to: string; inset?: boolean }) {
  const { semanticColors: sc } = useTheme();
  const stacked = useChangeStacks();
  // One under the other, a number and its unit are one word; beside each other the tile can be too narrow for that.
  const shown = (text: string) => (stacked ? text.replace(/ (?=kcal$)/, '\u00a0') : text);
  const grows = stacked ? VALUE_GROWS : undefined;
  const tile = stacked ? s.tile : [s.tile, s.half];
  const label = (next: boolean) => (inset ? [typography.caption, { color: next ? forestPop.forest : sc.textMuted }] : [s.label, { color: ledger.muted }]);
  const value = (next: boolean) => (inset ? [typography.bodyMd, s.value, { color: next ? forestPop.forest : sc.textPrimary }] : [s.figure, { color: sc.textPrimary }]);
  return (
    <View style={stacked ? s.stack : s.row} accessible accessibilityLabel={`${C.now}, ${from}. ${C.next}, ${to}.`} testID="copilot-tiles">
      <View style={[tile, { backgroundColor: inset ? sc.bgSurface : BA.now }]} testID="copilot-tile-now">
        <Text style={label(false)}>{C.now}</Text>
        <Text style={value(false)} maxFontSizeMultiplier={grows}>{shown(from)}</Text>
      </View>
      <Ionicons name={stacked ? 'arrow-down' : 'arrow-forward'} size={inset ? 16 : 20} color={forestPop.moss} style={s.arrow} testID="copilot-tiles-arrow" />
      <View style={[tile, { backgroundColor: pathTint.leaf, borderColor: inset ? forestPop.leaf : BA.nextLine, borderWidth: 1 }]} testID="copilot-tile-next">
        <Text style={label(true)}>{C.next}</Text>
        <Text style={value(true)} maxFontSizeMultiplier={grows}>{shown(to)}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // Stretch: both tiles keep one height when a value wraps at large text.
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  stack: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  arrow: { alignSelf: 'center' },
  half: { flex: 1 },
  tile: { borderRadius: radius.button, paddingHorizontal: 12, paddingVertical: 10, gap: 2, minHeight: 56, justifyContent: 'center' },
  value: { fontWeight: '600' },
  // .ba small, .ba b
  label: { fontFamily: 'Inter_400Regular', fontWeight: '400', fontSize: 12, lineHeight: 16 },
  figure: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15.5, lineHeight: 20 },
});
