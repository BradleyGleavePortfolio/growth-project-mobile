/**
 * The row of a setup page that is not laid out by CoachStepFrame: Back, "Finish later" and the bars, at the same place, with
 * the same words and test ids. `light`: in cream, for the page with Roman's picture behind it (KR); without it as on every page.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { TextLink } from '../../../../ui';
import { ScreenTopBar } from '../../../../ui/layout/Screen';
import { useTheme } from '../../../../theme/ThemeProvider';
import { layout, spacing, withAlpha } from '../../../../theme/tokens';
import { segmentFill } from '../../../../lib/coachConsultation/flow';
import { ChapterBar } from '../CoachStepFrame';
import type { CoachStepProps } from '../types';

const BAR = 2;
/** From the top of the row to the foot of the bars. */
export const STEP_TOP_HEIGHT = layout.touchMin + spacing.xs + BAR;

export function StepTop({ progress, onBack, onFinishLater, light = false }: Pick<CoachStepProps, 'progress' | 'onBack' | 'onFinishLater'> & { light?: boolean }) {
  return (
    <View>
      <ScreenTopBar
        onDark={light}
        onBack={onBack ?? undefined}
        trailing={
          <TextLink label="Finish later" size="small" tone={light ? 'onForest' : 'muted'} onPress={onFinishLater}
            accessibilityHint="Saves your answers so you can continue later" testID="coach-consult-finish-later" />
        }
        testID="coach-consult-topbar"
      />
      {!progress ? null : light ? <CreamBars progress={progress} /> : <ChapterBar progress={progress} />}
    </View>
  );
}

function CreamBars({ progress }: { progress: NonNullable<CoachStepProps['progress']> }) {
  const cream = useTheme().semanticColors.textOnAccent;
  return (
    <View style={styles.bars} accessible accessibilityRole="progressbar" accessibilityLabel="Practice setup progress"
      accessibilityValue={{ min: 0, max: progress.total, now: progress.chapter, text: `Step ${progress.chapter} of ${progress.total}` }} testID="coach-consult-progress">
      {segmentFill(progress).map((w, i) => (
        <View key={i} style={[styles.bar, { backgroundColor: withAlpha(cream, 0.25) }]}>
          <View style={{ height: BAR, width: `${Math.round(w * 100)}%`, backgroundColor: cream }} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', gap: spacing.xs, paddingHorizontal: layout.gutter, marginTop: spacing.xs },
  bar: { flex: 1, height: BAR, overflow: 'hidden' },
});
