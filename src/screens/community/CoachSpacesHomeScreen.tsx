/**
 * CoachSpacesHomeScreen (rebuilt by COACH-COMMUNITY-HOME-M to the goal pictures coach_1_home and coach_2_first_day, #ALM-E202,
 * after the owner's "slack looks sleek and amazing - this has tons of excess garbage going on specific to tgp", #DYN-E88):
 * the coach Community stack's first page, whatever the client's switches say (COACH-OLD-PAGES-M).
 *
 * The masthead: the community's letter, its name and a small chevron are one button, and behind it slides up everything that
 * is not a space (CoachHomeSheets: Community name, Inbox, Direct messages, Events, Start a challenge, Reports, Edit layout);
 * Search (CoachSearchButton); under them Home, Activity and, while the community has a challenge, Challenges
 * (HomeActivitySwitch). No Back: the page is the first of its tab.
 *
 * Challenges (CHALLENGE-DOOR): the row and the tab stand only where a challenge can be started (useChallengesPlace). Who starts
 * one comes back to the tab, where it stands then.
 *
 * Home is one plain list, on the coach's first day too: Client messages, the door to the client chats, while the Messages
 * tab opens this page (chatOpensSpaces; the tab's own number, read again when the page comes to the front and on a pull,
 * readUnreadAgain); Reports while one waits or their number could not be read; SPACES with the plus for New space; then the
 * coach's own sections (coachHomeList), each folding. A press and hold on a space, or its screen reader actions, offers its
 * settings, who has access and a public one's invite (PublicInviteSheet, which New space also opens through `invite`, once).
 *
 * The name is the community's own, whole at every size: one line at 28, smaller down to 22, then more lines. Nobody has
 * chosen one yet (the server's `named`; an older server sends "Community"): "Sam's community". Until it is read a still bar
 * stands there and the tile holds no letter (203-D70 (3)); a failed read says "Community" with an empty tile. Its coach
 * changes it in CommunityNameSheet (COACH-COMMUNITY-NAME-M), while the server says whether one was chosen (`named`).
 *
 * Counts (D10C-OP1, KT-2, its REGISTRY row in memberContentAccess.test.tsx): Reports is the report queue's length; Inbox the
 * rows of the inbox's first server page less the people the coach blocks, at once by the Inbox page's own rule, and
 * dropAuthorFromCoachInbox drops a banned author's rows with no new read. A failed count leaves only its number out. The
 * numbers of the spaces and of Inbox rise while the page stands open (useReadAgain; Activity has its own rule, in
 * useCommunityActivity); only a pull turns the wheel at the top.
 *
 * States: the first read is the still skeleton alone; a failed one keeps Client messages and says so with Try again, and an
 * error tick when that fails too; a failed refresh keeps the rows. A space the Home has not drawn before carries a leaf left
 * edge for 2 s. The create's provisional row opens nothing until the server's row replaces it.
 */
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../components/HapticPressable';
import { ForestStatusBar } from '../../components/StatusBarBand';
import CoachSearchButton, { useCanSearch } from './CoachSearchButton';
import { Monogram } from '../../components/community/SpaceTree';
import HomeActivitySwitch, { type HomeTab } from '../../components/community/HomeActivitySwitch';
import CoachGlyph from '../../components/community/coach/CoachGlyph';
import { CoachHomeSheet, homeMenu, type SheetRow } from '../../components/community/coach/CoachHomeSheets';
import { CoachRow, SectionLine } from '../../components/community/coach/CoachSpaceRow';
import CommunityNameSheet, { type NameNow } from '../../components/community/coach/CommunityNameSheet';
import PublicInviteSheet from '../../components/community/coach/PublicInviteSheet';
import { tileLetter } from '../../components/community/tileLetter';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { fitShare } from '../../ui/text/FitText';
import { featureFlags } from '../../config/featureFlags';
import { coachCommunityKeys, useCoachCohorts, useCoachFlagged, useCoachInbox } from '../../hooks/useCoachCommunity';
import { communityKeys, useCommunityMe, useCommunityWorkspace } from '../../hooks/useCommunity';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useNextWindow } from '../../hooks/useNextWindow';
import CoachActivityTab, { useActivityCount } from './CoachActivityTab';
import CoachChallengesTab from './CoachChallengesTab';
import { useChallengesPlace, useCoachChallengeList } from '../../hooks/useCoachChallenges';
import type { CoachCohort, CoachInboxPage } from '../../api/coachCommunityApi';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { forestPop as fp, layout, typography } from '../../theme/tokens';
import { firstNameFor } from '../../utils/userName';
import type { CoachCommunityNav, CoachCommunityRoute } from './coachCommunityNavTypes';
import { homeTree, useReadAgain } from './coachHomeList';
import { INDENT, MAX_LEVEL, isSection, visibleRows, type TreeRow } from './coachSpaceTree';
import { chatOpensSpaces, CoachUnread, onMessagesTap, openClientMessages, readUnreadAgain } from '../../navigation/coachInbox';

