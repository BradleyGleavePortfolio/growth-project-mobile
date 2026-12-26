/**
 * MetricDetailScreen — the SHARED metric drill-down (brief §3b / §4.4).
 *
 * Owned by THIS PR; HK-3b imports it for Sleep & Recovery metrics (it is
 * metric-agnostic — all per-metric presentation comes from `metricMeta`).
 *
 * It reads ALL providers' samples for the window (`preferredOnly=false`) so the
 * "compare sources" chips can show every source that has data, with the active
 * source highlighted. Tapping a chip writes the preferred-source preference
 * (optimistic, with an ACTIONABLE rollback toast — never a generic "Error").
 *
 * Composition (HEALTH-C-M, Style C: the green top of the Steps page, in a form
 * without a daily goal; healthStyleC.tsx):
 *   on the green
 *   - overline (bucket) + serif title, then the hero number with what it is
 *     ("Total, last 30 days" / "Latest reading, 7 Oct") or the selected day
 *   - a dated change line ("Up 12% from 8 Sep to 7 Oct")
 *   - Weight: the Progress page's Week and Month tabs and its chart
 *     (WeightTrendChartDark); every other metric RevolutGlowChart as a leaf
 *     line or leaf bars, never a filled shape
 *   in white cards on the page
 *   - the Starter goal (DES-H constants, labelled "Starter goal") for the
 *     metrics that have one, with the days it was reached
 *   - "Recent days": dated values, newest first, one row a day
 *   - ProviderOverlapChips (only when ≥2 providers overlap)
 *
 * States (Bradley LAW §0.3 / §4.5):
 *   - loading >150ms → skeleton-of-the-real-layout (NOT a spinner)
 *   - error w/o cache → typed retry in the dashed place on the green
 *   - empty (zero samples) → value-first "connect a source" prompt
 */

import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type ParamListBase,
  type RouteProp,
} from '@react-navigation/native';
import { layout, radius, semantic, spacing, typography, withAlpha } from '../../../theme/tokens';
import { featureFlags } from '../../../config/featureFlags';
import { useTheme } from '../../../theme/ThemeProvider';
import HapticPressable from '../../../components/HapticPressable';
import { Overline, PrimaryButton, Screen, quietActions } from '../../../ui';
import { loadFailureMessage } from '../../../ui/states/QuietStates';
import type { WearableProvider } from '../../../api/wearablesConnectionsApi';
import type {
  SampleSeries,
  WearableMetricBucket,
  WearableMetricType,
} from '../../../api/wearablesSamplesApi';
import { useWearableSamples } from '../../../hooks/useWearableSamples';
import { useLast30Days } from '../../../hooks/useLast30Days';
import { useReduceMotion } from './components/useReduceMotion';
import { metricMeta, toneForBucket, type MetricSummaryKind } from './wearablesTheme';
import { seriesPoints, summariseValue, deltaPct, type SparkPoint } from './seriesSummary';
import { STARTER_GOALS } from './starterGoals';
import RevolutGlowChart, {
  type GlowChartPoint,
} from './charts/RevolutGlowChart';
import PeriodTabs from '../../../components/progress/PeriodTabs';
import WeightTrendChartDark from '../../../components/progress/WeightTrendChartDark';
import { WEIGHT_DAY, type WeightPeriod } from '../../../components/progress/weightTrend';
import ProviderOverlapChips from './components/ProviderOverlapChips';
import MetricDetailV2 from './MetricDetailV2';
import { dayX } from '../progress/progressV2';
import { bucketDateLocal } from '../../../utils/date';
import {
  HealthBar, HealthCard, HealthMasthead, MastheadButton, MastheadPlace, healthBody, healthContent, healthText, mastText,
} from './healthStyleC';

type MetricDetailParams = {
  readonly metric: WearableMetricType;
  readonly bucket: WearableMetricBucket;
  readonly clientId?: string;
};

const WINDOW_DAYS = 30;
/** The weight chart (WeightTrendChartDark) takes pounds and draws the unit it is told; samples are kilograms. */
const LB_PER_KG = 1 / 0.45359237;

/**
 * The set of providers that contributed samples in the window, ordered by most
 * recent sample first. The first entry is the recency-based resolveBest
 * fallback (what the server would auto-pick with no explicit preference).
 */
