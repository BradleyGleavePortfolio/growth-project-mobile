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
 * LOCKED-SECTIONS-M (PICK #ALM-P4, owner #203-E135 Style 3): a space or section she cannot open (the list's `locked`
 * stubs) keeps its place and its icon with "Locked for you · {reason}" under its name; no count, no "new", no chevron.
 * A tap opens it in place, one line and the way in (her coach's packages, or her chat with him); a second tap folds it.
 * Its target is that way in, never the space.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import api from '../../services/api';
import HapticPressable from '../HapticPressable';
import { featureFlags } from '../../config/featureFlags';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { communityKeys, useCommunityCohorts, useCommunityMe, useCommunityWorkspace } from '../../hooks/useCommunity';
import { HapticService } from '../../ui/haptics/haptics.service';
import { startSpaceOutbox } from './space-chat/spaceChatOutbox';
import { colors, forestPop as fp, layout, schemeCard, schemeCardOutline, typography } from '../../theme/tokens';
import type { CommunityNav } from '../../screens/community/communityNavTypes';
import type { CommunityLockedRow } from '../../api/communityApi';
import { LeftSpaceRow } from './SpaceLeftRows';
import { splitCohorts } from './space-chat/leaveMute';
import { foldCount, isSection, layerSpaces } from './spaceLayers';
import { firstNameOrNull, YOUR_COACH, atStart } from '../../utils/userName';

export type SpaceTarget =
  | { kind: 'space'; id: string }
  | { kind: 'coach' }
  | { kind: 'route'; name: 'Leaderboard' | 'CommunityClassroom' }
  | { kind: 'packages' };

type IconName = React.ComponentProps<typeof Ionicons>['name'];
/** LOCKED-SECTIONS-M: why she cannot open it, and her coach's first name (or YOUR_COACH), which every one of its words uses. */
export type SpaceLock = { coach: string } & ({ by: 'package'; pkg: string } | { by: 'coach' });
/** A row without a `target` goes nowhere yet (LEARN-SOON-M): it is drawn as quiet text, never as a button. */
export interface SpaceRow { key: string; label: string; icon: IconName | '#'; meta?: string; chip?: string; badge?: number; target?: SpaceTarget; left?: boolean; lock?: SpaceLock }
/** A header and what it holds. `layer`: one of the coach's own sections (COMMUNITY-TREE-LAYERS-M), whose rows sit one
 *  step in and which may hold inner sections. `lock`: one she cannot open (LOCKED-SECTIONS-M), holding nothing. */
export interface SpaceSection { key: string; title: string; rows: SpaceItem[]; layer?: boolean; lock?: SpaceLock }
export type SpaceItem = SpaceRow | SpaceSection;

/** SC-BE2 caps a space's count at 99, meaning 99 or more: drawn "99+" like any count over 99. */
const spaceBadge = (n: number | undefined) => (n != null && n >= 99 ? 100 : n);
/** The Direct messages section's key and title, for useSpaceTree's sections and SpaceTree's `dmsEnd`. */
const DMS = { key: 'dms', title: 'Direct messages' };

/** LOCKED-SECTIONS-M words, Style 3 as drawn: LSM-1 to LSM-5, LSM-7 and LSM-8 owner-approved as drawn (#203-E136); the
 *  spoken hint, and the spoken labels built below, wait for the owner's word pass (owner rule 137-2). */
export const LOCKED = {
  title: 'Locked for you', // LSM-1
  hint: 'Shows how to join',
  reason: (l: SpaceLock) => (l.by === 'package' ? `With ${l.pkg}` : `${atStart(l.coach)} picks who joins`), // LSM-2, LSM-3
  /** The open row's line. LSM-7 speaks of a section's spaces, so a space locked to a package shows the way in alone. */
  line: (l: SpaceLock, section: boolean) =>
    l.by === 'coach' ? `Ask ${l.coach} in your messages if you'd like to join.` : section ? 'Its spaces open for you when you have that plan.' : null, // LSM-8, LSM-7
  way: (l: SpaceLock) => (l.by === 'package' ? `See ${l.coach}'s packages` : `Message ${l.coach}`), // LSM-4, LSM-5
};
/** Where a locked row's way in goes: her coach's packages page, or her chat with him. Never the space. */
const wayIn = (l: SpaceLock): SpaceTarget => (l.by === 'package' ? { kind: 'packages' } : { kind: 'coach' });
/** A stub's lock, or null when it names no package (nothing true to say). The first package the server lists is named. */
const lockOf = (c: CommunityLockedRow, coach: string): SpaceLock | null =>
  c.reason.kind === 'coach' ? { coach, by: 'coach' } : c.reason.packages[0] ? { coach, by: 'package', pkg: c.reason.packages[0] } : null;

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
  // FIX-LSM-1 (LS-1067 B2): a way in (a purchase, the coach adding her) opens a locked row on the server, and nothing
  // else reads the list on her way back. So when her Home (or the drawer's screen) is in front again while the list
  // holds a locked row, the one list is read again: once per return, no poll, and no read when nothing is locked.
  const focused = useIsFocused();
  const wasFocused = useRef(focused);
  const holdsLock = (cohorts.data?.locked?.length ?? 0) > 0;
  useEffect(() => {
    const back = focused && !wasFocused.current;
    wasFocused.current = focused;
    if (back && holdsLock) void qc.invalidateQueries({ queryKey: communityKeys.cohorts() });
  }, [qc, focused, holdsLock]);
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

  // FR-880R2 (owner 10-23 "Dissapear", Sol B2): a closed coaching chat, either person's block, leaves Community Home
  // and the drawer: no row, no name, no count. The row waits for the first answer so it never shows and then goes.
  const coachChat = useCoachChatClosed(coachId);
  const first = typeof coachName.data === 'string' ? firstNameOrNull(coachName.data) : null;
  // LOCKED-SECTIONS-M: every locked row's words name her coach, so they wait for that read (a coach it answers with no
  // name is "your coach", so the ways in stay), and leave with a
  // closed coaching chat as his row does (no name, and no Message button that leads nowhere).
  const lockCoach = coachName.data !== undefined && coachChat.known && !coachChat.closed ? first ?? YOUR_COACH : null;
  const shut = lockCoach ? (cohorts.data?.locked ?? []).flatMap((c) => {
    const lock = lockOf(c, lockCoach);
    return lock ? [{ ...c, lock }] : [];
  }) : [];

  // LEAVE-MUTE-M: one list read with include_left; the spaces she left go under "Spaces you left" (after Direct messages).
  // COMMUNITY-TREE-LAYERS-M: the spaces she is in sit in the coach's sections; those in none stay under Spaces.
  const list = cohorts.data?.cohorts ?? [];
  const rows = splitCohorts(list.filter((c) => c.kind !== 'section'));
  const icon = (kind?: string): IconName | '#' => (kind === 'announcement' ? 'megaphone-outline' : '#');
  const layers = layerSpaces<Layer>(
    [...list.filter((c) => c.kind === 'section'), ...shut.filter((c) => c.kind === 'section')],
    [...rows.in, ...shut.filter((c) => c.kind !== 'section')],
    (c): SpaceRow => (c.lock
      ? { key: c.id, label: c.name, icon: icon(c.kind), lock: c.lock, target: wayIn(c.lock) }
      : { key: c.id, label: c.name, icon: icon(c.kind), badge: spaceBadge(c.unread_count), target: { kind: 'space', id: c.id } }));
  const spaces: SpaceRow[] = layers.top;
  if (coachId) spaces.push({ key: 'leaderboard', label: 'Leaderboard', icon: 'podium-outline', chip: 'Private', target: { kind: 'route', name: 'Leaderboard' } });
  // LEARN-SOON-M (#203-E194, D102): no coach can write a lesson yet, so until Learn is there (learnHub) the row only says that it comes.
  if (featureFlags.communityClassroom && !featureFlags.learnHub) spaces.push({ key: 'classroom', label: 'Classroom', icon: 'book-outline', target: { kind: 'route', name: 'CommunityClassroom' } });
  if (featureFlags.communityClassroom) spaces.push(featureFlags.learnHub
    ? { key: 'classroom', label: 'Classroom', icon: 'book-outline', target: { kind: 'route', name: 'CommunityClassroom' } }
    : { key: 'learn', label: 'Learn', icon: 'book-outline', chip: 'Coming soon' });
  const dms: SpaceRow[] = coachId && coachChat.known && !coachChat.closed
    ? [{ key: 'coach', label: first || 'Your coach', meta: first ? 'Your coach' : undefined, icon: 'chatbubble-outline', badge: coachUnread.data ?? 0, target: { kind: 'coach' } }]
    : [];
  const sections: SpaceSection[] = [
    { key: 'spaces', title: 'Spaces', rows: spaces },
    ...layers.sections,
    { ...DMS, rows: dms },
  ].filter((sec) => sec.rows.length > 0 || sec.lock); // a locked section holds nothing and is still drawn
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

/** One item of the tree before it is drawn: a space or section she can open, or a locked stub with its lock. */
type Layer = { id: string; name: string; kind?: string; parent_id?: string | null; sort_order?: number; unread_count?: number; lock?: SpaceLock };

/** Where a row goes. A space from the drawer replaces the open space, so Back still returns to Home. */
export function useOpenSpaceTarget(replaceSpace = false) {
  const nav = useNavigation<CommunityNav>();
  const root = nav as unknown as NavigationProp<ParamListBase>;
  return (t: SpaceTarget) => {
    // FIX-LSM-1 (LS-1067 B1): Home and You are lazy tabs; `initial: false` keeps the tab's own first screen (her Home,
    // the You menu) under the page when that tab was never opened, as Train does (B-542-SOL-130-1).
    if (t.kind === 'coach') root.navigate('Home', { screen: 'Messages', initial: false });
    else if (t.kind === 'packages') root.navigate('MoreTab', { screen: 'ClientPackages', initial: false });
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
// LOCKED-SECTIONS-M (GOAL s3): the reason in n700 (6.9:1 on the page) with "Locked for you" in charcoal. The open row
// is a panel, so on the page it is the shared cream card with its forest edge (owner #203-E91 "into the scheme"; the
// GOAL draws it pale green) with an outline button (GOAL .btn.s); in the drawer, its deep forest (GOAL .btn.sd).
const PAGE = {
  head: fp.forest, text: fp.ink, meta: fp.brand400, icon: fp.forest, chipBg: fp.sage, chipText: fp.forest,
  why: fp.n700, whyLead: colors.charcoal, card: { borderWidth: StyleSheet.hairlineWidth, ...schemeCardOutline, ...schemeCard },
  cardText: fp.ink, wayBg: fp.surface, wayEdge: fp.forest, wayText: fp.forest,
};
const DEEP = {
  head: fp.onDeepMuted, text: fp.onDeep, meta: fp.onDeepMuted, icon: fp.onDeepMuted, chipBg: fp.forest, chipText: fp.onDeepMuted,
  why: fp.onDeepMuted, whyLead: fp.onDeep, card: { backgroundColor: fp.forest }, cardText: fp.onDeep, wayBg: 'transparent', wayEdge: fp.onDeepMuted, wayText: fp.onDeep,
};
/** Where a row's name and a header's title start, so a locked row's open card lines up under them (GOAL xcard). */
const rowTextLeft = (depth: number) => 4 + indent(depth).paddingLeft + 24 + 12;
const headTextLeft = (depth: number) => indent(depth).paddingLeft + 16 + 8;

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
  // LOCKED-SECTIONS-M: the locked rows opened in place (a second tap folds each).
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const drawn = dmsEnd && !sections.some((sec) => sec.key === DMS.key) ? [...sections, { ...DMS, rows: [] }] : sections;
  const why = (lock: SpaceLock) => (
    <View style={s.why}>
      <Ionicons name="lock-closed-outline" size={14} color={c.why} style={s.whyIcon} />
      <Text style={[s.whyText, { color: c.why }]}>
        <Text style={[s.whyLead, { color: c.whyLead }]}>{LOCKED.title}</Text>
        {` · ${LOCKED.reason(lock)}`}
      </Text>
    </View>
  );
  const card = (key: string, lock: SpaceLock, section: boolean, left: number) => {
    const line = LOCKED.line(lock, section);
    return (
      <View style={[s.card, c.card, { marginLeft: left }]} testID={`locked-open-${key}`}>
        {line ? <Text style={[s.cardLine, { color: c.cardText }]}>{line}</Text> : null}
        <HapticPressable
          intent="light"
          onPress={() => onOpen(wayIn(lock))}
          accessibilityRole="button"
          accessibilityLabel={LOCKED.way(lock)}
          style={[s.way, { backgroundColor: c.wayBg, borderColor: c.wayEdge }]}
          testID={`locked-way-${key}`}
        >
          <Ionicons name={lock.by === 'package' ? 'cube-outline' : 'chatbubble-outline'} size={18} color={c.wayText} />
          <Text style={[s.wayText, { color: c.wayText }]}>{LOCKED.way(lock)}</Text>
        </HapticPressable>
      </View>
    );
  };
  /** A locked space: its own icon, the name, the reason under it; the tap opens or folds the card under it. */
  const lockedRow = (r: SpaceRow, lock: SpaceLock, depth: number): React.ReactElement => {
    const open = !!shown[r.key];
    return (
      <View key={r.key}>
        <HapticPressable
          intent="light"
          onPress={() => setShown((m) => ({ ...m, [r.key]: !open }))}
          accessibilityRole="button"
          accessibilityLabel={`${r.label}, ${LOCKED.title}, ${LOCKED.reason(lock)}`}
          accessibilityHint={LOCKED.hint}
          accessibilityState={{ expanded: open }}
          style={[s.row, s.lockedRow, indent(depth)]}
          testID={`space-row-${r.key}`}
        >
          <View style={[s.icon, s.lockedIcon]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {r.icon === '#' ? <Text style={[s.hash, { color: c.icon }]}>#</Text> : <Ionicons name={r.icon} size={20} color={c.icon} />}
          </View>
          <View style={s.lockedText}>
            <Text numberOfLines={1} style={[s.lockedName, { color: c.text }]}>{r.label}</Text>
            {why(lock)}
          </View>
        </HapticPressable>
        {open ? card(r.key, lock, false, rowTextLeft(depth)) : null}
      </View>
    );
  };
  const row = (r: SpaceRow, depth: number): React.ReactElement => {
    const to = r.target;
    const active = to?.kind === 'space' && to.id === activeId;
    const badge = r.badge ?? 0;
    if (r.lock) return lockedRow(r, r.lock, depth);
    if (r.left && to?.kind === 'space') return <LeftSpaceRow key={r.key} id={to.id} label={r.label} deep={deep} onOpen={() => onOpen(to)} />;
    const spoken = [r.label, r.meta, r.chip, badge > 0 ? `${badge > 99 ? '99+' : badge} new` : null].filter(Boolean).join(', ');
    // The two caps keep both words of a row that goes nowhere whole on one line in the narrowest list, at every size of text.
    const inside = (
      <>
        <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {r.icon === '#' ? <Text style={[s.hash, { color: c.icon }]}>#</Text> : <Ionicons name={r.icon} size={20} color={to ? c.icon : c.meta} />}
        </View>
        <Text numberOfLines={1} maxFontSizeMultiplier={to ? undefined : 1.5} style={[s.label, { color: to ? c.text : c.meta }, badge > 0 && s.bold]}>
          {r.label}
          {r.meta ? <Text style={[s.meta, { color: c.meta }]}>{` · ${r.meta}`}</Text> : null}
        </Text>
        {r.chip ? (
          <View style={[s.chip, { backgroundColor: c.chipBg }]}>
            <Text maxFontSizeMultiplier={to ? undefined : 1.3} style={[s.chipText, { color: c.chipText }]}>{r.chip}</Text>
          </View>
        ) : null}
        {badge > 0 ? (
          <View style={[s.badge, !deep && s.badgeEdge]} testID={`space-row-${r.key}-badge`}>
            <Text style={s.badgeText} maxFontSizeMultiplier={1.3}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
      </>
    );
    if (!to) {
      return (
        <View key={r.key} accessible accessibilityRole="text" accessibilityLabel={spoken} style={[s.row, indent(depth)]} testID={`space-row-${r.key}`}>
          {inside}
        </View>
      );
    }
    return (
      <HapticPressable
        key={r.key}
        intent="light"
        onPress={() => onOpen(to)}
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityState={{ selected: active }}
        style={[s.row, indent(depth), active && s.active]}
        testID={`space-row-${r.key}`}
      >
        {inside}
      </HapticPressable>
    );
  };
  /** A locked section: the lock in its chevron's place, the reason under its title, nothing under it but the card. */
  const lockedSection = (sec: SpaceSection, lock: SpaceLock, depth: number): React.ReactElement => {
    const open = !!shown[sec.key];
    return (
      <View key={sec.key}>
        <HapticPressable
          intent="light"
          onPress={() => setShown((m) => ({ ...m, [sec.key]: !open }))}
          accessibilityRole="button"
          accessibilityLabel={`${sec.title}, section, ${LOCKED.title}, ${LOCKED.reason(lock)}`}
          accessibilityHint={LOCKED.hint}
          accessibilityState={{ expanded: open }}
          style={[s.header, s.lockedHead, indent(depth)]}
          testID={`space-section-${sec.key}`}
        >
          <Ionicons name="lock-closed-outline" size={16} color={c.head} />
          <View style={s.lockedText}>
            <Text style={[s.headText, s.lockedTitle, { color: c.head }]}>{sec.title}</Text>
            {why(lock)}
          </View>
        </HapticPressable>
        {open ? card(sec.key, lock, true, headTextLeft(depth)) : null}
      </View>
    );
  };
  const section = (sec: SpaceSection, depth: number): React.ReactElement => {
    if (sec.lock) return lockedSection(sec, sec.lock, depth);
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
  // LOCKED-SECTIONS-M (GOAL s3 .r3, .why, .xc): the row and header top-aligned, the reason a 13 pt line under the name.
  lockedRow: { alignItems: 'flex-start' },
  lockedIcon: { minHeight: 22, justifyContent: 'center' },
  lockedText: { flex: 1, minWidth: 0 },
  lockedName: { ...typography.h4, fontFamily: 'Inter_400Regular' },
  lockedHead: { alignItems: 'flex-start', paddingVertical: 8 },
  lockedTitle: { flex: 0 },
  why: { flexDirection: 'row', alignItems: 'flex-start', gap: 5, marginTop: 3 },
  whyIcon: { marginTop: 2 },
  whyText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18 },
  // The GOAL's 700 is a face the app does not load (fontsLoaded guard): the app's bold, 600, as s.bold.
  whyLead: { fontFamily: 'Inter_600SemiBold' },
  card: { marginRight: 16, marginBottom: 10, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, gap: 10 },
  cardLine: { ...typography.bodySmall },
  way: { minHeight: layout.touchMin, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5 },
  wayText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20 },
});
