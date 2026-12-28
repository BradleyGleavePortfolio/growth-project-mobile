/**
 * ONE-WEIGHT-M: the two reads the one line of weights is made of (oneWeight.ts): the client's own weigh-ins and the weights of a
 * device. What was answered is kept for a day with the app's other answers, under this client's name, for a phone without a signal.
 */
import { useContext } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { weightApi } from '../../../services/api';
import { wearablesSamplesApi } from '../../../api/wearablesSamplesApi';
import { WEARABLE_SAMPLES_ROOT_KEY, WEARABLE_SAMPLES_STALE_MS } from '../../../hooks/useWearableSamples';
import { WEIGHT_DAY } from '../../../components/progress/weightTrend';
import type { WeightLog } from '../../../types';
import { oneWeight, type DeviceReading } from './oneWeight';
import { useWeighInsOnPhone } from './offlineWeighIn';
import { removalsFirst } from './removalFirst';
import { parseWeightLogRow, weightHistoryRows } from './weightHistory';

const ALL_DAYS = 3650;
/** The most one question for readings may cover. */
const SPAN = 90 * WEIGHT_DAY;
const HOUR = WEIGHT_DAY / 24;
export const KEPT_MS = WEIGHT_DAY;

/** Under ['weight', 'history'], so that a changed weigh-in asks for it again too (useWeighInChanges). */
export const weighInsKey = (userId: string) => ['weight', 'history', 'line', userId] as const;

/** Every weigh-in the client typed, oldest first. */
export async function readWeighIns(userId: string): Promise<WeightLog[]> {
  const res = await weightApi.getHistory(ALL_DAYS);
  return weightHistoryRows(res.data).map((r) => parseWeightLogRow(r, userId))
    .filter((l): l is WeightLog => l !== null).sort((a, b) => a.date.localeCompare(b.date));
}

/** Every reading of every device, 90 days at a time, back until there was none for 180 days: the trend needs the first ones too. */
async function readDeviceWeights(): Promise<DeviceReading[]> {
  const found: DeviceReading[] = [];
  let to = Date.now() + HOUR;
  for (let asked = 0, empty = 0; empty < 2 && asked * SPAN < ALL_DAYS * WEIGHT_DAY; asked += 1) {
    const from = to - SPAN;
    const { series } = await wearablesSamplesApi.getSamples({
      bucket: 'HEALTH_FITNESS', metric: 'BODY_WEIGHT_KG', from: new Date(from).toISOString(), to: new Date(to).toISOString(), preferredOnly: false,
    });
    const samples = series.find((s) => s.metric === 'BODY_WEIGHT_KG')?.samples ?? [];
    found.push(...samples.map((s) => ({ at: s.start_at, kg: s.value, provider: s.provider })));
    empty = samples.length ? 0 : empty + 1;
    to = from + 1; // the server leaves out both ends
  }
  return found;
}

/** A page that is drawn without the app's cache, as a part on its own is, has the typed weigh-ins alone. */
const ALONE = new QueryClient();

/** Under the samples' own key: a weight that Apple Health brings or takes back asks for these again at once. */
export function useDeviceWeights(userId: string | undefined) {
  const cache = useContext(QueryClientContext);
  return useQuery({
    queryKey: [...WEARABLE_SAMPLES_ROOT_KEY, { weightsOf: userId ?? null }],
    queryFn: readDeviceWeights,
    enabled: !!cache && !!userId,
    staleTime: WEARABLE_SAMPLES_STALE_MS,
    gcTime: KEPT_MS,
  }, cache ?? ALONE);
}

/** The line for a card. `line` is null until both reads have answered; `failed`: there is none to show. No userId asks for nothing. */
export function useOneWeight(userId: string | undefined): { line: WeightLog[] | null; failed: boolean } {
  const typed = useQuery({
    queryKey: weighInsKey(userId ?? ''),
    queryFn: async () => { await removalsFirst(); return readWeighIns(userId ?? ''); },
    enabled: !!userId,
    gcTime: KEPT_MS,
  });
  const device = useDeviceWeights(userId);
  const own = useWeighInsOnPhone(typed.data ?? null, userId);
  const line = own && !device.isLoading ? oneWeight(own, device.data ?? []) : null;
  return { line, failed: (typed.isError && !typed.data) || (device.isError && !device.data && !line?.length) };
}
