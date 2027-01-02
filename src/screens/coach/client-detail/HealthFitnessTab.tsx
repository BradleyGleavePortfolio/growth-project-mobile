/**
 * HealthFitnessTab — coach-side Health & Fitness tab for a client (brief §3b).
 *
 * Reuses the SAME client-facing primitives via <HealthFitnessScreen clientId=…>
 * (so the coach sees exactly what the client sees) and layers a COACH-ONLY
 * anomaly band on top: a short, plain-language read of which fitness signals
 * moved meaningfully over the window. Cohort comparisons / anomaly bands are
 * NEVER rendered on the client surface (brief §3b) — only here.
 *
 * The band is derived from the client's own H&F series; it is advisory copy,
 * not a medical claim, and never renders raw values when there is no data
 * (value-first, never "Coming soon").
 *
 * Data-integrity (R1 visual P1 #2 — coach-facing): the band MUST branch on
 * the query's loading / error states. A failed fetch is NEVER allowed to render
 * the green "no notable shifts" reassurance — that would lie to a coach reading
 * a real client's data.
 *
 * The band shares ONE hour-rounded window with the embedded HealthFitnessScreen
 * so they hit a single React Query cache key instead of double-fetching
 * (R1 code P1 #2 / P2 #1).
 *
 * Surface chrome reuses the wearables `WearableCard` (R1 visual P1 #4) so the
 * band sits on the same bone/cream material as the screen it caps — no coach↔
 * wearables palette seam — and carries no inline hex / off-grid spacing.
 */

import React, { useContext, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContext } from '@react-navigation/native';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import type { ClientDetailStyles } from './styles';
import { useWearableSamples } from '../../../hooks/useWearableSamples';
import { useLast30Days } from '../../../hooks/useLast30Days';
import { metricMeta, toneTokens } from '../../client/wearables/wearablesTheme';
import { instantDay } from '../../../utils/workout/workoutDay';
import { dayTotals, seriesPoints, deltaPct } from '../../client/wearables/seriesSummary';
import type {
  SamplesResponse,
  WearableMetricType,
} from '../../../api/wearablesSamplesApi';
import { colors, radius, semantic, spacing, typography } from '../../../theme/tokens';
import WearableCard from '../../client/wearables/components/WearableCard';
import HealthFitnessScreen from '../../client/wearables/HealthFitnessScreen';
import { WearableInsightPanel } from './WearableInsightPanel';

const WINDOW_DAYS = 30;

/** Metrics the coach anomaly band scans, with the direction that reads as a flag. */
const WATCHED: ReadonlyArray<{
  metric: WearableMetricType;
  /** A move of this sign+magnitude is worth surfacing. */
  flagWhen: 'rise' | 'fall';
  threshold: number;
}> = [
  { metric: 'RESTING_HEART_RATE_BPM', flagWhen: 'rise', threshold: 8 },
  { metric: 'WORKOUT_DURATION_MIN', flagWhen: 'fall', threshold: 25 },
  { metric: 'BODY_WEIGHT_KG', flagWhen: 'rise', threshold: 3 },
  { metric: 'STEPS', flagWhen: 'fall', threshold: 25 },
];

interface Anomaly {
  readonly metric: WearableMetricType;
  readonly label: string;
  readonly deltaPct: number;
}

function computeAnomalies(data: SamplesResponse | undefined): Anomaly[] {
  if (!data) return [];
  const out: Anomaly[] = [];
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  for (const watch of WATCHED) {
    const series = data.series.find((s) => s.metric === watch.metric);
    // The sum of a day that is not over is no fall: sums are of the phone's days before today.
    const points = metricMeta(watch.metric).summary === 'sum'
      ? dayTotals(series).filter(({ date }) => date < today).map(({ date, total }) => ({ x: date.getTime(), y: total }))
      : seriesPoints(series);
    const delta = deltaPct(points);
    if (delta === null) continue;
    const flagged =
      watch.flagWhen === 'rise'
        ? delta >= watch.threshold
        : delta <= -watch.threshold;
    if (flagged) {
      out.push({
        metric: watch.metric,
        label: metricMeta(watch.metric).label,
        deltaPct: delta,
      });
    }
  }
  return out;
}

/** The same 3 days from which the card of Roman under it has enough data. */
const MIN_DAYS = 3;

/** One watched signal has data on enough days to speak of a shift, or of none. A bucket is one day of this page's read. */
function enoughDays(data: SamplesResponse | undefined): boolean {
  return WATCHED.some(({ metric }) => {
    const series = data?.series.find((s) => s.metric === metric);
    const days = series?.buckets?.length
      ? series.buckets.map((b) => b.bucket_start)
      : (series?.samples ?? []).map((s) => instantDay(s.start_at));
    return new Set(days).size >= MIN_DAYS;
  });
}

