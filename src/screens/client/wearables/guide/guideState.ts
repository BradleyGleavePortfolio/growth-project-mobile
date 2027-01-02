/**
 * WATCH-GUIDE-M: which watch the signed-in person named on this phone and how far they came, so that the guide opens where
 * they left it and Home's Sleep tile knows where to lead. It stands with the other on-device records of that person
 * (services/health/onDeviceState.ts) and goes with them at sign-out. It proves nothing: what is connected, the connections say.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCurrentUser } from '../../../../hooks/useCurrentUser';
import { ON_DEVICE_STATE_PREFIX } from '../../../../services/health/onDeviceState';
import { isHealthConnectProviderDisabled } from '../../../../config/healthConnect';
import { deviceSourceForPlatform } from '../../../../services/health/onDeviceSync';
import { watchOf, type Phone, type WatchId } from './watches';

export interface WatchGuide {
  watch: WatchId;
  /** 'sharing': sent to the maker's app; 'connected': this app reads the phone's store. */
  at: 'sharing' | 'connected';
  /** The local day of it, YYYY-MM-DD. */
  on: string;
}

const keyOf = (userId: string): string => `${ON_DEVICE_STATE_PREFIX}guide:${userId}`;

/** The phone the guide can lead, or null where nothing can be connected (then Connected devices says it). */
export function guidePhone(): Phone | null {
  const source = deviceSourceForPlatform();
  if (source === null || isHealthConnectProviderDisabled(source)) return null;
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

export async function readWatchGuide(userId: string): Promise<WatchGuide | null> {
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(keyOf(userId))) ?? 'null') as Partial<WatchGuide> | null;
    if (!kept || !watchOf(kept.watch) || (kept.at !== 'sharing' && kept.at !== 'connected') || typeof kept.on !== 'string') return null;
    return { watch: kept.watch as WatchId, at: kept.at, on: kept.on };
  } catch {
    return null; // not to be read: the guide begins with its question
  }
}

/** What this run knows, for each person; Home and the guide's pages look at the same. Home needs no QueryClient. */
const known = new Map<string, WatchGuide | null>();
const watching = new Set<() => void>();
let writing: Promise<unknown> = Promise.resolve();
function tell(userId: string, guide: WatchGuide | null): void {
  known.set(userId, guide);
  watching.forEach((f) => f());
}

/** undefined: not read yet; null: nobody was led here. */
export function useWatchGuide(): { guide: WatchGuide | null | undefined; keep: (guide: WatchGuide) => void } {
  const userId = useCurrentUser()?.id;
  const guide = useSyncExternalStore(subscribe, () => (userId ? known.get(userId) : undefined));
  useEffect(() => {
    // Read anew by each page that opens: a sign-out has emptied the phone's storage.
    if (userId) void writing.then(() => readWatchGuide(userId)).then((kept) => tell(userId, kept));
  }, [userId]);
  const keep = (next: WatchGuide) => {
    if (!userId) return;
    tell(userId, next);
    // Not kept: after a restart the guide asks again. Nothing of the person's is lost.
    writing = AsyncStorage.setItem(keyOf(userId), JSON.stringify(next)).catch(() => undefined);
  };
  return { guide, keep };
}

function subscribe(f: () => void): () => void {
  watching.add(f);
  return () => { watching.delete(f); };
}
