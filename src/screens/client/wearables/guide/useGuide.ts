/** WATCH-GUIDE-M: what the guide's pages read and do together: the numbers of Home, the coach's name, and the ways on. */
import { useState } from 'react';
import { CommonActions, StackActions, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { lastNightSleep, nightsOf, sleepWeek } from '../../../../components/home/rings/homeRings';
import { useCoachlessClient } from '../../../../hooks/useCoachlessClient';
import { useMyCoachName } from '../../../../hooks/useCommunity';
import { useCurrentUser } from '../../../../hooks/useCurrentUser';
import { useRefreshOnOpen } from '../../../../hooks/useRefreshOnOpen';
import { useInvalidateWearableConnections, useLocalOnDeviceAuthorization, useWearableConnections } from '../../../../hooks/useWearableConnections';
import { useWearableSamples } from '../../../../hooks/useWearableSamples';
import { deviceSourceForPlatform, refreshOnDevice } from '../../../../services/health/onDeviceSync';
import { bucketDateLocal } from '../../../../utils/date';
import { firstNameOrNull, YOUR_COACH } from '../../../../utils/userName';
import { seriesPoints } from '../seriesSummary';
import { guidePhone, useWatchGuide } from './guideState';
import { storeName, type WatchId } from './watches';

/** The pages of the route WatchGuide; none: the question, or the steps of someone who was sent to the maker's app. */
export type GuideParams = { page?: 'question' | 'steps' | 'another' | 'none' | 'result' | 'help'; watch?: WatchId };

const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/**
 * Where Home's Sleep tile leads someone the guide has connected: 'tonight' while no night is there, 'first' on the day of the
 * first one, 'quiet' once two nights or more are missing. Null: as for everybody, to Health. `nights`: nightsOf, newest first.
 */
export function sleepLeads(nights: readonly string[], today: string, connectedOn: string): 'tonight' | 'first' | 'quiet' | null {
  const newest = nights[0];
  if (!newest) return 'tonight';
  const ago = dayNumber(today) - dayNumber(newest);
  if (ago >= 2) return 'quiet';
  return ago === 0 && nights.length === 1 && dayNumber(today) - dayNumber(connectedOn) <= 7 ? 'first' : null;
}

/** "Sam, your coach" inside a sentence; `sees` begins one. */
export function useCoachWords(): { coachless: boolean; who: string; sees: string } {
  const first = firstNameOrNull(useMyCoachName(useCurrentUser()?.coach_id).name);
  return { coachless: useCoachlessClient(), who: first ? `${first}, ${YOUR_COACH}` : YOUR_COACH, sees: first ? `${first}, ${YOUR_COACH}, sees` : 'Your coach sees' };
}

/** Last night, heart rate and steps of today, by the reads and the rules of Home's tiles. */
export function useGuideNumbers() {
  const [now, setNow] = useState(() => new Date());
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const window = { ...sleepWeek(now, timeZone), granularity: 'day', preferredOnly: true } as const;
  const sleep = useWearableSamples({ bucket: 'SLEEP_RECOVERY', ...window });
  const fitness = useWearableSamples({ bucket: 'HEALTH_FITNESS', ...window });
  const today = bucketDateLocal(now, timeZone);
  const ofToday = (metric: string): number | null => {
    const points = seriesPoints(fitness.data?.series.find((s) => s.metric === metric));
    const at = points.filter((p) => new Date(p.x).toISOString().slice(0, 10) === today).pop();
    return at ? Math.round(at.y) : null;
  };
  const again = () => {
    setNow(new Date());
    void sleep.refetch();
    void fitness.refetch();
  };
  useRefreshOnOpen(again);
  return {
    today,
    nights: nightsOf(sleep.data, now, timeZone),
    asleepMin: lastNightSleep(sleep.data, now, timeZone).asleepMin,
    heart: ofToday('HEART_RATE_BPM'),
    steps: ofToday('STEPS'),
    reading: sleep.isPending || fitness.isPending,
    failed: sleep.isError && !sleep.data ? sleep.error : null,
    again,
    /** Asks the server for the nights once more: the newest one, or a throw. */
    readNights: async (): Promise<string[]> => {
      const read = await sleep.refetch({ throwOnError: true });
      return nightsOf(read.data, new Date(), timeZone);
    },
  };
}

const NOTHING_YET = 'Nothing new yet. It can take a while until the watch and its app have talked. Then look again.';
const NOT_LOOKED = 'This app could not look just now. Check the connection, then try again.';

/** "I checked. Look again": reads the phone at once, then asks for the nights. */
export function useLookAgain(readNights: () => Promise<string[]>, today: string, on: { found: () => void; notConnected: () => void }) {
  const connections = useWearableConnections().data;
  const invalidate = useInvalidateWearableConnections();
  const [looking, setLooking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const look = async () => {
    const source = deviceSourceForPlatform();
    setLooking(true);
    setSaid(null);
    try {
      if (!source || !connections) throw new Error('not read yet');
      const outcome = await refreshOnDevice(source, connections);
      if (outcome.kind === 'not_authorized') return on.notConnected();
      const nights = await readNights();
      invalidate();
      if (nights[0] === today) on.found();
      else setSaid(NOTHING_YET);
    } catch {
      setSaid(NOT_LOOKED);
    } finally {
      setLooking(false);
    }
  };
  return { look, looking, said };
}

export function useGuide() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const phone = guidePhone() ?? 'android';
  const { guide, keep } = useWatchGuide();
  const source = deviceSourceForPlatform();
  const connections = useWearableConnections().data;
  const mine = useLocalOnDeviceAuthorization(source).data?.connectionId;
  const today = bucketDateLocal(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  return {
    phone,
    store: storeName(phone),
    guide,
    /** This phone reads its store for this person. */
    connected: !!mine && !!connections?.some((c) => c.id === mine && c.status === 'connected'),
    connection: connections?.find((c) => c.id === mine),
    push: (params: GuideParams) => navigation.dispatch(StackActions.push('WatchGuide', params)),
    /** The steps the guide opened at again have no question under them. */
    question: () => navigation.dispatch(CommonActions.setParams({ page: 'question' })),
    back: () => navigation.goBack(),
    /** Sent to the maker's app: the guide opens here again, also after a restart. */
    sent: (watch: WatchId) => { if (guide?.at !== 'connected') keep({ watch, at: 'sharing', on: today }); },
    /** The set-up is done: its pages go, so that Back leads to Home. */
    result: (watch: WatchId) => {
      keep({ watch, at: 'connected', on: guide?.at === 'connected' ? guide.on : today });
      navigation.dispatch((state) => {
        const routes = [...state.routes.filter((r) => r.name !== 'WatchGuide' && r.name !== 'WatchQuiet'), { name: 'WatchGuide', params: { page: 'result', watch } }];
        return CommonActions.reset({ ...state, routes, index: routes.length - 1 } as Parameters<typeof CommonActions.reset>[0]);
      });
    },
    home: () => navigation.dispatch(StackActions.popToTop()),
    numbers: () => navigation.dispatch(StackActions.replace('Health', { bucket: 'recovery' })),
    support: () => navigation.navigate('MoreTab', { screen: 'SupportInbox', initial: false }),
  };
}
export type Guide = ReturnType<typeof useGuide>;
