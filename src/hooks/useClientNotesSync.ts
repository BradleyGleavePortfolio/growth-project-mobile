import { useEffect } from 'react';
import { AppState } from 'react-native';
import { countNotes, sendNotes } from '../screens/coach/call-page/notes';
import { registerSignOutQueue } from '../services/signOutQueues';

// Sign-out tries once to send them, and says how many it could not.
registerSignOutQueue('client-notes', { count: countNotes, send: sendNotes, words: ['client note', 'client notes'] });

/**
 * CALL-PAGE: a coach's notes written without a signal go out when the app starts, when the connection returns and when the app comes
 * back, whichever page is open. Mounted once, by RootNavigator, beside useGroceryChangesSync.
 */
export function useClientNotesSync(signedInCoach: boolean, online: boolean): void {
  useEffect(() => {
    if (!signedInCoach || !online) return undefined;
    void sendNotes();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void sendNotes(); });
    return () => sub.remove();
  }, [signedInCoach, online]);
}
