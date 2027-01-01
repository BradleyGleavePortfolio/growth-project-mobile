/**
 * CHALLENGES-TAB-M (owner 10-17: "lets have Home, Activity, then Challenges as a third tab - that opens up to the UI pages
 * from style B"; #ALM-E202, the goal picture client_7_challenges): the third tab of the client's community, "7 of 12, 14 days
 * left". On top stands the joined one that runs and ends first; with none joined, the one to join. Under it every other one
 * that runs, so that one the coach starts beside it is seen here (LAST-MENDS-7). All of them are behind "All challenges", and
 * beside it the Leaderboard.
 *
 * On top is the week of the challenge's space, once the server says when that space starts and ends; else its name, and
 * "Challenges" for a challenge of the whole community. No lesson and no Classroom here before v1.1.
 */
import React, { useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { CommunityChallenge } from '../../../api/communityChallengesApi';
import { useCommunityCohorts } from '../../../hooks/useCommunity';
import { useChallengeWrites, useMyChallenges, type MyChallenge } from '../../../hooks/useCommunityChallenges';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { useToday } from '../../../hooks/useToday';
import { getLeaderboard } from '../../../services/leaderboardApi';
import type { CommunityNav } from '../../../screens/community/communityNavTypes';
import { forestPop as fp } from '../../../theme/tokens';
import HapticPressable from '../../HapticPressable';
import ChallengeProgressSheet from '../ChallengeProgressSheet';
import { CommunityWait } from '../CommunityStates';
import { ChallengeButton, ChallengeProgress, Glyph, Overline, TITLE, challengeCard, daysLeftWords, firstDayWords, logWords, phaseOf, takesLog, weekWords } from './ChallengeParts';

/** Those the tab may speak of, the best first: what runs, the first to end; else the next to start; else the last that ran. */
function candidates(list: readonly CommunityChallenge[], now: number): CommunityChallenge[] {
  const at = (iso: string | null) => (iso ? Date.parse(iso) : Number.MAX_SAFE_INTEGER);
  const those = (phase: ReturnType<typeof phaseOf>) => list.filter((c) => phaseOf(c, now) === phase);
  const running = those('running').sort((a, b) => at(a.ends_at) - at(b.ends_at));
  if (running.length) return running;
  const soon = those('soon').sort((a, b) => at(a.starts_at) - at(b.starts_at));
  return soon.length ? soon : those('over').sort((a, b) => at(b.ends_at) - at(a.ends_at));
}

/** Whether the client shares the score on the Leaderboard, null when the server does not say: Community Home's own read. */
function useSharesScore(coachId: string | null) {
  return useQuery({
    queryKey: ['community', 'home', 'leaderboard-sharing', coachId],
    enabled: coachId != null,
    staleTime: 60_000,
    meta: { persist: false }, // never an old answer, so nobody who shares reads "Private"
    queryFn: async () => {
      const { viewer } = (await getLeaderboard()) as { viewer?: { is_opted_in?: unknown } }; // an older server sends none
      return typeof viewer?.is_opted_in === 'boolean' ? viewer.is_opted_in : null;
    },
  });
}

function Row({ glyph, name, chip, onPress, testID }: { glyph: 'flag' | 'bars'; name: string; chip?: string; onPress: () => void; testID: string }): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={chip ? `${name}, ${chip}` : name} style={s.row} testID={testID}>
      <Glyph name={glyph} />
      <View style={s.words} testID={`${testID}-words`}>
        <Text style={s.rowName}>{name}</Text>
        {chip ? <View style={s.chip}><Glyph name="lock" size={13} weight={2} /><Text style={s.chipText}>{chip}</Text></View> : null}
      </View>
      <Glyph name="right" size={18} color={fp.brand400} />
    </HapticPressable>
  );
}

/** One challenge: what it is, how far the client is, and the one thing to do with it. */
function Card({ row, id, now, problem, joining, onOpen, onLog, onJoin }: {
  row: MyChallenge;
  /** What its test ids end in: nothing for the one on top. */
  id: string;
  now: number;
  problem: string | null;
  joining: boolean;
  onOpen: () => void;
  onLog: () => void;
  onJoin: () => void;
}): React.ReactElement {
  const { challenge: c, mine } = row;
  const phase = phaseOf(c, now);
  const when = phase === 'over' ? 'Finished' : phase === 'soon' && c.starts_at ? `Starts ${firstDayWords(c.starts_at)}` : c.ends_at ? daysLeftWords(c.ends_at, now) : null;
  const open = mine === null && phase !== 'over';
  return (
    <View style={[challengeCard, s.card, id !== '' && s.next]} testID={`community-challenge-card${id}`}>
      <HapticPressable
        intent="light"
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={['Challenge', c.title, when].filter(Boolean).join(', ')}
        style={s.open}
        testID={`community-challenge-open${id}`}
      >
        <View style={s.top}>
          <Overline style={s.grow}>{when ? `Challenge · ${when}` : 'Challenge'}</Overline>
          <Glyph name="right" size={18} color={fp.n700} weight={2} />
        </View>
        <Text style={s.title}>{c.title}</Text>
      </HapticPressable>
      {mine ? <ChallengeProgress value={mine.progress_value} target={c.target_value} unit={c.unit} /> : null}
      {mine && takesLog(c, now) ? <ChallengeButton plus label={logWords(c.unit)} onPress={onLog} testID={`community-challenge-log${id}`} /> : null}
      {open ? <Text style={s.join}>{`Join to log your ${c.unit ?? 'progress'}. Your progress stays private unless you share it.`}</Text> : null}
      {problem ? <Text style={s.problem} accessibilityRole="alert" accessibilityLiveRegion="polite" testID={`community-challenge-problem${id}`}>{problem}</Text> : null}
      {open ? <ChallengeButton label="Join this challenge" busy={joining} onPress={onJoin} testID={`community-challenge-join${id}`} /> : null}
    </View>
  );
}

