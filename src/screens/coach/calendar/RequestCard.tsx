/**
 * COACH-REQUESTS-M: the card of one booking request on the coach's Calendar tab, and the small parts every section of
 * that page is drawn with (white card, the client's round, the outlined button, the pair of buttons).
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import type { CoachingSession } from '../../../api/schedulingApi';
import { colors as palette, gold, layout, radius, spacing, typography, voiceFaces } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { nameOrNull } from '../../../utils/userName';
import { DOT, answerBy, askedLine, closedLine, detailLine, fromLine, whenLine } from './requestWords';

export const LETTER_CAP = 1.6; // how far the words on a button (PrimaryButton's own) and the letter in the round grow
const ROUND = 40;
const PER_LETTER = 9; // pt at 100 percent: none of the words on these pairs is wider than this times its letters

export function SectionHead({ title, first = false }: { title: string; first?: boolean }) {
  const { semanticColors: sc } = useTheme();
  return <Text accessibilityRole="header" style={[typography.h2, !first && cardStyles.nextHead, { color: sc.textPrimary }]}>{title}</Text>;
}

export function WhiteCard({ children, testID, style }: { children: React.ReactNode; testID?: string; style?: object }) {
  const { semanticColors: sc } = useTheme();
  return <View style={[cardStyles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }, style]} testID={testID}>{children}</View>;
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

export type ButtonProps = { label: string; accessibilityLabel?: string; onPress: () => void; disabled?: boolean; testID?: string; /** Of the edge and the word, in place of the button's own. */ tint?: string };

/** `forest`: the way ahead where it is not the filled button (Confirm move); it taps as that one does. */
export function OutlineButton({ label, accessibilityLabel = label, onPress, disabled = false, testID, tint, style, forest = false }: ButtonProps & { style?: object; forest?: boolean }) {
  const { semanticColors: sc } = useTheme();
  const tap = () => { void HapticService.softImpact(); onPress(); };
  const ink = tint ?? (forest ? sc.accentText : sc.textPrimary);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }} disabled={disabled} onPress={forest ? tap : onPress} testID={testID}
      style={({ pressed }) => [cardStyles.outline, { borderColor: (forest || tint) && !disabled ? ink : sc.border, opacity: pressed ? 0.6 : 1 }, style]}>
      <Text maxFontSizeMultiplier={LETTER_CAP} style={[forest || tint ? cardStyles.semibold : typography.bodyMd, cardStyles.outlineWord, { color: disabled ? sc.textOnDisabled : ink }]}>{label}</Text>
    </Pressable>
  );
}

/** Two buttons, equally wide and high; one under the other when the longer word would not fit in half the card. */
export function ButtonPair({ left, right, outlined = false }: { left: ButtonProps; right: ButtonProps; outlined?: boolean }) {
  const scale = Math.min(useWindowDimensions().fontScale, LETTER_CAP);
  const half = [cardStyles.half, { flexBasis: Math.max(left.label.length, right.label.length) * PER_LETTER * scale + 2 * spacing.sm }];
  return (
    <View style={cardStyles.pair}>
      <OutlineButton {...left} style={half} />
      {outlined ? <OutlineButton {...right} forest style={half} /> : <PrimaryButton {...right} style={half} />}
    </View>
  );
}

export const ShowMore = (props: ButtonProps) => <OutlineButton {...props} style={cardStyles.more} />;

type FactsProps = { line: string; letter: number; beside?: number; style: StyleProp<TextStyle>; testID?: string; accessibilityLabel?: string };

/**
 * Facts on one line with a dot between them. Where they have no room (`letter`: pt for each letter of the widest
 * such line at 100 percent; `beside`: what stands next to the line) they stand one under the other and the dots go.
 * A line of one space keeps the room of a line that went; a screen reader passes it by.
 */
export function Facts({ line, letter, beside = 0, style, testID, accessibilityLabel }: FactsProps) {
  const { width, fontScale } = useWindowDimensions();
  const [side, stacked = side.split(DOT).join('\n')] = line.split(STACKED);
  const fits = side.length * letter * fontScale <= width - 2 * layout.gutter - beside;
  return <Text style={style} testID={testID} accessibilityLabel={accessibilityLabel} accessible={line === ' ' ? false : undefined}>{fits ? side : stacked}</Text>;
}
const STACKED = '\u0000'; // behind it a line may bring how it reads one under the other
/** Stands for `line`, what is known of a list, when the list could not be read again. It takes the lines that one took, so no card moves. */
export const notRefreshed = (line: string) => {
  const [, closes] = line.split(DOT);
  return closes ? `${`Not refreshed${DOT}see why below`.padEnd(line.length)}${STACKED}Not refreshed\n${closes}` : 'Not refreshed';
};

