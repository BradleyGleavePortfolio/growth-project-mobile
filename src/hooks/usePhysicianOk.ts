/**
 * FIRST-WEEK-M (#CABO-E27): the plan page tells a client with a yes among the health questions "Start once your physician
 * gives you the OK." Does this client still wait for it? Only the client knows, so Home asks and keeps the word.
 * The answers are the server's (GET /me/onboarding), by the plan page's own rule, and stay in memory. That the OK is there
 * is kept in the phone's secure store under the client's id, says nothing of the answers and leaves with the sign-out
 * (services/authActions.ts). An answer that is late or lost is `known: false`, never "no need to wait": it is asked for
 * again by itself, with a pull (`ask`), with each new read of the workouts and when Home is opened again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { consultationApi } from '../api/consultationApi';
import type { WorkoutsToday } from '../components/home/rings/useWorkoutsToday';
import { anyScreeningYes } from '../lib/consultation/engine';
import { secureStorage } from '../services/secureStorage';
import { PHYSICIAN_OK_KEY } from '../storage/physicianOk';
import { useCurrentUser } from './useCurrentUser';
import { useRefreshOnOpen } from './useRefreshOnOpen';

/** After a failed read: asked again in 5 seconds; from the fourth on every half a minute. */
const againIn = (failed: number) => (failed > 3 ? 30_000 : 5_000);

export function usePhysicianOk({ history, assignments }: Pick<WorkoutsToday, 'history' | 'assignments'>): {
  known: boolean; waits: boolean; haveIt: () => void; ask: () => Promise<void>;
} {
  const id = useCurrentUser()?.id;
  const [answer, setAnswer] = useState<{ id: string; waits: boolean }>();
  const [failed, setFailed] = useState(0);
  const onItsWay = useRef<string | undefined>(undefined);
  const mine = answer?.id === id ? answer : undefined;
  const known = !!mine;
  const read = useCallback(async () => {
    if (!id) return;
    onItsWay.current = id;
    try {
      const waits = (await secureStorage.getItem(PHYSICIAN_OK_KEY)) !== id && anyScreeningYes((await consultationApi.getState())?.answers ?? {});
      setAnswer((now) => (now?.id === id ? now : { id, waits })); // a tap on "I have the OK" stands
    } catch {
      setFailed((n) => n + 1);
    } finally {
      onItsWay.current = undefined;
    }
  }, [id]);
  const ask = useCallback(async () => { if (!known) await read(); }, [known, read]);
  // The workouts are new: with them the button that starts one. One question at a time is enough here.
  useEffect(() => { if (!known && onItsWay.current !== id) void read(); }, [known, id, read, history, assignments]);
  useRefreshOnOpen(() => { void ask(); });
  useEffect(() => {
    if (known || !failed) return undefined;
    const again = setTimeout(() => { void read(); }, againIn(failed));
    return () => clearTimeout(again);
  }, [known, failed, read]);
  const haveIt = useCallback(() => {
    if (!id) return;
    setAnswer({ id, waits: false });
    // Not kept (a full phone): asked once more after the next start.
    secureStorage.setItem(PHYSICIAN_OK_KEY, id).catch(() => undefined);
  }, [id]);
  return { known, waits: !!mine?.waits, haveIt, ask };
}
