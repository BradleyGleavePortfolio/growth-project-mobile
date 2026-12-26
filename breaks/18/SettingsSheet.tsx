/**
 * COACH-SETTINGS-C-M: the one shell of both sheets of coach Settings: from the bottom, grab line, serif title, then the
 * fields, what went wrong, one filled button and a quiet Cancel. It ends over the keyboard and grows up to the status
 * bar; what does not fit scrolls under the title. The Back of an Android phone is Cancel; neither works while `held`.
 */
import React, { useEffect } from 'react';
import { AccessibilityInfo, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../src/theme/ThemeProvider';
import { layout, radius, typography, withAlpha } from '../../src/theme/tokens';
import { PrimaryButton, TextLink, useWindowInsets } from '../../src/ui';
import { useFieldInView } from '../../src/ui/layout/keepInView';
import { KeyboardAvoidingView } from '../../src/ui/layout/KeyboardAvoidingView';
import { StyleCProblem } from '../../src/ui/layout/StyleCYouPage';

export function SettingsSheet({ visible, title, error, action, spoken, busy, held, onAction, onCancel, children }: {
  visible: boolean; title: string; error: string; action: string; /** The button for a screen reader. */ spoken: string;
  busy: boolean; /** What is sent cannot be left. */ held?: boolean; onAction: () => void; onCancel: () => void; children?: React.ReactNode;
}) {
  const sc = useTheme().semanticColors;
  const { top, bottom } = useWindowInsets();
  const { ref, ...fieldInView } = useFieldInView();
  // An iPhone does not read a live region.
  useEffect(() => {
    if (error && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error);
  }, [error]);
  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={() => { if (!held) onCancel(); }}>
      <KeyboardAvoidingView style={[s.veil, { backgroundColor: withAlpha(sc.textPrimary, 0.42), paddingTop: top }]}>
        <View style={[s.sheet, { backgroundColor: sc.bgPrimary }]} accessibilityViewIsModal>
          <View testID="settings-sheet-grab" style={[s.grab, { backgroundColor: sc.border }]} />
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[s.title, { color: sc.textPrimary }]}>{title}</Text>
          <ScrollView ref={ref} {...fieldInView} style={s.body} contentContainerStyle={[s.inner, { paddingBottom: bottom + 16 }]}
            keyboardShouldPersistTaps="handled" alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>
            {children}
            {error ? <StyleCProblem live="assertive">{error}</StyleCProblem> : null}
            <PrimaryButton label={action} accessibilityLabel={spoken} loading={busy} onPress={onAction} style={s.action} />
            <TextLink label="Cancel" disabled={busy} onPress={onCancel} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  veil: { flex: 1, justifyContent: 'flex-end' },
  sheet: { flexShrink: 1, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: layout.gutter, paddingTop: 10 },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.chip },
  title: { ...typography.h2, marginTop: 14, marginBottom: 14 },
  body: { flexGrow: 0 },
  inner: { gap: 12 },
  action: { marginTop: 4 },
});
