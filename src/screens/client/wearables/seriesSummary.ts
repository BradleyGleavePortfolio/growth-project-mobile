/**
 * seriesSummary — pure helpers that reduce a `SampleSeries` (or its aggregated
 * `buckets`) into the headline numbers + sparkline points the cards render.
 *
 * Kept pure + total (never throw) and exported so the cards stay declarative
 * and the reductions are unit-tested in isolation (#17 — real assertions on
 * real reducers, not snapshot theatre).
 */

import type { SampleSeries } from '../../../api/wearablesSamplesApi';
import type { StepDay } from './cards/WeekStepBars';
import type { MetricSummaryKind } from './wearablesTheme';

export interface SparkPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * The chronologically-ordered numeric series for a metric, preferring the
 * server-aggregated `buckets` (one point per hour/day) when present, else the
 * raw samples. Returns `[]` when there is no data.
 */
export function seriesPoints(series: SampleSeries | undefined): SparkPoint[] {
  if (!series) return [];
  if (series.buckets && series.buckets.length > 0) {
    return series.buckets.map((b, i) => ({
      x: Date.parse(b.bucket_start) || i,
      y: b.agg,
    }));
  }
  return series.samples.map((s, i) => ({
    x: Date.parse(s.start_at) || i,
    y: s.value,
  }));
}

/**
 * The phone's day of a reading, at its midnight. The server's own day buckets are UTC days, which turn at 4 pm on the
 * Pacific coast. A tracker's record of one whole UTC day names that day and is no moment.
 */
function dayOfSample({ start_at, end_at }: { start_at: string; end_at: string }): Date {
  const named = start_at.slice(0, 10);
  const [y, m, d] = named.split('-').map(Number);
  if (start_at === `${named}T00:00:00.000Z` && end_at === `${named}T23:59:59.999Z`) return new Date(y, m - 1, d);
  const at = new Date(start_at);
  return new Date(at.getFullYear(), at.getMonth(), at.getDate());
}

/** A metric's readings summed for each of the phone's days that has one, and how many they are, oldest first. */
export function dayTotals(series: SampleSeries | undefined): { date: Date; total: number; count: number }[] {
  const days = new Map<number, { total: number; count: number }>();
  for (const s of series?.samples ?? []) {
    const day = dayOfSample(s).getTime();
    const { total, count } = days.get(day) ?? { total: 0, count: 0 };
    if (!Number.isNaN(day)) days.set(day, { total: total + s.value, count: count + 1 });
  }
  return [...days].sort(([a], [b]) => a - b).map(([day, sum]) => ({ date: new Date(day), ...sum }));
}

/** The mean of each of those days, x as the server's day buckets have it: that day's midnight in UTC. */
export const dayMeans = (series: SampleSeries | undefined): SparkPoint[] =>
  dayTotals(series).map(({ date, total, count }) => ({ x: Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()), y: total / count }));

/** The `n` days ending today, oldest first; null = no sample that day. */
export function localDayTotals(series: SampleSeries | undefined, now: Date, n: number): StepDay[] {
  const sums = new Map(dayTotals(series).map(({ date, total }) => [date.getTime(), total]));
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i));
    return { date, total: sums.get(date.getTime()) ?? null };
  });
}

/**
 * Reduce a metric's points to its single headline value per its summary kind:
 *   - sum    → total over the window (steps, active kcal, exercise minutes)
 *   - avg    → mean (heart rates)
 *   - latest → most-recent value (weight, body fat, VO2 max)
 * Returns `null` when there is no data — the caller renders a value-first
 * prompt rather than a fake zero.
 */
export function summariseValue(
  points: readonly SparkPoint[],
  kind: MetricSummaryKind,
): number | null {
  if (points.length === 0) return null;
  switch (kind) {
    case 'sum':
      return points.reduce((acc, p) => acc + p.y, 0);
    case 'avg':
      return points.reduce((acc, p) => acc + p.y, 0) / points.length;
    case 'latest':
      // points are chronological; the last point is the most recent.
      return points[points.length - 1].y;
    default:
      return null;
  }
}

/**
 * The change between the first and last point (for "↑ 3% vs start" style
 * deltas). Returns `null` when fewer than two points or a zero baseline.
 */
export function deltaPct(points: readonly SparkPoint[]): number | null {
  if (points.length < 2) return null;
  const first = points[0].y;
  const last = points[points.length - 1].y;
  if (first === 0) return null;
  return ((last - first) / Math.abs(first)) * 100;
}

/** Clamp a value/goal ratio to 0..1 for a progress ring (goal<=0 → 0). */
export function ringProgress(value: number | null, goal: number): number {
  if (value === null || goal <= 0) return 0;
  return Math.max(0, Math.min(1, value / goal));
}
