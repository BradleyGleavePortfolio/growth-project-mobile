import { Platform } from 'react-native';

// On Android, React Native 0.85 ends the whole app (an empty white page) when React takes a view away while Reanimated still moves
// it: a loading bar that pulses until the answer comes. So on Android what moves without an end holds still, as a plain View; the
// iPhone keeps its pulse. May go with React Native 0.86 or later (there it is a line in the log; SkeletonLoader.tsx waits for 0.87).
export const holdStill = (): boolean => Platform.OS === 'android';
