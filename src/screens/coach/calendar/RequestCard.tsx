/**
 * COACH-REQUESTS-M: the card of one booking request on the coach's Calendar tab, and the small parts every section of
 * that page is drawn with (white card, the client's round, the outlined button, the pair of buttons).
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import type { CoachingSession } from '../../../api/schedulingApi';
import { formatSessionSpan } from '../../../calendar/calendarTime';
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { nameOrNull } from '../../../utils/userName';

export const LETTER_CAP = 1.6; // how far the words on a button (PrimaryButton's own) and the letter in the round grow
const PER_LETTER = 9; // pt at 100 percent: none of the words on these pairs is wider than this times its letters

export function SectionHead({ title, first = false }: { title: string; first?: boolean }) {
  const { semanticColors: sc } = useTheme();
  return <Text accessibilityRole="header" style={[typography.h2, !first && cardStyles.nextHead, { color: sc.textPrimary }]}>{title}</Text>;
}

export function WhiteCard({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  return <View style={[cardStyles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]} testID={testID}>{children}</View>;
}

export const NothingThere = ({ children, testID }: { children: string; testID?: string }) => (
  <WhiteCard><Text style={[typography.body, cardStyles.grey]} testID={testID}>{children}</Text></WhiteCard>
);

/** The client's first letter in its round, a person when there is no name; a screen reader skips it. */
export function ClientRound({ session }: { session: CoachingSession }) {
  const { semanticColors: sc } = useTheme();
  const letter = Array.from(nameOrNull(session.client_name) ?? '')[0]?.toUpperCase();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[cardStyles.round, { backgroundColor: sc.surface.sage }]} testID={`coach-who-${session.id}`}>
      {letter ? <Text maxFontSizeMultiplier={LETTER_CAP} style={[cardStyles.semibold, { color: sc.accentText }]}>{letter}</Text>
        : <Ionicons name="person-outline" size={20} color={sc.accentText} />}
    </View>
  );
}

export type ButtonProps = { label: string; accessibilityLabel?: string; onPress: () => void; disabled?: boolean; testID?: string };

export function OutlineButton({ label, accessibilityLabel = label, onPress, disabled = false, testID, style }: ButtonProps & { style?: object }) {
  const { semanticColors: sc } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} testID={testID}
      style={({ pressed }) => [cardStyles.outline, { borderColor: sc.border, opacity: pressed ? 0.6 : 1 }, style]}>
      <Text maxFontSizeMultiplier={LETTER_CAP} style={[typography.bodyMd, cardStyles.outlineWord, { color: disabled ? sc.textOnDisabled : sc.textPrimary }]}>{label}</Text>
    </Pressable>
  );
}

/** Two buttons, equally wide and high; one under the other when the longer word would not fit in half the card. */
export function ButtonPair({ left, right }: { left: ButtonProps; right: ButtonProps }) {
  const scale = Math.min(useWindowDimensions().fontScale, LETTER_CAP);
  const half = [cardStyles.half, { flexBasis: Math.max(left.label.length, right.label.length) * PER_LETTER * scale + 2 * spacing.sm }];
  return (
    <View style={cardStyles.pair}>
      <OutlineButton {...left} style={half} />
      <PrimaryButton {...right} style={half} />
    </View>
  );
}

export const ShowMore = (props: ButtonProps) => <OutlineButton {...props} style={cardStyles.more} />;

type RequestCardProps = { session: CoachingSession; busy: boolean; onAnswer: (session: CoachingSession, confirm: boolean) => void };

/** One request: who asks, what for and when, then Decline and Confirm. */
export function RequestCard({ session, busy, onAnswer }: RequestCardProps) {
  const { semanticColors: sc } = useTheme();
  const large = useWindowDimensions().fontScale > LETTER_CAP; // the words need the whole card then
  return (
    <WhiteCard>
      <View style={[cardStyles.who, large && cardStyles.whoLarge]}>
        <ClientRound session={session} />
        <View style={cardStyles.words}>
          <Text style={[cardStyles.semibold, { color: sc.textPrimary }]}>{session.title}</Text>
          <Text style={[typography.h2, cardStyles.time, { color: sc.textPrimary }]}>{formatSessionSpan(session.start_at, session.end_at).replace(' \u00B7 ', '\u00A0\u00B7\n')}</Text>
          <Text style={[typography.bodySmall, cardStyles.grey]}>{session.client_name ? `Client: ${session.client_name}` : 'Client not named on this request'}</Text>
        </View>
      </View>
      <ButtonPair
        left={{ label: 'Decline', accessibilityLabel: `Decline session ${session.title}`, disabled: busy, onPress: () => onAnswer(session, false) }}
        right={{ label: 'Confirm', accessibilityLabel: `Confirm session ${session.title}`, disabled: busy, onPress: () => onAnswer(session, true) }}
      />
    </WhiteCard>
  );
}

export const cardStyles = StyleSheet.create({
  nextHead: { marginTop: spacing.xl },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.lg, gap: spacing.lg },
  who: { flexDirection: 'row', gap: spacing.md },
  whoLarge: { flexDirection: 'column' },
  round: { width: 40, height: 40, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  words: { flexShrink: 1, gap: 2 },
  semibold: { ...typography.bodyMd, fontFamily: voiceFaces.semibold, fontWeight: '600' },
  time: { fontVariant: ['lining-nums'] },
  grey: { color: palette.graphite },
  outline: { minHeight: layout.buttonHeight, borderWidth: 1, borderRadius: radius.button, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  outlineWord: { textAlign: 'center', lineHeight: 22 }, // PrimaryButton's: the two stay equally high at every text size
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexGrow: 1, paddingHorizontal: spacing.sm },
  more: { minHeight: 48 },
});
