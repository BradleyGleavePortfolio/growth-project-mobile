/**
 * CoachSpacesHomeScreen (D10-BUILD-COMMUNITY; C6CHAT-S-V2 k01 with the Studio entry's Direct messages band, owner
 * #203-E25): the coach Community stack's first page while featureFlags.communityHomeV2 or communitySpaceChat is on (R1,
 * the client tab's own rule). With both off the stack keeps today's K2 page (CoachCommunityHomeScreen).
 *
 * Top to bottom: the deep masthead (Back with coachTabsV2, the monogram and "Community"); Client messages, the door to
 * the client chats, while the Messages tab opens this page (CLIENT-MESSAGES-ROW-M, owner #203-E227: the tab's own number,
 * never a read of its own; first on the welcome page too); Reports, Direct messages, Inbox and Events as rows (Inbox and Events are not drawn in k01: R2 keeps them so they stay one tap away); SPACES,
 * the coach's spaces in the server's order with who each is for (Clients, Package, Public; a 'members' or unknown
 * value draws no tag, R3); "+ New space". Search, Activity, layers, public invites and the welcome card are left out
 * (R4; each its own v1 row, 203-D62, #203-E124).
 *
 * Counts and the name (D10C-OP1, its KT-2 REGISTRY row in memberContentAccess.test.tsx): Reports shows the report
 * queue's length (CommunityReportsEntry's read); Inbox shows the rows of the inbox's first server page that the Inbox
 * page would draw (R9: never useCoachDashboard), so a client in my block store leaves the number at once by the Inbox
 * page's own rule, and dropAuthorFromCoachInbox (a block or a ban) drops that author's rows with no new read; loading
 * more pages on the Inbox never raises it. The masthead is the community's own name by the client Home's read, and
 * "Community" until it answers, when it fails, or with no workspace, on up to two lines as k01 draws it (203-D70 op 1);
 * the letter tile holds no letter until the name has answered (no "C" first). A failed queue, inbox
 * or name read leaves only that number or the name out; a pull re-reads them all.
 *
 * States: the first spaces read with nothing cached is the still s01 skeleton; a failed read with nothing to show keeps
 * the rows (none of them needs the spaces) and puts the s03 words and Try again where the spaces go, with an error
 * tick when the retry fails too; a failed refresh keeps the rows on screen. A row the Home has not drawn before (a new
 * space) carries a leaf left edge for 2 s, with no fill and no fade (one timer per set of new rows, so another change
 * to the list inside the 2 s never keeps it). The create's provisional row draws at once but opens nothing until the
 * server's row replaces it.
 *
 * COACH-PUBLIC-SPACE-M: a public space's Public tag opens its invite sheet (PublicInviteSheet, C6CHAT-S-V2 p1), and
 * its row offers the same as a VoiceOver action ("Invite to {space}"); the row itself still opens the space. After
 * New space's Create public space, the Home opens the sheet for the new space from its `invite` param, once.
 */
