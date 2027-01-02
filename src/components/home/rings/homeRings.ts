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

/** What every page with last night's sleep asks for: from seven days ago to the end of today, the same for the whole local day. */
export function sleepWeek(now: Date, timeZone?: string): { from: string; to: string } {
  const [y, m, d] = bucketDateLocal(now, timeZone).split('-').map(Number) as [number, number, number];
  return { from: new Date(y, m - 1, d - 7).toISOString(), to: new Date(y, m - 1, d + 1).toISOString() };
}

/** Whole-UTC-day records keep their calendar date; other samples use the local end (wake) day. */
export function lastNightSleep(
  data: WearableSamplesResponse | undefined,
  now: Date,
  timeZone: string,
): { recovery: number | null; asleepMin: number | null } {
  return nightOf(data, bucketDateLocal(now, timeZone), timeZone);
}

/** The night the large ring shows when no tracker gives a score (SLEEP-RING): last night, else the newest one of the seven days before. */
export interface SleepNight { asleepMin: number | null; before: { asleepMin: number; day: string } | null }

export function sleepNight(data: WearableSamplesResponse | undefined, now: Date, timeZone: string): SleepNight {
  const { asleepMin } = lastNightSleep(data, now, timeZone);
  if (asleepMin !== null) return { asleepMin, before: null };
  const today = Date.parse(`${bucketDateLocal(now, timeZone)}T00:00:00Z`);
  for (let ago = 1; ago <= 7; ago += 1) {
    const day = new Date(today - ago * 86_400_000).toISOString().slice(0, 10);
    const minutes = nightOf(data, day, timeZone).asleepMin;
    if (minutes !== null) return { asleepMin: null, before: { asleepMin: minutes, day } };
  }
  return { asleepMin: null, before: null };
}

/** WATCH-GUIDE-M: the days of the last week, today first, that have a night's sleep from Health (the day it ended). */
export function nightsOf(data: WearableSamplesResponse | undefined, now: Date, timeZone: string): string[] {
  const today = Date.parse(`${bucketDateLocal(now, timeZone)}T00:00:00Z`);
  return [0, 1, 2, 3, 4, 5, 6, 7].map((ago) => new Date(today - ago * 86_400_000).toISOString().slice(0, 10))
    .filter((day) => nightOf(data, day, timeZone).asleepMin !== null);
}

function nightOf(
  data: WearableSamplesResponse | undefined,
  today: string,
  timeZone: string,
): { recovery: number | null; asleepMin: number | null } {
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
