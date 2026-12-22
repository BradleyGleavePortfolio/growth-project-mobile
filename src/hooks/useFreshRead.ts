/**
 * useFreshRead - PLANS-REREAD-M: one rule for reading a pay page again (Plans, the share link page, the
 * package sheet), so a package paid on another device is not sold a second time from a page left open.
 *
 *  - 'notice': a purchase notice asked for it (the checkout closed, the terms moved). Buy is off (`held`)
 *    until a good read of the purchases that started then or later answers. A failed one keeps Buy off and
 *    sets `failed`, so the page shows its own way to try again.
 *  - 'foreground': the app came back to the front. Quiet: nothing on the page moves unless the answer
 *    differs, and a failure says nothing. At most once in FOREGROUND_GAP_MS, and only while `canRead`
 *    says so (no card sheet open, no payment on its way).
 *  - 'page': the page's own reads (opening it, focus, pull to refresh, try again); 'plan': the client just
 *    changed a plan on this page.
 *
 * PLANS-REREAD-2-M: a tap on Buy buys at once only when the newest read has answered well. While it is on its
 * way the tap waits for it; when it failed the tap reads first. After the good answer the page goes on with the
 * tapped purchase by itself (`goOn`); a failure ends the wait with `failed`. So while Buy is held, either a read
 * that can turn it on is on its way or `failed` is set.
 *
 * An older answer never replaces a newer one, and an answer asked for before a sign-out or a sign-in is dropped.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { authEvents } from '../utils/authEvents';
import type { PurchasablePackage } from '../lib/planTerms';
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
    /** The read a tap waited for answered well: buy, if the page still shows this package for sale on these terms. */
    goOn: (tapped: PurchasablePackage) => void;
    /** Another person may be signed in now: forget what was read for the last one. */
    onAccountChange?: (signedIn: boolean) => void;
  },
) {
  const [held, setHeld] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef({ ask, ...opts });
  useEffect(() => {
    latest.current = { ask, ...opts };
    if (!opts.canRead()) tapped.current = null; // a payment started, or the page is gone: the tap is over
  });
  const mounted = useRef(true);
  /** The newest read sent, the newest one that ended, and the newest good answer drawn. */
  const sent = useRef(0);
  const ended = useRef(0);
  const drawn = useRef(0);
  /** The first read whose good answer may turn Buy on again (0: Buy is not held). */
  const heldFrom = useRef(0);
  /** The purchase whose tap waits for a read, and the good answer that let it go on. */
  const tapped = useRef<PurchasablePackage | null>(null);
  const [freed, setFreed] = useState(0);
  const front = useRef(true);
  const lastForeground = useRef<number | null>(null);

  const hold = useCallback((from: number) => {
    heldFrom.current = from;
    setHeld(true);
  }, []);

  const read = useCallback(async (why: FreshReadReason): Promise<void> => {
    const mine = ++sent.current;
    if (why !== 'foreground') setFailed(false);
    if (why === 'notice') hold(mine);
    let answer: FreshAnswer | null = null;
    try {
      answer = await latest.current.ask(why);
    } catch {
      // an answer that could not be read is a failed read
    }
    ended.current = Math.max(ended.current, mine);
    if (!mounted.current || mine <= drawn.current) return;
    // A payment started meanwhile: its page does not change under it.
    if (why === 'foreground' && !heldFrom.current && !latest.current.canRead()) return;
    if (answer?.good) {
      drawn.current = mine;
      // An answer older than the one Buy waits for is drawn, but Buy and the way to try again stay as they are.
      if (mine >= heldFrom.current) {
        heldFrom.current = 0;
        setHeld(false);
        setFailed(false);
        setFreed(mine);
      }
    } else if (mine === sent.current && (heldFrom.current || why !== 'foreground')) {
      tapped.current = null;
      setFailed(true);
    }
    answer?.show();
  }, [hold]);

  /** A tap on Buy. False: not now, the tap waits for the newest read (sent here when the last one failed). */
  const mayBuy = useCallback((pkg: PurchasablePackage): boolean => {
    if (heldFrom.current) return false;
    if (drawn.current === sent.current) return true;
    tapped.current = pkg;
    if (ended.current === sent.current) void read('notice');
    else hold(sent.current);
    return false;
  }, [hold, read]);

  // After the answer is on the page, so `goOn` sees what the client sees.
  useEffect(() => {
    const pkg = tapped.current;
    if (heldFrom.current) return; // a newer tap waits already
    tapped.current = null;
    if (freed && pkg && front.current && latest.current.canRead()) latest.current.goOn(pkg);
  }, [freed]);

  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener('change', (state) => {
      front.current = state === 'active';
      if (!front.current || !latest.current.canRead()) return;
      const now = Date.now();
      const since = lastForeground.current === null ? FOREGROUND_GAP_MS : now - lastForeground.current;
      if (since >= 0 && since < FOREGROUND_GAP_MS) return;
      lastForeground.current = now;
      void read('foreground');
    });
    const forget = (signedIn: boolean) => {
      drawn.current = sent.current;
      heldFrom.current = 0;
      tapped.current = null;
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
