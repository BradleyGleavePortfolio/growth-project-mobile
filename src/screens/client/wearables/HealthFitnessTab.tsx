/**
 * HealthFitnessTab (HEALTH-1, `featureFlags.healthPages`, off): Fitness tab of
 * Health and sleep, MOCK-HEALTH op 1 slice 1 (boards 3, 8 to 12). The forest
 * masthead carries on under the shell's: today's Steps, Active energy and
 * Exercise minutes toward starter goals ("No sample yet", never zero) on this
 * phone's calendar day (raw samples summed per local day; server buckets are
 * UTC). Then the device, 7 days of steps as bars, Heart, Workouts, Body (no tap
 * when empty) and, for coached clients only, one coach line.
 */
import React, { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../../services/api';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useWearableSamples } from '../../../hooks/useWearableSamples';
import { useComeBack } from '../../../hooks/useComeBack';
import { useLast30Days } from '../../../hooks/useLast30Days';
import { useWearableConnections } from '../../../hooks/useWearableConnections';
import { isEffectivelyOnline, useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { configFor } from '../../../api/wearablesConnectionsApi';
import type { GetSamplesParams, SampleSeries, SamplesResponse, WearableMetricType } from '../../../api/wearablesSamplesApi';
import { deviceSourceForPlatform } from '../../../services/health/onDeviceSync';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, semantic, spacing, typography } from '../../../theme/tokens';
import { useReduceMotion } from './components/useReduceMotion';
import WearableCard from './components/WearableCard';
import { metricMeta, toneTokens } from './wearablesTheme';
import { relativeTime } from './relativeTime';
import { STARTER_GOALS } from './starterGoals';
import HeartCard from './cards/HeartCard';
import WorkoutsCard from './cards/WorkoutsCard';
import BodyCard from './cards/BodyCard';
import WeekStepBars, { type StepDay } from './cards/WeekStepBars';
import HealthFitnessEmptyState from './empty/HealthFitnessEmptyState';
import { firstNameOrNull } from '../../../utils/userName';
import { featureFlags } from '../../../config/featureFlags';
import { getTodayString } from '../../../utils/date';
import { WEIGHT_DAY } from '../../../components/progress/weightTrend';
import { useOneWeight } from '../progress/weightReads';
import { dayX, one, samplesOf, toUnit, unitOf } from '../progress/progressV2';

const TODAY = [
  { metric: 'STEPS', label: 'Steps', unit: 'steps' },
  { metric: 'ACTIVE_ENERGY_KCAL', label: 'Active energy', unit: 'kcal' },
  { metric: 'WORKOUT_DURATION_MIN', label: 'Exercise minutes', unit: 'min' },
] as const;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** A series summed per local day for the `n` days ending today, oldest first; null = no sample that day. */
export function localDayTotals(series: SampleSeries | undefined, now: Date, n: number): StepDay[] {
  const sums = new Map<string, number>();
  for (const s of series?.samples ?? []) {
    const at = new Date(s.start_at);
    if (!Number.isNaN(at.getTime())) sums.set(dayKey(at), (sums.get(dayKey(at)) ?? 0) + s.value);
  }
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i));
    return { date, total: sums.get(dayKey(date)) ?? null };
  });
}

