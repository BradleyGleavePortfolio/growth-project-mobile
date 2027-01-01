/**
 * CommunityChallengeDetailScreen: the page of one community challenge (v3-1). Route param: `challengeId`.
 *
 * CHALLENGE-PAGE-M: drawn as the owner's picked board (page 4, "this board design is chefs kiss"): the own number on a deep
 * card, the one main button straight under it, the coach's words, the board, the notes. As a client says it: "One look: 7 of
 * 12, 5 to go. Whether others see me is my choice."
 *   - The own progress leads, in the challenge's own unit, and never as "behind" (DESIGN_INTELLIGENCE 3.4, 3.7).
 *   - The board is STRICTLY OPT-IN (3.2): it is asked for only when the coach turned it on AND the person shares.
 *   - One main button: Join, then Log progress (ChallengeProgressSheet).
 * This file keeps the reads, the writes and the states; ChallengeBoard and ChallengeNotes draw what they give.
 *
 * The route is registered only with `featureFlags.communityChallenges`; reached without it, the page says so and asks nothing.
 * What an older server does not send (who set it, how many share, names) is not drawn, and never a nought.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { forestPop as fp, neutral, radius } from '../../theme/tokens';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useBlockedUsersHydration } from '../../hooks/useBlockedUsersHydration';
import { useChallengeWrites } from '../../hooks/useCommunityChallenges';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { featureFlags } from '../../config/featureFlags';
import { ComposerInput } from '../../components/community';
import CommunityPage from '../../components/community/CommunityPage';
import { CommunityDidNotLoad, CommunityWait } from '../../components/community/CommunityStates';
import type { ComposerInputHandle } from '../../components/community/ComposerInput';
import HapticPressable from '../../components/HapticPressable';
import ChallengeProgressSheet from '../../components/community/ChallengeProgressSheet';
import ChallengeBoard, { ChallengeDetails, withoutBlocked } from '../../components/community/challenges/ChallengeBoard';
import ChallengeNotes, { type NoteAuthor } from '../../components/community/challenges/ChallengeNotes';
import {
  amountWords, ChallengeButton, ChallengeProgress, daysLeftWords, firstDayWords, goalWords, lastDayWords, Overline, phaseOf, spanWords, takesLog, TITLE, toGoWords,
} from '../../components/community/challenges/ChallengeParts';
import { useSpaceMembers } from '../../components/community/space-chat/spaceMembers';
import {
  communityChallengesApi,
  CHALLENGE_COMMENTS_PAGE_LIMIT,
  CHALLENGE_LEADERBOARD_PAGE_LIMIT,
  type CommunityChallenge,
  type CommunityChallengeDetail,
  type CommunityChallengeParticipation,
} from '../../api/communityChallengesApi';
import { MEMBER, memberName } from '../../api/memberName';
import { CommunityApiError } from '../../api/communityApi';
import { contentRejectedMessage } from '../../api/communitySafetyApi';
import { leadsWithCrisisLine } from '../../lib/communityCrisisLine';
import { crisisAlert, crisisWords, DIAL_ACTIONS } from '../../lib/crisisDial';
import { dedupeById } from '../../utils/dedupeById';
import { atStart, firstNameFor, firstNameOrNull, YOUR_COACH } from '../../utils/userName';
import { usePageState } from '../../hooks/useUnsentWords';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import type { CommunityRoute } from './communityNavTypes';
import { challengeClosedWords, describeCommunityFailure, type CommunityAction } from '../../api/communityErrors';
import { useConversationClosed, useServerAnswered, ConversationClosedLine } from '../../components/messaging/ConversationClosed';

const COMMENT_MAX = 2000; // mirror backend CreateChallengeCommentDto

/**
 * A human, non-shaming reason for an error surface (no raw error leakage).
 * Known kinds get specific copy; anything else gets a support reference and
 * a Sentry report (owner rule 13:34: no generic errors).
 */
