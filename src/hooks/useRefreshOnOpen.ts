/**
 * useRefreshOnOpen — re-reads a screen each time it is opened again: when it comes back into focus
 * ('focus') and when the app returns to the foreground while it is in focus ('foreground'). This is
 * the focus and foreground pattern Home's header uses for unread messages (HomeHeaderActions). The
 * first focus is the mount, whose reads are already running, so it is skipped.
 *
 * `readFirstFocus` (opt in; off by default, so every other user keeps the skip): the first focus is a
 * 'focus' read too. For a screen that can be drawn beneath another one without focus (Money, under a
 * charge page a money link opened), whose first focus can come long after its mount's reads. Its
 * refresh must send nothing while the mount's reads run, so a focused mount stays one read. The
 * client's workout lists use it too: opened anew on what the phone keeps, they read and join.
 */
import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

export type OpenReason = 'focus' | 'foreground';

export function useRefreshOnOpen(
  refresh: (why: OpenReason) => void,
  { readFirstFocus = false }: { readFirstFocus?: boolean } = {},
): void {
  const latest = useRef(refresh);
  latest.current = refresh;
  // With readFirstFocus the first focus reads as a later one does (the ref takes the option once, at the mount).
  const focusedBefore = useRef(readFirstFocus);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) latest.current('focus');
      focusedBefore.current = true;
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') latest.current('foreground');
      });
      return () => sub.remove();
    }, []),
  );
}
