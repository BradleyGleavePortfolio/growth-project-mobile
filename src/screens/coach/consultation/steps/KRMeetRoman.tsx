/**
 * KR "Meet Roman." (ROMAN-MEET-M, roman_A1_meet; owner #DYN-E88 point 2, #ALM-E208 "style a the picture"): the page
 * before the credits where a new coach meets Roman. Roman's own picture fills the page behind the top; over it, in cream,
 * the row and the bars of every page of the setup; under it a white part with what Roman does. No price, no credits, and
 * no question: the coach's consent is asked when Roman is opened for the first time.
 */
import React from 'react';
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Headline, PrimaryButton, TextLink } from '../../../../ui';
import { ScreenTopBar, footerBottomPadding, useScreenInsets } from '../../../../ui/layout/Screen';
import { useTheme } from '../../../../theme/ThemeProvider';
import { layout, radius, spacing, typography, withAlpha } from '../../../../theme/tokens';
import { segmentFill } from '../../../../lib/coachConsultation/flow';
import type { CoachProgress } from '../../../../lib/coachConsultation/types';
import { romanArtAsset } from '../../../../components/roman/romanAvatarAssets';
import { useStatusBarBandWhile } from '../../../../components/StatusBarBand';
import type { CoachStepProps } from '../types';

export const ROMAN_DOES = [
  'Drafts messages. You\u00a0send\u00a0them.',
  "Answers your clients' questions about their plan and food, day and night.",
  'Helps you build and change\u00a0workouts.',
] as const;

/** hero.jpg: its size, where the hair starts and the beard ends, and the colour of its first line, left to right. */
const HERO = { width: 720, height: 1280, hair: 68, beard: 256, firstLine: ['#78695F', '#7C6E65', '#786E64'] as const };
/** As drawn, by the page's width: the picture's scale, its x that stands in the middle of the page, its top under the page's. */
const DRAWN = [
  { page: 360, scale: 0.62, middle: 432, top: 56 },
  { page: 393, scale: 0.7, middle: 440, top: 76 },
  { page: 412, scale: 0.74, middle: 440, top: 52 },
  { page: 440, scale: 0.79, middle: 440, top: 80 },
];
const BAR = 2;
const CLEAR = 8;

/** The nearest drawing at this width. No side edge comes inside the page, and under a high clock the hair stays under the bars. */
function placeHero(width: number, barsEnd: number) {
  const near = DRAWN.reduce((best, d) => (Math.abs(d.page - width) < Math.abs(best.page - width) ? d : best));
  const scale = (near.scale * width) / near.page;
  const size = { width: HERO.width * scale, height: HERO.height * scale };
  const left = Math.min(0, Math.max(width - size.width, width / 2 - near.middle * scale));
  const top = Math.max(near.top, barsEnd + CLEAR - HERO.hair * scale);
  return { picture: { ...size, left, top }, faceEnd: top + HERO.beard * scale };
}

function CreamBars({ progress }: { progress: CoachProgress }) {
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

export default function KRMeetRoman({ onNext, onBack, onFinishLater, progress }: CoachStepProps) {
  const { semanticColors: sc } = useTheme();
  const insets = useScreenInsets();
  // The setup is no navigator screen: the strip behind the clock is this page's for as long as it is drawn.
  useStatusBarBandWhile('transparent', true);
  const row = insets.top + layout.statusBarGap;
  const { picture, faceEnd } = placeHero(useWindowDimensions().width, row + layout.touchMin + spacing.xs + BAR);
  return (
    <View style={[styles.page, { paddingTop: row, backgroundColor: sc.bgPrimary }]} testID="coach-step-KR">
      <View style={styles.behind} accessible accessibilityRole="image" accessibilityLabel="Roman, with a silver tray">
        <Image source={romanArtAsset('hero')} style={[styles.picture, picture]} fadeDuration={0} testID="kr-picture" />
        <LinearGradient colors={HERO.firstLine} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.above, { height: picture.top + 1 }]} testID="kr-above" />
      </View>
      <ScreenTopBar
        onDark
        onBack={onBack ?? undefined}
        trailing={
          <TextLink label="Finish later" size="small" tone="onForest" onPress={onFinishLater}
            accessibilityHint="Saves your answers so you can continue later" testID="coach-consult-finish-later" />
        }
        testID="coach-consult-topbar"
      />
      {progress ? <CreamBars progress={progress} /> : null}
      {/* It grows upward with the text, never over the face; from there on its words scroll and the button stays. */}
      <View style={[styles.under, { top: faceEnd }]} pointerEvents="box-none">
        <View style={[styles.lower, { backgroundColor: sc.bgPrimary }]} testID="kr-lower">
          <ScrollView style={styles.words} contentContainerStyle={styles.wordsIn} alwaysBounceVertical={false} testID="kr-words">
            <Headline level="display" testID="kr-title">Meet Roman.</Headline>
            <Text style={[styles.ai, { color: sc.textMuted }]}>AI assistant</Text>
            {ROMAN_DOES.map((line, i) => (
              <View key={line} style={[styles.line, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border }]}>
                <Text style={[styles.lineText, { color: sc.textPrimary }]} testID={`kr-line-${i}`}>{line}</Text>
              </View>
            ))}
          </ScrollView>
          <View style={[styles.foot, { paddingBottom: footerBottomPadding(insets.bottom) }]}>
            <PrimaryButton label="Continue" onPress={onNext} testID="kr-continue" />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  behind: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden', backgroundColor: HERO.firstLine[1] },
  picture: { position: 'absolute' },
  above: { position: 'absolute', top: 0, right: 0, left: 0 },
  bars: { flexDirection: 'row', gap: spacing.xs, paddingHorizontal: layout.gutter, marginTop: spacing.xs },
  bar: { flex: 1, height: BAR, overflow: 'hidden' },
  under: { position: 'absolute', right: 0, bottom: 0, left: 0, justifyContent: 'flex-end' },
  lower: { flexShrink: 1, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' },
  words: { flexGrow: 0 },
  // The title's line is 55 high where the drawing has 48 (Android cuts Cormorant below 1.25): 3 less above it, 3 less under it.
  wordsIn: { paddingTop: 21, paddingHorizontal: layout.gutter },
  ai: { ...typography.bodySmall, marginTop: 1, marginBottom: spacing.sm },
  line: { paddingVertical: 10 },
  lineText: { ...typography.body, lineHeight: 23 },
  foot: { paddingHorizontal: layout.gutter, paddingTop: layout.footerTopGap },
});
