// LS: m01 provider: no wait
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { clientPaymentsApi } from '../api/clientPaymentsApi';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { entitlementEvents, EntitlementRequiredPayload } from './entitlementEvents';
import { queryClient } from '../services/queryClient';
import { logger } from '../utils/logger';
import { PaywallSheet } from './PaywallSheet';
import { readRenewal, type Renewal } from '../lib/planRenewal';
import { dunningLockoutStore } from './dunning/dunningLockoutStore';
import { useCoachlessClient } from '../hooks/useCoachlessClient';
import { AskAgain, useNextWindow } from '../hooks/useNextWindow';

export type EntitlementStatus =
  | 'unknown'
  | 'checking'
  | 'loading'
  | 'active'
  | 'inactive'
  | 'unavailable';

export interface EntitlementContextValue {
  entitlementActive: boolean | null;
  checking: boolean;
  /** Raw status — needed by ProtectedScreen to distinguish first-fetch spinner from fail-closed. */
  status: EntitlementStatus;
  /**
   * TRAIN-GATE-128: true once the server has said "active" for this user in
   * this app session, until it says "inactive" (or a 402 arrives, or the user
   * changes). Lets ProtectedScreen keep a live workout mounted while a
   * foreground re-check runs or fails on weak signal.
   */
  confirmedActive: boolean;
  refreshEntitlement: () => Promise<boolean>;
  openPlans: () => void;
  paywallVisible: boolean;
  paywallMessage: string | null;
  dismissPaywall: () => void;
  /** Open the in-app thread with the coach (closes the sheet first). */
  messageCoach: () => void;
  /** RENEWAL-M: the entitlement's `renewal` block from the last read (lib/planRenewal). */
  renewal?: Renewal;
}

const EntitlementContext = createContext<EntitlementContextValue>({
  entitlementActive: null,
  checking: false,
  status: 'unknown',
  confirmedActive: false,
  refreshEntitlement: async () => false,
  openPlans: () => {},
  paywallVisible: false,
  paywallMessage: null,
  dismissPaywall: () => {},
  messageCoach: () => {},
});

export function useEntitlement() {
  return useContext(EntitlementContext);
}

interface EntitlementProviderProps {
  children: React.ReactNode;
  onOpenPlans?: () => void;
  /**
   * Navigate to the client's thread with their coach. Used by the iOS
   * coach-managed gate (audit #304 B1) instead of a package purchase.
   * Coachless recovery passes true to open the existing code sheet there.
   */
  onMessageCoach?: (openCoachCode?: boolean) => void;
}

