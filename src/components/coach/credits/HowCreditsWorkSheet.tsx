/**
 * "How credits work" (CREDITS-CLEAR-M, roman_D2_how; owner #ALM-E210 "d + the one more tap"): what is true about the free
 * credits, one tap away from the setup page. Built as CreditMomentSheet: Close, the dim page and Android's Back shut it, and
 * with large text the rows scroll while the title and Close stay. Nothing is bought here.
 */
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing } from '../../../theme/tokens';
import { Headline, TextLink } from '../../../ui';
import { useScreenInsets } from '../../../ui/layout/Screen';
import CreditGuideRows from './CreditGuideRows';
import { CREDIT_FREE_COPY, type CreditGuideRow } from './creditCopy';

export default function HowCreditsWorkSheet({ rows, onClose }: { rows: readonly CreditGuideRow[]; onClose: () => void }) {
  const { semanticColors: sc } = useTheme();
  const insets = useScreenInsets();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: sc.overlay }]}
        onPress={onClose}
        accessible={false}
        importantForAccessibility="no"
        testID="how-credits-work-scrim"
      />
      <View style={styles.dock} pointerEvents="box-none">
        <View
          style={[styles.sheet, { backgroundColor: sc.bgSurface, paddingBottom: Math.max(insets.bottom, layout.footerBottomMin) }]}
          accessibilityViewIsModal
          testID="how-credits-work"
        >
          <View style={[styles.grip, { backgroundColor: sc.border }]} />
          <View style={styles.head}>
            <Headline level="h2" style={styles.title}>{CREDIT_FREE_COPY.how}</Headline>
            <TextLink label={CREDIT_FREE_COPY.close} onPress={onClose} tone="accent" underline={false} style={styles.close} labelStyle={styles.closeText} testID="how-credits-work-close" />
          </View>
          <ScrollView bounces={false} style={styles.rows} contentContainerStyle={styles.body}>
            <CreditGuideRows rows={rows} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dock: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: spacing.sm },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: radius.chip, marginBottom: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: layout.touchMin, paddingHorizontal: layout.gutter },
  title: { flexShrink: 1 },
  close: { minWidth: layout.touchMin, alignItems: 'flex-end', paddingHorizontal: 0 },
  closeText: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15, lineHeight: 20, letterSpacing: 0 },
  rows: { flexGrow: 0 },
  body: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
});
