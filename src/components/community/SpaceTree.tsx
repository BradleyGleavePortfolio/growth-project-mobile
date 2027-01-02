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
 * CLIENT-COMMUNITY-HOME-M (#DYN-E90; the goal pictures client_1_home and client_5_drawer): one line a row, 46 high, with a
 * drawn icon (SpaceGlyph), the name and at most one thing at the right. Leaderboard says "Private" only while the server
 * says the client does not share; Challenges stands under its space; a space on Mute all is quiet. What the server does
 * not send draws nothing.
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
import { isRefused } from '../../lib/refusedRead';
import { HapticService } from '../../ui/haptics/haptics.service';
import { startSpaceOutbox } from './space-chat/spaceChatOutbox';
import { brand, colors, forestPop as fp, layout, neutral, typography } from '../../theme/tokens';
import type { CommunityNav } from '../../screens/community/communityNavTypes';
import type { CommunityLockedRow } from '../../api/communityApi';
import type { CommunityChallenge } from '../../api/communityChallengesApi';
import { useCommunityChallenges } from '../../hooks/useCommunityChallenges';
import { LeftSpaceRow } from './SpaceLeftRows';
import { splitCohorts } from './space-chat/leaveMute';
import { foldCount, isSection, layerSpaces, placeUnder } from './spaceLayers';
import SpaceGlyph, { type GlyphName } from './SpaceGlyph';
import { firstNameOrNull, YOUR_COACH, atStart } from '../../utils/userName';
import { MEMBER } from '../../api/memberName';

export type SpaceTarget =
  | { kind: 'space'; id: string }
  | { kind: 'coach' }
  | { kind: 'route'; name: 'Leaderboard' | 'CommunityClassroom' | 'CommunityChallenges' | 'CommunityDmList' }
  | { kind: 'packages' };

type IconName = GlyphName;
/** LOCKED-SECTIONS-M: why she cannot open it, and her coach's first name (or YOUR_COACH), which every one of its words uses. */
export type SpaceLock = { coach: string } & ({ by: 'package'; pkg: string } | { by: 'coach' });
/** `meta` follows the name; `chip` is a tag, `note` quiet words at the right ("7 of 12"); `muted`: on Mute all, so its number calls nobody. */
export interface SpaceRow { key: string; label: string; icon: IconName; meta?: string; chip?: string; note?: string; badge?: number; muted?: boolean; target: SpaceTarget; left?: boolean; lock?: SpaceLock }
/** A header and what it holds. `layer`: one of the coach's own sections (COMMUNITY-TREE-LAYERS-M), whose rows sit one
 *  step in and which may hold inner sections. `lock`: one she cannot open (LOCKED-SECTIONS-M), holding nothing. */
export interface SpaceSection { key: string; title: string; rows: SpaceItem[]; layer?: boolean; lock?: SpaceLock }
export type SpaceItem = SpaceRow | SpaceSection;

/** SC-BE2 caps a space's count at 99, meaning 99 or more: drawn "99+" like any count over 99. */
const spaceBadge = (n: number | undefined) => (n != null && n >= 99 ? 100 : n);
/** The Direct messages section's key and title, for useSpaceTree's sections and SpaceTree's `dmsEnd`. */
const DMS = { key: 'dms', title: 'Direct messages' };
/** Home's door to every direct message: the last row of that section (Home draws it, the drawer's drawing has none). */
const ALL_MESSAGES: SpaceRow = { key: 'all-messages', label: 'All messages', icon: 'people', target: { kind: 'route', name: 'CommunityDmList' } };

/** What newer servers add to an answer (names, a space's mute state, the client's own progress): read as unknown, so an
 *  older server, which sends none of it, draws none of it. */
const extra = (row: object | undefined, key: string): unknown => (row as Record<string, unknown> | undefined)?.[key];
const count = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
/** The challenge the row speaks of, of those the client can see: joined and running, the first to end; else the first running
 *  one. `note` is the client's own progress in it, only when the server sends one with a goal. */
function leadChallenge(list: readonly CommunityChallenge[]): { spaceId: string | null; note?: string } | null {
  const ends = (c: CommunityChallenge) => (c.ends_at ? Date.parse(c.ends_at) : Number.MAX_SAFE_INTEGER);
  const running = list.filter((c) => c.status === 'active' && ends(c) > Date.now()).sort((a, b) => ends(a) - ends(b));
  const mine = running.find((c) => extra(c, 'my_participation'));
  const lead = mine ?? running[0] ?? list[0];
  if (!lead) return null;
  const part = (mine ? extra(mine, 'my_participation') : undefined) as object | undefined;
  const [done, of] = [extra(part, 'progress_value'), extra(part, 'target_value')];
  return { spaceId: lead.cohort_id, note: typeof done === 'number' && typeof of === 'number' && of > 0 ? `${count(done)} of ${count(of)}` : undefined };
}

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

const SHARING = ['community', 'home', 'leaderboard-sharing'] as const;
/** The community's own name (useCommunityWorkspace), for every community. */
const TITLE = ['community', 'workspace'] as const;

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
    // The client may come back from sharing the score, or from hiding it; and this page stays open under its tab, so a
    // name the coach saved meanwhile is read here too, once for each return.
    if (back) for (const queryKey of [SHARING, TITLE]) void qc.invalidateQueries({ queryKey });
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
  // Whether the client shares the score on the Leaderboard; null when the server does not say. Never an answer from an
  // earlier start, so nobody who shares reads "Private".
  const sharing = useQuery({
    queryKey: [...SHARING, coachId],
    enabled: coachId != null,
    staleTime: 60_000,
    meta: { persist: false },
    queryFn: async () => {
      const on = (await api.get<{ viewer?: { is_opted_in?: unknown } }>('/me/leaderboard')).data?.viewer?.is_opted_in;
      return typeof on === 'boolean' ? on : null;
    },
  });
  // Asked again each time the page is back in front, so a challenge started meanwhile shows (#203-E222).
  const challenges = useCommunityChallenges(workspaceId, focused).data?.pages.flatMap((p) => p.challenges) ?? [];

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
  const icon = (c: Layer): IconName => (c.kind === 'announcement' ? 'speaker' : extra(c, 'visibility') === 'public' ? 'globe' : 'hash');
  const layers = layerSpaces<Layer>(
    [...list.filter((c) => c.kind === 'section'), ...shut.filter((c) => c.kind === 'section')],
    [...rows.in, ...shut.filter((c) => c.kind !== 'section')],
    (c): SpaceRow => (c.lock
      ? { key: c.id, label: c.name, icon: icon(c), lock: c.lock, target: wayIn(c.lock) }
      : { key: c.id, label: c.name, icon: icon(c), badge: spaceBadge(c.unread_count), muted: extra(c, 'notify_mode') === 'mute_all', target: { kind: 'space', id: c.id } }));
  const spaces: SpaceRow[] = layers.top;
  if (coachId) spaces.push({ key: 'leaderboard', label: 'Leaderboard', icon: 'bars', chip: sharing.data === false ? 'Private' : undefined, target: { kind: 'route', name: 'Leaderboard' } });
  // Challenges stands under the space its challenge belongs to; one for everybody, or of a space not listed, here.
  const lead = leadChallenge(challenges);
  const challengeRow: SpaceRow | null = lead ? { key: 'challenges', label: 'Challenges', icon: 'flag', note: lead.note, target: { kind: 'route', name: 'CommunityChallenges' } } : null;
  const placed = challengeRow && lead?.spaceId ? placeUnder([{ key: 'spaces', title: 'Spaces', rows: spaces }, ...layers.sections], lead.spaceId, challengeRow) : null;
  if (challengeRow && !placed) spaces.push(challengeRow);
  // LEARN-SOON-M (#203-E216, D126): no coach can write a lesson yet, so the row comes with Learn (learnHub).
  if (featureFlags.communityClassroom && featureFlags.learnHub) spaces.push({ key: 'classroom', label: 'Classroom', icon: 'book', target: { kind: 'route', name: 'CommunityClassroom' } });
  const dms: SpaceRow[] = coachId && coachChat.known && !coachChat.closed
    ? [{ key: 'coach', label: first || 'Your coach', meta: first ? 'Your coach' : undefined, icon: 'chat', badge: coachUnread.data ?? 0, target: { kind: 'coach' } }]
    : [];
  const sections: SpaceSection[] = [
    ...(placed ?? [{ key: 'spaces', title: 'Spaces', rows: spaces }, ...layers.sections]),
    { ...DMS, rows: dms },
  ].filter((sec) => sec.rows.length > 0 || sec.lock); // a locked section holds nothing and is still drawn
  if (rows.left.length) sections.push({ key: 'left', title: 'Spaces you left', rows: rows.left.map((c): SpaceRow => ({ key: c.id, label: c.name, icon: 'hash', left: true, target: { kind: 'space', id: c.id } })) });

  const retry = async () => {
    const results = await Promise.all([me.isError ? me.refetch() : null, cohorts.isError ? cohorts.refetch() : null]);
    if (results.some((r) => r?.isError)) void HapticService.error();
  };
  // The name on top: the coach's own. While it is still the one from set-up (`named` false; an older server sends no
  // `named`, and that name is "Community"), it is the coach's: "Sam's community", gone with a closed coaching chat like
  // every other use of the coach's name. A server that sends `coach` has the whole answer (null: no name saved, or a
  // block); an older one leaves it to the read beside it. An address and the server's "Member" are no names.
  const title = workspace.data?.name.trim() || 'Community';
  const named = extra(workspace.data, 'named');
  const unnamed = workspace.data != null && (typeof named === 'boolean' ? !named : title === 'Community');
  const sent = extra(workspace.data, 'coach') as object | null | undefined;
  const given = sent === undefined ? first : extra(sent ?? undefined, 'first_name');
  const owner = coachChat.closed || typeof given !== 'string' || given.includes('@') || given === MEMBER ? null : firstNameOrNull(given);
  return {
    name: !unnamed ? title : owner && coachChat.known ? `${owner}'s community` : 'Community',
    /** The name is still being read: a page says nothing rather than a name that then changes. */
    naming: workspace.isLoading || (unnamed && (!coachChat.known || (sent === undefined && !coachChat.closed && coachName.isLoading))),
    hasChallenge: challenges.length > 0,
    sections,
    /** Her coach row has its answer (useCoachChatClosed `known`: the saved block list and the thread read; true with no coach). */
    coachKnown: coachChat.known,
    loading: me.isLoading || cohorts.isLoading,
    // The first read, or the server's own no (CommunityDmListScreen's rule): a later read that is lost leaves what is drawn.
    failed: [me, cohorts].some((q) => q.isError && (!q.data || isRefused(q.error))),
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
    // The coach's chat opens over this page, so Back leads here (BACK-TO-ORIGIN-M). FIX-LSM-1 (LS-1067 B1): You is a lazy
    // tab; `initial: false` keeps its menu under the packages when that tab was never opened.
    if (t.kind === 'coach') root.navigate('Messages');
    else if (t.kind === 'packages') root.navigate('MoreTab', { screen: 'ClientPackages', initial: false });
    else if (t.kind === 'route') root.navigate(t.name);
    else if (featureFlags.communitySpaceChat && replaceSpace) nav.replace('CommunitySpaceChat', { cohortId: t.id });
    else if (featureFlags.communitySpaceChat) nav.navigate('CommunitySpaceChat', { cohortId: t.id });
    else if (replaceSpace) nav.replace('CommunitySpace', { space: 'cohort', cohortId: t.id });
    else nav.navigate('CommunitySpace', { space: 'cohort', cohortId: t.id });
  };
}

