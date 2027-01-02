/**
 * The address this phone's alerts go to (its Expo push token), on its way to the account of the person who is signed in.
 *
 * It is sent at the start, after every sign-in and right after "Turn on" (PushPermissionCard). Until the account has it,
 * every return to the front sends it again (MSG-TIME-M): a phone keeps the app open for days, so a send that failed once,
 * without signal say, must not wait for a cold start while the coach's messages come without a sound. Only "Turn on" shows
 * the phone's own question (rule 28); everything here asks with `requestPermission: false`.
 * PUSH-PROOF: what arrived goes out again too, a minute later at the earliest. An account keeps one address, so the phone
 * used last rings; another phone of the same person that signed out, or the server, may have taken this one's away.
 */
import { AppState, type AppStateStatus } from 'react-native';
import { authEvents } from '../utils/authEvents';
import { usersApi } from './api';
import { registerForPushNotifications, type RegisterPushOptions } from './pushNotifications';

let at: 'open' | 'underway' | 'arrived' = 'open';
const AGAIN_MS = 60_000; // and a send still under way by then hangs
let sentAt = 0;
let newest = 0; // an older send that ends late, of the person before perhaps, says nothing about this one

/** Sends the address once. A failure is the caller's to hear; the next return to the front tries again by itself. */
export async function sendPushAddress(options: RegisterPushOptions): Promise<void> {
  const mine = ++newest;
  at = 'underway';
  sentAt = Date.now();
  let arrived = false;
  try {
    const { token } = await registerForPushNotifications(options);
    if (token) {
      await usersApi.updatePushToken(token);
      arrived = true;
    }
  } finally {
    if (mine === newest) at = arrived ? 'arrived' : 'open';
  }
}

/** Installed once at the app's root. `readSession` answers null while nobody is signed in: then nothing is sent. */
export function keepPushAddressSent(readSession: () => Promise<string | null>): () => void {
  const send = async () => {
    try {
      if (await readSession()) await sendPushAddress({ requestPermission: false });
    } catch (e) {
      if (__DEV__) console.warn('Failed to register push token', e);
    }
  };
  void send();
  const offAuth = authEvents.onAuthChange(() => void send());
  let previous: AppStateStatus | null = AppState.currentState;
  const appState = AppState.addEventListener('change', (next) => {
    const back = next === 'active' && previous !== 'active';
    previous = next;
    if (back && (at === 'open' || Math.abs(Date.now() - sentAt) > AGAIN_MS)) void send();
  });
  return () => {
    offAuth();
    appState.remove();
  };
}
