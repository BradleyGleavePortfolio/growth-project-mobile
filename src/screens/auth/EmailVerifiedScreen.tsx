/**
 * EmailVerifiedScreen — landing for the sign-up confirmation link.
 *
 * HUNT-01-124 (B-HUNT01-1): the backend asks Supabase to send new members
 * back to `tgp://verified` after they tap Confirm in the email. The app had
 * no route for that URL, so the tap opened the app on whatever screen was
 * last shown (Welcome after a cold start) with no word that the email was
 * confirmed and no next step.
 *
 * Supabase confirms the address before it redirects, so this screen only
 * tells the member what happened and where to go next:
 *   - sign-up screen still open underneath (same phone, app in the
 *     background): Continue returns to it, where "I verified my email"
 *     signs in with the password already typed;
 *   - otherwise: Sign in opens Login.
 * An expired or already-used link (Supabase `error_code=otp_expired`) gets
 * its own copy, Send a new link (FW-ONB-128 B1) and a support route. The linking config strips the session
 * tokens from the URL, so this screen never sees or stores them.
 *
 * SIGNIN-C-M (C7 Style B): confirmed is the full-forest page of B_invite; a link
 * problem is the light page of BJ_invite_expired, its field card above the button.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import type { AuthStackParamList } from '../../navigation/AuthNavigator';
import { PrimaryButton, Screen, TextLink } from '../../ui';
import { ForestPage, StyleBDisc, useFirstDayText } from './FirstDayStyleB';
import ResendVerificationLink from './ResendVerificationLink';

type Props = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'EmailVerified'>;
  route: RouteProp<AuthStackParamList, 'EmailVerified'>;
};

function signupScreenIsUnderneath(navigation: Props['navigation']): boolean {
  const state = navigation.getState?.();
  if (!state || typeof state.index !== 'number') return false;
  return state.routes[state.index - 1]?.name === 'CreateAccount';
}

export default function EmailVerifiedScreen({ navigation, route }: Props) {
  const look = useFirstDayText();
  const linkProblem = route.params?.status === 'link_problem';
  const backToSignup = !linkProblem && signupScreenIsUnderneath(navigation);

  const title = linkProblem ? 'This link has expired or was already used' : 'Email confirmed';
  const body = linkProblem
    ? 'If the email address is already confirmed, sign in to continue. If not, enter it below for a new link.'
    : backToSignup
      ? 'Continue to the sign-up screen and tap I verified my email to finish.'
      : 'Sign in with the email address and password used at sign-up to continue.';

  if (!linkProblem) {
    return (
      <ForestPage
        footer={
          <PrimaryButton
            wrap
            tone="cream"
            haptic={false}
            label={backToSignup ? 'Continue' : 'Sign in'}
            onPress={() => (backToSignup ? navigation.goBack() : navigation.replace('Login'))}
          />
        }
      >
        <View style={styles.confirmed} accessible accessibilityRole="summary">
          <StyleBDisc icon="checkmark" onForest />
          <Text style={look.peakTitle} accessibilityRole="header">
            {title}
          </Text>
          <Text style={look.onForest}>{body}</Text>
        </View>
      </ForestPage>
    );
  }

  return (
    <Screen scrollClearsKeyboard>
      <View style={styles.problem}>
        <View style={styles.words} accessible accessibilityRole="summary">
          <StyleBDisc icon="alert-circle-outline" />
          <Text style={look.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={look.body}>{body}</Text>
        </View>
        <ResendVerificationLink styleB="left" testID="link-problem-resend" />
      </View>
      <PrimaryButton wrap haptic={false} label="Sign in" onPress={() => navigation.replace('Login')} />
      <TextLink label="Contact support" tone="accent" onPress={() => navigation.navigate('SupportInbox')} style={styles.support} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  confirmed: { alignItems: 'center', gap: 16 },
  problem: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24 },
  words: { gap: 12 },
  support: { marginTop: 8 },
});