function describeError(err: unknown, action: CommunityAction = 'challenge_action'): string {
  // Apple 1.2 content filter: show the server's rephrase message.
  const rejected = contentRejectedMessage(err);
  if (rejected) return rejected;
  const closedWords = challengeClosedWords(err);
  if (closedWords) return closedWords;
  if (err instanceof CommunityApiError) {
    switch (err.kind) {
      case 'forbidden':
        return 'This challenge belongs to a cohort you are not part of.';
      case 'gone':
        return 'This challenge is no longer available.';
      case 'conflict':
        return 'Your progress was updated elsewhere. It has been refreshed.';
      case 'network':
        return 'The server could not be reached. Check your connection and try again.';
      default:
        break;
    }
  }
  return describeCommunityFailure(err, action).message;
}

/** Says a list's count aloud once its answer is in; drawing the page again says nothing again. */
function useCountSpoken(ready: boolean, count: number, words: (n: number) => string): void {
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || last.current === count) return;
    last.current = count;
    AccessibilityInfo.announceForAccessibility(words(count));
  }, [ready, count, words]);
}
const notesSpoken = (n: number) => (n ? `Encouragement notes loaded, ${n} ${n === 1 ? 'item' : 'items'}` : 'Encouragement notes loaded, none yet');
const boardSpoken = (n: number) => (n ? `Leaderboard loaded, ${n} ${n === 1 ? 'row' : 'rows'}` : 'Leaderboard loaded, no rows yet');

/** The server no longer lets this person read the challenge, so what was saved of it goes; any other failure keeps it. */
const refused = (err: unknown): boolean => err instanceof CommunityApiError && (err.kind === 'forbidden' || err.kind === 'gone' || err.status === 404);

const NOT_CHANGED = 'Sharing did not change. Try again.';

/** The days of the card: "14 days left", "Starts Nov 1", "Ended Oct 31"; null when the coach gave none. */
function whenWords(c: CommunityChallenge, now: number): string | null {
  const phase = phaseOf(c, now);
  if (phase === 'over') return c.ends_at && Date.parse(c.ends_at) <= now ? `Ended ${lastDayWords(c.ends_at)}` : 'Finished';
  if (phase === 'soon') return `Starts ${firstDayWords(c.starts_at as string)}`;
  return c.ends_at ? daysLeftWords(c.ends_at, now) : null;
}

