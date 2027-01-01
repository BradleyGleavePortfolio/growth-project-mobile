import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import {
  AccessibilityInfo,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
  ScrollView,
  Alert,
  Pressable,
  // TouchableOpacity retained for auth buttons — safe pattern
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Shadow } from '../../theme';
import { layout, lightTokens, radius, typography as Typography, type SemanticTokens } from '../../theme/tokens';
import { Headline, Overline, PrimaryButton, Screen, ScreenTopBar, TextLink } from '../../ui';
import { HapticService } from '../../ui/haptics/haptics.service';
import { authStyleB, FieldCard, GoogleMark, OrLine, RoundBack, styleBFieldStyles } from './AuthStyleB';
import { authApi } from '../../services/api';
import { secureStorage } from '../../services/secureStorage';
import { afterSecondStep, isSecondStepLeft } from '../../services/secondStep/ask';
import { authEvents } from '../../utils/authEvents';
import { track, identify } from '../../lib/analytics';
import { AnalyticsEvents } from '../../analytics/events';
import { describeSignInFailure, reportAuthFailure, type AuthFailure } from '../../utils/authFailure';
import { isEmailShape, SIGNUP_INVALID_EMAIL_MESSAGE } from '../../utils/authErrorMessage';
import ResendVerificationLink from './ResendVerificationLink';
import { useAnswerInSight } from './useAnswerInSight';
import { useTheme } from '../../theme/ThemeProvider';
import type { NavigationProp, ParamListBase, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../navigation/AuthNavigator';
import AppleSignInButton from '../../components/AppleSignInButton';
import { signInWithApple } from '../../utils/appleAuth';
// Static import (was a dynamic `import()`): Metro bundles the module either
// way, and a static import lets the Google path be exercised in Jest.
import {
  cancelGoogleSignup,
  completeGoogleSignup,
  signInWithGoogle,
  type GoogleAuthResult,
} from '../../utils/googleAuth';
import RoleChoice from '../../components/auth/RoleChoice';
import { Checkbox } from '../consultation/components';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { COACH_SIGNUP_AGREEMENT_LABEL } from './CreateAccountScreen';
import {
  COACH_SIGNUP_UNAVAILABLE,
  COACH_SIGNUP_UNAVAILABLE_MESSAGE,
  COACH_SIGNUP_UNCONFIRMED,
  COACH_SIGNUP_UNCONFIRMED_MESSAGE,
  isServerCoach,
  type IntendedRole,
} from '../../lib/intendedRole';
import { setUserCache } from '../../lib/userCache';
import { openPrivacyPolicyPage, openTermsOfService } from '../../lib/legalLinks';
import { purgePersistedQueryCacheForAllUsers } from '../../services/queryClient';
import { getLastKnownSignupPolicy, loadSignupPolicy } from '../../lib/signupPolicy';
import { restoreOnboardingDoneAtSignIn } from '../../lib/profileOnboarding';
import {
  clearSignupRoleNotice,
  setSignupRoleNotice,
  signupRoleNoticeMessage,
} from '../../lib/signupRoleNotice';
import {
  mayHaveUnconfirmedCoachSignup,
  reconcileCoachAttempt,
  rememberUnconfirmedCoachSignup,
  resolveUnconfirmedCoachSignup,
  type CoachSignupMethod,
} from '../../lib/coachSignupAttempt';
import {
  clearCoachRecoveryGate,
  clearRoleSelectionPending,
  isCoachLikeRole,
  isRoleSelectionPendingFor,
  markRoleSelectionPending,
  readCoachRecoveryGate,
  settleRoleSelectionGateForSignIn,
  userIdOf,
  writeCoachRecoveryGate,
} from '../../lib/roleSelectionGate';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';

// #306 r4 (Sol B2-R3): a sign-in that recovered the account of an earlier,
// unconfirmed coach signup, and the server says it is not a coach. The
// notice is shown here and must be acknowledged before the client flow.
// #306 r5 (Sol B-306-2 / Opus B-306-1): `priorPending` is whether this
// account genuinely needed role selection before the notice, captured once
// (lib/roleSelectionGate), never re-read from the gate this flow set.
interface CoachAttemptRecovery {
  method: CoachSignupMethod;
  identity?: string;
  subject?: string;
  userId: string | null;
  priorPending: boolean;
  proceed: () => Promise<void>;
}

const WRONG_PASSWORD = 'Invalid email or password';
const WRONG_PASSWORD_HINT = 'Check the email and password, or reset your password.';

interface Props {
  navigation: NativeStackNavigationProp<AuthStackParamList>;
  route?: RouteProp<AuthStackParamList, 'Login'>;
}

/**
 * Conservative sanitiser for an inbound prefilled email. Strips
 * whitespace and any non-printable characters, then caps at the
 * RFC 5321 limit so a crafted deep link can't paste a 10kB blob
 * into the email field.
 */
function sanitisePrefillEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let out = '';
  for (let i = 0; i < raw.length && out.length < 254; i++) {
    const c = raw.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) continue;
    if (c === 0x20) continue;
    out += raw[i];
  }
  return out.trim();
}

