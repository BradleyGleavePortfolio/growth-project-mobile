/**
 * PrimaryButton (one filled forest button per screen) and TextLink (every
 * other action), DS-PRIMITIVES-133, B16. Prototype 00 and 07: full width,
 * 54 pt, sentence-case Inter 500; rounded radius.button (owner 17:07).
 * Haptics go through HapticService (Settings switch honoured). No springs.
 */
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, layout, radius, typography, withAlpha } from '../../theme/tokens';
import { HapticService } from '../haptics/haptics.service';

export interface PrimaryButtonProps {
  label: string;
  onPress: (e?: GestureResponderEvent) => void;
  disabled?: boolean;
  loading?: boolean; // spinner, presses ignored, label kept for screen readers
  /** On its way, with the label still in sight: screen readers hear it is busy. Pass `disabled` too. */
  busy?: boolean;
  haptic?: boolean; // light impact on press (default true)
  accessibilityHint?: string;
  /** What a screen reader says when it must be fuller than the visible label (default = label). */
  accessibilityLabel?: string;
  /** A long label may take a second line, or as many as the number says, and the button grows (default: one line). */
  wrap?: boolean | number;
  /** A small second line under the label, what the button is about (THIRTY-DAYS: the workout's name). */
  under?: string;
  /** The press hands back what `onPress` returned, as a TouchableOpacity does, so a caller can wait for it (default: nothing). */
  awaitable?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** 'cream': cream fill and forest label, only on a full-forest screen (C7 Style B Welcome).
   *  'outline': the same button with a forest edge and words and no fill, where it is there to press but is not what the
   *  page asks for now. */
  tone?: 'forest' | 'cream' | 'outline';
  /** A button that opens a section: screen readers hear whether it is open. */
  expanded?: boolean;
  /** Still looks and reads disabled, but a press runs this (no haptic) to show what the button waits for. */
  onDisabledPress?: () => void;
  /** A line icon before the label (C4 Style C: Join, Try again); decorative. */
  icon?: React.ComponentProps<typeof Ionicons>['name'];
}

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  busy = loading,
  haptic = true,
  accessibilityHint,
  accessibilityLabel,
  wrap = false,
  under,
  awaitable = false,
  testID,
  style,
  tone = 'forest',
  expanded,
  onDisabledPress,
  icon,
}: PrimaryButtonProps): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const inert = disabled || loading;
  const cream = tone === 'cream' && !disabled;
  const outline = tone === 'outline' && !disabled;
  const labelColor = disabled ? sc.textOnDisabled : outline ? sc.accentText : cream ? sc.surface.forestBand : sc.textOnAccent;
  const waiting = disabled && !loading && onDisabledPress !== undefined;
  const labelled = (text: React.ReactElement) => (icon ? (
    <View style={styles.iconRow}>
      <Ionicons name={icon} size={20} color={labelColor} accessibilityElementsHidden importantForAccessibility="no" />
      {text}
    </View>
  ) : text);
  const handlePress = (e: GestureResponderEvent) => {
    if (waiting) {
      onDisabledPress();
      return;
    }
    if (inert) return;
    if (haptic) void HapticService.softImpact();
    const out = onPress(e);
    return awaitable ? out : undefined;
  };
  return (
    <Pressable
      onPress={handlePress}
      // Pressable's own `disabled` would block the press and overwrite the state read below.
      disabled={waiting ? undefined : inert}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inert, busy, ...(expanded === undefined ? null : { expanded }) }}
      testID={testID}
      style={[wrap || under ? [styles.primary, styles.primaryWrap] : styles.primary, {
        backgroundColor: disabled ? sc.disabledBg : outline ? 'transparent' : cream ? sc.textOnAccent : sc.accent,
        ...(tone === 'outline' ? { borderWidth: 1, borderColor: disabled ? sc.disabledBg : sc.accent } : null),
      }, style]}
    >
      {({ pressed }) => (
        <>
          {pressed && !inert ? <View pointerEvents="none" style={styles.pressedVeil} /> : null}
          {loading ? (
            <ActivityIndicator color={labelColor} testID={testID ? `${testID}-spinner` : undefined} />
          ) : (
            labelled(
              <Text style={[styles.primaryLabel, { color: labelColor, ...(icon ? { flexShrink: 1 } : null) }]} numberOfLines={typeof wrap === 'number' ? wrap : wrap ? 2 : 1} maxFontSizeMultiplier={1.6}>
                {label}
              </Text>,
            )
          )}
          {under && !loading ? <Text style={[typography.bodySmall, { color: labelColor, textAlign: 'center' }]} numberOfLines={2} maxFontSizeMultiplier={1.6}>{under}</Text> : null}
        </>
      )}
    </Pressable>
  );
}

