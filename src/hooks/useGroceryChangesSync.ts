import { useEffect } from 'react';
import { AppState } from 'react-native';
import { countWaiting, finishTakeOff, sendAll } from '../screens/client/grocery/changes';
import { oneListHere } from '../screens/client/grocery/oneList';
import { queryClient } from '../services/queryClient';
import { registerSignOutQueue } from '../services/signOutQueues';
import { logger } from '../utils/logger';

const send = () => sendAll(queryClient).then(() => undefined, (err) => logger.warn('GroceryChanges', 'the kept ticks were not sent', err));

// Sign-out tries once to send them, and says how many it could not. What was taken off a moment ago goes with them.
registerSignOutQueue('grocery-changes', {
  count: (userId) => countWaiting(queryClient, userId), send: () => { finishTakeOff(queryClient); return send(); },
  get words(): [string, string] { const list = oneListHere() ? 'shopping list change' : 'grocery list change'; return [list, `${list}s`]; },
});

/**
 * GROCERY-PAGE-M: ticks made on the grocery list without a signal go out when the client's app starts, when the connection returns
 * and when the app comes back, whichever page is open. Mounted once, by RootNavigator, beside useFoodLogQueueSync.
 */
export function useGroceryChangesSync(signedInClient: boolean, online: boolean): void {
  useEffect(() => {
    if (!signedInClient || !online) return undefined;
    void send();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void send(); });
    return () => sub.remove();
  }, [signedInClient, online]);
}
