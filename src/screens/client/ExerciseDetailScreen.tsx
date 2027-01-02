/**
 * ExerciseDetailScreen: an exercise's own page, with its clip, a coach's own video, an animation, or none of them.
 *
 * Backed by `GET /exercise-catalog/:idOrSlug` (PR
 * `feat/video-library-v1-backend`). The backend mints a signed Mux HLS
 * URL on demand and returns it as `playbackUrl`; if no asset is
 * attached, `playbackUrl` is `null` and there is no player. The page
 * then says that no demonstration is available only when it has no
 * steps to read either.
 *
 * CLIP-PAGE-M, two kinds of `playbackUrl`:
 * - A clip: one MP4 file on an exercise of our own list. It moves by itself, over and over, without sound and next to the
 *   client's music, as on the pages of the workout (active-workout/line/ClipPlayer.tsx, the same player for both). A tap
 *   shows it full screen. With reduced motion its first picture stands still and full screen it runs once. It stands
 *   above the client's history, so a long history never moves it off the first screen (#ALM-E253).
 * - Anything else is a coach's own video (a Mux HLS stream): sound, the phone's own controls, full screen, picture in
 *   picture, one run, and it starts by a tap. It keeps its place under the history, as an animation does.
 *
 * Mounted both as a regular stack screen (from ExerciseLibrary) and as
 * a modal from the in-workout flow. The presentation is owned by the
 * navigator; the screen itself is presentation-agnostic.
 *
 * REFINE-986: the screen sets its own bar as C2_detail draws it (rows 130-161), for every way in: no title and no
 * back label, and the drawn play control at the right only while a press has something to do (a tap scrolls to the
 * demonstration and starts a coach's video; with an animation, only while the history sits above it; never with a clip,
 * which moves already). ClientNavigator.tsx
 * gives the bar its green (WORKOUT-C-2-M) and this page the same green behind the phone's clock.
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  type LayoutChangeEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SkeletonScreen } from '../../ui/skeletons/Skeleton';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { exerciseCatalogApi } from '../../api/exerciseCatalog';
import type { ExerciseDetail } from '../../types/exerciseCatalog';
import { layout, radius, spacing, typography } from '../../theme/tokens';
import type { SemanticTokens } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import HapticPressable from '../../components/HapticPressable';
import type { WorkoutStackParamList } from '../../navigation/ClientNavigator';
import { BackArrow } from './habits/CheckInPage';
import { mast, MastheadBand, sectionHead } from './workouts/workoutStyleC';
import { exerciseHistoryApi, type ExerciseHistory } from '../../api/exerciseHistoryApi';
import { ExerciseHistoryStyleC, historyIsDrawn } from './workouts/exerciseHistoryStyleC';
import { isBodyWeightExercise } from '../../utils/workout/bodyWeight';
import { ClipPlayer } from './active-workout/line/ClipPlayer';
import { howItGoes } from './active-workout/line/clipSlot';
import { clipLimits, lineColors } from './active-workout/line/lineRules';
import { clipSource, listIdOf, useClip, type ClipOf } from './active-workout/line/useClips';

type Props = NativeStackScreenProps<WorkoutStackParamList, 'ExerciseDetail'>;

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
/**
 * The meta line as C2_detail draws it (rows 287-307, "Chest · Barbell"): the body part and the first equipment, each
 * with a capital first letter; one of them alone; the two equal, once. With neither, main's line exactly.
 */
export function metaLine(d: Pick<ExerciseDetail, 'primaryMuscle' | 'category' | 'difficulty' | 'equipment'>): string {
  const facts = [d.category, (d.equipment ?? [])[0]].map((x) => (x ?? '').trim()).filter(Boolean);
  if (facts.length === 0) return [d.primaryMuscle, d.category, d.difficulty].filter(Boolean).join(' · ');
  const once = facts.length === 2 && facts[0].toLowerCase() === facts[1].toLowerCase() ? [facts[0]] : facts;
  return once.map(capital).join(' · ');
}

/**
 * C2_detail's play triangle (cols 703-726, rows 130-161: 15.5 pt tall) in a 44 pt box at the bar's right. Its spoken
 * name says what a press does (REFINE-986R2): a video plays; an animation, already moving, is brought into view.
 */