export default function LoginScreen({ navigation, route }: Props) {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const { semanticColors: colors = lightTokens } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [email, setEmail] = useState<string>(() =>
    sanitisePrefillEmail(route?.params?.email),
  );
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [error, setError] = useState('');
  // #306 r5 (owner 13:34): Contact support next to an unknown failure.
  const [errorSupport, setErrorSupport] = useState(false);
  // FW-ONB-128 B1: an unconfirmed email-and-password sign-in offers Send a
  // new link (never Apple / Google: no link was sent for those).
  const [errorUnconfirmed, setErrorUnconfirmed] = useState(false);
  // C7 Style B: the failure on screen (its kind picks the wrong-password hint),
  // Apple shown on this device (the "or" needs a provider above it), Show password.
  const [shownFailure, setShownFailure] = useState<AuthFailure | null>(null);
  const [appleShown, setAppleShown] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // The wrong-password lines show only while that failure is the one on screen.
  const invalid = !!error && shownFailure?.kind === 'invalid_credentials' && shownFailure.message === error;
  const pageRef = useRef<ScrollView>(null);
  const answer = useAnswerInSight(pageRef, invalid ? `${WRONG_PASSWORD}. ${WRONG_PASSWORD_HINT}` : error);
  const showFailure = (failure: AuthFailure, emailSignIn = false) => {
    if (authStyleB()) {
      setShownFailure(failure);
      void HapticService.error();
    }
    setError(failure.message);
    setErrorSupport(failure.support);
    setErrorUnconfirmed(emailSignIn && failure.kind === 'email_unconfirmed');
  };
  // B3: Google only when the shared signup policy advertises it (hidden
  // while unknown), same reader as CreateAccount.
  const [googleEnabled, setGoogleEnabled] = useState(
    () => getLastKnownSignupPolicy()?.googleEnabled === true,
  );
  // C13: while the server offers a role choice at account creation, the
  // first Sign in with Apple / Google for a provider account CREATES the
  // account (as a client) and fixes its role for good. The role question
  // must therefore be answered before that round-trip, and this screen has
  // not asked it. So, when `roleChoice` is on, the provider buttons first
  // ask whether an account already exists: new people go to CreateAccount
  // (role step first), returning people continue. `null` = policy unknown.
  const [roleChoiceEnabled, setRoleChoiceEnabled] = useState<boolean | null>(
    () => getLastKnownSignupPolicy()?.roleChoice ?? null,
  );
  const [pendingProvider, setPendingProvider] = useState<'apple' | 'google' | null>(null);
  // GOOGLE-SIGNIN-DIRECT-M (#ALM-E109, #203-E164): with the server's account
  // check (provider_account_check), Continue with Google opens Google's chooser
  // at once, and a Google account with no TGP account picks coach or client
  // on this screen before it is made. Leaving that step drops the session.
  const [accountCheck, setAccountCheck] = useState(
    () => getLastKnownSignupPolicy()?.providerAccountCheck === true,
  );
  const [googleRoleStep, setGoogleRoleStep] = useState(false);
  const [googleRole, setGoogleRole] = useState<IntendedRole | null>(null);
  // FIX-1084-1 (LO and LS B1): the coach's required PERM-W4 box, as on Create account. It is unticked when the role
  // step opens and kept across picks (CreateAccount keeps it across its role changes); a coach is made only once it
  // is ticked, and a press on the waiting Continue brings the box into view and moves screen-reader focus to it.
  const [googleCoachTermsAgreed, setGoogleCoachTermsAgreed] = useState(false);
  const googleCoachTermsMissing = googleRole === 'coach' && !googleCoachTermsAgreed;
  const googleRoleScrollRef = useRef<ScrollView>(null);
  const googleCoachTermsRef = useRef<View>(null);
  const googleCoachTermsY = useRef(0);
  const reduceMotion = useReducedMotion();
  const showGoogleCoachTerms = useCallback(() => {
    googleRoleScrollRef.current?.scrollTo({ y: Math.max(0, googleCoachTermsY.current - Spacing.lg), animated: !reduceMotion });
    // RNWeb has no native focus event; the web preview shows the scroll only.
    if (typeof AccessibilityInfo.sendAccessibilityEvent === 'function' && googleCoachTermsRef.current) {
      AccessibilityInfo.sendAccessibilityEvent(googleCoachTermsRef.current, 'focus');
    }
  }, [reduceMotion]);
  const googleRoleStepOpen = useRef(false);
  useEffect(() => () => {
    if (googleRoleStepOpen.current) void cancelGoogleSignup();
  }, []);
  const [recovery, setRecovery] = useState<CoachAttemptRecovery | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  // Shared outcome reconciliation (lib/coachSignupAttempt), the same rule as
  // CreateAccount: when this sign-in matches an unconfirmed coach attempt and
  // the server answered with a non-coach account, hold the client flow and
  // show the "coach sign-up was not applied" notice first. The notice is
  // persisted and `needs_role_selection` is set while it is shown, so a cold
  // start before it is acknowledged does not enter the client app. Anything
  // else proceeds exactly as before.
  const continueAfterCoachAttemptCheck = async (
    method: CoachSignupMethod,
    user: { role?: unknown; email?: unknown } | null | undefined,
    opts: { emailHint?: string; isNewUser?: boolean; providerSubject?: string },
    proceed: () => Promise<void>,
  ) => {
    const userId = userIdOf(user as { id?: unknown } | null | undefined);
    // #306 r5: a recovery notice that was shown to this account and never
    // acknowledged (app closed, back gesture) is shown again on its next
    // sign-in, even after the attempt marker has expired.
    const gate = await readCoachRecoveryGate();
    const gateForThisAccount = !!gate && !!userId && gate.userId === userId;
    let notice = await reconcileCoachAttempt(method, user, opts);
    if (
      !notice &&
      gateForThisAccount &&
      typeof user?.role === 'string' &&
      !isCoachLikeRole(user.role) &&
      opts.isNewUser !== true
    ) {
      notice = 'coach_retry_not_applied';
    }
    if (!notice) {
      // A server coach now (for example support set up coach access): the
      // earlier notice no longer applies.
      if (gateForThisAccount) await clearCoachRecoveryGate();
      await proceed();
      return;
    }
    const identity =
      typeof user?.email === 'string' && user.email ? user.email : opts.emailHint || undefined;
    const subject = opts.providerSubject || (gateForThisAccount && gate ? gate.subject : undefined);
    const priorPending = gateForThisAccount && gate ? gate.priorPending : await isRoleSelectionPendingFor(userId);
    await setSignupRoleNotice(notice);
    if (userId) {
      await writeCoachRecoveryGate({
        userId,
        method,
        identity,
        ...(subject ? { subject } : {}),
        priorPending,
        at: Date.now(),
      });
      // Hold the auth stack on a cold start until the notice is acknowledged.
      await markRoleSelectionPending(userId).catch(() => undefined);
    }
    setRecovery({ method, identity, ...(subject ? { subject } : {}), userId, priorPending, proceed });
  };

  const acknowledgeRecovery = async () => {
    if (!recovery || recoveryBusy) return;
    setRecoveryBusy(true);
    try {
      // Release only what the recovery added: the gate goes back to this
      // account's own requirement, which `proceed` then honours.
      if (recovery.priorPending) await markRoleSelectionPending(recovery.userId);
      else await clearRoleSelectionPending();
      await clearCoachRecoveryGate();
      await clearSignupRoleNotice();
      await resolveUnconfirmedCoachSignup(recovery.method, { email: recovery.identity, subject: recovery.subject });
      const { proceed } = recovery;
      setRecovery(null);
      await proceed();
    } catch (err) {
      showFailure(describeSignInFailure(err));
    } finally {
      setRecoveryBusy(false);
    }
  };

  // #306 r5 (Sol B-306-2 / Opus B-306-1): an existing account that signed in
  // goes to RoleSelection when its own signup never finished that step (a
  // bare emit would leave RootNavigator on the auth stack, the strand both
  // audits reproduced). A coach-like account, or a gate left by another
  // account, is released first.
  const enterAppOrFinishRoleSelection = async (user: { id?: unknown; role?: unknown } | null | undefined) => {
    const next = await settleRoleSelectionGateForSignIn(user);
    if (next === 'role-selection') navigation.replace('RoleSelection');
    else authEvents.emit();
  };
  useEffect(() => {
    let mounted = true;
    void loadSignupPolicy(() => authApi.getSignupPolicy()).then(({ policy }) => {
      if (!mounted) return;
      setGoogleEnabled(policy.googleEnabled);
      setRoleChoiceEnabled(policy.roleChoice);
      setAccountCheck(policy.providerAccountCheck === true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // True when the provider round-trip must wait for the "already have an
  // account" confirmation. The policy being unknown counts as "ask", because
  // proceeding could create an account whose role was never chosen.
  const mustConfirmExistingAccount = (confirmed: boolean) =>
    !confirmed && roleChoiceEnabled !== false;

  // The provider account had no user row, so the backend created a client
  // account without a role question. Say so; never continue silently.
  const noteNewAccountFromSignIn = async () => {
    await setSignupRoleNotice('new_account_from_sign_in');
  };

  const handleLogin = async () => {
    answer.asked();
    // Surrounding spaces (keyboard autocomplete) are never part of the
    // address; case is left as typed (legacy rows may be mixed case).
    const typedEmail = email.trim();
    const missing = !typedEmail || !password;
    if (missing || !isEmailShape(typedEmail)) {
      setError(missing ? 'Please enter email and password' : SIGNUP_INVALID_EMAIL_MESSAGE);
      setErrorSupport(false);
      setErrorUnconfirmed(false);
      return;
    }

    setLoading(true);
    setError('');
    setErrorSupport(false);

    try {
      const response = await authApi.login({ email: typedEmail, password });
      // TWO-STEP-M: the six digits first, where this account asks for them; nothing is stored before.
      const { access_token, refresh_token, user } = await afterSecondStep(response.data);

      // Store JWT tokens in SecureStore (not AsyncStorage) for all subsequent API calls.
      // Security: SecureStore uses iOS Keychain / Android Keystore so tokens aren't
      // readable from the plain app sandbox.
      await secureStorage.setItem('supabase_token', access_token);
      if (refresh_token) await secureStorage.setItem('supabase_refresh_token', refresh_token);
      await setUserCache(user);
      // P1-1 (PR #192): the asyncStoragePersister key is resolved once at
      // module load (boot-time user id). Purge ALL persisted cache blobs here
      // so any orphan blob written under a stale key by a prior session is
      // removed before the first persistence pass writes new data for this user.
      await purgePersistedQueryCacheForAllUsers();

      // Restore setup done (the profile, this phone's mark or one GET /auth/me) so a returning client is not
      // asked again (PROFILE-CACHE-M, lib/profileOnboarding).
      await restoreOnboardingDoneAtSignIn(user);

      // Psych Report #4: Analytics — identify + signed_in event
      identify(user.id, { role: user.role });
      track(AnalyticsEvents.LOGIN_COMPLETED, { method: 'email' });

      // Fire auth event — RootNavigator will re-check AsyncStorage and navigate
      // (after the coach-attempt notice, when one applies).
      await continueAfterCoachAttemptCheck('email', user, { emailHint: typedEmail }, async () => {
        await enterAppOrFinishRoleSelection(user);
      });
    } catch (err) {
      if (isSecondStepLeft(err)) return;
      // Status and backend message decide the copy; an unknown failure gets
      // a reference and Contact support (utils/authFailure).
      showFailure(describeSignInFailure(err), true);
    } finally {
      setLoading(false);
    }
  };

  // GOOGLE-SIGNIN-DIRECT-M: `pickedRole` is the Login role step's Continue,
  // which makes the account (completeGoogleSignup) on the session kept by the
  // check. Without the check (an old server, an unknown policy) the card and
  // the no-argument call stay as they were.
  const handleGoogleLogin = async (confirmed = false, pickedRole?: IntendedRole) => {
    // PERM-W4: as CreateAccount's handleGoogleSignup, no coach is made while the box is unticked.
    if (pickedRole === 'coach' && !googleCoachTermsAgreed) return;
    const checkAccount = !confirmed && accountCheck && roleChoiceEnabled === true;
    if (!checkAccount && mustConfirmExistingAccount(confirmed)) {
      setError('');
      setPendingProvider('google');
      return;
    }
    setPendingProvider(null);
    answer.asked();
    setGoogleLoading(true);
    setError('');
    setErrorSupport(false);
    try {
      if (pickedRole) googleRoleStepOpen.current = false;
      const result = pickedRole
        ? await completeGoogleSignup(pickedRole)
        : checkAccount
          ? await signInWithGoogle({ checkAccount: true })
          : await signInWithGoogle();
      setGoogleRoleStep(false);

      if (result.needs_role) {
        // No account yet: the role step first; nothing is made before Continue.
        googleRoleStepOpen.current = true;
        setGoogleRole(null);
        setGoogleCoachTermsAgreed(false);
        setGoogleRoleStep(true);
        return;
      }
      if (!result.success && (await showGoogleCoachOutcome(result))) return;
      if (!result.success) {
        // Cancellation stays silent.
        const failure = describeSignInFailure(result.error_detail ?? result.error, { provider: 'google' });
        if (!failure.cancelled) {
          showFailure(failure);
          answer.heard();
          Alert.alert('Sign in with Google', failure.message);
        }
        return;
      }

      const proceedGoogle = async () => {
        if (pickedRole && result.is_new_user) {
          await landNewGoogleAccount(result.user, pickedRole);
          return;
        }
        if (result.is_new_user || !result.user?.role) {
          await markRoleSelectionPending(userIdOf(result.user));
          // Same predicate as the confirm panel (unknown policy counts), and
          // only for a server answer (`server_confirmed: false` is no longer
          // produced since r7; it is kept as a defensive check).
          if (result.is_new_user && result.server_confirmed !== false && roleChoiceEnabled !== false) {
            await noteNewAccountFromSignIn();
            navigation.replace('RoleSelection', { signupNotice: 'new_account_from_sign_in' });
          } else {
            navigation.replace('RoleSelection');
          }
        } else {
          // P1-1 (PR #192 INF-1): purge any orphan persisted cache blobs before
          // this user's first persistence pass, matching the email sign-in path.
          if (result.user) await setUserCache(result.user);
          await purgePersistedQueryCacheForAllUsers();
          // PROFILE-CACHE-M: the Google answer may carry no profile; restore setup done as the email path does.
          await restoreOnboardingDoneAtSignIn(result.user);
          // Psych Report #4: Analytics
          if (result.user?.id) identify(result.user.id, { role: result.user.role });
          track(AnalyticsEvents.LOGIN_COMPLETED, { method: 'google' });
          await enterAppOrFinishRoleSelection(result.user);
        }
      };
      // #306 r7 (Sol B-306-5): every Google success is a server answer now
      // (a backend failure comes back as `success:false` with its detail and
      // is mapped and reported above), so it always reconciles.
      await continueAfterCoachAttemptCheck(
        'google',
        result.user,
        { isNewUser: result.is_new_user, providerSubject: result.provider_subject },
        proceedGoogle,
      );
    } catch (err) {
      setGoogleRoleStep(false);
      const failure = describeSignInFailure(err, { provider: 'google' });
      if (!failure.cancelled) showFailure(failure);
    } finally {
      setGoogleLoading(false);
    }
  };

  // GOOGLE-SIGNIN-DIRECT-M: a coach pick the server refused or could not
  // confirm, said as CreateAccount says it (lib/intendedRole's words).
  const showGoogleCoachOutcome = async (result: GoogleAuthResult): Promise<boolean> => {
    const identity = { email: result.provider_email, subject: result.provider_subject };
    if (result.error_code === COACH_SIGNUP_UNAVAILABLE) {
      const unsure = await mayHaveUnconfirmedCoachSignup('google', identity);
      setError(unsure ? COACH_SIGNUP_UNCONFIRMED_MESSAGE : COACH_SIGNUP_UNAVAILABLE_MESSAGE);
      return true;
    }
    if (result.error_code !== COACH_SIGNUP_UNCONFIRMED) return false;
    await rememberUnconfirmedCoachSignup('google', identity);
    const ref = reportAuthFailure(result.error_detail ?? result.error, 'sign_up', 'google', 'unconfirmed');
    setError(`${COACH_SIGNUP_UNCONFIRMED_MESSAGE} If you contact support, quote reference ${ref.short}.`);
    setErrorSupport(true);
    return true;
  };

  // GOOGLE-SIGNIN-DIRECT-M: where a Google account made after the role step
  // lands, as CreateAccount's routeAfterAuth: a server coach enters the app;
  // anyone else goes to RoleSelection (a coach pick the server did not apply
  // says so). No new_account_from_sign_in notice: the role was asked.
  const landNewGoogleAccount = async (user: GoogleAuthResult['user'], role: IntendedRole) => {
    if (isServerCoach(user)) {
      if (user) await setUserCache(user);
      await purgePersistedQueryCacheForAllUsers();
      await clearRoleSelectionPending();
      await clearSignupRoleNotice();
      authEvents.emit();
      return;
    }
    await markRoleSelectionPending(userIdOf(user));
    if (role === 'coach') {
      await setSignupRoleNotice('coach_request_not_applied');
      navigation.replace('RoleSelection', { signupNotice: 'coach_request_not_applied' });
    } else {
      await clearSignupRoleNotice();
      navigation.replace('RoleSelection');
    }
  };

  // Back on the role step: nothing was made; the kept Google session is dropped.
  const leaveGoogleRoleStep = () => {
    if (googleLoading) return;
    googleRoleStepOpen.current = false;
    setGoogleRoleStep(false);
    setGoogleRole(null);
    void cancelGoogleSignup();
  };

  const handleAppleLogin = async (confirmed = false) => {
    if (mustConfirmExistingAccount(confirmed)) {
      setError('');
      setPendingProvider('apple');
      return;
    }
    setPendingProvider(null);
    answer.asked();
    setAppleLoading(true);
    setError('');
    setErrorSupport(false);
    try {
      const result = await signInWithApple();

      if (!result.success) {
        if (result.cancelled) return;
        const failure = describeSignInFailure(result.error_detail ?? result.error, { provider: 'apple' });
        if (!failure.cancelled) {
          showFailure(failure);
          answer.heard();
          Alert.alert('Sign in with Apple', failure.message);
        }
        return;
      }

      const proceedApple = async () => {
        if (result.is_new_user || !result.user?.role) {
          await markRoleSelectionPending(userIdOf(result.user));
          // Same predicate as the confirm panel: an unknown policy counts.
          if (result.is_new_user && roleChoiceEnabled !== false) {
            await noteNewAccountFromSignIn();
            navigation.replace('RoleSelection', { signupNotice: 'new_account_from_sign_in' });
          } else {
            navigation.replace('RoleSelection');
          }
        } else {
          // P1-1 (PR #192 INF-1): purge any orphan persisted cache blobs before
          // this user's first persistence pass, matching the email sign-in path.
          if (result.user) await setUserCache(result.user);
          await purgePersistedQueryCacheForAllUsers();
          // PROFILE-CACHE-M: the Apple answer may carry no profile; restore setup done as the email path does.
          await restoreOnboardingDoneAtSignIn(result.user);
          if (result.user?.id) identify(result.user.id, { role: result.user.role });
          track(AnalyticsEvents.LOGIN_COMPLETED, { method: 'apple' });
          await enterAppOrFinishRoleSelection(result.user);
        }
      };
      await continueAfterCoachAttemptCheck(
        'apple',
        result.user,
        { isNewUser: result.is_new_user, providerSubject: result.provider_subject },
        proceedApple,
      );
    } catch (err) {
      const failure = describeSignInFailure(err, { provider: 'apple' });
      if (!failure.cancelled) showFailure(failure);
    } finally {
      setAppleLoading(false);
    }
  };

  if (recovery) {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              Coach sign-up was not applied
            </Text>
          </View>
          {/* SMALL-TRUTHS-2-M: here and below the words alone are the announced element. In an accessible box VoiceOver reaches nothing else. */}
          <View style={styles.confirmBox} testID="login-coach-retry-notice">
            <Text style={styles.confirmBody} accessible accessibilityRole="alert">{signupRoleNoticeMessage('coach_retry_not_applied')}</Text>
            <TouchableOpacity
              style={[styles.loginButton, recoveryBusy && styles.buttonDisabled]}
              onPress={acknowledgeRecovery}
              disabled={recoveryBusy}
              accessibilityRole="button"
              accessibilityLabel="Continue as a client"
              accessibilityState={{ disabled: recoveryBusy, busy: recoveryBusy }}
              testID="login-coach-retry-continue"
            >
              <Text style={styles.loginButtonText}>Continue as a client</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.confirmSecondary}
              onPress={() => navigation.navigate('SupportInbox')}
              accessibilityRole="link"
              accessibilityLabel="Contact support"
              testID="login-coach-retry-support"
            >
              <Text style={styles.confirmSecondaryText}>Contact support</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  // D28 and B-IOSREV-2: the sign-up screen's agreement line, with both links. Login's form shows it, and so does the
  // Google role step under Continue, where the PERM-W4 box names both pages (GOOGLE-FOLLOWUP-M, LS-1084-2 C2).
  const legalLine = (
    <Text style={styles.legalText} testID="login-legal">
      By continuing, you agree to the{' '}
      <Text style={styles.legalLink} onPress={openTermsOfService} accessibilityRole="link" testID="login-terms-link">Terms of Service</Text>
      {' '}and the{' '}
      <Text style={styles.legalLink} onPress={openPrivacyPolicyPage} accessibilityRole="link" testID="login-privacy-link">Privacy Policy</Text>.
    </Text>
  );

  // GOOGLE-SIGNIN-DIRECT-M: CreateAccount's role step and words (#203-E185).
  if (googleRoleStep) {
    const v2 = authStyleB();
    return (
      <Screen
        // Own key, as CreateAccount's register step: a scroll area reused from Login never hands its node to scrollRef.
        key="google-role"
        testID="login-google-role"
        scrollRef={googleRoleScrollRef}
        header={
          v2 ? (
            <RoundBack onBack={leaveGoogleRoleStep} testID="role-choice-back" />
          ) : (
            <ScreenTopBar onBack={leaveGoogleRoleStep} testID="role-choice-back" />
          )
        }
        footer={
          <>
            <PrimaryButton
              label="Continue"
              onPress={() => (googleRole ? handleGoogleLogin(true, googleRole) : undefined)}
              disabled={!googleRole || googleCoachTermsMissing}
              onDisabledPress={googleCoachTermsMissing ? showGoogleCoachTerms : undefined}
              loading={googleLoading}
              testID="role-choice-continue"
            />
            {legalLine}
          </>
        }
      >
        <View style={styles.roleHeader}>
          <Overline style={styles.roleEyebrow}>Welcome</Overline>
          <Headline style={styles.roleTitle}>How will you use TGP Fitness?</Headline>
        </View>
        <RoleChoice variant={v2 ? 'tiles' : 'rows'} selected={googleRole} onSelect={setGoogleRole} disabled={googleLoading} />
        {googleRole === 'client' ? (
          <Text style={styles.roleNote} testID="role-choice-coachless-note">
            No coach code yet? You can add one after you sign up.
          </Text>
        ) : null}
        {/* PERM-W4 box (owner #184-E5 op 1), CreateAccount's Checkbox and words. */}
        {googleRole === 'coach' ? (
          <View
            style={styles.roleCoachTerms}
            onLayout={(e) => { googleCoachTermsY.current = e.nativeEvent.layout.y; }}
            testID="login-google-coach-terms-place"
          >
            <Checkbox
              variant="tan"
              checked={googleCoachTermsAgreed}
              onToggle={() => setGoogleCoachTermsAgreed((v) => !v)}
              label={COACH_SIGNUP_AGREEMENT_LABEL}
              boxRef={googleCoachTermsRef}
              testID="login-google-coach-terms"
            />
          </View>
        ) : null}
      </Screen>
    );
  }

  if (authStyleB()) {
    const f = styleBFieldStyles(colors);
    const leave = () => (navigation.canGoBack?.() ? navigation.goBack() : navigation.navigate('Welcome'));
    return (
      <Screen
        testID="login-b"
        scrollRef={pageRef}
        header={<RoundBack onBack={leave} testID="login-back" />}
        footer={
          <>
            <PrimaryButton label="Sign in" onPress={handleLogin} loading={loading} testID="login-submit" />
            <View style={[styles.signupRow, styles.bSignup]}>
              <Text style={styles.signupText}>Don't have an account? </Text>
              <TextLink label="Sign up" tone="accent" onPress={() => navigation.navigate('CreateAccount')} accessibilityHint="Opens account creation" />
            </View>
          </>
        }
      >
        <Headline style={styles.bTitle}>Sign in to your account</Headline>
        <View style={f.providers} testID="login-providers">
          {/* Sign in with Apple is iOS only (AppleSignInButton draws nothing elsewhere), so off iOS its empty slot
              would add the stack's 12 pt gap above Google (LO-935R2 C1; B_signin_android360 draws none). */}
          {Platform.OS === 'ios' ? (
            <View pointerEvents={appleLoading ? 'none' : 'auto'}>
              <AppleSignInButton onPress={() => handleAppleLogin()} label="SIGN_IN" cornerRadius={radius.button} style={{ height: layout.buttonHeight }} onAvailable={() => setAppleShown(true)} />
              {appleLoading ? <ActivityIndicator color={colors.textPrimary} style={styles.appleSpinner} /> : null}
            </View>
          ) : null}
          {googleEnabled ? (
            <TouchableOpacity style={[f.googleButton, googleLoading && styles.buttonDisabled]} onPress={() => handleGoogleLogin()} disabled={googleLoading}
              accessibilityRole="button" accessibilityLabel="Continue with Google" accessibilityState={{ disabled: googleLoading, busy: googleLoading }}>
              {googleLoading ? <ActivityIndicator color={colors.textPrimary} /> : <><GoogleMark testID="login-google-mark" /><Text style={[f.googleButtonText, styles.bGoogleText]}>Continue with Google</Text></>}
            </TouchableOpacity>
          ) : null}
        </View>
        {pendingProvider ? (
          <View style={styles.bConfirm} testID="existing-account-confirm">
            <View accessible accessibilityRole="alert">
              <Text style={styles.confirmTitle}>Already have an account?</Text>
              <Text style={styles.confirmBody}>
                {pendingProvider === 'apple' ? 'Sign in with Apple' : 'Continue with Google'} creates a new
                account the first time. If you are new here, create your account first so you can choose how
                you will use the app.
              </Text>
            </View>
            <TextLink label="Sign in to existing account" tone="accent" align="start" testID="existing-account-continue"
              onPress={() => (pendingProvider === 'apple' ? handleAppleLogin(true) : handleGoogleLogin(true))} />
            <TextLink label="Create a new account" tone="accent" align="start" testID="existing-account-create"
              onPress={() => { setPendingProvider(null); navigation.navigate('CreateAccount'); }} />
          </View>
        ) : null}
        {appleShown || googleEnabled ? <OrLine testID="login-or" /> : null}
        <FieldCard label="EMAIL">
          <TextInput style={f.input} value={email} onChangeText={setEmail} placeholder="you@email.com" placeholderTextColor={colors.textMuted}
            keyboardType="email-address" autoCapitalize="none" autoCorrect={false} accessibilityLabel="Email" textContentType="emailAddress" />
        </FieldCard>
        <FieldCard label="PASSWORD" invalid={invalid} trailing={
            <Pressable onPress={() => { void HapticService.selection(); setShowPassword((v) => !v); }} style={styles.bEye}
              accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} testID="login-password-visibility">
              <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textPrimary} />
            </Pressable>
          }
        >
          <TextInput style={f.input} value={password} onChangeText={setPassword} placeholder="••••••••" placeholderTextColor={colors.textMuted}
            secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Password" textContentType="password" />
        </FieldCard>
        {error ? (
          <View ref={answer.box} testID="login-error">
            <View accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">
              <Text style={styles.bErrorTitle}>{invalid ? WRONG_PASSWORD : error}</Text>
              {invalid ? <Text style={styles.bErrorHint}>{WRONG_PASSWORD_HINT}</Text> : null}
            </View>
            {errorUnconfirmed && email.trim() ? <ResendVerificationLink email={email} testID="login-resend" /> : null}
          </View>
        ) : null}
        <View style={styles.bLinks}>
          <TextLink label="Forgot password?" tone="accent" align="start" onPress={() => navigation.navigate('ForgotPassword')} />
          <TextLink label="Contact support" tone="accent" align="end" onPress={() => navigation.navigate('SupportInbox')} testID="login-support" />
        </View>
        {legalLine}
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView
      keyboardVerticalOffset={keyboardOffset}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Header */}
        {/* Round 3: accessibilityRole="header" for VoiceOver/TalkBack */}
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">Sign in.</Text>
          <Text style={styles.subtitle}>Sign in to your account</Text>
        </View>

        {/* Error message */}
        {error ? (
          <View style={styles.errorBox} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">
            <Text style={styles.errorText}>{error}</Text>
            {errorSupport ? (
              <Text
                style={styles.errorSupportLink}
                accessibilityRole="link"
                accessibilityLabel="Contact support"
                testID="login-error-support"
                onPress={() => navigation.navigate('SupportInbox')}
              >
                Contact support
              </Text>
            ) : null}
            {errorUnconfirmed && email.trim() ? (
              <ResendVerificationLink email={email} testID="login-resend" />
            ) : null}
          </View>
        ) : null}

        {/* Email field */}
        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>EMAIL</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@email.com"
            placeholderTextColor={colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Email"
            accessibilityHint="Enter your email address"
            textContentType="emailAddress"
          />
        </View>

        {/* Password field */}
        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>PASSWORD</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            accessibilityLabel="Password"
            accessibilityHint="Enter your password"
            textContentType="password"
          />
        </View>

        {/* Forgot password */}
        <TouchableOpacity
          onPress={() => navigation.navigate('ForgotPassword')}
          accessibilityRole="button"
          accessibilityLabel="Forgot password"
          accessibilityHint="Opens password reset flow"
        >
          <Text style={styles.forgotText}>Forgot password?</Text>
        </TouchableOpacity>

        {/* Login button */}
        {/* Sign In — success haptic fires in handleLogin after successful auth */}
        <TouchableOpacity
          style={[styles.loginButton, loading && styles.buttonDisabled]}
          onPress={handleLogin}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Sign in"
          accessibilityState={{ disabled: loading, busy: loading }}
        >
          {loading ? (
            <ActivityIndicator color={colors.textOnAccent} />
          ) : (
            <Text style={styles.loginButtonText}>Sign in</Text>
          )}
        </TouchableOpacity>

        {googleEnabled ? (
          <>
            {/* Divider */}
            <View style={styles.divider} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Google Sign-In button */}
            <TouchableOpacity
              style={[styles.googleButton, googleLoading && styles.buttonDisabled]}
              onPress={() => handleGoogleLogin()}
              disabled={googleLoading}
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
              accessibilityState={{ disabled: googleLoading, busy: googleLoading }}
            >
              {googleLoading ? (
                <ActivityIndicator color={colors.textPrimary} />
              ) : (
                <>
                  <Text style={styles.googleG}>G</Text>
                  <Text style={styles.googleButtonText}>Continue with Google</Text>
                </>
              )}
            </TouchableOpacity>
          </>
        ) : null}

        {/* Apple Sign-In — required by App Store when any third-party
            sign-in is offered. AppleSignInButton renders nothing on Android
            or on iOS devices that don't support Apple sign-in (very old
            simulators, accounts without Apple ID). */}
        <View style={styles.appleButtonWrap} pointerEvents={appleLoading ? 'none' : 'auto'}>
          <AppleSignInButton onPress={() => handleAppleLogin()} label="SIGN_IN" />
          {appleLoading ? (
            <ActivityIndicator color={colors.textPrimary} style={styles.appleSpinner} />
          ) : null}
        </View>

        {/* D28: a first Google or Apple sign-in creates an account, so the
            sign-up screen's agreement line (B-IOSREV-2) shows here too. */}
        {legalLine}

        {/* C13: role choice is on, so a first provider sign-in would create
            an account before the role question. Ask first. */}
        {pendingProvider ? (
          <View style={styles.confirmBox} accessible accessibilityRole="alert" testID="existing-account-confirm">
            <Text style={styles.confirmTitle}>Already have an account?</Text>
            <Text style={styles.confirmBody}>
              {pendingProvider === 'apple' ? 'Sign in with Apple' : 'Continue with Google'} creates a new
              account the first time. If you are new here, create your account first so you can choose how
              you will use the app.
            </Text>
            <TouchableOpacity
              style={styles.confirmPrimary}
              onPress={() => (pendingProvider === 'apple' ? handleAppleLogin(true) : handleGoogleLogin(true))}
              accessibilityRole="button"
              accessibilityLabel="Sign in to existing account"
              testID="existing-account-continue"
            >
              <Text style={styles.confirmPrimaryText}>Sign in to existing account</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.confirmSecondary}
              onPress={() => {
                setPendingProvider(null);
                navigation.navigate('CreateAccount');
              }}
              accessibilityRole="button"
              accessibilityLabel="Create a new account"
              testID="existing-account-create"
            >
              <Text style={styles.confirmSecondaryText}>Create a new account</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Sign up link */}
        <View style={styles.signupRow}>
          <Text style={styles.signupText}>Don't have an account? </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('CreateAccount')}
            accessibilityRole="link"
            accessibilityLabel="Sign up"
            accessibilityHint="Opens account creation"
          >
            <Text style={styles.signupLink}>Sign up</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (colors: SemanticTokens) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  scroll: { flexGrow: 1, padding: Spacing.lg, justifyContent: 'center' },
  header: { marginBottom: Spacing.xl },
  title: { ...Typography.h1, color: colors.textPrimary, marginBottom: Spacing.xs },
  subtitle: { ...Typography.body, color: colors.textMuted },
  errorBox: {
    backgroundColor: colors.bgPrimary,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderLeftWidth: 2,
    borderLeftColor: colors.textPrimary,
  },
  errorText: { color: colors.textPrimary, fontSize: 14, fontFamily: 'Inter_400Regular' },
  errorSupportLink: {
    color: colors.accentText,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    textDecorationLine: 'underline',
    marginTop: Spacing.xs,
    minHeight: 44,
    paddingVertical: Spacing.sm,
  },
  inputGroup: { marginBottom: Spacing.md },
  inputLabel: { ...Typography.eyebrow, color: colors.textMuted, marginBottom: Spacing.xs },
  input: {
    backgroundColor: colors.bgPrimary,
    // SHOTS-134B 5: an underline input has no radius (a radius curls the hairline up at both ends).
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: Spacing.md,
    fontSize: 16,
    color: colors.textPrimary,
    fontFamily: 'Inter_400Regular',
  },
  forgotText: {
    color: colors.accentText,
    fontSize: 14,
    textAlign: 'right',
    fontFamily: 'Inter_400Regular',
    minHeight: 44,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  loginButton: {
    backgroundColor: colors.accent,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
  },
  buttonDisabled: { opacity: 0.6 },
  loginButtonText: { ...Typography.bodyMd, color: colors.textOnAccent },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: Spacing.lg,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { marginHorizontal: Spacing.sm, color: colors.textMuted, fontSize: 14 },
  googleButton: {
    backgroundColor: colors.bgSurface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    ...Shadow.card,
    shadowColor: colors.textPrimary,
  },
  googleG: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    fontWeight: '600',
    marginRight: Spacing.sm,
    color: colors.textPrimary,
  },
  // Google's own button text, sentence case as on Create account (SHOTS-134B 5).
  googleButtonText: { ...Typography.bodyMd, color: colors.textPrimary },
  confirmBox: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: Radius.sm,
    backgroundColor: colors.bgPrimary,
  },
  confirmTitle: { ...Typography.bodyMd, color: colors.textPrimary, marginBottom: Spacing.xs },
  confirmBody: { ...Typography.body, color: colors.textPrimary, marginBottom: Spacing.md },
  confirmPrimary: {
    borderRadius: Radius.sm,
    padding: Spacing.md,
    alignItems: 'center',
  },
  confirmPrimaryText: { ...Typography.bodyMd, color: colors.accentText },
  confirmSecondary: { alignItems: 'center', paddingVertical: Spacing.md },
  confirmSecondaryText: { ...Typography.body, color: colors.accentText },
  appleButtonWrap: {
    marginTop: Spacing.md,
    minHeight: 48,
    justifyContent: 'center',
  },
  appleSpinner: { position: 'absolute', alignSelf: 'center' },
  legalText: { ...Typography.bodySmall, color: colors.textMuted, marginTop: Spacing.md },
  legalLink: { color: colors.accentText, textDecorationLine: 'underline' },
  signupRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: Spacing.xl,
    alignItems: 'center',
    minHeight: 44,
  },
  signupText: { color: colors.textMuted, fontSize: 15, fontFamily: 'Inter_400Regular' },
  signupLink: { color: colors.accentText, fontSize: 15, fontFamily: 'Inter_500Medium', paddingVertical: Spacing.md },
  // C7 Style B (firstRunV2)
  // C7 Style B: the providers sit 16 pt under the title, as drawn (was 24).
  bTitle: { marginTop: Spacing.sm, marginBottom: Spacing.md },
  // C7 Style B: the provider label is semibold, as drawn.
  bGoogleText: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  bSignup: { marginTop: 0, flexWrap: 'wrap' },
  bConfirm: { marginTop: Spacing.md, paddingTop: Spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  bEye: { minWidth: layout.touchMin, minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  bErrorTitle: { ...Typography.bodyMd, color: colors.textPrimary, marginTop: Spacing.xs },
  bErrorHint: { ...Typography.body, color: colors.textMuted, marginTop: Spacing.xs },
  bLinks: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', marginTop: Spacing.sm },
  // GOOGLE-SIGNIN-DIRECT-M: the role step, as CreateAccount's header, eyebrow, title and note.
  roleHeader: { marginTop: Spacing.lg, marginBottom: Spacing.xl },
  roleEyebrow: { ...Typography.eyebrow, color: colors.textMuted, marginBottom: Spacing.sm },
  roleTitle: { marginBottom: Spacing.sm },
  roleNote: { ...Typography.bodySmall, color: colors.textMuted, marginTop: Spacing.md },
  // FIX-1084-1: CreateAccount's coachTermsPlace; the box's own top margin puts it at the note's distance under the tiles.
  roleCoachTerms: { marginBottom: Spacing.lg },

  });
