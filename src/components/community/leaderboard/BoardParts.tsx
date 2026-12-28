/**
 * LEADERBOARD-M: what the board of a coach's clients is made of, as the owner's picked drawing has it (COMMX2 page 5;
 * the shared state by its list of words). Three things only: the card of a person who keeps the score private, with a
 * preview of the one row others would see; the person's own place; and one row of the board. The page itself
 * (screens/client) reads, counts and decides; nothing here asks the server for anything.
 */
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import HapticPressable from '../../HapticPressable';
import type { SafetyHoldBinding } from '../SafetyHold';
import { useTheme } from '../../../theme/useTheme';
import { brand, forestPop as fp, neutral, radius } from '../../../theme/tokens';

/** One person on the board; `rank` as the server counts it (the same score, the same place). */
export interface BoardPerson {
  rank: number;
  userId: string;
  displayName: string;
  combinedScore: number;
  isRequester: boolean;
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function placeWords(rank: number): string {
  const teen = rank % 100 >= 11 && rank % 100 <= 13;
  return `${rank}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][rank % 10] ?? 'th')}`;
}

/** The drawing's own two small pictures; Ionicons has three sliders, and a thinner lock. */
function Glyph({ d, color }: { d: string; color: string }): React.ReactElement {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d={d} />
    </Svg>
  );
}
/** The bar's way to Board settings. */
export const SlidersGlyph = (): React.ReactElement => <Glyph d="M4.5 7.4h15M4.5 16.6h15M14.4 5.4v4M9 14.6v4" color={fp.onDeep} />;

/** The bar under a name; empty where the row stands for a score nobody has yet. The words beside it say the number. */
function ScoreBar({ score }: { score?: number }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={[s.track, { backgroundColor: sc.data.trackLight }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {score ? <View style={[s.fill, { width: `${Math.min(100, score)}%` }]} /> : null}
    </View>
  );
}

export function Overline({ children, style }: { children: string; style?: object }): React.ReactElement {
  return <Text accessibilityRole="header" style={[s.overline, style]}>{children}</Text>;
}

/** The quiet way on: forest words in the middle, 44 tall. */
export function BoardLink({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={s.link} testID={testID}>
      <Text style={s.linkText}>{label}</Text>
    </HapticPressable>
  );
}

/** "7 of Sam's clients share a score." Nobody sharing says nothing about how many. `whose`: "Sam's" or "your coach's". */
export const sharingWords = (count: number, whose: string): string =>
  `${count === 0 ? '' : count === 1 ? `1 of ${whose} clients shares a score. ` : `${count} of ${whose} clients share a score. `}` +
  'Share yours to see the board. You can stop any time.';

/** Private: why to share, exactly what others would see, and the one button that agrees. */
export function PrivateCard({ count, whose, name, saving, problem, onShare, onHow }: {
  count: number; whose: string; name: string; saving: boolean; problem: string | null; onShare: () => void; onHow: () => void;
}): React.ReactElement {
  return (
    <>
      <View style={[s.card, s.inner]} testID="leaderboard-opt-in-card">
        <View style={s.tile}><Glyph d="M5.6 10.6h12.8v9.1H5.6zM8.3 10.6V7.9a3.7 3.7 0 0 1 7.4 0v2.7" color={fp.forest} /></View>
        <Text accessibilityRole="header" style={s.heading}>See where you stand</Text>
        <Text style={s.body}>{sharingWords(count, whose)}</Text>
        <Overline style={s.preview}>Others would see</Overline>
        <View style={[s.row, s.own, s.previewRow]} accessible accessibilityLabel={`${name}, score out of 100`} testID="leaderboard-preview-row">
          <View style={s.previewName}>
            <Text style={[s.name, s.strong]}>{name}</Text>
            <ScoreBar />
          </View>
          <Text style={s.small}>score out of 100</Text>
        </View>
        {problem ? (
          <Text style={s.problem} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="leaderboard-save-error">{problem}</Text>
        ) : null}
        <HapticPressable
          intent="medium"
          onPress={onShare}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Share my place"
          accessibilityState={{ disabled: saving, busy: saving }}
          style={s.button}
          testID="leaderboard-opt-in-button"
        >
          {saving ? <ActivityIndicator color={fp.onDeep} /> : <Text style={s.buttonText}>Share my place</Text>}
        </HapticPressable>
        <BoardLink label="How the score works" onPress={onHow} testID="leaderboard-how-link" />
      </View>
      <Text style={s.foot}>Body weight and money are never ranked.</Text>
    </>
  );
}

/** "Score 78 of 100, up 4 since the last update": the server counts again each night, so never "this week". */
export function scoreWords(score: number, change: number | null): string {
  return `Score ${score} of 100${change ? `, ${change > 0 ? 'up' : 'down'} ${Math.abs(change)} since the last update` : ''}`;
}

/** Shared: the person's place among those who share, or that nobody else does yet. The own score stays either way. */
export function PlaceCard({ rank, count, score, change }: { rank: number; count: number; score: number; change: number | null }): React.ReactElement {
  return (
    <View style={[s.card, s.inner]} testID="leaderboard-self-hero">
      <Overline>Your place</Overline>
      {count > 1 ? (
        <View style={s.place} accessible accessibilityLabel={`${placeWords(rank)} of ${count} sharing`}>
          <Text style={s.numeral}>{placeWords(rank)}</Text>
          <Text style={s.body}>{`of ${count} sharing`}</Text>
        </View>
      ) : <NobodyElse />}
      <Text style={s.score}>{scoreWords(score, change)}</Text>
    </View>
  );
}

export function NobodyElse(): React.ReactElement {
  return <Text style={[s.heading, s.under]} testID="leaderboard-empty-opted-in">Nobody else shares yet.</Text>;
}

/** Where a row stands in the card the rows make together: the first and the last one close it. */
export function BoardRow({ person, first, last, hold }: {
  person: BoardPerson; first: boolean; last: boolean;
  /** Asks to block another person: the community's own press and hold, or the row's action for a screen reader. */
  hold?: SafetyHoldBinding;
}): React.ReactElement {
  const own = person.isRequester;
  const label = `Rank ${person.rank}, ${own ? 'you, ' : ''}${person.displayName}, score ${person.combinedScore} of 100`;
  const parts = (
    <>
      <Text style={[s.rank, own ? s.strong : null]}>{person.rank}</Text>
      <View style={s.who}>
        <View style={s.names}>
          <Text style={[s.name, own ? s.strong : null]}>{person.displayName}</Text>
          {own ? <Text style={s.small}>you</Text> : null}
        </View>
        <ScoreBar score={person.combinedScore} />
      </View>
      <Text style={[s.points, own ? s.strong : null]}>{person.combinedScore}</Text>
    </>
  );
  return (
    <View style={[s.card, s.rows, first ? s.firstRow : null, last ? s.lastRow : null]}>
      {own || !hold ? (
        <View style={[s.row, own ? s.own : null]} accessible accessibilityLabel={label}
          testID={own ? 'leaderboard-self-row' : `leaderboard-row-${person.userId}`}>{parts}</View>
      ) : (
        <Pressable style={s.row} accessible accessibilityLabel={label} testID={`leaderboard-row-${person.userId}`}
          {...hold} accessibilityActions={[{ name: 'block', label: `Block ${person.displayName}` }]}
          onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'block') hold.onLongPress(); }}>{parts}</Pressable>
      )}
    </View>
  );
}

