/**
 * Consultation building blocks: frame, progress, rows, chips, wheels,
 * checkbox and Roman's line. The button, quiet link, top bar and headline
 * are the shared src/ui primitives (DS-PRIMITIVES-133). Tokens only
 * (theme/tokens), weights 400/500, corners from the radius tokens (owner
 * 17:07: rounded), and every control carries an accessibility role, label
 * and state. With featureFlags.consultTilesV2 on, the rows, chips and unit
 * switch take the owner's Quiet Tiles look (MOCK-ONBQ
 * option A) on the screens QuestionScreen lists in TILE_SCREENS.
 * CONSULT-C-M (owner #ALM-E182, C7 Style B): Frame `look`, the round Back,
 * the pill, Roman's forest card and the forest card are the first-day look.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityActionEvent,
  Animated,
  Easing,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ViewProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { CormorantGaramond_400Regular_Italic } from '@expo-google-fonts/cormorant-garamond/400Regular_Italic';
import { useFonts } from '@expo-google-fonts/cormorant-garamond/useFonts';
import { colors, darkTokens, layout, lightTokens, radius, SERIF_MIN_LINE_RATIO, spacing, typography, withAlpha } from '../../theme/tokens';
import { footerBottomPadding, Headline, PrimaryButton, ScreenTopBar, TextLink } from '../../ui';
import type { SemanticTokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useFieldInView } from '../../ui/layout/keepInView';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import RomanAvatar from '../../components/roman/RomanAvatar';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { ChapterProgress, OptionDef } from '../../lib/consultation/types';
import { progressSegments } from '../../lib/consultation/engine';
import { CHAPTER_NAMES } from '../../lib/consultation/definitions';
import { styleBFieldStyles } from '../auth/AuthStyleB';
import { MastheadBand } from '../client/workouts/workoutStyleC';
import { useInSight } from './inSight';
import { lineWidth } from '../../ui/text/FitText';

/** Step motion: 280ms decelerate (approved prototype decision C-D7). */
export const STEP_MS = 280;

const semanticPalette = (tokens: SemanticTokens) => ({
  bg: tokens.bgPrimary,
  surface: tokens.bgPrimary,
  ink: tokens.textPrimary,
  charcoal: tokens.textPrimary,
  muted: tokens.textMuted,
  border: tokens.border,
  accent: tokens.accent,
  accentText: tokens.accentText,
  onAccent: tokens.textOnAccent,
  disabledBg: tokens.disabledBg,
  onDisabled: tokens.textOnDisabled,
  hair: tokens.border,
  stone: tokens.textMuted,
  field: tokens.bgSurface,
  // Quiet Tiles: cream tiles on bone (light), and the second line on a
  // chosen forest tile (5.81:1 light; on dark the accent text, 5.38:1).
  tile: tokens === darkTokens ? tokens.bgSurface : colors.cream,
  onAccentMuted: tokens === darkTokens ? tokens.textOnAccent : tokens.textOnMastheadMuted,
  // C7 Style B. The one place of these pages' green (the sign-in pages' own), its small words and its fine line.
  forest: tokens.surface.forestBand,
  forestMuted: tokens.textOnMastheadMuted,
  forestLine: withAlpha(tokens.textOnAccent, 0.25),
  /** Small words on light: graphite (owner #168-13). */
  small: tokens === darkTokens ? tokens.textMuted : colors.graphite,
});

/** Quiet Tiles taps: a selection haptic, then the unchanged handler. */
const withTick = (tiles: boolean | undefined, onPress: () => void) =>
  tiles ? () => { void HapticService.selection(); onPress(); } : onPress;

/** Compatibility exports for the untouched question and flow modules. */
export const palette = semanticPalette(lightTokens);

export function useConsultationStyles() {
  const { semanticColors } = useTheme();
  return useMemo(() => {
    const activePalette = semanticPalette(semanticColors);
    return { palette: activePalette, s: createStyles(activePalette) };
  }, [semanticColors]);
}

// ─── Motion ──────────────────────────────────────────────────────────────────

export function FadeIn({
  children,
  delayIndex = 0,
  style,
}: {
  children: React.ReactNode;
  delayIndex?: number;
  style?: object;
}) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      opacity.setValue(1);
      return;
    }
    const anim = Animated.timing(opacity, {
      toValue: 1,
      duration: STEP_MS,
      delay: delayIndex * 80,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [reduced, delayIndex, opacity]);
  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}

// ─── Text pieces ─────────────────────────────────────────────────────────────

/**
 * Roman's voice (prototype decision C-D8): Cormorant Garamond italic, the
 * coach voice of the approved prototype. The italic face is loaded here, from
 * the font package App.tsx already ships, so no native change is needed;
 * until it has loaded the line renders in the regular serif, never in a
 * system font.
 */
export const ROMAN_VOICE_FONT = 'CormorantGaramond_400Regular_Italic';

export function useRomanVoiceFont(): string {
  const [loaded] = useFonts({ CormorantGaramond_400Regular_Italic });
  return loaded ? ROMAN_VOICE_FONT : typography.h2.fontFamily;
}

/** `onForest`: the same line on a forest page or card, in Inter as C7 Style B draws Roman's words. */
export function RomanLine({ text, size = 28, onForest }: { text: string; size?: number; onForest?: boolean }) {
  const { s } = useConsultationStyles();
  const fontFamily = useRomanVoiceFont();
  return (
    <View style={s.romanLine} accessible accessibilityLabel={`Roman says: ${text}`}>
      <RomanAvatar crop="neutral" size={size} />
      <Text style={[s.romanText, { fontFamily }, onForest && s.romanOnForest]} testID="roman-line-text">{text}</Text>
    </View>
  );
}

/**
 * The size for a serif title that holds a name (a program's, a person's): its longest word fits the page at this
 * width and text size, so no letter ever stands alone on a line. A Cormorant letter is under half its size wide.
 */
export function useFittedTitle(text: string, size: number): { fontSize: number; lineHeight: number } {
  const { width, fontScale } = useWindowDimensions();
  const longest = Math.max(1, ...text.split(/[\s-]+/).map((word) => word.length));
  const room = Math.floor((width - 2 * layout.gutter) / (longest * 0.5 * Math.min(1.4, fontScale)));
  const fontSize = Math.max(24, Math.min(size, room));
  return { fontSize, lineHeight: Math.ceil(fontSize * SERIF_MIN_LINE_RATIO) };
}

