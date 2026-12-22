/**
 * useFreshRead - PLANS-REREAD-M: one rule for reading a pay page again (Plans, the share link page, the
 * package sheet), so a package paid on another device is not sold a second time from a page left open.
 *
 *  - 'notice': a purchase notice asked for it (the checkout closed, the terms moved). Buy is off (`held`)
 *    until a good read of the purchases that started then or later answers. A failed one keeps Buy off and
 *    sets `failed`, so the page shows its own way to try again.
 *  - 'foreground': the app came back to the front. Quiet: nothing on the page moves unless the answer
 *    differs, and a failure says nothing. At most once in FOREGROUND_GAP_MS, and only while `canRead`
 *    says so (no card sheet open, no payment on its way). A tap on Buy meanwhile waits for the answer.
 *  - 'page': the page's own reads (opening it, focus, pull to refresh, try again); 'plan': the client just
 *    changed a plan on this page.
 *
 * An older answer never replaces a newer one, and an answer asked for before a sign-out or a sign-in is dropped.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { authEvents } from '../utils/authEvents';
import type { PackagePurchase } from './usePackagePurchase';

export const FOREGROUND_GAP_MS = 10_000;

export type FreshReadReason = 'page' | 'plan' | 'notice' | 'foreground';

export interface FreshAnswer {
  /** The purchases were read. */
  good: boolean;
  /** Draws the answer. After a failure it must keep what is already drawn. */
  show: () => void;
}

/** No card sheet is open and no payment of this phone is on its way or waits for "Check again". */
export const purchaseAtRest = ({ state }: PackagePurchase): boolean =>
  state.phase === 'idle' && !state.notice?.checkAgain;

export function useFreshRead(
  ask: (why: FreshReadReason) => Promise<FreshAnswer>,
  opts: {
    canRead: () => boolean;
    /** Another person may be signed in now: forget what was read for the last one. */
    onAccountChange?: (signedIn: boolean) => void;
  },
) {
  const [held, setHeld] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef({ ask, ...opts });
  useEffect(() => {
    latest.current = { ask, ...opts };
  });
  const mounted = useRef(true);
  /** The newest read sent, the newest good answer drawn, and the newest read of an earlier account. */
  const sent = useRef(0);
  const drawn = useRef(0);
  const dropped = useRef(0);
  /** The first read whose good answer may turn Buy on again (0: Buy is not held). */
  const heldFrom = useRef(0);
  /** The foreground read on its way (0: none). */
  const quiet = useRef(0);
  const lastForeground = useRef<number | null>(null);

  const hold = useCallback((from: number) => {
    heldFrom.current = from;
    setHeld(true);
  }, []);

  const read = useCallback(async (why: FreshReadReason): Promise<void> => {
    const mine = ++sent.current;
    if (why === 'foreground') quiet.current = mine;
    else setFailed(false);
    if (why === 'notice') hold(mine);
    let answer: FreshAnswer | null = null;
    try {
      answer = await latest.current.ask(why);
    } catch {
      // an answer that could not be read is a failed read
    }
    if (quiet.current === mine) quiet.current = 0;
    if (!mounted.current || mine <= dropped.current || mine < drawn.current) return;
    // A payment started meanwhile: its page does not change under it.
    if (why === 'foreground' && !heldFrom.current && !latest.current.canRead()) return;
    if (answer?.good) {
      drawn.current = mine;
      setFailed(false);
      if (heldFrom.current && mine >= heldFrom.current) {
        heldFrom.current = 0;
        setHeld(false);
      }
    } else if (mine === sent.current && (heldFrom.current || (why !== 'foreground' && drawn.current))) {
      setFailed(true);
    }
    answer?.show();
  }, [hold]);

  /** A tap on Buy. False: not now. A quiet read is on its way, so Buy waits for its answer first. */
  const mayBuy = useCallback((): boolean => {
    if (heldFrom.current) return false;
    if (!quiet.current) return true;
    hold(quiet.current);
    return false;
  }, [hold]);

  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !latest.current.canRead()) return;
      const now = Date.now();
      const since = lastForeground.current === null ? FOREGROUND_GAP_MS : now - lastForeground.current;
      if (since >= 0 && since < FOREGROUND_GAP_MS) return;
      lastForeground.current = now;
      void read('foreground');
    });
    const forget = (signedIn: boolean) => {
      dropped.current = sent.current;
      drawn.current = 0;
      heldFrom.current = 0;
      quiet.current = 0;
      lastForeground.current = null;
      setHeld(false);
      setFailed(false);
      latest.current.onAccountChange?.(signedIn);
    };
    const onLogout = () => forget(false);
    const onLogin = () => forget(true);
    authEvents.on('logout', onLogout);
    authEvents.on('login', onLogin);
    return () => {
      mounted.current = false;
      sub.remove();
      authEvents.off('logout', onLogout);
      authEvents.off('login', onLogin);
    };
  }, [read]);

  return { read, mayBuy, held, failed, reading: held && !failed };
}
