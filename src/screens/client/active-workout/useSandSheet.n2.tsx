/**
 * LOGGER-ADD-SET-M: a sand sheet over the live workout, whose top is green under a light clock. An iPhone keeps that green
 * behind the sheet. On Android the sheet is a window of its own from the very top of the phone: it takes the clock's colour
 * of the page under it once, as it opens (react-native ReactModalHostView.updateSystemAppearance), and light figures cannot
 * be read on sand. So there the dark clock goes up first and the sheet opens on the next frame, as on HousePackageScreen,
 * with its own ground under the clock and over the phone's buttons.
 */
import React, { useEffect, useState } from 'react';
import { Platform, type ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useWindowInsets } from '../../../ui/layout/ScreenArea';

/** `visible` is the Modal's own, `room` goes on what fills it, and `clock` stands on the page under it. */
export function useSandSheet(wanted: boolean): { visible: boolean; room: ViewStyle | undefined; clock: React.ReactNode } {
  const { top, bottom } = useWindowInsets();
  const [told, setTold] = useState(false);
  const android = Platform.OS === 'android';
  useEffect(() => {
    if (!wanted || !android) return undefined;
    const frame = requestAnimationFrame(() => setTold(true));
    return () => { cancelAnimationFrame(frame); setTold(false); };
  }, [wanted, android]);
  if (!android) return { visible: wanted, room: { paddingTop: top, paddingBottom: bottom }, clock: null };
  return { visible: wanted && told, room: { paddingTop: top, paddingBottom: bottom }, clock: wanted ? <StatusBar style="dark" /> : null };
}