export const FOREST_CARD_PAD = 20;

/** A forest card with 24 pt corners (B_under16, B_food1). */
export function ForestCard({ style, ...view }: ViewProps) {
  const { s } = useConsultationStyles();
  return <View {...view} style={[s.forestCard, style]} />;
}

/** Roman's words on a forest card under the face and the name (B_consult, B_goal, B_offline). */
export function RomanCard({ text, style }: { text: string; style?: ViewProps['style'] }) {
  const { s } = useConsultationStyles();
  return (
    <ForestCard style={[s.romanCard, style]} accessible accessibilityLabel={`Roman says: ${text}`}>
      <View style={s.romanHead}>
        <RomanAvatar crop="neutral" size={28} />
        <Text style={s.romanName}>Roman</Text>
      </View>
      <Text style={[s.body, s.romanOnForest]} testID="roman-line-text">{text}</Text>
    </ForestCard>
  );
}

/** A cream pill: how long it takes, which question of seven (B_consult, B_screening). */
export function Pill({ text, icon }: { text: string; icon?: React.ComponentProps<typeof Ionicons>['name'] }) {
  const { s, palette } = useConsultationStyles();
  return (
    <View style={s.pill}>
      {icon ? <Ionicons name={icon} size={16} color={palette.small} accessible={false} /> : null}
      <Text style={s.pillLabel}>{text}</Text>
    </View>
  );
}

// ─── Buttons ─────────────────────────────────────────────────────────────────
// The one filled forest button and the quiet text link are the shared
// primitives; re-exported so the consultation screens keep one import.
export { PrimaryButton, TextLink };

// ─── Frame ───────────────────────────────────────────────────────────────────

/** `inRow`: the C7 Style B step bars, 4 pt and round, between Back and Finish later (B_goal). */
export function ProgressBar({ progress, inRow }: { progress: ChapterProgress; inRow?: boolean }) {
  const { s } = useConsultationStyles();
  const segs = progressSegments(progress);
  const name = CHAPTER_NAMES[progress.chapter];
  return (
    <View
      style={inRow ? s.progressRow : s.progress}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Consultation progress"
      accessibilityValue={{
        min: 0,
        max: progress.totalChapters,
        now: progress.chapter,
        text: `Chapter ${progress.chapter} of ${progress.totalChapters}, ${name}`,
      }}
      testID="consult-progress"
    >
      {segs.map((w, i) => (
        <View key={i} style={[s.seg, inRow && s.segRow]}>
          <View style={[s.segFill, inRow && s.segRow, { width: `${Math.round(w * 100)}%` }]} />
        </View>
      ))}
    </View>
  );
}

export interface FrameProps {
  progress?: ChapterProgress | null;
  onBack?: (() => void) | null;
  onFinishLater?: (() => void) | null;
  pauseLabel?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** LS-913R3 B1 (C7 Style B consent): the title fixed in the bar beside Back, outside the scroll. */
  title?: string;
  /** C7 Style B: 'tiles' is the light page with the round Back and the step bars, 'forest' the page that is green to its edges. */
  look?: 'plain' | 'tiles' | 'forest';
  testID?: string;
}

/**
 * Analytics exclusion boundary (Sol A-01). App.tsx keeps PostHog touch
 * autocapture off; as a second guard, if it is ever turned on it drops the
 * whole event when any ancestor carries `ph-no-capture`. The consultation
 * renders every phase (questions, summary, reveals, problem and paused
 * states) inside this boundary, and the Frame, its scroll body and footer
 * repeat the marker so the boundary is always within the SDK's 20-element
 * ancestor walk. No consultation answer, screen id, measurement, note or
 * summary sentence can reach the SDK through autocapture.
 */
export const NO_CAPTURE_PROP = 'ph-no-capture' as const;

export function AnalyticsExcluded({ children }: { children: React.ReactNode }) {
  return (
    <View ph-no-capture style={{ flex: 1 }} testID="consult-analytics-excluded">
      {children}
    </View>
  );
}

const ZERO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Safe-area insets without requiring a provider (tests and previews render
 * without one). The consultation is mounted directly by RootNavigator, not
 * inside a native stack, so the frame must consume the insets itself (Sol B-04).
 */
export function useConsultInsets() {
  return useContext(SafeAreaInsetsContext) ?? ZERO_INSETS;
}

/**
 * The consultation frame: the shared ScreenTopBar (Back and the underlined
 * "Finish later"), the chapter progress, a scroll body and the pinned footer,
 * with the shared Screen's insets and footer spacing. It keeps its own scroll
 * body because src/ui Screen cannot yet carry the analytics marker on the
 * scroll view or `automaticallyAdjustKeyboardInsets` (Opus C-6).
 * While a note is typed the page ends at the keyboard, so the footer's Continue
 * stays over it (KEYBOARD-COACH-M). On an iPhone a page with no footer leaves
 * that to its scroll body, as before. What a press opens comes into sight over
 * the footer (InSight).
 */
