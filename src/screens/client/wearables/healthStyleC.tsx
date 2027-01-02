/**
 * The Health pages in Style C (HEALTH-C-M, owner #ALM-E182): the green top of the built Steps page (MetricDetailV2.tsx)
 * for the pages without a daily goal and for Connected devices, the white card, the dashed place on the green
 * (MOCKUP3/C8/style-c-v2 C2_empty, C2_error) and the letter tile of a source (C9/style-c C_devices). The band under the
 * status bar is workoutStyleC's; the words are Overline and Headline. These parts hold no words, data or navigation.
 *
 *   <Screen edges={['top']} contentStyle={healthContent} header={<HealthBar onBack={back} testID="x-back" />}>
 *     <HealthMasthead eyebrow="Fitness" title="Body weight" testID="x-masthead">the number, the chart</HealthMasthead>
 *     <View style={healthBody}>cards</View>
 *   </Screen>
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewProps, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, layout, lightTokens, radius, spacing, typography, withAlpha } from '../../../theme/tokens';
import HapticPressable from '../../../components/HapticPressable';
import { Headline, Overline, useScreenInsets } from '../../../ui';
import { MastheadBand } from '../workouts/workoutStyleC';

/** The one place this family's green is chosen: surface.masthead, as Health and sleep and Steps. */
const GREEN = lightTokens.surface.masthead;
const INK = lightTokens.textOnAccent;
const MUTED = lightTokens.textOnMastheadMuted;

/** contentStyle of the page's Screen: the masthead reaches both edges, the body brings the margin. */
export const healthContent: ViewStyle = { paddingHorizontal: 0, paddingBottom: 0 };

/** Screen's header: Back on the green from the very top edge. It stays while the page scrolls, as ScreenTopBar does. With a `title` the bar is the page's whole green top. */
export function HealthBar({ onBack, title, testID }: { onBack?: () => void; title?: string; testID: string }) {
  const inset = useScreenInsets().top;
  return (
    <View style={[s.bar, !!title && s.top]}>
      <MastheadBand color={GREEN} />
      {/* The inset itself, green while the page slides in and the band is not its own yet. */}
      <View testID="health-bar-inset" style={[s.over, { height: inset }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      {onBack ? (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" testID={testID} style={({ pressed }) => [s.back, pressed && s.pressed]}>
          <Ionicons name="chevron-back" size={24} color={INK} />
        </Pressable>
      ) : null}
      {title ? <Headline level="h3" style={[mastText.ink, s.title]}>{title}</Headline> : null}
    </View>
  );
}

/** The green top: eyebrow, serif title, then what the page puts on it. Scrolls with the page. */
export function HealthMasthead({ eyebrow, title, line, testID, open, children }: {
  eyebrow: string; title: string; line?: string; testID: string; children?: React.ReactNode;
  /** The green goes on in what follows (the weight chart brings its own rounded foot). */
  open?: boolean;
}) {
  return (
    <View testID={testID} style={[s.masthead, open && s.open]}>
      {/* A pull or a bounce shows more green over the masthead, never the page. */}
      <View testID={`${testID}-pull`} style={[s.over, s.pull]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      <Overline style={s.eyebrow}>{eyebrow}</Overline>
      <Headline level="h1" style={mastText.ink}>{title}</Headline>
      {line ? <Text style={mastText.line}>{line}</Text> : null}
      {children}
    </View>
  );
}

/** C2_empty and C2_error: the dashed place on the green where the chart will be. */
export function MastheadPlace({ children, style, ...rest }: ViewProps) {
  return <View {...rest} style={[s.place, style]}>{children}</View>;
}

/** The outlined light button on the green (C2_error's Try again). */
export function MastheadButton({ label, onPress, accessibilityHint, testID }: { label: string; onPress: () => void; accessibilityHint?: string; testID?: string }) {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={accessibilityHint}
      testID={testID} style={({ pressed }) => [s.button, pressed && s.pressed]}>
      <Text style={[mastText.ink, s.buttonText]}>{label}</Text>
    </HapticPressable>
  );
}

/** The white card on the page colour. */
export function HealthCard({ style, ...rest }: ViewProps) {
  const sc = useTheme().semanticColors;
  return <View {...rest} style={[s.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }, style]} />;
}

/** C_devices: the source's first letter on its tile. A mark, not a word: readers hear the name beside it. */
export function LetterTile({ name, style }: { name: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.tile, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={s.letter} maxFontSizeMultiplier={1.3}>{name.charAt(0)}</Text>
    </View>
  );
}

/** Words on the green. */
export const mastText = StyleSheet.create({
  ink: { color: INK },
  line: { ...typography.body, color: MUTED, marginTop: spacing.xs },
  small: { ...typography.bodySmall, color: MUTED },
});

/** Words on the page and its cards: small grey text is graphite. */
export const healthText = StyleSheet.create({
  small: { ...typography.bodySmall, color: colors.graphite } as TextStyle,
  section: { color: colors.graphite },
});

/** What sits on the page colour under the green: 24 pt margins, 16 pt between cards. */
export const healthBody: ViewStyle = { paddingHorizontal: layout.gutter, paddingTop: spacing.xl, paddingBottom: spacing['3xl'], gap: spacing.lg };

const s = StyleSheet.create({
  // Rises over Screen's own gap, so the green has no strip of page in it.
  bar: { marginTop: -layout.statusBarGap, paddingTop: layout.statusBarGap, paddingHorizontal: layout.gutter, backgroundColor: GREEN },
  top: { flexDirection: 'row', alignItems: 'center', paddingBottom: spacing.sm, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  title: { flex: 1 },
  over: { position: 'absolute', left: 0, right: 0, bottom: '100%', backgroundColor: GREEN },
  pull: { height: 1000 },
  // The glyph's ink starts 9 pt inside its 24 pt box; it lands on the 24 pt margin.
  back: { width: layout.touchMin, height: layout.touchMin, justifyContent: 'center', marginLeft: -spacing.sm },
  pressed: { opacity: 0.6 },
  masthead: { backgroundColor: GREEN, paddingHorizontal: layout.gutter, paddingTop: spacing.xs, paddingBottom: spacing.xl, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  open: { paddingBottom: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  eyebrow: { color: MUTED },
  place: { borderWidth: 1, borderStyle: 'dashed', borderColor: withAlpha(INK, 0.45), borderRadius: radius.card, paddingHorizontal: spacing.xl, paddingVertical: spacing['2xl'], marginTop: spacing.lg, alignItems: 'center', gap: spacing.sm },
  button: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, borderWidth: 1, borderColor: MUTED, borderRadius: radius.button, marginTop: spacing.sm },
  buttonText: { ...typography.bodyMd, lineHeight: 22 },
  card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg },
  tile: { width: 40, height: 40, borderRadius: radius.button, backgroundColor: lightTokens.surface.sage, alignItems: 'center', justifyContent: 'center' },
  letter: { ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', color: colors.forest },
});