export function HealthFitnessTab({
  clientId,
  styles,
  onOpenWearablePrompts,
}: {
  clientId: string;
  /**
   * Opens the coach-only wearable coaching prompts for this client (S14
   * round 3). Undefined when the feature is off, so no entry is shown.
   */
  onOpenWearablePrompts?: () => void;
  /** Coach theme palette (kept for prop-compat with the tab host). */
  colors?: ThemeColors;
  styles: ClientDetailStyles;
}) {
  const toneTk = toneTokens('warm');

  // Single hour-rounded window shared with the embedded HealthFitnessScreen so
  // both reads collapse to one React Query cache key (R1 code P1 #2 / P2 #1).
  const { span: window, renew } = useLast30Days(useContext(NavigationContext));

  const query = useWearableSamples({
    bucket: 'HEALTH_FITNESS',
    from: window.from,
    to: window.to,
    granularity: 'day',
    clientId,
  });

  const anomalies = useMemo(() => computeAnomalies(query.data), [query.data]);
  // HEALTH-EMPTY: without a sample there is nothing to scan and nothing for Roman to read. The page below says so.
  const hasData = (query.data?.series ?? []).some((s) => s.sample_count > 0);

  return (
    <>
      {(hasData || query.isLoading || query.isError) && <Text style={styles.sectionTitle}>Coach insights</Text>}
      {(query.isLoading || query.isError || enoughDays(query.data)) && (
        <WearableCard
          title="Signal scan"
          icon="pulse-outline"
          accent={toneTk.accent}
          style={bandStyles.card}
        >
          {renderBand({
            isLoading: query.isLoading,
            isError: query.isError,
            anomalies,
          })}
        </WearableCard>
      )}

      {hasData && <WearableInsightPanel side="coach" bucket="HEALTH_FITNESS" clientId={clientId} />}

      {onOpenWearablePrompts != null && (
        <Pressable
          style={bandStyles.promptsLink}
          onPress={onOpenWearablePrompts}
          accessibilityRole="button"
          accessibilityLabel="Open wearable coaching prompts for this client"
          testID="open-wearable-prompts"
        >
          <Ionicons name="bulb-outline" size={18} color={colors.forest} />
          <Text style={bandStyles.promptsLinkText}>Wearable coaching prompts</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.charcoal} />
        </Pressable>
      )}

      <HealthFitnessScreen clientId={clientId} window={window} renewWindow={renew} />
    </>
  );
}

/**
 * Render the band body with explicit loading / error / empty / populated
 * branches. The error branch is intentionally neutral (no green, no "all
 * clear") — a failed fetch must never read as reassurance (R1 visual P1 #2).
 */
function renderBand({
  isLoading,
  isError,
  anomalies,
}: {
  isLoading: boolean;
  isError: boolean;
  anomalies: readonly Anomaly[];
}) {
  if (isLoading) {
    return (
      <View style={bandStyles.skeleton} accessibilityLabel="Loading coach insights" />
    );
  }

  if (isError) {
    return (
      <View style={bandStyles.row}>
        <Ionicons name="cloud-offline-outline" size={18} color={colors.stone} />
        <Text style={bandStyles.neutralText} accessibilityRole="alert">
          Couldn&apos;t load insights — pull to refresh.
        </Text>
      </View>
    );
  }

  if (anomalies.length === 0) {
    return (
      <View style={bandStyles.row}>
        <Ionicons
          name="checkmark-circle-outline"
          size={18}
          color={semantic.success.fg}
        />
        <Text style={bandStyles.bodyText}>
          No notable shifts in this client&apos;s fitness signals over the last{' '}
          {WINDOW_DAYS} days.
        </Text>
      </View>
    );
  }

  return (
    <>
      {anomalies.map((a) => {
        const rising = a.deltaPct >= 0;
        return (
          <View key={a.metric} style={bandStyles.anomalyRow}>
            <Ionicons
              name={rising ? 'trending-up-outline' : 'trending-down-outline'}
              size={18}
              color={semantic.warning.fg}
            />
            <Text style={bandStyles.primaryText}>
              {a.label} {rising ? 'up' : 'down'}{' '}
              {Math.abs(a.deltaPct).toFixed(0)}% over {WINDOW_DAYS} days
            </Text>
          </View>
        );
      })}
    </>
  );
}

const bandStyles = StyleSheet.create({
  card: {
    marginBottom: spacing.lg,
  },
  promptsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.cream,
  },
  promptsLinkText: {
    ...typography.bodyMd,
    color: colors.ink,
    flex: 1,
  },
  skeleton: {
    height: 20,
    borderRadius: radius.lg,
    backgroundColor: colors.cream,
    opacity: 0.55,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  anomalyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  bodyText: {
    ...typography.body,
    color: colors.charcoal,
    flex: 1,
  },
  neutralText: {
    ...typography.body,
    color: colors.charcoal,
    flex: 1,
  },
  primaryText: {
    ...typography.body,
    color: colors.ink,
    flex: 1,
  },
});