/** When the shown data was read: "9:32 am" today, else "October 16". */
export function savedAt(ms: number, now: Date = new Date()): string {
  const d = new Date(ms);
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
    : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

const find = (data: SamplesResponse | undefined, metric: WearableMetricType) => data?.series.find((s) => s.metric === metric);
const has = (s: SampleSeries | undefined) => (s?.sample_count ?? 0) > 0;

/** Offline only: retain the latest own series when a new hour changes the query window (also MetricDetailV2). */
export function useFitnessSamples(params: GetSamplesParams, online: boolean, userId: string | undefined) {
  const query = useWearableSamples(params);
  const client = useQueryClient();
  const saved = !online && !query.data && userId
    ? client.getQueriesData<SamplesResponse>({
      queryKey: ['wearables', 'samples', {
        bucket: params.bucket, metric: params.metric ?? null, clientId: null,
        granularity: 'day', preferredOnly: true, providers: null, timezone: null,
      }],
    })
      .filter(([, data]) => data?.user_id === userId)
      .map(([key, data]) => ({ data, at: client.getQueryState(key)?.dataUpdatedAt ?? 0 }))
      .sort((a, b) => b.at - a.at)[0]
    : undefined;
  return {
    ...query, data: query.data ?? saved?.data,
    dataUpdatedAt: query.data ? query.dataUpdatedAt : saved?.at ?? 0,
    isLoading: query.isLoading && !saved,
  };
}

interface Props {
  /** The shell's sync notice, drawn under the masthead. */
  readonly renderNotice?: () => React.ReactNode;
  readonly aiPanelSlot?: React.ReactNode;
}

export default function HealthFitnessTab({ renderNotice, aiPanelSlot }: Props) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const reduceMotion = useReduceMotion();
  const online = isEffectivelyOnline(useNetworkStatus());
  const user = useCurrentUser();
  const accent = toneTokens('warm').accent;

  const { span, renew } = useLast30Days(navigation);
  const query = useFitnessSamples({ bucket: 'HEALTH_FITNESS', ...span, granularity: 'day' }, online, user?.id);
  const rhrQuery = useFitnessSamples({ bucket: 'SLEEP_RECOVERY', metric: 'RESTING_HEART_RATE_BPM', ...span, granularity: 'day' }, online, user?.id);
  const connectionsQuery = useWearableConnections();
  const { data, isLoading, isError, isRefetching, dataUpdatedAt } = query;

  const coachId = user?.coach_id ?? null;
  const coach = useQuery({
    queryKey: ['wearables', 'coach-name', coachId],
    enabled: coachId != null,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => (await api.get<{ name?: string }>('/v1/clients/me/coach')).data?.name ?? null,
  });
  const coachName = coachId && typeof coach.data === 'string' ? coach.data.trim() : '';
  const coachFirst = coachName && coachName !== 'Your coach' ? firstNameOrNull(coachName) : null;

  const now = new Date();
  const week = localDayTotals(find(data, 'STEPS'), now, 7);
  const hasAnyData = (data?.series ?? []).some(has);
  const deviceSource = deviceSourceForPlatform();
  const linked = (connectionsQuery.data ?? []).filter(
    (c) => c.status !== 'disconnected' && (configFor(c.provider).buckets as readonly string[]).includes('HEALTH_FITNESS'),
  );
  const source = linked.find((c) => c.provider === deviceSource) ?? linked[0];
  const sourceName = source ? configFor(source.provider).displayName : null;
  const synced = source ? relativeTime(source.last_synced_at) : null;
  const failed = !isLoading && !data;
  const showConnect = !isLoading && !failed && !source && !hasAnyData && connectionsQuery.data != null;

  const go = useCallback((screen: string, params?: object) => {
    void HapticService.selection();
    navigation.navigate(screen, params);
  }, [navigation]);
  const openMetric = (metric: WearableMetricType) =>
    go('WearableMetricDetail', { metric, bucket: metric === 'RESTING_HEART_RATE_BPM' ? 'SLEEP_RECOVERY' : 'HEALTH_FITNESS' });
  // Error haptic only when a Try again fails (board 12).
  const retry = async () => {
    if (!renew() && (await query.refetch()).isError) void HapticService.error(); // a new hour is a read of its own
  };
  const rhr = find(rhrQuery.data, 'RESTING_HEART_RATE_BPM') ?? find(data, 'RESTING_HEART_RATE_BPM');
  const [weight, bodyFat, workouts] = [find(data, 'BODY_WEIGHT_KG'), find(data, 'BODY_FAT_PCT'), find(data, 'WORKOUT_DURATION_MIN')];
  // ONE-WEIGHT-M: the client's one line of weights (oneWeight.ts), typed and from a device; the card is always there and opens it.
  const own = useOneWeight(featureFlags.clientProgressV2 ? user?.id : undefined);
  useComeBack(navigation, () => void own.again(), { foreground: true });
  const oneLine = featureFlags.clientProgressV2 && !own.failed;
  const unit = unitOf(user?.profile?.weight_unit);
  const newest = own.line?.at(-1);
  const bodyCard = (
    <BodyCard
      weightSeries={weight}
      bodyFatSeries={bodyFat}
      tone="warm"
      weight={oneLine ? {
        headline: newest ? `${one(toUnit(newest.weight, unit))} ${unit}` : own.line ? null : '—',
        points: samplesOf(own.line ?? []).filter((p) => p.x > dayX(getTodayString()) - 30 * WEIGHT_DAY),
      } : undefined}
      onPress={featureFlags.clientProgressV2 || has(weight) || has(bodyFat) ? () => openMetric('BODY_WEIGHT_KG') : undefined}
      emptyText={oneLine ? 'No weigh-ins yet. The first one sets the starting point.'
        : sourceName ? `No weight from ${sourceName} yet. A scale that writes to ${sourceName} adds it.` : undefined}
    />
  );
  const shape = (width: `${number}%`) => <View style={[styles.shape, { width, backgroundColor: sc.surface.forestBand }]} />;

  const masthead = isLoading ? (
    <View style={styles.rows}>
      {shape('55%')}
      {TODAY.map((m) => (
        <View key={m.metric} style={styles.shapeRow}>
          {shape('42%')}
          <View style={[styles.track, { backgroundColor: sc.surface.forestBand }]} />
        </View>
      ))}
    </View>
  ) : failed ? (
    <View style={[styles.errorBox, { borderColor: sc.data.plannedOnDark }]} testID="health-fitness-error">
      <Text style={[styles.errorText, { color: sc.textOnAccent }]} accessibilityRole="alert">
        The health server did not answer just now. Your data is safe. Try again.
      </Text>
      <Pressable
        onPress={() => void retry()}
        accessibilityRole="button"
        testID="health-fitness-retry"
        style={({ pressed }) => [styles.retry, { backgroundColor: sc.textOnAccent }, pressed && styles.pressed]}
      >
        <Ionicons name="refresh" size={18} color={sc.surface.masthead} />
        <Text style={[styles.retryText, { color: sc.surface.masthead }]}>Try again</Text>
      </Pressable>
    </View>
  ) : (
    <View style={styles.rows}>
      <Text style={[styles.date, { color: sc.textOnMastheadMuted }]}>
        {`Today · ${now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`}
      </Text>
      {TODAY.map(({ metric, label, unit }) => {
        const total = localDayTotals(find(data, metric), now, 1)[0].total;
        const goal = STARTER_GOALS[metric];
        const shown = total == null ? null : Math.round(total).toLocaleString('en-US');
        const goalText = `Starter goal: ${goal.toLocaleString('en-US')} ${unit}`;
        return (
          <View
            key={metric}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${label}, ${shown == null ? 'No sample yet' : `${shown} ${unit}`}. ${goalText}`}
            accessibilityValue={total == null ? undefined : { min: 0, max: goal, now: Math.min(Math.round(total), goal) }}
            testID={`health-today-${metric}`}
          >
            <View style={styles.rowHead}>
              <Text style={[styles.rowLabel, { color: sc.textOnAccent }]}>{label}</Text>
              {shown == null ? (
                <Text style={[styles.none, { color: sc.textOnMastheadMuted }]}>No sample yet</Text>
              ) : (
                <Text style={[styles.value, { color: sc.textOnAccent }]}>
                  {shown}
                  <Text style={[styles.unit, { color: sc.textOnMastheadMuted }]}>{` ${unit}`}</Text>
                </Text>
              )}
            </View>
            <View style={[styles.track, { backgroundColor: sc.surface.forestBand }]}>
              {total != null && total > 0 && (
                <View style={[styles.track, styles.fill, { width: `${Math.min(1, total / goal) * 100}%`, backgroundColor: sc.data.leaf }]} />
              )}
            </View>
            <Text style={[styles.goal, { color: sc.textOnMastheadMuted }]}>{goalText}</Text>
          </View>
        );
      })}
    </View>
  );

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      accessibilityLabel={isLoading ? 'Loading your fitness overview' : undefined}
      testID="health-fitness-tab"
      refreshControl={data ? (
        <RefreshControl
          refreshing={isRefetching}
          tintColor={sc.textOnAccent}
          onRefresh={() => void Promise.all([...(renew() ? [] : [query.refetch(), rhrQuery.refetch()]), connectionsQuery.refetch(), own.again(true)])}
        />
      ) : undefined}
    >
      <View style={[styles.masthead, { backgroundColor: sc.surface.masthead }]}>
        {/* A pull-down shows forest above the masthead, never a bone gap. */}
        <View style={[styles.bleed, { backgroundColor: sc.surface.masthead }]} />
        {masthead}
      </View>
      {isLoading ? (
        <View style={styles.body} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.placeholder, { height: 72, backgroundColor: sc.data.trackLight }]} />
          <View style={[styles.placeholder, { height: 240, backgroundColor: sc.data.trackLight }]} />
        </View>
      ) : failed ? null : (
        <View style={styles.body}>
          {renderNotice?.()}
          {(!online || isError) && (
            <View style={[styles.warm, { backgroundColor: semantic.warning.bg, borderColor: semantic.warning.border }]} testID="health-fitness-saved">
              <Ionicons name="cloud-offline-outline" size={18} color={semantic.warning.fg} />
              <Text style={[styles.body1, { color: semantic.warning.fg }]} accessibilityRole="alert">
                {!online && <Text style={styles.strong}>{"You're offline. "}</Text>}
                {`Showing your last synced data from ${savedAt(dataUpdatedAt, now)}.`}
              </Text>
            </View>
          )}
          {showConnect && (
            <HealthFitnessEmptyState tone="warm" reduceMotion={reduceMotion} cardOnly onConnect={() => go('Connections')} />
          )}
          {sourceName && (
            <WearableCard
              title={sourceName}
              icon="watch-outline"
              accent={accent}
              onPress={() => go('Connections')}
              accessibilityLabel={`Connected devices, ${sourceName}, ${synced ? `last synced ${synced}` : 'no sync yet'}`}
              accessibilityHint="Opens your connected devices"
            >
              <Text style={[styles.sub, { color: sc.textMuted }]}>{synced ? `Last synced ${synced}` : 'No sync yet'}</Text>
            </WearableCard>
          )}
          {(sourceName || hasAnyData) && (
            <>
              <WearableCard
                title="Last 7 days"
                icon={metricMeta('STEPS').icon}
                accent={accent}
                trailing={week.some((d) => d.total != null) ? (
                  <Pressable
                    onPress={() => openMetric('STEPS')}
                    accessibilityRole="button"
                    accessibilityHint="Open Steps detail"
                    style={({ pressed }) => [styles.link, pressed && styles.pressed]}
                    testID="health-week-steps"
                  >
                    <Text style={[styles.sub, { color: sc.textMuted }]}>Steps</Text>
                    <Ionicons name="chevron-forward" size={16} color={sc.textMuted} />
                  </Pressable>
                ) : undefined}
              >
                <WeekStepBars days={week} goal={STARTER_GOALS.STEPS} reduceMotion={reduceMotion} />
              </WearableCard>
              <HeartCard
                rhrSeries={rhr}
                tone="warm"
                onPress={has(rhr) ? () => openMetric('RESTING_HEART_RATE_BPM') : undefined}
                emptyText={sourceName ? `No heart rate from ${sourceName} yet. A watch that writes to ${sourceName} adds it.` : undefined}
              />
              <WorkoutsCard workoutSeries={workouts} tone="warm" onPress={has(workouts) ? () => openMetric('WORKOUT_DURATION_MIN') : undefined} />
              {bodyCard}
              {coachFirst ? (
                <View style={styles.coach} testID="health-coach-line">
                  <Ionicons name="person-outline" size={18} color={sc.textMuted} />
                  <Text style={[styles.sub, styles.grow, { color: sc.textMuted }]}>
                    {`${coachFirst} can see the activity your devices bring in.`}
                  </Text>
                </View>
              ) : null}
            </>
          )}
          {featureFlags.clientProgressV2 && !sourceName && !hasAnyData ? bodyCard : null}
          {hasAnyData ? aiPanelSlot : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing['3xl'] },
  masthead: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.xl, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  bleed: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  rows: { gap: spacing.lg },
  date: { ...typography.body },
  rowHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  rowLabel: { ...typography.bodyMd },
  value: { ...typography.h2, fontVariant: ['tabular-nums'] },
  unit: { ...typography.bodySmall },
  none: { ...typography.body },
  track: { height: 6, borderRadius: radius.chip, marginTop: spacing.sm, overflow: 'hidden' },
  fill: { marginTop: 0 },
  goal: { ...typography.bodySmall, marginTop: spacing.xs },
  shapeRow: { gap: spacing.xs },
  shape: { height: 14, borderRadius: radius.chip },
  errorBox: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.card, padding: spacing.xl, alignItems: 'center', gap: spacing.lg },
  errorText: { ...typography.body, textAlign: 'center' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: layout.touchMin, paddingHorizontal: spacing.xl, borderRadius: radius.button },
  retryText: { ...typography.bodyMd },
  pressed: { opacity: 0.8 },
  body: { padding: spacing.lg, gap: spacing.lg },
  placeholder: { borderRadius: radius.card },
  warm: { flexDirection: 'row', gap: spacing.sm, padding: spacing.lg, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth },
  body1: { ...typography.body, flexShrink: 1 },
  strong: { fontFamily: 'Inter_600SemiBold' },
  sub: { ...typography.bodySmall },
  link: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: layout.touchMin, paddingLeft: spacing.md },
  coach: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xs },
  grow: { flex: 1 },
});
