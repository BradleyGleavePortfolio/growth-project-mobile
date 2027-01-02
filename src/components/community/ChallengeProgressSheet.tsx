/**
 * ChallengeProgressSheet — the bottom sheet where a participant logs progress
 * toward their OWN target for a community challenge (v3-1).
 *
 * BEHAVIORAL DESIGN (DESIGN_INTELLIGENCE Part III + §5.1):
 *   - Emotional target: the participant leaves feeling CAPABLE — they see their
 *     own progress grow in real metric units (competence feedback §3.7), never
 *     a comparison against anyone else here.
 *   - Primary path (§5.1 Step 2): a single "Log progress" action. The current
 *     value is pre-filled (smart default, Hick's Law) so the common case is one
 *     adjustment + one tap.
 *   - Progress is MONOTONIC and framed only as growth: the bar never shrinks and
 *     there is no "behind"/"failed"/"you're losing" state (§3.4, no public
 *     failure). Reaching the goal is a positive closure celebration (§5.1 Step 6).
 *   - LAST-MENDS-8: a total typed wrong (25 for 2.5) is the one exception. Where the server takes it
 *     (`can_correct_total`) a lower total is sent as a correction; that, and a total that jumps, is asked about once.
 *   - Reduced motion: the fill animation collapses to an instant set when the OS
 *     "Reduce Motion" setting is on.
 *
 * Tokens only (no raw hex). Line Ionicons only (no emoji). Accessible (>=48dp
 * targets, labelled controls, live region on the progress value).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../HapticPressable';
import { useTheme } from '../../theme/useTheme';
import { spacing, radius, motion } from '../../theme/tokens';
import { HapticService } from '../../ui/haptics/haptics.service';
import { logger } from '../../utils/logger';
import { challengeClosedWords } from '../../api/communityErrors';
import type {
  CommunityChallenge,
  CommunityChallengeParticipation,
} from '../../api/communityChallengesApi';

export interface ChallengeProgressSheetProps {
  visible: boolean;
  challenge: CommunityChallenge;
  /** The caller's participation, or null when they have not joined yet. */
  participation: CommunityChallengeParticipation | null;
  /**
   * Persist a new cumulative progress value. Resolves with the server-confirmed
   * outcome (whether the goal is now complete) so the sheet can stage the
   * completion peak; REJECTS when the write fails so the sheet surfaces a calm
   * error and keeps the user's draft rather than silently swallowing it.
   * `correct`: the saved total was wrong and goes down.
   */
  onSubmit: (progressValue: number, correct?: true) => Promise<{ completed: boolean }>;
  onClose: () => void;
  /** Submission in flight — disables the primary action and shows progress copy. */
  submitting?: boolean;
  testID?: string;
}

/** "100,000", "2.55": a total as a person reads it. */
const said = (total: number): string => total.toLocaleString('en-US');

/** Clamp a fraction into [0, 1]; null target -> null (no bar, only a raw value). */
function fractionFor(value: number, target: number | null): number | null {
  if (target === null || target <= 0) return null;
  return Math.min(Math.max(value / target, 0), 1);
}

/** A total that looks like a slip: more than three times the last one or the goal; the first one, above the goal. */
function jumps(value: number, last: number, target: number | null): boolean {
  const goal = target !== null && target > 0 ? target : Infinity;
  return last > 0 ? value > 3 * last || value > 3 * goal : value > goal;
}