export function Frame({ progress, onBack, onFinishLater, pauseLabel, children, footer, title, look = 'plain', testID }: FrameProps) {
  const { s, palette } = useConsultationStyles();
  const insets = useConsultInsets();
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const { scroll, inPage, settling } = useInSight(useFieldInView());
  const styleB = look !== 'plain';
  const later = onFinishLater ? (
    <TextLink
      label={pauseLabel ? 'Pause' : 'Finish later'}
      size="small"
      tone={styleB ? 'accent' : undefined}
      onPress={onFinishLater}
      accessibilityHint="Saves your answers so you can continue later"
      testID="consult-finish-later"
    />
  ) : null;
  const heading = title ? <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={s.titleCentered}>{title}</Text> : undefined;
  return (
    <KeyboardAvoidingView
      ph-no-capture
      enabled={!!footer || Platform.OS === 'android'}
      keyboardVerticalOffset={keyboardOffset}
      style={[s.root, look === 'forest' && s.rootForest, { paddingTop: insets.top + layout.statusBarGap, paddingLeft: insets.left, paddingRight: insets.right }]}
      testID={testID}
    >
      {look === 'forest' ? <MastheadBand color={palette.forest} /> : null}
      {styleB ? (
        look === 'forest' && !onBack ? null : <StyleBBar progress={progress} onBack={onBack} title={heading} later={later} />
      ) : (
        <>
          <ScreenTopBar onBack={onBack ?? undefined} testID="consult" title={heading} trailing={later} />
          {progress ? <ProgressBar progress={progress} /> : null}
        </>
      )}
      {/* Opus C-6: the notes inputs scroll above the keyboard on iOS. */}
      <ScrollView
        {...scroll}
        ph-no-capture
        contentContainerStyle={[s.scroll, styleB && s.scrollB]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={!footer}
        keyboardDismissMode="interactive"
        testID="consult-scroll"
      >
        {inPage(children)}
      </ScrollView>
      {footer ? (
        <View ph-no-capture style={[s.footer, { paddingBottom: footerBottomPadding(insets.bottom) }]} testID="consult-footer">
          {footer}
          {settling}
        </View>
      ) : (
        <View style={{ height: footerBottomPadding(insets.bottom) }} testID="consult-footer" />
      )}
    </KeyboardAvoidingView>
  );
}

/** The most of the phone's height that the lines over a button in the foot take, and the room between two of them. */
const FOOT_LINES_MOST = 0.35;
const FOOT_LINES_GAP = layout.footerItemGap + spacing.md;

/**
 * The lines over the button in the foot (the agreement). They are as tall as their words. At very large text they stop
 * at 35 percent of the phone and scroll in themselves, so the page keeps its room and the button stays on the screen,
 * under the offline band too. While more follows, the last line in sight fades into the page, as on the Kitchen's sheet:
 * the fade is one line and one gap high, so it meets words wherever the part ends. The scroll bar shows as well.
 */
export function FootLines({ children }: { children: React.ReactNode }) {
  const { s, palette } = useConsultationStyles();
  const { height, fontScale } = useWindowDimensions();
  const part = useRef<ScrollView>(null);
  const [at, setAt] = useState({ room: 0, all: 0, y: 0 });
  const put = (now: Partial<typeof at>) => setAt((was) => ({ ...was, ...now }));
  const more = at.room > 0 && at.y + at.room < at.all - 1;
  useEffect(() => { if (more) part.current?.flashScrollIndicators(); }, [more]);
  const fade = FOOT_LINES_GAP + typography.bodySmall.lineHeight * fontScale;
  return (
    <View style={s.footLines}>
      <ScrollView
        ref={part}
        ph-no-capture
        style={{ flexGrow: 0, flexShrink: 0, maxHeight: height * FOOT_LINES_MOST }}
        contentContainerStyle={s.footLinesIn}
        alwaysBounceVertical={false}
        persistentScrollbar
        scrollEventThrottle={32}
        onLayout={(e) => put({ room: e.nativeEvent.layout.height })}
        onContentSizeChange={(_width, all) => put({ all })}
        onScroll={(e) => put({ y: e.nativeEvent.contentOffset.y })}
        testID="consult-foot-lines"
      >
        {children}
      </ScrollView>
      {more ? (
        <View pointerEvents="none" style={[s.footFade, { height: fade }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="consult-foot-more">
          <Svg width="100%" height={fade}>
            <Defs>
              <LinearGradient id="consult-foot-more" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={palette.bg} stopOpacity={0} />
                <Stop offset="1" stopColor={palette.bg} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height={fade} fill="url(#consult-foot-more)" />
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

/**
 * C7 Style B's one row over a question: the round Back, the eight chapter bars (or the agreement's fixed title) and
 * Finish later. The disc has RoundBack's own measures (auth/AuthStyleB), whose row has no place for a title or a link.
 * At the largest text the bars take a line of their own.
 */
function StyleBBar({ progress, onBack, title, later }: { progress?: ChapterProgress | null; onBack?: (() => void) | null; title?: React.ReactNode; later: React.ReactNode }) {
  const { s, palette } = useConsultationStyles();
  const under = useWindowDimensions().fontScale > 1.4;
  const bars = progress ? <ProgressBar progress={progress} inRow /> : null;
  return (
    <View testID="consult">
      <View style={s.bar}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" testID="consult-back" style={({ pressed }) => [s.barBack, pressed && s.pressed]}>
            <Ionicons name="chevron-back" size={22} color={palette.ink} />
          </Pressable>
        ) : null}
        <View style={s.barMiddle}>{title ?? (under ? null : bars)}</View>
        {later ?? (title ? <View style={s.barSide} /> : null)}
      </View>
      {under && bars ? <View style={s.barsUnder}>{bars}</View> : null}
    </View>
  );
}

export function QuestionHeader({
  eyebrow,
  timeLeft,
  sub,
  roman,
  question,
  long,
  why,
  centered = false,
  tiles = false,
}: {
  eyebrow?: string;
  timeLeft?: string;
  sub?: string;
  roman?: string;
  question: string;
  long?: boolean;
  why?: string;
  /** C7 Style B consent: the eyebrow centred; the title is in Frame's fixed bar (LS-913R3 B1), so none here. */
  centered?: boolean;
  /** C7 Style B: the count in a pill, Roman on forest, small words in graphite. */
  tiles?: boolean;
}) {
  const { s } = useConsultationStyles();
  return (
    <View>
      <View style={[s.eyerow, centered && s.eyerowCentered, tiles && s.eyerowB]}>
        {eyebrow ? <Text style={[s.eyebrow, tiles && s.eyebrowB]}>{eyebrow}</Text> : <View />}
        {timeLeft ? <Text style={[s.timeLeft, tiles && s.timeLeftB]}>{timeLeft}</Text> : null}
      </View>
      {sub ? tiles ? <Pill text={sub} /> : <Text style={s.sub}>{sub}</Text> : null}
      {roman ? tiles ? <RomanCard text={roman} style={s.romanCardTop} /> : <RomanLine text={roman} /> : null}
      {centered ? null : (
        <Headline level={long ? 'h2' : 'h1'} style={tiles ? [s.questionB, !long && s.questionBig] : s.question}>
          {question}
        </Headline>
      )}
      {why ? <Text style={[s.why, tiles && s.grey]}>{why}</Text> : null}
    </View>
  );
}

// ─── Options ─────────────────────────────────────────────────────────────────

export function OptionRow({
  option,
  selected,
  onPress,
  tall,
  tiles,
  half,
  testID,
}: {
  option: OptionDef;
  selected: boolean;
  onPress: () => void;
  tall?: boolean;
  /** Quiet Tiles: a cream tile, forest with a check when chosen. */
  tiles?: boolean;
  /** No and Yes side by side (B_training, B_screening): half the row, the word in the middle, no ring. */
  half?: boolean;
  testID?: string;
}) {
  const { s, palette } = useConsultationStyles();
  const on = tiles && selected;
  return (
    <Pressable
      onPress={withTick(tiles, onPress)}
      accessibilityRole="radio"
      accessibilityLabel={option.sub ? `${option.label}. ${option.sub}` : option.label}
      accessibilityState={{ selected, checked: selected }}
      testID={testID}
      style={({ pressed }) => [s.row, tall && s.rowTall, selected && s.rowSel, tiles && s.tile, half && s.tileHalf, on && s.tileOn, pressed && s.pressed]}
    >
      <View style={half ? undefined : s.rowTextWrap}>
        <Text style={[s.rowLabel, on && s.onTile]}>{option.label}</Text>
        {option.sub ? <Text style={[s.rowSub, tiles && s.grey, on && s.onTileMuted]}>{option.sub}</Text> : null}
      </View>
      {half ? null : tiles ? (
        <View style={on ? s.tileCheck : s.tileRing}>{on ? <Ionicons name="checkmark" size={16} color={palette.accent} /> : null}</View>
      ) : (
        <View style={[s.radio, selected && s.radioSel]}>{selected ? <View style={s.radioDot} /> : null}</View>
      )}
    </Pressable>
  );
}

export function Chip({
  option,
  selected,
  onPress,
  single,
  big,
  capped,
  tiles,
  testID,
}: {
  option: OptionDef;
  selected: boolean;
  onPress: () => void;
  single?: boolean;
  big?: boolean;
  capped?: boolean;
  /** Quiet Tiles: a cream pill, forest with a check when chosen. */
  tiles?: boolean;
  testID?: string;
}) {
  const { s, palette } = useConsultationStyles();
  const on = tiles && selected;
  return (
    <Pressable
      onPress={withTick(tiles, onPress)}
      accessibilityRole={single ? 'radio' : 'checkbox'}
      accessibilityLabel={option.label}
      accessibilityState={{ selected, checked: selected, disabled: !!capped && !selected }}
      testID={testID}
      style={({ pressed }) => [s.chip, big && s.chipBig, selected && s.chipSel, tiles && s.tileChip, tiles && big && s.tileBig, on && s.tileOn, on && !big && s.chipOn, pressed && s.pressed]}
    >
      <Text style={[big ? s.chipBigText : s.chipText, tiles && s.chipLabel, selected && s.chipTextSel, on && s.onTile, capped && !selected && s.chipCapped]}>
        {option.label}
      </Text>
      {selected ? <Ionicons name="checkmark" size={14} color={on ? palette.onAccent : palette.accentText} style={s.chipCheck} /> : null}
    </Pressable>
  );
}

export function Checkbox({
  checked,
  onToggle,
  label,
  testID,
  disabled = false,
  hint,
  detail,
  variant = 'default',
  small = false,
  asked = false,
  boxRef,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  testID?: string;
  /** Not tappable yet (box 2 while the saved choice is being read, Opus C-310-7). */
  disabled?: boolean;
  hint?: string;
  /** A line under the label (COACH-AI-CONSENT sign-up box: CAC-2 under CAC-1); read as the hint. */
  detail?: string;
  /** Owner-approved warm fill for the coach sign-up card; selection is unchanged. */
  variant?: 'default' | 'tan';
  /** The same row, drawn smaller: the optional box under the agreement (RENEWAL-BOX-M). */
  small?: boolean;
  /** A button that waits for this tick was tapped: a forest edge until the box is ticked (SIGN-UP-CHOICE-M). */
  asked?: boolean;
  /** The row itself, for a screen that moves screen-reader focus to it (coach Create account, LO-E4 B2). */
  boxRef?: React.Ref<View>;
}) {
  const { s, palette } = useConsultationStyles();
  // LS-E4R2 B1 (C7 Style B): a ticked default row fills forest with light text; the coach card keeps its tan.
  const filled = checked && variant === 'default';
  const text = <Text style={[s.checkLabel, small && s.checkLabelSmall, detail ? s.checkTitle : null, filled && s.onFilled]}>{label}</Text>;
  return (
    <Pressable
      ref={boxRef}
      onPress={disabled ? undefined : onToggle}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityHint={hint ?? detail}
      accessibilityState={disabled ? { checked, disabled: true, busy: true } : { checked }}
      testID={testID}
      style={({ pressed }) => [s.checkRow, small && s.checkRowSmall, variant === 'tan' && s.checkTan, checked && s.rowSel, asked && !checked && s.checkAsked, filled && s.checkFilled, pressed && s.pressed, disabled && s.checkDisabled]}
    >
      <View style={[s.box, small && s.boxSmall, checked && s.boxOn, filled && s.boxOnFilled]}>
        {checked ? <Ionicons name="checkmark" size={small ? 14 : 16} color={filled ? palette.accent : palette.onAccent} /> : null}
      </View>
      {detail ? (
        <View style={s.checkText}>
          {text}
          <Text style={[s.checkDetail, filled && s.onFilled]}>{detail}</Text>
        </View>
      ) : (
        text
      )}
    </Pressable>
  );
}

export function LabeledInput({
  label,
  value,
  onChange,
  maxLength,
  multiline,
  tiles,
  testID,
}: {
  label: string;
  value: string;
  onChange: (t: string) => void;
  maxLength?: number;
  multiline?: boolean;
  /** The sign-in pages' field card: the label inside, over the words (B_training, B_screening). */
  tiles?: boolean;
  testID?: string;
}) {
  const { s, palette } = useConsultationStyles();
  const { semanticColors } = useTheme();
  const card = useMemo(() => (tiles ? styleBFieldStyles(semanticColors) : null), [tiles, semanticColors]);
  return (
    <View style={card ? [card.inputGroup, s.inputCard] : s.inputWrap}>
      <Text style={card ? [card.inputLabel, s.grey] : s.flabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        multiline={multiline}
        accessibilityLabel={label}
        placeholder={maxLength ? `Up to ${maxLength} characters` : undefined}
        placeholderTextColor={palette.muted}
        style={[card ? card.input : s.field, multiline && s.fieldMulti]}
        testID={testID}
      />
    </View>
  );
}

export function UnitTabs({
  unit,
  onChange,
  tiles,
}: {
  unit: 'imperial' | 'metric';
  onChange: (u: 'imperial' | 'metric') => void;
  /** Quiet Tiles: two pills, the chosen one forest. */
  tiles?: boolean;
}) {
  const { s } = useConsultationStyles();
  return (
    <View style={[s.tabs, tiles && s.pills]} accessibilityRole="tablist">
      {(['imperial', 'metric'] as const).map((u) => (
        <Pressable
          key={u}
          onPress={withTick(tiles, () => onChange(u))}
          accessibilityRole="tab"
          accessibilityLabel={u === 'imperial' ? 'Imperial units' : 'Metric units'}
          accessibilityState={{ selected: unit === u }}
          testID={`unit-${u}`}
          style={tiles ? [s.chip, s.tileChip, unit === u && s.tileOn, unit === u && s.chipOn] : s.tab}
        >
          <Text style={[s.tabText, unit === u && s.tabTextOn, tiles && s.pillText, tiles && unit === u && s.onTile]}>{u === 'imperial' ? 'Imperial' : 'Metric'}</Text>
          {tiles ? null : <View style={[s.tabRule, unit === u && s.tabRuleOn]} testID={`unit-${u}-rule`} />}
        </Pressable>
      ))}
    </View>
  );
}

// ─── Wheel ───────────────────────────────────────────────────────────────────

/** A wheel's row at 100 percent text; it grows with the letters. */
const ROW_H = 44;

/**
 * Prototype T-D wheels: the selected value at full ink, its neighbours
 * fading with distance (B2, B3, B4). FIXAGE2 R6: `value` null is a wheel
 * nothing was picked on yet: it rests at `anchor` with every row the same
 * (muted, full strength, so AA contrast; FIXAGE3), and the first scroll or
 * adjust picks a row (even the anchor's).
 */
export function wheelOpacity(distance: number): number {
  const d = Math.abs(distance);
  return d === 0 ? 1 : d === 1 ? 0.6 : 0.3;
}

/** Wheels side by side have one size of letters: each says how large its own could be, and the least counts for all. */
const Beside = createContext<{ least: number; low: boolean; say: (label: string, fit: number) => void } | null>(null);
/** `low`: the page has little room over its foot, so large letters stop at 1.3 and the rows stand closer. */
export function Wheels({ low = false, ...view }: ViewProps & { low?: boolean }) {
  const { s } = useConsultationStyles();
  const [fits, setFits] = useState<Record<string, number>>({});
  const say = useCallback((label: string, fit: number) => setFits((was) => (was[label] === fit ? was : { ...was, [label]: fit })), []);
  const beside = useMemo(() => ({ least: Math.min(...Object.values(fits)), low, say }), [fits, low, say]);
  return <Beside.Provider value={beside}><View {...view} style={[s.wheels, view.style]} /></Beside.Provider>;
}

/** Told by each wheel of a page when it starts to run and when it has come to rest. */
export const WheelRuns = createContext<((label: string, runs: boolean) => void) | null>(null);
/** Longer than any flick takes to come to rest: a phone that never says the end does not hold the client. */
const REST_MS = 4000;

/**
 * Continue, tapped while a wheel still runs, waits for it: the row it comes to rest on is what the client turned it to, not
 * the one it was let go at. `goOn` sees the newest values. Give `told` to the wheels through WheelRuns.
 */
export function useWheelsAtRest(goOn: () => void) {
  const running = useRef(new Set<string>());
  const [asked, setAsked] = useState<'no' | 'waits' | 'goes'>('no');
  const told = useCallback((label: string, runs: boolean) => {
    if (runs) running.current.add(label);
    else running.current.delete(label);
    if (!running.current.size) setAsked((was) => (was === 'waits' ? 'goes' : was));
  }, []);
  useEffect(() => {
    if (asked !== 'waits') return undefined;
    const enough = setTimeout(() => setAsked('goes'), REST_MS);
    return () => clearTimeout(enough);
  }, [asked]);
  useEffect(() => {
    if (asked !== 'goes') return;
    setAsked('no');
    goOn();
  }, [asked, goOn]);
  return { told, next: () => (running.current.size ? setAsked('waits') : goOn()) };
}

export function Wheel<T extends string | number>({
  label,
  values,
  value,
  anchor,
  onChange,
  format,
  testID,
}: {
  label: string;
  values: readonly T[];
  value: T | null;
  anchor?: T;
  onChange: (v: T) => void;
  format?: (v: T) => string;
  testID?: string;
}) {
  const { s } = useConsultationStyles();
  const { fontScale, height } = useWindowDimensions();
  const beside = useContext(Beside);
  const low = !!beside?.low;
  const ref = useRef<ScrollView>(null);
  const unset = value === null;
  const idx = Math.max(0, values.indexOf(value ?? anchor ?? values[0]));
  const fmt = useMemo(() => format ?? ((v: T) => String(v)), [format]);
  // As large as the phone asks while the longest value stays on one line, up to 1.6. Over 130 percent it shows one row over
  // and one under the chosen one in place of two, so that the chosen one stands over the foot of the page (a short phone sooner).
  const beyond = fontScale > (low && height < 700 ? 1.15 : 1.3) ? 1 : 2;
  const [room, setRoom] = useState(0);
  const widest = Math.max(...values.map((v) => lineWidth([[fmt(v), [s.wheelText, s.wheelTextOn]]])));
  const fit = (room * 0.98) / widest;
  const say = beside?.say;
  useEffect(() => { if (fit) say?.(label, fit); }, [say, label, fit]);
  const grow = fit ? Math.min(fontScale, low ? 1.3 : 1.6, fit, beside?.least ?? fit) : 1;
  const row = Math.max(ROW_H, Math.ceil(s.wheelTextOn.lineHeight * grow) + (low ? 0 : 4));
  // One stop for each row: Android cuts a single interval to whole pixels, and a hundred rows on that is half a row.
  const count = values.length;
  const stops = useMemo(() => Array.from({ length: count }, (_, i) => i * row), [count, row]);
  const letters = (on: boolean) => {
    const { fontSize, lineHeight } = on ? s.wheelTextOn : s.wheelText;
    return { fontSize: fontSize * grow, lineHeight: lineHeight * grow };
  };

  // Another list (the other unit) is a new wheel: the one that may still run on the old rows is gone, with its turn.
  const list = String(values[0]);
  useEffect(() => {
    ref.current?.scrollTo?.({ y: idx * row, animated: false });
  }, [idx, row, list]);

  // A row is picked by a finger's turn, or by a tap on the one in the band. An iPhone says the end of a scroll also when the page
  // itself moved the wheel.
  const finger = useRef(false);
  const turned = useRef(false);
  const told = useContext(WheelRuns);
  useEffect(() => () => { finger.current = false; turned.current = false; told?.(label, false); }, [told, label, list]);
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!turned.current) return;
    const i = Math.round(e.nativeEvent.contentOffset.y / row);
    const clamped = Math.min(values.length - 1, Math.max(0, i));
    if (unset || values[clamped] !== value) onChange(values[clamped]);
  };

  const settleAtRest = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    settle(e);
    turned.current = finger.current; // a finger that holds the wheel again is still turning it
    if (!finger.current) told?.(label, false);
  };

  // ONB-SWEEP U4: a flick settles on momentum end. Settling at the release
  // row would scroll back to it and stop the flick there. A release with no
  // velocity (or, on iOS, one already at its snap target) has no momentum
  // to wait for, so it settles at once.
  const settleAfterDrag = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    finger.current = false;
    const { velocity, targetContentOffset, contentOffset } = e.nativeEvent;
    const flick = Math.abs(velocity?.y ?? 0) > 0 && targetContentOffset?.y !== contentOffset.y;
    if (flick) return;
    settle(e);
    told?.(label, false);
    // An iPhone says no other end after this one: its turn is over. (Android still moves to the nearest row.)
    if (targetContentOffset?.y === contentOffset.y) turned.current = false;
  };

  // Nothing chosen yet, and the row in the band may be the right one: a tap takes it. The double tap of a screen reader comes as
  // onAccessibilityTap from an iPhone, and as the action "activate" from Android.
  const takeRow = unset ? () => onChange(values[idx]) : undefined;
  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment' && idx < values.length - 1) onChange(values[idx + 1]);
    if (e.nativeEvent.actionName === 'decrement' && idx > 0) onChange(values[idx - 1]);
    if (e.nativeEvent.actionName === 'activate') takeRow?.();
  };

  return (
    <View
      style={[s.wheelFrame, { height: row * (2 * beyond + 1) }]}
      onLayout={(e) => setRoom(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={value === null ? undefined : { text: fmt(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, ...(takeRow && Platform.OS === 'android' ? [{ name: 'activate' }] : [])]}
      onAccessibilityAction={onAction}
      onAccessibilityTap={takeRow}
      testID={testID}
    >
      <View pointerEvents="none" style={[s.wheelBand, { top: row * beyond, height: row }]} />
      <ScrollView
        key={list}
        ref={ref}
        testID={testID ? `${testID}-scroll` : undefined}
        // Android: the wheel keeps its own drag inside the scrolling page.
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToOffsets={stops}
        decelerationRate="fast"
        onScrollBeginDrag={() => { finger.current = true; turned.current = true; told?.(label, true); }}
        onMomentumScrollEnd={settleAtRest}
        onScrollEndDrag={settleAfterDrag}
        contentOffset={{ x: 0, y: idx * row }}
        contentContainerStyle={{ paddingVertical: row * beyond }}
        importantForAccessibility="no-hide-descendants"
      >
        {values.map((v, i) => {
          const words = (
            <Text numberOfLines={1} allowFontScaling={false}
              style={[s.wheelText, { opacity: unset ? 1 : wheelOpacity(i - idx) }, !unset && i === idx && s.wheelTextOn, letters(!unset && i === idx)]}>{fmt(v)}</Text>
          );
          const look = [s.wheelRow, { height: row }];
          return takeRow && i === idx
            ? <Pressable key={String(v)} style={look} onPress={takeRow}>{words}</Pressable>
            : <View key={String(v)} style={look}>{words}</View>;
        })}
      </ScrollView>
    </View>
  );
}

/** The width of the bar while Roman prepares the plan (B_loading). */
export const PREP_BAR = 140;

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (palette: ReturnType<typeof semanticPalette>) => StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.bg },
  rootForest: { backgroundColor: palette.forest },
  progress: { flexDirection: 'row', gap: 4, paddingHorizontal: layout.gutter, marginTop: spacing.xs },
  seg: { flex: 1, height: 2, backgroundColor: palette.border, overflow: 'hidden' },
  segFill: { height: 2, backgroundColor: palette.accent },
  progressRow: { flex: 1, flexDirection: 'row', gap: 4 },
  segRow: { height: 4, borderRadius: radius.chip },
  // RoundBack's row and disc (AuthStyleB topBar, back), 4 pt under the status bar as every masthead's Back; the link's
  // own 4 pt ends the row on the 24 pt margin.
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, marginTop: spacing.xs - layout.statusBarGap, paddingLeft: layout.gutter - 8, paddingRight: layout.gutter - 4, gap: spacing.md },
  barBack: { width: 48, height: 48, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.tile },
  barMiddle: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  barSide: { width: 44 },
  barsUnder: { flexDirection: 'row', paddingHorizontal: layout.gutter, paddingVertical: spacing.sm },
  scrollB: { flexGrow: 1, paddingTop: spacing.sm },
  scroll: { paddingHorizontal: layout.gutter, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  footer: { paddingHorizontal: layout.gutter, paddingTop: layout.footerTopGap, gap: layout.footerItemGap },
  footLines: { marginBottom: spacing.md },
  footLinesIn: { gap: FOOT_LINES_GAP },
  footFade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  eyerow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyerowCentered: { justifyContent: 'center' },
  titleCentered: { ...typography.h4, fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: palette.ink, textAlign: 'center' },
  eyerowB: { flexWrap: 'wrap', columnGap: spacing.sm, rowGap: spacing.xs },
  eyebrow: { ...typography.eyebrow, color: palette.muted },
  eyebrowB: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: palette.small },
  grey: { color: palette.small },
  timeLeft: { ...typography.bodySmall, color: palette.muted },
  timeLeftB: { fontSize: 12, lineHeight: 18, color: palette.small },
  sub: { ...typography.bodySmall, color: palette.muted, marginTop: 6 },
  romanLine: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginTop: spacing.lg },
  // Roman's voice: serif italic (C-D8). Cormorant runs small for its size,
  // so 18 / 25 reads like 16 pt Inter; lineHeight stays above 1.2 x size so
  // descenders never clip on Android.
  romanText: {
    flex: 1,
    fontFamily: typography.h2.fontFamily,
    fontSize: 18,
    lineHeight: 25,
    letterSpacing: 0.1,
    fontWeight: '400',
    color: palette.muted,
  },
  forestCard: { backgroundColor: palette.forest, borderRadius: radius.sheet, padding: FOREST_CARD_PAD },
  romanCard: { gap: 10 },
  romanCardTop: { marginTop: spacing.lg },
  romanHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  romanName: { ...typography.bodySmall, fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: palette.onAccent },
  romanOnForest: { fontFamily: typography.body.fontFamily, fontSize: 16, lineHeight: 24, letterSpacing: 0, color: palette.onAccent },
  onForestMuted: { ...typography.body, lineHeight: 24, letterSpacing: 0, color: palette.forestMuted },
  pill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.chip, paddingHorizontal: 12, paddingVertical: 6, marginTop: spacing.md, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.tile },
  pillLabel: { ...typography.bodySmall, fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: palette.ink, flexShrink: 1 },
  h1: { ...typography.h1, color: palette.ink },
  h2: { ...typography.h2, color: palette.ink, fontVariant: ['tabular-nums'] },
  display: { ...typography.display, color: palette.ink, fontVariant: ['tabular-nums'] },
  h3: { ...typography.h3, color: palette.ink },
  body: { ...typography.body, color: palette.ink },
  small: { ...typography.bodySmall, color: palette.ink },
  mutedSmall: { ...typography.bodySmall, color: palette.muted },
  question: { marginTop: spacing.xl },
  // B_goal's title is 28 pt and set tight, B_training's 24; the greeting (B_consult) 40.
  questionB: { marginTop: spacing.lg, letterSpacing: 0 },
  questionBig: { fontSize: 28, lineHeight: 35 },
  forestTitle: { color: palette.onAccent, letterSpacing: 0 },
  why: { ...typography.bodySmall, color: palette.muted, marginTop: spacing.sm },
  answers: { marginTop: spacing.xl, gap: spacing.sm },
  answersB: { marginTop: spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: 0,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  rowTall: { minHeight: 72 },
  rowSel: { borderColor: palette.accent },
  rowTextWrap: { flex: 1, paddingRight: spacing.md },
  rowLabel: { ...typography.bodyMd, color: palette.ink },
  rowSub: { ...typography.bodySmall, color: palette.muted },
  radio: {
    width: 20,
    height: 20,
    borderRadius: radius.chip,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.stone,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSel: { borderColor: palette.accent },
  radioDot: { width: 10, height: 10, borderRadius: radius.chip, backgroundColor: palette.accent },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    borderRadius: radius.chip,
    backgroundColor: palette.surface,
  },
  // S1 / N3: large 56 pt chips, two to a row, serif numerals (prototype 17, 23).
  chipsBig: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm },
  chipBig: { minHeight: 56, width: '48.5%', justifyContent: 'center' },
  chipSel: { borderColor: palette.accent },
  chipText: { ...typography.bodySmall, color: palette.ink },
  chipBigText: {
    fontFamily: typography.h2.fontFamily,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
    color: palette.ink,
  },
  chipTextSel: { color: palette.accentText },
  chipCapped: { color: palette.muted },
  chipCheck: { marginLeft: 6 },
  capNote: { ...typography.bodySmall, color: palette.muted, marginTop: spacing.sm },
  softNote: { ...typography.bodySmall, color: palette.charcoal, marginTop: spacing.md },
  errorNote: { ...typography.bodySmall, color: palette.charcoal, marginTop: spacing.md },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.card,
    backgroundColor: palette.surface,
    marginTop: spacing.lg,
  },
  checkTan: { backgroundColor: colors.cream },
  checkFilled: { backgroundColor: palette.accent, borderColor: palette.accent },
  checkAsked: { borderColor: palette.accent, borderWidth: 2, padding: spacing.lg - 1 }, // the words stay where they are
  boxOnFilled: { backgroundColor: palette.onAccent, borderColor: palette.onAccent },
  onFilled: { color: palette.onAccent },
  // LS-E4R2 B1: each P0 disclosure paragraph in a cream radius-16 card (C7 Style B).
  discloseCard: { backgroundColor: palette.tile, borderRadius: radius.card, padding: spacing.lg, marginBottom: spacing.md },
  // START-SHORT: the seven screening questions in one cream card; a number gives way to a box, so no word moves.
  screenCard: { backgroundColor: palette.tile, borderWidth: 1, borderColor: palette.border, borderRadius: radius.card, paddingHorizontal: spacing.md },
  screenRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingVertical: spacing.md },
  screenRowNext: { borderTopWidth: 1, borderTopColor: palette.border },
  screenText: { flex: 1, lineHeight: 24, letterSpacing: 0 },
  screenNumber: { ...typography.body, lineHeight: 24, width: 22, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: palette.accentText },
  screenBox: { marginTop: 1, backgroundColor: palette.bg },
  screenNote: { paddingLeft: 22 + spacing.md, paddingBottom: spacing.md },
  box: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderColor: palette.charcoal,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  boxOn: { backgroundColor: palette.accent, borderColor: palette.accent },
  checkLabel: { ...typography.bodyMd, color: palette.ink, flex: 1 },
  checkRowSmall: { minHeight: 44, paddingVertical: spacing.md, marginTop: 0 },
  // 2 each side: its label starts where the first box's label does (the full box is 22 wide).
  boxSmall: { width: 18, height: 18, marginHorizontal: 2 },
  checkLabelSmall: { ...typography.bodySmall },
  checkTitle: { fontFamily: 'Inter_600SemiBold', flex: 0 },
  checkText: { flex: 1, gap: spacing.xs },
  checkDetail: { ...typography.bodySmall, color: palette.charcoal },
  inputWrap: { marginTop: spacing.lg },
  flabel: { ...typography.eyebrow, color: palette.muted, marginBottom: spacing.sm },
  field: {
    ...typography.body,
    color: palette.ink,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.input,
    backgroundColor: palette.field,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  fieldMulti: { minHeight: 72, textAlignVertical: 'top' },
  inputCard: { marginBottom: 0 },
  // Prototype B3: quiet text tabs, the selected one underlined in forest.
  // Never a filled tab: the screen's one filled control is Continue.
  tabs: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xl, marginBottom: spacing.lg },
  tab: { minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  tabText: { ...typography.bodySmall, color: palette.muted },
  tabTextOn: { ...typography.bodySmall, fontFamily: typography.bodyMd.fontFamily, color: palette.ink },
  tabRule: { alignSelf: 'stretch', height: 1.5, marginTop: 6, backgroundColor: 'transparent' },
  tabRuleOn: { backgroundColor: palette.accent },
  // Quiet Tiles (consultTilesV2, MOCK-ONBQ option A): cream tiles and pills
  // on bone, forest with a check when chosen; text 4.5:1 or better on both.
  tile: {
    minHeight: 64,
    paddingHorizontal: spacing.lg,
    // The hairline keeps a cream tile apart from the white page (1.20:1), as far as the drawing's was from its own page.
    borderBottomWidth: 1,
    borderWidth: 1,
    borderRadius: radius.card,
    backgroundColor: palette.tile,
  },
  tileHalf: { flex: 1, justifyContent: 'center' },
  tileBig: { minHeight: 64, borderRadius: radius.card },
  tileOn: { backgroundColor: palette.accent, borderColor: palette.accent },
  chipOn: { borderWidth: 0, paddingHorizontal: spacing.lg + 1 },
  onTile: { color: palette.onAccent },
  onTileMuted: { color: palette.onAccentMuted },
  tileRing: { width: 24, height: 24, borderRadius: radius.chip, borderWidth: 1.5, borderColor: palette.stone },
  tileCheck: { width: 24, height: 24, borderRadius: radius.chip, backgroundColor: palette.onAccent, alignItems: 'center', justifyContent: 'center' },
  // At the largest text a long area takes a second line inside its pill.
  tileChip: { borderWidth: 1, backgroundColor: palette.tile, maxWidth: '100%', paddingVertical: 6 },
  chipLabel: { flexShrink: 1, textAlign: 'center' },
  pills: { justifyContent: 'flex-start', gap: spacing.sm },
  pillText: { color: palette.ink },
  // The result pages (B_plan, B_food1, B_loading, B_offline): on the forest, then your answers' tiles.
  forestLink: { minHeight: layout.touchMin, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  forestLinkText: { ...typography.bodyMd, fontSize: 15, letterSpacing: 0, color: palette.onAccent, textDecorationLine: 'underline', textAlign: 'center' },
  paperCard: { marginTop: spacing.sm, gap: 10, borderRadius: radius.card, padding: spacing.lg, backgroundColor: palette.bg },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: spacing.xl },
  numberTile: { flexGrow: 1, flexBasis: 0, borderWidth: 1, borderColor: palette.forestLine, borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: spacing.md },
  number: { ...typography.h1, fontSize: 28, lineHeight: 35, letterSpacing: 0, color: palette.onAccent },
  // Cormorant's own spacing: with even-width figures the 1 stands apart.
  dayTotal: { fontSize: 64, lineHeight: Math.round(64 * SERIF_MIN_LINE_RATIO), letterSpacing: 0, fontVariant: ['proportional-nums'], color: palette.onAccent },
  numberBig: { fontSize: 36, lineHeight: 45, marginTop: spacing.xs },
  numberUnit: { ...typography.h3, fontFamily: typography.h2.fontFamily, fontWeight: '400', letterSpacing: 0 },
  numberLabel: { ...typography.bodySmall, color: palette.forestMuted },
  numberCaps: { color: palette.forestMuted },
  day: { width: 30, height: 30, borderRadius: radius.chip, borderWidth: 1, borderColor: palette.forestLine, alignItems: 'center', justifyContent: 'center' },
  dayTrain: { borderColor: palette.forestMuted },
  dayFirst: { backgroundColor: palette.onAccent, borderColor: palette.onAccent },
  prep: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  prepFace: { width: 72, height: 72, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.tile },
  prepTrack: { marginTop: spacing.xl, width: PREP_BAR, height: 3, borderRadius: radius.chip, overflow: 'hidden', backgroundColor: palette.forestLine },
  prepFill: { width: PREP_BAR, height: 3, borderRadius: radius.chip, backgroundColor: palette.onAccent },
  // While Roman works the button rests, as faint as today's page did.
  atRest: { opacity: 0.3 },
  creamCard: { marginTop: spacing.md, marginBottom: 0, borderWidth: 1, borderColor: palette.border },
  answerTile: { marginTop: 10, borderWidth: 1, borderColor: palette.border, borderRadius: radius.card, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: 14, backgroundColor: palette.tile },
  answerHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 40 },
  waysOut: { marginTop: spacing.lg, paddingVertical: spacing.xs },
  wayOut: { alignSelf: 'stretch', minHeight: 50, paddingHorizontal: 0 },
  wayOutLine: { borderBottomWidth: 1, borderBottomColor: palette.border },
  answerEdit: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  wheelCard: { backgroundColor: palette.tile, borderWidth: 1, borderColor: palette.border, borderRadius: radius.card, paddingHorizontal: spacing.sm, paddingTop: spacing.md, paddingBottom: spacing.xs },
  wheelCardLabel: { textAlign: 'center', color: palette.small },
  wheels: { flexDirection: 'row', gap: spacing.md },
  wheelCol: { flex: 1 },
  wheelFrame: { overflow: 'hidden', marginTop: spacing.sm },
  wheelBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: palette.border,
  },
  wheelRow: { alignItems: 'center', justifyContent: 'center' },
  // Serif wheel values (prototype 07-09): neighbours muted at 20 pt, the
  // selected value in ink at 28 pt; both keep lineHeight >= 1.2 x size.
  wheelText: {
    fontFamily: typography.h2.fontFamily,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
    color: palette.muted,
  },
  wheelTextOn: { fontSize: 28, lineHeight: 34, color: palette.ink },
  linkText: { ...typography.bodySmall, color: palette.muted },
  linkAccent: { color: palette.accentText },
  pressed: { opacity: 0.85 },
  checkDisabled: { opacity: 0.6 },
  hair: { height: 1, backgroundColor: palette.border, marginVertical: spacing.xl },
  listItem: {
    ...typography.bodySmall,
    color: palette.ink,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
});

export const s = createStyles(palette);
