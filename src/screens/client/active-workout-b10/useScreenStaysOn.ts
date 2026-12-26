/**
 * LOGGER-WEEK-ONE-M: the phone does not lock between two sets. The screen stays on while the live workout is the page in
 * front (another tab leaves it mounted, so focus decides, not unmounting), its summary is closed, and something changed
 * in the last ten minutes: a tick, a typed number, a note or a rest that runs. The next change turns it on again.
 */
import { useEffect, useState } from 'react';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

const QUIET_MS = 10 * 60 * 1000;
const TAG = 'live-workout';
// The lock is a comfort: a phone that refuses it goes dark as it always did, and the workout is not touched.
const ignore = () => undefined;

export function useScreenStaysOn(
  navigation: Pick<NavigationProp<ParamListBase>, 'addListener'>,
  { summaryOpen, resting, sets, notes }: { summaryOpen: boolean; resting: boolean; sets: unknown; notes: string },
): void {
  // A page opens in front.
  const [inFront, setInFront] = useState(true);
  useEffect(() => {
    const offs = [
      navigation.addListener('focus', () => setInFront(true)),
      navigation.addListener('blur', () => setInFront(false)),
    ];
    return () => offs.forEach((off) => off());
  }, [navigation]);

  const training = inFront && !summaryOpen;
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    setQuiet(false);
    if (!training || resting) return undefined;
    const timer = setTimeout(() => setQuiet(true), QUIET_MS);
    return () => clearTimeout(timer);
  }, [training, resting, sets, notes]);

  const on = training && !quiet;
  useEffect(() => {
    if (!on) return undefined;
    activateKeepAwakeAsync(TAG).catch(ignore);
    return () => { deactivateKeepAwake(TAG).catch(ignore); };
  }, [on]);
}