const FRESH_MS = 2000;
/** The masthead's sides, its tile and its button, the gap between them, and the chevron with its gap. */
const SIDE = 20, TILE = 44, GAP = 12, MORE = 16, MORE_GAP = 6;
/** The least size the name is drawn at, and how far it grows with the phone's text size. */
const NAME_LEAST = 22, NAME_MAX = 1.3;
/** The key of SPACES among the folded sections. */
const SPACES = 'spaces';

/** useCreateCohort's row, drawn before the server has answered. */
const provisional = (c: CoachCohort) => c.id.startsWith('optimistic:');
/** The server's count stops at 99, so 99 may be more: 100 here, drawn "99+". */
const newIn = (c: CoachCohort) => ((c.unread_count ?? 0) >= 99 ? 100 : c.unread_count ?? 0);

/** What a press and hold on a space offers; a screen reader's actions on the row are the same. */
const heldRows = (c: CoachCohort): SheetRow[] => [
  { key: 'settings', icon: 'gear', words: 'Space settings' },
  { key: 'access', icon: 'people', words: 'Who has access' },
  ...(c.visibility === 'public' ? [{ key: 'invite', icon: 'link', words: `Invite to ${c.name}` } as const] : []),
];

function spoken(c: CoachCohort): string {
  const n = newIn(c);
  const news = n === 0 ? null : n === 1 ? '1 new message' : n > 99 ? '99 or more new messages' : `${n} new messages`;
  return [c.name, c.visibility === 'public' ? 'Public' : null, news].filter(Boolean).join(', ');
}

/** `beside`: what else stands on its line. */
function CommunityName({ children, beside }: { children: string; beside: number }): React.ReactElement {
  const { width, fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, NAME_MAX);
  const share = fitShare(width - 2 * SIDE - beside, scale, [[children, s.name]]);
  const oneLine = s.name.fontSize * scale * share >= NAME_LEAST;
  // Too long for one line at 22: as many lines as it needs, never dots.
  const size = oneLine ? s.name.fontSize * share : NAME_LEAST / scale;
  return (
    <Text numberOfLines={oneLine ? 1 : undefined} maxFontSizeMultiplier={NAME_MAX} testID="coach-home-name-text"
      style={[s.name, { fontSize: size, lineHeight: (size * s.name.lineHeight) / s.name.fontSize }]}>
      {children}
    </Text>
  );
}

function ClientMessagesRow(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const unread = useContext(CoachUnread) ?? 0;
  return (
    <CoachRow icon="chat" name="Client messages" wrap count={unread} onPress={() => openClientMessages(navigation)} testID="coach-home-client-messages"
      label={unread > 0 ? `Open client messages, ${unread > 99 ? '99+' : unread} new` : 'Open client messages'} />
  );
}

/** Ids the Home has not drawn before, once its first list is in: each set is fresh for FRESH_MS (one timer per set). */
function useFreshIds(list: CoachCohort[] | undefined): ReadonlySet<string> {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!list) return;
    const added = seen.current ? list.map((c) => c.id).filter((id) => !seen.current?.has(id)) : [];
    seen.current = new Set([...(seen.current ?? []), ...list.map((c) => c.id)]);
    if (added.length > 0) setFresh(new Set(added));
  }, [list]);
  useEffect(() => {
    if (fresh.size === 0) return undefined;
    const t = setTimeout(() => setFresh(new Set()), FRESH_MS);
    return () => clearTimeout(t);
  }, [fresh]);
  return fresh;
}