function PlayControl({ onPress, color, kind }: { onPress: () => void; color: string; kind: 'video' | 'animation' }) {
  return (
    <HapticPressable
      disableAnimation onPress={onPress} accessibilityRole="button"
      accessibilityLabel={kind === 'video' ? 'Play demonstration' : 'Show demonstration'}
      testID="exercise-detail-play" style={playBox.box}
    >
      <Ionicons name="play-outline" size={21} color={color} />
    </HapticPressable>
  );
}
const playBox = StyleSheet.create({
  box: { minWidth: layout.touchMin, minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
});

/** The clip of our own list, in a frame of its own shape and as wide as the words. It says when it did not load. */
function ExerciseClip({ of, link, onFailed }: { of: ClipOf; link: string; onFailed: () => void }) {
  const clip = useClip(of, link);
  const lost = !clip;
  useEffect(() => { if (lost) onFailed(); }, [lost, onFailed]);
  if (!clip) return null;
  return (
    <View style={[clipFrame.box, { aspectRatio: 1 / clipLimits(clip.shape, false, 1).max }]} testID="exercise-detail-clip">
      <ClipPlayer player={clip.player} spoken={howItGoes(of.exerciseName)} color={lineColors.light.panel} onFirstPicture={clip.onFirstPicture} fullScreen />
    </View>
  );
}
const clipFrame = StyleSheet.create({
  box: { width: '100%', borderRadius: radius.card, overflow: 'hidden', backgroundColor: lineColors.light.panel },
});

/** A coach's own video. A part of its own, so that a page without one holds no player (the clips' copies wait for that). */
function CoachVideo({ url, starts, onFailed, ...view }: {
  url: string; starts: React.MutableRefObject<() => void>; onFailed: () => void;
} & Pick<React.ComponentProps<typeof VideoView>, 'style' | 'onLayout'>) {
  const player = useVideoPlayer(url, (instance) => {
    // No autoplay: the client starts it, with the phone's own control or the one in the bar.
    instance.loop = false;
  });
  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onFailed();
    });
    return () => subscription.remove();
  }, [player, onFailed]);
  starts.current = () => player.play();
  return (
    <VideoView
      {...view}
      player={player}
      // SDK 56: 'allowsFullscreen' was replaced with 'fullscreenOptions.enable'.
      fullscreenOptions={{ enable: true }}
      allowsPictureInPicture
      testID="exercise-detail-player"
    />
  );
}

export default function ExerciseDetailScreen(props: Props) {
  return (
    <>
      <MastheadBand color={mast.ground} />
      <ExercisePage {...props} />
    </>
  );
}

