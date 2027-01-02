/**
 * CoachActivityTab (COACH-COMMUNITY-ACTIVITY-M, 203-D62, #203-E124; C6CHAT-S-V2 c11, drawn for a client: the coach page
 * uses the same layout; s01 for the skeleton): the coach Home's Activity tab, under the Home and Activity switch.
 *
 * Top to bottom: the chips (All activity, Mentions once the server serves it, Replies: the row, "The Mentions chip
 * stays hidden until COMMUNITY-MENTIONS ships"); the rows in the server's order (a leaf dot with a moss edge and bold
 * words while unread, the person's letter (the coach's own tile for a coach), what happened where, a two-line excerpt, a
 * mention's in quotes, and the time at the right); "Mark all as read" while the count is above 0 or any loaded row is unread
 * (FIX-CCAM-1, LO C2: a space on Mute all keeps its rows unread but out of the server's count, and the count's own read can
 * fail while a filter's rows show); "Nothing new" while there is no row. A tap on a reply opens its thread (point 6 of
 * COACH-COMMUNITY-HOME-M) once the stack has a page for it, CommunitySpaceThread; every other row, and until then a reply
 * too, opens the space chat at that message (the space's page with the chat off). The count on the Activity segment is
 * useActivityCount: the server's unread count of the first page of All activity. Sizes: goal picture coach_3_activity.
 *
 * KT-2 (its REGISTRY row in memberContentAccess.test.tsx): a person in my block store leaves the rows and the count at
 * once, with no new read; the server leaves out blocks, bans, removed and departed people and spaces I left
 * (COMMUNITY-ACTIVITY-BE). Nothing is saved to the phone (useActivityFeed).
 *
 * States: the first read is the still s01 skeleton ("Loading your community"); a failed read with nothing to show says
 * the s03 words with Try again, and an error tick when the retry fails too; a failed pull keeps the rows; the end of
 * the list reads the next page once.
 */
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import MonogramBadge from '../../components/community/coach/MonogramBadge';
import HapticPressable from '../../components/HapticPressable';
import { Monogram } from '../../components/community/SpaceTree';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { featureFlags } from '../../config/featureFlags';
import { useActivityFeed, useMarkActivityRead } from '../../hooks/useCommunityActivity';
import type { ActivityFilter, ActivityRow } from '../../api/communityActivityApi';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { forestPop as fp, layout, neutral, typography } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';
import { inboxRowTime } from './CoachCommunityInboxScreen';

const CHIP: Record<ActivityFilter, string> = { all: 'All activity', mentions: 'Mentions', replies: 'Replies' };
const SKELETON = [42, 65, 57, 74, 48, 61, 69];

function useBlockedIds(): ReadonlySet<string> {
  const blocked = useBlockedUsersStore((st) => st.blocked);
  return useMemo(() => new Set(blocked.map((b) => b.id)), [blocked]);
}

/** The Activity segment's number: the server's unread count less the unread rows of people I block (null: no answer). */
export function useActivityCount(): { count: number | null; refetch: () => void } {
  const feed = useActivityFeed('all');
  const blockedIds = useBlockedIds();
  const pages = feed.data?.pages;
  let count: number | null = null;
  if (pages && pages.length > 0) {
    const hidden = new Set(pages.flatMap((p) => p.items).filter((i) => i.unread && blockedIds.has(i.actor.id)).map((i) => i.id)).size;
    count = Math.max(0, pages[0].unread_count - hidden);
  }
  return { count, refetch: () => void feed.refetch() };
}

function titleOf(r: ActivityRow): string {
  const name = r.actor.name.trim();
  if (r.kind === 'mention') return `${name} mentioned you in ${r.cohort_name}`;
  if (r.kind === 'announcement') return `${name} posted in ${r.cohort_name}`;
  return `${name} replied in a thread you are in`;
}

