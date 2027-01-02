// Slim "you're offline" banner shown at the top of the root navigator.
// Only renders when NetInfo reports the device is disconnected OR the internet
// is explicitly unreachable, asked twice (useOffline). A null reachability value is treated as online to
// avoid false positives during the first few hundred ms of app launch.

import React, { useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { View, Text, StyleSheet, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useNetworkStatus, isEffectivelyOnline, type NetworkStatus } from '../hooks/useNetworkStatus';
import { colors, layout, lightTokens, typography } from '../theme/tokens';
import { readUserCacheSync } from '../lib/userCache';
import { isCoachLikeRole } from '../lib/roleSelectionGate';

// C1-S-10 (MOCK-C1 index.md:245, drawn in C1 Style C v2 C2_offline_*; WORKOUT-SUMMARY-M): workouts are queued on the
// phone too (the whole-workout queue), so a client is told both are safe.
const CLIENT_LINE = 'You are offline. Workouts and food logs are saved on this phone and sync when you reconnect.';
// FIN-868R5 C6: a coach has no food logs, and nothing of theirs waits to sync.
// Opens as the K2 offline banner and the inbox's offline card do.
const COACH_LINE = 'You are offline. Reconnect to see the latest.';

// BUILDER-TOP-M: the page in front says what it does without a connection, for as long as that is true. The last one that
// spoke is heard; a page that closes or leaves the front takes only its own words back.
let said: { page: object; words: string }[] = [];
const hears = new Set<() => void>();
const say = (next: typeof said) => { said = next; hears.forEach((hear) => hear()); };
const listen = (hear: () => void) => { hears.add(hear); return () => { hears.delete(hear); }; };
const sayingNow = () => said[said.length - 1]?.words ?? null;

/** `words`: null while the page has nothing of its own to say. */
export function useOfflineLine(words: string | null) {
  const [page] = useState(() => ({}));
  useEffect(() => {
    if (!words) return undefined;
    say([...said, { page, words }]);
    return () => say(said.filter((one) => one.page !== page));
  }, [page, words]);
}

// PHONE-LOOKS-3-M: with a connection, NetInfo asks one outside address whether the internet is there, and says no after one
// failed answer, also while the server answers. It asks again by itself 5 seconds later (reachabilityShortTimeout), so the
// bar waits for that second answer and the time it needs. No connection at all is said at once.
const SECOND_ANSWER_MS = 8000;
function useOffline(status: NetworkStatus): boolean {
  const offline = !isEffectivelyOnline(status);
  const oneAnswer = offline && status.isOnline;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!oneAnswer) return undefined;
    const timer = setTimeout(() => setWaited(true), SECOND_ANSWER_MS);
    return () => { clearTimeout(timer); setWaited(false); };
  }, [oneAnswer]);
  return offline && (!oneAnswer || waited);
}

export default function OfflineBanner() {
  const offline = useOffline(useNetworkStatus());
  const own = useSyncExternalStore(listen, sayingNow);
  // OFFLINE-BAND-IPHONE-M (203-D58 op 1): the phone's top inset from the one SafeAreaProvider (App.tsx), 0 with none
  // (tests, previews); read before the return below so every render runs the same hooks.
  const insetTop = useContext(SafeAreaInsetsContext)?.top ?? 0;
  if (!offline) return null;
  // Read when the banner shows, which is when the network changes.
  const coach = isCoachLikeRole(readUserCacheSync()?.role);
  // iPhone: the band is laid out from the top of the screen, under the app's opaque top strip (StatusBarBand, as tall
  // as the top inset), so its 9 pt start where the strip ends (C2_offline_ios390_100: the ink from 47 pt).
  const style = Platform.OS === 'android' ? styles.banner : [styles.banner, { paddingTop: insetTop + 9 }];

  return (
    <View style={style} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Ionicons name="cloud-offline-outline" size={12} color={lightTokens.textOnAccent} />
      <Text style={styles.text} maxFontSizeMultiplier={1.3}>{own ?? (coach ? COACH_LINE : CLIENT_LINE)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // C2_offline (FIX-974R1, LS-974R1 B3; measured on C2_offline_ios390_100 and _android360_100): a dark ink band under
  // the status bar, a 12 pt icon 6 pt from the words, the app's Inter Medium 13 on an 18 line, 9 pt above and below,
  // left aligned at the 24 pt gutter. C1-S-10 takes two lines at 390 pt and three at 360 pt, as the frames draw it.
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.ink,
    paddingVertical: 9,
    paddingHorizontal: layout.gutter,
    // Sit below the status bar on Android, by the height React Native reports (never the safe-area inset as well:
    // under edge to edge it is the same height). On iPhone the top inset is added at render (above).
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 0) + 9 : 9,
  },
  text: {
    flex: 1,
    // The warm near-white: 16.32:1 on the ink band.
    color: lightTokens.textOnAccent,
    fontFamily: typography.bodyMd.fontFamily,
    fontSize: 13,
    lineHeight: 18,
  },
});