export default function CoachSpacesHomeScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const cohorts = useCoachCohorts();
  const flagged = useCoachFlagged();
  const inbox = useCoachInbox();
  const blocked = useBlockedUsersStore((st) => st.blocked);
  const me = useCommunityMe();
  const workspaceId = me.data?.feature_flag_state === 'enabled' ? (me.data.workspace_id ?? null) : null;
  const workspace = useCommunityWorkspace(workspaceId);
  const coach = useCurrentUser();
  const activity = useActivityCount();
  const canSearch = useCanSearch();
  const fresh = useFreshIds(cohorts.data);

  // Home first on every open and on every tap on Messages, from the top (the page stays mounted under its tab; #ALM-E146).
  const place = useChallengesPlace(cohorts.data);
  const { challenges, readAgain: readChallenges } = useCoachChallengeList(place);
  const [asked, setTab] = useState<HomeTab>('home');
  const tab = asked === 'challenges' && challenges.length === 0 ? 'home' : asked;
  const page = useRef<ScrollView>(null);
  useEffect(() => {
    const showSpaces = () => {
      setTab('home');
      page.current?.scrollTo?.({ y: 0, animated: true });
    };
    onMessagesTap.add(showSpaces);
    return () => { onMessagesTap.delete(showSpaces); };
  }, []);
  useFocusEffect(useCallback(() => { readUnreadAgain(); }, []));
  const readNumbers = () => { void cohorts.refetch(); void inbox.refetch(); };
  useReadAgain(me.data?.unread?.cohort_messages, readNumbers, () => { readNumbers(); void flagged.refetch(); void readChallenges(); });

  const menu = useNextWindow<true>();
  const renaming = useNextWindow<NameNow>();
  const held = useNextWindow<CoachCohort>();
  const [inviting, setInviting] = useState<{ cohortId: string; name: string } | null>(null);
  const invite = useRoute<CoachCommunityRoute<'CoachCommunityHome'>>().params?.invite;
  useEffect(() => {
    if (!invite) return;
    setInviting(invite);
    navigation.setParams({ invite: undefined });
  }, [invite, navigation]);

  const loading = cohorts.isLoading;
  const failed = !loading && cohorts.data === undefined;
  const reports = Array.isArray(flagged.data) ? flagged.data.length : null;
  const firstPage = inbox.data ? qc.getQueryData<InfiniteData<CoachInboxPage>>(coachCommunityKeys.inbox())?.pages[0]?.items ?? [] : [];
  const blockedIds = new Set(blocked.map((b) => b.id));
  const waiting = { inbox: firstPage.filter((i) => !blockedIds.has(i.client_user_id)).length, reports: reports ?? 0 };

  const read = failed ? undefined : workspace.data;
  const title = read?.name.trim() || 'Community';
  const unnamed = read != null && (typeof read.named === 'boolean' ? !read.named : title === 'Community');
  const first = unnamed ? firstNameFor(coach) : null;
  const name = first ? `${first}'s community` : title;
  const naming = loading || (!failed && (me.isLoading || workspace.isLoading));
  const letter = read && !naming ? tileLetter(name) : '';
  // An older server sends no `named` and cannot save a name; only the community's own coach may.
  const now: NameNow | null = typeof read?.named !== 'boolean' || read.access !== 'owner' ? null
    : { named: read.named, text: read.named ? title : typeof read.suggested_name === 'string' ? read.suggested_name : '' };

  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const fold = (id: string) => setFolded((was) => {
    const next = new Set(was);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const tree = homeTree(cohorts.data ?? []);
  const inNoSection = (r: TreeRow) => r.level === 1 && !isSection(r.cohort);
  const news = (rows: readonly TreeRow[]) => rows.reduce((sum, r) => sum + newIn(r.cohort), 0);

  const openSpace = (c: CoachCohort) => {
    if (provisional(c)) return;
    if (featureFlags.communitySpaceChat) navigation.navigate('CommunitySpaceChat', { cohortId: c.id });
    else navigation.navigate('CoachCommunityCohortDetail', { cohortId: c.id, cohortName: c.name });
  };
  const pickHeld = (c: CoachCohort, what: string) => {
    if (what === 'invite') setInviting({ cohortId: c.id, name: c.name });
    else navigation.navigate(what === 'access' ? 'CoachSpaceAccess' : 'CoachCommunityCohortDetail', { cohortId: c.id, cohortName: c.name });
  };
  const [pulled, setPulled] = useState(false);
  const refresh = () => {
    setPulled(true);
    void Promise.all([cohorts.refetch(), readChallenges()]).finally(() => setPulled(false));
    void flagged.refetch();
    void inbox.refetch();
    void me.refetch();
    if (workspaceId != null) void workspace.refetch();
    void qc.invalidateQueries({ queryKey: [...communityKeys.all, 'dms'] });
    activity.refetch();
    readUnreadAgain();
  };
  const retry = async () => {
    const r = await cohorts.refetch();
    if (r.isError) void HapticService.error();
  };

  const row = (r: TreeRow) => {
    const c = r.cohort;
    // A section's rows stand under it; a section inside a section steps in, and its rows with it.
    const indent = INDENT * Math.min(MAX_LEVEL - 1, isSection(c) ? r.level - 1 : Math.max(0, r.level - 2));
    if (isSection(c)) {
      return (
        <SectionLine key={c.id} title={c.name} open={!folded.has(c.id)} indent={indent} hidden={news(tree.filter((x) => x.ancestors.includes(c.id)))}
          onPress={() => fold(c.id)} testID={`coach-home-section-${c.id}`} />
      );
    }
    const offers = provisional(c) ? undefined : heldRows(c);
    return (
      <CoachRow key={c.id} icon={c.kind === 'announcement' ? 'speaker' : c.visibility === 'public' ? 'globe' : 'hash'} name={c.name} label={spoken(c)}
        count={newIn(c)} indent={indent} fresh={fresh.has(c.id)} onPress={() => openSpace(c)} onHold={offers && (() => held.open(c))}
        actions={offers?.map((o) => ({ name: o.key, label: o.words }))} onAction={offers && ((what) => pickHeld(c, what))} testID={`coach-home-space-${c.id}`} />
    );
  };

  let body: React.ReactNode;
  if (loading) {
    body = (
      <View accessible accessibilityLabel="Loading your community" accessibilityState={{ busy: true }} testID="coach-home-loading">
        {[60, 78, 70, 86, 62, 74].map((pct) => (
          <View key={pct} style={s.skRow}>
            <View style={s.skIcon} />
            <View style={s.room}><View style={[s.skBar, { width: `${pct}%` }]} /></View>
          </View>
        ))}
      </View>
    );
  } else if (tab === 'activity') {
    body = <CoachActivityTab />;
  } else if (tab === 'challenges') {
    body = <CoachChallengesTab challenges={challenges} refreshing={pulled} onRefresh={refresh} />;
  } else {
    body = (
      <ScrollView ref={page} contentContainerStyle={s.list} testID="coach-home-list"
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={fp.forest} />}>
        {chatOpensSpaces() ? <ClientMessagesRow /> : null}
        {waiting.reports > 0 || (reports === null && flagged.isError) ? (
          <CoachRow icon="flag" name="Reports" wrap count={waiting.reports} onPress={() => navigation.navigate('CoachCommunityModeration')} testID="coach-home-reports"
            label={waiting.reports > 0 ? `Open community reports, ${waiting.reports} waiting for review` : 'Reports'} />
        ) : null}
        {failed ? (
          <View style={s.error} testID="coach-home-error">
            <View style={s.errorTile}>
              <Ionicons name="cloud-offline-outline" size={30} color={fp.forest} />
            </View>
            <Text style={s.errorText}>Your community did not load. Check your connection, then try again.</Text>
            <PrimaryButton label="Try again" onPress={() => void retry()} style={s.retry} testID="coach-home-retry" />
          </View>
        ) : (
          <>
            <View>
              <SectionLine title="Spaces" open={!folded.has(SPACES)} hidden={news(tree.filter(inNoSection))} clear={TILE - 10} onPress={() => fold(SPACES)} testID="coach-home-spaces" />
              <HapticPressable intent="light" onPress={() => navigation.navigate('CoachCommunityNewSpace')} accessibilityRole="button" accessibilityLabel="New space"
                containerStyle={s.plusPlace} style={s.plus} testID="coach-home-new-space">
                <CoachGlyph name="plus" size={22} weight={1.9} color={fp.forest} />
              </HapticPressable>
            </View>
            {folded.has(SPACES) ? null : tree.filter(inNoSection).map(row)}
            {visibleRows(tree, folded).filter((r) => !inNoSection(r)).map(row)}
          </>
        )}
      </ScrollView>
    );
  }

  return (
    <View style={s.page} testID="coach-home">
      <ForestStatusBar />
      <View style={[s.masthead, { paddingTop: insets.top + 6 }]}>
        <View style={s.titleRow}>
          <HapticPressable intent="light" onPress={() => menu.open(true)} accessibilityRole="button" accessibilityLabel={`${naming ? 'Community' : name}, more`}
            containerStyle={s.room} style={s.nameRow} testID="coach-home-name">
            {failed ? null : (
              <View style={s.tile}>
                <Monogram name={letter.length > 1 ? '' : letter} size={TILE} well />
                {/* Monogram draws one unit of a sign, half a flag. Such a sign stands over its tile until Monogram uses tileLetter. */}
                {letter.length > 1 ? <Text style={s.sign} maxFontSizeMultiplier={1} accessibilityElementsHidden importantForAccessibility="no">{letter}</Text> : null}
              </View>
            )}
            {naming ? <View style={s.skName} testID="coach-home-name-loading" />
              : <CommunityName beside={(failed ? 0 : TILE + GAP) + MORE_GAP + MORE + (canSearch ? GAP + TILE : 0)}>{name}</CommunityName>}
            <View><CoachGlyph name="down" size={MORE} weight={2} color={fp.onDeepMuted} /></View>
          </HapticPressable>
          <CoachSearchButton />
        </View>
        {loading ? <View style={s.skTrack} testID="coach-home-switch-loading" />
          : <HomeActivitySwitch value={tab} onChange={setTab} count={activity.count} idPrefix="coach-home" challenges={challenges.length > 0} />}
      </View>
      <View style={s.room}>{body}</View>
      <CoachHomeSheet id="coach-home-menu" sheet={menu} rows={homeMenu(navigation.getState()?.routeNames ?? [], waiting, now ? name : undefined, place !== null)}
        onPick={(r) => { if (r.key === 'challenge') setTab('challenges'); if (r.to) navigation.navigate(r.to); else if (now) renaming.open(now); }} />
      <CommunityNameSheet sheet={renaming} workspaceId={workspaceId} />
      <CoachHomeSheet id="coach-home-held" sheet={held} title={held.of?.name} rows={held.of ? heldRows(held.of) : []} onPick={(r) => { if (held.of) pickHeld(held.of, r.key); }} />
      {inviting ? <PublicInviteSheet cohortId={inviting.cohortId} name={inviting.name} onClose={() => setInviting(null)} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: fp.surface },
  masthead: { backgroundColor: fp.deep, paddingHorizontal: SIDE, paddingBottom: 14, gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: GAP, minHeight: layout.touchMin },
  nameRow: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: MORE_GAP },
  tile: { marginRight: GAP - MORE_GAP },
  sign: { position: 'absolute', width: TILE, lineHeight: TILE, fontSize: 24, textAlign: 'center', color: fp.gold },
  name: { flexShrink: 1, fontFamily: 'CormorantGaramond_400Regular', fontSize: 28, lineHeight: 36, color: fp.onDeep },
  room: { flex: 1 },
  list: { paddingBottom: 24 },
  plusPlace: { position: 'absolute', right: 10, top: 4 },
  plus: { width: TILE, height: TILE, alignItems: 'center', justifyContent: 'center' },
  error: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 40, gap: 16 },
  errorTile: { width: 64, height: 64, borderRadius: 16, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  errorText: { ...typography.body, color: fp.ink, textAlign: 'center' },
  retry: { alignSelf: 'stretch' },
  skName: { height: 22, width: '55%', flexShrink: 1, borderRadius: 8, backgroundColor: fp.well },
  skTrack: { height: 52, borderRadius: 12, backgroundColor: fp.well },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: SIDE },
  skIcon: { width: 20, height: 20, borderRadius: 6, backgroundColor: fp.sage },
  skBar: { height: 14, borderRadius: 7, backgroundColor: fp.sage },
});
