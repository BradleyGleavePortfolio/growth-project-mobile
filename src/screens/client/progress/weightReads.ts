/**
 * ONE-WEIGHT-M: the two reads the one line of weights is made of (oneWeight.ts): the client's own weigh-ins and the weights of a
 * device. What was answered is kept for a day with the app's other answers, under this client's name, for a phone without a signal
 * (lib/weightKeys.ts).
 */
import { useContext, useEffect } from 'react';
import { QueryClient, QueryClientContext, useQuery, type QueryKey } from '@tanstack/react-query';
import { weightApi } from '../../../services/api';
import { wearablesSamplesApi } from '../../../api/wearablesSamplesApi';
import { deviceWeightsKey, weighInsKey } from '../../../lib/weightKeys';
import { WEARABLE_SAMPLES_STALE_MS } from '../../../hooks/useWearableSamples';
import { WEIGHT_DAY } from '../../../components/progress/weightTrend';
import type { WeightLog } from '../../../types';
import { oneWeight, type DeviceReading } from './oneWeight';
import { useWeighInsOnPhone } from './offlineWeighIn';
import { removalsFirst, removalsSent } from './removalFirst';
import { parseWeightLogRow, weightHistoryRows } from './weightHistory';

const ALL_DAYS = 3650;
/** The most one question for readings may cover. */
const SPAN = 90 * WEIGHT_DAY;
const HOUR = WEIGHT_DAY / 24;

/** Every weigh-in the client typed, oldest first. */
export async function readWeighIns(userId: string): Promise<WeightLog[]> {
  const res = await weightApi.getHistory(ALL_DAYS);
  return weightHistoryRows(res.data).map((r) => parseWeightLogRow(r, userId))
    .filter((l): l is WeightLog => l !== null).sort((a, b) => a.date.localeCompare(b.date));
}

/** Every reading of every device, 90 days at a time, back until two such spans in a row hold none: the trend needs the first ones too. */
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

/**
 * A page that comes back asks again for what failed or is older than a minute, as Health's other reads do (useLast30Days); a pull asks
 * for all. By the clock, not by `isStale`: a phone stops its timers while the app is away.
 */
export const askAgain = (cache: QueryClient | undefined, keys: readonly QueryKey[], pulled = false) =>
  Promise.all(keys.map((queryKey) => cache?.refetchQueries({
    queryKey, exact: true, type: 'active',
    predicate: (read) => pulled || read.isStaleByTime(WEARABLE_SAMPLES_STALE_MS), // one that failed is stale at once
  }, { cancelRefetch: false })));

export function useDeviceWeights(userId: string | undefined) {
  const cache = useContext(QueryClientContext);
  return useQuery({
    queryKey: deviceWeightsKey(userId),
    queryFn: readDeviceWeights,
    enabled: !!cache && !!userId,
    staleTime: WEARABLE_SAMPLES_STALE_MS,
  }, cache ?? ALONE);
}

/** The line for a card. `line` is null until both reads have answered; `failed`: there is none to show. No userId asks for nothing. */
export function useOneWeight(userId: string | undefined) {
  const cache = useContext(QueryClientContext);
  // What Progress holds back for Undo goes out as the card opens. Not at each read: the card also reads again under a page that holds one.
  useEffect(() => { if (userId) void removalsFirst(); }, [userId]);
  const typed = useQuery({
    queryKey: weighInsKey(userId ?? ''),
    queryFn: async () => { await removalsSent(); return readWeighIns(userId ?? ''); },
    enabled: !!userId,
  });
  const device = useDeviceWeights(userId);
  const own = useWeighInsOnPhone(typed.data ?? null, userId);
  const line = own && !device.isLoading ? oneWeight(own, device.data ?? []) : null;
  const again = (pulled?: boolean) => askAgain(cache, [weighInsKey(userId ?? ''), deviceWeightsKey(userId)], pulled);
  return { again, line, failed: (typed.isError && !typed.data) || (device.isError && !device.data && !line?.length) };
}
