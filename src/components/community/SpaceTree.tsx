/**
 * SpaceTree (C6-M1S; C6CHAT-S-V2 c01 and x1, MOCK-COMMX2): the community's
 * sections, drawn on the Home page or, `deep`, in the space-list drawer. One
 * reader (useSpaceTree) feeds both, so they never disagree.
 *
 * Spaces holds her top-level spaces; then come the coach's own sections
 * (COMMUNITY-TREE-LAYERS-M, spaceLayers: parent_id and sort_order from
 * B-LAYERS), each folding, its rows one step in, inner sections nested, and a
 * folded one says what is new under it ("{n} new", c01). An older server sends
 * no layers: one flat Spaces section in the server's order. No threads yet (B4).
 * Each space carries the server's unread count (SC-BE2 `unread_count`, 99 =
 * "99+"; m#871 Sol B5); an older server sends none and the row has no badge.
 * The coach row is the C3 coach thread with its real unread count.
 * `dmsEnd` (DM-FORMER-HOME-M) draws one node at the end of Direct messages, folding with it: Home passes her former coach's card; the drawer passes none.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import api from '../../services/api';
import HapticPressable from '../HapticPressable';
import { featureFlags } from '../../config/featureFlags';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { communityKeys, useCommunityCohorts, useCommunityMe, useCommunityWorkspace } from '../../hooks/useCommunity';
import { HapticService } from '../../ui/haptics/haptics.service';
import { startSpaceOutbox } from './space-chat/spaceChatOutbox';
import { forestPop as fp, layout, typography } from '../../theme/tokens';
import type { CommunityNav } from '../../screens/community/communityNavTypes';
import { LeftSpaceRow } from './SpaceLeftRows';
import { splitCohorts } from './space-chat/leaveMute';
import { foldCount, isSection, layerSpaces } from './spaceLayers';

export type SpaceTarget =
  | { kind: 'space'; id: string }
  | { kind: 'coach' }
  | { kind: 'route'; name: 'Leaderboard' | 'CommunityClassroom' };

type IconName = React.ComponentProps<typeof Ionicons>['name'];
export interface SpaceRow { key: string; label: string; icon: IconName | '#'; meta?: string; chip?: string; badge?: number; target: SpaceTarget; left?: boolean }
/** A header and what it holds. `layer`: one of the coach's own sections (COMMUNITY-TREE-LAYERS-M), whose rows sit one
 *  step in and which may hold inner sections. */
export interface SpaceSection { key: string; title: string; rows: SpaceItem[]; layer?: boolean }
export type SpaceItem = SpaceRow | SpaceSection;

/** SC-BE2 caps a space's count at 99, meaning 99 or more: drawn "99+" like any count over 99. */
const spaceBadge = (n: number | undefined) => (n != null && n >= 99 ? 100 : n);
const firstWord = (v: unknown) => (typeof v === 'string' ? (v.trim().split(/\s+/)[0] ?? '') : '');
/** The Direct messages section's key and title, for useSpaceTree's sections and SpaceTree's `dmsEnd`. */
const DMS = { key: 'dms', title: 'Direct messages' };

