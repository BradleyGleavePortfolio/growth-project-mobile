/**
 * Frame and building blocks of the coach consultation (prototype 78-85) in the first-day look (C7 Style B, COACH-START-C-M):
 * a row that stays on the green (Back, the five bars, "Finish later"), under it the green top with the small label, the
 * serif question and its quiet line, which scrolls with the page, then the body on sand and a pinned footer (one forest
 * button, at most one quiet link). One green for all of it: surface.forestBand. The pause and the problem page
 * (CoachConsultationFlow) stand in the same frame. Built from the shared Screen, StyleCPage's masthead and the answers of
 * the client's own questions. What has just come takes no press for a moment (Settling, last in the page and in its foot):
 * a second quick tap was meant for the step before. The strip behind the clock is the flow's: these pages stand in no navigator's screen.
 */
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, useScreenInsets } from '../../../ui/layout/Screen';
import { StyleCMastheadView, StyleCMastText } from '../../../ui/layout/StyleCPage';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography, withAlpha } from '../../../theme/tokens';
import { segmentFill } from '../../../lib/coachConsultation/flow';
import type { CoachProgress } from '../../../lib/coachConsultation/types';
import { styleBFieldStyles } from '../../auth/AuthStyleB';
import { Chip, OptionRow, useConsultationStyles } from '../../consultation/components';
import { Settling } from '../../consultation/inSight';

export function ChapterBar({ progress }: { progress: CoachProgress }) {
  const { semanticColors: sc } = useTheme();
  const text = `Step ${progress.chapter} of ${progress.total}`;
  return (
    <View style={styles.bars} accessible accessibilityRole="progressbar" accessibilityLabel="Practice setup progress"
      accessibilityValue={{ min: 0, max: progress.total, now: progress.chapter, text }} testID="coach-consult-progress">
      {segmentFill(progress).map((w, i) => (
        <View key={i} style={[styles.seg, { backgroundColor: withAlpha(sc.textOnAccent, 0.25) }]}>
          <View style={[styles.segFill, { width: `${Math.round(w * 100)}%`, backgroundColor: sc.textOnAccent }]} />
        </View>
      ))}
    </View>
  );
}

/** A full forest page with a light spinner: the first wait, the wait of the flow and the save (B_loading). */
export function ForestWait({ label, testID }: { label: string; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={[styles.wait, { backgroundColor: sc.surface.forestBand }]} testID={testID}>
      <ActivityIndicator color={sc.textOnAccent} accessibilityLabel={label} />
    </View>
  );
}

export interface CoachStepFrameProps {
  /** null: no bars (K8, the pause, the problem page). The row keeps its height. */
  progress: CoachProgress | null;
  eyebrow?: string;
  headline: string;
  /** Quiet line under the title (e.g. "Choose up to five."). */
  sub?: string;
  onBack: (() => void) | null;
  onFinishLater?: () => void;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  testID?: string;
}

/**
 * The row on the green, from the very top edge. The bars are drawn between Back and the link and stand after both in the
 * tree, where a screen reader has heard them. At text over 1.4 times they take a line of their own (StyleBBar), and that
 * line stays without them, so no step stands higher than the next.
 */
function TopRow({ progress, onBack, onFinishLater }: Pick<CoachStepFrameProps, 'progress' | 'onBack' | 'onFinishLater'>) {
  const { semanticColors: sc } = useTheme();
  const inset = useScreenInsets().top;
  const { fontScale } = useWindowDimensions();
  const under = fontScale > 1.4;
  const bars = progress ? <ChapterBar progress={progress} /> : null;
  const least = { minHeight: Math.max(layout.touchMin, Math.ceil(typography.bodySmall.lineHeight * fontScale)) };
  return (
    <View testID="coach-consult-topbar"
      style={{ backgroundColor: sc.surface.forestBand, marginTop: -(inset + layout.statusBarGap), paddingTop: inset + spacing.xs }}>
      <View style={[styles.row, least]}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} testID="coach-consult-topbar-back"
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <Ionicons name="chevron-back" size={26} color={sc.textOnAccent} />
          </Pressable>
        ) : (
          <View style={styles.back} />
        )}
        <View style={styles.rowRest}>
          {onFinishLater ? (
            <TextLink label="Finish later" size="small" tone="onForest" onPress={onFinishLater}
              accessibilityHint="Saves your answers so you can continue later" testID="coach-consult-finish-later" />
          ) : null}
          <View style={styles.between}>{under ? null : bars}</View>
        </View>
      </View>
      {under ? <View style={styles.under}>{bars}</View> : null}
    </View>
  );
}