export default function ChallengesTab({ challenges, onRead, saved }: {
  challenges: readonly CommunityChallenge[];
  /** Reads the list again; one read when Community Home asks for it at the same moment. */
  onRead: () => Promise<unknown>;
  /** What is said above the page while it shows an earlier answer. */
  saved: string | null;
}): React.ReactElement {
  const navigation = useNavigation<CommunityNav>();
  const now = Date.now();
  useToday(); // drawn again when the day turns
  const writes = useChallengeWrites();
  // A join that was refused is said on the card of its own challenge, which stands there until the list is read again.
  const refused = challenges.find((c) => c.id === writes.problem?.id);
  const best = candidates(challenges, now);
  const { rows, asking, askAgain } = useMyChallenges(refused && !best.includes(refused) ? [refused, ...best] : best);
  const lead = rows.find((r) => r.mine) ?? rows[0];
  const cohorts = useCommunityCohorts();
  const coachId = useCurrentUser()?.coach_id ?? null;
  const sharing = useSharesScore(coachId);
  const [asked, setAsked] = useState<string | null>(null); // the one Join was tapped on
  const [sheet, setSheet] = useState<(MyChallenge & { open: boolean }) | null>(null);
  const [pulled, setPulled] = useState(false);
  const read = () => { writes.forget(); return Promise.all([onRead(), askAgain()]); };
  useRefreshOnOpen(() => { void read(); if (coachId) void sharing.refetch(); });

  const drawn = useRef(false); // a page that stands never goes back to waiting, so it keeps its place
  if (!lead || (!drawn.current && (asking || cohorts.isLoading))) {
    return <View style={s.page}><CommunityWait label="Loading challenges" testID="community-challenges-asking" /></View>;
  }
  drawn.current = true;
  const c = lead.challenge;
  const cards = [lead, ...rows.filter((r) => r !== lead && (r.challenge === refused || phaseOf(r.challenge, now) === 'running'))];
  const space = cohorts.data?.cohorts.find((row) => row.id === c.cohort_id);
  const name = c.cohort_id === null ? null : space?.name ?? c.space?.name ?? null;
  const week = space ? weekWords(space.starts_at, space.ends_at, now) : null;
  return (
    <ScrollView
      contentContainerStyle={s.page}
      refreshControl={<RefreshControl refreshing={pulled} tintColor={fp.forest} onRefresh={() => { setPulled(true); void read().finally(() => setPulled(false)); }} />}
      testID="community-challenges-tab"
    >
      {saved ? <Text style={s.saved} accessibilityLiveRegion="polite" testID="community-challenges-saved">{saved}</Text> : null}
      {week && name ? <Overline style={s.space}>{name}</Overline> : null}
      <Text accessibilityRole="header" style={s.head}>{week ?? name ?? 'Challenges'}</Text>
      {cards.map((row) => {
        const { id } = row.challenge;
        return (
          <Card
            key={id}
            row={row}
            id={row === lead ? '' : `-${id}`}
            now={now}
            problem={row.challenge === refused ? writes.problem?.words ?? null : null}
            joining={writes.joining && asked === id}
            onOpen={() => navigation.navigate('CommunityChallengeDetail', { challengeId: id })}
            onLog={() => setSheet({ ...row, open: true })}
            onJoin={() => { if (!writes.joining) setAsked(id); writes.join(id); }}
          />
        );
      })}
      <View style={[challengeCard, s.rows]}>
        <Row glyph="flag" name="All challenges" onPress={() => navigation.navigate('CommunityChallenges')} testID="community-challenges-all" />
        {coachId ? (
          <>
            <View style={s.rule} />
            <Row glyph="bars" name="Leaderboard" chip={sharing.data === false ? 'Private' : undefined} onPress={() => navigation.navigate('Leaderboard')} testID="community-challenges-leaderboard" />
          </>
        ) : null}
      </View>
      {sheet ? (
        // It keeps the number it was opened with, so its own "Goal reached" stays until the client closes it.
        <ChallengeProgressSheet
          visible={sheet.open}
          challenge={sheet.challenge}
          participation={sheet.mine ?? null}
          onSubmit={(value, correct) => writes.log(sheet.challenge.id, value, correct)}
          onClose={() => setSheet({ ...sheet, open: false })}
          submitting={writes.logging}
          testID="community-challenge-progress"
        />
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { paddingTop: 16, paddingHorizontal: 20, paddingBottom: 24 },
  saved: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: fp.n700, marginBottom: 12 },
  space: { marginBottom: 4 },
  head: { ...TITLE, fontSize: 36, lineHeight: 43, marginBottom: 18 },
  // The drawn 20 and 16 count from the card's edge; its line of 1 stands inside them.
  card: { paddingVertical: 19, paddingHorizontal: 15 },
  next: { marginTop: 16 },
  open: { minHeight: 44 },
  top: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  title: { ...TITLE, fontSize: 24, lineHeight: 30, marginTop: 2 },
  join: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 24, color: fp.n700, marginTop: 8, marginBottom: 6 },
  problem: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 22, color: fp.ink, marginTop: 6 },
  rows: { marginTop: 16, paddingVertical: 3 },
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 15 },
  words: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4 }, // large letters: the chip goes under the name
  rowName: { flexGrow: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  rule: { height: 1, marginLeft: 47, marginRight: 15, backgroundColor: fp.sageLine },
  chip: { minHeight: 26, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, borderRadius: 13, borderWidth: 1, borderColor: fp.sageLine },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 17, color: fp.forest },
});
