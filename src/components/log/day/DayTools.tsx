/**
 * FOOD-C2-MATCH-M (C_first, C_add .c-big2): the row of drawn tools over the foods, on a first day and in the Add sheet. The
 * tools it is given share the width equally, 8 apart: one is as wide as the page, two are halves. No place is ever empty.
 */
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import HapticPressable from '../../HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, typography } from '../../../theme/tokens';
import { SheetGlyph, type SheetGlyphName } from '../AddSheetGlyphs';

export interface DayTool {
  label: string;
  glyph: SheetGlyphName;
  onPress: () => void;
  /** What a screen reader says, where it is more than the label. */
  spoken?: string;
  hint?: string;
  testID?: string;
}

export default function DayTools({ tools, style, testID }: { tools: DayTool[]; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={[s.row, style]} testID={testID}>
      {tools.map((t) => (
        <HapticPressable key={t.label} intent="light" containerStyle={s.cell} style={[s.tool, { borderColor: sc.accent }]} onPress={() => t.onPress()}
          accessibilityRole="button" accessibilityLabel={t.spoken ?? t.label} accessibilityHint={t.hint} testID={t.testID}>
          <SheetGlyph name={t.glyph} size={24} color={sc.accentText} />
          <Text style={[s.words, { color: sc.accentText }]}>{t.label}</Text>
        </HapticPressable>
      ))}
    </View>
  );
}

// A 1 pt forest border, corner 16, at least 72 tall, the glyph above the words, 6 between them, Inter 500 15/19. The tools of a
// row are equally tall, their glyphs at one height, where the words of one take a second line.
const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  cell: { flex: 1 },
  tool: { flexGrow: 1, minHeight: 72, paddingVertical: 10.5, paddingHorizontal: 12, gap: 6, alignItems: 'flex-start',
    borderRadius: radius.card, borderWidth: 1 },
  words: { ...typography.bodyMd, fontSize: 15, lineHeight: 19, letterSpacing: 0 },
});
