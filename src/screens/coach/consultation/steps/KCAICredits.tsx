/**
 * KC "Your AI credits." (CREDITBUILD-143; CREDITS-CLEAR-M, roman_D1_credits; owner #DYN-E88 point 1 and #ALM-E210): after
 * "Meet Roman.", before K8, head coaches only. The free amount of each month, large, that it is free every month, and the
 * day it comes back; how credits work is one tap away. Never a word, number or bar about credits used, also when a coach
 * comes back to the setup weeks later. One Continue; nothing on this page charges or changes anything.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Headline, PrimaryButton, QuietOverline } from '../../../../ui';
import { Screen } from '../../../../ui/layout/Screen';
import { FitText } from '../../../../ui/text/FitText';
import { useTheme } from '../../../../theme/ThemeProvider';
import { layout, spacing, typography } from '../../../../theme/tokens';
import { formatCents } from '../../../../api/types/coachAIBudget';
import HowCreditsWorkSheet from '../../../../components/coach/credits/HowCreditsWorkSheet';
import { CREDIT_FREE_COPY, CREDIT_SETUP_COPY, comeBackLine, howRows } from '../../../../components/coach/credits/creditCopy';
import type { CoachCredits } from '../../../../components/coach/credits/useCoachCredits';
import { StepTop } from './StepTop';
import type { CoachStepProps } from '../types';

export default function KCAICredits({ onNext, onBack, onFinishLater, progress, eyebrow, credits }: CoachStepProps) {
  return (
    <Screen
      header={<StepTop progress={progress} onBack={onBack} onFinishLater={onFinishLater} />}
      footer={<PrimaryButton label={CREDIT_SETUP_COPY.cta} onPress={onNext} testID="kc-continue" />}
      testID="coach-step-KC"
    >
      <QuietOverline style={styles.eyebrow}>{eyebrow}</QuietOverline>
      <Headline level="h1" style={styles.title} testID="kc-title">{CREDIT_SETUP_COPY.title}</Headline>
      {credits ? <FreeEveryMonth credits={credits} /> : null}
    </Screen>
  );
}

function FreeEveryMonth({ credits: { budget, packsSold } }: { credits: CoachCredits }) {
  const { semanticColors: sc } = useTheme();
  const [open, setOpen] = useState(false);
  const amount = formatCents(budget.base_displayed_cents);
  const back = comeBackLine(budget.period_end);
  return (
    <View style={styles.room} testID="kc-room">
      <View accessible accessibilityLabel={`${amount}. ${CREDIT_FREE_COPY.free}${back ? ` ${back}` : ''}`} testID="kc-free">
        <FitText style={[styles.amount, { color: sc.accentText }]} room={(w) => w - 2 * layout.gutter} maxFontSizeMultiplier={1.1} testID="kc-amount">{amount}</FitText>
        <Text style={[styles.free, { color: sc.textPrimary }]} maxFontSizeMultiplier={1.4}>{CREDIT_FREE_COPY.free}</Text>
        {back ? <Text style={[styles.back, { color: sc.textMuted }]}>{back}</Text> : null}
      </View>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={CREDIT_FREE_COPY.how} testID="kc-how"
        style={({ pressed }) => [styles.how, pressed && styles.pressed]}>
        <Text style={[styles.howText, { color: sc.accentText }]}>{CREDIT_FREE_COPY.how}</Text>
        <Ionicons name="chevron-forward" size={17} color={sc.accentText} />
      </Pressable>
      {open ? <HowCreditsWorkSheet rows={howRows(budget.base_displayed_cents, packsSold)} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  eyebrow: { marginTop: spacing.xl },
  title: { marginTop: spacing.md },
  room: { flexGrow: 1, justifyContent: 'center' },
  // Drawn with a line as high as the letters. Android cuts the foot of the dollar sign below 1.25, so the line is 155 high
  // and the 31 more are taken out of the room around it.
  amount: { fontFamily: typography.h3.fontFamily, fontWeight: typography.h3.fontWeight, fontVariant: ['lining-nums'], fontSize: 124, lineHeight: 155, marginTop: -15, marginBottom: -6, marginLeft: -5 },
  free: { ...typography.h1, letterSpacing: 0 },
  back: { ...typography.body, marginTop: 6 },
  how: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: layout.touchMin, marginTop: spacing.md },
  howText: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15, lineHeight: 20 },
  pressed: { opacity: 0.6 },
});
