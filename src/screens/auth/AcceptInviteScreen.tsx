/**
 * AcceptInviteScreen — Email Pipeline v1.
 *
 * PUBLIC entry point — mounted in the AuthNavigator and reachable via:
 *   tgp://invite/accept/:token
 *   https://app.trygrowthproject.com/invite/accept/:token
 *
 * Flow:
 *   1. POST /invites/accept/:token (no auth header) on mount.
 *   2. Render one of three success paths based on session state +
 *      backend redirect hint:
 *        - signed in → "You're linked to coach X" + Continue
 *        - not signed in, account exists → Login (email prefilled)
 *        - not signed in, new account → CreateAccount (email + token)
 *   3. Render failure UI for `expired` / `already_accepted` / `invalid`.
 *
 * Backend may not return `redirectTo`; the screen falls back to inspecting
 * SecureStore for a session token. CreateAccount accepts an optional
 * `invite_code` param and uses the same attach-on-signup flow as the
 * existing `tgp://join/<code>` deep link.
 *
 * SIGNIN-C-M (C7 Style B): waiting and ready are the full-forest page of B_invite, a refusal is the light page of
 * BJ_invite_expired. A refusal draws an icon, never a coach: the server names none.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { StackActions, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { invitesApi } from '../../api/invites';
import type { AcceptInviteResponse } from '../../types/invites';
import { secureStorage } from '../../services/secureStorage';
import { errorMessage } from '../../types/common';
import { isValidInviteToken } from '../../utils/inviteToken';
import { writePendingInviteCode } from '../../lib/pendingInviteCode';
import { colors as palette, typography } from '../../theme/tokens';
import { nameOrNull } from '../../utils/userName';
import { CoachMark } from '../../components/purchase/PlanActiveMoment';
import { PrimaryButton, Screen, TextLink } from '../../ui';
import { ForestPage, StyleBDisc, useFirstDayText } from './FirstDayStyleB';

type FailureReason = 'expired' | 'already_accepted' | 'invalid' | 'network';

type LocalState =
  | { kind: 'loading' }
  | { kind: 'accepted'; payload: Extract<AcceptInviteResponse, { accepted: true }>; authed: boolean }
  | { kind: 'failed'; reason: FailureReason; retry?: 'waiting' | 'answered' };

/**
 * Map a (possibly server-supplied) status string to a closed failure
 * reason. Unknown strings collapse to `'invalid'` so we never render a
 * raw backend code to the user.
 */
function mapBackendReason(input: unknown): FailureReason {
  if (typeof input !== 'string') return 'invalid';
  const norm = input.trim().toUpperCase();
  if (norm === 'EXPIRED' || norm === 'INVITE_EXPIRED') return 'expired';
  if (norm === 'ALREADY_ACCEPTED' || norm === 'INVITE_ALREADY_ACCEPTED')
    return 'already_accepted';
  if (
    norm === 'INVALID' ||
    norm === 'INVITE_INVALID' ||
    norm === 'INVITE_NOT_FOUND' ||
    norm === 'NOT_FOUND'
  )
    return 'invalid';
  return 'invalid';
}

type AuthParamList = {
  AcceptInvite: { token: string };
  Welcome: undefined;
  Login: { email?: string } | undefined;
  CreateAccount: { invite_code?: string; email?: string } | undefined;
};

