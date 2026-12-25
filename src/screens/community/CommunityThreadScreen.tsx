/**
 * CommunityThreadScreen — single thread / post detail (product plan §3 row 3:
 * threads are first-class full-screen on mobile). Shows the post, a reaction
 * bar, the comment list, and an inline comment composer. Comments are
 * optimistic with rollback (UX gate §7).
 *
 * COMMUNITY-C-3-M (Style C, C6CHAT-S-V2 S2_c03): the shared green bar says
 * Post; under it one list. The post is its first part, a white card that
 * scrolls away with the replies, so a post of any length leaves the replies
 * and the reply box in reach; the replies are the rows of a second card. Post
 * and replies carry a letter tile (from a sent name alone) and an author/time
 * line: "You" and "Your coach" come from ids, any other name only when the
 * server sends one, otherwise only the time. Reactions show the server's
 * summary (the post's own, else the one the last tap returned) and flip while
 * a tap is in flight. The author can delete their own post. Post and replies
 * each distinguish waiting and failure, and replies a true empty, which is
 * read again when the page comes back to the front. A reply just sent is
 * brought into view, however many stand above it. Safety handlers and
 * moderation behaviour stay intact.
 *
 * REMOVED-BY-M3: a post or reply a coach removed reads as one quiet line
 * (removed/removedRowLine) under its author/time line: no title, words,
 * reactions, menu or reply box. Older servers send no removed keys, so
 * nothing changes there.
 */
import React, { useEffect, useRef, useState, type RefObject } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Keyboard,
  RefreshControl,
  type ScrollView,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../../theme/useTheme';
import { colors, layout, radius, spacing, typography } from '../../theme/tokens';
import HapticPressable from '../../components/HapticPressable';
import CommunityPage from '../../components/community/CommunityPage';
import { CommunityDidNotLoad, CommunityWait, useReadAgainWhenEmpty } from '../../components/community/CommunityStates';
import type { ComposerInputHandle } from '../../components/community/ComposerInput';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  usePostComments,
  useAddComment,
  useReactToPost,
  useDeletePost,
  useCommunityMe,
  isOptimisticId,
  settleRemovedPost,
} from '../../hooks/useCommunity';
import type {
  CommunityReactionEmoji,
  CommunityReactionSummary,
} from '../../api/communityApi';
import { removedRowsApi } from '../../api/communityRemovedRows';
import VoiceRemovedPlaceholder from '../../components/community/removed/VoiceRemovedPlaceholder';
import { removedRowLine } from '../../components/community/removed/removedRowLine';
import { useQuery } from '@tanstack/react-query';
import { describeCommunityFailure } from '../../api/communityErrors';
import { crisisAlert } from '../../lib/crisisDial';
import { useConversationClosed, useServerAnswered, ConversationClosedLine } from '../../components/messaging/ConversationClosed';
import { SafetyHold, useSafetyHolds } from '../../components/community/SafetyHold';
import SafetyMenu from '../../components/community/SafetyMenu';
import { formatRelative } from '../../components/community/SearchResultRow';
import {
  ReactionBar,
  ComposerInput,
} from '../../components/community';
import type { CommunityNav, CommunityRoute } from './communityNavTypes';

const COMMENT_MAX = 2000; // mirror backend CreateCommentDto

/** "You" or "Your coach" from ids, else the server's first name, else null. */
export function authorLabel(
  authorUserId: string | null | undefined,
  authorName: string | null | undefined,
  viewerUserId: string | null | undefined,
  viewerCoachId: string | null | undefined,
): string | null {
  if (authorUserId && authorUserId === viewerUserId) return 'You';
  const name = authorName?.trim() || null;
  if (authorUserId && authorUserId === viewerCoachId) {
    return name ? `${name}, your coach` : 'Your coach';
  }
  return name;
}