/** The community name, its sections, and the load state, from today's endpoints. */
export function useSpaceTree() {
  const user = useCurrentUser();
  const coachId = user?.coach_id ?? null;
  // FX-871: the space chat outbox starts with Community Home, so texts kept from an earlier session go out unopened.
  useEffect(() => { if (featureFlags.communitySpaceChat) startSpaceOutbox(user?.id ?? null); }, [user?.id]);
  const me = useCommunityMe();
  const workspaceId = me.data?.feature_flag_state === 'enabled' ? (me.data.workspace_id ?? null) : null;
  const cohorts = useCommunityCohorts(workspaceId != null);
  // FR-871R6 (Sol B879-6): a live ping re-reads only community/me (useCommunityBadge). When its space count moves,
  // the per-space counts are read again too, so an open Home or drawer shows the new numbers with no pull.
  const qc = useQueryClient();
  const spaceUnread = me.data?.unread?.cohort_messages;
  const seenUnread = useRef(spaceUnread);
  useEffect(() => {
    if (spaceUnread === undefined || spaceUnread === seenUnread.current) return;
    const first = seenUnread.current === undefined;
    seenUnread.current = spaceUnread;
    if (!first) void qc.invalidateQueries({ queryKey: communityKeys.cohorts() });
  }, [qc, spaceUnread]);
  const workspace = useCommunityWorkspace(workspaceId);
  const coachName = useQuery({
    queryKey: ['community', 'home', 'coach-name', coachId],
    enabled: coachId != null,
    staleTime: 300_000,
    queryFn: async () => (await api.get<{ name?: unknown }>('/v1/clients/me/coach')).data?.name ?? null,
  });
  const coachUnread = useQuery({
    queryKey: ['community', 'home', 'coach-unread', coachId],
    enabled: coachId != null,
    refetchInterval: 30_000,
    queryFn: async () => Number((await api.get<{ total?: unknown }>('/messages/unread-count')).data?.total) || 0,
  });

  // LEAVE-MUTE-M: one list read with include_left; the spaces she left go under "Spaces you left" (after Direct messages).
  // COMMUNITY-TREE-LAYERS-M: the spaces she is in sit in the coach's sections; those in none stay under Spaces.
  const list = cohorts.data?.cohorts ?? [];
  const rows = splitCohorts(list.filter((c) => c.kind !== 'section'));
  const layers = layerSpaces(list.filter((c) => c.kind === 'section'), rows.in,
    (c): SpaceRow => ({ key: c.id, label: c.name, icon: c.kind === 'announcement' ? 'megaphone-outline' : '#', badge: spaceBadge(c.unread_count), target: { kind: 'space', id: c.id } }));
  const spaces: SpaceRow[] = layers.top;
  if (coachId) spaces.push({ key: 'leaderboard', label: 'Leaderboard', icon: 'podium-outline', chip: 'Private', target: { kind: 'route', name: 'Leaderboard' } });
  if (featureFlags.communityClassroom) spaces.push({ key: 'classroom', label: 'Classroom', icon: 'book-outline', target: { kind: 'route', name: 'CommunityClassroom' } });
  // FR-880R2 (owner 10-23 "Dissapear", Sol B2): a closed coaching chat, either person's block, leaves Community Home
  // and the drawer: no row, no name, no count. The row waits for the first answer so it never shows and then goes.
  const coachChat = useCoachChatClosed(coachId);
  const first = firstWord(coachName.data);
  const dms: SpaceRow[] = coachId && coachChat.known && !coachChat.closed
    ? [{ key: 'coach', label: first || 'Your coach', meta: first ? 'Your coach' : undefined, icon: 'chatbubble-outline', badge: coachUnread.data ?? 0, target: { kind: 'coach' } }]
    : [];
  const sections: SpaceSection[] = [
    { key: 'spaces', title: 'Spaces', rows: spaces },
    ...layers.sections,
    { ...DMS, rows: dms },
  ].filter((sec) => sec.rows.length > 0);
  if (rows.left.length) sections.push({ key: 'left', title: 'Spaces you left', rows: rows.left.map((c): SpaceRow => ({ key: c.id, label: c.name, icon: '#', left: true, target: { kind: 'space', id: c.id } })) });

  const retry = async () => {
    const results = await Promise.all([me.isError ? me.refetch() : null, cohorts.isError ? cohorts.refetch() : null]);
    if (results.some((r) => r?.isError)) void HapticService.error();
  };
  return {
    name: workspace.data?.name.trim() || 'Community',
    sections,
    /** Her coach row has its answer (useCoachChatClosed `known`: the saved block list and the thread read; true with no coach). */
    coachKnown: coachChat.known,
    loading: me.isLoading || cohorts.isLoading,
    failed: me.isError || cohorts.isError,
    retry,
  };
}

/** Where a row goes. A space from the drawer replaces the open space, so Back still returns to Home. */
export function useOpenSpaceTarget(replaceSpace = false) {
  const nav = useNavigation<CommunityNav>();
  const root = nav as unknown as NavigationProp<ParamListBase>;
  return (t: SpaceTarget) => {
    if (t.kind === 'coach') root.navigate('Home', { screen: 'Messages' });
    else if (t.kind === 'route') root.navigate(t.name);
    else if (featureFlags.communitySpaceChat && replaceSpace) nav.replace('CommunitySpaceChat', { cohortId: t.id });
    else if (featureFlags.communitySpaceChat) nav.navigate('CommunitySpaceChat', { cohortId: t.id });
    else if (replaceSpace) nav.replace('CommunitySpace', { space: 'cohort', cohortId: t.id });
    else nav.navigate('CommunitySpace', { space: 'cohort', cohortId: t.id });
  };
}

