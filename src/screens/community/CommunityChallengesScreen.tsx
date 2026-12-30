/**
 * CommunityChallengesScreen — the client's community challenges (v3-1).
 * `embedded` it is the third tab of the community (CHALLENGES-TAB-M,
 * ChallengesTab): the one that runs, and how far the client is. On its own
 * route, behind "All challenges", it lists them all in three groups
 * (AllChallenges, ChallengeRow); tapping a card opens its detail.
 *
 * Loading / empty / error states are distinct, and the workspace prerequisite
 * (useCommunityMe) is resolved BEFORE any challenge empty state so
 * a still-loading or failed prerequisite is never shown as "no challenges yet".
 * What was read before stays while a newer read fails, with a line that says
 * from when it is; a community closed to the client shows nothing of it.
 * The list is cursor-paginated (useInfiniteQuery + onEndReached) so older
 * challenges stay reachable without an unbounded fetch.
 *
 * Registered in CommunityNavigator only when `featureFlags.communityChallenges`
 * is true; a defense-in-depth guard renders a neutral "not available" state if
 * it is somehow reached with the flag off. Tokens only; line Ionicons only.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../theme/useTheme';
import { forestPop as fp, spacing, typography } from '../../theme/tokens';
import { featureFlags } from '../../config/featureFlags';
import { useCommunityMe, useMyCoachName } from '../../hooks/useCommunity';
import { useChallengeWrites, useCommunityChallenges, useMyChallenges } from '../../hooks/useCommunityChallenges';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import { useToday } from '../../hooks/useToday';
import { isRefused } from '../../lib/refusedRead';
import { bucketDateLocal, dateTimeText } from '../../utils/date';
import { dedupeById } from '../../utils/dedupeById';
import { firstNameOrNull, YOUR_COACH } from '../../utils/userName';
import { CommunityDidNotLoad, CommunityWait } from '../../components/community/CommunityStates';
import ThreadHeader from '../../components/community/ThreadHeader';
import ChallengeRow, { inGroups } from '../../components/community/challenges/ChallengeRow';
import ChallengesTab from '../../components/community/challenges/ChallengesTab';
import { ForestStatusBar } from '../../components/StatusBarBand';
import { CommunityApiError } from '../../api/communityApi';
import type { CommunityChallenge } from '../../api/communityChallengesApi';
import { communityBack } from './communityBack';
import type { CommunityNav } from './communityNavTypes';

interface Props {
  embedded?: boolean;
  /**
   * Workspace id — challenges are workspace-scoped on the backend. When the
   * Community tab embeds this surface it passes the resolved id; when the route
   * is reached on its own (e.g. a deep link) the prop is absent and the screen
   * resolves the id itself from `useCommunityMe`.
   *
   * `undefined` means "not provided, resolve it here"; an explicit `null` means
   * "the parent's prerequisite is still loading/errored" and is treated as
   * not-yet-resolved, never as a real empty workspace.
   */
  workspaceId?: string | null;
  /**
   * The embedded prerequisite (`useCommunityMe`) truth, threaded from the
   * parent tab so a real `/community/me` error renders the SAME calm, retryable
   * error state the self-owned route renders — instead of collapsing a load
   * error into a null id that shows loading forever. When this screen owns the
   * `me` query (route path, no `workspaceId` prop) these are absent and the
   * screen reads its own `me` state directly.
   */
  prerequisiteLoading?: boolean;
  prerequisiteError?: boolean;
  /** Refetches `/community/me`; wired to the error-state retry button. */
  onRetryPrerequisite?: () => void;
}

/** None yet. The coach is named only while the chat with that coach is open, as everywhere in the community. */
function NoChallenges(): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const coachId = useCurrentUser()?.coach_id;
  const { name } = useMyCoachName(coachId);
  const chat = useCoachChatClosed(coachId);
  const coach = (chat.known && !chat.closed && firstNameOrNull(name)) || YOUR_COACH;
  return (
    <View style={styles.center} testID="community-challenges-empty">
      <Text accessibilityRole="header" style={[typography.h2, styles.words, { color: sc.textPrimary }]}>No challenges yet</Text>
      <Text style={[typography.body, styles.words, { color: sc.textMuted }]}>{`When ${coach} starts a challenge, it shows here.`}</Text>
    </View>
  );
}

/** What is said while an earlier answer stands: the clock of that read, and its day once that is not today. */
function savedWords(at: number, offline: boolean): string {
  const said = dateTimeText(at); // "October 14 at 9:05 AM"
  const today = bucketDateLocal(new Date(at)) === bucketDateLocal();
  return `${offline ? 'Offline. ' : ''}Showing what was saved ${today ? said.slice(said.indexOf(' at ') + 1) : `on ${said}`}.`;
}

