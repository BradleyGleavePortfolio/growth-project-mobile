/**
 * CoachChallengesTab (CHALLENGE-DOOR; "coach starts challenge - style B", #ALM-E205, page B5): the coach Home's third tab,
 * there while the community has a challenge. Running: the newest large, "18 of 24 joined", the others small; one that has not
 * begun says when it starts. Finished: a row each, the last to end first. The plus starts another. The Home reads the list
 * (useCoachChallengeList). What the server did not count is not drawn, and a nought is never said of who reached the goal.
 */
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { CoachChallenge } from '../../api/coachChallengesApi';
import HapticPressable from '../../components/HapticPressable';
import { challengeCard, ChallengeProgress, Glyph, lastDayWords, Overline, phaseOf, TITLE, whenWords } from '../../components/community/challenges/ChallengeParts';
import CoachGlyph from '../../components/community/coach/CoachGlyph';
import { useToday } from '../../hooks/useToday';
import { forestPop as fp } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';

/** "18 of 24 joined"; null while the server does not count. */
export const joinedWords = (c: CoachChallenge): string | null =>
  (c.joined_count === undefined || c.can_join_count === undefined ? null : `${c.joined_count} of ${c.can_join_count} joined`);
/** "3 reached the goal"; null for nobody, and while the server does not count. */
export const reachedWords = (c: CoachChallenge): string | null => (c.finished_count ? `${c.finished_count} reached the goal` : null);

export default function CoachChallengesTab({ challenges, refreshing, onRefresh }: { challenges: readonly CoachChallenge[]; refreshing: boolean; onRefresh: () => void }): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const now = Date.now();
  useToday(); // drawn again when the day turns
  const ended = (c: CoachChallenge) => Date.parse(c.ends_at ?? c.updated_at);
  const over = challenges.filter((c) => phaseOf(c, now) === 'over').sort((a, b) => ended(b) - ended(a));
  const running = challenges.filter((c) => phaseOf(c, now) !== 'over');
  const start = () => navigation.navigate('CoachChallengeEdit');
  const open = (c: CoachChallenge) => navigation.navigate('CoachChallenge', { challengeId: c.id });
  const card = (c: CoachChallenge, first: boolean) => {
    const when = whenWords(c, now);
    const joined = joinedWords(c);
    const reached = first ? reachedWords(c) : null;
    return (
      <HapticPressable key={c.id} intent="light" onPress={() => open(c)} accessibilityRole="button" accessibilityLabel={[c.title, c.space?.name, when, joined, reached].filter(Boolean).join(', ')}
        style={[challengeCard, s.card, first ? null : s.small]} testID={`coach-challenge-${c.id}`}>
        <View style={s.top}>
          <Overline style={s.grow}>{[c.space?.name, when].filter(Boolean).join(' · ') || 'Challenge'}</Overline>
          <Glyph name="right" size={18} color={fp.n700} weight={2} />
        </View>
        {first ? (
          <>
            <Text style={s.title}>{c.title}</Text>
            {joined ? <ChallengeProgress people value={c.joined_count ?? 0} target={c.can_join_count ?? null} unit="joined" /> : null}
            {reached ? <Text style={s.reached}>{reached}</Text> : null}
          </>
        ) : (
          <View style={s.beside}>
            <Text style={[s.title, s.shrink]}>{c.title}</Text>
            {joined ? <Text style={s.quiet}>{joined}</Text> : null}
          </View>
        )}
      </HapticPressable>
    );
  };
  return (
    <ScrollView contentContainerStyle={s.page} testID="coach-challenges" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={fp.forest} />}>
      {running.length ? (
        <>
          <View style={s.line}>
            <Overline header style={s.grow}>Running</Overline>
            <HapticPressable intent="light" onPress={start} accessibilityRole="button" accessibilityLabel="Start a challenge" style={s.plus} testID="coach-challenges-start">
              <CoachGlyph name="plus" size={22} weight={1.9} color={fp.forest} />
            </HapticPressable>
          </View>
          {running.map((c, i) => card(c, i === 0))}
        </>
      ) : (
        <HapticPressable intent="light" onPress={start} accessibilityRole="button" accessibilityLabel="Start a challenge" style={[challengeCard, s.row, s.alone]} testID="coach-challenges-start">
          <CoachGlyph name="plus" color={fp.forest} />
          <Text style={s.name}>Start a challenge</Text>
          <Glyph name="right" size={18} color={fp.brand400} />
        </HapticPressable>
      )}
      {over.length ? (
        <>
          <Overline header style={s.finished}>Finished</Overline>
          <View style={[challengeCard, s.rows]}>
            {over.map((c, i) => {
              const last = c.ends_at ? lastDayWords(c.ends_at) : '';
              return (
                <React.Fragment key={c.id}>
                  {i ? <View style={s.rule} /> : null}
                  <HapticPressable intent="light" onPress={() => open(c)} accessibilityRole="button" accessibilityLabel={[c.title, 'Finished', last].filter(Boolean).join(', ')} style={s.row} testID={`coach-challenge-${c.id}`}>
                    <Glyph name="check" />
                    <Text style={s.name}>{c.title}</Text>
                    <Text style={s.quiet}>{last}</Text>
                    <Glyph name="right" size={18} color={fp.brand400} />
                  </HapticPressable>
                </React.Fragment>
              );
            })}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingBottom: 24 },
  line: { minHeight: 46, marginTop: 4, flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  plus: { width: 44, height: 44, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  // The drawn 16 and 18 count from the card's edge; its line of 1 stands inside them.
  card: { paddingVertical: 17, paddingHorizontal: 15 },
  small: { marginTop: 12, paddingVertical: 15 },
  top: { flexDirection: 'row', alignItems: 'center' },
  title: { ...TITLE, fontSize: 24, lineHeight: 30, marginTop: 2 },
  shrink: { flexShrink: 1, marginTop: 0 },
  beside: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, rowGap: 2 },
  quiet: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700, fontVariant: ['tabular-nums'] },
  reached: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: fp.n700, marginTop: 10 },
  alone: { marginTop: 16 },
  finished: { marginTop: 24, marginBottom: 12 },
  rows: { paddingVertical: 3 },
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 15 },
  name: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  rule: { height: 1, marginLeft: 47, marginRight: 15, backgroundColor: fp.sageLine },
});