/** The community's letter in gold (the coach's colour) on a forest tile. */
export function Monogram({ name, size = 44 }: { name: string; size?: number }): React.ReactElement {
  return (
    <View style={[s.tile, { width: size, height: size }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={[s.letter, { fontSize: size * 0.58, lineHeight: size * 0.75 }]} maxFontSizeMultiplier={1}>
        {name.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** One step in per level of the coach's layers (c01, x1); the server keeps layers to 3 levels (#C6S2-LAYERS-DEPTH),
 *  and a deeper row (a bad link) draws at the third level's step. */
const STEP = 18;
const indent = (depth: number) => ({ paddingLeft: 16 + Math.min(depth, 2) * STEP });
const PAGE = { head: fp.forest, text: fp.ink, meta: fp.brand400, icon: fp.forest, chipBg: fp.sage, chipText: fp.forest };
const DEEP = { head: fp.onDeepMuted, text: fp.onDeep, meta: fp.onDeepMuted, icon: fp.onDeepMuted, chipBg: fp.forest, chipText: fp.onDeepMuted };

export function SpaceTree({ sections, deep = false, activeId, onOpen, dmsEnd }: {
  sections: SpaceSection[];
  deep?: boolean;
  activeId?: string;
  onOpen: (t: SpaceTarget) => void;
  /** Drawn after Direct messages' rows; with no such section (her coach's chat closed), under its header alone. */
  dmsEnd?: React.ReactNode;
}): React.ReactElement {
  const c = deep ? DEEP : PAGE;
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const drawn = dmsEnd && !sections.some((sec) => sec.key === DMS.key) ? [...sections, { ...DMS, rows: [] }] : sections;
  const row = (r: SpaceRow, depth: number): React.ReactElement => {
    const active = r.target.kind === 'space' && r.target.id === activeId;
    const badge = r.badge ?? 0;
    if (r.left && r.target.kind === 'space') return <LeftSpaceRow key={r.key} id={r.target.id} label={r.label} deep={deep} onOpen={() => onOpen(r.target)} />;
    return (
      <HapticPressable
        key={r.key}
        intent="light"
        onPress={() => onOpen(r.target)}
        accessibilityRole="button"
        accessibilityLabel={[r.label, r.meta, r.chip, badge > 0 ? `${badge > 99 ? '99+' : badge} new` : null].filter(Boolean).join(', ')}
        accessibilityState={{ selected: active }}
        style={[s.row, indent(depth), active && s.active]}
        testID={`space-row-${r.key}`}
      >
        <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {r.icon === '#' ? <Text style={[s.hash, { color: c.icon }]}>#</Text> : <Ionicons name={r.icon} size={20} color={c.icon} />}
        </View>
        <Text numberOfLines={1} style={[s.label, { color: c.text }, badge > 0 && s.bold]}>
          {r.label}
          {r.meta ? <Text style={[s.meta, { color: c.meta }]}>{` · ${r.meta}`}</Text> : null}
        </Text>
        {r.chip ? (
          <View style={[s.chip, { backgroundColor: c.chipBg }]}>
            <Text style={[s.chipText, { color: c.chipText }]}>{r.chip}</Text>
          </View>
        ) : null}
        {badge > 0 ? (
          <View style={[s.badge, !deep && s.badgeEdge]} testID={`space-row-${r.key}-badge`}>
            <Text style={s.badgeText} maxFontSizeMultiplier={1.3}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
      </HapticPressable>
    );
  };
  const section = (sec: SpaceSection, depth: number): React.ReactElement => {
    const open = !closed[sec.key];
    // A coach's section, folded, says what is new under it (c01: "Weekly check-ins, 2 new").
    const n = sec.layer && !open ? foldCount(sec) : 0;
    const fold = n > 0 ? `${n > 99 ? '99+' : n} new` : null;
    const inner = sec.layer ? depth + 1 : depth;
    return (
      <View key={sec.key}>
        <HapticPressable
          intent="light"
          onPress={() => setClosed((m) => ({ ...m, [sec.key]: open }))}
          accessibilityRole="button"
          accessibilityLabel={fold ? `${sec.title}, ${fold}` : sec.title}
          accessibilityState={{ expanded: open }}
          style={[s.header, indent(depth)]}
          testID={`space-section-${sec.key}`}
        >
          <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={c.head} />
          <Text style={[s.headText, { color: c.head }]}>{sec.title}</Text>
          {fold ? <Text style={[s.fold, { color: c.meta }]}>{fold}</Text> : null}
        </HapticPressable>
        {open ? sec.rows.map((item) => (isSection(item) ? section(item, inner) : row(item, inner))) : null}
        {open && sec.key === DMS.key ? dmsEnd : null}
      </View>
    );
  };
  return <View>{drawn.map((sec) => section(sec, 0))}</View>;
}

const s = StyleSheet.create({
  tile: { borderRadius: 12, backgroundColor: fp.forest, borderWidth: 1, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: 'CormorantGaramond_400Regular', color: fp.gold },
  header: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginTop: 8 },
  headText: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, flex: 1 },
  fold: { ...typography.bodySmall },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, borderLeftWidth: 4, borderLeftColor: 'transparent' },
  active: { backgroundColor: fp.forest, borderLeftColor: fp.leaf },
  icon: { width: 24, alignItems: 'center' },
  hash: { fontFamily: 'Inter_400Regular', fontSize: 22, lineHeight: 26 },
  label: { ...typography.h4, fontFamily: 'Inter_400Regular', flex: 1 },
  bold: { fontFamily: 'Inter_600SemiBold' },
  meta: { fontFamily: 'Inter_400Regular' },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { ...typography.caption, letterSpacing: 0.2 },
  badge: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: fp.leaf, alignItems: 'center', justifyContent: 'center' },
  badgeEdge: { borderWidth: 1.5, borderColor: fp.moss },
  badgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16, color: fp.ink },
});
