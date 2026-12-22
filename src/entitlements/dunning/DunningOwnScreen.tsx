import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { DunningBanner } from './DunningBanner';
import { useDunning } from './DunningLockoutProvider';

/**
 * Owner ruling 2026-10-08 23:5x: a locked client keeps their own logging.
 * withProtectedScreen wraps every OWN screen in this. While locked, the
 * lockout steps aside (OPEN_FOR_OWN_LOGGING) and the DunningBanner sits at
 * the foot, above the tab bar. Same tree locked or not, so a live workout
 * never remounts when the lock lands.
 * While the keyboard is up the banner steps aside on Android only, like the
 * tab bar: an iPhone sets the page's room for the keyboard before that, and
 * would be short by the banner (KEYBOARD-COACH-M).
 */
export function DunningOwnScreen({ surface, children }: { surface: string; children: React.ReactNode }) {
  const locked = useDunning()?.locked === true;
  const [keyboardUp, setKeyboardUp] = useState(false);

  useEffect(() => {
    if (!locked || Platform.OS !== 'android') return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboardUp(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardUp(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [locked]);

  return (
    <View style={styles.fill}>
      <View style={styles.fill}>{children}</View>
      {locked && !keyboardUp ? <DunningBanner surface={surface} presentation="locked" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
