/** What a page of Health could not do, on the page surface with a hairline, not a tinted box; it stands until it is dismissed. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../../components/HapticPressable';
import { useTheme } from '../../../../theme/ThemeProvider';
import { radius, semantic, spacing, typography } from '../../../../theme/tokens';
import { quietActions } from '../../../../ui';

export default function HealthNotice({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View
      style={[styles.notice, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Ionicons name="alert-circle-outline" size={18} color={semantic.warning.fg} />
      <Text style={[styles.text, { color: sc.textPrimary }]}>{text}</Text>
      <HapticPressable
        intent="light"
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        style={({ pressed }) => [quietActions.action, styles.dismiss, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[quietActions.label, { color: sc.accentText }]}>Dismiss</Text>
      </HapticPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.card,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  text: {
    ...typography.bodySmall,
    flex: 1,
  },
  dismiss: {
    marginRight: 0,
  },
});