/** No coach, so no board: the drawing's card and tile around the page's own calm words. */
export function NoCoachCard(): React.ReactElement {
  return (
    <View style={[s.card, s.inner]} testID="leaderboard-no-coach">
      <View style={s.tile}><Ionicons name="people-outline" size={24} color={fp.forest} /></View>
      <Text style={[s.body, s.under]}>
        The leaderboard ranks clients of the same coach. It opens once a coach adds you to their roster.
      </Text>
    </View>
  );
}

const CARD = 20; // GOAL 12: a card of the community's pages, with a line and no shadow
const s = StyleSheet.create({
  card: { marginHorizontal: 16, backgroundColor: neutral[0], borderWidth: 1, borderRadius: CARD, borderColor: fp.sageLine },
  inner: { padding: 20 },
  tile: { width: 52, height: 52, borderRadius: radius.card, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  heading: { fontFamily: 'CormorantGaramond_500Medium', fontSize: 30, lineHeight: 36, color: fp.ink, marginBottom: 6 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 24, color: fp.n700 },
  under: { marginTop: 4 },
  overline: { fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.1, textTransform: 'uppercase', color: brand[500] },
  preview: { marginTop: 18, marginBottom: 8 },
  previewRow: { flexWrap: 'wrap', paddingHorizontal: 14, marginBottom: 18 },
  // Beside the words "score out of 100" while both fit; with large text on a small phone those words go under the bar.
  previewName: { flexGrow: 1, flexShrink: 1, flexBasis: 130 },
  problem: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 22, color: fp.ink, marginBottom: 16 },
  button: { minHeight: 52, borderRadius: radius.button, backgroundColor: fp.forest, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.onDeep, textAlign: 'center' },
  link: { minHeight: 44, marginTop: 4, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, color: fp.forest, textAlign: 'center' },
  foot: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: fp.n700, marginTop: 14, marginHorizontal: 24 },
  place: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12, marginTop: 4 },
  numeral: { fontFamily: 'CormorantGaramond_500Medium', fontSize: 60, lineHeight: 64, color: fp.ink, fontVariant: ['lining-nums'] },
  score: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.n700, fontVariant: ['tabular-nums'], marginTop: 4 },
  // The rows make one card between them, so a board of any length scrolls as a list.
  rows: { borderTopWidth: 0, borderBottomWidth: 0, borderRadius: 0, paddingHorizontal: 8 },
  firstRow: { borderTopWidth: 1, borderTopLeftRadius: CARD, borderTopRightRadius: CARD, paddingTop: 8 },
  lastRow: { borderBottomWidth: 1, borderBottomLeftRadius: CARD, borderBottomRightRadius: CARD, paddingBottom: 8 },
  row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', columnGap: 12, rowGap: 6, paddingHorizontal: 12, paddingVertical: 11, borderRadius: radius.input },
  own: { backgroundColor: fp.sage },
  rank: { minWidth: 20, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.n700, fontVariant: ['tabular-nums'] },
  who: { flex: 1, minWidth: 0 },
  names: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  name: { flexShrink: 1, fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: fp.ink },
  strong: { fontFamily: 'Inter_600SemiBold', color: fp.ink },
  points: { minWidth: 24, textAlign: 'right', fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: fp.ink, fontVariant: ['tabular-nums'] },
  small: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700 },
  track: { height: 5, borderRadius: radius.chip, overflow: 'hidden', marginTop: 5 },
  fill: { height: 5, borderRadius: radius.chip, backgroundColor: fp.forest },
});
