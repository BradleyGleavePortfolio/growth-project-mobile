/**
 * CommunityLessonDetailScreen — a single classroom lesson (v3-2), read-only.
 *
 * Shows the lesson title, body, a release-lock badge when the lesson is
 * published-but-not-yet-released, and its media as the rows of one card. The
 * mobile surface does NOT play media inline (that is a later lane); each row
 * surfaces the media kind, an optional duration, and whether a signed URL is
 * currently available — a row whose `url` is null renders DISABLED (a missing
 * signed URL is a transient/unconfigured-storage condition, not a tap target),
 * rather than a broken link (DESIGN_INTELLIGENCE §3.4 — no dead/broken
 * affordances).
 *
 * A release-locked lesson suppresses media entirely and explains it will unlock
 * later, so the student is never handed playback they cannot use.
 *
 * Registered in CommunityNavigator only when `featureFlags.communityClassroom`
 * is true, so when the flag is OFF the screen never enters the tree. As a
 * defense-in-depth guard the body still renders a neutral "not available"
 * state. Tokens only; line Ionicons only.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import {
  AccessibilityInfo,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/useTheme';
import { colors, layout, radius, spacing, typography } from '../../theme/tokens';
import { featureFlags } from '../../config/featureFlags';
import CommunityPage from '../../components/community/CommunityPage';
import { CommunityDidNotLoad, CommunityWait } from '../../components/community/CommunityStates';
import LessonReleaseLockBadge from '../../components/community/LessonReleaseLockBadge';
import { StyleCMastheadView } from '../../ui/layout/StyleCPage';
import {
  communityClassroomApi,
  type ClassroomMedia,
  type ClassroomMediaKind,
} from '../../api/communityClassroomApi';
import type { CommunityRoute } from './communityNavTypes';

const MEDIA_ICON: Record<ClassroomMediaKind, keyof typeof Ionicons.glyphMap> = {
  video: 'videocam-outline',
  audio: 'headset-outline',
  pdf: 'document-text-outline',
  image: 'image-outline',
};

const MEDIA_NOUN: Record<ClassroomMediaKind, string> = {
  video: 'Video',
  audio: 'Audio',
  pdf: 'PDF',
  image: 'Image',
};

/** "3:04" / "1:02:09" / null when no duration is known. */
export function formatDuration(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

function MediaRow({ media, first, testID }: { media: ClassroomMedia; first: boolean; testID: string }): React.ReactElement {
  const { semanticColors } = useTheme();
  const available = media.url !== null;
  const duration = formatDuration(media.duration_sec);
  const noun = MEDIA_NOUN[media.kind];
  const detail = available
    ? duration
      ? `${noun} · ${duration}`
      : noun
    : `${noun} · preparing`;

  return (
    <View
      style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: semanticColors.surface.sageLine }]}
      // A row is informational here (no inline playback yet). When the signed
      // URL is missing it reads as "preparing" and is explicitly disabled.
      accessibilityRole="text"
      accessibilityState={{ disabled: !available }}
      accessibilityLabel={detail}
      testID={testID}
    >
      <View style={[styles.tile, { backgroundColor: available ? semanticColors.surface.sage : semanticColors.disabledBg }]}>
        <Ionicons name={MEDIA_ICON[media.kind]} size={22} color={available ? semanticColors.accent : semanticColors.textOnDisabled} />
      </View>
      <Text style={[styles.rowLabel, { color: available ? semanticColors.textPrimary : semanticColors.textOnDisabled }]}>{detail}</Text>
    </View>
  );
}

