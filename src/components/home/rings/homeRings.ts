/**
 * homeRings — the numbers inside the first two Home dials, Calories and Protein (RINGS-TODAY-M; the third, Movements, is
 * movements.ts), and what the Sleep tile reads from Health. Each dial is its own number, never a combined score. Pure, so
 * every rule is unit tested: no invented data, and "—" while a read is pending or failed.
 */
import { bucketDateLocal } from '../../../utils/date';
import { recoveryScore, sleepDeficit } from '../../../screens/client/wearables/recoveryData';
import type { WearableSamplesResponse } from '../../../api/wearablesSamplesApi';

/** value: serif number in the ring; unit: the line under it; sub: muted line under the label ('' = none). */
export interface DialView { value: string; unit: string; sub: string; progress: number }

export const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);

/** 1850 -> "1,850" without relying on the device's Intl data. */
export function formatCount(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 440 -> "7 h 20 m", 420 -> "7 h", 45 -> "45 m" (the mockup's sleep form). */
export function formatHm(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} m`;
  return m === 0 ? `${h} h` : `${h} h ${m} m`;
}

export function foodDial(input: { ready: boolean; eaten: number | undefined; target: number | undefined }): DialView {
  const target = input.target && input.target > 0 ? input.target : 0;
  if (!input.ready) return { value: '—', unit: target ? 'kcal left' : 'kcal', sub: '', progress: 0 };
  const eaten = Math.max(0, input.eaten ?? 0);
  if (!target) return { value: formatCount(eaten), unit: 'kcal', sub: '', progress: 0 };
  return {
    value: formatCount(Math.max(0, target - eaten)),
    unit: 'kcal left',
    sub: `${formatCount(eaten)} of ${formatCount(target)}`,
    progress: clamp01(eaten / target),
  };
}

/** Protein against its target, the same rules as the calories (RINGS-TODAY-M). Both are rounded first, so the three numbers add up. */
export function proteinDial(input: { ready: boolean; eaten: number | undefined; target: number | undefined }): DialView {
  const target = input.target && input.target > 0 ? Math.round(input.target) : 0;
  const unit = target ? 'left' : 'eaten';
  if (!input.ready) return { value: '—', unit, sub: '', progress: 0 };
  const eaten = Math.max(0, Math.round(input.eaten ?? 0));
  if (!target) return { value: `${formatCount(eaten)} g`, unit, sub: '', progress: 0 };
  return { value: `${formatCount(Math.max(0, target - eaten))} g`, unit, sub: `${formatCount(eaten)} of ${formatCount(target)} g`, progress: clamp01(eaten / target) };
}

/** #RINGS-CONNECT: no source only once the client's connections answered with none connected, never from one bucket's data. */
export const noHealthSource = (connections: { isSuccess: boolean; data?: ReadonlyArray<{ status: string }> }): boolean =>
  connections.isSuccess && !connections.data?.some((c) => c.status === 'connected');

/** Whole-UTC-day records keep their calendar date; other samples use the local end (wake) day. */
export function lastNightSleep(
  data: WearableSamplesResponse | undefined,
  now: Date,
  timeZone: string,
): { recovery: number | null; asleepMin: number | null } {
  const today = bucketDateLocal(now, timeZone);
  const night = data && {
    ...data,
    series: data.series.map((series) => ({
      ...series,
      samples: series.samples.filter((sample) => {
        const day = sample.start_at.slice(0, 10);
        if (sample.start_at === `${day}T00:00:00.000Z` && sample.end_at === `${day}T23:59:59.999Z`) {
          return day === today;
        }
        const at = new Date(sample.end_at);
        return !Number.isNaN(at.getTime()) && bucketDateLocal(at, timeZone) === today;
      }),
    })),
  };
  return { recovery: recoveryScore(night), asleepMin: sleepDeficit(night)?.asleepMinutes ?? null };
}
