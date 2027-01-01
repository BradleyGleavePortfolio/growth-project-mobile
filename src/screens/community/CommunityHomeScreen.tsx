/**
 * CommunityHomeScreen (C6-M1S; rebuilt by CLIENT-COMMUNITY-HOME-M to the goal pictures client_1_home and client_2_activity,
 * after the owner's "This doesnt look like slacks homepage NOR the coach's version", #DYN-E90): the client Community tab's
 * root while featureFlags.communityHomeV2 is on.
 *
 * A deep masthead holds the community's letter and its name (useSpaceTree `name`), whole at every size: on one line at 28,
 * smaller down to 22, and below that on more lines, never cut. Beside it Search (communitySearch), alone: the door to the
 * message list is the last row of Direct messages, "All messages", with communityDm. Under it the tabs (CommunityTabs):
 * "Home, Activity, then Challenges as a third tab" (10-17). Home and Activity always stand; Challenges stands once there is
 * a challenge to show this client (#203-E222), asked again each time the page is back in front.
 *
 * Home opens first at each start. A tab once seen keeps its place in the list, and the pages change with a 150 ms fade (at
 * once with Reduce Motion). What a tab lists stays true: opened again after more than 30 seconds it is read again (useOpened),
 * Activity by its own rule too (useCommunityActivity). Android's Back on Activity or Challenges goes to Home. The space
 * list's Home row comes here with `tab: 'home'`.
 *
 * Home is the space tree (SpaceTree), the client's switch for the full name (FullNameRow) and Community safety. Activity is
 * the coach page's own list (CoachActivityTab); with nothing in it, one line. Loading is a still skeleton; a failed read says so with Try again, and an error tick when the
 * retry fails too.
 * DM-FORMER-HOME-M (item 5, R1-R4): with communityDm, the former coach's Style 3 card (FormerCoachEntry) follows Direct messages' rows once the coach row's answer is in.
 * FIX-DFH-1 (LO-DFH-1 B1 = LS-DFH-1 B1): the card also waits for the signed-in person's coach id, so no render draws it before that person, the saved block list and the coach row's answer are known.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../components/HapticPressable';
import { useStatusBarBandWhile } from '../../components/StatusBarBand';
import CommunityTabs, { type CommunityTab } from '../../components/community/CommunityTabs';
import { FullNameRow } from '../../components/community/FullNameChoice';
import SpaceGlyph from '../../components/community/SpaceGlyph';
import { Monogram, SpaceTree, useOpenSpaceTarget, useSpaceTree } from '../../components/community/SpaceTree';
import { FormerCoachEntry, useFormerCoach } from '../../components/community/FormerCoach';
import TourTip from '../../components/tour/TourTip';
import CommunityChallengesScreen from './CommunityChallengesScreen';
import CoachActivityTab, { useActivityCount } from './CoachActivityTab';
import { useReadAgain } from './coachHomeList';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { fitShare } from '../../ui/text/FitText';
import { featureFlags } from '../../config/featureFlags';
import { useCommunityMe } from '../../hooks/useCommunity';
import { activityKeys, useActivityFeed } from '../../hooks/useCommunityActivity';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { forestPop as fp, layout, typography } from '../../theme/tokens';
import type { CommunityNav } from './communityNavTypes';
import { SpaceLeftToastHost } from '../../components/community/space-chat/SpaceToast';

/** The masthead's sides, its tile and its button, and the gap between them. */
const SIDE = 20, TILE = 44, GAP = 12;
/** The least size the name is drawn at, and how far it grows with the phone's text size. */
const NAME_LEAST = 22, NAME_MAX = 1.3;

function CommunityName({ children, beside }: { children: string; beside: number }): React.ReactElement {
  const { width, fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, NAME_MAX);
  const share = fitShare(width - 2 * SIDE - beside, scale, [[children, s.name]]);
  const oneLine = s.name.fontSize * scale * share >= NAME_LEAST;
  // Too long for one line at 22: as many lines as it needs, never dots.
  const size = oneLine ? s.name.fontSize * share : NAME_LEAST / scale;
  return (
    <Text accessibilityRole="header" numberOfLines={oneLine ? 1 : undefined} maxFontSizeMultiplier={NAME_MAX} testID="community-home-name"
      style={[s.name, { fontSize: size, lineHeight: (size * s.name.lineHeight) / s.name.fontSize }]}>
      {children}
    </Text>
  );
}

