/**
 * recoveryData — pure selectors that turn a `WearableSamplesResponse` (S&R
 * bucket) into the view-models the cards render. Kept pure + framework-free so
 * they're unit-testable without React.
 *
 * Bradley LAW: sleep-stage labels here are PLAIN LANGUAGE ONLY — `awake`,
 * `light sleep`, `deep sleep`, `REM`. There are NO medical stage codes
 * anywhere in this module by construction.
 */

import type {
  SampleDatum,
  WearableSamplesResponse,
  WearableSampleSeries,
  WearableMetricType,
} from '../../../api/wearablesSamplesApi';
import { bucketDateLocal } from '../../../utils/date';

export interface TrendPoint {
  at: string;
  value: number;
}

/** Find the series for a metric, or undefined if the bucket lacks it. */
export function seriesFor(
  data: WearableSamplesResponse | undefined,
  metric: WearableMetricType,
): WearableSampleSeries | undefined {
  return data?.series.find((s) => s.metric === metric);
}

/** Most-recent sample value for a metric, or null when there are none. */
export function latestValue(
  data: WearableSamplesResponse | undefined,
  metric: WearableMetricType,
): number | null {
  const series = seriesFor(data, metric);
  if (!series || series.samples.length === 0) return null;
  // samples are time-ordered ascending by contract; take the last.
  const last = series.samples[series.samples.length - 1];
  return last ? last.value : null;
}

/** A trend (ascending by time) for charting. Empty array when no data. */
export function trendFor(
  data: WearableSamplesResponse | undefined,
  metric: WearableMetricType,
): TrendPoint[] {
  const series = seriesFor(data, metric);
  if (!series) return [];
  // Prefer day buckets when present (granularity='day'); else raw samples.
  if (series.buckets && series.buckets.length > 0) {
    return series.buckets.map((b) => ({ at: b.bucket_start, value: b.agg }));
  }
  return series.samples.map((s) => ({ at: s.start_at, value: s.value }));
}

/**
 * Recovery score (0-100). Prefers RECOVERY_SCORE; falls back to READINESS_SCORE
 * per the brief. Returns null when neither has data.
 */
export function recoveryScore(data: WearableSamplesResponse | undefined): number | null {
  const recovery = latestValue(data, 'RECOVERY_SCORE');
  if (recovery !== null) return clampScore(recovery);
  const readiness = latestValue(data, 'READINESS_SCORE');
  return readiness === null ? null : clampScore(readiness);
}

