/**
 * ONE-WEIGHT-M: the two reads the one line of weights is made of (oneWeight.ts): the client's own weigh-ins and the weights of a
 * device. What was answered is kept for a day with the app's other answers, under this client's name, for a phone without a signal
 * (lib/weightKeys.ts).
 */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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

export function useDeviceWeights(userId: string | undefined, enabled = true) {
  const cache = useContext(QueryClientContext);
  return useQuery({
    queryKey: deviceWeightsKey(userId),
    queryFn: readDeviceWeights,
    enabled: enabled && !!cache && !!userId,
    staleTime: WEARABLE_SAMPLES_STALE_MS,
  }, cache ?? ALONE);
}
/** For a page that reads all it shows in one go: an answer of the last minute, a new one, or the kept one when none comes; undefined: none. */
export const deviceWeightsOnce = (userId: string, cache: QueryClient | undefined): Promise<DeviceReading[] | undefined> => {
  const queryKey = deviceWeightsKey(userId);
  return (cache ? cache.fetchQuery({ queryKey, queryFn: readDeviceWeights, staleTime: WEARABLE_SAMPLES_STALE_MS }) : readDeviceWeights())
    .catch(() => cache?.getQueryData(queryKey));
};

type DeviceRead = Pick<ReturnType<typeof useDeviceWeights>, 'data' | 'failureCount' | 'errorUpdateCount'>;
/** The devices did not answer at the first try. Reading again after that takes nothing away: each new read counts its tries from zero. */
export const devicesLost = (device: DeviceRead) => !device.data && (device.failureCount > 0 || device.errorUpdateCount > 0);

function useTypedWeights(userId: string | undefined) {
  const cache = useContext(QueryClientContext);
  return useQuery({
    queryKey: weighInsKey(userId ?? ''),
    queryFn: async () => { await removalsSent(); return readWeighIns(userId ?? ''); },
    enabled: !!cache && !!userId,
  }, cache ?? ALONE);
}

/** The line for a card. `line` is null until both reads have answered; `failed`: there is none to show. No userId asks for nothing. */
export function useOneWeight(userId: string | undefined) {
  const cache = useContext(QueryClientContext);
  // What Progress holds back for Undo goes out as the card opens. Not at each read: the card also reads again under a page that holds one.
  useEffect(() => { if (userId) void removalsFirst(); }, [userId]);
  const typed = useTypedWeights(userId);
  const device = useDeviceWeights(userId);
  const own = useWeighInsOnPhone(typed.data ?? null, userId);
  const line = own && !device.isLoading ? oneWeight(own, device.data ?? []) : null;
  const again = (pulled?: boolean) => askAgain(cache, [weighInsKey(userId ?? ''), deviceWeightsKey(userId)], pulled);
  return { again, line, failed: (typed.isError && !typed.data) || (device.isError && !device.data && !line?.length) };
}

/**
 * ONE-NEWEST-WEIGHT-M: the line for Home, which opens with the app and stays under every other page. What the phone kept is there at
 * once. The typed weigh-ins are asked for at each opening, as Home always did. The weights of the devices are many questions (90 days
 * each), so after their first answer they are asked for again only when there can be something new: `week`, the weight in the seven days
 * of Fitness that Home reads anyway, has changed; the last try failed; the answer is an hour old; or the client pulls. Progress and
 * Body weight read as before, and what they read is Home's too.
 *
 * `line`: null until the typed weigh-ins have answered; the devices never hold it back. `whole`: they are in it, or did not answer:
 * half a line has another trend, so no change is told before.
 */
export function useOneWeightAtHome(userId: string | undefined, week: unknown) {
  const [answered, setAnswered] = useState<string>();
  const typed = useTypedWeights(userId);
  // Turned off, a read is still there and can be asked for, but not each time a watch brings steps (useDeviceHealthOnOpen).
  const device = useDeviceWeights(userId, answered !== userId);
  const { isFetchedAfterMount, dataUpdatedAt, isError, refetch: askDevices } = device;
  useEffect(() => { if (isFetchedAfterMount) setAnswered(userId); }, [isFetchedAfterMount, userId]);
  const seen = useRef<string>(undefined);
  const now = week === undefined ? undefined : JSON.stringify(week);
  useEffect(() => {
    if (now === undefined) return;
    if (seen.current !== undefined && seen.current !== now) void askDevices();
    seen.current = now;
  }, [now, askDevices]);
  const own = useWeighInsOnPhone(typed.data ?? null, userId);
  const readings = device.data;
  const line = useMemo(() => own && oneWeight(own, readings ?? []), [own, readings]);
  const { refetch: askTyped } = typed;
  const again = useCallback((pulled: boolean) => Promise.all([
    askTyped(),
    pulled || isError || Date.now() - dataUpdatedAt > HOUR ? askDevices() : undefined,
  ]), [askTyped, askDevices, isError, dataUpdatedAt]);
  return { line, whole: devicesLost(device) || !device.isLoading, typed: typed.data, askTyped, again };
}
