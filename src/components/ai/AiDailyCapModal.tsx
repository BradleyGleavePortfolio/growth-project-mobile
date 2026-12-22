/**
 * AiDailyCapModal: the one pop-up every AI surface shows when the person has
 * reached a daily AI limit (src/lib/ai/aiDailyCap.ts). Title is the owner's
 * words verbatim; the body gives the reset time in the person's local time and
 * what keeps working. One "OK" closes it; nothing else on the surface is
 * blocked, so a later message (including a crisis message, which the server
 * never caps) can still be sent. EDGES-C-M: the picked sheet (MOCK-C3 B_cap),
 * without its counter: the app is not told the numbers here.
 */
import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import {
  AI_DAILY_CAP_DISMISS,
  AI_DAILY_CAP_TITLE,
  aiDailyCapBody,
  type AiDailyCap,
  type AiDailyCapAudience,
} from '../../lib/ai/aiDailyCap';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, radius, typography } from '../../theme/tokens';
import { PrimaryButton } from '../../ui';
import { useBottomInset } from '../../ui/layout/StyleCPage';
import { edgeInk } from '../EdgeMasthead';

export interface AiDailyCapModalProps {
  /** The cap to show; null hides the pop-up. */
  cap: AiDailyCap | null;
  audience: AiDailyCapAudience;
  onClose: () => void;
  testID?: string;
}

export default function AiDailyCapModal({
  cap,
  audience,
  onClose,
  testID = 'ai-daily-cap',
}: AiDailyCapModalProps): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const bottom = useBottomInset();
  const body = cap ? aiDailyCapBody(cap, audience) : '';

  return (
    <Modal
      visible={cap != null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      testID={testID}
    >
      <View style={[styles.backdrop, { backgroundColor: sc.overlay }]}>
        <View
          style={[styles.sheet, { backgroundColor: sc.bgSurface, paddingBottom: bottom + layout.footerBottomMin }]}
          accessibilityViewIsModal
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
        >
          <View style={[styles.grip, { backgroundColor: sc.border }]} />
          <Text style={[styles.title, { color: sc.textPrimary }]} accessibilityRole="header" testID={`${testID}-title`}>
            {AI_DAILY_CAP_TITLE}
          </Text>
          <Text style={[styles.body, { color: edgeInk(sc) }]} testID={`${testID}-body`}>
            {body}
          </Text>
          <PrimaryButton label={AI_DAILY_CAP_DISMISS} onPress={onClose} testID={`${testID}-ok`} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: layout.gutter, paddingTop: 10 },
  grip: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.chip, marginBottom: layout.gutter },
  title: { ...typography.h2, letterSpacing: 0, textAlign: 'center' },
  body: { ...typography.body, textAlign: 'center', marginTop: 10, marginBottom: layout.gutter },
});
