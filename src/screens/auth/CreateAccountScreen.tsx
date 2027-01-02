import React, { useCallback, useEffect, useState, useMemo, useRef } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Alert,
  Keyboard,
  type LayoutChangeEvent,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Spacing } from '../../theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { authApi, InvitePreview } from '../../services/api';
import { secureStorage } from '../../services/secureStorage';
import { track } from '../../lib/analytics';
import { AnalyticsEvents } from '../../analytics/events';
import {
  isEmailShape,
  SIGNUP_EMAIL_EXISTS_MESSAGE,
  SIGNUP_INVALID_EMAIL_MESSAGE,
  SIGNUP_INVITE_INVALID_MESSAGE,
  SIGNUP_PENDING_MESSAGE,
} from '../../utils/authErrorMessage';
import {
  describeSignInFailure,
  describeSignupFailure,
  reportAuthFailure,
  type AuthFailure,
} from '../../utils/authFailure';
import {
  clearRoleSelectionPending,
  markRoleSelectionPending,
  userIdOf,
} from '../../lib/roleSelectionGate';
import {
  getLastKnownSignupPolicy,
  loadSignupPolicy,
  UNKNOWN_SIGNUP_POLICY,
  type SignupPolicy,
} from '../../lib/signupPolicy';
import { readInviteAttachOutcome } from '../../lib/inviteAttachOutcome';
import PasteInviteCodeButton from '../../components/invite/PasteInviteCodeButton';
import InviteCoachCardDetails from '../../components/invite/InviteCoachCardDetails';
import { useTheme } from '../../theme/ThemeProvider';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../navigation/AuthNavigator';
import AppleSignInButton from '../../components/AppleSignInButton';
import { openPrivacyPolicyPage, openTermsOfService } from '../../lib/legalLinks';
import { signInWithApple } from '../../utils/appleAuth';
import { SupportEmailFallback, useSupportEmail } from '../../components/support/SupportEmailFallback';
// Static import (was a dynamic `import()`): Metro bundles the module either
// way, and a static import lets the Google path be exercised in Jest.
import { signInWithGoogle } from '../../utils/googleAuth';
import { useCoachSharingNotice } from '../../lib/coachSharingNotice';
import CoachSharingNotice from '../../components/coachSharing/CoachSharingNotice';
import { setUserCache } from '../../lib/userCache';
import { presentJoinFrom } from '../../lib/joinPackage';
import { purgePersistedQueryCacheForAllUsers } from '../../services/queryClient';
import { authEvents } from '../../utils/authEvents';
import RoleChoice from '../../components/auth/RoleChoice';
import {
  COACH_SIGNUP_UNAVAILABLE,
  COACH_SIGNUP_UNAVAILABLE_MESSAGE,
  COACH_SIGNUP_UNCONFIRMED,
  COACH_SIGNUP_UNCONFIRMED_MESSAGE,
  COACH_SIGNUP_RETRY_EMAIL_EXISTS_MESSAGE,
  classifyCoachSignupFailure,
  intendedRoleForRequest,
  isCoachSignupUnavailable,
  isServerCoach,
  type IntendedRole,
} from '../../lib/intendedRole';
import {
  clearSignupRoleNotice,
  setSignupRoleNotice,
  signupRoleNoticeMessage,
  type SignupRoleNoticeKind,
} from '../../lib/signupRoleNotice';
import {
  hasAnyUnconfirmedCoachSignup,
  hasUnconfirmedCoachSignup,
  mayHaveUnconfirmedCoachSignup,
  normaliseEmail,
  rememberUnconfirmedCoachSignup,
  resolveUnconfirmedCoachSignup,
  type CoachSignupIdentity,
  type CoachSignupMethod,
} from '../../lib/coachSignupAttempt';
import { layout, lightTokens, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { openMailApp } from '../../lib/openMailApp';
import ResendVerificationLink from './ResendVerificationLink';
import { useAnswerInSight } from './useAnswerInSight';
import { authStyleB, GoogleMark, RoundBack, StepBars, StepPill, styleBFieldStyles, type SignupStep } from './AuthStyleB';
import { StyleBHero, StyleBNotice, useFirstDayText } from './FirstDayStyleB';
import { HapticService } from '../../ui/haptics/haptics.service';
import { Headline, Overline, PrimaryButton, Screen, ScreenTopBar, TextLink } from '../../ui';
import { Checkbox } from '../consultation/components';
import { nameOrNull } from '../../utils/userName';

interface Props {
  navigation: NativeStackNavigationProp<AuthStackParamList>;
  route?: { params?: { invite_code?: string; email?: string } };
}

// 'policy': the live signup policy has not answered yet and nothing is
// cached, so the screen does not know whether to ask the role question.
// The form is held back until the answer arrives, or the GET fails or
// gives no answer in 8 s (UNKNOWN fallback: the role question is asked).
// 'coach-unavailable': the user chose coach, then the live policy said role
// choice is off. Nothing has been created; the user is told and must choose
// explicitly (client instead, or check again). Never switched silently.
type Step = 'policy' | 'role' | 'register' | 'verify' | 'coach-unavailable';

// #306 r5: signup refusals that need their own actions, not a generic line.
//  - 'email_exists': 409 "Email already registered" (Log in, Reset password).
//  - 'email_exists_after_coach': the same 409 after this email's coach
//    attempt ended unconfirmed; the earlier attempt may have created it
//    (Log in, Contact support).
//  - 'signup_pending': 409 `signup_pending` from backend #597 (Reset
//    password, Back). The verify step offers Send a new link (FW-ONB-128).
type SignupIssue = 'email_exists' | 'email_exists_after_coach' | 'signup_pending';

// #306 r3 (Sol B1-R2 / Opus C1): what the coach-unavailable step may say.
//  - 'not-started': no request was sent; "No account has been created" is true.
//  - 'refused': a request was sent and the server refused it; this attempt
//    created nothing, but nothing is claimed about other accounts.
//  - 'unconfirmed': a request was sent and its outcome is unknown (no answer,
//    timeout, 5xx); the app says neither "created" nor "not created".
type WithdrawalState = 'not-started' | 'refused' | 'unconfirmed';

// Outcome of one signup attempt once it has settled.
type AttemptOutcome = 'not-sent' | 'success' | 'refused' | 'unconfirmed';

interface SignupAttempt {
  method: CoachSignupMethod;
  coach: boolean;
}

/**
 * STORE-E4 (agent 185; owner #184-E5 / #184-E6 op 1, PERM-W4, copied exactly): the coach's required box,
 * in place of the optional Roman box. Owner #ALM-E168 added its last sentence, word for word the client box's.
 * Create account (and Apple / Google) stay off until it is ticked.
 */
export const COACH_SIGNUP_AGREEMENT_LABEL =
  'I agree to the Terms of Service and Privacy Policy, and TGP Fitness may send me service and plan notices. Photos I post in Community are checked for safety by OpenAI.';

const CODE_LINE = 'Have a coach code? You can add it now or later.';
const SECOND_TAP_MS = 500;
const NO_MAIL_APP = 'This phone could not open a mail app. Open your email, tap the link, then return here.';

function firstStep(arrivedWithCode: boolean, roleChoice: boolean | null): Step {
  if (arrivedWithCode) return 'register';
  if (roleChoice === null) return 'policy';
  return roleChoice ? 'role' : 'register';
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

/**
 * The address the server stored for this signup. Backend #597 stores and
 * returns the canonical (lower-cased) form; signing in on the verify step
 * with that form works whether or not the server's password login is
 * case-insensitive (Sol B-597-1). A response without it, or with an address
 * that is not the submitted one, keeps the submitted spelling.
 */
function canonicalEmailFrom(data: unknown, submitted: string): string {
  const returned = (data as { email?: unknown } | null | undefined)?.email;
  if (typeof returned !== 'string') return submitted;
  const trimmed = returned.trim();
  return trimmed && normaliseEmail(trimmed) === normaliseEmail(submitted) ? trimmed : submitted;
}

export default function CreateAccountScreen({ navigation, route }: Props) {
  const { semanticColors: colors = lightTokens } = useTheme();
  // C7 Style B (firstRunV2): the same form drawn as field cards; see hideCodeAction below.
  const v2 = authStyleB();
  const bField = useMemo(() => styleBFieldStyles(colors), [colors]);
  const styles = useMemo(() => (v2 ? { ...makeStyles(colors), ...bField } : makeStyles(colors)), [colors, v2, bField]);
  // Sol B-324-1: "Request access" opens the one support inbox; if no email
  // app opens, the address, Copy and Try again are shown under the hint.
  const requestAccessEmail = useSupportEmail('Request access to TGP Fitness');
  // Role choice (C13): asked only when the live signup policy advertises
  // `role_choice: true` (backend #597). People who arrive with an invite /
  // QR code are always clients and skip it; everyone else picks first.
  // `null` = policy not known yet (no live answer, nothing cached).
  const arrivedWithCode = !!route?.params?.invite_code;
  const [roleChoiceEnabled, setRoleChoiceEnabled] = useState<boolean | null>(
    () => getLastKnownSignupPolicy()?.roleChoice ?? null,
  );
  const [step, setStep] = useState<Step>(() => firstStep(arrivedWithCode, roleChoiceEnabled));
  const look = useFirstDayText();
  const [intendedRole, setIntendedRole] = useState<IntendedRole>('client');
  // Prototype ROLE (01): a row tap only selects; Continue commits. `null`
  // until the person picks, so Continue starts disabled.
  const [roleDraft, setRoleDraft] = useState<IntendedRole | null>(null);
  // "I have an invite code" on the role step: the code field takes focus.
  const [codeFirst, setCodeFirst] = useState(false);
  // SIGN-UP-CHOICE-M (#DYN-E87): the code is a closed line under the client's fields. A tap opens the field; from then on,
  // or once something was typed in it, it stays.
  const [codeOpened, setCodeOpened] = useState<'tap' | 'typed' | null>(null);
  const codeRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const otherFormAt = useRef(0); // when the line under the title was last tapped
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState<string>(() =>
    sanitisePrefillEmail(route?.params?.email),
  );
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [inviteCode, setInviteCode] = useState(route?.params?.invite_code ?? '');
  // A typed or pasted code also means client: while the field has content the
  // coach option is not offered, so the code is never silently dropped.
  const hasTypedCode = inviteCode.trim().length > 0;
  const isCoachSignup =
    roleChoiceEnabled === true && intendedRole === 'coach' && !arrivedWithCode && !hasTypedCode;
  // LS-E4R2 B3 (C7 Style B, code entry kept): the step count is the person's own path: role, account, inbox; from a link
  // (or with no role choice) there is no role step. SMALL-TRUTHS-2-M: a client without a code meets one page `more`,
  // "Pair with your coach" (RoleSelectionScreen). Up to the inbox the count goes by the way in, so it stays as it is
  // while a code is typed; on the inbox page it says what really comes (see there).
  const hasRoleStep = roleChoiceEnabled === true && !arrivedWithCode;
  const stepAt = (n: number, more: boolean): SignupStep | undefined => {
    const role = hasRoleStep ? 1 : 0;
    return v2 ? { n: n + role, of: 2 + role + (more ? 1 : 0) } : undefined;
  };
  const [invitePreview, setInvitePreview] = useState<InvitePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(() => arrivedWithCode && hasTypedCode); // a link's code is read at once
  // B-SHARE-127: with a code, the sign-up buttons are the join. The sentence
  // shows above them, and its version is sent, only when the server records it.
  const sharingVersion = useCoachSharingNotice();
  const sharingNotice = !isCoachSignup && hasTypedCode ? sharingVersion : null;
  const [requireInviteCode, setRequireInviteCode] = useState(
    () => (getLastKnownSignupPolicy() ?? UNKNOWN_SIGNUP_POLICY).inviteCodeRequired,
  );
  const codeOpen = codeOpened !== null || hasTypedCode || arrivedWithCode || codeFirst || requireInviteCode;
  // The line that was tapped is gone: a screen reader goes on at the field. No keyboard, which would cover Paste code.
  useEffect(() => {
    if (codeOpened === 'tap' && codeRef.current) AccessibilityInfo.sendAccessibilityEvent?.(codeRef.current, 'focus');
  }, [codeOpened]);
  const pairsLater = !arrivedWithCode && !requireInviteCode;
  const roleStep = stepAt(0, pairsLater && roleDraft !== 'coach');
  // COACH-MENDS-M: a coach's path is then one page shorter than a client's, so the role page has no count before the choice.
  const noCountYet = pairsLater && !roleDraft;
  const registerStep = stepAt(1, pairsLater && !isCoachSignup);
  // Owner #C7-JOIN op 2 (MOCKUP3 C7 index-b-join section 9): with firstRunV2 on,
  // Create account keeps today's optional code field; the role step drops "I have
  // an invite code" only while a policy answer from the server says the code is
  // optional. No answer or a code-required policy keeps today's role step.
  const hideCodeAction = v2 && !requireInviteCode && getLastKnownSignupPolicy()?.inviteCodeRequired === false;
  // Google is hidden until the server advertises it in `providers`.
  const [googleEnabled, setGoogleEnabled] = useState(
    () => getLastKnownSignupPolicy()?.googleEnabled === true,
  );
  // The "or" divider needs a provider under it: Apple only once this device
  // offers it (never on Android), Google only when advertised.
  const [appleShown, setAppleShown] = useState(false);
  // Set when signup succeeded but the backend reported
  // `invite_attached:false`. The raw reason is forwarded to the
  // RoleSelection retry step, which renders friendly copy for it.
  const [inviteAttachError, setInviteAttachError] = useState<string | null>(null);
  // C13: the user chose coach and /auth/register answered with a non-coach
  // `role` (kill switch flipped between the policy read and the request).
  // The account exists as a client; the verify step says so and RoleSelection
  // repeats it.
  const [coachRequestNotApplied, setCoachRequestNotApplied] = useState(false);
  const [loading, setLoading] = useState(false);
  // STORE-E4 (owner #184-E5 / #184-E6 op 1, PERM-W4): the coach's required box, unticked by default; it
  // replaces the optional Roman box (a coach is asked about Roman the first time Roman opens).
  const [coachTermsAgreed, setCoachTermsAgreed] = useState(false);
  // PERM-W4: a coach signs up (email, Apple or Google) only once the box is ticked.
  const coachTermsMissing = isCoachSignup && !coachTermsAgreed;
  const [coachTermsAsked, setCoachTermsAsked] = useState(false);
  // LO-E4 B2: a tap on a waiting sign-up button brings the unticked box into view and moves screen-reader focus to it.
  // At the end of the page there is nothing left to roll, so the box also gets a forest edge, with the phone's short tap.
  const formScrollRef = useRef<ScrollView>(null);
  const coachTermsRef = useRef<View>(null);
  const coachTermsY = useRef(0);
  const reduceMotion = useReducedMotion();
  const showCoachTerms = useCallback(() => {
    setCoachTermsAsked(true);
    void HapticService.selection();
    formScrollRef.current?.scrollTo({ y: Math.max(0, coachTermsY.current - Spacing.lg), animated: !reduceMotion });
    // RNWeb has no native focus event; the web preview shows the scroll only.
    if (typeof AccessibilityInfo.sendAccessibilityEvent === 'function' && coachTermsRef.current) {
      AccessibilityInfo.sendAccessibilityEvent(coachTermsRef.current, 'focus');
    }
  }, [reduceMotion]);
  // "I have an invite code": the code is the last field, and an Android phone brings a field over its keyboard only when it
  // was in sight before. So the form opens there, once. A frame later: Android scrolls before it draws what is new.
  const openedAtCode = useRef(false);
  const openAtCode = (e: LayoutChangeEvent) => {
    if (openedAtCode.current || !codeFirst || Platform.OS !== 'android') return;
    openedAtCode.current = true;
    const y = Math.max(0, e.nativeEvent.layout.y - Spacing.lg);
    requestAnimationFrame(() => formScrollRef.current?.scrollTo({ y, animated: false }));
  };
  const [verifyLoading, setVerifyLoading] = useState(false);
  // LO-1136 B1: "I verified my email" is pinned under the page, so its answer is brought into sight and said, once per
  // press, when its tile has its place. TalkBack reads the live tile itself.
  const inboxScrollRef = useRef<ScrollView>(null);
  const inboxWordsY = useRef(0);
  const answerTileY = useRef(0); // the phone tells the tile's place before that of the words in it
  const answerDue = useRef(false);
  const showAnswer = (e: LayoutChangeEvent) => {
    if (!answerDue.current) return;
    answerDue.current = false;
    const y = inboxWordsY.current + answerTileY.current + e.nativeEvent.layout.y - Spacing.lg;
    inboxScrollRef.current?.scrollTo({ y: Math.max(0, y), animated: !reduceMotion });
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error);
  };
  const [error, setError] = useState('');
  const [recheckLoading, setRecheckLoading] = useState(false);
  const [recheckNote, setRecheckNote] = useState('');
  const [withdrawal, setWithdrawal] = useState<WithdrawalState>('not-started');
  const [signupIssue, setSignupIssue] = useState<SignupIssue | null>(null);
  // #306 r5 (owner 13:34): the error box offers Contact support when the
  // failure is unknown (its message carries the reference) or unconfirmed.
  const [errorSupport, setErrorSupport] = useState(false);
  const issueWords = !signupIssue ? '' : signupIssue === 'signup_pending'
    ? SIGNUP_PENDING_MESSAGE
    : signupIssue === 'email_exists_after_coach' ? COACH_SIGNUP_RETRY_EMAIL_EXISTS_MESSAGE : SIGNUP_EMAIL_EXISTS_MESSAGE;
  // The register form's answers stand at its top, its button at its end. Under an older issue a new error is the answer.
  const answer = useAnswerInSight(formScrollRef, error || issueWords);
  // #306 r6 (Sol B-306-4): a wrong password on the verify step offers Log in.
  const [errorLogIn, setErrorLogIn] = useState(false);
  const showFailure = (failure: AuthFailure) => {
    setError(failure.message);
    setErrorSupport(failure.support);
    setErrorLogIn(false);
  };

  // The policy effect below runs once and resolves later; it reads the
  // current choice and step through refs, not the mount-time closure.
  const isCoachSignupRef = useRef(isCoachSignup);
  isCoachSignupRef.current = isCoachSignup;
  const stepRef = useRef(step);
  stepRef.current = step;
  // #306 r3 (Sol B1-R2 / Opus C1): the signup request in flight, if any. While
  // it is set, a live policy answer is held in `deferredPolicyRef` and applied
  // only after the request settles, with that request's own outcome. So no
  // outcome notice ("No account has been created", a client re-choice) can
  // appear while a coach request may be committing on the server.
  const attemptRef = useRef<SignupAttempt | null>(null);
  const deferredPolicyRef = useRef<SignupPolicy | null>(null);
  // Snapshot of the last submitted attempt: whether it asked for coach. The
  // verify step and routing use this, not the live form state, so a policy
  // answer that lands after submission cannot change what is reported.
  const coachAttemptRef = useRef(false);
  // #306 r4 (Sol B1-R3): an earlier coach attempt from this device (this
  // mount, or before a remount via the persisted marker) whose outcome was
  // never proven. It outlives the in-flight ref: a later policy answer, a
  // cancelled or refused retry, or a re-check proves nothing about it, so the
  // withdrawal step never says "No account has been created" or offers a
  // client account while it is set. Cleared only by a server answer for the
  // same sign-in (lib/coachSignupAttempt).
  const unresolvedCoachRef = useRef(false);

  const markUnconfirmed = async (method: CoachSignupMethod, identity?: CoachSignupIdentity) => {
    unresolvedCoachRef.current = true;
    await rememberUnconfirmedCoachSignup(method, identity);
  };

  // A server answer arrived for this sign-in: its earlier attempt is resolved.
  const resolveAttempt = async (method: CoachSignupMethod, identity?: CoachSignupIdentity) => {
    await resolveUnconfirmedCoachSignup(method, identity);
    unresolvedCoachRef.current = await hasAnyUnconfirmedCoachSignup();
  };

  // Apply a live signup policy. `outcome` is the settled result of the
  // attempt the policy was held for ('not-sent' when nothing was in flight).
  const applyLivePolicy = (policy: SignupPolicy, outcome: AttemptOutcome) => {
    setRequireInviteCode(policy.inviteCodeRequired);
    setGoogleEnabled(policy.googleEnabled);
    if (outcome === 'success') {
      // The request answered; its own result decides what the user sees.
      setRoleChoiceEnabled(policy.roleChoice);
      return;
    }
    // #306 r2 (B2): the cached policy offered the choice, the user chose
    // coach, and the live policy now says role choice is off. Keep the coach
    // intent, say so, and require an explicit choice. Never fall through to a
    // client registration the user did not choose.
    const coachChoiceWithdrawn =
      !policy.roleChoice &&
      isCoachSignupRef.current &&
      stepRef.current !== 'verify' &&
      stepRef.current !== 'policy';
    setRoleChoiceEnabled(policy.roleChoice);
    if (coachChoiceWithdrawn) {
      // #306 r4 (Sol B1-R3): this request's outcome is not the whole story.
      // While an earlier coach attempt is unresolved, nothing proves that no
      // account exists, whatever this request did (nothing sent, cancelled,
      // refused).
      const state: WithdrawalState = unresolvedCoachRef.current
        ? 'unconfirmed'
        : outcome === 'not-sent'
          ? 'not-started'
          : outcome;
      setWithdrawal(state);
      if (state === 'not-started') setError('');
      setStep('coach-unavailable');
      return;
    }
    setStep((prev) => {
      if (prev === 'policy') return firstStep(arrivedWithCode, policy.roleChoice);
      // Cached policy said yes, live policy says no, and no coach choice
      // was made: there is no choice to make, so continue as a client.
      if (prev === 'role' && !policy.roleChoice) return 'register';
      return prev;
    });
    if (!policy.roleChoice) setIntendedRole('client');
  };

  // Start an attempt. Returns false when one is already in flight, so a second
  // submission (from any button) can never race the first.
  const beginAttempt = (attempt: SignupAttempt): boolean => {
    if (attemptRef.current) return false;
    attemptRef.current = attempt;
    coachAttemptRef.current = attempt.coach;
    return true;
  };

  // Settle the attempt and apply any policy answer that arrived meanwhile.
  const settleAttempt = (outcome: AttemptOutcome) => {
    attemptRef.current = null;
    const deferred = deferredPolicyRef.current;
    deferredPolicyRef.current = null;
    if (deferred) applyLivePolicy(deferred, outcome);
  };

  // Drop a provider session whose role outcome is not proven, so nothing on
  // the device claims an account that the server did not confirm.
  const dropUnconfirmedSession = async () => {
    for (const drop of [
      () => secureStorage.removeItem('supabase_token'),
      () => secureStorage.removeItem('supabase_refresh_token'),
      () => AsyncStorage.removeItem('user_data'),
    ]) {
      try {
        await drop();
      } catch {
        // best effort; the error copy is shown regardless
      }
    }
  };

  // #306 r5 (Sol B-306-1): a refusal (the pre-handler refusal of
  // `intended_role`) proves only that THIS request created nothing. When an
  // earlier coach attempt with the same sign-in is still unresolved, the
  // screen keeps the "outcome unknown" step (Sign in to check, Check again,
  // Contact support): never "No account was created", never a client offer.
  // #306 r7: caution only (any earlier attempt with this method that is not
  // provably someone else's); it never binds or consumes the marker.
  const showCoachRefusal = async (method: CoachSignupMethod, identity?: CoachSignupIdentity) => {
    if (await mayHaveUnconfirmedCoachSignup(method, identity)) {
      unresolvedCoachRef.current = true;
      setError('');
      setErrorSupport(false);
      setWithdrawal('unconfirmed');
      setStep('coach-unavailable');
      return;
    }
    setErrorSupport(false);
    setError(COACH_SIGNUP_UNAVAILABLE_MESSAGE);
  };

  // #306 r6 (Sol B-306-5): the outcome is unknown, so the copy keeps "may
  // or may not have been created", and the failure is reported to Sentry
  // under the backend's reference (or the id this app sent), which the user
  // can quote to support.
  const showUnconfirmed = (err: unknown, method: CoachSignupMethod) => {
    const ref = reportAuthFailure(err, 'sign_up', method, 'unconfirmed');
    setError(`${COACH_SIGNUP_UNCONFIRMED_MESSAGE} If you contact support, quote reference ${ref.short}.`);
    setErrorSupport(true);
    setErrorLogIn(false);
  };

  // Signup policy through the shared reader (audit A1): a live policy wins,
  // then the last policy fetched this session, then UNKNOWN_SIGNUP_POLICY
  // (code optional, Google hidden). A failed GET never blocks a codeless
  // email signup; the backend stays the authority on whether a code is
  // needed.
  useEffect(() => {
    let mounted = true;
    (async () => {
      // The persisted marker is read alongside the policy, so a remount after
      // an unconfirmed coach attempt still knows about it before any policy
      // answer is applied (#306 r4, Sol B1-R3).
      const [loaded, unresolved] = await Promise.all([
        loadSignupPolicy(() => authApi.getSignupPolicy()),
        hasAnyUnconfirmedCoachSignup(),
      ]);
      if (!mounted) return;
      // ONB-SWEEP U3: no answer within 8 s and nothing known this session.
      // The backend default is role choice on, so the role question is asked
      // anyway: a coach on bad signal is never made a client without choosing.
      // A coach request the server does not apply is said plainly after
      // sign-up ('coach_request_not_applied'), never treated as a client signup.
      const policy = loaded.source === 'unknown' ? { ...loaded.policy, roleChoice: true } : loaded.policy;
      if (unresolved) unresolvedCoachRef.current = true;
      if (attemptRef.current) {
        // A signup request is in flight: hold the answer until it settles.
        deferredPolicyRef.current = policy;
        return;
      }
      applyLivePolicy(policy, 'not-sent');
    })();
    return () => {
      mounted = false;
    };
    // Runs once at mount; applyLivePolicy reads the current state through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-preview when an invite code is prefilled from a deep link.
  useEffect(() => {
    if (route?.params?.invite_code) {
      // A join link / QR code always means client and skips the choice,
      // even if it arrives while the coach form is open.
      setIntendedRole('client');
      setInviteCode(route.params.invite_code);
      setStep((prev) => (prev === 'role' || prev === 'policy' ? 'register' : prev));
      previewCode(route.params.invite_code);
    }
  }, [route?.params?.invite_code]);

  const previewCode = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) {
      setInvitePreview(null);
      return;
    }
    setPreviewLoading(true);
    try {
      // Prefer the public preview endpoint (no auth, returns coach branding).
      // Fall back to the legacy validate endpoint if preview is unavailable.
      // Preview only (resolves both code families); no validate fallback,
      // which would mislabel a permanent CoachProfile code as invalid.
      const res = await authApi.getInvitePreview(trimmed);
      setInvitePreview(res.data ?? null);
    } catch {
      setInvitePreview(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const validatePassword = (pw: string) => {
    // All of it at once: one rule for each try is up to four tries.
    const needs = [
      pw.length < 8 && 'at least 8 characters',
      !/[A-Z]/.test(pw) && '1 uppercase letter',
      !/[0-9]/.test(pw) && '1 number',
      !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pw) && '1 special character, such as # or ?',
    ].filter((one): one is string => !!one);
    const last = needs.pop();
    return last ? `Password needs ${needs.length ? `${needs.join(', ')} and ` : ''}${last}.` : null;
  };

  /** A sign-up button was pressed: the older answer, and its way to support, are over, whatever the form says now. */
  const pressed = () => {
    answer.asked();
    setErrorSupport(false);
    setSignupIssue(null);
  };

  const handleRegister = async () => {
    if (step === 'coach-unavailable' || attemptRef.current || coachTermsMissing) return;
    pressed();
    // Surrounding spaces (keyboard autocomplete) are never part of the
    // address. Case is left to the server, which stores the canonical form
    // and returns it (#597); see `accountEmail` below.
    const submittedEmail = email.trim();
    if (!name || !submittedEmail || !password) {
      setError('Please complete the required fields');
      return;
    }

    // A coach signup never carries a client invite code.
    const trimmedCode = isCoachSignup ? '' : inviteCode.trim();

    if (requireInviteCode && !isCoachSignup && !trimmedCode) {
      setError('An invite code from your coach is required to join.');
      return;
    }

    if (!isEmailShape(submittedEmail)) {
      setError(SIGNUP_INVALID_EMAIL_MESSAGE);
      return;
    }

    const pwError = validatePassword(password);
    if (pwError) {
      setError(pwError);
      return;
    }

    if (!beginAttempt({ method: 'email', coach: isCoachSignup })) return;
    let outcome: AttemptOutcome = 'not-sent';
    let accountEmail = submittedEmail;
    setLoading(true);
    setError('');

    try {
      if (trimmedCode) {
        // Audit A2: preflight through the public preview, which resolves both
        // code families (permanent CoachProfile GP- links and InviteCode rows).
        // /auth/validate-invite-code only knows InviteCode rows and rejected
        // the permanent partner QR code. A preview failure (network) does not
        // block: signup-with-code re-checks the code authoritatively.
        try {
          const res = await authApi.getInvitePreview(trimmedCode);
          if (res.data && res.data.valid === false) {
            setError(SIGNUP_INVITE_INVALID_MESSAGE);
            return;
          }
          if (res.data) setInvitePreview(res.data);
        } catch {
          // fall through to the authoritative signup call
        }
      }

      try {
        // When an invite code is present, prefer the dedicated signup-with-code
        // route so the backend can stamp coachId atomically. Falls back to the
        // legacy /auth/register for codeless flows when policy allows it.
        if (trimmedCode) {
          const res = await authApi.signupWithCode({
            name,
            email: submittedEmail,
            password,
            phone: phone || undefined,
            invite_code: trimmedCode,
            ...(sharingNotice ? { coach_sharing_notice: sharingNotice } : {}),
          });
          // C03: the account can be created while the coach attach fails.
          // Never continue silently; remember it so the post-verify step
          // routes to the enter-code retry screen.
          presentJoinFrom(res?.data);
          const outcomeAttach = readInviteAttachOutcome(res?.data);
          setInviteAttachError(outcomeAttach.attached === false ? outcomeAttach.reason ?? 'unknown' : null);
          accountEmail = canonicalEmailFrom(res?.data, submittedEmail);
        } else {
          setInviteAttachError(null);
          const res = await authApi.register(
            {
              name,
              email: submittedEmail,
              password,
              phone: phone || undefined,
            },
            intendedRoleForRequest(roleChoiceEnabled === true, intendedRole, false),
          );
          accountEmail = canonicalEmailFrom(res?.data, submittedEmail);
          // Backend #597 returns the role the account was created with. A
          // coach request the server did not apply is said plainly, never
          // treated as a normal client signup.
          const createdRole = res?.data?.role;
          const notApplied = isCoachSignup && typeof createdRole === 'string' && createdRole !== 'coach';
          setCoachRequestNotApplied(notApplied);
          if (notApplied) await setSignupRoleNotice('coach_request_not_applied');
        }
        outcome = 'success';
        // A server answer for this email: an earlier unconfirmed coach attempt
        // with it did not create an account (the email would have been taken).
        await resolveAttempt('email', submittedEmail);
        // Sign in on the verify step with the address the server stored.
        if (accountEmail !== email) setEmail(accountEmail);

        await AsyncStorage.setItem('pending_email', accountEmail);
        track(AnalyticsEvents.SIGNUP_COMPLETED, {
          method: 'email',
          has_invite_code: !!trimmedCode,
          ...(isCoachSignup ? { intended_role: 'coach' } : {}),
        });
        setStep('verify');
      } catch (err) {
        if (isCoachSignupUnavailable(err)) {
          // The server rejected the body before any handler ran, so this
          // request created nothing. Never fall back to a client account here,
          // and never claim more than this request proves (r5, Sol B-306-1).
          outcome = 'refused';
          await showCoachRefusal('email', submittedEmail);
          return;
        }
        if (isCoachSignup) {
          outcome = classifyCoachSignupFailure(err);
          if (outcome === 'unconfirmed') {
            // #306 r3: no server answer. The account may exist; say neither.
            await markUnconfirmed('email', submittedEmail);
            showUnconfirmed(err, 'email');
            return;
          }
        } else {
          outcome = 'refused';
        }
        // #306 r5: status and backend code decide the copy (owner 13:28).
        const failure = describeSignupFailure(err, 'email');
        if (failure.kind === 'signup_pending') {
          // #597: an unconfirmed sign-up for this address exists and this
          // request did not prove it owns it. No local account exists, so
          // this is never the "already exists" copy (Opus C-306-3 i).
          setSignupIssue('signup_pending');
          return;
        }
        if (failure.kind === 'email_exists') {
          // #306 r3 (Opus C4), r4: after this email's unconfirmed coach
          // attempt, the account may be the one that attempt created.
          setSignupIssue(
            (await hasUnconfirmedCoachSignup('email', submittedEmail)) ? 'email_exists_after_coach' : 'email_exists',
          );
          return;
        }
        showFailure(failure);
      }
    } finally {
      setLoading(false);
      settleAttempt(outcome);
    }
  };

  // After a session exists: a server-confirmed coach goes straight to the
  // app (RootNavigator mounts CoachNavigator from user.role). Everyone else
  // continues to RoleSelection. A coach request the server did not apply is
  // never silent: the notice is passed as a param AND persisted
  // (lib/signupRoleNotice) so RoleSelection shows it even after a remount.
  // `isNewUser === false` means the provider account already existed; the
  // role choice did not apply and we say that instead.
  const routeAfterAuth = async (
    user: { role?: unknown } | null | undefined,
    opts: {
      retryParams?: { inviteAttachError: string; inviteCode?: string };
      isNewUser?: boolean;
      method: CoachSignupMethod;
      providerEmail?: string;
      /** #306 r6 (Sol C-306-5): stable Apple / Google id of this sign-in. */
      providerSubject?: string;
      /** The signup carried an invite / QR code (always a client). */
      hasInviteCode?: boolean;
    },
  ): Promise<'success' | 'unconfirmed'> => {
    // The submitted attempt decides, not the live form: a policy answer that
    // landed after submission must not change what is reported (#306 r3).
    const coachAttempt = coachAttemptRef.current;
    // #306 r2 (B1): a coach request is reported only from a server-returned
    // role. A missing role proves nothing, so the user is told the outcome is
    // unconfirmed and the provisional session is dropped; never "created as
    // a client account".
    const identityEmail =
      opts.method === 'email' ? email : typeof (user as { email?: unknown } | null | undefined)?.email === 'string'
        ? ((user as { email: string }).email)
        : undefined;
    const identity: CoachSignupIdentity =
      opts.method === 'email' ? identityEmail : { email: identityEmail, subject: opts.providerSubject };
    if (coachAttempt && typeof user?.role !== 'string') {
      await dropUnconfirmedSession();
      await markUnconfirmed(
        opts.method,
        opts.method === 'email' ? identityEmail : { email: identityEmail ?? opts.providerEmail, subject: opts.providerSubject },
      );
      // A success response with no role: no server error to quote, so the
      // reference is this app's own (reported under the same id).
      showUnconfirmed(new Error('coach_role_missing'), opts.method);
      return 'unconfirmed';
    }
    // #306 r3 (Opus C4), r4: an earlier coach attempt with this sign-in ended
    // unconfirmed. If this answer is "existing account, not a coach", that
    // account may be the one the lost attempt created, so "already had an
    // account" would be untrue. This holds for a client retry too (for
    // example after a remount where coach sign-up is now off).
    const serverAnswered = typeof user?.role === 'string';
    // #306 r5 (Opus C-306-1): an invite / QR signup is a client joining a
    // coach. It never shows a notice about an earlier coach attempt (a
    // provider marker without an email matches any sign-in with that
    // provider, possibly someone else's) and never consumes that marker.
    const consultMarker = serverAnswered && !opts.hasInviteCode;
    const retryOfUnconfirmed = consultMarker && (await hasUnconfirmedCoachSignup(opts.method, identity));
    if (isServerCoach(user)) {
      await resolveAttempt(opts.method, identity);
      await setUserCache(user as Parameters<typeof setUserCache>[0]);
      await purgePersistedQueryCacheForAllUsers();
      await clearRoleSelectionPending();
      await clearSignupRoleNotice();
      authEvents.emit();
      return 'success';
    }
    // #306 r5 (Sol B-306-2): the gate records whose it is.
    await markRoleSelectionPending(userIdOf(user as { id?: unknown } | null | undefined));
    let signupNotice: SignupRoleNoticeKind | undefined;
    if (coachAttempt) {
      signupNotice =
        opts.isNewUser === false
          ? retryOfUnconfirmed
            ? 'coach_retry_not_applied'
            : 'existing_account'
          : 'coach_request_not_applied';
    } else if (retryOfUnconfirmed && opts.isNewUser === false) {
      signupNotice = 'coach_retry_not_applied';
    }
    // Persist the notice before the marker is resolved, so a crash in
    // between repeats the notice instead of losing it.
    // #306 r5 (Opus C-306-2): no notice for this signup clears a stored one,
    // so a notice left on the device is never shown to a later signup.
    if (signupNotice) await setSignupRoleNotice(signupNotice);
    else await clearSignupRoleNotice();
    if (consultMarker) await resolveAttempt(opts.method, identity);
    const params = { ...(opts.retryParams ?? {}), ...(signupNotice ? { signupNotice } : {}) };
    if (Object.keys(params).length > 0) navigation.replace('RoleSelection', params);
    else navigation.replace('RoleSelection');
    return 'success';
  };

  const handleCheckVerified = async () => {
    answerDue.current = true;
    setVerifyLoading(true);
    setError('');

    try {
      const loginRes = await authApi.login({ email, password });
      const { access_token, refresh_token, user } = loginRes.data;

      await secureStorage.setItem('supabase_token', access_token);
      if (refresh_token) await secureStorage.setItem('supabase_refresh_token', refresh_token);
      await setUserCache(user);
      // P1-1 (PR #192): purge any orphan persisted cache blobs written under a
      // stale boot-time key before the first persistence pass for this user.
      await purgePersistedQueryCacheForAllUsers();

      await routeAfterAuth(user, {
        method: 'email',
        hasInviteCode: !!inviteCode.trim(),
        retryParams:
          inviteAttachError !== null
            ? { inviteAttachError, inviteCode: inviteCode.trim() || undefined }
            : undefined,
      });
    } catch (err) {
      // #306 r6 (Sol B-306-4): the shared mapper decides from the status,
      // the machine code and the message, never from a bare "email" in the
      // text ("Invalid email or password" is a wrong password).
      const failure = describeSignInFailure(err, { flow: 'verify' });
      showFailure(failure);
      setErrorLogIn(failure.kind === 'invalid_credentials');
    } finally {
      setVerifyLoading(false);
    }
  };

  // The next thing to do is in another app, so it is the full button where the phone can open one (drawing 16).
  const opensMail = Platform.OS !== 'android';
  const openMail = async () => {
    answerDue.current = true;
    setError('');
    if (await openMailApp(email)) return;
    setErrorSupport(false);
    setErrorLogIn(false);
    setError(NO_MAIL_APP);
  };

  const handleAppleSignup = async () => {
    if (step === 'coach-unavailable' || attemptRef.current || coachTermsMissing) return;
    pressed();
    // A coach signup never carries a client invite code.
    const trimmedCode = isCoachSignup ? '' : inviteCode.trim();
    if (requireInviteCode && !isCoachSignup && !trimmedCode) {
      setError('Enter your coach invite code before continuing with Apple.');
      return;
    }
    if (!beginAttempt({ method: 'apple', coach: isCoachSignup })) return;
    const coachAttempt = isCoachSignup;
    let outcome: AttemptOutcome = 'not-sent';
    setLoading(true);
    setError('');
    try {
      // The role question was answered before this round-trip; the backend
      // fixes the role when it inserts the User row, so this is the only
      // moment `intended_role` can matter.
      const result = await signInWithApple({
        inviteCode: trimmedCode || undefined,
        intendedRole: intendedRoleForRequest(roleChoiceEnabled === true, intendedRole, !!trimmedCode),
        ...(trimmedCode && sharingNotice ? { coachSharingNotice: sharingNotice } : {}),
      });
      if (!result.success) {
        // A cancelled Apple sheet never reached the server.
        if (result.cancelled) return;
        if (result.error_code === COACH_SIGNUP_UNAVAILABLE) {
          outcome = 'refused';
          await showCoachRefusal('apple', { email: result.provider_email, subject: result.provider_subject });
          return;
        }
        if (result.error_code === COACH_SIGNUP_UNCONFIRMED) {
          outcome = 'unconfirmed';
          // #306 r5 (Opus C-306-3 ii): nothing on the device may claim an
          // account the server did not confirm, even if a token was stored.
          await dropUnconfirmedSession();
          await markUnconfirmed('apple', { email: result.provider_email, subject: result.provider_subject });
          showUnconfirmed(result.error_detail ?? result.error, 'apple');
          return;
        }
        outcome = 'refused';
        const failure = describeSignupFailure(result.error_detail ?? result.error, 'apple');
        if (!failure.cancelled) {
          showFailure(failure);
          answer.heard();
          Alert.alert('Sign in with Apple', failure.message);
        }
        return;
      }
      outcome = await routeAfterAuth(result.user, {
        method: 'apple',
        isNewUser: result.is_new_user,
        providerSubject: result.provider_subject,
        hasInviteCode: !!trimmedCode,
        retryParams:
          trimmedCode && result.invite_attached === false
            ? { inviteAttachError: result.invite_attach_error ?? 'not_attached', inviteCode: trimmedCode }
            : undefined,
      });
    } catch (err) {
      if (isCoachSignupUnavailable(err)) {
        outcome = 'refused';
        await showCoachRefusal('apple');
        return;
      }
      if (coachAttempt) {
        // Thrown after the request may have left: the outcome is unknown.
        outcome = 'unconfirmed';
        await dropUnconfirmedSession();
        await markUnconfirmed('apple');
        showUnconfirmed(err, 'apple');
        return;
      }
      outcome = 'refused';
      const failure = describeSignupFailure(err, 'apple');
      if (!failure.cancelled) showFailure(failure);
    } finally {
      setLoading(false);
      settleAttempt(outcome);
    }
  };

  const handleGoogleSignup = async () => {
    if (step === 'coach-unavailable' || attemptRef.current || coachTermsMissing) return;
    pressed();
    // A coach signup never carries a client invite code.
    const trimmedCode = isCoachSignup ? '' : inviteCode.trim();
    if (requireInviteCode && !isCoachSignup && !trimmedCode) {
      setError('Enter your coach invite code before continuing with Google.');
      return;
    }
    if (!beginAttempt({ method: 'google', coach: isCoachSignup })) return;
    const coachAttempt = isCoachSignup;
    let outcome: AttemptOutcome = 'not-sent';
    setLoading(true);
    setError('');
    try {
      const result = await signInWithGoogle({
        inviteCode: trimmedCode || undefined,
        intendedRole: intendedRoleForRequest(roleChoiceEnabled === true, intendedRole, !!trimmedCode),
        ...(trimmedCode && sharingNotice ? { coachSharingNotice: sharingNotice } : {}),
      });

      if (!result.success) {
        if (result.error_code === COACH_SIGNUP_UNAVAILABLE) {
          outcome = 'refused';
          await showCoachRefusal('google', { email: result.provider_email, subject: result.provider_subject });
          return;
        }
        if (result.error_code === COACH_SIGNUP_UNCONFIRMED) {
          outcome = 'unconfirmed';
          await markUnconfirmed('google', { email: result.provider_email, subject: result.provider_subject });
          showUnconfirmed(result.error_detail ?? result.error, 'google');
          return;
        }
        const failure = describeSignupFailure(result.error_detail ?? result.error, 'google');
        // A cancelled Google sheet never reached the server.
        outcome = failure.cancelled ? 'not-sent' : 'refused';
        if (!failure.cancelled) {
          showFailure(failure);
          answer.heard();
          Alert.alert('Sign in with Google', failure.message);
        }
        return;
      }

      // A typed code the backend did not attach is carried to the retry
      // step with the code prefilled instead of being dropped.
      // #306 r5 (Sol B-306-3): the server's own `invite_attached:false` (for
      // example an already-paired student scanning another coach's code)
      // routes to the retry step, which offers "Keep my current coach".
      outcome = await routeAfterAuth(result.user, {
        method: 'google',
        isNewUser: result.is_new_user,
        providerSubject: result.provider_subject,
        hasInviteCode: !!trimmedCode,
        retryParams:
          trimmedCode && result.invite_attached === false
            ? {
                inviteAttachError: result.invite_attach_error ?? 'not_attached',
                inviteCode: result.invite_code ?? trimmedCode,
              }
            : undefined,
      });
    } catch (err) {
      if (isCoachSignupUnavailable(err)) {
        outcome = 'refused';
        await showCoachRefusal('google');
        return;
      }
      if (coachAttempt) {
        outcome = 'unconfirmed';
        await dropUnconfirmedSession();
        await markUnconfirmed('google');
        showUnconfirmed(err, 'google');
        return;
      }
      outcome = 'refused';
      const failure = describeSignupFailure(err, 'google');
      if (!failure.cancelled) showFailure(failure);
    } finally {
      setLoading(false);
      settleAttempt(outcome);
    }
  };

  if (step === 'verify') {
    // A coach goes into the app, unless the server made a client; so does a client whose code the sign-up took.
    const inboxStep = stepAt(2, coachAttemptRef.current ? coachRequestNotApplied : !hasTypedCode || inviteAttachError !== null);
    return (
      <Screen
        testID="create-account-verify"
        keyboardAware={false}
        scrollRef={inboxScrollRef}
        header={inboxStep ? <StepBars step={inboxStep} /> : undefined}
        footer={
          <>
            {opensMail ? <PrimaryButton wrap label="Open mail" onPress={openMail} style={styles.openMail} testID="verify-open-mail" /> : null}
            <PrimaryButton
              wrap
              tone={opensMail ? 'outline' : 'forest'}
              label="I verified my email"
              onPress={handleCheckVerified}
              loading={verifyLoading}
              testID="verify-check"
            />
          </>
        }
      >
        {inboxStep ? <StepPill of="Account" step={inboxStep} /> : null}
        <StyleBHero icon="mail-outline" testID="verify-hero">
          <Headline align="center" style={{ color: colors.textOnAccent }}>Check your inbox</Headline>
          <Text style={look.onForest}>
            A verification link was sent to{'\n'}
            <Text style={look.onForestStrong}>{email}</Text>
          </Text>
        </StyleBHero>
        <View style={styles.verifyContent} onLayout={(e) => { inboxWordsY.current = e.nativeEvent.layout.y; }}>
          <Text style={[look.body, look.centre]}>
            Confirm the link, then return here to continue.
          </Text>

          {inviteAttachError !== null ? (
            <StyleBNotice testID="invite-attach-pending-notice">
              <Text style={look.small}>
                Your account was created, but it is not connected to your coach yet. After
                you verify, the app asks for your invite code again.
              </Text>
            </StyleBNotice>
          ) : null}

          {coachRequestNotApplied ? (
            <StyleBNotice testID="coach-request-not-applied-notice">
              <Text style={look.small}>{signupRoleNoticeMessage('coach_request_not_applied')}</Text>
              <Text
                style={look.noticeLink}
                accessibilityRole="link"
                accessibilityLabel="Contact support"
                testID="coach-request-not-applied-support"
                onPress={() => navigation.navigate('SupportInbox')}
              >
                Contact support
              </Text>
            </StyleBNotice>
          ) : null}

          {error ? (
            <StyleBNotice onLayout={(e) => { answerTileY.current = e.nativeEvent.layout.y; }}>
              <Text style={look.strong} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" onLayout={showAnswer}>{error}</Text>
              {errorLogIn ? (
                <Text
                  style={look.noticeLink}
                  accessibilityRole="link"
                  accessibilityLabel="Log in"
                  testID="verify-error-log-in"
                  onPress={() => navigation.navigate('Login', email.trim() ? { email: email.trim() } : undefined)}
                >
                  Log in
                </Text>
              ) : null}
              {errorSupport ? (
                <Text
                  style={look.noticeLink}
                  accessibilityRole="link"
                  accessibilityLabel="Contact support"
                  testID="signup-error-support"
                  onPress={() => navigation.navigate('SupportInbox')}
                >
                  Contact support
                </Text>
              ) : null}
            </StyleBNotice>
          ) : null}

          <ResendVerificationLink
            styleB="center"
            email={email}
            onContactSupport={() => navigation.navigate('SupportInbox')}
            beside={
              <TouchableOpacity onPress={() => setStep('register')} style={styles.backLink}>
                <Text style={look.link}>Use a different email</Text>
              </TouchableOpacity>
            }
          />
        </View>
      </Screen>
    );
  }

  if (step === 'policy') {
    return (
      <Screen scroll={false} centerContent testID="signup-policy-loading">
        <View>
          <ActivityIndicator color={colors.accentText} />
          <Text style={styles.verifySubBody}>Preparing sign-up.</Text>
        </View>
      </Screen>
    );
  }

  const recheckPolicy = async () => {
    setRecheckLoading(true);
    setRecheckNote('');
    try {
      const { policy } = await loadSignupPolicy(() => authApi.getSignupPolicy());
      setRequireInviteCode(policy.inviteCodeRequired);
      setGoogleEnabled(policy.googleEnabled);
      setRoleChoiceEnabled(policy.roleChoice);
      if (policy.roleChoice) {
        // Coach sign-up is back: return to the coach form the user chose.
        setError('');
        setWithdrawal('not-started');
        setStep('register');
      } else {
        setRecheckNote('Coach sign-up is still not available.');
      }
    } finally {
      setRecheckLoading(false);
    }
  };

  if (step === 'coach-unavailable') {
    // #306 r3: the copy depends on what the user's own request proved. Only
    // when nothing was sent is "No account has been created" said, and only
    // then is a client account offered straight away. After an unconfirmed
    // request the user is sent to sign in with the same details first, so
    // the earlier attempt is resolved before any new account is made.
    const unconfirmed = withdrawal === 'unconfirmed';
    const withdrawnCopy =
      withdrawal === 'not-started'
        ? 'You chose to coach clients, but coach sign-up was switched off while you were signing up. No account has been created. You can create a client account instead, or check again later.'
        : withdrawal === 'refused'
          ? 'You chose to coach clients, but coach sign-up was switched off while your request was being sent, and your coach sign-up was not completed. You can create a client account instead, or check again later.'
          : 'You chose to coach clients, but coach sign-up has been switched off, and the app could not confirm what happened to your coach sign-up request. An account may or may not have been created. Sign in with the same email, Apple Account or Google account first; if the account exists, you will be signed in to it. You can also check again later or contact support.';
    return (
      <Screen testID="create-account-coach-unavailable">
          <View style={styles.header}>
            <Headline style={styles.title}>Coach sign-up is not available right now</Headline>
          </View>
          <View
            style={styles.noticeBox}
            accessible
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            testID="coach-choice-withdrawn-notice"
          >
            <Text style={styles.noticeText} testID={`coach-choice-withdrawn-${withdrawal}`}>
              {withdrawnCopy}
            </Text>
          </View>
          {withdrawal === 'refused' && error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          {recheckNote ? (
            <Text style={styles.subtitle} testID="coach-choice-recheck-note">{recheckNote}</Text>
          ) : null}
          {unconfirmed ? (
            <PrimaryButton
              label="Sign in to check"
              onPress={() => navigation.navigate('Login', email ? { email } : undefined)}
              testID="coach-choice-withdrawn-sign-in"
            />
          ) : (
            <PrimaryButton
              label="Create a client account instead"
              onPress={() => {
                setIntendedRole('client');
                setRecheckNote('');
                setError('');
                setWithdrawal('not-started');
                setStep('register');
              }}
              testID="coach-choice-withdrawn-client"
            />
          )}
          <TouchableOpacity
            style={[styles.secondaryButton, recheckLoading && styles.buttonDisabled]}
            onPress={recheckPolicy}
            disabled={recheckLoading}
            accessibilityRole="button"
            accessibilityLabel="Check again for coach sign-up"
            accessibilityState={{ disabled: recheckLoading, busy: recheckLoading }}
            testID="coach-choice-withdrawn-recheck"
          >
            {recheckLoading ? (
              <ActivityIndicator color={colors.accentText} />
            ) : (
              <Text style={styles.secondaryButtonText}>Check again</Text>
            )}
          </TouchableOpacity>
          {unconfirmed ? (
            <Text
              style={styles.supportLink}
              accessibilityRole="link"
              accessibilityLabel="Contact support"
              testID="coach-choice-withdrawn-support"
              onPress={() => navigation.navigate('SupportInbox')}
            >
              Contact support
            </Text>
          ) : null}
      </Screen>
    );
  }

  // B08: goBack() with no history does nothing, so fall back to Welcome.
  const leaveCreateAccount = () => {
    if (navigation.canGoBack?.()) navigation.goBack();
    else navigation.navigate('Welcome');
  };

  if (step === 'role') {
    const continueWithRole = () => {
      if (!roleDraft) return;
      setIntendedRole(roleDraft);
      setCodeFirst(false);
      setError('');
      setStep('register');
    };
    return (
      <Screen
        testID="create-account-role"
        header={v2 ? <RoundBack onBack={leaveCreateAccount} testID="role-choice-back" step={noCountYet ? undefined : roleStep} /> : <ScreenTopBar onBack={leaveCreateAccount} testID="role-choice-back" />}
        footer={
          <>
            <PrimaryButton
              label="Continue"
              onPress={continueWithRole}
              disabled={!roleDraft}
              testID="role-choice-continue"
            />
            {hideCodeAction ? null : (
            <TextLink
              label="I have an invite code"
              tone="ink"
              role="link"
              onPress={() => {
                // A code always means a client account (prototype ROLE).
                setIntendedRole('client');
                setRoleDraft('client');
                setCodeFirst(true);
                setError('');
                setStep('register');
              }}
              testID="role-choice-invite-code"
            />
            )}
          </>
        }
      >
          <View style={styles.header}>
            {roleStep ? ( // without a count its place stays, so nothing moves when it comes
              <View style={noCountYet && styles.noCountYet} accessibilityElementsHidden={noCountYet} importantForAccessibility={noCountYet ? 'no-hide-descendants' : 'auto'}>
                <StepPill step={roleStep} />
              </View>
            ) : null}
            <Overline style={styles.eyebrow}>Welcome</Overline>
            <Headline style={styles.title}>How will you use TGP Fitness?</Headline>
          </View>
          {error ? (
            <View style={styles.errorBox} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          <RoleChoice
            variant={v2 ? 'tiles' : 'rows'}
            selected={roleDraft}
            onSelect={(role) => {
              setRoleDraft(role);
              setError('');
            }}
          />
          {roleDraft === 'client' ? (
            <Text style={styles.roleNote} testID="role-choice-coachless-note">
              No coach code yet? You can add one after you sign up.
            </Text>
          ) : null}
      </Screen>
    );
  }

  // CLIENT-NAME-M: a coach saved under an email address has no name here (userName.ts): the sentences say "your coach".
  const joinedCoach = invitePreview?.valid ? invitePreview.business_name || nameOrNull(invitePreview.coach_name) : null;
  // SIGN-UP-CHOICE-M (#DYN-E87): one line under the title. The way to the other form; a code decides for the client's.
  const offersSwap = roleChoiceEnabled === true && !arrivedWithCode && !hasTypedCode;
  const joins = arrivedWithCode && !!invitePreview?.valid;
  const meansClient = !joins && hasTypedCode && (arrivedWithCode ? !previewLoading : roleChoiceEnabled === true);
  const line = joins
    ? `You are joining ${joinedCoach ?? 'your coach'}.`
    : meansClient
      ? 'An invite code always means a client account.'
      : requireInviteCode && !arrivedWithCode ? 'Enter the invite code your coach shared to begin.' : null;
  const openOtherForm = () => {
    // Never change the role while a signup request is in flight. The second of two quick taps would turn the form back.
    if (attemptRef.current || Date.now() - otherFormAt.current < SECOND_TAP_MS) return;
    otherFormAt.current = Date.now();
    const other: IntendedRole = isCoachSignup ? 'client' : 'coach';
    setIntendedRole(other);
    setRoleDraft(other);
    // What was typed stays; an answer to the form that is left does not.
    setError('');
    setErrorSupport(false);
    setSignupIssue(null);
  };

  // Apple renders on iOS only (AppleSignInButton); Google only when the
  // policy advertises it (same rule as LoginScreen).
  const showProviders = Platform.OS === 'ios' || googleEnabled;

  const backFromRegister = () => {
    // Never leave while a signup request is in flight.
    if (attemptRef.current) return;
    if (roleChoiceEnabled === true && !arrivedWithCode) {
      setRoleDraft(intendedRole);
      setError('');
      setStep('role');
      return;
    }
    leaveCreateAccount();
  };

  return (
    <Screen
      // Own key: a scroll area reused from the role step never hands its node to scrollRef (RNWeb, at least).
      key="register"
      testID="create-account-register"
      scrollRef={formScrollRef}
      header={v2 ? <RoundBack onBack={backFromRegister} testID="create-account-back" step={registerStep} pill /> : <ScreenTopBar onBack={backFromRegister} testID="create-account-back" />}
      scrollClearsKeyboard
    >
        <View style={styles.formHeader}>
          <Headline>{isCoachSignup ? 'Create a coach account.' : 'Create a client account.'}</Headline>
          {offersSwap ? (
            <Text style={styles.formLine} accessibilityRole="button" testID="role-choice-change" onPress={openOtherForm} disabled={loading}>
              {isCoachSignup ? 'Are you a client? ' : 'Are you a coach? '}
              <Text style={styles.legalLink}>{isCoachSignup ? 'Create a client account' : 'Create a coach account'}</Text>
            </Text>
          ) : line ? (
            <Text style={styles.formLine} testID={meansClient ? 'invite-code-means-client' : undefined}>{line}</Text>
          ) : arrivedWithCode ? (
            <View style={styles.formLineRoom} />
          ) : null}
        </View>

        {signupIssue ? (
          <View ref={error ? undefined : answer.box} style={styles.noticeBox} testID={`signup-issue-${signupIssue}`}>
            <Text style={styles.noticeText} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">
              {issueWords}
            </Text>
            {signupIssue !== 'signup_pending' ? (
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => navigation.navigate('Login', email.trim() ? { email: email.trim() } : undefined)}
                accessibilityRole="button"
                accessibilityLabel="Log in"
                testID="signup-issue-log-in"
              >
                <Text style={styles.secondaryButtonText}>Log in</Text>
              </TouchableOpacity>
            ) : null}
            {signupIssue !== 'email_exists_after_coach' ? (
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => navigation.navigate('ForgotPassword')}
                accessibilityRole="button"
                accessibilityLabel="Reset password"
                testID="signup-issue-reset-password"
              >
                <Text style={styles.secondaryButtonText}>Reset password</Text>
              </TouchableOpacity>
            ) : (
              <Text
                style={styles.supportLink}
                accessibilityRole="link"
                accessibilityLabel="Contact support"
                testID="signup-issue-support"
                onPress={() => navigation.navigate('SupportInbox')}
              >
                Contact support
              </Text>
            )}
            {signupIssue === 'signup_pending' ? (
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => setSignupIssue(null)}
                accessibilityRole="button"
                accessibilityLabel="Back"
                testID="signup-issue-back"
              >
                <Text style={styles.secondaryButtonText}>Back</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {error ? (
          <View ref={answer.box} style={styles.errorBox} testID="signup-error">
            <Text style={styles.errorText} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">{error}</Text>
            {errorSupport ? (
              <Text
                style={styles.supportLink}
                accessibilityRole="link"
                accessibilityLabel="Contact support"
                testID="signup-error-support"
                onPress={() => navigation.navigate('SupportInbox')}
              >
                Contact support
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>FULL NAME</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Your full name"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="words"
            accessibilityLabel="Full name"
            textContentType="name"
          />
        </View>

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
            textContentType="emailAddress"
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>PASSWORD</Text>
          <View style={styles.passwordRow}>
            <TextInput
              style={[styles.input, styles.passwordInput]}
              value={password}
              onChangeText={setPassword}
              placeholder={v2 ? undefined : 'Min 8 chars, 1 upper, 1 number, 1 special'}
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Password"
              accessibilityHint="Minimum 8 characters, 1 uppercase, 1 number, 1 special"
              textContentType="newPassword"
            />
            <TouchableOpacity
              onPress={() => {
                if (v2) void HapticService.selection();
                setShowPassword((v) => !v);
              }}
              style={styles.eyeBtn}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              testID="create-account-password-visibility"
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
          {v2 ? <Text style={bField.cardHint}>Minimum 8 characters, 1 uppercase, 1 number, 1 special</Text> : null}
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>PHONE (OPTIONAL)</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="Your phone number"
            placeholderTextColor={colors.textMuted}
            keyboardType="phone-pad"
            accessibilityLabel="Phone number, optional"
            textContentType="telephoneNumber"
          />
        </View>

        {/* PERM-W4 box; owner #DYN-E87 and #ALM-E224 (in place of #186-P3 op 1): under the fields, above all three ways to sign up. */}
        {isCoachSignup ? (
          <View
            style={styles.coachTermsPlace}
            onLayout={(e) => { coachTermsY.current = e.nativeEvent.layout.y; }}
            testID="create-account-coach-terms-place"
          >
            <Checkbox
              variant="tan"
              checked={coachTermsAgreed}
              asked={coachTermsAsked}
              onToggle={() => { setCoachTermsAgreed((v) => !v); setCoachTermsAsked(false); }}
              label={COACH_SIGNUP_AGREEMENT_LABEL}
              boxRef={coachTermsRef}
              testID="create-account-coach-terms"
            />
          </View>
        ) : null}

        {isCoachSignup ? null : !codeOpen ? (
          <Pressable
            style={({ pressed }) => [styles.codeLine, pressed && styles.codeLinePressed]}
            onPress={() => setCodeOpened('tap')}
            accessibilityRole="button"
            accessibilityLabel={CODE_LINE}
            accessibilityState={{ expanded: false }}
            testID="invite-code-open"
          >
            <Text style={styles.codeLineText}>{CODE_LINE}</Text>
            <Ionicons name="chevron-down" size={18} color={colors.accentText} />
          </Pressable>
        ) : (
          <View style={styles.inputGroup} onLayout={openAtCode} testID="invite-code-place">
            <Text style={styles.inputLabel}>
              {requireInviteCode ? 'INVITE CODE' : 'INVITE CODE (OPTIONAL)'}
            </Text>
            <TextInput
              ref={codeRef}
              style={styles.input}
              value={inviteCode}
              onChangeText={(v) => {
                setInviteCode(v);
                setCodeOpened('typed');
                setInvitePreview(null);
              }}
              onBlur={() => previewCode(inviteCode)}
              placeholder="From your coach"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus={codeFirst && !inviteCode}
              accessibilityLabel="Coach invite code"
              testID="invite-code-input"
            />
            <PasteInviteCodeButton
              disabled={loading}
              onCode={(code) => {
                setError('');
                setInviteCode(code);
                setInvitePreview(null);
                void previewCode(code);
              }}
              onNoCode={(message) => {
                Keyboard.dismiss(); // it keeps the code box in sight, and would roll the answer away again
                answer.asked();
                setError(message);
              }}
            />
            {previewLoading ? (
              <Text style={styles.invitePreviewMuted}>Checking code…</Text>
            ) : invitePreview?.valid ? (
              <>
                <Text style={styles.invitePreviewOk}>
                  You will be paired with{' '}
                  {invitePreview.business_name || nameOrNull(invitePreview.coach_name) || 'your coach'}.
                </Text>
                <InviteCoachCardDetails
                  headline={invitePreview.headline}
                  specialties={invitePreview.specialties}
                  testID="create-coach-card"
                />
              </>
            ) : invitePreview && !invitePreview.valid ? (
              <Text style={styles.invitePreviewBad}>
                {invitePreview.reason || 'This code is not currently active.'}
              </Text>
            ) : requireInviteCode ? (
              <Text style={styles.invitePreviewMuted}>
                Don't have a code?{' '}
                <Text
                  style={styles.requestAccessLink}
                  accessibilityRole="link"
                  accessibilityLabel="Request access by email"
                  onPress={() => {
                    void requestAccessEmail.open();
                  }}
                  testID="request-access-link"
                >
                  Request access
                </Text>
                .
              </Text>
            ) : null}
            {requireInviteCode && requestAccessEmail.state !== 'idle' ? (
              <SupportEmailFallback
                handle={requestAccessEmail}
                textStyle={styles.requestAccessFallbackText}
                linkColor={colors.accentText}
                testID="request-access-fallback"
              />
            ) : null}
          </View>
        )}

        {/* The sharing sentence (B-SHARE-127) and the terms line (B-IOSREV-2) stand right beside the button. */}
        <View style={styles.formEnd} testID="create-account-end">
          <CoachSharingNotice version={sharingNotice} coachName={joinedCoach} style={styles.legalText} />
          <PrimaryButton
            label="Create account"
            onPress={handleRegister}
            loading={loading}
            disabled={coachTermsMissing}
            onDisabledPress={coachTermsMissing ? showCoachTerms : undefined}
            testID="create-account-submit"
          />
          {/* Apple 1.2 (B-IOSREV-2): covers email, Google and Apple sign-up. */}
          <Text style={styles.legalText} testID="create-account-legal">
            By continuing, you agree to the{' '}
            <Text
              style={styles.legalLink}
              onPress={openTermsOfService}
              accessibilityRole="link"
              testID="create-account-terms-link"
            >
              Terms of Service
            </Text>{' '}
            and the{' '}
            <Text
              style={styles.legalLink}
              onPress={openPrivacyPolicyPage}
              accessibilityRole="link"
              testID="create-account-privacy-link"
            >
              Privacy Policy
            </Text>
            .
          </Text>
        </View>

        {appleShown || googleEnabled ? (
          <View
            style={styles.divider}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            testID="create-account-or"
          >
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.dividerLine} />
          </View>
        ) : null}

        {showProviders ? (
          <View
            style={[styles.providers, coachTermsMissing && styles.providersOff]}
            testID="create-account-providers"
          >
            {/* Apple Sign-In: required by App Store policy when any other
                third-party sign-in is offered. Renders nothing on Android or
                unsupported iOS configurations. */}
            <AppleSignInButton
              onPress={coachTermsMissing ? showCoachTerms : handleAppleSignup}
              accessibilityState={{ disabled: coachTermsMissing }}
              label="CONTINUE"
              cornerRadius={radius.button}
              style={v2 ? { height: layout.buttonHeight } : undefined}
              onAvailable={() => setAppleShown(true)}
            />
            {googleEnabled ? (
              // Pressable, not TouchableOpacity: a disabled state there would also block the tap that shows the box.
              <Pressable
                style={({ pressed }) => [styles.googleButton, pressed && styles.googlePressed]}
                onPress={coachTermsMissing ? showCoachTerms : handleGoogleSignup}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
                accessibilityState={{ disabled: coachTermsMissing }}
              >
                {v2 ? <GoogleMark testID="create-account-google-mark" /> : <Text style={styles.googleG}>G</Text>}
                <Text style={styles.googleButtonText}>Continue with Google</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={styles.signupRow}>
          <Text style={styles.signupText}>Already have an account? </Text>
          <TouchableOpacity
            style={styles.signInTarget}
            onPress={() => navigation.navigate('Login')}
            accessibilityRole="link"
            accessibilityLabel="Sign in"
          >
            <Text style={styles.signupLink}>Sign in</Text>
          </TouchableOpacity>
        </View>
    </Screen>
  );
}

const makeStyles = (colors: SemanticTokens) =>
  StyleSheet.create({
  header: { marginTop: Spacing.lg, marginBottom: Spacing.xl },
  eyebrow: { ...typography.eyebrow, color: colors.textMuted, marginBottom: Spacing.sm },
  title: { marginBottom: Spacing.sm },
  noCountYet: { opacity: 0 },
  roleNote: { ...typography.bodySmall, color: colors.textMuted, marginTop: Spacing.md },
  subtitle: { ...typography.bodySmall, color: colors.textMuted },
  formHeader: { marginTop: Spacing.md, marginBottom: Spacing.md },
  // As wide as its words: a tap beside the link puts the keyboard away and turns no form.
  formLine: { ...typography.bodySmall, color: colors.textMuted, minHeight: 44, paddingVertical: 11, alignSelf: 'flex-start' },
  formLineRoom: { height: 44 }, // while the coach of a link is read, so that the fields do not jump
  codeLine: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    marginBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  codeLinePressed: { opacity: 0.6 },
  codeLineText: { ...typography.bodySmall, color: colors.accentText, flex: 1 },
  errorBox: {
    paddingVertical: Spacing.md,
    marginBottom: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  errorText: { ...typography.bodySmall, color: colors.textPrimary },
  noticeBox: {
    paddingVertical: Spacing.md,
    marginBottom: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  noticeText: { ...typography.bodySmall, color: colors.textPrimary },
  inputGroup: { marginBottom: Spacing.lg },
  inputLabel: { ...typography.eyebrow, color: colors.textMuted, marginBottom: Spacing.xs },
  input: {
    ...typography.body,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: Spacing.sm,
    color: colors.textPrimary,
  },
  invitePreviewOk: { ...typography.bodySmall, color: colors.textPrimary, marginTop: Spacing.sm },
  invitePreviewBad: { ...typography.bodySmall, color: colors.textPrimary, marginTop: Spacing.sm },
  invitePreviewMuted: { ...typography.bodySmall, color: colors.textMuted, marginTop: Spacing.sm },
  requestAccessLink: { color: colors.accentText, textDecorationLine: 'underline' },
  requestAccessFallbackText: { ...typography.bodySmall, color: colors.textMuted },
  buttonDisabled: { backgroundColor: colors.disabledBg },
  secondaryButton: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    minHeight: 48,
    padding: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.md,
  },
  secondaryButtonText: { ...typography.bodyMd, color: colors.accentText },
  supportLink: { ...typography.bodySmall, color: colors.accentText, textDecorationLine: 'underline', minHeight: 44, paddingVertical: Spacing.sm, marginTop: Spacing.sm },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: Spacing.lg,
  },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  dividerText: { ...typography.bodySmall, marginHorizontal: Spacing.sm, color: colors.textMuted },
  googleButton: {
    minHeight: 48,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.textPrimary,
    borderRadius: radius.button,
  },
  googlePressed: { opacity: 0.2 }, // TouchableOpacity's default press look, kept
  googleG: { ...typography.bodyMd, marginRight: Spacing.sm, color: colors.textPrimary },
  googleButtonText: { ...typography.bodyMd, color: colors.textPrimary },
  providers: { gap: Spacing.sm },
  coachTermsPlace: { marginTop: -12, marginBottom: Spacing.md }, // the box brings 16 of its own above it
  providersOff: { opacity: 0.4 },
  passwordRow: { flexDirection: 'row', alignItems: 'center' },
  passwordInput: { flex: 1 },
  eyeBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  signupRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  signupText: { ...typography.bodySmall, color: colors.textMuted },
  legalText: { ...typography.bodySmall, color: colors.textMuted },
  formEnd: { gap: layout.footerItemGap },
  legalLink: { color: colors.accentText, textDecorationLine: 'underline' },
  signInTarget: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.sm },
  signupLink: { ...typography.bodyMd, color: colors.accentText },
  openMail: { marginBottom: 12 }, // 20 with the footer's own gap: two buttons, not a button and its link
  verifyContent: { gap: Spacing.md, paddingTop: Spacing.lg },
  verifySubBody: {
    ...typography.bodySmall,
    color: colors.textMuted,
    textAlign: 'center',
    marginBottom: Spacing.xl,
  },
  backLink: { minHeight: 44, justifyContent: 'center' },

  });
