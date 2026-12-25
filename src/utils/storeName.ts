import { Platform } from 'react-native';

/** The store of the phone in hand, as a sentence names it: an iPhone never reads "Google Play" (Apple 2.3.10). */
export const storeName = (): string => (Platform.OS === 'android' ? 'Google Play' : 'the App Store');
