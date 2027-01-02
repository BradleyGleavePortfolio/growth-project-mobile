/**
 * LIVE-RUN: the phone's own part, by expo-location and expo-task-manager, with "while using the app" alone.
 *
 * The two packages are read late and behind a try: an app file made before them has no such part, and there the clock runs
 * alone. Nothing here logs a place, and nothing throws: what a task throws is printed and can end in an error report.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { Linking } from 'react-native';
import { logger } from '../../logger';
import { sendRunPausedNotification } from '../../notifications';
import type { Point } from './count';
import type { Leave, Phone } from './phoneTypes';

type LocationPart = typeof import('expo-location');
type TaskPart = typeof import('expo-task-manager');

export const LIVE_RUN_TASK = 'live-run';
/** The phone said yes before. A yes for one time is over by the next run, and then it is asked again. */
const SAID_YES = 'live_run:yes';

function parts(): { location: LocationPart; tasks: TaskPart } | null {
  // Asked first: reading a package whose native half is missing would be reported as a crash.
  if (!requireOptionalNativeModule('ExpoLocation') || !requireOptionalNativeModule('ExpoTaskManager')) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return { location: require('expo-location') as LocationPart, tasks: require('expo-task-manager') as TaskPart };
  } catch {
    return null;
  }
}
/** `none` when the phone fails. Its error is not read: nobody knows what stands in it. */
async function quiet<T>(what: string, none: T, job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch {
    logger.warn('liveRun', `${what} failed`);
    return none;
  }
}

type Answer = Awaited<ReturnType<LocationPart['getForegroundPermissionsAsync']>>;
async function leaveOf(answer: Answer): Promise<Leave> {
  if (answer.granted) {
    const exact = answer.ios?.accuracy !== 'reduced' && answer.android?.accuracy !== 'coarse';
    if (exact) await AsyncStorage.setItem(SAID_YES, '1');
    return exact ? 'yes' : 'rough';
  }
  return answer.status === 'undetermined' || (await AsyncStorage.getItem(SAID_YES)) ? 'ask' : 'no';
}
const point = ({ coords, timestamp }: { coords: { latitude: number; longitude: number; accuracy: number | null; speed: number | null }; timestamp: number }): Point => ({
  latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, speed: coords.speed !== null && coords.speed >= 0 ? coords.speed : null, at: timestamp,
});

export const phone: Phone = {
  listen(onPoints) {
    const part = parts();
    try {
      part?.tasks.defineTask<{ locations?: Parameters<typeof point>[0][] }>(LIVE_RUN_TASK, async ({ data }) => {
        await quiet('a delivery', undefined, () => onPoints((data?.locations ?? []).map(point)));
      });
    } catch {
      logger.warn('liveRun', 'the task was not set');
    }
  },
  look: () => quiet<Leave>('the look', 'missing', async () => {
    const part = parts();
    if (!part) return 'missing';
    if (!(await part.location.hasServicesEnabledAsync())) return 'off';
    return leaveOf(await part.location.getForegroundPermissionsAsync());
  }),
  ask: () => quiet<Leave>('the question', 'missing', async () => {
    const part = parts();
    if (!part) return 'missing';
    await AsyncStorage.removeItem(SAID_YES);
    const leave = await leaveOf(await part.location.requestForegroundPermissionsAsync());
    if (leave === 'ask') return 'no';
    return leave === 'yes' && !(await part.location.hasServicesEnabledAsync()) ? 'off' : leave;
  }),
  openSettings: () => quiet('opening the settings', undefined, () => Linking.openSettings()),
  begin: (noun) => quiet('the start', false, async () => {
    const part = parts();
    if (!part) return false;
    const { Accuracy, ActivityType, startLocationUpdatesAsync } = part.location;
    await startLocationUpdatesAsync(LIVE_RUN_TASK, {
      accuracy: Accuracy.Highest,
      // Left alone, Android gives a point only every 25 meters.
      distanceInterval: 0, timeInterval: 1000,
      // In bundles while the screen is off, at once while the app is in front.
      deferredUpdatesInterval: 15_000,
      // Left alone, an iPhone pauses by itself at a red light, and shows no sign that it measures.
      pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true, activityType: ActivityType.Fitness,
      foregroundService: { notificationTitle: `TGP is measuring your ${noun}`, notificationBody: 'Tap to see how far.', killServiceOnDestroy: false },
    });
    return true;
  }),
  end: () => quiet('the end', undefined, async () => {
    const part = parts();
    if (await part?.location.hasStartedLocationUpdatesAsync(LIVE_RUN_TASK)) await part?.location.stopLocationUpdatesAsync(LIVE_RUN_TASK);
  }),
  isOn: () => quiet('the look', false, async () => (await parts()?.location.hasStartedLocationUpdatesAsync(LIVE_RUN_TASK)) ?? false),
  tellPaused: sendRunPausedNotification,
};
