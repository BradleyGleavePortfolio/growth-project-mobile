/**
 * S-MWB — small shared building blocks for the Programs screens: the failure
 * box (specific message, Try again, support path, reference; drawn by the
 * shared QuietError), chips and buttons.
 * Touch targets are at least 44pt and every control has an accessible label
 * (WCAG 2.2 AA: 2.5.8 target size, 4.1.2 name/role/value).
 * COACH-PROGRAMS-C-M: K3 Style C's parts for the Programs pages: Chip on the
 * green, WeekRing, CardsLoading, FailureCard, OutlineButton and PageFoot.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "../../../theme/ThemeProvider";
import {
  colors as palette,
  layout,
  radius,
  spacing,
  typography,
  voiceFaces,
} from "../../../theme/tokens";
import {
  QuietError,
  QuietLoading,
  type QuietErrorAction,
} from "../../../ui/states/QuietStates";
import { PrimaryButton, TextLink } from "../../../ui/buttons/PrimaryButton";
import { SegmentedRing } from "../../../ui/charts/StyleCMarks";
import { HapticService } from "../../../ui/haptics/haptics.service";
import type { ProgramFailure } from "../../../utils/programErrors";
import { mast } from "../../client/workouts/workoutStyleC";
import type { ProgramsNav } from "./types";

/** The ring or disc at the left of a card. */
const MARK = 48;

/**
 * What a failure offers, for FailureBox and FailureCard alike. Sign in again
 * takes the place of Try again when the session ended; Contact support only
 * when the failure asks for it.
 */
function useFailureSteps(failure: ProgramFailure): {
  signIn: QuietErrorAction | null;
  support: QuietErrorAction | null;
  retryHint: string;
} {
  const navigation = useNavigation<ProgramsNav>();
  return {
    signIn:
      failure.recovery === "sign_in"
        ? {
            label: "Sign in again",
            // Loaded on demand so the Programs screens do not pull the whole auth
            // stack in at import time.
            onPress: () => {
              void import("../../../services/authActions").then((m) => m.signOut());
            },
            accessibilityHint: "Signs you out so you can sign back in",
          }
        : null,
    support: failure.support
      ? {
          label: "Contact support",
          onPress: () => navigation.navigate("SupportInbox"),
          accessibilityHint: failure.reference
            ? `Opens support chat. Quote reference ${failure.reference}`
            : "Opens support chat",
        }
      : null,
    retryHint:
      failure.recovery === "wait"
        ? "Runs the action again; wait a minute first"
        : "Runs the action again",
  };
}

export function FailureBox({
  failure,
  onRetry,
  retryLabel = "Try again",
  beforeStep,
}: {
  failure: ProgramFailure;
  onRetry?: () => void;
  retryLabel?: string;
  /** In a sheet: closes it first, for the page that Contact support opens stands under it. */
  beforeStep?: () => void;
}) {
  // QA-COACH-STATES-131: the shared calm error.
  const { signIn, support, retryHint } = useFailureSteps(failure);
  return (
    <QuietError
      layout="inline"
      message={failure.message}
      onRetry={signIn ? undefined : onRetry}
      retryLabel={retryLabel}
      retryHint={retryHint}
      actions={[signIn, support]
        .filter((step) => step !== null)
        .map((step) => (beforeStep ? { ...step, onPress: () => { beforeStep(); step.onPress(); } } : step))}
    />
  );
}

/**
 * K3 C_error: the same words and steps as FailureBox on a white card, the one
 * forest button under it and support as a link. `retrying`: the retry runs.
 */
export function FailureCard({
  failure,
  onRetry,
  retryLabel = "Try again",
  retrying = false,
}: {
  failure: ProgramFailure;
  onRetry?: () => void;
  retryLabel?: string;
  retrying?: boolean;
}) {
  const { semanticColors: sc } = useTheme();
  const { signIn, support, retryHint } = useFailureSteps(failure);
  return (
    <View style={styles.stack}>
      <View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}
      >
        <Text style={[typography.body, { color: sc.textPrimary }]}>{failure.message}</Text>
      </View>
      {signIn ? (
        <PrimaryButton {...signIn} />
      ) : onRetry ? (
        <PrimaryButton
          label={retryLabel}
          onPress={onRetry}
          accessibilityHint={retryHint}
          loading={retrying}
        />
      ) : null}
      {support ? <TextLink {...support} tone="accent" /> : null}
    </View>
  );
}

