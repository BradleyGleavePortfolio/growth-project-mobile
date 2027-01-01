/**
 * PushPermissionCard — the deferred push-permission ask (rule 28).
 *
 * Sign-in no longer triggers the OS prompt (App.tsx registers the token only
 * when permission is already granted). Instead, once onboarding is done and
 * the client is on Home, this card explains the value ("hear from your coach")
 * and only a tap on "Turn on" shows the OS prompt. It renders only when the OS
 * can still ask (status undetermined) and the user has not dismissed it.
 * Dismissal is stored per user (R15) in prefsStorage.
 *
 * C-S-PUSH-3: the coach app mounts the same card (audience="coach") on its
 * landing screen (Clients, or Overview with coachTabsV2: navigation/coachLanding.ts),
 * so a fresh coach install also gets the ask
 * and registers its token through the same path. Same per-user key, so it
 * shows once per account.
 *
 * MSG-TIME-M: for a client with a coach the rings Home shows it first on the page, from the first open after the sign-up: the coach's
 * first message may go out minutes later, when the app is closed already.
 */
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Notifications from 'expo-notifications';
import { sendPushAddress } from '../../services/pushAddress';
import { prefsStorage } from '../../storage/mmkv';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, typography } from '../../theme/tokens';
import { QuietOverline, QuietSection, quietActions } from '../../ui/sections/QuietSection';
import { storyDue, useTourStore } from '../../tour/tourStore';
import { useNoticeSlot } from './HomeNoticeSlot';
import { CARD_A, SEMI, styleA } from '../../screens/coach/home-v11/HomeParts';

export const pushPrimerDismissedKey = (userId: string) => `push_primer_dismissed:${userId}`;

export type PushPermissionAudience = 'client' | 'coach';

const BODY_COPY: Record<PushPermissionAudience, string> = {
  client: 'Turn on notifications so you see it when your coach writes.',
  // HUNT-05-124 B-H05-1: name only alerts the server sends to coaches today
  // (client messages and bookings); there is no new-client alert yet.
  coach: 'Turn on notifications so you see client messages and bookings as they arrive.',
};