export default function CommunityChallengeDetailScreen(): React.ReactElement {
  const route = useRoute<CommunityRoute<'CommunityChallengeDetail'>>();
  const challengeId = route.params?.challengeId ?? '';
  const client = useCurrentUser();
  const queryClient = useQueryClient();

  const page = usePageState();
  /** The sheet keeps the number it was opened with, as on the tab, so its own "Goal reached" stays until it is closed. */
  const [sheet, setSheet] = useState<{ open: boolean; mine: CommunityChallengeParticipation | null }>({ open: false, mine: null });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pulled, setPulled] = useState(false);
  // A calm, surfaced banner for a failed write action (join / opt-in / report /
  // comment). Every mutation has an onError that sets this, and the banner is
  // dismissible, so a failure is never silently swallowed.
  const [actionError, setActionError] = useState<string | null>(null);
  // Imperative handle to the composer so the empty-state CTA can focus it.
  const composerRef = useRef<ComposerInputHandle>(null);

  const detail = useQuery({
    queryKey: ['community', 'challenge', challengeId],
    queryFn: () => communityChallengesApi.getChallenge(challengeId),
    enabled: !!challengeId && featureFlags.communityChallenges,
  });
  // Described once per error (an unexpected one is reported to Sentry once).
  const detailErrorMessage = useMemo(
    () => (detail.isError ? describeError(detail.error, 'load_challenge') : ''),
    [detail.isError, detail.error],
  );

  const detailKey = useMemo(
    () => ['community', 'challenge', challengeId] as const,
    [challengeId],
  );

  /** The challenge, its board and its notes: all three stand under the challenge's own key. */
  const readAgain = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: detailKey });
  }, [queryClient, detailKey]);
  type DetailCache = CommunityChallengeDetail;

  // Optimistic join: write a provisional participation row into the detail
  // cache immediately so the primary action and progress affordance flip
  // without waiting for the round-trip. onError restores the exact previous
  // cache and surfaces + announces the failure; onSettled reconciles with the
  // server's monotonic truth. A 409 (already joined) simply reconciles.
  const busy = useRef({ join: false, share: false }); // two taps in one draw are one write
  const joinMutation = useMutation({
    mutationFn: () => communityChallengesApi.join(challengeId),
    onMutate: async (): Promise<{ previous: DetailCache | undefined }> => {
      setActionError(null);
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previous = queryClient.getQueryData<DetailCache>(detailKey);
      if (previous && previous.participation === null) {
        const optimistic: CommunityChallengeParticipation = {
          challenge_id: challengeId,
          user_id: client?.id ?? '',
          progress_value: 0,
          target_value: previous.challenge.target_value,
          progress_fraction: previous.challenge.target_value ? 0 : null,
          completed: false,
          completed_at: null,
          last_logged_at: null,
          leaderboard_opted_in: false,
        };
        queryClient.setQueryData<DetailCache>(detailKey, {
          ...previous,
          participation: optimistic,
        });
      }
      return { previous };
    },
    onError: (err: unknown, _vars, context) => {
      // Roll the cache back to the pre-mutation snapshot, then surface and
      // announce the failure so it is never silently swallowed.
      if (context?.previous !== undefined) {
        queryClient.setQueryData<DetailCache>(detailKey, context.previous);
      }
      setActionError(describeError(err));
    },
    onSettled: () => { busy.current.join = false; readAgain(); },
  });

  // Logging is the tab's own write: the number the server took stands here and in the list at once, and both are read again.
  // A refusal is the sheet's to tell (it keeps what was typed); after a 409 the re-read brings the true number.
  const writes = useChallengeWrites();

  // ── Sharing ──────────────────────────────────────────────────────────────
  // Whether others see a person is that person's choice, so the last tap counts. It shows at once; one write runs at a
  // time, and a tap made meanwhile is sent right after it, whatever came back. Without a yes from the server the page reads
  // what is true before it says anything; if that cannot be read either, it stands as before the tap.
  const lastWish = useRef<boolean | null>(null);
  const [wish, setWish] = useState<boolean | null>(null); // while it is on its way
  const keepShared = (on: boolean) => queryClient.setQueryData<DetailCache>(detailKey, (was) => (
    was?.participation ? { ...was, participation: { ...was.participation, leaderboard_opted_in: on } } : was));
  /** Sends a wish, then a newer one if there is one; answers what is true after it. */
  const send = async (on: boolean): Promise<boolean> => {
    const newer = () => lastWish.current !== on;
    let now = on;
    try {
      await communityChallengesApi.setLeaderboardOptIn(challengeId, on);
    } catch {
      if (!newer()) now = await communityChallengesApi.getChallenge(challengeId).then((d) => d.participation?.leaderboard_opted_in ?? false, () => !on);
    }
    return newer() ? send(!on) : now;
  };
  const share = async (next: boolean) => {
    lastWish.current = next;
    setWish(next);
    setActionError(null);
    keepShared(next);
    // The others leave the phone's memory with the tap. They are read anew when the server has said yes.
    if (!next) queryClient.removeQueries({ queryKey: [...detailKey, 'leaderboard'] });
    if (busy.current.share) return;
    busy.current.share = true;
    const now = await send(next);
    busy.current.share = false;
    keepShared(now);
    setWish(null);
    if (now !== lastWish.current) setActionError(NOT_CHANGED);
    readAgain();
  };

  // Comments are cursor-paginated: the page limit is part of the key (a
  // distinct page size is a distinct cache entry) and the cursor is threaded
  // through pageParam, so older notes stay reachable via fetchNextPage.
  const comments = useInfiniteQuery({
    queryKey: [
      'community',
      'challenge',
      challengeId,
      'comments',
      CHALLENGE_COMMENTS_PAGE_LIMIT,
    ],
    queryFn: ({ pageParam }) =>
      communityChallengesApi.listComments(challengeId, {
        limit: CHALLENGE_COMMENTS_PAGE_LIMIT,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: !!challengeId && featureFlags.communityChallenges,
  });
  // COMMUNITY-C-M: the page stays open under others, so a note that arrived meanwhile is read when it is back in front.
  useRefreshOnOpen(() => {
    if (challengeId && featureFlags.communityChallenges) void comments.refetch({ cancelRefetch: false });
  });
  // BLOCK-ALL-M: banned from the space -> no note box and no "Leave the first note".
  // FX-872: the note box draws only once the notes read came back (closed until the server says open).
  const { closed, open, close } = useConversationClosed(null, [comments.error], useServerAnswered(comments));

  // Who this person blocked, as the phone keeps it: their notes and their place go at once, before the next read.
  useBlockedUsersHydration(client?.id, { fetchServer: false });
  const blockedUsers = useBlockedUsersStore((st) => st.blocked);
  const blocked = useMemo(() => new Set(blockedUsers.map((b) => b.id)), [blockedUsers]);

  const commentData = useMemo(
    // Dedupe across pages: an overlapping/replayed cursor page must not feed a
    // duplicate comment id to the list (duplicate keys). First occurrence wins.
    () => dedupeById(comments.data?.pages.flatMap((p) => p.comments) ?? []).filter((c) => !blocked.has(c.author_user_id)),
    [comments.data, blocked],
  );

  const participation = detail.data?.participation ?? null;
  const joined = participation !== null;
  const optedIn = wish ?? participation?.leaderboard_opted_in ?? false;
  const leaderboardEnabled = detail.data?.challenge.leaderboard_enabled ?? false;
  /** The others are asked for and drawn only while the server itself says that this person shares. */
  const seesBoard = leaderboardEnabled && optedIn && wish === null;
  // A later read can show that a lost answer was a yes: then the sentence goes.
  useEffect(() => {
    if (optedIn === lastWish.current) setActionError((said) => (said === NOT_CHANGED ? null : said));
  }, [optedIn]);

  // Leaderboard is fetched ONLY once the caller has opted in (and the coach
  // enabled it). Off by default — we never request standings without consent.
  // Cursor-paginated so a long cohort board pages in rather than fetching
  // unbounded; the first page carries `available`/`opted_in`.
  const leaderboard = useInfiniteQuery({
    queryKey: [
      'community',
      'challenge',
      challengeId,
      'leaderboard',
      CHALLENGE_LEADERBOARD_PAGE_LIMIT,
    ],
    queryFn: ({ pageParam }) =>
      communityChallengesApi.getLeaderboard(challengeId, {
        limit: CHALLENGE_LEADERBOARD_PAGE_LIMIT,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: !!challengeId && featureFlags.communityChallenges && seesBoard,
    meta: { persist: false }, // names of other people: never in the phone's store (queryClient.ts)
  });

  const places = useMemo(
    // Dedupe across pages on user_id (the row's stable key): an overlapping or
    // replayed cursor page must not draw a person twice. First occurrence wins,
    // preserving the server's rank order.
    () => (seesBoard ? withoutBlocked(dedupeById(leaderboard.data?.pages.flatMap((p) => p.rows) ?? [], (row) => row.user_id), blocked) : []),
    [seesBoard, leaderboard.data, blocked],
  );
  // The own place leads the board, so a long one is read on until it is found.
  const { hasNextPage: morePlaces, isFetchingNextPage: readingPlaces, isError: placesFailed, fetchNextPage: readPlaces } = leaderboard;
  const lookingForOwn = seesBoard && morePlaces && !places.some((p) => p.is_self);
  useEffect(() => {
    if (lookingForOwn && !readingPlaces && !placesFailed) void readPlaces();
  }, [lookingForOwn, readingPlaces, placesFailed, readPlaces]);

  // A failed optimistic write rolls the UI back and is also announced to
  // assistive tech, not just shown, so a swallowed failure can never go
  // unnoticed. The banner itself also carries a polite live region.
  useEffect(() => {
    if (actionError) {
      AccessibilityInfo.announceForAccessibility(actionError);
    }
  }, [actionError]);

  useCountSpoken(comments.isSuccess, commentData.length, notesSpoken);
  useCountSpoken(seesBoard && leaderboard.isSuccess, places.length, boardSpoken);

  // A note carries only its author's id. The coach is known from the challenge; anyone else is looked up among the space's
  // people, by the name the space's members see (the read Space info has). Not there: "Member", never an id.
  const setBy = detail.data?.challenge.created_by?.is_coach ? detail.data.challenge.created_by_user_id : null;
  const saved = detail.data?.challenge.created_by?.first_name;
  const setByName = setBy && saved !== MEMBER ? firstNameOrNull(saved) : null; // the server's word for no name is not one
  const cohortId = detail.data?.challenge.cohort_id ?? null;
  const strangers = commentData.filter((c) => c.author_user_id !== client?.id && !(setByName && c.author_user_id === setBy));
  const people = useSpaceMembers(cohortId ?? '', !!cohortId && !closed && strangers.length > 0);
  const known = useMemo(() => new Map(people.data?.pages.flatMap((p) => p.members).map((m) => [m.user_id, m])), [people.data]);
  const { hasNextPage: morePeople, isFetching: readingPeople, isError: peopleFailed, fetchNextPage: readPeople } = people;
  const nameless = morePeople && strangers.some((c) => !known.has(c.author_user_id));
  useEffect(() => {
    if (nameless && !readingPeople && !peopleFailed) void readPeople();
  }, [nameless, readingPeople, peopleFailed, readPeople]);
  const author = (id: string): NoteAuthor => {
    const member = known.get(id);
    const coach = id === client?.coach_id || id === setBy || member?.role === 'coach';
    if (id === client?.id) return { name: firstNameFor(client) ?? 'You', coach };
    if (!coach) return { name: memberName(member?.display_name), coach };
    return { name: (id === setBy && setByName) || firstNameOrNull(member?.display_name) || atStart(YOUR_COACH), coach };
  };

  // The true-empty surface is only shown once the comments query has actually
  // resolved to zero rows, so a load error never masquerades as "empty", and
  // not while the notes are read again. The copy is a neutral UI string, not a
  // localized voice payload.
  const commentsResolvedEmpty = comments.isSuccess && !comments.isFetching && commentData.length === 0;

  const commentMutation = useMutation({
    // SEND-ONCE-PHONE: the composer's draft key travels with the words, so Send again replays it.
    mutationFn: ({ body, idempotencyKey }: { body: string; idempotencyKey: string }) =>
      communityChallengesApi.addComment(challengeId, body, idempotencyKey),
    onMutate: () => setActionError(null),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['community', 'challenge', challengeId, 'comments'],
      });
    },
    onError: (err: unknown) => {
      const said = close(err);
      // COMMUNITY-C-M: this banner goes with the page; a note that fails after Back is told as an alert.
      if (page() === 'left') crisisAlert('Not saved', describeError(err));
      else if (!said) setActionError(describeError(err));
    },
  });

  const focusComposer = useCallback(() => {
    composerRef.current?.focus();
  }, []);

  const onCommentsEndReached = useCallback(() => {
    if (comments.hasNextPage && !comments.isFetchingNextPage) {
      void comments.fetchNextPage();
    }
  }, [comments]);

  const refresh = async () => {
    setPulled(true);
    await Promise.all([detail.refetch(), comments.refetch(), seesBoard ? leaderboard.refetch() : null]);
    setPulled(false);
  };

  // Every state is the same page, and its bar keeps its height: the end of the bar is held until the i stands there.
  const bar = { title: 'Challenge', headerTestID: 'community-challenge-header', testID: 'community-challenge-detail-screen' } as const;
  const pageOf = (body: React.ReactNode) => <CommunityPage {...bar} trailing={<View />}>{body}</CommunityPage>;
  // ── Flag-off defense-in-depth ────────────────────────────────────────────
  if (!featureFlags.communityChallenges) {
    return pageOf(<View style={s.off}><Text style={s.words}>Challenges are not available right now.</Text></View>);
  }
  if (detail.isLoading) {
    return pageOf(<View style={s.wait}><CommunityWait label="Loading the challenge" testID="community-challenge-loading" /></View>);
  }
  if (!detail.data || refused(detail.error)) {
    return pageOf(<CommunityDidNotLoad title="This challenge did not load" words={detailErrorMessage} busy={detail.isFetching}
      onRetry={() => void detail.refetch()} testID="community-challenge-error" retryTestID="community-challenge-retry" />);
  }

  const { challenge } = detail.data;
  const now = Date.now();
  const phase = phaseOf(challenge, now);
  const value = participation?.progress_value ?? 0;
  const reached = !!participation?.completed;
  const foot = [
    reached ? 'Goal reached' : !joined ? goalWords(challenge) : phase === 'over' ? null : toGoWords(value, challenge),
    whenWords(challenge, now),
  ].filter(Boolean);
  const toJoin = joined || phase === 'over' ? null : `Join to log your ${challenge.unit ?? 'progress'}. Your progress stays private unless you share it.`;
  // The server before CHALLENGE-LIST-BE refuses sharing on a challenge for the whole community, and it sends no count.
  const canShare = challenge.cohort_id !== null || challenge.sharing_count != null;
  const mainAction = () => {
    if (joined) { setSheet({ open: true, mine: participation }); return; }
    if (busy.current.join) return;
    busy.current.join = true;
    joinMutation.mutate(undefined, { onSuccess: (mine) => { if (phase === 'running') setSheet({ open: true, mine }); } });
  };

  const head = (
    <View>
      <View testID="community-challenge-top">
        <View style={s.card} accessible accessibilityRole="header" accessibilityLiveRegion="polite" testID="community-challenge-card"
          accessibilityLabel={[challenge.title, joined ? amountWords(value, challenge) : toJoin, ...foot].filter(Boolean).join(', ')}>
          <Text style={s.title} accessibilityRole="header">{challenge.title}</Text>
          {joined ? <ChallengeProgress deep numberSize={68} value={value} target={challenge.target_value} unit={challenge.unit} /> : null}
          {toJoin ? <Text style={s.toJoin}>{toJoin}</Text> : null}
          {foot.length ? <Text style={s.foot}>{foot.join(' · ')}</Text> : null}
        </View>
        {(joined ? takesLog(challenge, now) : phase !== 'over') || joinMutation.isPending ? (
          <View style={s.main}>
            <ChallengeButton label={joinMutation.isPending ? 'Joining…' : !joined ? 'Join this challenge' : reached ? 'Log more progress' : 'Log progress'}
              busy={joinMutation.isPending} onPress={mainAction} testID="community-challenge-primary-action" />
          </View>
        ) : null}
      </View>
      {challenge.description ? <Text style={s.description}>{challenge.description}</Text> : null}
      {leaderboardEnabled && joined && (optedIn || canShare) ? (
        <ChallengeBoard
          shared={optedIn}
          count={challenge.sharing_count}
          coach={setByName}
          onShare={() => void share(true)}
          sharing={wish !== null}
          places={places}
          state={!seesBoard ? 'waiting' : placesFailed ? 'failed' : !leaderboard.data || lookingForOwn ? 'waiting' : 'ready'}
          own={value}
          unit={challenge.unit}
          viewer={client}
          more={morePlaces}
          busy={leaderboard.isFetching}
          onMore={() => void readPlaces()}
          onRetry={() => void leaderboard.refetch()}
        />
      ) : null}
      {closed ? null : <Overline header style={s.notes}>Notes from the group</Overline>}
    </View>
  );

  const details = (
    <HapticPressable intent="light" onPress={() => setDetailsOpen(true)} accessibilityRole="button" accessibilityLabel="Challenge details"
      style={s.info} testID="community-challenge-details">
      <Ionicons name="information-circle-outline" size={24} color={fp.onDeep} />
    </HapticPressable>
  );

  return (
    <CommunityPage {...bar} trailing={details}
      subtitle={[spanWords(challenge, now), setByName ? `Set by ${setByName}` : null].filter(Boolean).join(' · ') || undefined}>
      {actionError ? (
        <HapticPressable
          intent="light"
          onPress={() => setActionError(null)}
          accessibilityRole="button"
          // CRISIS-TEXT-M: a banner that leads with the 911 / 988 line is spoken whole; any other keeps today's label.
          accessibilityLabel={leadsWithCrisisLine(actionError) ? actionError : 'Dismiss this message'}
          accessibilityHint={leadsWithCrisisLine(actionError) ? 'Dismiss this message' : undefined}
          // CRISIS-LINE-CALL-M: a tap on a number is the link's own and leaves the banner; a screen reader gets the numbers here.
          {...(leadsWithCrisisLine(actionError) ? DIAL_ACTIONS : null)}
          // The failure banner is announced to assistive tech: `polite`
          // re-reads it on mount, and the effect's announceForAccessibility
          // covers focus that is elsewhere on the screen.
          accessibilityLiveRegion="polite"
          testID="community-challenge-action-error"
          style={s.banner}
        >
          <Text style={s.bannerText} {...crisisWords(actionError)} />
          <Ionicons name="close" size={18} color={fp.n700} />
        </HapticPressable>
      ) : null}

      <ChallengeNotes
        head={head}
        notes={commentData}
        author={author}
        viewer={client}
        // What did not load and what is truly empty are two states, never one for the other.
        state={closed ? 'closed' : comments.isError ? 'failed' : commentsResolvedEmpty ? 'empty' : comments.isFetchingNextPage ? 'more' : 'ready'}
        onEnd={onCommentsEndReached}
        onRetry={() => void comments.refetch()}
        onFirst={focusComposer}
        refreshing={pulled}
        onRefresh={refresh}
      />

      {closed ? <ConversationClosedLine testID="community-challenge-closed" /> : !open ? null : <ComposerInput
        ref={composerRef}
        onSubmit={async (body, idempotencyKey) => {
          await commentMutation.mutateAsync({ body, idempotencyKey });
        }}
        maxLength={COMMENT_MAX}
        sending={commentMutation.isPending}
        placeholder="Send a word of encouragement…"
        unsentPlace={challengeId ? `challenge:${challengeId}` : undefined}
        testID="community-challenge-composer"
      />}

      <ChallengeProgressSheet
        visible={sheet.open}
        challenge={challenge}
        participation={sheet.mine}
        onSubmit={(next) => writes.log(challengeId, next)}
        onClose={() => setSheet((was) => ({ ...was, open: false }))}
        submitting={writes.logging}
        testID="community-challenge-progress-sheet"
      />
      {detailsOpen ? (
        <ChallengeDetails challenge={challenge} coach={setByName} onClose={() => setDetailsOpen(false)}
          onStop={optedIn ? () => { setDetailsOpen(false); void share(false); } : undefined} />
      ) : null}
    </CommunityPage>
  );
}

const s = StyleSheet.create({
  off: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  words: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 24, color: fp.n700, textAlign: 'center' },
  wait: { padding: 16 },
  info: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  // Measured on the board, page 4, at 390 wide: the card 16 from the sides, 20 inside.
  card: { marginHorizontal: 16, padding: 20, paddingBottom: 18, borderRadius: 20, backgroundColor: fp.deep },
  title: { ...TITLE, fontSize: 26, lineHeight: 30, color: fp.onDeep },
  toJoin: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 24, color: fp.onDeep, marginTop: 8 },
  foot: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.onDeepMuted, marginTop: 10 },
  main: { marginTop: 6, marginHorizontal: 16 },
  description: { fontFamily: 'Inter_400Regular', fontSize: 17, lineHeight: 28, color: fp.ink, marginTop: 16, marginHorizontal: 20 },
  notes: { marginTop: 20, marginBottom: 2, marginHorizontal: 20 },
  banner: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', columnGap: 12, marginTop: 12, marginHorizontal: 16, paddingHorizontal: 16, paddingVertical: 12,
    borderWidth: 1, borderColor: fp.sageLine, borderRadius: radius.input, backgroundColor: neutral[0],
  },
  bannerText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 22, color: fp.ink },
});
