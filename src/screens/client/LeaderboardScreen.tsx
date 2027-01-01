/**
 * LeaderboardScreen: the board of one coach's clients who chose to share a score (LEADERBOARD-M, the owner's picked
 * drawing, #DYN-E103). A client reads why to share and what others would see, agrees with one button, and then sees
 * the own place, the one above and the one below.
 *
 * - Private until the person agrees: `viewer.is_opted_in` alone decides, never the list. While private the page names
 *   nobody else and keeps the person's own score to itself (the server sends it).
 * - Never weight, body fat or money: the score is the server's number from 0 to 100, over the last 30 days.
 * - A blocked person leaves the board, its count and its places at once, on an older server too (KT-2). So the board
 *   waits for the list of blocked people before it draws anybody.
 * - The name others see is changed on the settings page behind the sliders, not here.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import CommunityPage from '../../components/community/CommunityPage';
import { CommunityDidNotLoad, CommunityWait } from '../../components/community/CommunityStates';
import { useSafetyHolds } from '../../components/community/SafetyHold';
import SafetyMenu from '../../components/community/SafetyMenu';
import {
  BoardLink, BoardRow, NobodyElse, NoCoachCard, Overline, PlaceCard, PrivateCard, SlidersGlyph,
} from '../../components/community/leaderboard/BoardParts';
import { useBlockedUsersHydration } from '../../hooks/useBlockedUsersHydration';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { useCurrentUser, type CurrentUser } from '../../hooks/useCurrentUser';
import { contentRejectedMessage } from '../../api/communitySafetyApi';
import { memberName } from '../../api/memberName';
import { readUserCacheSync } from '../../lib/userCache';
import api from '../../services/api';
import {
  getLeaderboard, setLeaderboardOptIn, type LeaderboardEntry, type LeaderboardResponse,
} from '../../services/leaderboardApi';
import { queryClient } from '../../services/queryClient';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { forestPop as fp } from '../../theme/tokens';
import { useScreenInsets } from '../../ui';
import { firstNameOrNull, YOUR_COACH } from '../../utils/userName';

/** The coach as Community Home names them: the same saved read, and no name once the coaching chat is closed. */
function useCoachWords(coachId: string): string {
  const chat = useCoachChatClosed(coachId);
  const name = useQuery({
    queryKey: ['community', 'home', 'coach-name', coachId],
    staleTime: 300_000,
    queryFn: async () => (await api.get<{ name?: unknown }>('/v1/clients/me/coach')).data?.name ?? null,
  }, queryClient);
  const first = typeof name.data === 'string' ? firstNameOrNull(name.data) : null;
  return chat.known && !chat.closed && first ? first : YOUR_COACH;
}

/** The name the server gives a person who chose none: the first word and the last word's first letter ("Jordan B."). */
function nameOthersSee(user: CurrentUser): string {
  const words = (user.name || [user.firstName, user.lastName].filter(Boolean).join(' ')).trim().split(/\s+/);
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
  return memberName(last ? `${words[0]} ${last}.` : words[0]);
}

/** The board without the people this person blocked: a place counts only those who are still on it. */
function withoutBlocked(entries: LeaderboardEntry[], isBlocked: (id: string) => boolean): LeaderboardEntry[] {
  const gone = entries.filter((e) => isBlocked(e.userId));
  if (!gone.length) return entries;
  return entries.filter((e) => !gone.includes(e))
    .map((e) => ({ ...e, rank: e.rank - gone.filter((g) => g.combinedScore > e.combinedScore).length }));
}

/** The one above, the person and the one below; at either end the two nearest. */
function besideOwn(board: LeaderboardEntry[]): LeaderboardEntry[] {
  const at = board.findIndex((e) => e.isRequester);
  const from = Math.min(Math.max(at - 1, 0), Math.max(board.length - 3, 0));
  return board.slice(from, from + 3);
}

export default function LeaderboardScreen(): React.ReactElement {
  const user = useCurrentUser();
  // The saved copy, so a client with a coach never sees the page of a client without one first.
  const client = user ?? readUserCacheSync();
  if (!client?.coach_id) {
    return (
      <CommunityPage title="Leaderboard" headerTestID="leaderboard" testID="leaderboard-screen">
        <View style={s.top}><NoCoachCard /></View>
      </CommunityPage>
    );
  }
  return <Board key={`${client.id} ${client.coach_id}`} client={client} coachId={client.coach_id} />;
}