export function EntitlementProvider({ children, onOpenPlans, onMessageCoach }: EntitlementProviderProps) {
  const user = useCurrentUser();
  const noCoach = useCoachlessClient();
  const [status, setStatus] = useState<EntitlementStatus>('unknown');
  const [renewal, setRenewal] = useState<Renewal | undefined>();
  const [confirmedActive, setConfirmedActive] = useState(false);
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [paywallMessage, setPaywallMessage] = useState<string | null>(null);
  const [paywallAsks, setPaywallAsks] = useState(0);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const hasSettledRef = useRef(false);

  const isStudent = user?.role === 'student';
  // B-353-1: synced after mount from the store, which every identity
  // boundary retires (sign-out, sign-in, the client tree unmounting).
  const [dunningLocked, setDunningLocked] = useState(false);
  // PF-4-M (LS-PAYFAIL B1): when the lock clears for the same account (a
  // payment in the app, or on the web and read on foreground) the plan is read
  // again here, so paid screens open without leaving the app. A retire (sign-out,
  // sign-in, the client tree unmounting) moves the generation and reads nothing.
  const refreshRef = useRef<() => Promise<boolean>>(async () => false);
  useEffect(() => {
    let lockedIn = dunningLockoutStore.isLocked() ? dunningLockoutStore.currentGeneration() : null;
    const unsubscribe = dunningLockoutStore.subscribe((locked) => {
      setDunningLocked(locked);
      const generation = dunningLockoutStore.currentGeneration();
      const cleared = !locked && lockedIn === generation;
      lockedIn = locked ? generation : null;
      if (cleared) void refreshRef.current();
    });
    setDunningLocked(dunningLockoutStore.isLocked());
    return unsubscribe;
  }, []);

  // Each read (and each identity) takes a number; only the latest may write, so
  // an older answer, or the previous account's, never lands over a newer one.
  const readSeqRef = useRef(0);
  const refreshEntitlement = useCallback(async (): Promise<boolean> => {
    if (!isStudent) return true;
    const seq = ++readSeqRef.current;
    setStatus(hasSettledRef.current ? 'checking' : 'loading');
    const result = await clientPaymentsApi.getEntitlement();
    if (seq !== readSeqRef.current) return false;
    hasSettledRef.current = true;
    if (!result.ok) {
      // Defense in depth (Option B): transport / config failures must fail
      // closed at the gate. We expose `unavailable` so ProtectedScreen keeps
      // paid surfaces closed and offers Try again (FOOD-GATE-RETRY-130).
      if (result.reason === 'error') {
        logger.error('EntitlementProvider', 'refreshEntitlement failed', result.message);
      }
      setStatus('unavailable');
      return false;
    }
    const active = result.data.active === true;
    setRenewal(readRenewal(result.data));
    setStatus(active ? 'active' : 'inactive');
    setConfirmedActive(active);
    if (active) {
      setPaywallVisible(false);
      setPaywallMessage(null);
    }
    return active;
  }, [isStudent]);
  refreshRef.current = refreshEntitlement;

  const openPlans = useCallback(() => {
    setPaywallVisible(true);
    if (onOpenPlans) onOpenPlans();
  }, [onOpenPlans]);

  const dismissPaywall = useCallback(() => {
    setPaywallVisible(false);
  }, []);

  // "Join a coach" on the sheet leads to a page with a sheet of its own: on an iPhone once this one has gone. The button
  // of a page leads there at once: a finger that reaches it proves that no sheet stands.
  const { open: sheetAsked, close: sheetLeaves, onGone: sheetGone } = useNextWindow<null>();
  useEffect(() => { if (paywallVisible) sheetAsked(null); }, [paywallVisible, sheetAsked]);
  const messageCoach = useCallback(() => {
    sheetAsked(null); // what still waited for the sheet's word is done here
    setPaywallVisible(false);
    if (noCoach) onMessageCoach?.(true);
    else onMessageCoach?.();
  }, [onMessageCoach, noCoach, sheetAsked]);
  const messageCoachFromSheet = useCallback(() => {
    if (!noCoach) return messageCoach();
    setPaywallVisible(false);
    onMessageCoach?.(true);
  }, [messageCoach, noCoach, onMessageCoach, sheetLeaves]);

  // Bootstrap on login
  useEffect(() => {
    // A new identity never inherits the previous user's confirmation (or renewal).
    setConfirmedActive(false);
    setRenewal(undefined);
    readSeqRef.current += 1;
    if (isStudent) {
      void refreshEntitlement();
    } else {
      setStatus('active');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudent, user?.id]);

  // Re-check on app foreground
  useEffect(() => {
    if (!isStudent) return;
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
        void refreshEntitlement();
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, [isStudent, refreshEntitlement]);

  // Listen for 402 entitlement events
  useEffect(() => {
    const unsub = entitlementEvents.onRequired((payload: EntitlementRequiredPayload) => {
      if (!isStudent) return; // coaches/owners never get paywalled
      setStatus('inactive');
      setConfirmedActive(false);
      setPaywallMessage(payload.message);
      setPaywallVisible(true);
      // Invalidate paid query caches
      queryClient.invalidateQueries();
    });
    return unsub;
  }, [isStudent]);

  const entitlementActive = status === 'active' ? true : status === 'inactive' ? false : null;

  const handleSubscribe = useCallback(
    (_packageId?: string) => {
      setPaywallVisible(false);
      if (onOpenPlans) onOpenPlans();
    },
    [onOpenPlans],
  );

  return (
    <EntitlementContext.Provider
      value={{
        entitlementActive,
        checking: status === 'checking' || status === 'loading',
        status,
        confirmedActive,
        refreshEntitlement,
        openPlans,
        paywallVisible,
        paywallMessage,
        dismissPaywall,
        messageCoach,
        renewal,
      }}
    >
      {children}
      {/* An iPhone refuses the sheet while a window of a page stands or closes: the next touch on the page asks again. */}
      <AskAgain asked={paywallVisible && !dunningLocked} again={() => setPaywallAsks((n) => n + 1)} />
      <PaywallSheet
        key={paywallAsks}
        // A payment lockout has its own full-screen state; never stack the
        // plan picker on top of it (S-DUNNING).
        visible={paywallVisible && !dunningLocked}
        message={paywallMessage}
        onClose={dismissPaywall}
        onSubscribe={handleSubscribe}
        onMessageCoach={onMessageCoach ? messageCoachFromSheet : undefined}
        onGone={sheetGone}
      />
    </EntitlementContext.Provider>
  );
}
