/**
 * ONE-WEIGHT-M: one line of weights, whether the client types them in TGP, a scale or the Health app knows them, or both. The one
 * place of the rule; Progress, Body weight on Health and the card of Health and sleep all draw what it hands back.
 *
 * A day that both know: the weigh-in the client typed wins. It was meant to count, it is the one the coach reads as the client's
 * weigh-in, and it can be mended in TGP. When it is taken away, the reading of the device stands there again.
 * A day that only a device knows: its last reading, whichever device that came from. A reading that could not be typed as a weight
 * either is none: 0 lb of a scale that was only moved, or a bag on it.
 * A day is the phone's own, as a typed weigh-in's is. The server files readings under UTC days, where an evening in the United
 * States is tomorrow already: one weigh-in would make two days.
 */
import type { WearableProvider } from '../../../api/wearablesConnectionsApi';
import type { WeightLog } from '../../../types';
import { bucketDateLocal } from '../../../utils/date';
import { BOUNDS, toLbs } from './progressV2';

export interface DeviceReading { at: string; kg: number; provider: WearableProvider }

/** `typed`: the client's weigh-ins, oldest first, those that wait on this phone too. */
export function oneWeight(typed: WeightLog[], readings: readonly DeviceReading[]): WeightLog[] {
  const known = new Set(typed.map((l) => l.date));
  const last = new Map<string, DeviceReading>();
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone; // asked once, not for each reading: a phone takes its time over it
  for (const reading of readings) {
    const [at, lbs] = [Date.parse(reading.at), toLbs(reading.kg, 'kg')];
    if (Number.isNaN(at) || !(lbs >= BOUNDS.lb[0] && lbs <= BOUNDS.lb[1])) continue;
    const day = bucketDateLocal(new Date(at), zone);
    const other = last.get(day);
    if (!known.has(day) && (!other || Date.parse(other.at) <= at)) last.set(day, reading);
  }
  if (!last.size) return typed;
  return [...typed, ...[...last].map(([date, r]): WeightLog => ({
    id: `${r.provider} ${date}`, userId: '', coachId: '', date, weight: toLbs(r.kg, 'kg'), unit: 'lbs', createdAt: r.at, source: r.provider,
  }))].sort((a, b) => a.date.localeCompare(b.date));
}
