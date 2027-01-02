/**
 * CoachChallengeScreen (CHALLENGE-DOOR; "coach starts challenge - style B", #ALM-E205, pages B6 and B8): one challenge as its
 * coach sees it: how many joined and reached the goal, Change, End, the board of those who agreed to be shown, and the way
 * into its chat. A started challenge opens here; the Challenges tab leads here too.
 *
 * End asks first: over today, and everyone keeps their result. "Started by mistake? Remove it" asks once more, for it is gone
 * for everyone; one that has not begun can only be removed. A finished one has neither Change nor End. The board is drawn
 * while the coach has it on and the server lets the coach read it, and leaves out the people the coach blocks. What an older
 * server does not count is not drawn, and never a nought.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import MonogramBadge from '../../components/community/coach/MonogramBadge';
import { challengeFailure, type CoachChallenge } from '../../api/coachChallengesApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import { memberName } from '../../api/memberName';
import HapticPressable from '../../components/HapticPressable';
import CommunityPage from '../../components/community/CommunityPage';
import { CommunityDidNotLoad, CommunityWait } from '../../components/community/CommunityStates';
import { withoutBlocked } from '../../components/community/challenges/ChallengeBoard';
import { amountWords, challengeCard, ChallengeButton, ChallengeProgress, Glyph, Overline, phaseOf, spanWords, TITLE, whenWords } from '../../components/community/challenges/ChallengeParts';
import CoachGlyph from '../../components/community/coach/CoachGlyph';
import { featureFlags } from '../../config/featureFlags';
import { useCoachChallenge, useCoachChallengeBoard, useEndChallenge } from '../../hooks/useCoachChallenges';
import { useNextWindow } from '../../hooks/useNextWindow';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import { useToday } from '../../hooks/useToday';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { colors, forestPop as fp, neutral, radius, voiceShades } from '../../theme/tokens';
import { HapticService } from '../../ui/haptics/haptics.service';
import { joinedWords, reachedWords } from './CoachChallengesTab';
import type { CoachCommunityNav, CoachCommunityRoute } from './coachCommunityNavTypes';

/** So many of the board stand there at first. */
const FIRST = 3;

export default function CoachChallengeScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const id = useRoute<CoachCommunityRoute<'CoachChallenge'>>().params.challengeId;
  const read = useCoachChallenge(id);
  const writes = useEndChallenge(id);
  const ask = useNextWindow<'end' | 'remove'>();
  const [pulled, setPulled] = useState(false);
  useToday(); // drawn again when the day turns
  const challenge = read.data;
  const board = useCoachChallengeBoard(id, challenge?.leaderboard_enabled === true);
  useRefreshOnOpen(() => { void read.refetch(); if (challenge?.leaderboard_enabled) void board.refetch(); });

  const failure = useMemo(() => (read.isError ? describeCommunityFailure(read.error, 'load_challenge') : null), [read.isError, read.error]);
  const page = (body: React.ReactNode, subtitle?: string) => (
    <CommunityPage title="Challenge" subtitle={subtitle} trailing={<View />} headerTestID="coach-challenge-header" testID="coach-challenge">{body}</CommunityPage>
  );
  // One that is gone says so, also when the phone still has it; not while this page itself leaves after Remove.
  if (failure && (!challenge || (failure.status === 404 && !writes.remove.isSuccess))) {
    return page(<CommunityDidNotLoad title={failure.title} words={failure.message} busy={read.isFetching} onRetry={() => void read.refetch()} testID="coach-challenge-error" retryTestID="coach-challenge-retry" />);
  }
  if (!challenge) return page(<View style={s.wait}><CommunityWait label="Loading the challenge" testID="coach-challenge-loading" /></View>);

  const now = Date.now();
  const phase = phaseOf(challenge, now);
  const joined = joinedWords(challenge);
  const foot = [reachedWords(challenge), whenWords(challenge, now)].filter(Boolean).join(' · ');
  const cohortId = challenge.cohort_id;
  const refresh = async () => {
    setPulled(true);
    await Promise.all([read.refetch(), challenge.leaderboard_enabled ? board.refetch() : null]);
    setPulled(false);
  };
  return page(
    <>
      <ScrollView contentContainerStyle={s.page} testID="coach-challenge-page" refreshControl={<RefreshControl refreshing={pulled} onRefresh={() => void refresh()} tintColor={fp.forest} />}>
        <View style={s.deep} accessible accessibilityRole="header" accessibilityLabel={[challenge.title, joined, foot].filter(Boolean).join(', ')} testID="coach-challenge-card">
          <Text style={s.title}>{challenge.title}</Text>
          {joined ? <ChallengeProgress deep people numberSize={68} value={challenge.joined_count ?? 0} target={challenge.can_join_count ?? null} unit="joined" /> : null}
          {foot ? <Text style={s.foot}>{foot}</Text> : null}
        </View>
        {phase === 'over' ? null : (
          <View style={s.two}>
            <Outline label="Change" onPress={() => navigation.navigate('CoachChallengeEdit', { challengeId: id })} testID="coach-challenge-change" />
            <Outline label={phase === 'soon' ? 'Remove' : 'End'} onPress={() => ask.open(phase === 'soon' ? 'remove' : 'end')} testID="coach-challenge-end" />
          </View>
        )}
        {challenge.leaderboard_enabled ? <Board challenge={challenge} board={board} /> : null}
        {cohortId && featureFlags.communitySpaceChat ? (
          <View style={[challengeCard, s.rows]}>
            <HapticPressable intent="light" onPress={() => navigation.navigate('CommunitySpaceChat', { cohortId })} accessibilityRole="button" accessibilityLabel="Open the chat" style={s.row} testID="coach-challenge-chat">
              <CoachGlyph name="hash" color={fp.forest} />
              <Text style={s.name}>Open the chat</Text>
              <Glyph name="right" size={18} color={fp.brand400} />
            </HapticPressable>
          </View>
        ) : null}
      </ScrollView>
      <EndSheet key={ask.opening} sheet={ask} name={challenge.title} writes={writes} onRemoved={() => navigation.goBack()} />
    </>,
    spanWords(challenge, now) ?? undefined,
  );
}