/** The time as the goal picture draws it: "9:20", "Mon", "Oct 3". A screen reader hears it whole, "9:20 am". */
const shownTime = (iso: string): string => inboxRowTime(iso).replace(/ [ap]m$/, '');

function ActivityItem({ row, onOpen }: { row: ActivityRow; onOpen: (r: ActivityRow) => void }): React.ReactElement {
  const title = titleOf(row);
  const excerpt = row.excerpt?.trim() ?? '';
  const label = [title, excerpt, inboxRowTime(row.created_at, new Date(), true)].filter(Boolean).join(', ') + (row.unread ? ', new' : '');
  return (
    <HapticPressable intent="light" onPress={() => onOpen(row)} accessibilityRole="button" accessibilityLabel={label} style={s.row}
      testID={`coach-activity-row-${row.id}`}>
      <View style={s.dotSlot}>
        {row.unread ? <View style={s.dot} testID={`coach-activity-dot-${row.id}`} /> : null}
      </View>
      <MonogramBadge avatarUrl={row.actor.avatar_url} name={row.actor.name} tile={s.tile}>
        {row.actor.is_coach ? <Monogram name={row.actor.name.trim()} size={36} /> : (
          <View style={s.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={s.letter} maxFontSizeMultiplier={1.3}>{row.actor.name.trim().charAt(0).toUpperCase()}</Text>
          </View>
        )}
      </MonogramBadge>
      <View style={s.text}>
        <Text style={[s.title, row.unread && s.new]}>{title}</Text>
        {excerpt ? <Text style={s.excerpt} numberOfLines={2}>{row.kind === 'mention' ? `\u201c${excerpt}\u201d` : excerpt}</Text> : null}
      </View>
      <Text style={s.time} maxFontSizeMultiplier={1.3}>{shownTime(row.created_at)}</Text>
    </HapticPressable>
  );
}

export default function CoachActivityTab(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const all = useActivityFeed('all');
  const feed = useActivityFeed(filter);
  const { count, refetch: refetchCount } = useActivityCount();
  const mark = useMarkActivityRead();
  const blockedIds = useBlockedIds();
  const filters: ActivityFilter[] = all.data?.pages[0]?.mentions ? ['all', 'mentions', 'replies'] : ['all', 'replies'];

  const rows = useMemo(() => {
    const seen = new Set<string>();
    return (feed.data?.pages ?? []).flatMap((p) => p.items).filter((r) => {
      if (seen.has(r.id) || blockedIds.has(r.actor.id)) return false;
      seen.add(r.id);
      return true;
    });
  }, [feed.data, blockedIds]);

  const open = (r: ActivityRow) => {
    const thread = featureFlags.communitySpaceChat && r.thread_message_id;
    if (thread && navigation.getState()?.routeNames.includes('CommunitySpaceThread')) {
      navigation.navigate('CommunitySpaceThread', { cohortId: r.cohort_id, threadId: thread, messageId: r.message_id });
    } else if (featureFlags.communitySpaceChat) navigation.navigate('CommunitySpaceChat', { cohortId: r.cohort_id, messageId: r.message_id });
    else navigation.navigate('CoachCommunityCohortDetail', { cohortId: r.cohort_id, cohortName: r.cohort_name });
  };
  const pick = (f: ActivityFilter) => {
    if (f === filter) return;
    void HapticService.selection();
    setFilter(f);
  };
  const markAll = () => {
    if (mark.isPending) return;
    void HapticService.selection();
    mark.mutate(undefined, { onError: () => void HapticService.error() });
  };
  const retry = async () => {
    const r = await feed.refetch();
    if (r.isError) void HapticService.error();
  };
  // Only a pull turns the wheel at the top: the list is also read by itself, at each new message (useActivityFeed).
  const [pulled, setPulled] = useState(false);
  const refresh = () => {
    setPulled(true);
    void feed.refetch().finally(() => setPulled(false));
    if (filter !== 'all') refetchCount();
  };

  const chips = (
    <View style={s.chips}>
      {filters.map((f) => {
        const on = f === filter;
        return (
          <HapticPressable key={f} intent="light" onPress={() => pick(f)} accessibilityRole="button" accessibilityLabel={CHIP[f]}
            accessibilityState={{ selected: on }} style={s.chip} testID={`coach-activity-chip-${f}`}>
            <View style={[s.chipPill, on ? s.chipOn : s.chipOff]} testID={`coach-activity-chip-${f}-pill`}>
              <Text style={[s.chipText, { color: on ? fp.onDeep : fp.forest }]} maxFontSizeMultiplier={1.3}>{CHIP[f]}</Text>
            </View>
          </HapticPressable>
        );
      })}
    </View>
  );

  if (feed.isLoading) {
    return (
      <View style={s.page}>
        {chips}
        <View accessible accessibilityLabel="Loading your community" accessibilityState={{ busy: true }} testID="coach-activity-loading">
          {SKELETON.map((pct) => (
            <View key={pct} style={s.skRow}>
              <View style={s.skIcon} />
              <View style={[s.skBar, { width: `${pct}%` }]} />
            </View>
          ))}
        </View>
      </View>
    );
  }
  if (!feed.data) {
    return (
      <View style={s.page}>
        {chips}
        <View style={s.error} testID="coach-activity-error">
          <View style={s.errorTile}>
            <Ionicons name="cloud-offline-outline" size={30} color={fp.forest} />
          </View>
          <Text style={s.errorText}>Your community did not load. Check your connection, then try again.</Text>
          <PrimaryButton label="Try again" onPress={() => void retry()} style={s.retry} testID="coach-activity-retry" />
        </View>
      </View>
    );
  }
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.id}
      renderItem={({ item }) => <ActivityItem row={item} onOpen={open} />}
      ListHeaderComponent={chips}
      ListEmptyComponent={feed.hasNextPage ? null : <Text style={s.nothing}>Nothing new</Text>}
      ListFooterComponent={count || rows.some((r) => r.unread) ? (
        <HapticPressable intent="light" onPress={markAll} accessibilityRole="button" accessibilityLabel="Mark all as read" style={s.markAll}
          testID="coach-activity-mark-all">
          <Text style={s.markAllText}>Mark all as read</Text>
        </HapticPressable>
      ) : null}
      onEndReached={() => { if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage(); }}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={fp.forest} />}
      contentContainerStyle={s.list}
      testID="coach-activity-list"
    />
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  list: { paddingBottom: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 2 },
  chip: { minHeight: layout.touchMin, justifyContent: 'center' },
  chipPill: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 12, borderWidth: 1 },
  chipOn: { backgroundColor: fp.forest, borderColor: fp.forest },
  chipOff: { borderColor: fp.sageLine, backgroundColor: neutral[0] },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, paddingHorizontal: 20 },
  dotSlot: { width: 10, height: 36, justifyContent: 'center', alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: fp.leaf, borderWidth: 1, borderColor: fp.moss },
  tile: { width: 36, height: 36, borderRadius: 10, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, color: fp.forest },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.ink },
  new: { fontFamily: 'Inter_600SemiBold' },
  excerpt: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: fp.n700 },
  time: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: fp.n700, paddingTop: 2 },
  nothing: { paddingTop: 32, paddingHorizontal: 20, textAlign: 'center', fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.n700 },
  markAll: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 20, marginTop: 4, alignSelf: 'flex-start' },
  markAllText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, color: fp.forest },
  error: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 40, gap: 16 },
  errorTile: { width: 64, height: 64, borderRadius: 16, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  errorText: { ...typography.body, color: fp.ink, textAlign: 'center' },
  retry: { alignSelf: 'stretch' },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 20 },
  skIcon: { width: 22, height: 22, borderRadius: 6, backgroundColor: fp.sage },
  skBar: { height: 14, borderRadius: 7, backgroundColor: fp.sage },
});
