/**
 * CHALLENGES-TAB-M, part 2: a challenge on the page "All challenges" in Style B (the board's page "Challenges", owner 10-17).
 * Three groups: the ones the client is in, on deep cards; those open to join; and those that are over. A challenge of which an
 * older server does not say whether the client is in stands among them with its days alone. The page itself, with its paging,
 * is CommunityChallengesScreen.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { MyChallenge } from '../../../hooks/useCommunityChallenges';
import { forestPop as fp, radius } from '../../../theme/tokens';
import { dateText } from '../../../utils/date';
import HapticPressable from '../../HapticPressable';
import { ChallengeProgress, Glyph, Overline, TITLE, amountWords, challengeCard, daysLeftWords, goalWords, lastDayWords, phaseOf, spanWords, toGoWords } from './ChallengeParts';

export type ChallengeCell = MyChallenge & { group: 'in' | 'open' | 'over' | 'unsaid'; first: boolean };
const HEADS = { in: null, open: 'Open to join', over: 'Finished', unsaid: null } as const; // "You are in" is said on the card

const sentence = (parts: readonly (string | null)[]): string => parts.filter(Boolean).join(' · ').replace(/^./, (a) => a.toUpperCase());

/** What runs and ends first, then what starts next; of those that are over the last one first. `told`: the one whose join was
 *  just refused keeps its place, so the reason stands where the finger was, also when it turned out to be over. */
export function inGroups(rows: readonly MyChallenge[], now: number, told?: string): ChallengeCell[] {
  const at = (iso: string | null) => (iso ? Date.parse(iso) : Number.MAX_SAFE_INTEGER);
  const cells = rows.map((r) => {
    const phase = phaseOf(r.challenge, now);
    const group = phase === 'over' && r.challenge.id !== told ? 'over' as const : r.mine ? 'in' as const : r.mine === null ? 'open' as const : 'unsaid' as const;
    const order = phase === 'over' ? -at(r.challenge.ends_at) : phase === 'running' ? at(r.challenge.ends_at) : Number.MAX_SAFE_INTEGER + at(r.challenge.starts_at);
    return { ...r, group, order };
  });
  return (['in', 'unsaid', 'open', 'over'] as const).flatMap((group) =>
    cells.filter((c) => c.group === group).sort((a, b) => a.order - b.order).map((c, i) => ({ ...c, first: i === 0 })));
}

export default function ChallengeRow({ cell: { challenge: c, mine, group, first }, top, now, joining, problem, onOpen, onJoin }: {
  cell: ChallengeCell;
  /** The first row of the page: its heading needs no room above. */
  top: boolean;
  now: number;
  /** A join is on its way: for this challenge, or for another one. */
  joining: 'this' | 'other' | null;
  /** Why the join of this challenge did not go through. */
  problem: string | null;
  onOpen: () => void;
  onJoin: () => void;
}): React.ReactElement {
  const deep = group === 'in';
  const phase = phaseOf(c, now);
  const running = phase === 'running';
  const number = mine ? amountWords(mine.progress_value, c) : null;
  const reached = mine?.completed_at ? `Goal reached ${dateText(Date.parse(mine.completed_at), 'short')}` : null;
  const line = sentence(
    group === 'over' ? [reached ?? spanWords(c, now), number]
      : deep && running ? [reached ?? toGoWords(mine?.progress_value ?? 0, c), c.ends_at ? `ends ${lastDayWords(c.ends_at)}` : null]
        : [spanWords(c, now), goalWords(c)]);
  const spoken = [deep ? 'You are in' : group === 'over' ? 'Finished' : null, c.title, ...(deep && running ? [number, reached, c.ends_at ? daysLeftWords(c.ends_at, now) : null] : [line.replace(' · ', ', ')])];
  return (
    <>
      {first && HEADS[group] ? <Overline header style={[s.head, top ? s.top : null]}>{HEADS[group] ?? ''}</Overline> : null}
      <View role="listitem" style={[s.item, deep ? s.deep : [challengeCard, s.white, group === 'over' ? s.whiteOver : null]]} testID={`community-challenge-listitem-${c.id}`}>
        <HapticPressable intent="light" onPress={onOpen}
          accessibilityRole="button" accessibilityLabel={spoken.filter(Boolean).join(', ')} style={group === 'over' ? s.over : s.open} testID={`community-challenge-card-${c.id}`}>
          {group === 'over' && reached ? <View style={s.tick} testID={`community-challenge-reached-${c.id}`}><Glyph name="check" size={16} color={fp.ink} weight={2} /></View> : null}
          <View style={group === 'over' ? s.grow : null}>
            {deep ? <Overline style={s.muted}>You are in</Overline> : null}
            <Text style={group === 'over' ? s.overTitle : [s.title, deep ? s.onDeep : s.titleWhite]}>{c.title}</Text>
            {deep && running && mine ? <ChallengeProgress deep value={mine.progress_value} target={c.target_value} unit={c.unit} /> : null}
            {line ? <Text style={[s.line, deep ? s.muted : null, deep && running ? s.foot : group === 'over' ? s.overLine : null]}>{line}</Text> : null}
          </View>
        </HapticPressable>
        {group === 'open' ? (
          <>
            {problem ? <Text style={s.problem} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="community-challenge-problem">{problem}</Text> : null}
            {phase === 'over' ? null : (
              <HapticPressable intent="medium" disabled={joining !== null} onPress={onJoin} accessibilityRole="button"
                accessibilityLabel={`Join ${c.title}`} accessibilityState={{ disabled: joining !== null, busy: joining === 'this' }} style={s.join} testID={`community-challenge-join-${c.id}`}>
                <Text style={s.joinText}>Join</Text>
              </HapticPressable>
            )}
          </>
        ) : null}
      </View>
    </>
  );
}

const WORDS = { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 21, color: fp.n700 } as const;
const s = StyleSheet.create({
  // Every number here is measured on the board (COMMX2, "Challenges").
  head: { marginTop: 6, marginBottom: 13, marginLeft: 4 },
  top: { marginTop: 0 },
  item: { marginBottom: 16 },
  deep: { backgroundColor: fp.deep, borderRadius: 20, padding: 20 },
  white: { paddingVertical: 19, paddingHorizontal: 19 }, // and its line of 1
  whiteOver: { paddingHorizontal: 15 },
  open: { minHeight: 44 },
  title: { ...TITLE, fontSize: 24, lineHeight: 30, marginTop: 2 },
  titleWhite: { fontSize: 21, lineHeight: 27, marginTop: 0 },
  onDeep: { color: fp.onDeep },
  muted: { color: fp.onDeepMuted },
  line: { ...WORDS, marginTop: 4 },
  foot: { marginTop: 10 },
  overLine: { marginTop: 0 },
  over: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  overTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.ink },
  tick: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: fp.moss, backgroundColor: fp.leaf, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
  problem: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 22, color: fp.ink, marginTop: 8 },
  join: { alignSelf: 'flex-start', minWidth: 64, minHeight: 48, marginTop: 12, paddingHorizontal: 16, borderRadius: radius.button, borderWidth: 1, borderColor: fp.forest, alignItems: 'center', justifyContent: 'center' },
  joinText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.forest },
});
