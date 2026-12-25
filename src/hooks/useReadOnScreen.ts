/**
 * A chat message counts as read when it was on the screen: the chat is in front, the app too, and the reader is at the
 * newest message. A message that arrives otherwise waits, and is marked once the reader gets there. Once per newest
 * message, never per scroll; a mark that did not reach the server goes again with the next read. Behind a window that lies
 * over the whole chat (a photo at full size) nothing is on the screen: what arrives there waits until the window has gone.
 */
import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';

let covers = 0;
const chats = new Set<() => void>();
/** A window lies over the whole chat, until the function it returns is called. */
export function coverChat(): () => void {
  covers += 1;
  return () => { covers -= 1; chats.forEach((look) => look()); };
}

export function useReadOnScreen(markRead: (upTo: string | null) => Promise<unknown>) {
  const chat = useRef({ inFront: false, atNewest: true, newest: undefined as string | null | undefined, marked: undefined as string | null | undefined });
  const mark = useRef(markRead);
  mark.current = markRead;
  const look = useCallback(() => {
    const c = chat.current;
    if (covers || !c.inFront || !c.atNewest || c.newest === undefined || c.newest === c.marked) return;
    if (AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
    const upTo = c.newest;
    c.marked = upTo;
    mark.current(upTo).catch(() => { if (c.marked === upTo) c.marked = undefined; });
  }, []);
  /** For useNewestInView: whether the reader is at the newest message. */
  const onNewest = useCallback((now: boolean) => { chat.current.atNewest = now; look(); }, [look]);
  /** A read of the chat came back: the newest message from the other side in it, or null. */
  const arrived = useCallback((newest: string | null) => { chat.current.newest = newest; look(); }, [look]);
  /** The chat is in front, until the function it returns is called. */
  const inFront = useCallback(() => {
    chat.current.inFront = true;
    chats.add(look);
    const app = AppState.addEventListener('change', look);
    return () => { chat.current.inFront = false; chats.delete(look); app.remove(); };
  }, [look]);
  return { onNewest, arrived, inFront };
}