export default function CommunityLessonDetailScreen(): React.ReactElement {
  const { semanticColors } = useTheme();
  const route = useRoute<CommunityRoute<'CommunityLessonDetail'>>();
  const postId = route.params?.postId ?? '';

  const lesson = useQuery({
    queryKey: ['community', 'classroom', 'lesson', postId],
    queryFn: () => communityClassroomApi.getLesson(postId),
    enabled: !!postId && featureFlags.communityClassroom,
  });

  const locked = lesson.data?.release_locked ?? false;
  const media = useMemo(
    // A locked lesson suppresses media entirely (the student cannot use it
    // yet); an unlocked lesson shows its tiles in server order.
    () => (locked ? [] : (lesson.data?.media ?? [])),
    [locked, lesson.data],
  );

  // Announce the lesson title once it loads so a screen-reader user gets a
  // landmark for the detail they navigated into.
  const announced = useRef(false);
  const title = lesson.data?.title;
  useEffect(() => {
    if (!lesson.isSuccess || announced.current || !title) return;
    announced.current = true;
    AccessibilityInfo.announceForAccessibility(`Lesson, ${title}`);
  }, [lesson.isSuccess, title]);

  const card = [styles.card, { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.surface.sageLine }];

  // Defense-in-depth: never reachable with the flag off (route not registered).
  if (!featureFlags.communityClassroom) {
    return (
      <CommunityPage title="Lesson" headerTestID="community-lesson-header">
        <View style={card}><Text style={styles.note}>This lesson is not available right now.</Text></View>
      </CommunityPage>
    );
  }

  if (lesson.isLoading) {
    return (
      <CommunityPage title="Lesson" headerTestID="community-lesson-header">
        <View style={styles.wait}><CommunityWait label="Loading lesson" words="Loading lesson…" testID="community-lesson-loading" /></View>
      </CommunityPage>
    );
  }

  if (lesson.isError || !lesson.data) {
    return (
      <CommunityPage title="Lesson" headerTestID="community-lesson-header">
        <CommunityDidNotLoad words="This lesson did not load. Check your connection, then try again." onRetry={() => void lesson.refetch()}
          testID="community-lesson-error" retryTestID="community-lesson-retry" />
      </CommunityPage>
    );
  }

  const post = lesson.data;
  const green = { backgroundColor: semanticColors.surface.masthead };

  return (
    <CommunityPage title="Lesson" headerTestID="community-lesson-header">
      <ScrollView contentContainerStyle={styles.content} testID="community-lesson-scroll">
        {/* iOS overscroll above the title stays the bar's green, never a strip of the page. */}
        <View style={[styles.over, green]} importantForAccessibility="no" accessibilityElementsHidden pointerEvents="none" />
        <StyleCMastheadView title={post.title} compact foot="round" style={[styles.mast, green]}>
          {locked ? <View style={styles.lock}><LessonReleaseLockBadge releaseAt={post.release_at} testID="community-lesson-lock" /></View> : null}
        </StyleCMastheadView>

        {post.body_markdown || locked ? (
          <View style={card}>
            {post.body_markdown ? (
              // Plain-text rendering for now: the body is shown verbatim (no
              // markdown engine in this lane), so untrusted markup is never
              // interpreted as rich text. A dedicated renderer is a later lane.
              <Text style={[typography.body, { color: semanticColors.textPrimary }]} testID="community-lesson-body">
                {post.body_markdown}
              </Text>
            ) : null}
            {locked ? <Text style={styles.note} testID="community-lesson-locked-note">This lesson unlocks later. Check back soon to see the rest.</Text> : null}
          </View>
        ) : null}

        {media.length > 0 ? (
          <View style={[card, styles.media]} testID="community-lesson-media">
            {media.map((m, idx) => <MediaRow key={m.id} media={m} first={idx === 0} testID={`community-lesson-media-${idx}`} />)}
          </View>
        ) : null}
      </ScrollView>
    </CommunityPage>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xl },
  over: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  mast: { paddingTop: spacing.xs },
  lock: { marginTop: spacing.md },
  wait: { marginHorizontal: layout.gutter, marginTop: spacing.lg },
  card: { marginHorizontal: layout.gutter, marginTop: spacing.lg, borderWidth: 1, borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  note: { ...typography.bodySmall, color: colors.graphite },
  media: { paddingVertical: 0, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  tile: { width: 44, height: 44, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { ...typography.bodyMd, fontFamily: typography.micro.fontFamily, fontWeight: typography.micro.fontWeight, flex: 1 },
});