export default function ChallengeProgressSheet({
  visible,
  challenge,
  participation,
  onSubmit,
  onClose,
  submitting = false,
  testID,
}: ChallengeProgressSheetProps): React.ReactElement {
  const { semanticColors } = useTheme();
  const current = participation?.progress_value ?? 0;
  const target = challenge.target_value;
  const unit = challenge.unit ?? '';
  const [draft, setDraft] = useState<string>(String(current));
  const [reduceMotion, setReduceMotion] = useState(false);
  // Calm, surfaced error for a rejected submit (no silent swallow).
  const [submitError, setSubmitError] = useState<string | null>(null);
  // The challenge is over or has not begun: its sentence and Done stand in place of the field, for a try more cannot help.
  const [closedWords, setClosedWords] = useState<string | null>(null);
  // LAST-MENDS-8: "Change your total from 25 to 2.5 miles?" in place of the field, and the total the person said yes to.
  const [asking, setAsking] = useState(false);
  const agreed = useRef<number | null>(null);
  // Completion PEAK: after a server-confirmed goal completion the sheet stays
  // open in this state (fill at 100%, success haptic, closure copy + Done).
  const [celebrating, setCelebrating] = useState(false);
  const fill = useRef(new Animated.Value(fractionFor(current, target) ?? 0)).current;

  // Re-seed the draft to the current value whenever the sheet (re)opens — the
  // smart default is "your number so far", so logging more is a small edit.
  // Also clear any prior error / celebration when the sheet (re)opens.
  useEffect(() => {
    if (visible) {
      setDraft(String(current));
      setSubmitError(null);
      setClosedWords(null);
      setAsking(false);
      agreed.current = null;
      setCelebrating(false);
    }
  }, [visible, current]);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (mounted) setReduceMotion(on);
    });
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (on) => setReduceMotion(on),
    );
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  const draftValue = Number(draft);
  const draftValid = draft.trim() !== '' && Number.isFinite(draftValue) && draftValue >= 0;
  const canCorrect = challenge.can_correct_total === true;
  const lowers = canCorrect && draftValid && draftValue < current;
  // Monotonic: a log can only hold or raise the visible number; only a correction lowers it.
  const nextValue = !draftValid ? current : lowers ? draftValue : Math.max(draftValue, current);
  // When the typed number is BELOW the saved total we silently keep the higher
  // saved value (monotonic). We explain that inline as reassurance, NOT as an
  // error (no red, no shame) — §3.4.
  const isClampedDown = draftValid && !canCorrect && current > 0 && draftValue < current;
  const nextFraction = fractionFor(nextValue, target);
  const willComplete =
    target !== null && target > 0 && nextValue >= target && current < target;

  // Animate the bar toward the DRAFT fraction so the user previews their gain
  // before committing — anticipation, then the submit confirms it. During the
  // completion PEAK the bar is driven to a full 100% instead (see below), so we
  // skip the draft-preview animation while celebrating.
  useEffect(() => {
    if (celebrating) return;
    const toValue = nextFraction ?? 0;
    if (reduceMotion) {
      fill.setValue(toValue);
      return;
    }
    const anim = Animated.timing(fill, {
      toValue,
      duration: motion.duration.base,
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [nextFraction, reduceMotion, fill, celebrating]);

  // Completion PEAK (§5.1 Step 6): once the server confirms the
  // goal is reached we keep the sheet open and drive the fill to a full 100%.
  // Reduced motion collapses the animation to an instant set; either way a
  // single success haptic fires — calm, deliberate closure, no confetti.
  useEffect(() => {
    if (!celebrating) return;
    if (reduceMotion) {
      fill.setValue(1);
    } else {
      const anim = Animated.timing(fill, {
        toValue: 1,
        duration: motion.duration.base,
        useNativeDriver: false,
      });
      anim.start();
    }
    // The completion haptic is a best-effort flourish: the visual closure (the
    // bar at 100% + the copy) is the real signal. But "best effort" is NOT a
    // licence to swallow failures. We branch on the two honestly-different
    // outcomes:
    //   1. EXPECTED-unsupported (web, where expo-haptics is a no-op platform):
    //      skip the call entirely — there is nothing to fail and nothing to log.
    //   2. A native call that REJECTS unexpectedly on a haptics-capable
    //      platform: record a structured, non-PII breadcrumb via the project
    //      logger so the failure leaves a diagnostic trail (and a future Sentry
    //      breadcrumb path picks it up) instead of vanishing.
    if (Platform.OS === 'web') {
      return;
    }
    void HapticService.success((err) => {
      logger.warn('ChallengeProgressSheet.completionHaptic', {
        platform: Platform.OS,
        // Non-PII: only the error's class/message, never user or challenge data.
        reason: err instanceof Error ? err.message : 'unknown',
      });
    });
  }, [celebrating, reduceMotion, fill]);

  // A SYNCHRONOUS in-flight guard. The `submitting` prop only re-disables the
  // button after `progressMutation.isPending` re-renders, which is a frame
  // later than a rapid second press fires. Two taps on the same render would
  // otherwise both pass the `submitting` check and call `onSubmit(nextValue)`
  // twice, minting two different idempotency keys for one logical write. The
  // ref flips before `onSubmit` and clears in `finally`, so the second press
  // is rejected on the same synchronous tick.
  const submittingRef = useRef(false);

  const handleSubmit = useCallback(async () => {
    if (!draftValid || submitting || submittingRef.current) return;
    if ((lowers || jumps(nextValue, current, target)) && agreed.current !== nextValue) {
      setAsking(true);
      return;
    }
    submittingRef.current = true;
    setSubmitError(null);
    try {
      const result = await (lowers ? onSubmit(nextValue, true) : onSubmit(nextValue));
      if (result.completed) {
        // Stay open for the closure peak; the user dismisses with Done.
        setCelebrating(true);
      } else {
        onClose();
      }
    } catch (err) {
      const closed = challengeClosedWords(err);
      if (closed) {
        setDraft(String(current)); // the number goes back to what is saved
        setClosedWords(closed);
        return;
      }
      // Surface a calm, non-shaming error and KEEP the draft so the user can
      // retry, never silently swallowing the failure or leaving state dangling.
      setSubmitError(
        'Saving your progress could not be confirmed. Check your connection, then try again.',
      );
    } finally {
      submittingRef.current = false;
    }
  }, [draftValid, submitting, onSubmit, nextValue, lowers, target, onClose, current]);

  const sayYes = () => {
    agreed.current = nextValue;
    setAsking(false);
    void handleSubmit();
  };

  const widthInterpolation = fill.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
    extrapolate: 'clamp',
  });

  const percentLabel =
    nextFraction === null ? null : `${Math.round(nextFraction * 100)}%`;
  const goalLabel =
    target === null
      ? `${said(nextValue)}${unit ? ` ${unit}` : ''} logged`
      : `${said(nextValue)} of ${said(target)}${unit ? ` ${unit}` : ''}`;

  const done = (
    <HapticPressable
      intent="light"
      onPress={onClose}
      accessibilityRole="button"
      accessibilityLabel="Done"
      testID={`${testID ?? 'challenge-progress'}-done`}
      style={[styles.cta, { backgroundColor: semanticColors.accent }]}
    >
      <Text style={[styles.ctaLabel, { color: semanticColors.textOnAccent }]}>
        Done
      </Text>
    </HapticPressable>
  );

  return (
    <Modal
      visible={visible}
      animationType={reduceMotion ? 'none' : 'slide'}
      transparent
      onRequestClose={onClose}
      testID={testID}
    >
      <KeyboardAvoidingView style={[styles.backdrop, { backgroundColor: semanticColors.overlay }]}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.border },
          ]}
        >
          <View style={styles.handleRow}>
            <View style={[styles.grabber, { backgroundColor: semanticColors.border }]} />
          </View>

          <View style={styles.headerRow}>
            <Text
              style={[styles.title, { color: semanticColors.textPrimary }]}
              numberOfLines={2}
            >
              {challenge.title}
            </Text>
            <HapticPressable
              intent="light"
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close progress sheet"
              testID={`${testID ?? 'challenge-progress'}-close`}
              style={styles.iconButton}
            >
              <Ionicons name="close" size={22} color={semanticColors.textMuted} />
            </HapticPressable>
          </View>

          <Text style={[styles.subtitle, { color: semanticColors.textMuted }]}>
            Your progress
          </Text>

          {nextFraction !== null ? (
            <View
              style={[styles.track, { backgroundColor: semanticColors.data.trackLight }]}
              accessibilityRole="progressbar"
              accessibilityLabel={`Your progress: ${percentLabel} toward your goal`}
            >
              <Animated.View
                style={[
                  styles.fill,
                  { backgroundColor: semanticColors.accent, width: widthInterpolation },
                ]}
                testID={`${testID ?? 'challenge-progress'}-fill`}
              />
            </View>
          ) : null}

          <Text
            style={[styles.goalLabel, { color: semanticColors.textPrimary }]}
            accessibilityLiveRegion="polite"
            testID={`${testID ?? 'challenge-progress'}-value`}
          >
            {goalLabel}
            {percentLabel ? `  ·  ${percentLabel}` : ''}
          </Text>

          {willComplete && !celebrating && !asking ? (
            <View style={styles.completeRow} testID={`${testID ?? 'challenge-progress'}-complete`}>
              <Ionicons
                name="checkmark-circle-outline"
                size={18}
                color={semanticColors.accentText}
              />
              <Text style={[styles.completeText, { color: semanticColors.accentText }]}>
                You will reach your goal — nice work.
              </Text>
            </View>
          ) : null}

          {celebrating ? (
            <View
              style={styles.celebrateBlock}
              testID={`${testID ?? 'challenge-progress'}-celebrate`}
            >
              <View style={styles.completeRow}>
                <Ionicons
                  name="checkmark-circle"
                  size={22}
                  color={semanticColors.accent}
                />
                <Text
                  style={[styles.celebrateTitle, { color: semanticColors.textPrimary }]}
                  accessibilityLiveRegion="polite"
                >
                  Goal reached — progress saved.
                </Text>
              </View>
              <Text style={[styles.celebrateBody, { color: semanticColors.textMuted }]}>
                {canCorrect ? 'Nicely done.' : 'Nicely done. Your total is locked in.'}
              </Text>
              {done}
            </View>
          ) : closedWords ? (
            <>
              <Text
                style={[styles.closedWords, { color: semanticColors.textPrimary }]}
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                testID={`${testID ?? 'challenge-progress'}-closed`}
              >
                {closedWords}
              </Text>
              {done}
            </>
          ) : asking ? (
            <>
              <Text
                style={[styles.closedWords, { color: semanticColors.textPrimary }]}
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                testID={`${testID ?? 'challenge-progress'}-ask`}
              >
                {`Change your total from ${said(current)} to ${said(nextValue)}${unit ? ` ${unit}` : ''}?`}
              </Text>
              <HapticPressable
                intent="success"
                onPress={sayYes}
                accessibilityRole="button"
                accessibilityLabel="Save"
                testID={`${testID ?? 'challenge-progress'}-ask-yes`}
                style={[styles.cta, { backgroundColor: semanticColors.accent }]}
              >
                <Text style={[styles.ctaLabel, { color: semanticColors.textOnAccent }]}>Save</Text>
              </HapticPressable>
              <HapticPressable
                intent="light"
                onPress={() => setAsking(false)}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                testID={`${testID ?? 'challenge-progress'}-ask-back`}
                style={styles.back}
              >
                <Text style={[styles.ctaLabel, { color: semanticColors.textPrimary }]}>Go back</Text>
              </HapticPressable>
            </>
          ) : (
          <>
          <Text style={[styles.inputLabel, { color: semanticColors.textMuted }]}>
            {unit ? `Update your total (${unit})` : 'Update your total'}
          </Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            keyboardType="numeric"
            inputMode="decimal"
            editable={!submitting}
            accessibilityLabel="Your progress value"
            placeholder={String(current)}
            placeholderTextColor={semanticColors.textMuted}
            testID={`${testID ?? 'challenge-progress'}-input`}
            style={[
              styles.input,
              {
                color: semanticColors.textPrimary,
                borderColor: semanticColors.border,
                backgroundColor: semanticColors.bgPrimary,
              },
            ]}
          />

          {/* Monotonic explanation (always present, calm) + inline note when the
              typed value is below the saved total. */}
          <Text
            style={[styles.helperText, { color: semanticColors.textMuted }]}
            testID={`${testID ?? 'challenge-progress'}-monotonic-help`}
          >
            {canCorrect ? 'Enter your total so far.' : 'Enter your total so far. Totals only move up.'}
          </Text>
          {isClampedDown ? (
            <Text
              style={[styles.helperText, { color: semanticColors.textMuted }]}
              accessibilityLiveRegion="polite"
              testID={`${testID ?? 'challenge-progress'}-monotonic-clamp`}
            >
              {`Keeping your saved total at ${said(current)}${unit ? ` ${unit}` : ''}.`}
            </Text>
          ) : null}

          {submitError ? (
            <Text
              style={[styles.errorText, { color: semanticColors.textMuted }]}
              accessibilityLiveRegion="polite"
              testID={`${testID ?? 'challenge-progress'}-error`}
            >
              {submitError}
            </Text>
          ) : null}

          <HapticPressable
            intent="success"
            onPress={handleSubmit}
            disabled={!draftValid || submitting}
            accessibilityRole="button"
            accessibilityLabel="Log progress"
            testID={`${testID ?? 'challenge-progress'}-submit`}
            style={[
              styles.cta,
              {
                backgroundColor: draftValid && !submitting
                  ? semanticColors.accent
                  : semanticColors.disabledBg,
              },
            ]}
          >
            <Text
              style={[
                styles.ctaLabel,
                {
                  color: draftValid && !submitting
                    ? semanticColors.textOnAccent
                    : semanticColors.textOnDisabled,
                },
              ]}
            >
              {submitting
                ? 'Saving your progress…'
                : submitError
                  ? 'Try again'
                  : 'Log progress'}
            </Text>
          </HapticPressable>
          </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    // Color comes from the semantic `overlay` token (theme-anchored scrim,
    // dark-mode aware) applied inline — not a raw rgba literal.
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing['2xl'],
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  handleRow: { alignItems: 'center', paddingBottom: spacing.sm },
  grabber: { width: 36, height: 4, borderRadius: radius.pill },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  title: { flex: 1, fontSize: 20, fontWeight: '600' },
  iconButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  subtitle: { fontSize: 13, fontWeight: '600', marginTop: spacing.xs },
  track: {
    height: 12,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  fill: { height: '100%', borderRadius: radius.pill },
  goalLabel: { fontSize: 15, fontWeight: '600', marginTop: spacing.sm },
  completeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  completeText: { fontSize: 14, fontWeight: '600' },
  celebrateBlock: { gap: spacing.sm, marginTop: spacing.md },
  celebrateTitle: { flex: 1, fontSize: 17, fontWeight: '600' },
  celebrateBody: { fontSize: 14 },
  helperText: { fontSize: 13, marginTop: spacing.xs },
  errorText: { fontSize: 14, fontWeight: '600', marginTop: spacing.xs },
  closedWords: { fontSize: 15, lineHeight: 22, marginTop: spacing.md },
  inputLabel: { fontSize: 13, marginTop: spacing.md },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    marginTop: spacing.xs,
  },
  cta: {
    marginTop: spacing.lg,
    minHeight: 48,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  back: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  ctaLabel: { fontSize: 15, fontWeight: '600' },
});