type RequestCardProps = {
  session: CoachingSession;
  name: string | null;
  now: number;
  /** The one request that closes first: until when to answer it stands in gold. */
  first: boolean;
  busy: boolean;
  /** The client asks for another time as well: a screen reader hears the day and time on the buttons. */
  twice: boolean;
  onAnswer: (session: CoachingSession, confirm: boolean) => void;
  /** Why the last answer was refused, above the buttons it belongs to. */
  refusal?: React.ReactNode;
  foot?: React.Ref<View>;
};

/** One request: who asks for what, when, since when, until when; then Decline and Confirm. */
export function RequestCard({ session, name, now, first, busy, twice, onAnswer, refusal, foot }: RequestCardProps) {
  const { semanticColors: sc } = useTheme();
  const large = useWindowDimensions().fontScale > LETTER_CAP; // the words need the whole card then
  const beside = 2 * (spacing.lg + StyleSheet.hairlineWidth) + (large ? 0 : ROUND + spacing.md);
  const small = [typography.bodySmall, cardStyles.grey];
  const [when, from, detail, until, closed] = [whenLine(session.start_at, now), fromLine(session, now), detailLine(session, now), answerBy(session, now), closedLine(session, now)];
  const which = `${name ? `${name}'s` : 'this'} request${twice && when ? `, ${when.replace(DOT, ', ')}` : ''}`;
  return (
    <WhiteCard testID={`coach-request-${session.id}`}>
      <View style={[cardStyles.who, large && cardStyles.whoLarge]}>
        <ClientRound session={session} />
        <View style={[cardStyles.words, !large && cardStyles.beside]}>
          <Text style={[typography.body, { color: sc.textPrimary }]}><Text style={cardStyles.semibold}>{name ?? 'A client'}</Text>{` ${askedLine(session)}`}</Text>
          {when ? <Facts line={when} letter={11.3} beside={beside} style={[typography.h2, cardStyles.time, { color: sc.textPrimary }]} /> : null}
          {from ? <Facts line={from} letter={7.6} beside={beside} style={small} /> : null}
          {from ? <Text style={small}>The earlier time is no longer held. Decline ends this session.</Text> : null}
          {detail ? <Facts line={detail} letter={7.3} beside={beside} style={small} /> : null}
          {closed ?? until ? <Text style={[small, first && !closed && cardStyles.first]} testID={`coach-request-until-${session.id}`}>{closed ?? until}</Text> : null}
        </View>
      </View>
      {refusal || !closed ? (
        <View ref={foot} style={cardStyles.foot}>
          {refusal}
          {closed ? null : (
            <ButtonPair
              outlined={from !== null}
              left={{ label: 'Decline', accessibilityLabel: `Decline ${which}`, disabled: busy, onPress: () => onAnswer(session, false) }}
              right={{ label: from ? 'Confirm move' : 'Confirm', accessibilityLabel: `Confirm ${which}`, disabled: busy, onPress: () => onAnswer(session, true) }}
            />
          )}
        </View>
      ) : null}
    </WhiteCard>
  );
}

export const cardStyles = StyleSheet.create({
  nextHead: { marginTop: spacing.xl },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.lg, gap: spacing.lg },
  who: { flexDirection: 'row', gap: spacing.md },
  whoLarge: { flexDirection: 'column' },
  round: { width: ROUND, height: ROUND, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  words: { flexShrink: 1, gap: 2 },
  beside: { flex: 1 }, // all the width beside the round: a line that turns then turns where the words end
  semibold: { ...typography.bodyMd, fontFamily: voiceFaces.semibold, fontWeight: '600' },
  time: { fontVariant: ['lining-nums'] },
  grey: { color: palette.graphite },
  first: { color: gold[800], fontFamily: voiceFaces.semibold, fontWeight: '600' },
  foot: { gap: spacing.md },
  outline: { minHeight: layout.buttonHeight, borderWidth: 1, borderRadius: radius.button, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  outlineWord: { textAlign: 'center', lineHeight: 22 }, // PrimaryButton's: the two stay equally high at every text size
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexGrow: 1, paddingHorizontal: spacing.sm },
  more: { minHeight: 48 },
});
