/**
 * The endless pulse of a waiting placeholder: from where the value stands up to 1 and back, 1 500 ms each way.
 *
 * React Native's own Animated on the native driver, on purpose, never Reanimated: there every frame is a commit of the
 * page, and on Android one that arrives just after the loaded content took the placeholder away writes to a view that
 * is gone, which takes the whole app down to an empty page. The native driver skips a view that is gone.
 */
import { Animated } from 'react-native';

/** There and back in one run (the sine in and out of each way), so the native side repeats it without the JS thread. */
export const thereAndBack = (t: number) => (1 - Math.cos(2 * Math.PI * t)) / 2;

/** Starts it; what comes back stops it. */
export function startPulse(opacity: Animated.Value): () => void {
  const pulse = Animated.loop(Animated.timing(opacity, { toValue: 1, duration: 2 * 1500, easing: thereAndBack, useNativeDriver: true }));
  pulse.start();
  return () => pulse.stop();
}