function Outline({ label, onPress, busy = false, testID }: { label: string; onPress: () => void; busy?: boolean; testID: string }): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: busy }}
      containerStyle={s.half} style={s.outline} testID={testID}>
      <Text style={s.outlineText}>{label}</Text>
    </HapticPressable>
  );
}

function Board({ challenge, board }: { challenge: CoachChallenge; board: ReturnType<typeof useCoachChallengeBoard> }): React.ReactElement | null {
  const blocked = useBlockedUsersStore((st) => st.blocked);
  const [full, setFull] = useState(false);
  const { data, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = board;
  // "Show all" is all of them, a page after the other.
  useEffect(() => {
    if (full && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [full, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);
  if (data && !data.pages[0].available) return null;
  const all = withoutBlocked(data?.pages.flatMap((p) => p.rows) ?? [], new Set(blocked.map((b) => b.id)));
  const count = hasNextPage ? Math.max(all.length, data?.pages[0].sharing_count ?? 0) : all.length;
  return (
    <View style={[challengeCard, s.board]} testID="coach-challenge-board">
      <Overline header style={s.boardHead}>Leaderboard</Overline>
      {(full ? all : all.slice(0, FIRST)).map((p) => {
        const name = memberName(p.name);
        const amount = amountWords(p.progress_value, { target_value: challenge.target_value, unit: null });
        return (
          <View key={p.user_id} style={s.person} accessible accessibilityLabel={`${name}, ${amount}`}>
            <MonogramBadge avatarUrl={p.avatar_url} name={name} tile={s.tile}><View style={s.tile}><Text style={s.letter} maxFontSizeMultiplier={1.3}>{name.trim().charAt(0).toUpperCase()}</Text></View></MonogramBadge>
            <Text style={s.who}>{name}</Text>
            <Text style={s.amount}>{amount}</Text>
          </View>
        );
      })}
      {board.isLoading ? <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading the leaderboard" style={s.still} /> : null}
      {data && !all.length ? <Text style={s.quiet}>Nobody shares their progress yet.</Text> : null}
      {!data && board.isError ? <Text style={s.quiet}>The leaderboard did not load just now.</Text> : null}
      {(!data && board.isError) || (full && isFetchNextPageError) ? (
        <Link label="Try again" onPress={() => void (data ? fetchNextPage() : board.refetch())} testID="coach-challenge-board-retry" />
      ) : !full && all.length > FIRST ? <Link label={`Show all ${count}`} onPress={() => setFull(true)} testID="coach-challenge-board-all" /> : <View style={s.end} />}
    </View>
  );
}

function Link({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={s.link} testID={testID}>
      <Text style={s.linkText}>{label}</Text>
    </HapticPressable>
  );
}

/** B8. Two questions in one window: End, and behind its last line Remove. It stays until the server has answered. */
function EndSheet({ sheet, name, writes, onRemoved }: {
  sheet: ReturnType<typeof useNextWindow<'end' | 'remove'>>; name: string; writes: ReturnType<typeof useEndChallenge>; onRemoved: () => void;
}): React.ReactElement {
  const insets = useSafeAreaInsets();
  const [asks, setAsks] = useState(sheet.of ?? 'end');
  const [failed, setFailed] = useState<string | null>(null);
  const busy = writes.end.isPending || writes.remove.isPending;
  const close = () => { if (!busy) sheet.close(); };
  const go = () => {
    if (busy) return;
    setFailed(null);
    const ends = asks === 'end';
    (ends ? writes.end : writes.remove).mutate(undefined, {
      onSuccess: () => { void HapticService.success(); sheet.close(ends ? undefined : onRemoved); },
      onError: (err: unknown) => { void HapticService.error(); setFailed(challengeFailure(err, asks)); },
    });
  };
  return (
    <Modal visible={sheet.visible} onDismiss={sheet.onGone} transparent animationType="slide" statusBarTranslucent onRequestClose={close} testID="coach-challenge-end-window">
      <View style={s.room}>
        <Pressable style={[StyleSheet.absoluteFill, s.scrim]} onPress={close} accessibilityRole="button" accessibilityLabel="Close" testID="coach-challenge-end-scrim" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal onAccessibilityEscape={close} testID="coach-challenge-end-sheet">
          <View style={s.grab} />
          <ScrollView style={s.scroll} alwaysBounceVertical={false} testID="coach-challenge-end-scroll">
            <Text style={s.question} accessibilityRole="header">{asks === 'end' ? 'End this challenge?' : 'Remove this challenge?'}</Text>
            <Text style={s.words}>{asks === 'end' ? `${name} closes today. Everyone keeps their result.` : 'It disappears for everyone.'}</Text>
            {failed ? <Text style={s.failed} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="coach-challenge-end-failed">{failed}</Text> : null}
            <ChallengeButton label={asks === 'end' ? 'End challenge' : 'Remove'} busy={busy} onPress={go} testID="coach-challenge-end-yes" />
            <View style={s.keep}><Outline label={asks === 'end' ? 'Keep it going' : 'Cancel'} busy={busy} onPress={close} testID="coach-challenge-end-no" /></View>
            {asks === 'end' ? (
              <HapticPressable intent="light" onPress={() => { setFailed(null); setAsks('remove'); }} disabled={busy} accessibilityRole="button" accessibilityLabel="Started by mistake? Remove it" style={s.mistake} testID="coach-challenge-remove">
                <Text style={s.mistakeText}>Started by mistake? Remove it</Text>
              </HapticPressable>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wait: { padding: 16 },
  page: { padding: 16, paddingBottom: 24 },
  deep: { paddingVertical: 20, paddingHorizontal: 20, borderRadius: 20, backgroundColor: fp.deep },
  title: { ...TITLE, fontSize: 26, lineHeight: 32, color: fp.onDeep },
  foot: { fontFamily: 'Inter_400Regular', fontSize: 14.5, lineHeight: 20, color: fp.onDeepMuted, marginTop: 12 },
  two: { flexDirection: 'row', gap: 8, marginTop: 12 },
  half: { flex: 1 },
  outline: { minHeight: 52, borderRadius: radius.button, borderWidth: 1, borderColor: fp.forest, backgroundColor: neutral[0], alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 12 },
  outlineText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.forest, textAlign: 'center' },
  board: { marginTop: 16, paddingTop: 13, paddingBottom: 7, paddingHorizontal: 15 },
  boardHead: { marginBottom: 4 },
  person: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  tile: { width: 36, height: 36, borderRadius: 10, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, color: fp.forest },
  who: { flex: 1, minWidth: 0, fontFamily: 'Inter_400Regular', fontSize: 15.5, lineHeight: 21, color: fp.ink },
  amount: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700, fontVariant: ['tabular-nums'] },
  quiet: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.n700, marginTop: 4 },
  still: { height: 36, marginVertical: 6, borderRadius: 10, backgroundColor: fp.sage },
  link: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  linkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, color: fp.forest },
  end: { height: 7 },
  rows: { marginTop: 12, paddingVertical: 3 },
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 15 },
  name: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  room: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: voiceShades.scrim },
  sheet: { maxHeight: '90%', paddingTop: 8, paddingHorizontal: 20, backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  scroll: { flexGrow: 0 },
  grab: { width: 36, height: 5, borderRadius: 3, marginBottom: 14, alignSelf: 'center', backgroundColor: fp.sageLine },
  question: { ...TITLE, fontSize: 30, lineHeight: 36 },
  words: { fontFamily: 'Inter_400Regular', fontSize: 15.5, lineHeight: 23, color: colors.charcoal, marginTop: 8, marginBottom: 8 },
  failed: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: fp.error },
  keep: { flexDirection: 'row', marginTop: 10 },
  mistake: { minHeight: 44, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  mistakeText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, color: fp.n700, textAlign: 'center' },
});
