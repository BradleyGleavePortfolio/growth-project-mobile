/**
 * OK-SEND: the client's "I have the OK" (hooks/usePhysicianOk.ts) is told to the server as well, once. Nothing on a page waits for
 * it or changes with it: the word of the phone stands as before (storage/physicianOk.ts). An OK that is on the phone already goes
 * when the app opens signed in. One that did not get through stays there and goes at a next opening, or when a page that asks for
 * the OK is opened again or the app comes back to the front. A server without the route (404), or one that says no, is left alone
 * for an hour. It goes out with the sign-in of the client who said it or not at all (accountBinding.ts). Nothing of it is logged.
 * In this version nothing on the phone takes an OK back, so nothing is taken back at the server either.
 */
import { consultationApi } from '../api/consultationApi';
import { readUserCacheSync } from '../lib/userCache';
import { PHYSICIAN_OK_KEY, PHYSICIAN_SENT_KEY, sentKeeper } from '../storage/physicianOk';
import { captureAccountBinding } from './accountBinding';
import { secureStorage } from './secureStorage';

const HOUR = 3_600_000;
/** Whose OK is on its way. */
let onItsWay: string | undefined;
/** Whom the server has answered, with a yes or a no: not asked before this time. */
let quiet: { id: string; until: number } | undefined;

/** `said`: in this moment, so whatever was sent or answered before does not count. */
export async function sendPhysicianOk(id: string, said = false): Promise<void> {
  if (said) quiet = undefined;
  if (onItsWay === id || (quiet?.id === id && Date.now() < quiet.until)) return;
  onItsWay = id;
  const keepSent = sentKeeper(id);
  const answered = () => { quiet = { id, until: Date.now() + HOUR }; };
  try {
    const accountBinding = await captureAccountBinding();
    if (said) await secureStorage.removeItem(PHYSICIAN_SENT_KEY);
    const [by, sent] = await Promise.all([secureStorage.getItem(PHYSICIAN_OK_KEY), secureStorage.getItem(PHYSICIAN_SENT_KEY)]);
    if (!accountBinding || by !== id || sent === id || readUserCacheSync()?.id !== id) return;
    await consultationApi.sayPhysicianOk({ accountBinding });
    answered();
    await keepSent();
  } catch (err) {
    if ((err as { response?: unknown } | null)?.response) answered(); // no answer at all: tried again the next time
  } finally {
    if (onItsWay === id) onItsWay = undefined;
  }
}
