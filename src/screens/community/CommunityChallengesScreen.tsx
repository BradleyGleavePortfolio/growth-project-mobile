/**
 * CommunityChallengesScreen — the client's community challenges (v3-1).
 * `embedded` it is the third tab of the community (CHALLENGES-TAB-M,
 * ChallengesTab): the one that runs, and how far the client is. On its own
 * route, behind "All challenges", it lists them all as dated rows; tapping a
 * row opens its detail.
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
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../theme/useTheme';
import { spacing, typography } from '../../theme/tokens';
import { featureFlags } from '../../config/featureFlags';
import { useCommunityMe, useMyCoachName } from '../../hooks/useCommunity';
import { useCommunityChallenges } from '../../hooks/useCommunityChallenges';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { isRefused } from '../../lib/refusedRead';
import { bucketDateLocal, dateTimeText } from '../../utils/date';
import { dedupeById } from '../../utils/dedupeById';
import { firstNameOrNull, YOUR_COACH } from '../../utils/userName';
import HapticPressable from '../../components/HapticPressable';
import { CommunityDidNotLoad, CommunityWait } from '../../components/community/CommunityStates';
import ChallengesTab from '../../components/community/challenges/ChallengesTab';
import { CommunityApiError } from '../../api/communityApi';
import type { CommunityChallenge } from '../../api/communityChallengesApi';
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

  const open = (challenge: CommunityChallenge) =>
    navigation.navigate('CommunityChallengeDetail', { challengeId: challenge.id });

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
      <FlatList
        data={data}
        accessibilityRole="list"
        accessibilityLabel={
          data.length > 0
            ? `Challenges, ${data.length} ${data.length === 1 ? 'item' : 'items'}`
            : 'Challenges, empty'
        }
        accessibilityLiveRegion="polite"
        renderItem={({ item }) => (
          // The outer wrapper carries `listitem` semantics so assistive tech
          // receives the list structure, while the inner ChallengeCard keeps
          // `button` (the tap target) without role collision. RN types the W3C
          // `role` prop (not `accessibilityRole`) for list/listitem; this
          // matches the EventCard precedent.
          <View role="listitem" testID={`community-challenge-listitem-${item.id}`}>
            <HapticPressable
              intent="light"
              onPress={() => open(item)}
              accessibilityRole="button"
              accessibilityLabel={`Open challenge ${item.title}`}
              testID={`community-challenge-card-${item.id}`}
              style={[styles.challengeRow, { borderColor: semanticColors.border }]}
            >
              <Text style={[styles.status, { color: semanticColors.textMuted }]}>{item.status}</Text>
              <Text style={[styles.title, { color: semanticColors.textPrimary }]}>{item.title}</Text>
              {item.description ? <Text style={[styles.description, { color: semanticColors.textMuted }]}>{item.description}</Text> : null}
              {item.starts_at ? <Text style={[styles.description, { color: semanticColors.textMuted }]}>Starts {new Date(item.starts_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</Text> : null}
              {item.ends_at ? <Text style={[styles.description, { color: semanticColors.textMuted }]}>Ends {new Date(item.ends_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</Text> : null}
              <Text style={[styles.description, { color: semanticColors.accentText }]}>View challenge</Text>
            </HapticPressable>
          </View>
        )}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          challenges.isFetchingNextPage ? (
            <View style={styles.loadMore} testID="community-challenges-load-more">
              <ActivityIndicator
                color={semanticColors.accent}
                accessibilityRole="progressbar"
                accessibilityLabel="Loading more challenges"
              />
            </View>
          ) : null
        }
        testID="community-challenges-list"
      />
    );
  }

  if (embedded) return <View style={[styles.flex, { backgroundColor: semanticColors.bgSurface }]}>{body}</View>;
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: semanticColors.bgPrimary }]} edges={['top']}>
      <View testID="community-challenges-header" style={[styles.header, { borderColor: semanticColors.border }]}>
        <Text accessibilityRole="header" style={[typography.h1, { color: semanticColors.textPrimary }]}>Challenges</Text>
      </View>
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { padding: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl },
  words: { textAlign: 'center' },
  wait: { paddingTop: 16, paddingHorizontal: 20 },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  challengeRow: { minHeight: 48, paddingVertical: spacing.lg, gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  status: { fontFamily: typography.eyebrow.fontFamily, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase' },
  title: { fontFamily: typography.body.fontFamily, fontSize: 17, lineHeight: 24 },
  description: { fontFamily: typography.body.fontFamily, fontSize: 13, lineHeight: 20, fontVariant: ['tabular-nums'] },
  loadMore: { paddingVertical: spacing.lg, alignItems: 'center' },
});