export default function AcceptInviteScreen({
  route,
  navigation,
}: {
  route: RouteProp<AuthParamList, 'AcceptInvite'>;
  navigation: NavigationProp<AuthParamList>;
}) {
  const look = useFirstDayText();

  const token = route.params?.token;
  const [state, setState] = useState<LocalState>({ kind: 'loading' });

  const accept = useCallback(async (again = false) => {
    const fail = (reason: FailureReason) => setState({ kind: 'failed', reason, retry: again ? 'answered' : undefined });
    // Fail closed on malformed/missing tokens — no network call.
    if (!token || !isValidInviteToken(token)) {
      fail('invalid');
      return;
    }
    // The green waiting page is for the first look only; Try again keeps its light page and waits on its own link.
    setState(again ? { kind: 'failed', reason: 'network', retry: 'waiting' } : { kind: 'loading' });
    try {
      const res = await invitesApi.acceptInvite(token);
      if (!res.accepted) {
        fail(mapBackendReason(res.reason));
        return;
      }
      const sessionToken = await secureStorage.getItem('supabase_token');
      const authed = Boolean(sessionToken) || res.redirectTo === 'app_open';
      setState({ kind: 'accepted', payload: res, authed });
    } catch (err) {
      // Never render raw exception strings to the user — log details for
      // operators and surface a fixed-copy network failure to the UI.
      console.error('AcceptInviteScreen: accept failed', errorMessage(err));
      fail('network');
    }
  }, [token]);

  useEffect(() => {
    void accept();
  }, [accept]);

  // One press, one request, also for two taps before the page is drawn again.
  const retrying = useRef(false);
  const onRetry = useCallback(async () => {
    if (retrying.current) return;
    retrying.current = true;
    await accept(true);
    retrying.current = false;
  }, [accept]);
  // The page stays where it is over a retry, so a screen reader is told the answer.
  useEffect(() => {
    if (state.kind !== 'failed' || state.retry !== 'answered') return;
    AccessibilityInfo.announceForAccessibility(`${failureTitle(state.reason)}. ${failureBody(state.reason)}`);
  }, [state]);

  const onContinue = useCallback(async () => {
    if (state.kind !== 'accepted') return;
    // Keep the validated invite for after sign-in: Home's PendingInviteBanner
    // shows it with the coach-sharing notice and attaches only on an explicit
    // tap (the server refuses to re-parent an already-coached client).
    if (token) await writePendingInviteCode(token);
    if (state.authed) {
      // Signed in — bounce to the root nav. RootNavigator detects the
      // auth state and renders the matching tabs; we just dismiss this
      // screen so the user lands on whatever role-based home is mounted.
      navigation.navigate('Welcome');
      return;
    }
    navigation.navigate('Login', { email: state.payload.email });
  }, [state, navigation, token]);

  const onCreateAccount = useCallback(() => {
    if (state.kind !== 'accepted') return;
    navigation.navigate('CreateAccount', {
      invite_code: token,
      email: state.payload.email,
    });
  }, [state, navigation, token]);

  // Back to the Welcome already beneath a link opened in a running app (never a second copy).
  const onBackToWelcome = useCallback(() => {
    navigation.dispatch(StackActions.popTo('Welcome'));
  }, [navigation]);

  if (state.kind === 'loading') {
    return (
      <ForestPage testID="accept-loading">
        <StyleBDisc busy onForest />
        <Text style={look.onForest}>Checking your invite…</Text>
      </ForestPage>
    );
  }

  if (state.kind === 'failed') {
    return (
      <Screen
        centerContent
        contentStyle={styles.failed}
        testID={`accept-failed-${state.reason}`}
        footer={
          <>
            <PrimaryButton wrap haptic={false} label={failureCta(state.reason)} onPress={onBackToWelcome} testID="accept-failed-cta" />
            {state.reason === 'network' && (
              <TextLink label="Try again" tone="accent" loading={state.retry === 'waiting'} onPress={() => void onRetry()} testID="accept-retry" />
            )}
          </>
        }
      >
        <StyleBDisc
          icon={
            state.reason === 'expired'
              ? 'time-outline'
              : state.reason === 'already_accepted'
                ? 'checkmark-done-outline'
                : 'alert-circle-outline'
          }
        />
        <Text style={look.title} accessibilityRole="header">{failureTitle(state.reason)}</Text>
        <Text style={look.body}>{failureBody(state.reason)}</Text>
      </Screen>
    );
  }

  const { payload, authed } = state;
  const coach = nameOrNull(payload.coachName);
  return (
    <ForestPage
      testID="accept-success"
      footer={
        authed ? (
          <PrimaryButton wrap tone="cream" haptic={false} label="Continue to app" onPress={() => void onContinue()} testID="accept-success-continue" />
        ) : (
          <>
            <PrimaryButton wrap tone="cream" haptic={false} label="Sign in" onPress={() => void onContinue()} testID="accept-success-login" />
            <TextLink label="Create account" tone="onForest" onPress={onCreateAccount} testID="accept-success-signup" />
          </>
        )
      }
    >
      <CoachMark name={coach} size={76} ring={2} ringColor={palette.romanAccent} />
      <Text style={look.onForestEyebrow}>Coach invite</Text>
      <Text style={look.peakTitle} accessibilityRole="header">Invite ready</Text>
      {coach ? <Text style={[look.onForest, styles.coachName]}>{payload.coachName}</Text> : null}
      <Text style={look.onForest}>
        This invite is ready to use.
      </Text>
      {authed ? null : (
        <Text style={look.onForestMuted}>
          Sign in or create an account to finish setup.
        </Text>
      )}
    </ForestPage>
  );
}

function failureTitle(
  reason: 'expired' | 'already_accepted' | 'invalid' | 'network',
): string {
  switch (reason) {
    case 'expired':
      return 'Invite expired';
    case 'already_accepted':
      return 'Already accepted';
    case 'invalid':
      return 'Invalid invite';
    case 'network':
      return "Can't reach server";
  }
}

function failureBody(
  reason: 'expired' | 'already_accepted' | 'invalid' | 'network',
): string {
  switch (reason) {
    case 'expired':
      return 'Ask your coach to send you a new invite link.';
    case 'already_accepted':
      return 'This invite has already been used. Sign in to continue.';
    case 'invalid':
      return 'This invite link is not valid. Please contact your coach.';
    case 'network':
      return 'Check your connection and try again.';
  }
}

function failureCta(
  _reason: 'expired' | 'already_accepted' | 'invalid' | 'network',
): string {
  return 'Back to welcome';
}

const styles = StyleSheet.create({
  failed: { gap: 12, paddingTop: 24 },
  coachName: { ...typography.h2 },
});

// Exported for tests
export const __test = { failureTitle, failureBody, failureCta };
