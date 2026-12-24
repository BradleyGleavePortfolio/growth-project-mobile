/**
 * K0 Welcome (prototype 77) as C7 Style B draws a welcome (B_welcome; the built one is auth/WelcomeScreen): forest to every
 * edge, the words in the lower half, one cream button. Roman sets the two-minute expectation. It scrolls at large text.
 */
import React from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { Screen } from '../../../../ui/layout/Screen';
import { PrimaryButton } from '../../../../ui/buttons/PrimaryButton';
import { AccentRule, Headline } from '../../../../ui/text/Headline';
import { QuietOverline } from '../../../../ui/sections/QuietSection';
import { RomanLine, useFittedTitle } from '../../../consultation/components';
import { useTheme } from '../../../../theme/ThemeProvider';
import { layout, spacing, typography } from '../../../../theme/tokens';
import type { CoachStepProps } from '../types';

export const K0_ROMAN =
  "I'm Roman. Let's set up your practice so your first client has somewhere good to land. About two minutes.";

export default function K0Welcome({ firstName, eyebrow, onNext }: CoachStepProps) {
  const { semanticColors: sc } = useTheme();
  const title = firstName ? `Welcome,\n${firstName}.` : 'Welcome.';
  const fitted = useFittedTitle(title, typography.display.fontSize);
  // The shared size stops at 24. A name that is still wider than a small page at large text goes on, so it breaks inside no word.
  const { width, fontScale } = useWindowDimensions();
  const room = (width - 2 * layout.gutter) / ((firstName?.length ?? 0) + 1) / Math.min(1.4, fontScale) / 0.5;
  const small = fitted.fontSize <= 24 && { fontSize: Math.max(16, Math.min(24, Math.floor(room))) };
  return (
    <Screen
      testID="coach-consult-K0"
      style={{ backgroundColor: sc.surface.forestBand }}
      contentStyle={styles.low}
      footer={<PrimaryButton label="Set up my practice" tone="cream" wrap onPress={onNext} testID="coach-consult-K0-cta" />}
    >
      <QuietOverline style={{ color: sc.textOnMastheadMuted }}>{eyebrow}</QuietOverline>
      <Headline level="display" style={[styles.headline, fitted, small, { color: sc.textOnAccent }]} testID="coach-consult-K0-title">
        {title}
      </Headline>
      <AccentRule />
      <RomanLine text={K0_ROMAN} onForest />
    </Screen>
  );
}

const styles = StyleSheet.create({
  low: { justifyContent: 'flex-end' },
  headline: { marginTop: spacing.md },
});
