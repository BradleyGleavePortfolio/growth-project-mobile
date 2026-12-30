/**
 * LINE-PAIR-M: a hold. The phone counts the seconds of a timed set down for the client, from its own clock like the rest: away
 * from the app it goes on, and nobody is alerted. At zero three short buzzes. It marks nothing: the set is done with a tap on "Done".
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { HapticService } from '../../../../ui/haptics/haptics.service';

export interface Hold {
  /** The seconds that are left; null while none is counted. */
  left: number | null;
  /** The seconds it began with. */
  total: number;
  start: (seconds: number) => void;
  /** Ends it, and says how many seconds were held: one at least. */
  end: () => number;
}

interface Run { place: string; endsAt: number; total: number }
/** Another tag than the workout's own (useScreenStaysOn), which lets the screen go dark after ten quiet minutes. */
const TAG = 'live-hold';
// The lock is a comfort: a phone that refuses it goes dark as it always did, and the clock runs on.
const ignore = () => undefined;
const leftAt = ({ endsAt, total }: Run, now: number): number => Math.max(0, Math.min(total, Math.ceil((endsAt - now) / 1000)));

/** `place`: the set in front. With another one in front the hold is over. */
export function useHold(place: string | null): Hold {
  const [run, setRun] = useState<Run | null>(null);
  const [seconds, setSeconds] = useState(0);
  const on = run?.place === place ? run : null;
  const left = on && seconds;
  const runs = !!left;
  useEffect(() => () => setRun(null), [place]);

  useEffect(() => {
    if (!on || !runs) return undefined;
    const look = () => setSeconds(leftAt(on, Date.now()));
    // Looked at more often than it turns: the page is drawn anew once a second, and the end is not a second late.
    const clock = setInterval(look, 200);
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') look(); });
    return () => { clearInterval(clock); app.remove(); };
  }, [on, runs]);

  useEffect(() => {
    if (!runs) return undefined;
    activateKeepAwakeAsync(TAG).catch(ignore);
    return () => { deactivateKeepAwake(TAG).catch(ignore); };
  }, [runs]);

  const isOver = left === 0;
  useEffect(() => {
    if (!isOver) return undefined;
    // Three short ones: whoever holds a plank does not look, and one is what a rest ends with.
    const buzz = () => void HapticService.heavyImpact();
    buzz();
    const more = [250, 500].map((later) => setTimeout(buzz, later));
    return () => more.forEach((one) => clearTimeout(one));
  }, [isOver]);

  return {
    left,
    total: on?.total ?? 0,
    start: (total) => {
      if (place === null) return;
      setSeconds(total);
      setRun({ place, endsAt: Date.now() + total * 1000, total });
    },
    end: () => {
      setRun(null);
      return on ? Math.max(1, on.total - leftAt(on, Date.now())) : 0;
    },
  };
}
