/**
 * WATCH-GUIDE-M: on to the maker's app. No maker names an address that opens its app, so the phone's own store page of the
 * app opens, which has "Open" on it (Apple Health has an address of its own). False: nothing opened, and the page says so.
 */
import { Linking, Platform } from 'react-native';
import type { Watch } from './watches';

async function first(...ways: Array<() => Promise<unknown>>): Promise<boolean> {
  for (const way of ways) {
    try {
      await way();
      return true;
    } catch {
      // the next way
    }
  }
  return false;
}

export function openMakerApp(watch: Watch): Promise<boolean> {
  const to = (url: string) => () => Linking.openURL(url);
  if (Platform.OS === 'android') {
    return watch.play ? first(to(`market://details?id=${watch.play}`), to(`https://play.google.com/store/apps/details?id=${watch.play}`)) : Promise.resolve(false);
  }
  const store = to(`https://apps.apple.com/app/id${watch.appStore}`);
  if (!watch.appStore) return Promise.resolve(false);
  return watch.id === 'apple' ? first(to('x-apple-health://'), store) : first(store);
}

/** The phone's own Settings (Android only; an iPhone lets no app do this). */
export const openPhoneSettings = (): Promise<boolean> => first(() => Linking.sendIntent('android.settings.SETTINGS'));