/** One tab's page: it stays mounted under the others once seen, hidden from touch and from a screen reader. */
function TabPage({ on, children }: { on: boolean; children: React.ReactNode }): React.ReactElement {
  const reduce = useReducedMotion();
  const shown = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) shown.setValue(on ? 1 : 0);
    else Animated.timing(shown, { toValue: on ? 1 : 0, duration: 150, useNativeDriver: true }).start();
  }, [on, reduce, shown]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: shown }]} pointerEvents={on ? 'auto' : 'none'} accessibilityElementsHidden={!on}
      importantForAccessibility={on ? 'auto' : 'no-hide-descendants'}>
      {children}
    </Animated.View>
  );
}

/** The client's Activity: the coach page's list, and one line while there is nothing in it. */
function ActivityPage(): React.ReactElement {
  const feed = useActivityFeed('all');
  const [pulled, setPulled] = useState(false); // only a pull turns the wheel, as in CoachActivityTab
  const refresh = () => {
    setPulled(true);
    void feed.refetch().finally(() => setPulled(false));
  };
  const blocked = useBlockedUsersStore((st) => st.blocked);
  const items = feed.data?.pages.flatMap((p) => p.items);
  const empty = !!items && !feed.hasNextPage && items.every((i) => blocked.some((b) => b.id === i.actor.id));
  if (!empty) return <CoachActivityTab />;
  return (
    <ScrollView contentContainerStyle={s.nothing} testID="community-home-activity-empty"
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={fp.forest} />}>
      <Text style={s.nothingText}>Nothing new</Text>
    </ScrollView>
  );
}

/** The lists of the two tabs beside Home; one older than 30 seconds is read again. */
const LISTS = { activity: activityKeys.all, challenges: ['community', 'challenges'] } as const;
const readIfOld = (qc: QueryClient, list: keyof typeof LISTS) => void qc.refetchQueries(
  { queryKey: LISTS[list], type: 'active', predicate: (q) => Date.now() - q.state.dataUpdatedAt > 30_000 }, { cancelRefetch: false });

/** A page stays mounted once seen, so its list is read again when its tab is opened; Challenges when the app is back too. */
function useOpened(tab: CommunityTab): void {
  const qc = useQueryClient();
  useEffect(() => { if (tab !== 'home') readIfOld(qc, tab); }, [qc, tab]);
  useReadAgain(undefined, () => undefined, () => readIfOld(qc, 'challenges'));
}

