/**
 * A chat message counts as read when it was on the screen: the chat is in front, the app too, and the reader is at the
 * newest message. A message that arrives otherwise waits, and is marked once the reader gets there. Once per newest
 * message, never per scroll; a mark that did not reach the server goes again with the next read.
 */
import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';

export function useReadOnScreen(markRead: (upTo: string | null) => Promise<unknown>) {
  const chat = useRef({ inFront: false, atNewest: true, newest: undefined as string | null | undefined, marked: undefined as string | null | undefined });
  const mark = useRef(markRead);
  mark.current = markRead;
  const look = useCallback(() => {
    const c = chat.current;
    if (!c.inFront || !c.atNewest || c.newest === undefined || c.newest === c.marked) return;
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
    const app = AppState.addEventListener('change', look);
    return () => { chat.current.inFront = false; app.remove(); };
  }, [look]);
  return { onNewest, arrived, inFront };
}