function ExercisePage({ route, navigation }: Props) {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);

  const { idOrSlug } = route.params;
  const [detail, setDetail] = useState<ExerciseDetail | null>(null);
  // 'missing': the library has no details for this id (404, W3);
  // 'failed': no network, a timeout, a 5xx or a refusal (Retry helps).
  const [error, setError] = useState<'missing' | 'failed' | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [mediaFailed, setMediaFailed] = useState(false);
  // WORKOUT-DETAIL-M: the client's own history of this exercise (null while it loads, after a failure, or never).
  const [history, setHistory] = useState<ExerciseHistory | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMediaFailed(false);
    setHistory(null);
    exerciseCatalogApi
      .getDetail(idOrSlug)
      .then((res) => {
        if (cancelled) return;
        const next = res.data as ExerciseDetail;
        setDetail(next);
        // Read by the page's name once the catalog answers; never awaited, so the page draws as before meanwhile
        // and draws none of it when the read fails.
        exerciseHistoryApi.get(next.name).then(
          (answer) => {
            if (!cancelled) setHistory(answer);
          },
          () => undefined,
        );
      })
      .catch((err) => {
        if (!cancelled) {
          const status = (err as { response?: { status?: number } } | null)?.response?.status;
          setError(status === 404 ? 'missing' : 'failed');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrSlug, attempt]);

  const onFailed = useCallback(() => setMediaFailed(true), []);
  const playbackUrl = detail?.playbackUrl ?? null;
  // A clip is one file on an exercise our list knows; a stream is a coach's own video, also on such an exercise.
  const clipOf = useMemo(() => {
    const of = detail && clipSource({ video_url: detail.playbackUrl }) ? { exerciseId: detail.id, exerciseName: detail.name } : null;
    return of && listIdOf(of) ? of : null;
  }, [detail]);

  // The bar (C2_detail rows 130-161): no title (the page's own title is its spoken header) and a back with no label.
  // Mounted with no navigator bar (two of main's tests mount the page bare), there is no bar to set.
  // An iPhone draws no arrow on a modal, so the page brings the house's own (PHONE-FINDS-M). It closes this page only: a
  // second fast tap, while the page slides away, must not reach a live workout under it.
  useLayoutEffect(() => {
    const back = () => { if (navigation.isFocused()) navigation.goBack(); };
    navigation.setOptions?.({
      title: '', headerBackButtonDisplayMode: 'minimal',
      ...(Platform.OS === 'ios' && navigation.canGoBack?.() ? { headerLeft: () => <BackArrow onBack={back} testID="exercise-detail-back" /> } : null),
    });
  }, [navigation]);
  // The play control: only while a press has something to do (never a dead tap); a tap scrolls the page to the
  // demonstration and starts a video. A coach's video always counts, a clip moves already. An animation plays by itself, so it counts only while
  // the history is drawn above it and a press brings it into view (REFINE-986R2; LS-986R2 B1). Unset otherwise.
  const scrollRef = useRef<ScrollView>(null);
  const demoY = useRef(0);
  const demo = !loading && !error && detail && !mediaFailed
    ? (clipOf ? null : playbackUrl ? 'video' : detail.gifUrl && historyIsDrawn(history) ? 'animation' : null)
    : null;
  const starts = useRef<() => void>(() => undefined);
  const play = useRef<() => void>(() => undefined);
  play.current = () => {
    scrollRef.current?.scrollTo({ y: demoY.current, animated: true });
    if (demo === 'video') starts.current();
  };
  useLayoutEffect(() => {
    navigation.setOptions?.({
      headerRight: demo
        ? () => <PlayControl kind={demo} onPress={() => play.current()} color={mast.ink} />
        : undefined,
    });
  }, [navigation, demo]);
  const onDemoLayout = (e: LayoutChangeEvent) => {
    demoY.current = e.nativeEvent.layout.y;
  };

  if (loading) {
    return <SkeletonScreen testID="exercise-detail-loading" count={5} />;
  }

  if (error === 'missing') {
    return (
      <View style={[styles.screen, styles.center, styles.stateBody]} testID="exercise-detail-missing">
        <Text style={styles.errorText}>No details for this exercise yet.</Text>
      </View>
    );
  }

  if (error || !detail) {
    return (
      <View
        style={[styles.screen, styles.center, styles.stateBody]}
        testID="exercise-detail-error"
      >
        <Text style={styles.errorText}>
          {error ? 'Exercise details did not load. Check your connection and try again.' : 'Exercise not found.'}
        </Text>
        <HapticPressable disableAnimation style={styles.retry} accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
          <Text style={styles.retryText}>Retry</Text>
        </HapticPressable>
      </View>
    );
  }

  const demonstration = playbackUrl && clipOf && !mediaFailed ? (
    <ExerciseClip of={clipOf} link={playbackUrl} onFailed={onFailed} />
  ) : playbackUrl && !mediaFailed ? (
    <CoachVideo url={playbackUrl} starts={starts} onFailed={onFailed} style={styles.player} onLayout={onDemoLayout} />
  ) : detail.gifUrl && !mediaFailed ? (
    <Image
      source={{ uri: detail.gifUrl }}
      style={styles.player}
      resizeMode="contain"
      accessibilityLabel={`${detail.name} demonstration`}
      onError={() => setMediaFailed(true)}
      onLayout={onDemoLayout}
      testID="exercise-detail-animation"
    />
  ) : mediaFailed || detail.instructions.length === 0 ? (
    <View style={styles.noVideo} testID="exercise-detail-no-video">
      <Text style={styles.noVideoText}>
        {mediaFailed
          ? detail.instructions.length > 0
            ? 'The demonstration did not load. Follow the instructions below.'
            : 'The demonstration did not load.'
          : 'No demonstration available for this exercise.'}
      </Text>
    </View>
  ) : null;

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.screen}
      contentContainerStyle={styles.scrollContent}
      testID="exercise-detail-screen"
    >
      <Text style={styles.title} accessibilityRole="header">{detail.name}</Text>
      <Text style={styles.meta}>{metaLine(detail)}</Text>

      {clipOf ? <View style={historyIsDrawn(history) && styles.overHistory}>{demonstration}</View> : null}

      {history ? (
        <ExerciseHistoryStyleC history={history} bodyWeight={detail.equipment.some((equipment) => isBodyWeightExercise({ name: detail.name, equipment }))} />
      ) : null}

      {clipOf ? null : demonstration}

      {detail.primaryMuscle || detail.secondaryMuscles.length > 0 ? (
        <View>
          <Text style={styles.sectionHead}>MUSCLES</Text>
          {detail.primaryMuscle ? <Text style={styles.facetValue}>{detail.primaryMuscle}</Text> : null}
          {detail.secondaryMuscles.length > 0 ? (
            <Text style={styles.alsoWorks}>Also works: {detail.secondaryMuscles.join(', ')}</Text>
          ) : null}
        </View>
      ) : null}

      {detail.equipment.length > 0 ? (
        <View>
          <Text style={styles.sectionHead}>EQUIPMENT</Text>
          <Text style={styles.facetValue}>{detail.equipment.join(', ')}</Text>
        </View>
      ) : null}

      {detail.instructions.length > 0 ? (
        <View>
          <Text style={styles.sectionHead}>HOW TO</Text>
          <View style={styles.steps}>
            {detail.instructions.map((step, i) => (
              <View key={`${i}-${step.slice(0, 16)}`} style={styles.stepRow}>
                <Text style={styles.stepIndex}>{i + 1}.</Text>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

function makeStyles(sc: SemanticTokens) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: sc.bgPrimary,
    },
    // C2_detail (STYLE-WORKOUTS-M): the title and every section start at col 48 of the 2x frame, a 24 pt gutter.
    // REFINE-986: the title's ink 15 pt under the bar (the frame's bar ends at 91 pt, ink row 212).
    scrollContent: {
      paddingHorizontal: layout.gutter,
      paddingTop: spacing.sm,
      paddingBottom: spacing['3xl'],
    },
    center: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    stateBody: {
      paddingHorizontal: spacing.lg,
    },
    // The drawn letters sit 0.7 pt closer than h1's 0.6 (cols 50-335 against 50-349, the same glyph widths).
    title: {
      ...typography.h1,
      letterSpacing: 0,
      color: sc.textPrimary,
    },
    // Title ink row 212 to meta ink row 287 (37.5 pt): no margin above the meta line.
    meta: {
      ...typography.bodySmall,
      color: sc.textMuted,
      marginTop: 0,
      marginBottom: spacing.md,
    },
    player: {
      width: '100%',
      aspectRatio: 16 / 9,
      backgroundColor: sc.bgPrimary,
      borderRadius: radius.lg,
      overflow: 'hidden',
    },
    // A clip, or the line that it did not load, over the history: as far apart as two sections (the tiles bring 1 pt).
    overHistory: { marginBottom: layout.sectionPadY - 1 },
    // The demonstration's caption; the next section's own rule follows it (C2_detail rows 868-891).
    noVideo: {
      width: '100%',
      paddingVertical: spacing.md,
    },
    noVideoText: {
      ...typography.bodySmall,
      color: sc.textMuted,
    },
    // Inside a section the second line follows the value; the next section's 18 pt is the only gap after it.
    alsoWorks: {
      ...typography.bodySmall,
      color: sc.textMuted,
      marginTop: spacing.xs,
    },
    // MUSCLES, EQUIPMENT and HOW TO in C2_detail's "YOUR HISTORY" look: eyebrow over its own hairline.
    sectionHead: sectionHead(sc),
    facetValue: {
      ...typography.body,
      color: sc.textPrimary,
    },
    steps: {
      gap: spacing.md,
    },
    stepRow: {
      flexDirection: 'row',
    },
    stepIndex: {
      ...typography.bodyMd,
      color: sc.textMuted,
      fontVariant: ['tabular-nums'],
      width: 24,
    },
    stepText: {
      ...typography.body,
      color: sc.textPrimary,
      flex: 1,
    },
    errorText: {
      ...typography.body,
      color: sc.textPrimary,
      textAlign: 'center',
    },
    retry: {
      minHeight: 44,
      minWidth: 120,
      marginTop: spacing.md,
      paddingHorizontal: spacing.lg,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.button,
      backgroundColor: sc.accent,
    },
    retryText: {
      ...typography.bodyMd,
      color: sc.textOnAccent,
    },
  });
}
