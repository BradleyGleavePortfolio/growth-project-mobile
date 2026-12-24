/**
 * One window of the phone after another (SHEET-AFTER-SHEET-M). An iPhone has one Modal at a time: one that is asked for
 * while another stands, or still leaves, is refused, and nobody asks again (RCTModalHostViewComponentView.mm). Its only
 * word that a window is gone is Modal's onDismiss; Android never says it. An Alert has a window of its own there and
 * needs none of this. No timer opens anything here.
 */
import React, { useCallback, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

/**
 * A window that a tap opens, and what comes after it: <Modal key={w.opening} visible={w.visible} onDismiss={w.onGone} ...>.
 * `w.close(next)`: `next` runs on an iPhone when the phone has said that this window is gone, at once elsewhere. `of`, whom
 * it is for, stays while the window leaves. If the word never comes nothing opens and the page is free: each opening is a
 * Modal of its own and drops what waited, so the next try works, and a late word opens nothing for somebody else.
 */
export function useNextWindow<T>() {
  const [drawn, setDrawn] = useState({ of: null as T | null, opening: 0, visible: false, there: false });
  const now = useRef<{ step: 'gone' | 'open' | 'leaving'; at: number; next?: () => void }>({ step: 'gone', at: 0 });

  const open = useCallback((of: T) => {
    // The second of two fast taps: an iPhone still brings the window up, and would refuse a new one.
    if (now.current.step === 'open' && performance.now() - now.current.at < 500) return;
    now.current = { step: 'open', at: performance.now() };
    setDrawn((was) => ({ of, opening: was.opening + 1, visible: true, there: true }));
  }, []);
  const onGone = useCallback(() => {
    const { step, next } = now.current;
    if (step !== 'leaving') return;
    now.current = { step: 'gone', at: 0 };
    setDrawn((was) => ({ ...was, there: false }));
    next?.();
  }, []);
  const close = useCallback((next?: () => void) => {
    if (now.current.step === 'gone') return next?.();
    if (now.current.step === 'open') {
      now.current = { step: 'leaving', at: 0 };
      setDrawn((was) => ({ ...was, visible: false }));
    }
    now.current.next ??= next;
    if (Platform.OS !== 'ios') onGone();
  }, [onGone]);

  return { ...drawn, open, close, onGone };
}

/**
 * For a window that opens by itself, over whatever stands then. It lies unseen over the page while that window is asked
 * for. A finger reaches it only when no window is there, so the iPhone has refused it: `again` asks once more, with a new
 * key. A finger in the first second does not count, the window may still be on its way in.
 */
export function AskAgain({ asked, again }: { asked: boolean; again: () => void }): React.ReactElement | null {
  return asked && Platform.OS === 'ios' ? <Unseen again={again} /> : null;
}
function Unseen({ again }: { again: () => void }): React.ReactElement | null {
  const since = useRef(performance.now());
  const [done, setDone] = useState(false); // once for each time it is asked for: the page is never kept from a person
  const touched = () => {
    if (performance.now() - since.current < 1000) return;
    setDone(true);
    again();
  };
  return done ? null : <View style={StyleSheet.absoluteFill} onTouchEnd={touched} testID="window-ask-again" />;
}
