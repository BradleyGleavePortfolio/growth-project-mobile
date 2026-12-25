/**
 * SupportInboxScreen.tsx — In-app support inbox powered by Crisp Chat.
 *
 * Accessible from Settings -> Support for both client and coach users.
 *
 * The screen opens the Crisp chat widget using the native `show()` function
 * from `crisp-sdk-react-native`. Because the SDK overlays the chat on top of
 * the current view hierarchy this screen acts as the navigable entry point
 * that initialises the SDK and triggers the overlay.
 *
 * NOTE: This screen requires a development build. The Crisp native SDK is
 * not available in Expo Go. See docs/support-inbox.md for details.
 *
 * The look is Style C's (StyleCYouParts.tsx, C9 C_help); every colour comes from the theme. No emoji.
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { StyleCGroup, StyleCRow, styleCCard } from '../../ui/layout/StyleCYouPage';
import { StyleCAnswer, StyleCButton, StyleCYouScreen, styleCWords as words, useToldEachTime } from '../../ui/layout/StyleCYouParts';
import { Ionicons } from '@expo/vector-icons';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { openSupportChat } from '../../services/support/crisp.service';
// The one support inbox (owner ruling 2026-10-01), also used for access
// requests on the signup screen.
import { SUPPORT_EMAIL } from '../../constants/support';
import { SupportEmailFallback, useSupportEmail } from '../../components/support/SupportEmailFallback';

interface Props {
  navigation: Pick<NavigationProp<ParamListBase>, 'goBack'>;
  /**
   * Opened from the auth stack (nobody signed in). The chat session is reset
   * first unless it is already this device's anonymous one, so a previous
   * user's conversation is never shown (#306 fix round 3, Opus C2).
   */
  preSignIn?: boolean;
}

export default function SupportInboxScreen({ navigation, preSignIn = false }: Props) {
  const sc = useTheme().semanticColors;

  // #306 r4 (Sol A1-R3): every open (on mount and from the button) goes
  // through openSupportChat, which shows the chat only when the session is
  // known to be safe for whoever is looking. If clearing a previous session
  // failed, the chat stays closed and the screen offers a retry.
  const [blocked, setBlocked] = useState(false);
  // #306 r5 (Opus C-306-4, owner 13:34): when live chat is not available in
  // this build (no Crisp website id, or no native module) the screen offers
  // email instead of "should open automatically", and names no chat.
  const [unavailable, setUnavailable] = useState(false);
  // Sol B-324-1: a failed email launch is shown, never swallowed.
  const supportEmail = useToldEachTime(useSupportEmail('Support request'));
  const problemEmail = useToldEachTime(useSupportEmail('Report a problem'));
  const fallback = unavailable ? supportEmail : problemEmail;
  // How often the chat was asked for by hand: what comes of it is brought into sight.
  const [asked, setAsked] = useState(0);
  const open = () => {
    const result = openSupportChat({ preSignIn });
    setBlocked(result === 'blocked');
    setUnavailable(result === 'unavailable');
  };

  useEffect(() => {
    // Open the Crisp chat overlay as soon as the screen mounts.
    // The overlay sits above the current React Native view hierarchy;
    // the user dismisses it via the Crisp UI and returns to this screen.
    // If the native module is unavailable (e.g. running in Expo Go or
    // EXPO_PUBLIC_CRISP_WEBSITE_ID is not set) the fallback UI below stays.
    open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preSignIn]);

  return (
    <StyleCYouScreen navigation={navigation} backLabel="Go back" backTap title="Support">
      {/* Shown while the SDK overlay is loading or as fallback */}
      <StyleCAnswer to={asked || null} style={[styleCCard(sc), styles.card]}>
        <View style={styles.head}>
          <Ionicons name={unavailable ? 'mail-outline' : 'chatbubble-ellipses-outline'} size={26} color={sc.accentText} />
          <Text style={[words.title, styles.fill]}>{unavailable ? 'Support by email' : 'Live Support'}</Text>
        </View>
        {unavailable ? (
          <Text style={words.body} accessibilityRole="alert" testID="support-chat-unavailable">
            Email {SUPPORT_EMAIL} and a person from the support team will reply.
          </Text>
        ) : blocked ? (
          <Text style={words.body} accessibilityRole="alert" testID="support-chat-blocked">
            The support chat could not be opened safely on this device just
            now, so it stayed closed. Tap Try again in a moment.
          </Text>
        ) : (
          <Text style={words.body}>
            Connect with the support team via the chat overlay. The window
            should open automatically. If it did not appear, tap the button
            below.
          </Text>
        )}
        {unavailable ? (
          <StyleCButton
            intent="medium"
            label="Email support"
            onPress={() => {
              void supportEmail.open();
            }}
            testID="support-email"
          />
        ) : (
          <StyleCButton
            intent="medium"
            label={blocked ? 'Try again' : 'Open Support Chat'}
            onPress={() => {
              setAsked((n) => n + 1);
              open();
            }}
            accessibilityLabel={blocked ? 'Try again' : 'Open support chat'}
            accessibilityHint="Opens the Crisp live support chat overlay"
            testID="support-chat-open"
          />
        )}
      </StyleCAnswer>
      {!unavailable ? (
        <StyleCGroup>
          <StyleCRow
            icon="flag-outline"
            label="Report a problem by email"
            haptic="softImpact"
            onPress={() => void problemEmail.open()}
            testID="support-report-problem"
          />
        </StyleCGroup>
      ) : null}
      {fallback.told ? (
        <StyleCAnswer to={fallback.told}>
          <SupportEmailFallback handle={fallback} textStyle={words.body} linkColor={sc.accentText} testID="support-email-fallback" />
        </StyleCAnswer>
      ) : null}

      <Text style={words.small}>
        Support is separate from Roman. A person from the support team
        replies during business hours.
      </Text>
    </StyleCYouScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { padding: 16, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
