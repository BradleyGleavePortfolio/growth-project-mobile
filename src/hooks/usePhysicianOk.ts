/**
 * FIRST-WEEK-M (#CABO-E27): the plan page tells a client with a yes among the health questions "Start once your physician
 * gives you the OK." Does this client still wait for it? Only the client knows, so Home asks and keeps the word.
 * The answers are the server's (GET /me/onboarding), by the plan page's own rule, and stay in memory. That the OK is there
 * is kept in the phone's secure store under the client's id, says nothing of the answers and leaves with the sign-out
 * (services/authActions.ts). Until the answers are read, and when they cannot be, nobody is asked to wait.
 */
import { useCallback, useEffect, useState } from 'react';
import { consultationApi } from '../api/consultationApi';
import { anyScreeningYes } from '../lib/consultation/engine';
import { secureStorage } from '../services/secureStorage';
import { PHYSICIAN_OK_KEY } from '../storage/physicianOk';
import { useCurrentUser } from './useCurrentUser';
import { useRefreshOnOpen } from './useRefreshOnOpen';

export function usePhysicianOk(): { waits: boolean; haveIt: () => void } {
  const id = useCurrentUser()?.id;
  const [known, setKnown] = useState<{ id: string; waits: boolean }>();
  const mine = known?.id === id ? known : undefined;
  const read = useCallback(async () => {
    if (!id) return;
    try {
      const waits = (await secureStorage.getItem(PHYSICIAN_OK_KEY)) !== id && anyScreeningYes((await consultationApi.getState())?.answers ?? {});
      setKnown((now) => (now?.id === id ? now : { id, waits })); // a tap on "I have the OK" stands
    } catch {
      // Not known: Home stays as it is and asks again when it is opened again.
    }
  }, [id]);
  useEffect(() => { void read(); }, [read]);
  useRefreshOnOpen(() => { if (!mine) void read(); });
  const haveIt = useCallback(() => {
    if (!id) return;
    setKnown({ id, waits: false });
    // Not kept (a full phone): asked once more after the next start.
    secureStorage.setItem(PHYSICIAN_OK_KEY, id).catch(() => undefined);
  }, [id]);
  return { waits: !!mine?.waits, haveIt };
}
