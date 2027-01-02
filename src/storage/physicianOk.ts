/**
 * What this phone keeps of the physician's OK (hooks/usePhysicianOk.ts): in the secure store, under the client's id, gone with
 * the sign-out (services/authActions.ts). Never an answer, a reason or a date.
 */
import { secureStorage } from '../services/secureStorage';

/** FIRST-WEEK-M: the client on this phone who said the physician's OK is there. */
export const PHYSICIAN_OK_KEY = 'physician_ok_by';

/** PHYSICIAN-OFFLINE: the last answer known of this client, waits or does not wait, for a start without a signal. */
export const PHYSICIAN_LAST_KEY = 'physician_last';

/** OK-SEND: the client whose OK the server has, so it is not sent again (services/physicianOkSend.ts). */
export const PHYSICIAN_SENT_KEY = 'physician_ok_sent';
const mark = (id: string, waits: boolean) => `${waits ? 'waits' : 'free'}:${id}`;

/** None: nothing is kept of this client, or it cannot be read. */
export async function lastPhysicianAnswer(id: string): Promise<boolean | undefined> {
  const kept = await secureStorage.getItem(PHYSICIAN_LAST_KEY);
  return kept === mark(id, true) ? true : kept === mark(id, false) ? false : undefined;
}

let signOuts = 0;
/** signOut() calls this before it removes the keys above: an answer that was asked for earlier is not kept any more. */
export function stopKeepingPhysicianAnswer(): void { signOuts += 1; }

/** What `key` keeps belongs to the sign-in of this moment. */
function keeper(key: string): (value: string) => Promise<void> {
  const mine = signOuts;
  return async (value) => {
    if (mine !== signOuts) return;
    try {
      await secureStorage.setItem(key, value);
      // The sign-out came while it was written.
      if (mine !== signOuts) await secureStorage.removeItem(key);
    } catch {
      // Not kept (a full phone): the next start without a signal knows nothing, as before, and an OK is sent once more.
    }
  };
}

/** Take it before the server is asked: what it keeps belongs to the sign-in of that moment. */
export function physicianKeeper(id: string): (waits: boolean) => Promise<void> {
  const keep = keeper(PHYSICIAN_LAST_KEY);
  return (waits) => keep(mark(id, waits));
}

/** The same for the OK that the server has. */
export function sentKeeper(id: string): () => Promise<void> {
  const keep = keeper(PHYSICIAN_SENT_KEY);
  return () => keep(id);
}
