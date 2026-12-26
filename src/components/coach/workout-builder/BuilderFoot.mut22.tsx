/**
 * BUILDER-TOP-2-M: the foot of the workout builder (K3 C_day, C_offline): "Add exercise", the one filled button of the page, in
 * sight over the tab bar wherever the list stands. Adding needs a connection: without one the button is grey, and the line right
 * over it says so. The foot never shrinks; the list over it does.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui';

export interface BuilderFootProps {
  line: string | null; // why nothing can be added now: there is no connection
  off: boolean; // Undo runs, or waits for its answer
  busy: boolean; // a save runs: the button turns
  onAdd: () => void;
}
export default function BuilderFoot({ line, off, busy, onAdd }: BuilderFootProps) {
  const { semanticColors: sc } = useTheme();
  return (
    <View testID="builder-foot" style={styles.foot}>
      {line ? <Text testID="builder-add-line" accessibilityLiveRegion="polite" style={[styles.line, { color: sc.textPrimary }]}>{line}</Text> : null}
      <PrimaryButton testID="builder-add" label="Add exercise" disabled={off || line !== null} loading={busy} onPress={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({
  // The tab bar right under it keeps clear of the phone's own edge.
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: layout.gutter, paddingTop: layout.footerTopGap, paddingBottom: layout.footerBottomGap },
  line: { ...typography.bodySmall, textAlign: 'center', marginBottom: layout.footerTopGap },
});
