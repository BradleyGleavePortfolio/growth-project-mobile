/**
 * COMMUNITY-MENTIONS-M (#ALM-E88, D89 op 2; ctx#646 Style 1 "Mention list", the owner's pick #ALM-E54; ctx#678 TC_F4):
 * the "@" list docked above the space chat's box. A cream sheet (S1_F01) headed by who it holds, "People who can read
 * {space} · {n} people" with a lock; one row per person (tile, name, the Coach mark), the coach first, then the server's
 * order, never the viewer; the letters typed after "@" are underlined in each name (S1_F02, TC_F4). The people come from
 * useSpaceMembers as it is (the members route: who can read the space now, the two-way block filter, the space's name
 * rule; in memory only), read only while the list is open, the next page at the end of the list or when nothing loaded
 * matches. No match says why in a live region (MEN-04, S1_F08); a failed read says so with Try again (MEN-05, S1_F09).
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, forestPop as fp, radius, spacing, voiceShades } from '../../../theme/tokens';
import { useSpaceMembers, type SpaceMember } from './spaceMembers';
import { tileFor } from './SpaceChatRow';
import api from '../../../services/api';

export interface SpaceMentionListProps {
  cohortId: string;
  spaceName: string;
  /** The letters typed after "@". */
  query: string;
  viewerId: string | null;
  onPick: (person: SpaceMember) => void;
}

/** A name matches when one of its words starts with the typed letters, in any case; the length of the match. */
function matchIn(name: string, query: string): { at: number; length: number } | null {
  if (!query) return { at: 0, length: 0 };
  const want = query.toLocaleLowerCase();
  const low = name.toLocaleLowerCase();
  for (let i = 0; i < low.length; i += 1) {
    if ((i === 0 || /\s/.test(low[i - 1])) && low.startsWith(want, i)) return { at: i, length: query.length };
  }
  return null;
}

const say = (words: string) => { try { AccessibilityInfo.announceForAccessibility(words); } catch { /* no screen reader API */ } };

export default function SpaceMentionList({ cohortId, spaceName, query, viewerId, onPick }: SpaceMentionListProps): React.ReactElement {
  const q = useSpaceMembers(cohortId, true);
  useEffect(() => { void api.get(`/community/cohorts/${cohortId}/messages`).catch(() => undefined); }, [cohortId]);
  const { height } = useWindowDimensions();
  // Each person once (a page can repeat someone), never the viewer, the coach first, then the server's order.
  const people = useMemo(() => {
    const seen = new Set<string>();
    const all = (q.data?.pages ?? []).flatMap((pg) => pg.members)
      .filter((m) => m.user_id !== viewerId && (seen.has(m.user_id) ? false : (seen.add(m.user_id), true)));
    return [...all.filter((m) => m.role === 'coach'), ...all.filter((m) => m.role !== 'coach')];
  }, [q.data, viewerId]);
  const shown = useMemo(() => people.filter((m) => matchIn(m.display_name, query)), [people, query]);
  const more = !!q.hasNextPage && !q.isFetchingNextPage && !q.isError;
  // A name further down the list: read on while nothing loaded matches.
  useEffect(() => { if (q.data && !shown.length && more) void q.fetchNextPage(); }, [q, shown.length, more]);
  // The list narrows: say how many it holds now.
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (!q.data) return;
    if (told.current !== null && told.current !== query) say(shown.length === 1 ? '1 person' : `${shown.length} people`);
    told.current = query;
  }, [q.data, query, shown.length]);

  const failed = q.isError && !people.length;
  const none = !!q.data && !shown.length && !q.hasNextPage && !!query;
  return (
    <View style={s.sheet} testID="space-mention-sheet">
      <View style={s.grab} />
      <View style={s.head} accessibilityRole="header">
        <Ionicons name="lock-closed-outline" size={14} color={fp.ink} />
        <Text style={s.title}>{`People who can read ${spaceName}`}</Text>
        {/* MEN-02: everyone loaded who can be named (S1_F01, F02); none when nothing matches (S1_F08). */}
        {q.data && !failed && !none ? <Text style={s.count}>{people.length === 1 ? '· 1 person' : `· ${people.length} people`}</Text> : null}
      </View>
      {failed ? (
        <View style={s.state} testID="space-mention-failed">
          <View style={s.failLine}>
            <Ionicons name="alert-circle-outline" size={20} color={fp.error} />
            <Text style={s.stateText}>People didn&apos;t load. Check your connection.</Text>
          </View>
          <TouchableOpacity onPress={() => void q.refetch()} accessibilityRole="button" accessibilityLabel="Try again" style={s.again} testID="space-mention-retry">
            <Text style={s.againText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : none ? (
        <View style={s.state}>
          <Text style={s.stateText} accessibilityLiveRegion="polite" testID="space-mention-none">
            {'No one called '}<Text style={s.typed}>{`"${query}"`}</Text>{` can read ${spaceName}. Only people who can read this space can be named.`}
          </Text>
        </View>
      ) : !q.data || (!shown.length && q.isFetching) ? (
        <ActivityIndicator style={s.loading} color={fp.forest} testID="space-mention-loading" />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(m) => m.user_id}
          keyboardShouldPersistTaps="always"
          style={{ maxHeight: Math.min(5 * ROW, Math.round(height * 0.3)) }}
          onEndReached={() => { if (more) void q.fetchNextPage(); }}
          onEndReachedThreshold={0.5}
          testID="space-mention-list"
          renderItem={({ item }) => <Row person={item} query={query} onPick={onPick} />}
        />
      )}
    </View>
  );
}