/** "All challenges" (Style B): every one the client can see, in groups, a page at a time. */
function AllChallenges({ challenges, onRead, saved, onEndReached, more }: {
  challenges: readonly CommunityChallenge[];
  /** Reads the list again. */
  onRead: () => Promise<unknown>;
  /** What is said above the list while it shows an earlier answer. */
  saved: string | null;
  onEndReached: () => void;
  /** The next page is on its way. */
  more: boolean;
}): React.ReactElement {
  const navigation = useNavigation<CommunityNav>();
  const now = Date.now();
  useToday(); // drawn again when the day turns
  const { rows, asking, askAgain } = useMyChallenges(challenges, true);
  const writes = useChallengeWrites();
  const [asked, setAsked] = useState<string | null>(null); // the one Join was tapped on
  const [pulled, setPulled] = useState(false);
  const read = () => { writes.forget(); return Promise.all([onRead(), askAgain()]); };
  useRefreshOnOpen(() => { void read(); }); // back from a challenge's own page, where it was joined or logged
  const drawn = useRef(false); // a list that stands never goes back to waiting, so a next page keeps its place
  if (asking && !drawn.current) return <View style={styles.wait}><CommunityWait label="Loading challenges" testID="community-challenges-asking" /></View>;
  drawn.current = true;
  return (
    <FlatList
      data={inGroups(rows, now, writes.problem?.id)}
      accessibilityRole="list"
      accessibilityLabel={`Challenges, ${rows.length} ${rows.length === 1 ? 'item' : 'items'}`}
      accessibilityLiveRegion="polite"
      keyExtractor={(cell) => cell.challenge.id}
      renderItem={({ item: cell, index }) => (
        <ChallengeRow
          cell={cell}
          top={index === 0}
          now={now}
          joining={writes.joining ? (asked === cell.challenge.id ? 'this' : 'other') : null}
          problem={writes.problem?.id === cell.challenge.id ? writes.problem.words : null}
          onOpen={() => navigation.navigate('CommunityChallengeDetail', { challengeId: cell.challenge.id })}
          onJoin={() => { setAsked(cell.challenge.id); writes.join(cell.challenge.id); }}
        />
      )}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={pulled} tintColor={fp.forest} onRefresh={() => { setPulled(true); void read().finally(() => setPulled(false)); }} />}
      ListHeaderComponent={saved ? <Text style={styles.saved} accessibilityLiveRegion="polite" testID="community-challenges-saved">{saved}</Text> : null}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.4}
      ListFooterComponent={more ? (
        <View style={styles.more} testID="community-challenges-load-more">
          <ActivityIndicator color={fp.forest} accessibilityRole="progressbar" accessibilityLabel="Loading more challenges" />
        </View>
      ) : null}
      testID="community-challenges-list"
    />
  );
}

