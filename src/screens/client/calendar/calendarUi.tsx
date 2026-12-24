/**
 * calendarUi — small shared pieces for the S-SCHED client Calendar screens.
 * Plain words, no emoji, no exclamation marks (TGP copy rules).
 */
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import type { CoachingSession, SchedulingSessionStatus } from '../../../api/schedulingApi';
import HapticPressable from '../../../components/HapticPressable';
import { formatDayLabel, formatRange } from '../../../calendar/calendarTime';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, spacing, typography } from '../../../theme/tokens';
import { nameOrNull, YOUR_COACH } from '../../../utils/userName';

/** The coach's chat over the page the client is on: every tab of the client holds it, so Back leads here (BACK-TO-ORIGIN-M). */
export function useOpenMessages(): () => void {
  const nav = useNavigation<NavigationProp<ParamListBase>>();
  return () => nav.navigate('Messages');
}

export function SessionTime({ session }: { session: CoachingSession }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={styles.sessionTime}>
      <Text style={[styles.dateHero, { color: sc.textPrimary }]}>{formatDayLabel(new Date(session.start_at))}</Text>
      <Text style={[styles.timeHero, { color: sc.textPrimary }]} testID="calendar-time-hero">
        {formatRange(session.start_at, session.end_at)}
      </Text>
    </View>
  );
}

/** The coach in a Calendar sentence: the coach list's name, else the session's, else "your coach" (atStart where one begins). */
export const coachWords = (...names: Array<string | null | undefined>): string => names.map((n) => nameOrNull(n)).find(Boolean) ?? YOUR_COACH;

export function sessionLength(s: CoachingSession): string {
  return `${Math.round((Date.parse(s.end_at) - Date.parse(s.start_at)) / 60_000)} minutes.`;
}

export function statusLabel(status: SchedulingSessionStatus): string {
  switch (status) {
    case 'requested':
      return 'Requested, waiting for your coach';
    case 'scheduled':
      return 'Confirmed';
    case 'pending_provider':
      return 'Booked, call link is being prepared';
    case 'declined':
      return 'Not accepted';
    case 'canceled':
      return 'Cancelled';
    case 'completed':
      return 'Completed';
    case 'no_show':
      return 'Missed';
    case 'expired':
      return 'Request closed, your coach did not answer in time';
    default:
      return 'Status unavailable. Refresh Calendar or message your coach.';
  }
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: sc.textMuted }]} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function Card({
  children,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}) {
  const { semanticColors: sc } = useTheme();
  const style = [styles.card, { borderColor: sc.border }];
  if (!onPress) {
    return (
      <View style={style} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    <HapticPressable disableAnimation
      onPress={onPress}
      style={({ pressed }) => [style, pressed ? styles.pressed : null]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      testID={testID}
    >
      {children}
    </HapticPressable>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  busy,
  testID,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
  accessibilityHint?: string;
}) {
  const { semanticColors: sc } = useTheme();
  const off = disabled || busy;
  return (
    <HapticPressable disableAnimation
      onPress={off ? undefined : onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={[styles.primary, { backgroundColor: off ? sc.disabledBg : sc.accent }]}
      testID={testID}
    >
      {busy ? (
        <ActivityIndicator color={sc.textOnAccent} />
      ) : (
        <Text style={[styles.primaryText, { color: off ? sc.textOnDisabled : sc.textOnAccent }]}>
          {label}
        </Text>
      )}
    </HapticPressable>
  );
}

export function SecondaryButton({
  label,
  onPress,
  disabled,
  testID,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  accessibilityHint?: string;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <HapticPressable disableAnimation
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.secondary, { opacity: disabled ? 0.5 : 1 }]}
      testID={testID}
    >
      <Text style={[styles.secondaryText, { color: sc.textPrimary }]}>{label}</Text>
    </HapticPressable>
  );
}

export function Note({ text, testID }: { text: string; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <Text style={[styles.note, { color: sc.textMuted }]} testID={testID} accessibilityLiveRegion="polite">
      {text}
    </Text>
  );
}

export function Body({ children, muted, testID }: { children: React.ReactNode; muted?: boolean; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <Text style={[styles.body, { color: muted ? sc.textMuted : sc.textPrimary }]} testID={testID}>
      {children}
    </Text>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  return (
    <Text style={[styles.title, { color: sc.textPrimary }]} accessibilityRole="header">
      {children}
    </Text>
  );
}

export const calendarStyles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.xl, paddingBottom: spacing['3xl'] },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  gap: { height: spacing.md },
  /** Body-small text for inline support fallbacks (matches Note). */
  noteText: { ...typography.bodySmall },
});

const styles = StyleSheet.create({
  section: { marginTop: spacing['2xl'] },
  sectionTitle: { ...typography.caption, textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing.sm },
  card: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
    paddingVertical: spacing.lg,
  },
  pressed: { opacity: 0.7 },
  primary: {
    minHeight: 48,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  primaryText: { ...typography.bodyMd },
  secondary: {
    minHeight: 48,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  secondaryText: { ...typography.bodyMd },
  note: { ...typography.bodySmall, marginTop: spacing.sm },
  body: { ...typography.body },
  title: { ...typography.h2, marginBottom: spacing.sm },
  sessionTime: { marginVertical: spacing.lg },
  dateHero: { ...typography.h2, fontVariant: ['tabular-nums'] },
  timeHero: { ...typography.h1, fontVariant: ['tabular-nums'], marginTop: spacing.sm },
});