function Board({ client, coachId }: { client: CurrentUser; coachId: string }): React.ReactElement {
  const navigation = useContext(NavigationContext);
  const insets = useScreenInsets();
  const coach = useCoachWords(coachId);
  const blockList = useBlockedUsersHydration(client.id);
  const blocked = useBlockedUsersStore((st) => st.blocked);

  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [full, setFull] = useState(false);

  const asked = useRef(0);
  const inSettings = useRef(false);
  /** One read of the board; the newest ends the wait. Undefined: it was asked again since, or Board settings is open and the way
   * back asks again. */
  const read = useCallback(async () => {
    asked.current += 1;
    const mine = asked.current;
    const answer = await getLeaderboard().catch(() => null);
    if (mine !== asked.current || inSettings.current) return undefined;
    setLoading(false);
    if (answer) { setData(answer); setFailed(false); }
    if (answer && !answer.viewer.is_opted_in) setFull(false); // who shares again starts with the two beside them
    return answer;
  }, []);
  const load = useCallback(async (silent = false) => {
    setFailed(false);
    setProblem(null);
    if (!silent) setLoading(true);
    if (await read() === null) setFailed(true);
  }, [read]);
  useEffect(() => {
    void load();
    return () => { asked.current += 1; };
  }, [load]);

  // Back from the settings page (shared, stopped, another name) shows the new state. The board that stood here may be the
  // one the person has just left, and the private card may offer to share what is shared by now, so it goes: once that page
  // covers it (a swipe back uncovers what lies under it), or at the latest on the way back. The three still rows wait for
  // the answer. A change of tab stays silent.
  const away = useRef(false);
  const toSettings = (...at: Array<{ at: 'what-counts' }>) => {
    inSettings.current = true;
    navigation?.navigate('LeaderboardSettings', ...at);
  };
  useEffect(() => {
    if (!navigation) return undefined;
    const dropOld = () => {
      if (!inSettings.current) return;
      setData(null);
      setLoading(true);
      setFull(false);
    };
    const offs = [
      navigation.addListener('blur', () => { away.current = true; }),
      navigation.addListener('transitionEnd' as 'blur', dropOld), // the native stack's own word
      navigation.addListener('focus', () => {
        if (!away.current) return;
        dropOld();
        away.current = false;
        inSettings.current = false;
        void load(true);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [navigation, load]);

  const refresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  const share = async () => {
    setSaving(true);
    setProblem(null);
    try {
      await setLeaderboardOptIn({ enabled: true });
      await load(true);
    } catch (err) {
      // A name the server's word check refuses: its own reason, not "try again".
      const refused = contentRejectedMessage(err);
      setProblem(refused ?? 'Could not save your preference. Try again.');
      // Any other failure may be a lost answer to a save the server took: one more silent look. Shared takes the card away
      // with its words; private, or no answer, leaves them.
      if (!refused) void read();
    } finally {
      setSaving(false);
    }
  };

  // Block, asked by the community's own hold and in its own words. A name is no kind of report the server takes.
  const holds = useSafetyHolds();

  const whose = `${coach}'s`;
  const settings = (
    <Pressable onPress={() => toSettings()} accessibilityRole="button" accessibilityLabel="Board settings"
      style={({ pressed }) => [s.sliders, pressed && s.pressed]} testID="leaderboard-settings-link">
      <SlidersGlyph />
    </Pressable>
  );
  const page = (body: React.ReactNode) => (
    <CommunityPage title="Leaderboard" subtitle={`${coach === YOUR_COACH ? 'Your coach\'s' : whose} clients, last 30 days`} trailing={settings}
      headerTestID="leaderboard" testID="leaderboard-screen">
      {body}
    </CommunityPage>
  );

  const board = useMemo(
    () => withoutBlocked(data?.entries ?? [], (id) => blocked.some((b) => b.id === id)),
    [data, blocked],
  );

  if (failed || (!loading && !data)) {
    return page(<CommunityDidNotLoad words="Unable to load the leaderboard. Check your connection and try again."
      retryLabel="Retry loading leaderboard" onRetry={() => void load()} testID="leaderboard-error" />);
  }
  if (loading || !data || !blockList.serverHydrationComplete) {
    return page(<View style={s.wait}><CommunityWait label="Loading leaderboard" testID="leaderboard-loading" /></View>);
  }

  const shares = data.viewer.is_opted_in;
  const own = board.find((e) => e.isRequester);
  const alone = board.every((e) => e.isRequester);
  const rows = !shares || alone ? [] : full ? board : besideOwn(board);
  return page(
    <FlatList
      data={rows}
      keyExtractor={(e) => e.userId}
      testID="leaderboard-list"
      contentContainerStyle={[s.top, { paddingBottom: 24 + insets.bottom }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={fp.forest} colors={[fp.forest]} />}
      ListHeaderComponent={!shares ? (
        // The server's own number when it sends one; a server that does not count sends the rows.
        <PrivateCard count={data.sharing_count ?? board.filter((e) => !e.isRequester).length} whose={whose}
          name={own?.displayName ?? nameOthersSee(client)} saving={saving} problem={problem} onShare={() => void share()}
          onHow={() => toSettings({ at: 'what-counts' })} />
      ) : (
        <>
          {own ? <PlaceCard rank={own.rank} count={board.length} score={own.combinedScore} change={own.weekDelta} />
            : alone ? <View style={s.nobody}><NobodyElse /></View> : null}
          {rows.length && !full && own ? <Overline style={s.beside}>Beside you</Overline> : <View style={s.gap} />}
        </>
      )}
      renderItem={({ item, index }) => (
        <>
          <BoardRow person={item} first={index === 0} last={index === rows.length - 1} hold={holds.hold(item.userId, 'block')} />
          {item.isRequester ? null : (
            <SafetyMenu ref={holds.menu(item.userId)} trigger={false} targetType="post" targetId={item.userId} authorUserId={item.userId}
              authorName={item.displayName} viewerUserId={client.id} viewerCoachId={coachId} testID="leaderboard-safety" />
          )}
        </>
      )}
      ListFooterComponent={rows.length && rows.length < board.length
        ? <BoardLink label="Show the full board" onPress={() => setFull(true)} testID="leaderboard-full-link" /> : null}
    />,
  );
}

const s = StyleSheet.create({
  top: { paddingTop: 20 },
  wait: { padding: 16, paddingTop: 20 },
  nobody: { paddingHorizontal: 24 },
  beside: { marginTop: 24, marginBottom: 8, marginHorizontal: 24 },
  gap: { height: 16 },
  sliders: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