export default function PushPermissionCard({
  audience = 'client',
  presentation = 'card',
  onShown,
  onDue,
  style,
}: {
  audience?: PushPermissionAudience;
  /** 'section' = Home's hairline look (DES-K2-128); 'home' = the coach Home's Style A white card (HOME3 A); others keep the card. */
  presentation?: 'card' | 'section' | 'home';
  /** Hears whether the card is on the page. */
  onShown?: (shown: boolean) => void;
  /** Hears whether the ask is still open: true as well while the phone has not said yet, and while Roman's three pages go first. */
  onDue?: (due: boolean) => void;
  /** 'home': the room around the card. */
  style?: StyleProp<ViewStyle>;
} = {}) {
  const { semanticColors: sc, colorScheme } = useTheme();
  const user = useCurrentUser();
  const userId = user?.id ?? null;
  const [visible, setVisible] = useState<boolean | null>(Platform.OS === 'web' ? false : null); // null: not known yet
  const [busy, setBusy] = useState(false);
  // TOUR-STORIES-M: not while Roman's three pages are due, nor while a client's account has not said so yet: it would come and
  // go. Of a coach the store knows nobody. The check runs again after them.
  const tourBusy = useTourStore((s) => storyDue(s) || (!!s.userId && !s.known));

  useEffect(() => {
    let mounted = true;
    if (!userId || Platform.OS === 'web') return undefined;
    (async () => {
      try {
        const dismissed = await prefsStorage.getStringAsync(pushPrimerDismissedKey(userId));
        if (dismissed) {
          if (mounted) setVisible(false);
          return;
        }
        const perm = await Notifications.getPermissionsAsync();
        // Not by 'undetermined': a Samsung (Android 13 and later) that was never asked says 'denied' and that it can be asked.
        if (mounted) setVisible(perm.status !== 'granted' && perm.canAskAgain !== false);
      } catch {
        if (mounted) setVisible(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [userId, tourBusy]);

  const shown = useNoticeSlot('push', visible === true && !!userId && !tourBusy); // one notice at a time on the rings Home
  useEffect(() => onShown?.(shown), [onShown, shown]);
  useEffect(() => onDue?.(visible !== false), [onDue, visible]);
  if (!shown || !userId) return null;

  const dismiss = async () => {
    setVisible(false);
    await prefsStorage.set(pushPrimerDismissedKey(userId), 'true').catch(() => undefined);
  };

  const enable = async () => {
    setBusy(true);
    try {
      await sendPushAddress({ requestPermission: true });
    } catch {
      // The card closes either way so we never nag; the address goes out again on the next open (pushAddress).
    } finally {
      setBusy(false);
      await dismiss();
    }
  };

  const body = audience === 'client' && !user?.coach_id
    ? 'Turn on notifications for reminders you set in the app.'
    : BODY_COPY[audience];

  if (presentation === 'home') {
    // HOME3 A: the ask in the Home's white card, a filled Turn on and a Not now link (a.py `setup()`, `.btn`, `.lnk`).
    const light = colorScheme !== 'dark';
    return (
      <View style={[styles.home, light ? null : { backgroundColor: sc.bgSurface, borderColor: sc.border }, style]} testID="push-permission-card">
        <Text style={[styles.homeBody, { color: light ? styleA.ink : sc.textPrimary }]}>{body}</Text>
        <View style={styles.homeActions}>
          <Pressable
            onPress={enable}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Turn on notifications"
            accessibilityState={{ disabled: busy, busy }}
            testID="push-permission-enable"
            style={({ pressed }) => [styles.homeTurnOn, { backgroundColor: sc.accent, opacity: busy || pressed ? 0.6 : 1 }]}
          >
            <Text style={[styles.homeTurnOnText, { color: light ? styleA.figure : sc.textOnAccent }]}>Turn on</Text>
          </Pressable>
          <Pressable
            onPress={dismiss}
            accessibilityRole="button"
            accessibilityLabel="Not now"
            testID="push-permission-dismiss"
            style={({ pressed }) => [styles.homeNotNow, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[styles.homeNotNowText, { color: sc.accentText }]}>Not now</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (presentation === 'section') {
    return (
      <QuietSection testID="push-permission-card">
        <QuietOverline>STAY IN TOUCH</QuietOverline>
        <Text style={{ ...typography.body, color: sc.textPrimary }}>{body}</Text>
        <View style={quietActions.row}>
          <Pressable
            onPress={enable}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Turn on notifications"
            accessibilityState={{ disabled: busy, busy }}
            testID="push-permission-enable"
            style={({ pressed }) => [quietActions.action, { opacity: busy || pressed ? 0.6 : 1 }]}
          >
            <Text style={[quietActions.label, { color: sc.accentText }]}>Turn on</Text>
          </Pressable>
          <Pressable
            onPress={dismiss}
            accessibilityRole="button"
            accessibilityLabel="Not now"
            testID="push-permission-dismiss"
            style={({ pressed }) => [quietActions.action, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[quietActions.label, { color: sc.textMuted }]}>Not now</Text>
          </Pressable>
        </View>
      </QuietSection>
    );
  }

  return (
    <View
      style={[styles.card, { borderColor: sc.border, backgroundColor: sc.bgSurface }]}
      testID="push-permission-card"
    >
      <Text style={{ ...typography.eyebrow, color: sc.textMuted, marginBottom: 6 }}>STAY IN TOUCH</Text>
      <Text style={{ ...typography.body, color: sc.textPrimary }}>{body}</Text>
      <View style={styles.actions}>
        <Pressable
          onPress={enable}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Turn on notifications"
          testID="push-permission-enable"
          style={[styles.primary, { backgroundColor: sc.textPrimary, opacity: busy ? 0.6 : 1 }]}
        >
          <Text style={{ ...typography.bodySmall, color: sc.bgPrimary }}>Turn on</Text>
        </Pressable>
        <Pressable
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel="Not now"
          testID="push-permission-dismiss"
          style={styles.secondary}
        >
          <Text style={{ ...typography.bodySmall, color: sc.textMuted }}>Not now</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 0.5, paddingHorizontal: 20, paddingVertical: 18, marginBottom: 24 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  primary: { paddingHorizontal: 18, minHeight: 44, justifyContent: 'center' },
  secondary: { paddingHorizontal: 18, minHeight: 44, justifyContent: 'center' },
  home: { ...CARD_A, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 12 },
  homeBody: { fontFamily: 'Inter_400Regular', fontSize: 14.5, lineHeight: 19 },
  homeActions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  homeTurnOn: { minHeight: 48, minWidth: 110, borderRadius: radius.button, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  homeTurnOnText: { fontFamily: SEMI, fontSize: 15, lineHeight: 20 },
  homeNotNow: { minHeight: 44, justifyContent: 'center' },
  homeNotNowText: { fontFamily: SEMI, fontSize: 14, lineHeight: 18 },
});