export default function CommunityHomeScreen(): React.ReactElement {
  const navigation = useNavigation<CommunityNav>();
  const wish = useRoute().params as { tab?: CommunityTab } | undefined;
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  useStatusBarBandWhile(fp.deep, focused); // YOU-TOP-BAND-M: the masthead's green behind the clock
  const tree = useSpaceTree();
  const openTarget = useOpenSpaceTarget();
  const me = useCommunityMe();
  const user = useCurrentUser();
  const coachId = user?.coach_id ?? null;
  const former = useFormerCoach(featureFlags.communityDm ? me.data : undefined, coachId);
  const { count } = useActivityCount();
  const [chosen, setTab] = useState<CommunityTab>('home');
  const pageArea = useRef<ScrollView>(null);
  const ready = !tree.loading && !tree.failed;
  const tabs: CommunityTab[] = tree.hasChallenge ? ['home', 'activity', 'challenges'] : ['home', 'activity'];
  const tab = ready && tabs.includes(chosen) ? chosen : 'home';
  useOpened(tab);
  const seen = useRef(new Set<CommunityTab>());
  seen.current.add(tab);

  useEffect(() => {
    if (wish?.tab === 'home') setTab('home');
  }, [wish]);
  useEffect(() => {
    if (!focused || tab === 'home') return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setTab('home');
      return true;
    });
    return () => back.remove();
  }, [focused, tab]);

  let home: React.ReactNode;
  if (tree.loading) {
    home = (
      <View accessible accessibilityLabel="Loading your community" accessibilityState={{ busy: true }} testID="community-home-loading">
        {[60, 78, 70, 86, 62, 74].map((pct) => (
          <View key={pct} style={s.skRow}>
            <View style={s.skIcon} />
            <View style={s.skRoom}><View style={[s.skBar, { width: `${pct}%` }]} /></View>
          </View>
        ))}
      </View>
    );
  } else if (tree.failed) {
    home = (
      <View style={s.error} testID="community-home-error">
        <View style={s.errorTile}>
          <Ionicons name="cloud-offline-outline" size={30} color={fp.forest} />
        </View>
        <Text style={s.errorText}>Your community did not load. Check your connection, then try again.</Text>
        <PrimaryButton label="Try again" onPress={() => void tree.retry()} style={s.retry} testID="community-home-retry" />
      </View>
    );
  } else {
    home = (
      <ScrollView ref={pageArea} contentContainerStyle={s.list} testID="community-home-list">
        <TourTip id="community" page={pageArea} style={{ marginHorizontal: 20, marginTop: 12, marginBottom: 8 }} />
        <SpaceTree
          sections={tree.sections}
          onOpen={openTarget}
          dmsEnd={former && coachId && tree.coachKnown ? (
            <FormerCoachEntry former={former} onPress={() => navigation.navigate('CommunityDmThread', { recipientId: former.coachId })} testID="community-home-former-coach" />
          ) : undefined}
          allMessages={featureFlags.communityDm && !!user && tree.coachKnown} // with the coach's row, never before it
        />
        <FullNameRow />
        {/* Apple 1.2: guidelines, report/block help, contact and block list. */}
        <HapticPressable
          intent="light"
          onPress={() => navigation.navigate('CommunitySafety')}
          accessibilityRole="button"
          accessibilityLabel="Community safety: guidelines, reporting, blocking and contact"
          style={s.safety}
          testID="community-home-safety"
        >
          <SpaceGlyph name="shield" size={18} color={fp.n700} />
          <Text style={s.safetyText}>Community safety</Text>
        </HapticPressable>
      </ScrollView>
    );
  }

  const search = ready && featureFlags.communitySearch;
  return (
    <View style={s.page} testID="community-home">
      <View style={[s.masthead, { paddingTop: insets.top + 6 }]}>
        <View style={s.titleRow}>
          {tree.loading || (ready && tree.naming) ? (
            <>
              <View style={s.skTile} />
              <View style={s.skRoom}><View style={s.skName} /></View>
            </>
          ) : (
            <>
              {ready ? <Monogram name={tree.name} size={TILE} /> : null}
              <CommunityName beside={(ready ? TILE + GAP : 0) + (search ? TILE + GAP : 0)}>{ready ? tree.name : 'Community'}</CommunityName>
            </>
          )}
          {search ? (
            <HapticPressable
              intent="light"
              onPress={() => navigation.navigate('CommunityFind')}
              accessibilityRole="button"
              accessibilityLabel="Search messages and spaces"
              style={s.search}
              testID="community-home-search"
            >
              <SpaceGlyph name="search" size={22} color={fp.onDeep} />
            </HapticPressable>
          ) : null}
        </View>
        {tree.loading ? <View style={s.skTrack} /> : null}
        {ready ? <CommunityTabs tabs={tabs} value={tab} onChange={setTab} count={count} /> : null}
      </View>
      <View style={s.body}>
        <TabPage on={tab === 'home'}>{home}</TabPage>
        {seen.current.has('activity') ? <TabPage on={tab === 'activity'}><ActivityPage /></TabPage> : null}
        {seen.current.has('challenges') && tree.hasChallenge ? <TabPage on={tab === 'challenges'}><CommunityChallengesScreen embedded /></TabPage> : null}
      </View>
      <SpaceLeftToastHost />
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: fp.surface },
  masthead: { backgroundColor: fp.deep, paddingHorizontal: SIDE, paddingBottom: 14, gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: GAP, minHeight: layout.touchMin },
  name: { fontFamily: 'CormorantGaramond_400Regular', fontSize: 28, lineHeight: 36, color: fp.onDeep, flex: 1 },
  search: { width: TILE, height: TILE, borderRadius: 12, backgroundColor: fp.forest, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  list: { paddingBottom: 24 },
  safety: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: SIDE, paddingVertical: 8 },
  safetyText: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700, flex: 1 },
  nothing: { flexGrow: 1, paddingHorizontal: SIDE, paddingTop: 32, alignItems: 'center' },
  nothingText: { fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.n700 },
  error: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 64, gap: 16 },
  errorTile: { width: 64, height: 64, borderRadius: 16, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  errorText: { ...typography.body, color: fp.ink, textAlign: 'center' },
  retry: { alignSelf: 'stretch' },
  skTile: { width: TILE, height: TILE, borderRadius: 12, backgroundColor: fp.forest },
  skRoom: { flex: 1 },
  skName: { height: 22, width: '70%', borderRadius: 8, backgroundColor: fp.forest },
  skTrack: { height: 52, borderRadius: 12, backgroundColor: fp.forest },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: SIDE },
  skIcon: { width: 20, height: 20, borderRadius: 6, backgroundColor: fp.sage },
  skBar: { height: 14, borderRadius: 7, backgroundColor: fp.sage },
});