export default function CommunityChallengesScreen({
  embedded,
  workspaceId: workspaceIdProp,
  prerequisiteLoading: prerequisiteLoadingProp,
  prerequisiteError: prerequisiteErrorProp,
  onRetryPrerequisite,
}: Props): React.ReactElement {
  const { semanticColors } = useTheme();
  const navigation = useNavigation<CommunityNav>();

  // Resolve the workspace id internally when it was not threaded through props.
  // The hook is always called (Rules of Hooks); an explicit prop, when present,
  // wins so embedded callers avoid a second fetch.
  const me = useCommunityMe();
  const usingOwnMe = workspaceIdProp === undefined;
  const workspaceId = usingOwnMe
    ? (me.data?.workspace_id ?? null)
    : workspaceIdProp;

  // The workspace prerequisite must SUCCEED before we can decide "no challenges".
  // When this screen owns the `me` query (route path) it reads its own state
  // directly. When the parent owns it (embedded tab), the parent threads the
  // real `me.isLoading`/`me.isError` truth through props so a `/community/me`
  // error renders the calm retryable error here instead of an indefinite
  // loading state (the null-id fallback covers a parent that has not yet wired
  // the props). The challenge empty state is reached only once the prerequisite
  // has actually SUCCEEDED and a non-null workspace id exists.
  const prerequisiteLoading = usingOwnMe
    ? me.isLoading
    : (prerequisiteLoadingProp ?? workspaceIdProp === null);
  const prerequisiteError = usingOwnMe
    ? me.isError && (!workspaceId || isRefused(me.error)) // without a signal the saved one still names the workspace
    : (prerequisiteErrorProp ?? false);
  const retryPrerequisite = usingOwnMe
    ? () => void me.refetch()
    : (onRetryPrerequisite ?? (() => {}));

  const challenges = useCommunityChallenges(workspaceId);

  const data = useMemo(
    // Dedupe across pages: an overlapping/replayed cursor page must not put a
    // duplicate id into the FlatList (duplicate keys). First occurrence wins.
    () => dedupeById(challenges.data?.pages.flatMap((p) => p.challenges) ?? []),
    [challenges.data],
  );

  const onEndReached = useCallback(() => {
    if (challenges.hasNextPage && !challenges.isFetchingNextPage) {
      void challenges.fetchNextPage();
    }
  }, [challenges]);

  // Announce the loaded count once the data lands so a screen-reader user knows
  // the surface populated. A ref tracks the last announced count so only an
  // actual transition speaks. The FlatList also carries an explicit
  // `accessibilityLabel` + `accessibilityLiveRegion="polite"` below.
  const challengeCount = data.length;
  const lastAnnouncedCount = useRef<number | null>(null);
  useEffect(() => {
    if (!challenges.isSuccess) return;
    if (lastAnnouncedCount.current === challengeCount) return;
    lastAnnouncedCount.current = challengeCount;
    AccessibilityInfo.announceForAccessibility(
      challengeCount > 0
        ? `Challenges loaded, ${challengeCount} ${challengeCount === 1 ? 'item' : 'items'}`
        : 'Challenges loaded, none yet',
    );
  }, [challenges.isSuccess, challengeCount]);

  const failure = challenges.error;
  const saved = failure && data.length > 0 ? savedWords(challenges.dataUpdatedAt, failure instanceof CommunityApiError && failure.kind === 'network') : null;
  let body: React.ReactNode;
  if (!featureFlags.communityChallenges) {
    // Defense-in-depth: never reachable with the flag off (the route is not
    // registered), but render a neutral state rather than a blank screen.
    body = (
      <View style={styles.center}>
        <Text style={[typography.body, styles.words, { color: semanticColors.textMuted }]}>Challenges are not available right now.</Text>
      </View>
    );
  } else if (prerequisiteLoading || challenges.isLoading) {
    // The workspace prerequisite is resolved BEFORE any challenge state so a
    // still-loading or failed prerequisite is never mistaken for an empty workspace.
    body = (
      <View style={styles.wait}>
        <CommunityWait label="Loading challenges" testID={prerequisiteLoading ? 'community-challenges-prereq-loading' : 'community-challenges-loading'} />
      </View>
    );
  } else if (prerequisiteError || (failure && (data.length === 0 || isRefused(failure)))) {
    const part = prerequisiteError ? 'community-challenges-prereq' : 'community-challenges';
    body = (
      <CommunityDidNotLoad
        words="Challenges did not load. Check your connection, then try again."
        onRetry={prerequisiteError ? retryPrerequisite : () => void challenges.refetch()}
        busy={challenges.isFetching}
        testID={`${part}-error`}
        retryTestID={`${part}-retry`}
      />
    );
  } else if (data.length === 0) {
    body = <NoChallenges />;
  } else if (embedded) {
    body = <ChallengesTab challenges={data} onRead={() => challenges.refetch({ cancelRefetch: false })} saved={saved} />;
  } else {
    body = (
      <AllChallenges challenges={data} onRead={() => challenges.refetch()} saved={saved} onEndReached={onEndReached} more={challenges.isFetchingNextPage} />
    );
  }

  if (embedded) return <View style={[styles.flex, { backgroundColor: semanticColors.bgSurface }]}>{body}</View>;
  // Under the title the space, when all of them belong to one.
  const spaces = new Set(data.map((c) => c.space?.name ?? ''));
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: fp.deep }]} edges={['top']}>
      <ForestStatusBar />
      <ThreadHeader tone="deep" voiceB title="Challenges" subtitle={(spaces.size === 1 && [...spaces][0]) || undefined} onBack={() => communityBack(navigation)} testID="community-challenges-header" />
      <View style={[styles.flex, { backgroundColor: semanticColors.bgPrimary }]}>{body}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl },
  words: { textAlign: 'center' },
  wait: { paddingTop: 16, paddingHorizontal: 20 },
  list: { paddingTop: 16, paddingHorizontal: 20, paddingBottom: 24 },
  saved: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: fp.n700, marginBottom: 12 },
  more: { paddingVertical: 16, alignItems: 'center' },
});
