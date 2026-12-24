/**
 * COACH-PACKAGE-PARTS-C-M: the green top of the two package sheets that fill the height (Add content, Send to clients),
 * and the looks they share: labels on the sand, white fields and cards with a hairline edge, one forest button.
 */
import React, { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../../theme/ThemeProvider';
import { colors, layout, radius, spacing, typography, type SemanticTokens } from '../../../../theme/tokens';
import { useWindowInsets } from '../../../../ui/layout/ScreenArea';

export default function SheetTop({ title, onClose, closeLabel }: { title: string; onClose?: () => void; closeLabel?: string }) {
  const { semanticColors: sc } = useTheme();
  // An iPhone page sheet starts under the clock; on Android it is the whole window.
  const clock = useWindowInsets().top;
  return (
    <View style={[s.top, { backgroundColor: sc.surface.masthead, paddingTop: (Platform.OS === 'ios' ? 0 : clock) + spacing.lg }]}>
      <Text accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.6} style={[s.title, { color: sc.textOnAccent }]}>{title}</Text>
      {onClose ? (
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} style={({ pressed }) => [s.close, pressed && s.pressed]}>
          <Ionicons name="close" size={24} color={sc.textOnAccent} />
        </Pressable>
      ) : null}
    </View>
  );
}

const CARD_PAD = 20;
/** The iPhone's calendar in line needs 280 pt; one more for the card's two edges. */
const CALENDAR = 281;
/**
 * The phone's own date picker in forest. iPhone: the picked day and the arrows; 8 pt of the card stay beside the calendar,
 * less on a phone too narrow for that. Android: the two buttons of its window; the day there keeps the native theme's
 * colour, which only a new build can change.
 */
export function usePickerLook() {
  const { semanticColors: sc } = useTheme();
  const { width } = useWindowDimensions();
  const button = { textColor: sc.accent };
  return Platform.OS === 'ios'
    ? { accentColor: sc.accent, style: { marginHorizontal: Math.min(8, (width - 2 * layout.gutter - CALENDAR) / 2) - CARD_PAD } }
    : { positiveButton: button, negativeButton: button };
}

export function useSheetStyles() {
  const { semanticColors: sc } = useTheme();
  return useMemo(() => makeStyles(sc), [sc]);
}

const makeStyles = (sc: SemanticTokens) => {
  const white = { backgroundColor: sc.bgSurface, borderWidth: StyleSheet.hairlineWidth, borderColor: sc.border };
  const small = { ...typography.bodySmall, color: colors.graphite };
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: sc.bgPrimary },
    content: { paddingHorizontal: layout.gutter, paddingTop: 20, paddingBottom: 60, gap: 20 },
    group: { gap: 8 },
    label: { ...small, fontFamily: typography.micro.fontFamily, fontWeight: '600' },
    small,
    words: { ...typography.body, color: sc.textPrimary },
    strong: { ...typography.bodyMd, color: sc.textPrimary },
    card: { ...white, borderRadius: radius.card, padding: CARD_PAD, gap: 16 },
    line: { height: StyleSheet.hairlineWidth, backgroundColor: sc.border },
    field: { ...white, minHeight: 52, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.input },
    fieldText: { fontFamily: typography.body.fontFamily, fontSize: typography.body.fontSize, color: sc.textPrimary },
    button: {
      minHeight: layout.buttonHeight, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 20,
      borderRadius: radius.button, backgroundColor: sc.accent,
    },
    buttonText: { ...typography.bodyMd, textAlign: 'center', color: sc.textOnAccent },
  });
};

const s = StyleSheet.create({
  top: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: layout.gutter, paddingBottom: spacing.lg,
    borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet,
  },
  title: { ...typography.h1, flex: 1, marginTop: 2 },
  // The sign has 10 pt of its own on each side: this puts it on the page's side line.
  close: { width: layout.touchMin, height: layout.touchMin, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