export type TextLinkTone = 'muted' | 'accent' | 'ink' | 'onForest';

export interface TextLinkProps {
  label: string;
  onPress: () => void;
  tone?: TextLinkTone;
  size?: 'body' | 'small';
  underline?: boolean;
  align?: 'center' | 'start' | 'end';
  role?: 'button' | 'link'; // "link" when it opens a web page
  hitSlop?: PressableProps['hitSlop']; // how far past itself it takes the finger (default: 8 pt on every side)
  labelStyle?: StyleProp<TextStyle>; // e.g. centred when a long label takes a second line
  disabled?: boolean;
  loading?: boolean; // spinner, presses ignored, label kept for screen readers
  accessibilityHint?: string;
  accessibilityLabel?: string; // the label by default; start with its words where more is said
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const ALIGN = { center: 'center', start: 'flex-start', end: 'flex-end' } as const;

/** The quiet secondary action: text only, 44 pt target, no fill. */
export function TextLink({
  label,
  onPress,
  tone = 'muted',
  size = 'body',
  underline = true,
  align = 'center',
  role = 'button',
  disabled = false,
  loading = false,
  accessibilityHint,
  accessibilityLabel = label,
  hitSlop = 8,
  testID,
  style,
  labelStyle,
}: TextLinkProps): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const color = tone === 'accent' ? sc.accentText : tone === 'ink' ? sc.textPrimary : tone === 'onForest' ? sc.textOnAccent : sc.textMuted;
  if (loading) {
    return (
      <Pressable
        disabled
        accessibilityRole={role}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: true, busy: true }}
        testID={testID}
        style={[styles.link, { alignSelf: ALIGN[align] }, style]}
      >
        <ActivityIndicator color={color} testID={testID ? `${testID}-spinner` : undefined} />
      </Pressable>
    );
  }
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      hitSlop={hitSlop}
      testID={testID}
      style={({ pressed }) => [styles.link, { alignSelf: ALIGN[align] }, pressed && !disabled && styles.linkPressed, style]}
    >
      <Text
        style={[
          size === 'small' ? styles.linkSmall : styles.linkBody,
          { color: disabled ? sc.textOnDisabled : color },
          underline && styles.underline,
          ...(labelStyle ? [labelStyle] : []),
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Inline secondary action (e.g. Try again): forest text, no underline, left aligned. */
export function QuietTextButton(props: Omit<TextLinkProps, 'tone'> & { tone?: TextLinkTone }): React.ReactElement {
  return <TextLink tone="accent" underline={false} align="start" {...props} />;
}

const styles = StyleSheet.create({
  primary: {
    alignSelf: 'stretch',
    minHeight: layout.buttonHeight,
    borderRadius: radius.button,
    paddingHorizontal: layout.gutter,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  primaryWrap: { paddingVertical: 12 },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: '100%', flexShrink: 1 },
  pressedVeil: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: withAlpha(colors.ink, 0.16) },
  primaryLabel: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0.1, textAlign: 'center' },
  link: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 4 },
  linkPressed: { opacity: 0.6 },
  linkBody: { ...typography.body, lineHeight: 22 },
  linkSmall: { ...typography.bodySmall, letterSpacing: 0.3 },
  underline: { textDecorationLine: 'underline' },
});