/** The community's letter in gold (the coach's colour) on a forest tile. */
export function Monogram({ name, size = 44, well = false }: { name: string; size?: number; /** It stands on a green top. */ well?: boolean }): React.ReactElement {
  return (
    <View style={[s.tile, well && s.tileWell, { width: size, height: size, borderRadius: size < 44 ? 10 : 12 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={[s.letter, { fontSize: Math.round(size * 0.585), lineHeight: size * 0.75 }]} maxFontSizeMultiplier={1}>
        {(Array.from(name)[0] ?? '').toUpperCase()}
      </Text>
    </View>
  );
}

/** One step in per section inside a section, for its header and its rows (GOAL 6); the server keeps layers to 3 levels
 *  (#C6S2-LAYERS-DEPTH), and a deeper row (a bad link) draws at the third level's step. */
const STEP = 18;
// LOCKED-SECTIONS-M (GOAL s3): the reason in n700 (6.9:1 on the page) with "Locked for you" in charcoal. The open row is
// a white card with a sage line, as every card of these pages (CLIENT-COMMUNITY-HOME-M), with an outline button; in the
// drawer, its deep forest (GOAL .btn.sd).
const PAGE = {
  side: 20, head: brand[500], text: fp.ink, strong: fp.ink, meta: fp.n700, icon: fp.forest, edge: fp.sageLine, chipText: fp.forest,
  badge: { borderWidth: 1, borderColor: fp.moss, paddingHorizontal: 5 }, quiet: { backgroundColor: fp.sage }, quietText: fp.n700, muted: fp.n700,
  why: fp.n700, whyLead: colors.charcoal, card: { borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  cardText: fp.ink, wayBg: fp.surface, wayEdge: fp.forest, wayText: fp.forest,
};
const DEEP = {
  side: 16, head: fp.onDeepMuted, text: fp.onDeepMuted, strong: fp.onDeep, meta: fp.onDeepMuted, icon: fp.onDeepMuted, edge: brand[400], chipText: fp.onDeepMuted,
  badge: null, quiet: { backgroundColor: fp.well }, quietText: fp.onDeep, muted: fp.onDeepMuted,
  why: fp.onDeepMuted, whyLead: fp.onDeep, card: { backgroundColor: fp.well }, cardText: fp.onDeep, wayBg: 'transparent', wayEdge: fp.onDeepMuted, wayText: fp.onDeep,
};
/** The drawn sizes of a row's icon and a header's chevron, and the gap after each. */
const ICON = 20, ICON_GAP = 12, CHEVRON = 14, CHEVRON_GAP = 8;

export function SpaceTree({ sections, deep = false, activeId, onOpen, dmsEnd, allMessages = false }: {
  sections: SpaceSection[];
  deep?: boolean;
  activeId?: string;
  onOpen: (t: SpaceTarget) => void;
  /** Drawn after Direct messages' rows; with no such section (her coach's chat closed), under its header alone. */
  dmsEnd?: React.ReactNode;
  /** The "All messages" row, last of Direct messages; it stands there without the coach's row too. */
  allMessages?: boolean;
}): React.ReactElement {
  const c = deep ? DEEP : PAGE;
  const indent = (depth: number) => ({ paddingLeft: c.side + Math.min(depth, 2) * STEP, paddingRight: c.side });
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  // LOCKED-SECTIONS-M: the locked rows opened in place (a second tap folds each).
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const drawn = (dmsEnd || allMessages) && !sections.some((sec) => sec.key === DMS.key) ? [...sections, { ...DMS, rows: [] }] : sections;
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
      <View style={[s.card, c.card, { marginLeft: left, marginRight: c.side }]} testID={`locked-open-${key}`}>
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
          <View style={s.lockedIcon}><SpaceGlyph name={r.icon} size={ICON} color={c.icon} /></View>
          <View style={s.lockedText}>
            <Text numberOfLines={1} style={[s.lockedName, { color: c.text }]}>{r.label}</Text>
            {why(lock)}
          </View>
        </HapticPressable>
        {open ? card(r.key, lock, false, indent(depth).paddingLeft + ICON + ICON_GAP) : null}
      </View>
    );
  };
  const row = (r: SpaceRow, depth: number): React.ReactElement => {
    if (r.lock) return lockedRow(r, r.lock, depth);
    if (r.left && r.target.kind === 'space') return <LeftSpaceRow key={r.key} id={r.target.id} label={r.label} deep={deep} onOpen={() => onOpen(r.target)} />;
    const active = r.target.kind === 'space' && r.target.id === activeId;
    const badge = r.badge ?? 0;
    const number = badge > 99 ? '99+' : badge;
    const strong = active || (badge > 0 && !r.muted);
    return (
      <HapticPressable
        key={r.key}
        intent="light"
        onPress={() => onOpen(r.target)}
        accessibilityRole="button"
        accessibilityLabel={[r.label, r.meta, r.chip, r.note, r.muted ? 'muted' : null, badge > 0 ? `${number} new` : null].filter(Boolean).join(', ')}
        accessibilityState={{ selected: active }}
        style={[s.row, indent(depth), active && s.active]}
        testID={`space-row-${r.key}`}
      >
        {active ? <View style={s.activeEdge} /> : null}
        <SpaceGlyph name={r.icon} size={ICON} color={active ? fp.leaf : c.icon} />
        <Text numberOfLines={1} style={[s.label, { color: r.muted ? c.muted : c.text }, strong && [s.bold, { color: c.strong }]]} testID={`space-name-${r.key}`}>
          {r.label}
          {r.meta ? <Text style={[s.meta, { color: c.meta }]}>{` · ${r.meta}`}</Text> : null}
        </Text>
        {r.chip ? (
          <View style={[s.chip, { borderColor: c.edge }]} testID={`space-tag-${r.key}`}>
            <SpaceGlyph name="lock" size={13} weight={2} color={c.chipText} />
            <Text style={[s.chipText, { color: c.chipText }]}>{r.chip}</Text>
          </View>
        ) : null}
        {r.note ? <Text style={[s.note, { color: c.meta }]} testID={`space-note-${r.key}`}>{r.note}</Text> : null}
        {r.muted ? <View testID={`space-muted-${r.key}`}><SpaceGlyph name="bellOff" size={18} color={c.muted} /></View> : null}
        {badge > 0 ? (
          <View style={[s.badge, r.muted ? c.quiet : c.badge]} testID={`space-row-${r.key}-badge`}>
            <Text style={[s.badgeText, r.muted && { color: c.quietText }]} maxFontSizeMultiplier={1.15}>{number}</Text>
          </View>
        ) : null}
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
          <Ionicons name="lock-closed-outline" size={CHEVRON} color={c.head} />
          <View style={s.lockedText}>
            <Text style={[s.headText, s.lockedTitle, { color: c.head }]}>{sec.title}</Text>
            {why(lock)}
          </View>
        </HapticPressable>
        {open ? card(sec.key, lock, true, indent(depth).paddingLeft + CHEVRON + CHEVRON_GAP) : null}
      </View>
    );
  };
  const section = (sec: SpaceSection, depth: number): React.ReactElement => {
    if (sec.lock) return lockedSection(sec, sec.lock, depth);
    const open = !closed[sec.key];
    // A coach's section, folded, says what is new under it (c01: "Weekly check-ins, 2 new").
    const n = sec.layer && !open ? foldCount(sec) : 0;
    const fold = n > 0 ? `${n > 99 ? '99+' : n} new` : null;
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
          <SpaceGlyph name={open ? 'down' : 'right'} size={CHEVRON} weight={2.2} color={c.head} />
          <Text style={[s.headText, { color: c.head }]}>{sec.title}</Text>
          {fold ? <Text style={[s.note, { color: c.meta }]}>{fold}</Text> : null}
        </HapticPressable>
        {open ? sec.rows.map((item) => (isSection(item) ? section(item, depth + 1) : row(item, depth))) : null}
        {open && sec.key === DMS.key ? dmsEnd : null}
        {open && sec.key === DMS.key && allMessages ? row(ALL_MESSAGES, depth) : null}
      </View>
    );
  };
  return <View>{drawn.map((sec) => section(sec, 0))}</View>;
}

const s = StyleSheet.create({
  tile: { backgroundColor: fp.forest, borderWidth: 1, borderColor: brand[500], alignItems: 'center', justifyContent: 'center' },
  tileWell: { backgroundColor: fp.well },
  letter: { fontFamily: 'CormorantGaramond_600SemiBold', color: fp.gold, marginBottom: 2 }, // its capital stands low in its line
  header: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: CHEVRON_GAP, paddingTop: 12, paddingBottom: 4 },
  headText: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, flex: 1 },
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: ICON_GAP, paddingVertical: 8 },
  active: { backgroundColor: fp.well },
  activeEdge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: fp.leaf },
  label: { fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, flex: 1, minWidth: 0 },
  bold: { fontFamily: 'Inter_600SemiBold' },
  meta: { fontFamily: 'Inter_400Regular' },
  note: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, fontVariant: ['tabular-nums'] },
  chip: { minHeight: 26, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 13, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 18 },
  badge: { minWidth: 24, minHeight: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: fp.leaf, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16, color: fp.ink },
  // LOCKED-SECTIONS-M (GOAL s3 .r3, .why, .xc): the row and header top-aligned, the reason a 13 pt line under the name.
  lockedRow: { alignItems: 'flex-start' },
  lockedIcon: { minHeight: 22, justifyContent: 'center' },
  lockedText: { flex: 1, minWidth: 0 },
  lockedName: { fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22 },
  lockedHead: { alignItems: 'flex-start', paddingVertical: 8 },
  lockedTitle: { flex: 0 },
  why: { flexDirection: 'row', alignItems: 'flex-start', gap: 5, marginTop: 3 },
  whyIcon: { marginTop: 2 },
  whyText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18 },
  // The GOAL's 700 is a face the app does not load (fontsLoaded guard): the app's bold, 600, as s.bold.
  whyLead: { fontFamily: 'Inter_600SemiBold' },
  card: { marginBottom: 10, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, gap: 10 },
  cardLine: { ...typography.bodySmall },
  way: { minHeight: layout.touchMin, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5 },
  wayText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20 },
});
