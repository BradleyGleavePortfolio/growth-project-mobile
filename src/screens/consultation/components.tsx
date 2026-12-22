/**
 * Consultation building blocks: frame, progress, rows, chips, wheels,
 * checkbox and Roman's line. The button, quiet link, top bar and headline
 * are the shared src/ui primitives (DS-PRIMITIVES-133). Tokens only
 * (theme/tokens), weights 400/500, corners from the radius tokens (owner
 * 17:07: rounded), and every control carries an accessibility role, label
 * and state. With featureFlags.consultTilesV2 on, the rows, chips and unit
 * switch take the owner's Quiet Tiles look (MOCK-ONBQ
 * option A) on the screens QuestionScreen lists in TILE_SCREENS.
 */
import React, { useContext, useEffect, useMemo, useRef } from 'react';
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
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { CormorantGaramond_400Regular_Italic, useFonts } from '@expo-google-fonts/cormorant-garamond';
import { colors, darkTokens, layout, lightTokens, radius, spacing, typography } from '../../theme/tokens';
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

export function Eyebrow({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const { s } = useConsultationStyles();
  return (
    <Text style={s.eyebrow} testID={testID}>
      {children}
    </Text>
  );
}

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

export function RomanLine({ text, size = 28 }: { text: string; size?: number }) {
  const { s } = useConsultationStyles();
  const fontFamily = useRomanVoiceFont();
  return (
    <View style={s.romanLine} accessible accessibilityLabel={`Roman says: ${text}`}>
      <RomanAvatar crop="neutral" size={size} />
      <Text style={[s.romanText, { fontFamily }]} testID="roman-line-text">{text}</Text>
    </View>
  );
}

// ─── Buttons ─────────────────────────────────────────────────────────────────
// The one filled forest button and the quiet text link are the shared
// primitives; re-exported so the consultation screens keep one import.
export { PrimaryButton, TextLink };

// ─── Frame ───────────────────────────────────────────────────────────────────

export function ProgressBar({ progress }: { progress: ChapterProgress }) {
  const { s } = useConsultationStyles();
  const segs = progressSegments(progress);
  const name = CHAPTER_NAMES[progress.chapter];
  return (
    <View
      style={s.progress}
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
        <View key={i} style={s.seg}>
          <View style={[s.segFill, { width: `${Math.round(w * 100)}%` }]} />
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
 * that to its scroll body, as before.
 */
export function Frame({ progress, onBack, onFinishLater, pauseLabel, children, footer, title, testID }: FrameProps) {
  const { s } = useConsultationStyles();
  const insets = useConsultInsets();
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const fieldInView = useFieldInView();
  return (
    <KeyboardAvoidingView
      ph-no-capture
      enabled={!!footer || Platform.OS === 'android'}
      keyboardVerticalOffset={keyboardOffset}
      style={[s.root, { paddingTop: insets.top + layout.statusBarGap, paddingLeft: insets.left, paddingRight: insets.right }]}
      testID={testID}
    >
      <ScreenTopBar
        onBack={onBack ?? undefined}
        testID="consult"
        title={title ? <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={s.titleCentered}>{title}</Text> : undefined}
        trailing={
          onFinishLater ? (
            <TextLink
              label={pauseLabel ? 'Pause' : 'Finish later'}
              size="small"
              onPress={onFinishLater}
              accessibilityHint="Saves your answers so you can continue later"
              testID="consult-finish-later"
            />
          ) : null
        }
      />
      {progress ? <ProgressBar progress={progress} /> : null}
      {/* Opus C-6: the notes inputs scroll above the keyboard on iOS. */}
      <ScrollView
        {...fieldInView}
        ph-no-capture
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={!footer}
        keyboardDismissMode="interactive"
        testID="consult-scroll"
      >
        {children}
      </ScrollView>
      {footer ? (
        <View ph-no-capture style={[s.footer, { paddingBottom: footerBottomPadding(insets.bottom) }]} testID="consult-footer">
          {footer}
        </View>
      ) : (
        <View style={{ height: footerBottomPadding(insets.bottom) }} testID="consult-footer" />
      )}
    </KeyboardAvoidingView>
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
}) {
  const { s } = useConsultationStyles();
  return (
    <View>
      <View style={[s.eyerow, centered && s.eyerowCentered]}>
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : <View />}
        {timeLeft ? <Text style={s.timeLeft}>{timeLeft}</Text> : null}
      </View>
      {sub ? <Text style={s.sub}>{sub}</Text> : null}
      {roman ? <RomanLine text={roman} /> : null}
      {centered ? null : (
        <Headline level={long ? 'h2' : 'h1'} style={s.question}>
          {question}
        </Headline>
      )}
      {why ? <Text style={s.why}>{why}</Text> : null}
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
  testID,
}: {
  option: OptionDef;
  selected: boolean;
  onPress: () => void;
  tall?: boolean;
  /** Quiet Tiles: a cream tile, forest with a check when chosen. */
  tiles?: boolean;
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
      style={({ pressed }) => [s.row, tall && s.rowTall, selected && s.rowSel, tiles && s.tile, on && s.tileOn, pressed && s.pressed]}
    >
      <View style={s.rowTextWrap}>
        <Text style={[s.rowLabel, on && s.onTile]}>{option.label}</Text>
        {option.sub ? <Text style={[s.rowSub, on && s.onTileMuted]}>{option.sub}</Text> : null}
      </View>
      {tiles ? (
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
      style={({ pressed }) => [s.chip, big && s.chipBig, selected && s.chipSel, tiles && s.tileChip, on && s.tileOn, pressed && s.pressed]}
    >
      <Text style={[big ? s.chipBigText : s.chipText, selected && s.chipTextSel, on && s.onTile, capped && !selected && s.chipCapped]}>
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
      style={({ pressed }) => [s.checkRow, small && s.checkRowSmall, variant === 'tan' && s.checkTan, checked && s.rowSel, filled && s.checkFilled, pressed && s.pressed, disabled && s.checkDisabled]}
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
  testID,
}: {
  label: string;
  value: string;
  onChange: (t: string) => void;
  maxLength?: number;
  multiline?: boolean;
  testID?: string;
}) {
  const { s, palette } = useConsultationStyles();
  return (
    <View style={s.inputWrap}>
      <Text style={s.flabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        multiline={multiline}
        accessibilityLabel={label}
        placeholder={maxLength ? `Up to ${maxLength} characters` : undefined}
        placeholderTextColor={palette.muted}
        style={[s.field, multiline && s.fieldMulti]}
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
          style={tiles ? [s.chip, s.tileChip, unit === u && s.tileOn] : s.tab}
        >
          <Text style={[s.tabText, unit === u && s.tabTextOn, tiles && s.pillText, tiles && unit === u && s.onTile]}>{u === 'imperial' ? 'Imperial' : 'Metric'}</Text>
          {tiles ? null : <View style={[s.tabRule, unit === u && s.tabRuleOn]} testID={`unit-${u}-rule`} />}
        </Pressable>
      ))}
    </View>
  );
}

// ─── Wheel ───────────────────────────────────────────────────────────────────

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
  const ref = useRef<ScrollView>(null);
  const unset = value === null;
  const idx = Math.max(0, values.indexOf(value ?? anchor ?? values[0]));
  const fmt = useMemo(() => format ?? ((v: T) => String(v)), [format]);

  useEffect(() => {
    ref.current?.scrollTo?.({ y: idx * ROW_H, animated: false });
  }, [idx]);

  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.y / ROW_H);
    const clamped = Math.min(values.length - 1, Math.max(0, i));
    if (unset || values[clamped] !== value) onChange(values[clamped]);
  };

  // ONB-SWEEP U4: a flick settles on momentum end. Settling at the release
  // row would scroll back to it and stop the flick there. A release with no
  // velocity (or, on iOS, one already at its snap target) has no momentum
  // to wait for, so it settles at once.
  const settleAfterDrag = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { velocity, targetContentOffset, contentOffset } = e.nativeEvent;
    const flick = Math.abs(velocity?.y ?? 0) > 0 && targetContentOffset?.y !== contentOffset.y;
    if (!flick) settle(e);
  };

  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment' && idx < values.length - 1) onChange(values[idx + 1]);
    if (e.nativeEvent.actionName === 'decrement' && idx > 0) onChange(values[idx - 1]);
  };

  return (
    <View
      style={s.wheelFrame}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={value === null ? undefined : { text: fmt(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAction}
      testID={testID}
    >
      <View pointerEvents="none" style={s.wheelBand} />
      <ScrollView
        ref={ref}
        testID={testID ? `${testID}-scroll` : undefined}
        // Android: the wheel keeps its own drag inside the scrolling page.
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW_H}
        decelerationRate="fast"
        onMomentumScrollEnd={settle}
        onScrollEndDrag={settleAfterDrag}
        contentOffset={{ x: 0, y: idx * ROW_H }}
        contentContainerStyle={{ paddingVertical: ROW_H * 2 }}
        importantForAccessibility="no-hide-descendants"
      >
        {values.map((v, i) => (
          <View key={String(v)} style={s.wheelRow}>
            <Text style={[s.wheelText, { opacity: unset ? 1 : wheelOpacity(i - idx) }, !unset && i === idx && s.wheelTextOn]}>{fmt(v)}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (palette: ReturnType<typeof semanticPalette>) => StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.bg },
  progress: { flexDirection: 'row', gap: 4, paddingHorizontal: layout.gutter, marginTop: spacing.xs },
  seg: { flex: 1, height: 2, backgroundColor: palette.border, overflow: 'hidden' },
  segFill: { height: 2, backgroundColor: palette.accent },
  scroll: { paddingHorizontal: layout.gutter, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  footer: { paddingHorizontal: layout.gutter, paddingTop: layout.footerTopGap, gap: layout.footerItemGap },
  eyerow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyerowCentered: { justifyContent: 'center' },
  titleCentered: { ...typography.h4, fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: palette.ink, textAlign: 'center' },
  eyebrow: { ...typography.eyebrow, color: palette.muted },
  timeLeft: { ...typography.bodySmall, color: palette.muted },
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
  h1: { ...typography.h1, color: palette.ink },
  h2: { ...typography.h2, color: palette.ink, fontVariant: ['tabular-nums'] },
  display: { ...typography.display, color: palette.ink, fontVariant: ['tabular-nums'] },
  h3: { ...typography.h3, color: palette.ink },
  body: { ...typography.body, color: palette.ink },
  small: { ...typography.bodySmall, color: palette.ink },
  mutedSmall: { ...typography.bodySmall, color: palette.muted },
  question: { marginTop: spacing.xl },
  why: { ...typography.bodySmall, color: palette.muted, marginTop: spacing.sm },
  answers: { marginTop: spacing.xl, gap: spacing.sm },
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
  boxOnFilled: { backgroundColor: palette.onAccent, borderColor: palette.onAccent },
  onFilled: { color: palette.onAccent },
  // LS-E4R2 B1: each P0 disclosure paragraph in a cream radius-16 card (C7 Style B).
  discloseCard: { backgroundColor: palette.tile, borderRadius: radius.card, padding: spacing.lg, marginBottom: spacing.md },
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
    borderBottomWidth: 0,
    borderRadius: radius.card,
    backgroundColor: palette.tile,
  },
  tileOn: { backgroundColor: palette.accent },
  onTile: { color: palette.onAccent },
  onTileMuted: { color: palette.onAccentMuted },
  tileRing: { width: 24, height: 24, borderRadius: radius.chip, borderWidth: 1.5, borderColor: palette.stone },
  tileCheck: { width: 24, height: 24, borderRadius: radius.chip, backgroundColor: palette.onAccent, alignItems: 'center', justifyContent: 'center' },
  tileChip: { borderWidth: 0, backgroundColor: palette.tile },
  pills: { justifyContent: 'flex-start', gap: spacing.sm },
  pillText: { color: palette.ink },
  wheelCard: { backgroundColor: palette.tile, borderRadius: radius.card, paddingHorizontal: spacing.sm, paddingTop: spacing.md, paddingBottom: spacing.xs },
  wheelCardLabel: { textAlign: 'center' },
  wheels: { flexDirection: 'row', gap: spacing.md },
  wheelCol: { flex: 1 },
  wheelFrame: { height: ROW_H * 5, overflow: 'hidden', marginTop: spacing.sm },
  wheelBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: ROW_H * 2,
    height: ROW_H,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: palette.border,
  },
  wheelRow: { height: ROW_H, alignItems: 'center', justifyContent: 'center' },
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