import React, { useContext, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../components/HapticPressable';
import { ForestStatusBar } from '../../components/StatusBarBand';
import CoachSearchButton from './CoachSearchButton';
import { Monogram } from '../../components/community/SpaceTree';
import PublicInviteSheet from '../../components/community/coach/PublicInviteSheet';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { featureFlags } from '../../config/featureFlags';
import CoachWelcomeHome, { isFirstRun } from './CoachWelcomeHome';
import { coachCommunityKeys, useCoachCohorts, useCoachFlagged, useCoachInbox } from '../../hooks/useCoachCommunity';
import { communityKeys, useCommunityMe, useCommunityWorkspace } from '../../hooks/useCommunity';
import HomeActivitySwitch, { type HomeTab } from '../../components/community/HomeActivitySwitch';
import CoachActivityTab, { useActivityCount } from './CoachActivityTab';
import type { CoachCohort, CoachInboxPage } from '../../api/coachCommunityApi';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { forestPop as fp, layout, lightTokens, schemeCard, typography } from '../../theme/tokens';
import type { CoachCommunityNav, CoachCommunityRoute } from './coachCommunityNavTypes';
import { membersLabel } from './CoachCommunityInboxScreen';
import CoachDmEntry from './coach-dm/CoachDmEntryRow';
import { chatOpensSpaces, CoachUnread, onMessagesTap, openClientMessages } from '../../navigation/coachInbox';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Tag = { label: string; icon: IconName; tone: 'outline' | 'pale' | 'deep' };

/** Who a space is for, as k01 draws it (R3: 'members' and any other value draw nothing). */
const TAGS: Record<string, Tag> = {
  clients: { label: 'Clients', icon: 'people-outline', tone: 'outline' },
  package: { label: 'Package', icon: 'cube-outline', tone: 'pale' },
  public: { label: 'Public', icon: 'globe-outline', tone: 'deep' },
};
const tagOf = (c: CoachCohort): Tag | null => (c.visibility ? TAGS[c.visibility] ?? null : null);
const FRESH_MS = 2000;

function Row({ icon, title, sub, subGreen, count, chevron, line, band, onPress, label, testID }: {
  icon: IconName; title: string; sub?: string; subGreen?: boolean; count?: number; chevron?: boolean; line?: boolean; band?: boolean; onPress: () => void; label: string; testID: string;
}): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[s.row, line && s.line, band && s.band]} testID={testID}>
      <Ionicons name={icon} size={band ? 22 : 24} color={fp.forest} />
      <View style={s.rowText}>
        <Text style={s.rowTitle}>{title}</Text>
        {sub ? <Text style={[s.rowSub, subGreen && s.subGreen]}>{sub}</Text> : null}
      </View>
      {count ? (
        <View style={s.badge} testID={`${testID}-badge`}>
          <Text style={s.badgeText} maxFontSizeMultiplier={1.3}>{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
      {chevron ? <Ionicons name="chevron-forward" size={20} color={fp.n700} /> : null}
    </HapticPressable>
  );
}

/** The band of Direct messages (CoachDmEntryRow) with the round number of Reports and Inbox; nothing new: a chevron there. */
function ClientMessagesRow(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const handed = useContext(CoachUnread);
  const [own, setOwn] = useState<number | undefined>(undefined);
  useEffect(() => {
    if ((globalThis as any).__BREAK !== 4) return undefined;
    const read = () => void require('../../services/api').coachApi.getUnreadCounts().then((r: any) => setOwn(Number(r.data?.total ?? 0)), () => undefined);
    read();
    const t = setInterval(read, 30000);
    return () => clearInterval(t);
  }, []);
  const unread = (globalThis as any).__BREAK === 4 ? own : handed;
  const sub = unread === undefined ? undefined : unread > 0 ? `${unread > 99 && (globalThis as any).__BREAK !== 5 ? '99+' : unread} new` : 'All read';
  return (
    <Row icon="chatbubble-outline" title="Client messages" sub={sub} count={unread} chevron={(globalThis as any).__BREAK === 8 || !unread} band={(globalThis as any).__BREAK !== 11} onPress={() => openClientMessages(navigation)}
      label={sub && (globalThis as any).__BREAK !== 9 ? `Open client messages, ${sub}` : 'Open client messages'} testID="coach-home-client-messages" />
  );
}

function SpaceTag({ tag }: { tag: Tag }): React.ReactElement {
  const deep = tag.tone === 'deep';
  return (
    <View style={[s.tag, s[tag.tone]]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="coach-home-tag">
      <Ionicons name={tag.icon} size={14} color={deep ? fp.leaf : fp.forest} />
      <Text style={[s.tagText, { color: deep ? fp.onDeep : fp.forest }]} maxFontSizeMultiplier={1.3}>{tag.label}</Text>
    </View>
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
  // D10C-OP1 (header): the report queue, the inbox's first page less my blocks, and the community's name.
  const flagged = useCoachFlagged();
  const inbox = useCoachInbox();
  const blocked = useBlockedUsersStore((st) => st.blocked);
  const me = useCommunityMe();
  const workspaceId = me.data?.feature_flag_state === 'enabled' ? (me.data.workspace_id ?? null) : null;
  const workspace = useCommunityWorkspace(workspaceId);
  // COACH-COMMUNITY-ACTIVITY-M: Home or Activity (k01, c11), Home first on every open and on every tap on Messages (the
  // page stays mounted under its tab; #ALM-E146); the Activity segment's number.
  const [tab, setTab] = useState<HomeTab>('home');
  useEffect(() => {
    const showSpaces = () => setTab('home');
    onMessagesTap.add(showSpaces);
    return () => { onMessagesTap.delete(showSpaces); };
  }, []);
  const activity = useActivityCount();
  const reports = Array.isArray(flagged.data) ? flagged.data.length : null;
  const firstPage = inbox.data ? qc.getQueryData<InfiniteData<CoachInboxPage>>(coachCommunityKeys.inbox())?.pages[0]?.items ?? [] : [];
  const blockedIds = new Set(blocked.map((b) => b.id));
  const unread = firstPage.filter((i) => !blockedIds.has(i.client_user_id)).length;
  const fresh = useFreshIds(cohorts.data);
  const [open, setOpen] = useState(true);
  const route = useRoute<CoachCommunityRoute<'CoachCommunityHome'>>();
  const [inviting, setInviting] = useState<{ cohortId: string; name: string } | null>(null);
  const invite = route.params?.invite;
  useEffect(() => {
    if (!invite) return;
    setInviting(invite);
    navigation.setParams({ invite: undefined });
  }, [invite, navigation]);
  const loading = cohorts.isLoading;
  const failed = !loading && cohorts.data === undefined;
  const named = (!failed && workspace.data?.name.trim()) || '';
  const name = named || 'Community';

  const openSpace = (c: CoachCohort) => {
    if (c.id.startsWith('optimistic:')) return; // useCreateCohort's provisional row: the server's row opens
    if (featureFlags.communitySpaceChat) navigation.navigate('CommunitySpaceChat', { cohortId: c.id });
    else navigation.navigate('CoachCommunityCohortDetail', { cohortId: c.id, cohortName: c.name });
  };
  const refresh = () => {
    void cohorts.refetch();
    void flagged.refetch();
    void inbox.refetch();
    void me.refetch();
    if (workspaceId != null) void workspace.refetch();
    void qc.invalidateQueries({ queryKey: [...communityKeys.all, 'dms'] });
    activity.refetch();
  };
  const retry = async () => {
    const r = await cohorts.refetch();
    if (r.isError) void HapticService.error();
  };

  const clientMessages = (globalThis as any).__BREAK === 6 || chatOpensSpaces() ? <ClientMessagesRow /> : null;
  const rows = (
    <>
      <Row icon="flag-outline" title="Reports" sub={!reports ? undefined : reports === 1 ? '1 report waiting' : `${reports} reports waiting`} subGreen count={reports ?? 0}
        line={!featureFlags.communityDm} onPress={() => navigation.navigate('CoachCommunityModeration')} testID="coach-home-reports"
        label={reports === null ? 'Reports' : reports === 0 ? 'Open community reports, none waiting' : `Open community reports, ${reports} waiting for review`} />
      <CoachDmEntry band />
      <Row icon="mail-outline" title="Inbox" sub="Unread in your inbox" count={unread} line onPress={() => navigation.navigate('CoachCommunityInbox')}
        label={unread > 0 ? `Inbox, Unread in your inbox: ${unread}` : 'Inbox, Unread in your inbox'} testID="coach-home-inbox" />
      {featureFlags.communityEvents ? (
        <Row icon="calendar-outline" title="Events" sub="Schedule and manage live sessions" chevron line
          onPress={() => navigation.navigate('CoachCommunityEvents')} label="Events: schedule and manage live sessions" testID="coach-home-events" />
      ) : null}
    </>
  );

  let body: React.ReactNode;
  if (loading) {
    body = (
      <View accessible accessibilityLabel="Loading your community" accessibilityState={{ busy: true }} style={s.list} testID="coach-home-loading">
        {[60, 78, 70, 86, 62, 74].map((pct) => (
          <View key={pct} style={s.skRow}>
            <View style={s.skIcon} />
            <View style={[s.skBar, { width: `${pct}%` }]} />
          </View>
        ))}
      </View>
    );
  } else if (cohorts.data && isFirstRun(me.data)) {
    // COACH-COMMUNITY-WELCOME-M (S2_d1_first): the coach's first open, while the server's first_run holds.
    body = <CoachWelcomeHome spaces={cohorts.data} top={(globalThis as any).__BREAK === 7 ? null : clientMessages} rows={rows} onOpen={openSpace} onRefresh={refresh} refreshing={cohorts.isRefetching} />;
  } else {
    body = (
      <ScrollView contentContainerStyle={s.list} testID="coach-home-list"
        refreshControl={<RefreshControl refreshing={cohorts.isRefetching} onRefresh={refresh} tintColor={fp.forest} />}>
        {(globalThis as any).__BREAK === 2 ? rows : null}
        {clientMessages}
        {(globalThis as any).__BREAK === 2 ? null : rows}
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
            <HapticPressable intent="light" onPress={() => { void HapticService.selection(); setOpen(!open); }} accessibilityRole="button"
              accessibilityLabel="Spaces" accessibilityState={{ expanded: open }} style={s.header} testID="coach-home-spaces">
              <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={fp.forest} />
              <Text style={s.headText}>Spaces</Text>
            </HapticPressable>
            {open ? (cohorts.data ?? []).filter((c) => c.kind !== 'section').map((c) => {
              const tag = tagOf(c);
              const isPublic = c.visibility === 'public';
              const invitable = isPublic && !c.id.startsWith('optimistic:');
              const inviteTo = () => setInviting({ cohortId: c.id, name: c.name });
              return (
                <HapticPressable key={c.id} intent="light" onPress={() => openSpace(c)} accessibilityRole="button"
                  accessibilityLabel={[c.name, tag?.label, isPublic ? membersLabel(c.member_count) : null].filter(Boolean).join(', ')}
                  accessibilityActions={invitable ? [{ name: 'invite', label: `Invite to ${c.name}` }] : undefined}
                  onAccessibilityAction={invitable ? (e) => { if (e.nativeEvent.actionName === 'invite') inviteTo(); } : undefined}
                  style={[s.space, fresh.has(c.id) && s.fresh]} testID={`coach-home-space-${c.id}`}>
                  <View style={s.spaceIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    {isPublic ? <Ionicons name="globe-outline" size={22} color={fp.forest} />
                      : c.kind === 'announcement' ? <Ionicons name="megaphone-outline" size={22} color={fp.forest} />
                        : <Text style={s.hash}>#</Text>}
                  </View>
                  <View style={s.rowText}>
                    <Text numberOfLines={1} style={s.spaceName}>{c.name}</Text>
                    {isPublic ? <Text style={s.members}>{membersLabel(c.member_count)}</Text> : null}
                  </View>
                  {tag && invitable ? (
                    <HapticPressable intent="light" onPress={inviteTo} accessibilityRole="button" accessibilityLabel={`Invite to ${c.name}`}
                      style={s.invite} testID={`coach-home-invite-${c.id}`}>
                      <SpaceTag tag={tag} />
                    </HapticPressable>
                  ) : tag ? <SpaceTag tag={tag} /> : null}
                </HapticPressable>
              );
            }) : null}
            <HapticPressable intent="light" onPress={() => navigation.navigate('CoachCommunityNewSpace')} accessibilityRole="button"
              accessibilityLabel="New space" style={s.newSpace} testID="coach-home-new-space">
              <Ionicons name="add" size={26} color={fp.forest} />
              <Text style={s.newSpaceText}>New space</Text>
            </HapticPressable>
          </>
        )}
      </ScrollView>
    );
  }
  if (tab === 'activity' && !loading) body = <CoachActivityTab />;

  return (
    <View style={s.page} testID="coach-home">
      <ForestStatusBar />
      <View style={[s.masthead, { paddingTop: insets.top + 12 }]}>
        <View style={s.titleRow}>
          {featureFlags.coachTabsV2 ? (
            <HapticPressable intent="light" onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back"
              style={s.back} testID="community-back">
              <Ionicons name="arrow-back" size={24} color={fp.onDeep} />
            </HapticPressable>
          ) : null}
          {loading ? (
            <>
              <View style={s.skTile} />
              <View style={s.skName} />
            </>
          ) : (
            <>
              {failed ? null : <Monogram name={named} />}
              <Text accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.3} style={s.name}>{name}</Text>
            </>
          )}
          <CoachSearchButton />
        </View>
        <View style={s.switchRow}>
          {loading ? <View style={s.skTrack} testID="coach-home-switch-loading" />
            : <HomeActivitySwitch value={tab} onChange={setTab} count={activity.count} idPrefix="coach-home" />}
        </View>
      </View>
      <View style={s.body}>{body}</View>
      {inviting ? <PublicInviteSheet cohortId={inviting.cohortId} name={inviting.name} onClose={() => setInviting(null)} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: fp.surface },
  masthead: { backgroundColor: fp.deep, paddingHorizontal: 16, paddingBottom: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: layout.touchMin },
  back: { width: layout.touchMin, height: layout.touchMin, justifyContent: 'center' },
  name: { ...typography.h2, fontSize: 28, lineHeight: 36, color: fp.onDeep, flex: 1 },
  body: { flex: 1 },
  list: { paddingBottom: 32 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingHorizontal: 18 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: lightTokens.border },
  band: { ...schemeCard, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderTopColor: lightTokens.border, borderBottomColor: lightTokens.border },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16.5, fontWeight: '600', color: fp.ink },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 13.5, color: fp.n700 },
  subGreen: { color: fp.brand400 },
  header: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, marginTop: 8 },
  headText: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: fp.forest },
  space: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingHorizontal: 14, borderLeftWidth: 4, borderLeftColor: 'transparent' },
  fresh: { borderLeftColor: fp.leaf },
  badge: { minWidth: 28, height: 28, borderRadius: 14, paddingHorizontal: 7, backgroundColor: fp.leaf, borderWidth: 1.5, borderColor: fp.moss, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 18, color: fp.ink },
  spaceIcon: { width: 24, alignItems: 'center' },
  hash: { fontFamily: 'Inter_400Regular', fontSize: 22, lineHeight: 26, color: fp.forest },
  spaceName: { ...typography.h4, fontFamily: 'Inter_400Regular', color: fp.ink },
  members: { fontFamily: 'Inter_400Regular', fontSize: 13.5, color: fp.brand400 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: 'transparent' },
  outline: { borderColor: fp.sageLine },
  pale: { backgroundColor: fp.sage },
  deep: { backgroundColor: fp.deep },
  tagText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16 },
  invite: { minHeight: layout.touchMin, justifyContent: 'center' },
  newSpace: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 17, marginTop: 4 },
  newSpaceText: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.forest },
  error: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 40, gap: 16 },
  errorTile: { width: 64, height: 64, borderRadius: 16, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  errorText: { ...typography.body, color: fp.ink, textAlign: 'center' },
  retry: { alignSelf: 'stretch' },
  skTile: { width: 44, height: 44, borderRadius: 12, backgroundColor: fp.forest },
  // LO N2: the loading name bar gives way, so the search button after it stays on screen at 320 pt.
  skName: { height: 22, width: '55%', flexShrink: 1, borderRadius: 8, backgroundColor: fp.forest },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16 },
  skIcon: { width: 22, height: 22, borderRadius: 6, backgroundColor: fp.sage },
  skBar: { height: 14, borderRadius: 7, backgroundColor: fp.sage },
  switchRow: { marginTop: 14 },
  skTrack: { height: 52, borderRadius: 12, backgroundColor: fp.forest },
});