export function CoachStepFrame(props: CoachStepFrameProps) {
  const { progress, eyebrow, headline, sub, onBack, onFinishLater, footer, children, testID } = props;
  const green = { backgroundColor: useTheme().semanticColors.surface.forestBand };
  return (
    <Screen header={<TopRow progress={progress} onBack={onBack} onFinishLater={onFinishLater} />} footer={footer ? <>{footer}<Settling /></> : undefined}
      contentStyle={styles.content} testID={testID}>
      <View>
        {/* A pull or a bounce shows more green over the title, never the page (StyleCYouPage). */}
        <View style={[styles.pull, green]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no" testID="coach-consult-pull" />
        <StyleCMastheadView compact foot="round" title={headline} style={[styles.masthead, green]}
          above={eyebrow ? <StyleCMastText kind="eyebrow" style={styles.eyebrow}>{eyebrow}</StyleCMastText> : null}>
          {sub ? <StyleCMastText kind="muted">{sub}</StyleCMastText> : null}
        </StyleCMastheadView>
      </View>
      <View style={styles.body}>{children}</View>
      <Settling />
    </Screen>
  );
}

interface ChoiceProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}

/** Pill (B_training): checkbox (multi) or radio (single). `capped` mutes the others at the limit: they take no touch. */
export function ChoiceChip({ label, selected, onPress, testID, single, capped }: ChoiceProps & { single?: boolean; capped?: boolean }) {
  return (
    <View style={styles.pill} pointerEvents={capped && !selected ? 'none' : 'auto'}>
      <Chip tiles option={{ value: label, label }} selected={selected} onPress={onPress} single={single} capped={capped} testID={testID} />
    </View>
  );
}

/** Full-width tile with a supporting line (B_goal; K4, K5). */
export function ChoiceRow({ label, sub, selected, onPress, testID }: ChoiceProps & { sub?: string }) {
  return (
    <View style={styles.tile}>
      <OptionRow tiles option={{ value: label, label, sub }} selected={selected} onPress={onPress} testID={testID} />
    </View>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChange: (t: string) => void;
  maxLength: number;
  multiline?: boolean;
  autoCapitalize?: 'words' | 'sentences';
  testID?: string;
}

/** The sign-in pages' white field card, the label inside over the words (B_training). */
export function Field({ label, value, onChange, maxLength, multiline, autoCapitalize = 'sentences', testID }: FieldProps) {
  const { semanticColors: sc } = useTheme();
  const { s } = useConsultationStyles();
  const card = React.useMemo(() => styleBFieldStyles(sc), [sc]);
  return (
    <View style={[card.inputGroup, styles.field]}>
      <Text style={[card.inputLabel, s.grey]}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} maxLength={maxLength} multiline={multiline} autoCapitalize={autoCapitalize}
        accessibilityLabel={label} style={[card.input, multiline && styles.fieldMulti]} testID={testID} />
    </View>
  );
}

const styles = StyleSheet.create({
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // The chevron's own 7 pt of air stands outside the margin (StyleCYouPage), and the link's own 4 at the other end.
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: layout.gutter - 7, paddingRight: layout.gutter - 4 },
  back: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  rowRest: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center' },
  between: { flex: 1, flexDirection: 'row', marginHorizontal: spacing.md },
  under: { flexDirection: 'row', height: 4, marginTop: spacing.xs, marginHorizontal: layout.gutter },
  bars: { flex: 1, flexDirection: 'row', gap: spacing.xs },
  seg: { flex: 1, height: 4, borderRadius: radius.chip, overflow: 'hidden' },
  segFill: { height: 4, borderRadius: radius.chip },
  pressed: { opacity: 0.6 },
  // The green top reaches both edges, so the body brings the margin; Screen's room for the home bar stays.
  content: { paddingHorizontal: 0 },
  pull: { position: 'absolute', left: 0, right: 0, bottom: '100%', height: 1000 },
  masthead: { paddingTop: spacing.sm },
  eyebrow: { marginTop: 0, marginBottom: 6 },
  body: { paddingHorizontal: layout.gutter, paddingTop: spacing.xl },
  pill: { maxWidth: '100%' },
  tile: { marginBottom: 10 },
  field: { marginTop: spacing.md, marginBottom: 0 },
  fieldMulti: { minHeight: 88, textAlignVertical: 'top' },
});
