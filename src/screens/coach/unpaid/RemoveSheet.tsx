/**
 * The question before a client is removed (sheet 93, panel 3; the shape of StyleCSheet, with the four lines in a card):
 * what it does, one button with the client's name, one quiet way back. With large text the lines scroll and both buttons stay.
 */
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { useNextWindow } from '../../../hooks/useNextWindow';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography, withAlpha } from '../../../theme/tokens';
import { PrimaryButton, QuietTextButton, useWindowInsets } from '../../../ui';
import { useBottomInset } from '../../../ui/layout/StyleCPage';
import { useCardStyles } from '../home-v11/HomeParts';
import { useFirstSecond } from './useFirstSecond';
import type { UnpaidItem } from './unpaidData';
import { sheetWords } from './unpaidWords';

export function RemoveSheet({ window: w, onRemove }: { window: ReturnType<typeof useNextWindow<UnpaidItem>>; onRemove: (item: UnpaidItem) => void }): React.ReactElement | null {
  const sc = useTheme().semanticColors;
  const cs = useCardStyles();
  const top = useWindowInsets().top; // a Modal covers the whole window, the band without a signal too
  const bottom = useBottomInset();
  // The button may come up where the card was tapped: the second of two quick taps removes nobody (DECISION 8012567068).
  const first = useFirstSecond(w.visible ? w.opening : null);
  const item = w.of;
  if (!item) return null;
  const words = sheetWords(item);
  const back = () => w.close();
  return (
    <Modal key={w.opening} visible={w.visible} transparent animationType="slide" onRequestClose={back} onDismiss={w.onGone} statusBarTranslucent>
      <Pressable style={[s.scrim, { flexBasis: top + layout.touchMin + radius.sheet, backgroundColor: withAlpha(sc.textPrimary, 0.42) }]} onPress={back} accessible={false} importantForAccessibility="no" testID="unpaid-scrim" />
      <View accessibilityViewIsModal onAccessibilityEscape={back} style={[s.sheet, { backgroundColor: sc.bgPrimary, paddingBottom: bottom + 12 }]} testID="unpaid-sheet">
        <View style={[s.grab, { backgroundColor: sc.border }]} />
        <ScrollView style={s.scroll} contentContainerStyle={s.content} bounces={false}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[typography.h2, s.title, { color: sc.textPrimary }]}>{words.title}</Text>
          <View style={[cs.card, s.card]}>
            {words.lines.map((line, i) => <Text key={line} style={[cs.body, s.line, { color: sc.textPrimary }, i > 0 && cs.rowLine]}>{line}</Text>)}
          </View>
        </ScrollView>
        <View style={s.act} onTouchStart={first.down}>
          <PrimaryButton label={words.button} wrap haptic={false} onPress={() => { if (first.takes()) onRemove(item); }} testID="unpaid-sheet-remove" />
        </View>
        <QuietTextButton label={words.back} align="center" labelStyle={s.backText} onPress={back} style={s.back} testID="unpaid-sheet-back" />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flexGrow: 1, flexShrink: 0, marginBottom: -radius.sheet }, // a strip of it stays over the longest sheet
  sheet: { flexShrink: 1, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: layout.gutter, paddingTop: 10 },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.chip, marginBottom: 16 },
  scroll: { flexGrow: 0, flexShrink: 1, marginHorizontal: -layout.gutter },
  content: { paddingHorizontal: layout.gutter, paddingBottom: 6 },
  act: { marginTop: 12 }, // words that roll never touch the button
  title: { fontSize: 30, lineHeight: 36, marginBottom: 14 },
  card: { paddingVertical: 0, paddingHorizontal: 0 },
  line: { fontSize: 15, lineHeight: 22, letterSpacing: 0, paddingVertical: 13, paddingHorizontal: 16 },
  back: { marginTop: 8 },
  backText: { ...typography.bodyMd, lineHeight: 22 },
});
