/**
 * A list that opens over the Home (Plan ended, New clients): it slides in from the right and out again, without the slide
 * under Reduce Motion, and the Android Back is its own while the Home is in front (LO B1). It is no page of its own, so the
 * Home tab on the bar leads back to the Home from it, as from Streaks and Actions (CommandCenterScreen).
 */
import { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, BackHandler, useWindowDimensions } from 'react-native';
import { useNavigation, type ParamListBase } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';

const SLIDE_MS = 240;

export function useOverHome(onClose: () => void): { x: Animated.Value; close: () => void } {
  const { width } = useWindowDimensions();
  const navigation = useNavigation<BottomTabNavigationProp<ParamListBase>>();
  const x = useRef(new Animated.Value(width)).current;
  const still = useRef(false);

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((rm) => {
      if (!live) return;
      still.current = rm;
      if (rm) x.setValue(0);
      else Animated.timing(x, { toValue: 0, duration: SLIDE_MS, useNativeDriver: true }).start();
    }).catch(() => x.setValue(0));
    return () => { live = false; };
  }, [x]);
  const leave = useRef(onClose);
  leave.current = () => {
    if (still.current) { onClose(); return; }
    Animated.timing(x, { toValue: width, duration: SLIDE_MS, useNativeDriver: true }).start(() => onClose());
  };
  const close = useCallback(() => leave.current(), []);
  const gone = useRef(onClose);
  gone.current = onClose;
  // Coming from another tab, the Home stands there at once, without a list that slides away over it.
  useEffect(
    () => navigation.addListener?.('tabPress', () => { if (navigation.isFocused?.() === false) gone.current(); else close(); }),
    [navigation, close],
  );
  useEffect(() => {
    // Off the Home (another tab, a pushed screen) back belongs to that screen: the app's pattern, ConsultationFlow.tsx.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigation.isFocused?.() === false) return false;
      close();
      return true;
    });
    return () => sub.remove();
  }, [navigation, close]);
  return { x, close };
}