function providerOverlap(
  series: SampleSeries | undefined,
): { providers: WearableProvider[]; autoProvider: WearableProvider | null } {
  if (!series || series.samples.length === 0) {
    return { providers: [], autoProvider: null };
  }
  const lastSeen = new Map<WearableProvider, number>();
  for (const s of series.samples) {
    const t = Date.parse(s.end_at) || Date.parse(s.start_at) || 0;
    const prev = lastSeen.get(s.provider);
    if (prev === undefined || t > prev) lastSeen.set(s.provider, t);
  }
  const providers = [...lastSeen.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([p]) => p);
  return { providers, autoProvider: providers[0] ?? null };
}

/**
 * Day buckets start at UTC midnight, so their dates read in UTC (the same
 * rule and format as the Health overview's ActivityBars): "7 Oct", or
 * "Tue 7 Oct" with the weekday.
 */
export function dayLabel(ms: number, withWeekday = false): string {
  return new Date(ms)
    .toLocaleDateString('en-GB', {
      ...(withWeekday ? { weekday: 'short' as const } : {}),
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
    .replace(',', '');
}

/** Sentence case for a title ("Resting Heart Rate" -> "Resting heart rate"); acronyms such as VO₂ stay. */
export function sentenceLabel(label: string): string {
  return label
    .split(' ')
    .map((w, i) => (i === 0 || (w.length > 1 && w === w.toUpperCase()) ? w : w.toLowerCase()))
    .join(' ');
}

/** What the hero number is, in words, so a 30-day total never reads as one day. */
export function heroCaption(kind: MetricSummaryKind, points: readonly SparkPoint[]): string {
  if (kind === 'sum') return `Total, last ${WINDOW_DAYS} days`;
  if (kind === 'avg') return `Average, last ${WINDOW_DAYS} days`;
  const last = points[points.length - 1];
  return last ? `Latest reading, ${dayLabel(last.x)}` : 'Latest reading';
}

/**
 * The change line names the two days it compares (deltaPct is first point vs
 * last point), instead of the old "vs 30d ago".
 */
export function changeLine(points: readonly SparkPoint[]): string {
  const delta = deltaPct(points);
  if (delta === null) return `Last ${WINDOW_DAYS} days`;
  const from = dayLabel(points[0].x);
  const to = dayLabel(points[points.length - 1].x);
  const pct = Math.abs(delta).toFixed(0);
  if (pct === '0') return `Level from ${from} to ${to}`;
  return `${delta > 0 ? 'Up' : 'Down'} ${pct}% from ${from} to ${to}`;
}

const GOAL_UNIT: Record<keyof typeof STARTER_GOALS, string> = {
  ACTIVE_ENERGY_KCAL: 'kcal',
  WORKOUT_DURATION_MIN: 'min',
  STEPS: 'steps',
};

/**
 * DES-H's Starter goal for the metrics that have one. Nobody sets a target
 * on this route, so it is always labelled "Starter goal" (never "Goal").
 */
export function starterGoalFor(
  metric: WearableMetricType,
): { target: number; unit: string } | null {
  if (!Object.prototype.hasOwnProperty.call(STARTER_GOALS, metric)) return null;
  const key = metric as keyof typeof STARTER_GOALS;
  return { target: STARTER_GOALS[key], unit: GOAL_UNIT[key] };
}

/** "Reached on 12 of 28 days with data" — only for per-day buckets, where one point is one day. */
export function goalDetail(points: readonly SparkPoint[], target: number): string | null {
  if (points.length === 0) return null;
  const reached = points.filter((p) => p.y >= target).length;
  const days = points.length === 1 ? 'day' : 'days';
  return `Reached on ${reached} of ${points.length} ${days} with data`;
}

const RECENT_DAYS = 7;
/** The Steps page's bars (MetricDetailV2). */
const CHART_HEIGHT = 150;

/** HEALTH-2: with healthPages on, a daily total with a starter goal, on the client's own data, opens MetricDetailV2. */
export default function MetricDetailScreen() {
  const { metric, bucket, clientId } = useRoute<RouteProp<Record<string, MetricDetailParams>, string>>().params;
  const goal = featureFlags.healthPages && !clientId ? starterGoalFor(metric) : null;
  return goal
    ? <MetricDetailV2 metric={metric} bucket={bucket} title={sentenceLabel(metricMeta(metric).label)} goal={goal.target} unit={goal.unit} />
    : <MetricDetailLegacy />;
}

/** "80.2 kg" as a large number and a small unit; anything else ("7h 20m") stays one piece. */
function Figure({ text }: { text: string }) {
  const parts = /^([\d.,]+)( \S+)$/.exec(text);
  return parts ? <>{parts[1]}<Text style={mastText.line}>{parts[2]}</Text></> : <>{text}</>;
}

function MetricDetailLegacy() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const route = useRoute<RouteProp<Record<string, MetricDetailParams>, string>>();
  const { metric, bucket, clientId } = route.params;
  const reduceMotion = useReduceMotion();

  const tone = toneForBucket(bucket);
  const meta = metricMeta(metric);
  const title = sentenceLabel(meta.label);
  // Mid-sentence form: "steps", "resting heart rate", "VO₂ max".
  const inline = title
    .split(' ')
    .map((w, i) => (i === 0 && !(w.length > 1 && w === w.toUpperCase()) ? w.toLowerCase() : w))
    .join(' ');
  const { semanticColors: sc } = useTheme();
  const { fontScale } = useWindowDimensions();

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const { span: window, renew } = useLast30Days(navigation);

  // preferredOnly=false → ALL providers' samples, so the compare-sources chips
  // see every source that has data for this metric (§3 service contract).
  const query = useWearableSamples({
    bucket,
    metric,
    from: window.from,
    to: window.to,
    granularity: 'day',
    preferredOnly: false,
    clientId,
  });
  const { data, isLoading, isError, refetch } = query;

  const series = useMemo(
    () => data?.series.find((s) => s.metric === metric),
    [data, metric],
  );

  const points = useMemo(() => seriesPoints(series), [series]);

  const chartData = useMemo<GlowChartPoint[]>(
    () => points.map((p) => ({ value: p.y, label: new Date(p.x).toISOString() })),
    [points],
  );

  const { providers, autoProvider } = useMemo(
    () => providerOverlap(series),
    [series],
  );

  // The "provider_used" the server resolved is the explicit preference when
  // present; we treat a mismatch with the recency fallback as "explicit".
  const activeProvider = series?.provider_used ?? autoProvider;
  const isAuto = activeProvider !== null && activeProvider === autoProvider;

  const unit = series?.unit ?? '';
  const selected = selectedIndex !== null ? points[selectedIndex] ?? null : null;

  const headline = useMemo(() => {
    if (selected) return meta.format(selected.y, unit);
    const summary = summariseValue(points, meta.summary);
    return summary === null ? '—' : meta.format(summary, unit);
  }, [selected, points, meta, unit]);

  // The hero's caption: the selected day, or what the number is.
  const caption = selected ? dayLabel(selected.x, true) : heroCaption(meta.summary, points);
  // Weight wears the Progress page's chart and its Week and Month tabs, over the 30 days this page reads. There is no
  // All tab: this read holds no older day.
  const isWeight = metric === 'BODY_WEIGHT_KG';
  const [period, setPeriod] = useState<WeightPeriod>('30D');
  // The chart ends today by the phone's own day, as on the Progress page (the clock alone turns at midnight UTC, which is
  // the afternoon in the United States). Today is the day of the last hour the answer covers: left open over midnight, the
  // page calls no day missed that was never read.
  const through = dayX(bucketDateLocal(new Date(Date.parse(data?.window?.to ?? window.to) - 1)));
  const weights = useMemo(() => (isWeight ? points.map((p) => ({ x: p.x, y: p.y * LB_PER_KG })) : []), [isWeight, points]);
  const change = useMemo(() => {
    if (!isWeight) return changeLine(points);
    // The chart's own 7 or 30 days: they end on the later of today and the last reading (an evening weigh-in in the United
    // States is filed under the next day). The page reads 30 times 24 hours, which touches a 31st day.
    const week = period === '7D';
    const start = (Math.floor(Math.max(through, points[points.length - 1]?.x ?? 0) / WEIGHT_DAY) - (week ? 6 : 29)) * WEIGHT_DAY;
    const shown = points.filter((p) => p.x >= start);
    return week && shown.length < 2 ? null : changeLine(shown);
  }, [isWeight, period, points, through]);

  const goal = starterGoalFor(metric);
  const perDay = (series?.buckets?.length ?? 0) > 0;
  const goalValue = goal != null ? `${goal.target.toLocaleString('en-US')} ${goal.unit}` : '';
  const goalNote = goal != null && perDay ? goalDetail(points, goal.target) : null;
  const recent = useMemo(() => points.slice(-RECENT_DAYS).reverse(), [points]);

  const onConnect = useCallback(() => {
    navigation.navigate('Connections');
  }, [navigation]);

  const hasData = points.length > 0;
  const bucketLabel = bucket === 'HEALTH_FITNESS' ? 'Fitness' : 'Recovery';

  // B-HEALTHBACK-135 (B29): the More stack hides the native header, so the
  // pushed detail draws its own Back (iOS has no hardware back), on every
  // branch; 44 pt target. With nothing below it there is no dead Back.
  const bar = <HealthBar onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} testID="metric-detail-back" />;
  const masthead = (children: React.ReactNode, open = false) => (
    <HealthMasthead eyebrow={bucketLabel} title={title} testID="metric-masthead" open={open}>{children}</HealthMasthead>
  );

  // ── Loading: quiet shapes where the number and the chart will be (NOT a spinner) ──
  if (isLoading) {
    const shape = (height: number, width: `${number}%`) => <View style={[styles.shape, { height, width, backgroundColor: withAlpha(sc.textOnAccent, 0.16) }]} />;
    return (
      <Screen edges={['top']} contentStyle={healthContent} header={bar} testID="metric-detail-loading">
        {masthead(
          <View style={styles.shapes} accessible accessibilityLabel={`Loading ${inline}`}>
            {shape(44, '40%')}{shape(18, '60%')}{shape(CHART_HEIGHT, '100%')}
          </View>,
        )}
        <View style={healthBody} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <HealthCard style={styles.cardShape} />
        </View>
      </Screen>
    );
  }

  // ── Error w/o cache → typed retry ──
  if (isError && !data) {
    return (
      <Screen edges={['top']} contentStyle={healthContent} header={bar} testID="metric-detail-error">
        {masthead(
          <MastheadPlace accessibilityRole="alert" accessibilityLiveRegion="polite" testID="metric-detail-error-state">
            <Text style={[styles.placeText, mastText.ink]}>{loadFailureMessage(query.error, title)}</Text>
            <MastheadButton label="Try again" onPress={() => { if (!renew()) void refetch(); }} accessibilityHint={`Loads ${inline} again`} testID="metric-detail-error-state-retry" />
          </MastheadPlace>,
        )}
      </Screen>
    );
  }

  return (
    <Screen edges={['top']} contentStyle={healthContent} header={bar} testID="metric-detail">
      {masthead(
        <>
          {hasData && isWeight && (
            <View style={styles.tabs}>
              <PeriodTabs variant="dark" periods={['7D', '30D']} value={period} onChange={(p) => { if (p !== '90D') setPeriod(p); }} />
            </View>
          )}
          <View style={[styles.figureBlock, hasData && isWeight && styles.overChart]} testID="metric-hero">
            <Text style={mastText.line}>{caption}</Text>
            <Text style={[styles.hero, isWeight && styles.heroWeight, mastText.ink]} maxFontSizeMultiplier={1.4} accessibilityLabel={`${caption}: ${headline}`}>
              <Figure text={headline} />
            </Text>
            {hasData && change != null && <Text style={[mastText.line, styles.change]}>{change}</Text>}
          </View>
          {hasData && isWeight ? null : hasData ? (
            <View style={styles.chartWrap}>
              <RevolutGlowChart
                data={chartData}
                tone={tone}
                variant={meta.summary === 'sum' && perDay ? 'bar' : 'line'}
                height={CHART_HEIGHT}
                onDark
                reduceMotion={reduceMotion}
                onSelect={setSelectedIndex}
                accessibilityLabel={`${title} trend over the last ${WINDOW_DAYS} days`}
              />
            </View>
          ) : (
            <MastheadPlace testID="metric-empty">
              <Text style={[styles.placeTitle, mastText.ink]}>No {inline} yet</Text>
              <Text style={[styles.placeText, mastText.line]}>
                Connect a source that records {inline} to see your
                trend here.
              </Text>
            </MastheadPlace>
          )}
        </>,
        hasData && isWeight,
      )}
      {hasData && isWeight && (
        <WeightTrendChartDark data={weights} period={period} through={through} unit="kg" testID="metric-weight-chart" />
      )}

      <View style={[healthBody, hasData && isWeight && styles.afterChart]}>
        {!hasData && <PrimaryButton label="Connect a source" onPress={onConnect} haptic={false} />}

        {goal != null && (
          <HealthCard testID="metric-goal">
            <Overline accessibilityRole="header" style={healthText.section}>Goal</Overline>
            <View style={styles.reading} accessible accessibilityLabel={`Starter goal, ${goalValue}${goalNote ? `, ${goalNote}` : ''}`}>
              <View style={[styles.goalMain, { minWidth: 60 * fontScale }]}>
                <Text style={[styles.readingValue, { color: sc.textPrimary }]}>Starter goal</Text>
                {goalNote != null && <Text style={[healthText.small, styles.figures]}>{goalNote}</Text>}
              </View>
              <Text style={[styles.readingValue, { color: sc.textPrimary }]}>{goalValue}</Text>
            </View>
          </HealthCard>
        )}

        {recent.length > 0 && (
          <HealthCard testID="metric-recent">
            <Overline accessibilityRole="header" style={healthText.section}>Recent days</Overline>
            {recent.map((p, i) => (
              <View
                key={`${p.x}-${i}`}
                style={[styles.reading, i > 0 && { borderTopColor: sc.border, borderTopWidth: StyleSheet.hairlineWidth }]}
                accessible
                accessibilityLabel={`${dayLabel(p.x, true)}, ${meta.format(p.y, unit)}`}
              >
                <Text style={[healthText.small, styles.figures]}>{dayLabel(p.x, true)}</Text>
                <Text style={[styles.readingValue, { color: sc.textPrimary }]}>{meta.format(p.y, unit)}</Text>
              </View>
            ))}
          </HealthCard>
        )}

        {/* HEALTH-WEIGHT-GONE-M: TGP only reads Apple Health; the change made there follows here (weightList.ts). */}
        {(recent.length > 0 || (globalThis as unknown as { MUT?: string }).MUT === 'lineempty') && (isWeight || (globalThis as unknown as { MUT?: string }).MUT === 'linemetric') && (!clientId || (globalThis as unknown as { MUT?: string }).MUT === 'linecoach') && (activeProvider === 'APPLE_HEALTHKIT' || (globalThis as unknown as { MUT?: string }).MUT === 'linesource') && (globalThis as unknown as { MUT?: string }).MUT !== 'line' && (
          <Text style={healthText.small}>
            These weights come from Apple Health. To change or remove one, open the Health app.
          </Text>
        )}

        {/* The chips draw only when two sources overlap: no card without them. */}
        {providers.length > 1 && (
          <HealthCard style={styles.sources} testID="metric-sources">
            <ProviderOverlapChips
              metric={metric}
              providers={providers}
              activeProvider={activeProvider}
              isAuto={isAuto}
              tone={tone}
              onError={setToast}
            />
          </HealthCard>
        )}

        {toast && (
          <View
            style={[styles.toast, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <Ionicons name="alert-circle-outline" size={18} color={semantic.warning.fg} />
            <Text style={[styles.toastText, { color: sc.textPrimary }]}>{toast}</Text>
            <HapticPressable
              intent="light"
              onPress={() => setToast(null)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss"
              style={({ pressed }) => [quietActions.action, styles.toastDismissCta, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[quietActions.label, { color: sc.accentText }]}>Dismiss</Text>
            </HapticPressable>
          </View>
        )}
      </View>
    </Screen>
  );
}

// Hero number: the Cormorant display role (lineHeight >= 1.25 x size from the
// token), tabular figures like the progress-details reference.
const styles = StyleSheet.create({
  figureBlock: {
    marginTop: spacing.lg,
  },
  // The weight chart starts at its own top edge: the words keep clear of its first scale line.
  overChart: {
    marginBottom: spacing.md,
  },
  hero: {
    ...typography.display,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  // The Progress page's number (ProgressV2).
  heroWeight: {
    fontSize: 64,
    lineHeight: 80,
  },
  change: {
    marginTop: 0,
    fontVariant: ['tabular-nums'],
  },
  tabs: {
    marginTop: spacing.md,
  },
  // The chart's own line of words brings its space.
  afterChart: {
    paddingTop: 0,
  },
  chartWrap: {
    marginTop: spacing.lg,
  },
  shapes: {
    gap: spacing.lg,
    marginTop: spacing.xl,
  },
  shape: {
    borderRadius: radius.button,
  },
  cardShape: {
    height: 96,
  },
  placeTitle: {
    ...typography.bodyMd,
    textAlign: 'center',
  },
  placeText: {
    ...typography.body,
    marginTop: 0,
    textAlign: 'center',
  },
  // With large text on a narrow phone the number goes under the words, so no word breaks between two letters.
  reading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.md,
    minHeight: layout.touchMin,
    paddingVertical: 10,
  },
  goalMain: {
    flex: 1,
    gap: 2,
  },
  figures: {
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  readingValue: {
    ...typography.bodyMd,
    fontVariant: ['tabular-nums'],
  },
  // The chips bring their own space above.
  sources: {
    paddingTop: 0,
  },
  // The toast sits on the page surface with a hairline, not a tinted box.
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.card,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  toastText: {
    ...typography.bodySmall,
    flex: 1,
  },
  toastDismissCta: {
    marginRight: 0,
  },
});