export function SmallButton({
  label,
  onPress,
  disabled,
  tone = "neutral",
  accessibilityHint,
  icon,
  mark,
  wrap = false,
  close = false,
  spoken = label,
}: {
  label: string;
  /** For a screen reader, where the word alone does not say which row it is for. */
  spoken?: string;
  onPress: () => void;
  disabled?: boolean;
  /** `outline`: K3 C_week, a forest edge and forest words on the page's own ground. */
  tone?: "neutral" | "primary" | "danger" | "outline";
  accessibilityHint?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** In the icon's place: Roman's face. */
  mark?: React.ReactNode;
  /** Never wider than its place: with large text the label takes a second line. */
  wrap?: boolean;
  /** Less room round the label, where two must share a narrow line. */
  close?: boolean;
}) {
  const { colors } = useTheme();
  const outline = tone === "outline";
  const bg = tone === "primary" ? colors.primary : outline ? "transparent" : colors.surface;
  const fg =
    tone === "primary"
      ? colors.textOnPrimary
      : tone === "danger"
        ? colors.error
        : outline
          ? colors.primary
          : colors.textPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.smallButton,
        wrap && styles.smallButtonWrap,
        close && styles.smallButtonClose,
        outline && styles.smallButtonOutline,
        {
          backgroundColor: bg,
          borderColor: tone === "primary" || outline ? colors.primary : colors.border,
        },
        (pressed || disabled) && { opacity: disabled ? 0.5 : 0.8 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={16} color={fg} /> : mark}
      <Text style={[styles.smallButtonText, wrap && styles.shrinks, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  onDark = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** On the green top (K3 C_library): the picked one leaf with ink words, the others an outline. */
  onDark?: boolean;
}) {
  const { colors } = useTheme();
  const look = onDark
    ? {
        ground: selected ? mast.chosen : "transparent",
        edge: selected ? mast.chosen : mast.line,
        words: selected ? palette.ink : mast.ink,
      }
    : {
        ground: selected ? colors.primary : colors.surface,
        edge: selected ? colors.primary : colors.border,
        words: selected ? colors.textOnPrimary : colors.textPrimary,
      };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        onDark && styles.chipOnDark,
        { backgroundColor: look.ground, borderColor: look.edge },
      ]}
    >
      <Text maxFontSizeMultiplier={onDark ? 2 : undefined} style={[styles.chipText, { color: look.words }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The shared skeleton; the label is spoken, not printed (QA-COACH-STATES-131). */
export function LoadingRow({ label }: { label: string }) {
  return <QuietLoading label={label} />;
}

/**
 * K3 C_loading: white cards that stand still while a list is read, a disc and
 * three bars in each. The label is spoken once, not printed.
 */
export function CardsLoading({ label, cards = 4 }: { label: string; cards?: number }) {
  const { semanticColors: sc } = useTheme();
  const bone = { backgroundColor: sc.data.trackLight };
  return (
    <View accessible accessibilityLabel={label} style={styles.stack}>
      {Array.from({ length: cards }, (_, i) => (
        <View
          key={i}
          style={[styles.card, styles.ghost, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}
        >
          <View style={[styles.disc, bone]} />
          <View style={styles.bars}>
            <View style={[styles.bar, styles.barName, bone]} />
            <View style={[styles.bar, styles.barShort, bone]} />
            <View style={[styles.bar, styles.barLong, bone]} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** The ring leaves 10 degrees between two weeks: past this many there is no room for the weeks themselves. */
const RING_WEEKS_MAX = 24;

/**
 * K3 C_library: how long a program is, one segment a week with the number in
 * the middle; a longer program is one closed ring. It is not progress, and it
 * is hidden from screen readers: the words beside it say the weeks.
 */
export function WeekRing({
  weeks,
  onDark = false,
  size = MARK,
}: {
  /** null: not known (a number that is not valid yet), one closed ring without a number. */
  weeks: number | null;
  /** On the green top of a program's own pages. */
  onDark?: boolean;
  size?: number;
}) {
  const { semanticColors: sc } = useTheme();
  const segments = Array.from(
    { length: weeks === null || weeks > RING_WEEKS_MAX ? 1 : weeks },
    () => "done" as const,
  );
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <SegmentedRing size={size} segments={segments} label="" onDark={onDark}>
        <Text
          maxFontSizeMultiplier={1.3}
          style={[styles.weeks, { fontSize: size / 4, color: onDark ? mast.ink : sc.textPrimary }]}
        >
          {weeks}
        </Text>
      </SegmentedRing>
    </View>
  );
}

/** The page's button when another forest one stands above it (a failed read's Try again). */
export function OutlineButton({
  label,
  onPress,
  accessibilityHint,
  disabled = false,
  wrap = false,
}: {
  label: string;
  onPress: () => void;
  accessibilityHint?: string;
  disabled?: boolean;
  /** A long label takes the lines it needs and the button grows. */
  wrap?: boolean;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        void HapticService.softImpact(); // as PrimaryButton
        onPress();
      }}
      style={({ pressed }) => [
        styles.outline,
        wrap && styles.outlineWrap,
        { borderColor: sc.accent },
        disabled ? styles.off : pressed && styles.pressed,
      ]}
    >
      <Text
        numberOfLines={wrap ? undefined : 1}
        maxFontSizeMultiplier={1.6}
        style={[styles.outlineText, { color: sc.accentText }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** K3 C_library: the page's one button, pinned under its list and over the tab bar. It never gives way to the list. */
export function PageFoot({ children }: { children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  return <View style={[styles.foot, { backgroundColor: sc.bgPrimary }]}>{children}</View>;
}

export function SectionTitle({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={[styles.section, { color: colors.textPrimary }]}
    >
      {children}
    </Text>
  );
}

/** "4 weeks x 3 days" with correct singulars. */
export function weeksByDays(weeks: number, days: number): string {
  return `${weeks} ${weeks === 1 ? "week" : "weeks"} x ${days} ${days === 1 ? "day" : "days"}`;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

const styles = StyleSheet.create({
  smallButton: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  smallButtonText: { fontSize: 14, fontFamily: voiceFaces.semibold },
  smallButtonOutline: { borderRadius: radius.button },
  smallButtonWrap: { maxWidth: "100%", paddingVertical: spacing.xs },
  smallButtonClose: { paddingHorizontal: 10, gap: spacing.xs },
  shrinks: { flexShrink: 1 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: "center",
  },
  chipOnDark: { paddingHorizontal: spacing.lg },
  chipText: { fontSize: 14, fontFamily: voiceFaces.semibold },
  section: { fontSize: 17, fontWeight: "600", marginTop: 16, marginBottom: 8 },
  stack: { gap: spacing.md },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.card,
    padding: spacing.lg,
  },
  // C_loading rows 482-662: a 90 pt card, the bars at 20 and 12 pt (10 and 8 between).
  ghost: { height: 90, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 0 },
  disc: { width: MARK, height: MARK, borderRadius: radius.chip },
  bars: { flex: 1 },
  bar: { height: spacing.md, borderRadius: radius.control },
  barName: { height: 20, width: "66%", marginBottom: 10 },
  barShort: { width: "44%", marginBottom: spacing.sm },
  barLong: { width: "80%" },
  weeks: { fontFamily: voiceFaces.semibold },
  outline: {
    minHeight: layout.buttonHeight,
    borderRadius: radius.button,
    borderWidth: 1,
    paddingHorizontal: layout.gutter,
    alignItems: "center",
    justifyContent: "center",
  },
  outlineWrap: { paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  outlineText: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0.1, textAlign: "center" },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.5 }, // as SmallButton
  // ProgramAssignScreen's foot, so the button stands where the Meals halves have theirs.
  foot: {
    paddingHorizontal: layout.gutter,
    paddingTop: layout.footerTopGap,
    paddingBottom: layout.gutter,
    gap: layout.footerItemGap,
  },
});
