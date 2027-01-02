/**
 * FIRST-WEEK-M (#CABO-E27): the plan page tells a client with a yes among the health questions "Start once your physician
 * gives you the OK." Does this client still wait for it? Only the client knows, so Home asks and keeps the word.
 * The answers are the server's (GET /me/onboarding), by the plan page's own rule, and stay in memory. OK-KEPT: that the OK is
 * there is the server's too (`physician_ok_at`). Said here, or kept by an earlier app, it stands at once, waits in the phone's
 * secure store under the client's id until the server has it, and leaves the phone then or with the sign-out
 * (services/authActions.ts). A server that does not send the field keeps nothing: the word stays on the phone.
 * An answer that is late or lost is `known: false`, never "no need to wait": it is asked for again by itself, with a pull
 * (`ask`), with each new read of the workouts and when Home is opened again.
 * LAST-MENDS-1: every page with a button that starts a workout asks here, and all of them share one answer: a tap on "I have
 * the OK" on one page is known on the others at once. It is held while one of these pages is there, so no longer than a sign-in.
 * PHYSICIAN-OFFLINE: the last answer, waits or does not wait, stays on the phone beside it (storage/physicianOk.ts) and stands
 * from the start, so without a signal too; the server is asked on until it answers, and its answer takes the place.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { consultationApi } from '../api/consultationApi';
import type { WorkoutsToday } from '../components/home/rings/useWorkoutsToday';
import { anyScreeningYes } from '../lib/consultation/engine';
import { secureStorage } from '../services/secureStorage';
import { lastPhysicianAnswer, PHYSICIAN_LAST_KEY, PHYSICIAN_OK_KEY, physicianKeeper } from '../storage/physicianOk';
import { useCurrentUser } from './useCurrentUser';
import { useRefreshOnOpen } from './useRefreshOnOpen';

/** After a failed read: asked again in 5 seconds; from the fourth on every half a minute. */
const againIn = (failed: number) => (failed > 3 ? 30_000 : 5_000);

/** `kept`: from the phone; the server has not answered yet. `said`: the client's word, which the server may not have. */
interface Shared { answer?: { id: string; waits: boolean; kept?: boolean; said?: boolean }; failed: number }
const NOTHING: Shared = { failed: 0 };
let shared = NOTHING;
/** Whose answer is on its way. */
let onItsWay: string | undefined;
/** Grows when the last page leaves: a read that began before says nothing to the pages after it. */
let visit = 0;
const pages = new Set<() => void>();
const now = () => shared;
const tell = (next: Shared) => { shared = next; pages.forEach((page) => page()); };
const follow = (page: () => void) => {
  pages.add(page);
  return () => {
    pages.delete(page);
    if (pages.size) return;
    visit += 1;
    shared = NOTHING;
    onItsWay = undefined;
  };
};

async function read(id: string): Promise<void> {
  const mine = visit;
  const keep = physicianKeeper(id);
  const held = () => (shared.answer?.id === id ? shared.answer : undefined);
  const open = () => mine === visit && (!held() || !!held()?.kept);
  onItsWay = id;
  try {
    if ((await secureStorage.getItem(PHYSICIAN_OK_KEY)) === id) {
      if (open()) tell({ ...shared, answer: { id, waits: false, kept: true, said: true } });
    } else {
      const last = await lastPhysicianAnswer(id);
      if (last !== undefined && open() && !held()) tell({ ...shared, answer: { id, waits: last, kept: true } });
    }
    const state = await consultationApi.getState();
    if (!open()) return;
    const yes = anyScreeningYes(state?.answers ?? {});
    const said = !!held()?.said; // a tap while the server was asked counts
    if (yes && said && state?.physician_ok_at === null) {
      await consultationApi.sayPhysicianOk();
      if (!open()) return;
    }
    const waits = yes && !said && !state?.physician_ok_at;
    tell({ ...shared, answer: { id, waits } });
    if (said && state?.physician_ok_at === undefined) return; // a server of before: the word stays on the phone
    void keep(waits);
    if (said) await secureStorage.removeItem(PHYSICIAN_OK_KEY); // not gone: tried again at the next start
  } catch {
    if (mine === visit) tell({ ...shared, failed: shared.failed + 1 });
  } finally {
    if (mine === visit) onItsWay = undefined;
  }
}

export interface PhysicianOk { known: boolean; waits: boolean; haveIt: () => void; ask: () => Promise<void> }

export function usePhysicianOk({ history, assignments }: Partial<Pick<WorkoutsToday, 'history' | 'assignments'>> = {}): PhysicianOk {
  const id = useCurrentUser()?.id;
  const { answer, failed } = useSyncExternalStore(follow, now);
  // A page that opens reads who is signed in a moment later: until then the answer held is this client's.
  const mine = !id || answer?.id === id ? answer : undefined;
  const known = !!mine;
  const sure = known && !mine?.kept;
  const ask = useCallback(async () => { if (id && !sure) await read(id); }, [sure, id]);
  // The workouts are new: with them the button that starts one. One question at a time is enough here.
  useEffect(() => { if (id && !sure && onItsWay !== id) void read(id); }, [sure, id, history, assignments]);
  useRefreshOnOpen(() => { void ask(); });
  useEffect(() => {
    if (!id || sure || !failed) return undefined;
    const again = setTimeout(() => { if (onItsWay !== id) void read(id); }, againIn(failed));
    return () => clearTimeout(again);
  }, [sure, failed, id]);
  const haveIt = useCallback(() => {
    if (!id) return;
    // Not the server's yet: it is asked again by itself (`sure` above) and told then.
    tell({ ...shared, answer: { id, waits: false, kept: true, said: true } });
    // Not kept (a full phone): with no signal either, asked once more after the next start.
    secureStorage.setItem(PHYSICIAN_OK_KEY, id).catch(() => undefined);
    secureStorage.removeItem(PHYSICIAN_LAST_KEY).catch(() => undefined);
  }, [id]);
  return { known, waits: !!mine?.waits, haveIt, ask };
}