function clampScore(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

// ─── Sleep stages (PLAIN LANGUAGE ONLY) ──────────────────────────────────────

/** A stage in the stacked sleep bar. `key` drives colour; `label` is shown. */
export interface SleepStageSlice {
  key: 'awake' | 'light' | 'deep' | 'rem';
  label: 'Awake' | 'Light sleep' | 'Deep sleep' | 'REM';
  minutes: number;
  /** Fraction of the night [0,1] for the stacked bar width. */
  fraction: number;
}

export interface SleepStagesView {
  slices: SleepStageSlice[];
  totalMinutes: number;
}

/**
 * Build the stacked sleep-stage view. Order REM → Deep → Light → Awake for the
 * bar. Stages with zero minutes are dropped from the bar but the total reflects
 * everything. Returns null when there is no sleep-stage data at all.
 */
export function sleepStages(data: WearableSamplesResponse | undefined): SleepStagesView | null {
  const rem = latestValue(data, 'SLEEP_REM_MIN');
  const deep = latestValue(data, 'SLEEP_DEEP_MIN');
  const light = latestValue(data, 'SLEEP_LIGHT_MIN');
  const awake = latestValue(data, 'SLEEP_AWAKE_MIN');
  if (rem === null && deep === null && light === null && awake === null) return null;

  const raw: Array<{ key: SleepStageSlice['key']; label: SleepStageSlice['label']; minutes: number }> = [
    { key: 'rem', label: 'REM', minutes: Math.max(0, rem ?? 0) },
    { key: 'deep', label: 'Deep sleep', minutes: Math.max(0, deep ?? 0) },
    { key: 'light', label: 'Light sleep', minutes: Math.max(0, light ?? 0) },
    { key: 'awake', label: 'Awake', minutes: Math.max(0, awake ?? 0) },
  ];
  const totalMinutes = raw.reduce((sum, s) => sum + s.minutes, 0);
  const slices: SleepStageSlice[] = raw
    .filter((s) => s.minutes > 0)
    .map((s) => ({
      ...s,
      fraction: totalMinutes > 0 ? s.minutes / totalMinutes : 0,
    }));
  return { slices, totalMinutes };
}

// ─── Sleep need / deficit (drives the Phantom reassurance banner) ────────────

/** Default nightly sleep need (minutes) when the provider gives no personal need. */
export const DEFAULT_SLEEP_NEED_MIN = 480; // 8h

export interface SleepDeficitView {
  /** Total asleep minutes last night (light + deep + REM; excludes awake). */
  asleepMinutes: number;
  needMinutes: number;
  /** Positive when under need, 0 when met or exceeded. */
  deficitMinutes: number;
}

/** Compute last-night sleep vs. need. Returns null when no sleep data. */
export function sleepDeficit(
  data: WearableSamplesResponse | undefined,
  needMinutes: number = DEFAULT_SLEEP_NEED_MIN,
): SleepDeficitView | null {
  const duration = latestValue(data, 'SLEEP_DURATION_MIN');
  let asleep: number | null = duration;
  if (asleep === null) {
    const stages = sleepStages(data);
    if (!stages) {
      // S14: on-device sources without stage data (older Apple Watch or
      // iPhone-only sleep, Health Connect sessions without stages) send only
      // SLEEP_TOTAL_MIN. Use it so last night still shows.
      const total = latestValue(data, 'SLEEP_TOTAL_MIN');
      if (total === null) return null;
      asleep = total;
    } else {
      // Exclude "Awake" from asleep total.
      asleep = stages.slices
        .filter((s) => s.key !== 'awake')
        .reduce((sum, s) => sum + s.minutes, 0);
    }
  }
  return deficitOf(asleep, needMinutes);
}

/** The same for a number of minutes that is already known. */
export function deficitOf(asleep: number, needMinutes: number = DEFAULT_SLEEP_NEED_MIN): SleepDeficitView {
  const asleepMinutes = Math.max(0, Math.round(asleep));
  const deficitMinutes = Math.max(0, needMinutes - asleepMinutes);
  return { asleepMinutes, needMinutes, deficitMinutes };
}

/** Human "Xh Ym" formatting for a minutes count. */
export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem} min`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}

// ─── Respiration / SpO2 ──────────────────────────────────────────────────────

/** Sustained-low SpO2 threshold (percent). Mirrors HK-4 doctor-referral rule. */
export const SPO2_ATTENTION_THRESHOLD = 90;

export interface RespirationView {
  respiratoryRate: number | null;
  spo2: number | null;
  /** True only when SpO2 is present AND below the medical-attention threshold. */
  spo2NeedsAttention: boolean;
  respiratoryTrend: TrendPoint[];
  spo2Trend: TrendPoint[];
}

export function respiration(data: WearableSamplesResponse | undefined): RespirationView {
  const spo2 = latestValue(data, 'SPO2_PCT');
  return {
    respiratoryRate: latestValue(data, 'RESPIRATORY_RATE_BRPM'),
    spo2,
    spo2NeedsAttention: spo2 !== null && spo2 < SPO2_ATTENTION_THRESHOLD,
    respiratoryTrend: trendFor(data, 'RESPIRATORY_RATE_BRPM'),
    spo2Trend: trendFor(data, 'SPO2_PCT'),
  };
}

// ─── Sleep consistency (bedtime / wake-time window over 7d) ──────────────────

export interface ConsistencyView {
  /** Spread (minutes) between earliest and latest bedtime across the window, from two nights on. */
  bedtimeSpreadMin: number | null;
  /** Spread (minutes) for wake time. */
  wakeSpreadMin: number | null;
  /** Count of nights with onset data. */
  nights: number;
}

/**
 * Compute bedtime/wake-time consistency from ISO onset/wake series. Each sample
 * value is encoded as minutes-from-midnight by the backend (SLEEP_ONSET_ISO /
 * SLEEP_WAKE_ISO carry a numeric value = local minutes-of-day). We measure the
 * spread — a tighter spread means a more settled schedule.
 *
 * Bedtimes wrap around midnight (23:50 and 00:10 are 20 minutes apart, not
 * ~1420), so a naive linear `max - min` over minutes-of-day is wrong for any
 * schedule that straddles midnight. We measure the spread on a CIRCULAR clock
 * (period = 1440 min): the times occupy the smallest arc of the day, and the
 * spread is that arc — i.e. `period - largestGap` between adjacent times.
 */
export function sleepConsistency(data: WearableSamplesResponse | undefined): ConsistencyView {
  // The server sends every metric it knows, also one without a sample.
  const onset = seriesFor(data, 'SLEEP_ONSET_ISO')?.samples.map((s) => s.value) ?? [];
  const wake = seriesFor(data, 'SLEEP_WAKE_ISO')?.samples.map((s) => s.value) ?? [];
  const nights = onset.length + wake.length > 0 ? [] : nightsOf(data);
  const bedtimes = [...onset, ...nights.map((night) => minuteOfDay(night.from))];
  return {
    bedtimeSpreadMin: circularSpread(bedtimes),
    wakeSpreadMin: circularSpread([...wake, ...nights.map((night) => minuteOfDay(night.to))]),
    nights: bedtimes.length,
  };
}

const HOUR_MS = 3_600_000;
const minuteOfDay = (at: number) => { const time = new Date(at); return time.getHours() * 60 + time.getMinutes(); };

/** The total of a whole day, midnight to midnight: it holds no times. */
const isWholeDay = (s: SampleDatum) => s.start_at.endsWith('T00:00:00.000Z') && s.end_at.endsWith('T23:59:59.999Z');
/** A whole day keeps its own date; everything else belongs to the local day on which it ends, for a sleep the day of waking up. */
const dayOf = (s: SampleDatum, timeZone: string) => (isWholeDay(s) ? s.start_at.slice(0, 10) : dayAt(Date.parse(s.end_at), timeZone));
const dayAt = (at: number, timeZone: string) => (Number.isNaN(at) ? '' : bucketDateLocal(new Date(at), timeZone));

type Span = { from: number; to: number };
type Part = Span & { metric: WearableMetricType; provider: SampleDatum['provider']; value: number };
type Sleep = Span & { parts: Part[] };
const long = (span: Span) => span.to - span.from;

/** Every sleep with its own two ends: two parts less than two hours apart are one, as in the Apple Health reader. */
function sleepsOf(data: WearableSamplesResponse | undefined, metrics: readonly WearableMetricType[]): Sleep[] {
  const sleeps: Sleep[] = [];
  const parts = (data?.series ?? []).filter((series) => metrics.includes(series.metric))
    .flatMap(({ metric, samples }) => samples.filter((s) => !isWholeDay(s))
      .map((s): Part => ({ metric, provider: s.provider, value: s.value, from: Date.parse(s.start_at), to: Date.parse(s.end_at) })))
    .filter((part) => part.to > part.from)
    .sort((a, b) => a.from - b.from);
  for (const part of parts) {
    const last = sleeps[sleeps.length - 1];
    if (last && part.from - last.to < 2 * HOUR_MS) { last.to = Math.max(last.to, part.to); last.parts.push(part); }
    else sleeps.push({ from: part.from, to: part.to, parts: [part] });
  }
  return sleeps;
}

/**
 * SLEEP-TIMES: Apple Health and Health Connect send no onset and no wake time. There a night is its SLEEP_TOTAL_MIN, which
 * begins when the person falls asleep and ends when they wake. A nap is under three hours, or less than eight hours awake
 * from a longer sleep.
 */
function nightsOf(data: WearableSamplesResponse | undefined): Sleep[] {
  const sleeps = sleepsOf(data, ['SLEEP_TOTAL_MIN']);
  return sleeps.filter((night) => long(night) >= 3 * HOUR_MS
    && !sleeps.some((other) => long(other) > long(night) && Math.max(other.from - night.to, night.from - other.to) < 8 * HOUR_MS));
}

const SLEEP_MINUTES: readonly WearableMetricType[] = ['SLEEP_DURATION_MIN', 'SLEEP_TOTAL_MIN', 'SLEEP_REM_MIN', 'SLEEP_DEEP_MIN', 'SLEEP_LIGHT_MIN', 'SLEEP_AWAKE_MIN'];
const STAGES_ASLEEP: readonly WearableMetricType[] = ['SLEEP_REM_MIN', 'SLEEP_DEEP_MIN', 'SLEEP_LIGHT_MIN'];
const STAGES: readonly WearableMetricType[] = [...STAGES_ASLEEP, 'SLEEP_AWAKE_MIN'];

/**
 * NAP-NIGHT: what belongs to one day, and of the sleeps that end on it only the longest, its parts added up: a nap is never last
 * night. Of two records of the same hours (a watch and a phone in one Health Connect) the one that tells the stages counts when
 * the stages tell at least half of the longer one, else the longer. When a large part of the night has no stages, all of it is
 * counted by its totals. The total of a whole day, where a source sends one, comes last, so it is what the day shows.
 */
export function dayOfData(data: WearableSamplesResponse, day: string, timeZone: string): WearableSamplesResponse {
  const night = sleepsOf(data, SLEEP_MINUTES).filter((sleep) => dayAt(sleep.to, timeZone) === day).sort((a, b) => long(b) - long(a))[0];
  const parts = night?.parts ?? [];
  const same = (a: Part, b: Part) => a.provider === b.provider && a.from === b.from && a.to === b.to;
  const tells = (part: Part) => parts.filter((other) => same(part, other)).length;
  const records = parts.filter((part, i) => parts.findIndex((other) => same(part, other)) === i);
  const shared = (a: Span, b: Span) => Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from));
  const halfOf = (one: Part, by: Part[]) => by.reduce((sum, other) => sum + shared(one, other), 0) * 2 >= long(one);
  const tooShort = (part: Part) => records.some((other) => other.provider === part.provider && shared(part, other) > 0 && long(other) > long(part)
    && tells(other) < tells(part) && !halfOf(other, records.filter((r) => r.provider === other.provider && tells(r) > tells(other))));
  const kept: Part[] = [];
  for (const record of [...records].sort((a, b) => Number(tooShort(a)) - Number(tooShort(b)) || tells(b) - tells(a) || long(b) - long(a))) {
    if (!kept.some((k) => k.provider === record.provider && shared(k, record) > 0)) kept.push(record);
  }
  const staged = kept.filter((record) => parts.some((part) => same(record, part) && STAGES_ASLEEP.includes(part.metric)));
  const byTotals = kept.some((record) => long(record) * 2 >= Math.max(...kept.map(long)) && !halfOf(record, staged));
  const counted = parts.filter((part) => kept.some((record) => same(record, part)) && !(byTotals && STAGES.includes(part.metric)));
  return { ...data, series: data.series.map((series) => {
    const mine = counted.filter((part) => part.metric === series.metric);
    const samples = series.samples.filter((s) => dayOf(s, timeZone) === day && (isWholeDay(s) || !SLEEP_MINUTES.includes(series.metric)));
    if (night && mine[0]) samples.unshift({ provider: mine[0].provider, value: mine.reduce((sum, part) => sum + part.value, 0),
      start_at: new Date(night.from).toISOString(), end_at: new Date(night.to).toISOString() });
    return { ...series, samples };
  }) };
}

/** The stages of the newest night that has any: the same sleep as in the ring, never a nap (NAP-NIGHT). */
export function nightStages(data: WearableSamplesResponse | undefined, timeZone: string): SleepStagesView | null {
  if (!data) return null;
  const days = data.series.filter((series) => SLEEP_MINUTES.includes(series.metric)).flatMap((series) => series.samples.map((s) => dayOf(s, timeZone)));
  for (const day of [...new Set(days)].sort().reverse()) {
    const stages = sleepStages(dayOfData(data, day, timeZone));
    if (stages) return stages;
  }
  return null;
}

/**
 * Circular spread of minutes-of-day values over a 24h (1440-minute) clock.
 * Returns the width of the smallest arc that contains every time — so times
 * clustered around midnight read as a tight spread, not a near-full-day one.
 *
 *   - `[23*60+50, 0*60+10]` (23:50, 00:10) → 20, not 1420.
 *   - `[22*60, 0*60, 1*60]`  (22:00, 00:00, 01:00) → 180 (10pm → 1am).
 *   - one value, or none → null (one night has no spread).
 */
function circularSpread(values: number[], period = 1440): number | null {
  if (values.length < 2) return null;
  const sorted = [...values].sort((a, b) => a - b);
  // The largest gap between adjacent times (including the wrap from the last
  // back to the first) is the empty arc; the spread is the rest of the clock.
  let largestGap = sorted[0]! + (period - sorted[sorted.length - 1]!);
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i]! - sorted[i - 1]!;
    if (gap > largestGap) largestGap = gap;
  }
  return Math.round(period - largestGap);
}