function Row({ person, query, onPick }: { person: SpaceMember; query: string; onPick: (p: SpaceMember) => void }): React.ReactElement {
  const coach = person.role === 'coach';
  const tile = coach ? { bg: fp.deep, fg: fp.gold, edge: undefined } : tileFor(person.user_id);
  const name = person.display_name;
  const hit = matchIn(name, query);
  return (
    <TouchableOpacity
      onPress={() => onPick(person)} accessibilityRole="button" accessibilityLabel={`Mention ${name}${coach ? ', Coach' : ''}`}
      style={s.row} testID={`space-mention-row-${person.user_id}`}
    >
      <View style={[s.tile, { backgroundColor: tile.bg }, tile.edge ? { borderWidth: 1, borderColor: tile.edge } : null]}>
        <Text style={[coach ? s.coachInitial : s.initial, { color: tile.fg }]}>{name.trim().charAt(0).toUpperCase()}</Text>
      </View>
      <Text style={s.name} numberOfLines={1}>
        {hit && hit.length ? (
          <>
            {name.slice(0, hit.at)}
            <Text style={s.match}>{name.slice(hit.at, hit.at + hit.length)}</Text>
            {name.slice(hit.at + hit.length)}
          </>
        ) : name}
      </Text>
      {coach ? <Text style={s.mark}>Coach</Text> : null}
    </TouchableOpacity>
  );
}

// S1_F01: 52 pt rows (a 40 pt tile, 6 pt above and below), a 1 pt line between them.
const ROW = 53;
const s = StyleSheet.create({
  sheet: {
    backgroundColor: colors.cream, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
    borderWidth: 1, borderBottomWidth: 0, borderColor: voiceShades.hairline, paddingTop: spacing.sm,
  },
  grab: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: voiceShades.track },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  title: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 13, lineHeight: 18, color: fp.ink, flexShrink: 1 },
  count: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: colors.graphite },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.lg, paddingVertical: 6,
    borderTopWidth: 1, borderTopColor: voiceShades.hairline,
  },
  tile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 16, lineHeight: 20 },
  coachInitial: { fontFamily: 'CormorantGaramond_600SemiBold', fontSize: 18, lineHeight: 22 },
  name: { flex: 1, fontFamily: 'Inter_500Medium', fontWeight: '500', fontSize: 15, lineHeight: 20, color: fp.ink },
  match: { textDecorationLine: 'underline', textDecorationColor: fp.forest, color: fp.forest },
  mark: {
    fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 11, lineHeight: 13, letterSpacing: 0.22, color: fp.gold, backgroundColor: fp.deep,
    borderRadius: radius.chip, paddingHorizontal: spacing.sm, paddingVertical: 3, overflow: 'hidden',
  },
  state: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.xs },
  failLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stateText: { flexShrink: 1, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.ink },
  typed: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  again: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  againText: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15, lineHeight: 20, color: fp.forest, textDecorationLine: 'underline' },
  loading: { paddingVertical: spacing.lg },
});