/** "Sam · 2h", or only the time when the author is unknown. */
export function metaLine(label: string | null, when: string): string {
  const line = [label, when].filter(Boolean).join(' · ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** The summary with an in-flight tap applied, so the chip flips at once. */
export function withPendingTap(
  reactions: CommunityReactionSummary[],
  pending: { emoji: CommunityReactionEmoji; active: boolean } | null,
): CommunityReactionSummary[] {
  if (!pending) return reactions;
  const on = !pending.active;
  const current = reactions.find((r) => r.emoji === pending.emoji);
  if (!current) {
    return on
      ? [...reactions, { emoji: pending.emoji, count: 1, reacted_by_me: true }]
      : reactions;
  }
  if (current.reacted_by_me === on) return reactions;
  return reactions.map((r) =>
    r.emoji === pending.emoji
      ? { ...r, reacted_by_me: on, count: Math.max(0, r.count + (on ? 1 : -1)) }
      : r,
  );
}

/** The first letter of a sent name on a small tile: forest for the person's own coach, else pale. Not read out: the line beside it is. */
function LetterTile({ name, coach, small = false }: { name: string | null | undefined; coach: boolean; small?: boolean }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const letter = Array.from(name?.trim() ?? '')[0]?.toUpperCase();
  return (
    <View style={[styles.tile, small && styles.tileSmall, { backgroundColor: coach ? sc.accent : sc.surface.sage }]}
      importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {letter ? <Text maxFontSizeMultiplier={1.3} style={[styles.strong, small && styles.strongSmall, { color: coach ? sc.textOnAccent : sc.accent }]}>{letter}</Text> : null}
    </View>
  );
}

/** metaLine as one text in two runs: the name strong, the time small and grey beside it. */
function NameLine({ label, when, small = false, testID }: { label: string | null; when: string; small?: boolean; testID: string }): React.ReactElement | null {
  const { semanticColors } = useTheme();
  const line = metaLine(label, when);
  if (!line) return null;
  const name = line.slice(0, label?.length ?? 0);
  return (
    <Text testID={testID} style={styles.when}>
      {name ? <Text style={[styles.strong, small && styles.strongSmall, { color: semanticColors.textPrimary }]}>{name}</Text> : null}
      {line.slice(name.length).replace('· ', '·\u00A0') /* the dot stays with the time when the line breaks */}
    </Text>
  );
}

const MOMENT = 1000;
const LONGEST = 10_000; // for a read that does not answer
/**
 * A reply just sent comes into view, however many stand above it. The list knows the height of drawn rows alone, so its end
 * moves on as the page reaches it: from the send on the page goes to the end each time the list has grown, until the answer
 * is here, the last reply is drawn and nothing has grown for a moment. While the list is `reading` it waits for what that
 * brings, but no longer than LONGEST. A drag, or a tap on the iPhone's status bar, ends it at once, and so does a reply that
 * the server did not take.
 */
function useSentInView(list: RefObject<FlatList | null>, sending: string | null, reading: boolean) {
  const still = useReducedMotion();
  const now = useRef<{ on: boolean; answered: boolean; drawn: boolean; rest?: ReturnType<typeof setTimeout> }>({ on: false, answered: false, drawn: false }).current;
  const stop = () => { now.on = false; clearTimeout(now.rest); };
  // Not by the clock alone: a slow phone can need longer than a moment for one stretch of the way.
  const rest = () => {
    if (!now.on || !now.answered || !now.drawn) return;
    clearTimeout(now.rest);
    now.rest = setTimeout(stop, latest.current.reading ? LONGEST : MOMENT);
  };
  // The scroll view's own end, as ui/layout/keepInView: the list's scrollToEnd guesses at a row it has not drawn, and stops short.
  const toEnd = () => {
    if (!now.on) return;
    (list.current?.getNativeScrollRef() as unknown as ScrollView | null | undefined)?.scrollToEnd({ animated: !still });
    rest();
  };
  const latest = useRef({ toEnd, rest, reading });
  latest.current = { toEnd, rest, reading };
  useEffect(() => { if (sending) latest.current.toEnd(); }, [sending]); // it is in the list now; a row past the drawn ones adds no height yet
  useEffect(() => { latest.current.rest(); }, [reading]); // the read after the answer has begun, or is over
  useEffect(() => () => clearTimeout(now.rest), [now]);
  return {
    toEnd,
    stop,
    start: () => { stop(); now.on = true; now.answered = false; now.drawn = false; },
    answered: () => { now.answered = true; rest(); },
    lastDrawn: () => { now.drawn = true; rest(); },
  };
}

export default function CommunityThreadScreen(): React.ReactElement {
  const { semanticColors } = useTheme();
  const navigation = useNavigation<CommunityNav>();
  const route = useRoute<CommunityRoute<'CommunityThread'>>();
  const postId = route.params?.postId ?? '';
  const client = useCurrentUser();
  const me = useCommunityMe();
  const workspaceId = me.data?.workspace_id ?? '';

  const post = useQuery({
    queryKey: ['community', 'post', postId],
    queryFn: async ({ client: qc }) => {
      const read = await removedRowsApi.getPost(postId);
      settleRemovedPost(qc, read);
      return read;
    },
    enabled: !!postId,
  });
  const comments = usePostComments(postId);
  const addComment = useAddComment(postId, client?.id ?? '');
  const react = useReactToPost(workspaceId);
  const deletePost = useDeletePost(workspaceId);
  const composerRef = useRef<ComposerInputHandle>(null);
  const list = useRef<FlatList>(null);
  // BLOCK-ALL-M: banned from the space (or the post is gone behind a block) -> no reply box, no "Be the first to reply".
  // FX-872: the reply box, react and "Be the first to reply" draw only once both reads came back (closed until open);
  // closed shows none of the post's words either.
  const { closed, open, close } = useConversationClosed(
    null,
    [post.error, comments.error],
    useServerAnswered(post, comments),
  );
  const [refreshing, setRefreshing] = useState(false);

  const data = comments.data ?? [];
  const holds = useSafetyHolds(); // REPORT-ANY-M: a hold on the post or a reply opens its ••• menu
  // A tap on the words puts the keyboard away, as a tap beside them does (the list leaves it to what takes the touch).
  const held = (key: string) => ({ ...holds.hold(key), onPress: Keyboard.dismiss, android_disableSound: true });
  const p = closed ? undefined : post.data;
  const isOwnPost = !!p && !!client?.id && p.author_user_id === client.id;
  const removedLine = p ? removedRowLine(p, 'post', client?.id) : null;
  const live = open && !removedLine;
  // FR-RBM3 (LS-RBM3 B1): a post the server says was removed shows none of its replies, even ones
  // still cached from before when the reply re-read failed or has not come back.
  const fenced = closed || !!removedLine;
  const pendingTap =
    react.isPending && react.variables?.postId === postId ? react.variables : null;
  const reactions = withPendingTap(p?.reactions ?? react.data?.reactions ?? [], pendingTap);
  // The post's own read failed and there is nothing of it to show (a refused read is closed, not failed).
  const postFailed = !p && !closed && post.isError;
  // "No replies yet" is read again when the page is back in front; while that read runs the replies wait.
  const rereading = useReadAgainWhenEmpty(comments, live && comments.data?.length === 0);
  // A reply of this person that is on its way stands last in the list.
  const last = data[data.length - 1]?.id;
  const sent = useSentInView(list, last && isOptimisticId(last) ? last : null, comments.isFetching);
  // A deep link can open the thread with nothing beneath it on the stack.
  const leave = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('CommunityTab');
  };
  const readBoth = () => Promise.all([post.refetch(), comments.refetch()]);
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await readBoth();
    } finally {
      setRefreshing(false);
    }
  };

  const card = { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.surface.sageLine };
  // An element, not a component made here: so an open menu of the three dots outlives a new answer.
  const head = p ? (
    <View style={[styles.card, styles.gap, card]}>
      <View style={styles.row}>
        <LetterTile name={p.author_name} coach={!!client?.coach_id && p.author_user_id === client.coach_id} />
        <SafetyHold hold={removedLine ? undefined : held('post')} style={styles.flex}>
          <NameLine label={authorLabel(p.author_user_id, p.author_name, client?.id, client?.coach_id)}
            when={p.created_at ? formatRelative(p.created_at) : ''} testID="community-thread-post-meta" />
        </SafetyHold>
        {removedLine ? null : (
          <View style={styles.postMenu}>
            <SafetyMenu
              ref={holds.menu('post')}
              targetType="post"
              targetId={p.id}
              authorUserId={p.author_user_id}
              authorName={p.author_name}
              viewerUserId={client?.id}
              viewerCoachId={client?.coach_id}
              onBlocked={() => navigation.goBack()}
              onDelete={isOwnPost ? async () => {
                await deletePost.mutateAsync(p.id);
                leave();
              } : undefined}
              contentNoun="post"
              testID="community-thread-post-safety"
            />
          </View>
        )}
      </View>
      {removedLine ? <VoiceRemovedPlaceholder line={removedLine} testID="community-thread-post-removed" />
        : p.title || p.body ? (
          <SafetyHold hold={held('post')} style={styles.words}>
            {p.title ? <Text accessibilityRole="header" testID="community-thread-header" style={[styles.title, { color: semanticColors.textPrimary }]}>{p.title}</Text> : null}
            {p.body ? <Text style={[styles.body, { color: semanticColors.textPrimary }]}>{p.body}</Text> : null}
          </SafetyHold>
        ) : null}
      {live ? (
        <View style={styles.reactions}>
          <ReactionBar reactions={reactions} onToggle={(emoji, active) => react.mutate({ postId, emoji, active })} testID="community-thread-reactions" />
        </View>
      ) : null}
    </View>
  ) : postFailed ? (
    <View style={styles.gap}>
      <CommunityDidNotLoad words="This post did not load. Check your connection, then try again." onRetry={() => void readBoth()}
        busy={post.isFetching} retryTestID={comments.isError ? 'community-thread-retry' : 'community-thread-post-retry'} />
    </View>
  ) : post.isLoading && !closed ? <View style={[styles.side, styles.gap]}><CommunityWait /></View> : null;

  const noRows = fenced ? null : comments.isLoading || rereading ? (
    <View style={styles.side}><CommunityWait words="Loading replies…" /></View>
  ) : comments.isError ? postFailed ? null : (
    <View style={[styles.card, card]}>
      <Text style={styles.quiet}>Replies did not load. Check your connection, then try again.</Text>
      <HapticPressable onPress={() => void comments.refetch()}
        accessibilityRole="button" accessibilityLabel="Try again" testID="community-thread-retry" style={styles.replyAction}>
        <Text style={[typography.bodyMd, { color: semanticColors.accentText }]}>Try again</Text>
      </HapticPressable>
    </View>
  ) : live ? (
    <View style={[styles.card, card]}>
      <Text testID="community-thread-empty" style={styles.quiet}>No replies yet</Text>
      <HapticPressable onPress={() => composerRef.current?.focus()} style={styles.replyAction}
        accessibilityRole="button" accessibilityLabel="Be the first to reply" testID="community-thread-empty-action">
        <Text style={[typography.bodyMd, { color: semanticColors.accentText }]}>Be the first to reply</Text>
      </HapticPressable>
    </View>
  ) : null;

  return (
    <CommunityPage title="Post" headerTestID="community-thread" testID="community-thread-screen">
        <FlatList
          ref={list}
          testID="community-thread-replies"
          data={fenced ? [] : data}
          keyExtractor={(c) => c.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScrollBeginDrag={sent.stop}
          onScrollToTop={sent.stop}
          onContentSizeChange={sent.toEnd}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh}
              tintColor={semanticColors.textMuted} colors={[semanticColors.accent]} />
          }
          ListHeaderComponent={head}
          ListEmptyComponent={noRows}
          renderItem={({ item, index }) => {
            const replyRemoved = removedRowLine(item, 'comment', client?.id);
            const quiet = !!replyRemoved || (!!client?.id && item.author_user_id === client.id); // no menu, and no hold that opens one
            const hold = quiet ? undefined : held(item.id);
            return (
              <View
                style={[styles.reply, card, index === 0 && styles.first, index === data.length - 1 && styles.last]}
                testID={`comment-${item.id}`}
                onLayout={index === data.length - 1 ? sent.lastDrawn : undefined}
              >
                <LetterTile small name={item.author_name} coach={!!client?.coach_id && item.author_user_id === client.coach_id} />
                <View style={styles.flex}>
                  <View style={styles.replyLine}>
                    <SafetyHold hold={hold} style={styles.flex}>
                      <NameLine small label={authorLabel(item.author_user_id, item.author_name, client?.id, client?.coach_id)}
                        when={isOptimisticId(item.id) ? 'Sending…' : formatRelative(item.created_at)} testID={`comment-meta-${item.id}`} />
                    </SafetyHold>
                    {quiet ? null : <View style={styles.replyMenu}><SafetyMenu
                      ref={holds.menu(item.id)}
                      targetType="comment"
                      targetId={item.id}
                      authorUserId={item.author_user_id}
                      authorName={item.author_name}
                      viewerUserId={client?.id}
                      viewerCoachId={client?.coach_id}
                      testID={`comment-safety-${item.id}`}
                    /></View>}
                  </View>
                  <SafetyHold hold={hold}>
                    {replyRemoved ? (
                      <VoiceRemovedPlaceholder line={replyRemoved} testID={`comment-removed-${item.id}`} />
                    ) : (
                      <Text style={[styles.replyWords, { color: semanticColors.textPrimary }]}>{item.body}</Text>
                    )}
                  </SafetyHold>
                </View>
              </View>
            );
          }}
          contentContainerStyle={styles.list}
          style={styles.flex}
        />

        {closed ? <ConversationClosedLine testID="community-thread-closed" /> : !live ? null : <ComposerInput
          ref={composerRef}
          placeholder="Add a reply"
          maxLength={COMMENT_MAX}
          sending={addComment.isPending}
          onSubmit={(body, idempotencyKey) => {
            sent.start();
            return addComment.mutateAsync({ body, idempotencyKey }).then(
              sent.answered,
              (err: unknown) => {
                sent.stop();
                // Apple 1.2 content filter: keep the draft (the composer
                // restores it on rejection) and say why. Every other failure
                // gets specific copy or a support reference.
                if (!close(err)) {
                  const failure = describeCommunityFailure(err, 'send_reply');
                  crisisAlert(failure.title, failure.message);
                }
                throw err;
              },
            );
          }}
          unsentPlace={postId ? `reply:${postId}` : undefined}
          voiceB
          testID="community-thread-composer"
        />}
    </CommunityPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingTop: spacing.lg, paddingBottom: spacing.xl },
  side: { marginHorizontal: layout.gutter },
  gap: { marginBottom: spacing.md },
  card: { marginHorizontal: layout.gutter, borderWidth: 1, borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // The dots stand 16 from the card's edge; their 44 pt field reaches over it.
  postMenu: { marginRight: -13, marginLeft: -spacing.md },
  tile: { width: 44, height: 44, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center' },
  tileSmall: { width: 36, height: 36, borderRadius: 10 },
  strong: { fontFamily: typography.micro.fontFamily, fontWeight: typography.micro.fontWeight, fontSize: 16, lineHeight: 22, letterSpacing: 0 },
  strongSmall: { fontSize: 15 },
  when: { ...typography.bodySmall, fontSize: 13, color: colors.graphite, fontVariant: ['tabular-nums'] },
  words: { gap: spacing.sm },
  title: { ...typography.h2, fontSize: 26, lineHeight: 32 },
  body: { ...typography.body, fontSize: 17, lineHeight: 27 },
  reactions: { marginHorizontal: -spacing.lg, marginBottom: -spacing.sm }, // the bar brings its own room
  quiet: { ...typography.bodySmall, color: colors.graphite },
  replyAction: { minHeight: 44, justifyContent: 'center' },
  // One white card under the post: each row paints its part, the first and the last carry the corners.
  reply: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginHorizontal: layout.gutter,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  first: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  // The dots stand on the line of name and time; their 44 pt field reaches over it, and lies over the words under it.
  replyLine: { flexDirection: 'row', alignItems: 'center', zIndex: 1 },
  replyMenu: { marginRight: -13, marginVertical: -11 },
  replyWords: { ...typography.body, lineHeight: 23 }, // lines as close as the drawing's, 1.45 of the letter
});
