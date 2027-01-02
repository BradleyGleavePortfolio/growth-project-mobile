/**
 * RecoveryRingHero — the SINGLE recovery-ring hero for the S&R bucket
 * (NOT three rings — that's H&F's ThreeRingHero). One large ring driven by
 * RECOVERY_SCORE (READINESS_SCORE fallback). Centre shows today's recovery
 * percent + a PLAIN-LANGUAGE summary ("Recovered" / "Recovering" / "Run-down")
 * — the number is never shown without its label (UX gate §5.2 / brief §4).
 *
 * SLEEP-RING (#ALM-E132): a score comes only from WHOOP, Oura or Polar. Without one the ring shows last night's sleep by
 * Home's rule (homeRings `sleepNight`): the hours, full at 8 hours, in forest; nothing is worked out that is not measured.
 * With nothing for last night it stays empty and says so, with the last night there is under it.
 *
 * Colour (Bradley LAW): a low score turns to a quiet grey-brown — NEVER red.
 * The ring animates its stroke on mount via the JS Animated API
 * (useNativeDriver where possible; the SVG stroke uses a JS-driven value with a
 * single interpolation, not per-frame setState — #11 performance). Reduce-motion
 * snaps the ring to its final position.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { colors as palette, lightTokens, typography } from '../../../../theme/tokens';
import { formatDate } from '../../../../utils/date';
import { clamp01, formatHm, type SleepNight } from '../../../../components/home/rings/homeRings';
import { FitText } from '../../../../ui/text/FitText';
import { DEFAULT_SLEEP_NEED_MIN } from '../recoveryData';
import { RECOVERY_PALETTE, resolveRecoveryState } from '../recoveryTheme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface RecoveryRingHeroProps {
  /** 0-100 recovery score of a tracker, or null when none gives one. */
  score: number | null;
  /** The night shown when there is no score; undefined while it is being read. */
  night?: SleepNight;
  colors: ThemeColors;
  /** Ring diameter in px. Hero sizes this to ~35% viewport height upstream. */
  size?: number;
  testID?: string;
}

/** The ring has one size, so the words in it grow to 130% at most; the line under it grows with the phone's text size. */
const RING_TEXT_MAX = 1.3;
/** Its last three words stay together, so the two lines are about as long. */
const MISSING = 'No sleep for last\u00a0night\u00a0yet';

export function RecoveryRingHero({ score, night, colors, size = 220, testID }: RecoveryRingHeroProps) {
  const stateView = resolveRecoveryState(score);
  const ringColor = stateView.color(RECOVERY_PALETTE);
  const labelColor = stateView.labelColor(RECOVERY_PALETTE);
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const strokeWidth = Math.max(12, Math.round(size * 0.07));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const sleep = score === null;
  const asleepMin = night?.asleepMin ?? null;
  const pct = sleep ? clamp01((asleepMin ?? 0) / DEFAULT_SLEEP_NEED_MIN) : Math.max(0, Math.min(100, score)) / 100;

  const progress = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (v) => !cancelled && setReduceMotion(v),
      () => !cancelled && setReduceMotion(true),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion === null) return;
    if (reduceMotion) {
      progress.setValue(pct);
      return;
    }
    const anim = Animated.timing(progress, {
      toValue: pct,
      duration: 800,
      // SVG strokeDashoffset can't use the native driver; JS-driven single value.
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [pct, reduceMotion, progress]);

  const dashOffset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [circumference, 0],
  });

  return (
    <View style={styles.wrap} testID={testID ?? 'recovery-ring-hero'}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          {/* Track */}
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={sleep ? lightTokens.data.trackLight : RECOVERY_PALETTE.track}
            strokeWidth={strokeWidth}
            fill="none"
          />
          {/* Progress arc — forest, a quiet grey-brown when the score is low, never red. No arc without a night. */}
          {sleep && pct === 0 ? null : (
            <AnimatedCircle
              testID={sleep ? 'sleep-ring-fill' : undefined}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={sleep ? palette.forest : ringColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={dashOffset}
              // Start the arc at 12 o'clock.
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          )}
        </Svg>
        {sleep ? (
          <View style={[styles.center, { paddingHorizontal: strokeWidth + 14 }]} pointerEvents="none" accessible>
            {asleepMin !== null ? (
              <>
                <FitText style={styles.time} room={size - 2 * strokeWidth - 28} maxFontSizeMultiplier={RING_TEXT_MAX} testID="sleep-ring-time">
                  {formatHm(asleepMin)}
                </FitText>
                <Text style={styles.sleepLabel} maxFontSizeMultiplier={RING_TEXT_MAX} testID="sleep-ring-label">asleep last night</Text>
              </>
            ) : (
              <Text style={night ? styles.missing : styles.sleepLabel} maxFontSizeMultiplier={RING_TEXT_MAX} testID={night ? 'sleep-ring-missing' : undefined}>
                {night ? MISSING : 'Loading'}
              </Text>
            )}
          </View>
        ) : (
          <View style={styles.center} pointerEvents="none">
            <Text style={[styles.percent, { color: colors.textPrimary }]} testID="recovery-percent">
              {`${score}`}
              <Text style={styles.percentUnit}>%</Text>
            </Text>
            {/* Plain-language label — the number is NEVER shown without this. */}
            <Text style={[styles.stateLabel, { color: labelColor }]} testID="recovery-state-label">
              {stateView.label}
            </Text>
          </View>
        )}
      </View>
      {sleep && night?.before ? (
        <Text style={styles.before} testID="sleep-ring-before">
          {`${formatHm(night.before.asleepMin)} asleep on ${formatDate(night.before.day, 'shortDay')}`}
        </Text>
      ) : null}
    </View>
  );
}

function makeStyles(_colors: ThemeColors) {
  return StyleSheet.create({
    wrap: { alignItems: 'center', justifyContent: 'center' },
    center: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    percent: { fontSize: 52, fontWeight: '600', letterSpacing: -1 },
    percentUnit: { fontSize: 22, fontWeight: '600' },
    stateLabel: { fontSize: 15, fontWeight: '600', marginTop: 2, letterSpacing: 0.4 },
    time: { ...typography.display, color: palette.ink, fontVariant: ['lining-nums', 'tabular-nums'] },
    sleepLabel: { ...typography.bodySmall, color: palette.graphite, textAlign: 'center' },
    missing: { ...typography.bodyMd, lineHeight: 24, color: palette.ink, textAlign: 'center' },
    before: { ...typography.bodySmall, color: palette.graphite, textAlign: 'center', marginTop: 12 },
  });
}

export default RecoveryRingHero;
