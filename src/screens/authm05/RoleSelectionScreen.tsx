import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  Alert,
  TextInput,
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { authApi, InvitePreview } from '../../services/api';
import { authEvents } from '../../utils/authEvents';
import { useTheme } from '../../theme/ThemeProvider';
import { readUserCache, setUserCache } from '../../lib/userCache';
import { purgePersistedQueryCacheForAllUsers } from '../../services/queryClient';
import { getLastKnownSignupPolicy, loadSignupPolicy, UNKNOWN_SIGNUP_POLICY } from '../../lib/signupPolicy';
import { inviteAttachErrorMessage } from '../../lib/inviteAttachOutcome';
import {
  clearSignupRoleNotice,
  readSignupRoleNotice,
  signupRoleNoticeMessage,
  signupRoleNoticeNeedsSupport,
  type SignupRoleNoticeKind,
} from '../../lib/signupRoleNotice';
import PasteInviteCodeButton from '../../components/invite/PasteInviteCodeButton';
import InviteCoachCardDetails from '../../components/invite/InviteCoachCardDetails';
import { restoreOnboardingDoneAtSignIn } from '../../lib/profileOnboarding';
import { clearRoleSelectionPending } from '../../lib/roleSelectionGate';
import { isNetworkFailure, unknownAuthFailure } from '../../utils/authFailure';
import { nameOrNull, YOUR_COACH } from '../../utils/userName';
import { colors as palette, layout, typography } from '../../theme/tokens';
import { useCoachSharingNotice } from '../../lib/coachSharingNotice';
import { paidJoinWaitsFor, presentJoinFrom } from '../../lib/joinPackage';
import { STARTUP_STEP_TIMEOUT_MS } from '../../lib/startupTimebox';
import { isCoachNotAcceptingRefusal } from '../../lib/coachNotAccepting';
import CoachSharingNotice from '../../components/coachSharing/CoachSharingNotice';
import { PrimaryButton, Screen, TextLink } from '../../ui';
import { FieldCard } from './AuthStyleB';
import { ForestPage, StyleBCoachRow, StyleBDisc, StyleBNotice, useFirstDayText } from './FirstDayStyleB';

type Props = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'RoleSelection'>;
  route?: RouteProp<AuthStackParamList, 'RoleSelection'>;
};

// RoleSelection: the last signup step, reached after a session exists.
//
// Who sees it:
//   - Clients (chose "I'm here to train", or arrived with an invite / QR code
//     and are therefore always clients). They pair with a coach here: enter
//     or paste a code, or continue without one when the live signup policy
//     is codeless. This screen only ever selects the client ('student') role.
//   - Retry: signup reported `invite_attached:false`, so the code is mandatory
//     and the banner explains why (see inviteAttachError below).
//   - A person whose signup role request did not end the way they chose
//     (C13): they chose "I coach clients" but the server created a client
//     account; or the Apple ID / Google account already existed so the
//     choice did not apply; or Sign in with Apple / Google on the Login
//     screen found no account and created a client one. The fact is shown
//     here as a plain notice (`signupNotice` param, with the persisted copy
//     from lib/signupRoleNotice as the fallback so a remount cannot lose it)
//     and they continue as a client. We never self-promote to coach from
//     the app.
//
// Who does NOT see it:
//   - A user whose server-returned `user.role` is 'coach' (the backend
//     honoured `intended_role: 'coach'`). CreateAccount finishes auth directly
//     and RootNavigator mounts CoachNavigator.
//   - A client who has a coach, or whose own paid join waits for its payment
//     (PAID-CODE-ONCE-M): the code was taken, so it is not asked for again.
//     RoleStepWait stands there meanwhile. The form comes only when this phone gives no answer, or the app
//     does not open, within 8 seconds.
//
// Authorization: the role always comes from the server. `selectRole('coach')`
// stays rejected by the backend (audit C3), and this screen never calls it.

/**
 * SIGNIN-MARK-FOLLOWUP-M: every way out of this step enters the app as a Login sign-in does. An existing client who
 * already finished setup goes straight in (Create account's Google, Apple and email check land here too), and a done
 * flag another account left on the phone is removed.
 */
async function finishStep(): Promise<void> {
  await restoreOnboardingDoneAtSignIn(await readUserCache());
  await clearRoleSelectionPending();
  await clearSignupRoleNotice();
  authEvents.emit();
}

// Security (audit): never log an Axios error object; it can carry request
// config / Authorization. Status and error class only.
function logRedacted(label: string, err: unknown): void {
  if (!__DEV__) return;
  const status = (err as { response?: { status?: number } } | undefined)?.response?.status;
  const kind = err instanceof Error ? err.name : typeof err;
  console.warn(label, { status: status ?? null, kind });
}

const WHEEL_AFTER_MS = 300;
/** While the page finds out who came and lets them through: the plain page, then for a longer wait "Signing you in" (AuthCallbackScreen). */
function RoleStepWait() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), WHEEL_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return slow ? (
    <ForestPage>
      <StyleBDisc busy onForest />
    </ForestPage>
  ) : (
    <Screen>
      <StatusBar barStyle="dark-content" />
    </Screen>
  );
}

export default function RoleSelectionScreen({ navigation, route }: Props) {
  const { semanticColors: sc } = useTheme();
  const look = useFirstDayText();
  // Retry mode: signup created the account but the backend reported
  // `invite_attached:false`. The code field is mandatory here so the client
  // cannot slide past without a coach; there is an explicit, labelled
  // "continue without a coach" only when the live policy allows codeless.
  const attachRetryReason = route?.params?.inviteAttachError;
  const isAttachRetry = typeof attachRetryReason === 'string';
  const [signupNotice, setSignupNotice] = useState<SignupRoleNoticeKind | null>(
    route?.params?.signupNotice ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [requireInviteCode, setRequireInviteCode] = useState(
    () => (getLastKnownSignupPolicy() ?? UNKNOWN_SIGNUP_POLICY).inviteCodeRequired,
  );
  const [inviteCode, setInviteCode] = useState(route?.params?.inviteCode ?? '');
  // B-SHARE-127: with a code, Continue is the join; the sentence shows above it
  // (and its version is sent) only when the server records it.
  const sharingVersion = useCoachSharingNotice();
  const [invitePreview, setInvitePreview] = useState<InvitePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [error, setError] = useState('');
  // #306 r5 (owner 13:34): Contact support next to an unknown failure.
  const [errorSupport, setErrorSupport] = useState(false);
  const [cachedCoachId, setCachedCoachId] = useState<string | null>(null);
  // The user already has a coach, so the only thing left is the notice.
  const [acknowledgeOnly, setAcknowledgeOnly] = useState(false);

  // The form is drawn once this phone knows its person needs it. A refused code always does.
  const [showForm, setShowForm] = useState(isAttachRetry);

  useEffect(() => {
    let mounted = true;
    let stillHere: ReturnType<typeof setTimeout> | undefined;
    // No wheel without an end: a read or a save on this phone may never answer (AUDIT LO and LS of #1213, C1), and the
    // app may stay shut after the step (the session is gone). Then the form is back.
    const wheelEnds = () => {
      clearTimeout(stillHere);
      if (mounted) stillHere = setTimeout(() => void standForm(), STARTUP_STEP_TIMEOUT_MS);
    };
    const standForm = async () => {
      clearTimeout(stillHere);
      if (!mounted) return;
      setShowForm(true);
      // Shared reader (audit A1): reuses the policy CreateAccount already
      // fetched when this GET fails, and never invents a code requirement.
      const { policy } = await loadSignupPolicy(() => authApi.getSignupPolicy());
      if (mounted) setRequireInviteCode(policy.inviteCodeRequired);
    };
    wheelEnds();
    (async () => {
      // PAID-CODE-ONCE-M: this phone's own reads (the unread notice, the user, the saved join) come first and decide alone.
      // C13: a notice written by CreateAccount / Login survives a remount of
      // the auth stack; the route param is only the fast path.
      let noticeNow: SignupRoleNoticeKind | null = route?.params?.signupNotice ?? null;
      if (!noticeNow) {
        noticeNow = await readSignupRoleNotice();
        if (mounted && noticeNow) setSignupNotice(noticeNow);
      }
      const u = await readUserCache().catch(() => null);
      if (mounted) setCachedCoachId(typeof u?.coach_id === 'string' ? u.coach_id : null);
      // B4: never in retry mode. A failed attach to coach B must not be
      // silently skipped because the user is already linked to coach A; the
      // retry screen offers an explicit "Keep my current coach" instead.
      const goesOn = !isAttachRetry && !!u && (!!u.coach_id || (await paidJoinWaitsFor(u.id)));
      if (!mounted) return;
      if (goesOn && noticeNow) {
        // #306 r4 (Sol B2-R3 / C1): never past an unread signup notice; it is
        // shown and acknowledged first.
        clearTimeout(stillHere);
        setAcknowledgeOnly(true);
        return;
      }
      if (goesOn) {
        try {
          await finishStep();
          wheelEnds(); // The app opens and takes this page away.
          return;
        } catch (err) {
          logRedacted('role step could not finish by itself', err);
        }
      }
      await standForm();
    })();
    return () => {
      mounted = false;
      clearTimeout(stillHere);
    };
  }, []);

  const previewCode = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) {
      setInvitePreview(null);
      return;
    }
    setPreviewLoading(true);
    try {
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

  // Merge the server-confirmed role / coach into the cached user.
  const persistRole = async (role: string | undefined, coachId: string | null | undefined) => {
    const user = await readUserCache();
    if (!user) return;
    if (role) user.role = role as typeof user.role;
    if (coachId) user.coach_id = coachId;
    await setUserCache(user);
    // P1-1 (PR #192): purge any orphan persisted cache blobs written under a
    // stale boot-time key before the first persistence pass for this user.
    await purgePersistedQueryCacheForAllUsers();
  };

  // Re-audit R3: a server-confirmed attachment is remembered here, in
  // session state that does not depend on the local cache write. Once set,
  // Continue retries only persistence + role completion and never calls
  // attachInviteCode again (a second call would consume another use of a
  // bounded code or be rejected for an exhausted single-use code).
  const attachedRef = useRef<{ role: string; coachId: string | null } | null>(null);
  const [attached, setAttached] = useState<{ role: string; coachId: string | null } | null>(null);
  const inFlightRef = useRef(false);

  const finishAfterAttach = async (confirmed: { role: string; coachId: string | null }) => {
    await persistRole(confirmed.role, confirmed.coachId);
    // Finalize role selection WITHOUT a code (no second redemption). The
    // attach already set the role on the server, so a failure here is not
    // fatal and is not retried as a redemption.
    try {
      const fin = await authApi.selectRole('student', undefined);
      if (typeof fin?.data?.role === 'string') await persistRole(fin.data.role, fin.data.coach_id);
    } catch (finErr) {
      logRedacted('selectRole finalize after attach failed', finErr);
    }
    await finishStep();
  };

  const handleKeepCurrentCoach = async () => {
    if (inFlightRef.current) return; // a second tap waits with the first
    inFlightRef.current = true;
    try {
      await finishStep();
    } catch (err) {
      logRedacted('role step finish failed', err);
    } finally {
      inFlightRef.current = false;
    }
  };

  const handleContinue = async (opts: { skipCode?: boolean } = {}) => {
    if (inFlightRef.current) return;
    setError('');
    setErrorSupport(false);

    // R3: already connected on the server; only finish locally.
    const confirmed = attachedRef.current;
    if (confirmed) {
      inFlightRef.current = true;
      setLoading(true);
      try {
        await finishAfterAttach(confirmed);
      } catch (err) {
        logRedacted('finish sign-up after attach failed', err);
        const msg = 'You are connected to your coach. Sign-up did not finish saving on this device. Tap Finish sign-up to try again.';
        setError(msg);
        Alert.alert('Connected, finishing sign-up', msg);
      } finally {
        inFlightRef.current = false;
        setLoading(false);
      }
      return;
    }

    const trimmed = opts.skipCode ? '' : inviteCode.trim();

    if ((requireInviteCode || (isAttachRetry && !opts.skipCode)) && !trimmed) {
      setError('Enter the invite code your coach shared.');
      return;
    }

    inFlightRef.current = true;
    setLoading(true);
    // Audit A2: exactly ONE redemption. `attachInviteCode` resolves both
    // code families (permanent CoachProfile GP- links and InviteCode rows),
    // consumes one use, and sets {role:'student', coach_id} on the server.
    // It is never followed by selectRole(code). Any attach failure, 4xx or
    // transient, is shown to the user; nothing falls through to a second
    // redemption.
    let stage: 'attach' | 'finish' = 'attach';
    try {
      if (trimmed) {
        const res = await authApi.attachInviteCode(trimmed, sharingVersion);
        presentJoinFrom(res?.data);
        const data = (res?.data ?? {}) as { role?: string; coach_id?: string | null };
        const confirmedNow = {
          role: typeof data.role === 'string' ? data.role : 'student',
          coachId: typeof data.coach_id === 'string' ? data.coach_id : null,
        };
        attachedRef.current = confirmedNow;
        setAttached(confirmedNow);
        stage = 'finish';
        await finishAfterAttach(confirmedNow);
      } else {
        const res = await authApi.selectRole('student', undefined);
        await persistRole(res.data.role, res.data.coach_id);
        await finishStep();
      }
    } catch (err) {
      if (stage === 'finish') {
        logRedacted('finish sign-up after attach failed', err);
        const msg = 'You are connected to your coach. Sign-up did not finish saving on this device. Tap Finish sign-up to try again.';
        setError(msg);
        Alert.alert('Connected, finishing sign-up', msg);
        return;
      }
      const r = err as {
        response?: { status?: number; data?: { reason?: string; code?: string; message?: string } };
      };
      const status = r?.response?.status ?? 0;
      // A 4xx on the attach/select call is an invite problem (bad, expired,
      // used-up code, coach unavailable): show friendly copy, never the raw
      // server string.
      // #306 r5 (owner 13:34): never the raw server string, never a bare
      // "try again". A connection problem says so; anything else unknown
      // carries a reference and Contact support (utils/authFailure).
      let unknownFailure = false;
      let msg: string;
      if (trimmed && status >= 400 && status < 500) {
        // 1TO1-FU-M: a coach who cannot take you says so (today's 404 PACKAGE_NOT_FOUND, then the code).
        msg = inviteAttachErrorMessage(
          isCoachNotAcceptingRefusal(err)
            ? 'coach_not_accepting_clients'
            : r.response?.data?.reason ?? r.response?.data?.code ?? r.response?.data?.message ?? 'invalid',
        );
      } else if (isNetworkFailure(err)) {
        msg = 'The server could not be reached. Check your connection, then tap Continue again.';
      } else {
        msg = unknownAuthFailure(err, 'role_selection').message;
        unknownFailure = true;
      }
      setError(msg);
      setErrorSupport(unknownFailure);
      if (isAttachRetry) Alert.alert('Coach not connected yet', msg);
      else Alert.alert('Sign-up unavailable', msg);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  };

  const noticeBox = signupNotice ? (
    <StyleBNotice accessible testID="signup-role-notice">
      <Text style={look.small} accessible accessibilityRole="alert">{signupRoleNoticeMessage(signupNotice)}</Text>
      {signupRoleNoticeNeedsSupport(signupNotice) ? (
        <Text
          style={look.noticeLink}
          accessibilityRole="link"
          accessibilityLabel="Contact support"
          testID="signup-role-notice-support"
          onPress={() => navigation?.navigate('SupportInbox')}
        >
          Contact support
        </Text>
      ) : null}
    </StyleBNotice>
  ) : null;

  if (acknowledgeOnly && signupNotice) {
    return (
      <Screen
        contentStyle={styles.page}
        footer={<PrimaryButton wrap haptic={false} label="Continue" onPress={() => void handleKeepCurrentCoach()} testID="signup-role-notice-acknowledge" />}
      >
        <StatusBar barStyle="dark-content" />
        <Text style={look.title} accessibilityRole="header">Before you continue</Text>
        {noticeBox}
      </Screen>
    );
  }

  if (!showForm) return <RoleStepWait />;

  const pairedCoach = invitePreview?.valid ? nameOrNull(invitePreview.coach_name) ?? nameOrNull(invitePreview.business_name) : null;
  return (
    <Screen scrollClearsKeyboard contentStyle={styles.page}>
      <StatusBar barStyle="dark-content" />

      <View>
        <Text style={[look.eyebrow, styles.greeting]}>One more step.</Text>
        <Text style={look.title} accessibilityRole="header">Pair with your coach</Text>
      </View>
      {noticeBox}
      {isAttachRetry ? (
        <StyleBNotice accessible accessibilityRole="alert" testID="invite-attach-retry-banner">
          <Text style={look.strong}>{inviteAttachErrorMessage(attachRetryReason)}</Text>
        </StyleBNotice>
      ) : null}
      <Text style={look.body}>
        {isAttachRetry
          ? 'Enter your invite code to connect to your coach.'
          : requireInviteCode
          ? 'Enter the invite code your coach shared. This connects you to their roster.'
          : 'If your coach shared an invite code, enter it now. Otherwise continue.'}
      </Text>

      <View>
        <FieldCard label="INVITE CODE" invalid={!!error || invitePreview?.valid === false}>
          <TextInput
            style={[styles.input, { color: sc.textPrimary }]}
            value={inviteCode}
            onChangeText={(v) => {
              setInviteCode(v);
              setInvitePreview(null);
            }}
            onBlur={() => previewCode(inviteCode)}
            placeholder="From your coach"
            placeholderTextColor={sc.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            accessibilityLabel="Coach invite code"
            testID="role-invite-code-input"
            editable={!attached}
          />
        </FieldCard>
        <View style={styles.paste}>
          <Ionicons name="clipboard-outline" size={18} color={sc.accentText} accessible={false} />
          <PasteInviteCodeButton
            underline
            disabled={loading || !!attached}
            testID="role-paste-invite-code"
            onCode={(code) => {
              setError('');
              setInviteCode(code);
              setInvitePreview(null);
              void previewCode(code);
            }}
            onNoCode={(message) => setError(message)}
          />
        </View>
      </View>
      {attached ? (
        <StyleBCoachRow name={null}>
          <Text style={look.onForestStrong} testID="role-attached-note">
            Connected, finishing sign-up.
          </Text>
        </StyleBCoachRow>
      ) : previewLoading ? (
        <Text style={look.small}>Checking code…</Text>
      ) : invitePreview?.valid ? (
        <View>
          <StyleBCoachRow name={pairedCoach}>
            <Text style={look.onForestStrong}>
              You will be paired with{'\n'}
              <Text style={[look.onForestStrong, styles.coachName]}>{pairedCoach ?? YOUR_COACH}</Text>.
            </Text>
          </StyleBCoachRow>
          <InviteCoachCardDetails
            graphite
            headline={invitePreview.headline}
            specialties={invitePreview.specialties}
            testID="role-coach-card"
          />
        </View>
      ) : invitePreview && !invitePreview.valid ? (
        <StyleBNotice>
          <Text style={look.strong}>
            {invitePreview.reason || 'This code is not currently active.'}
          </Text>
        </StyleBNotice>
      ) : null}
      {error ? (
        <StyleBNotice>
          <Text style={look.strong}>{error}</Text>
          {errorSupport ? (
            <Text
              style={look.noticeLink}
              accessibilityRole="link"
              accessibilityLabel="Contact support"
              testID="role-error-support"
              onPress={() => navigation?.navigate('SupportInbox')}
            >
              Contact support
            </Text>
          ) : null}
        </StyleBNotice>
      ) : null}

      <View style={styles.actions}>
        <CoachSharingNotice
          version={!attached && inviteCode.trim() ? sharingVersion : null}
          coachName={invitePreview?.valid ? invitePreview.business_name || invitePreview.coach_name : null}
          style={look.small}
        />
        <PrimaryButton
          wrap
          haptic={false}
          label={attached ? 'Finish sign-up' : isAttachRetry ? 'Connect to my coach' : 'Continue'}
          onPress={() => void handleContinue()}
          loading={loading}
          testID="role-continue"
        />

        {isAttachRetry && cachedCoachId && !attached ? (
          <TextLink
            label="Keep my current coach"
            tone="accent"
            onPress={() => void handleKeepCurrentCoach()}
            disabled={loading}
            testID="role-keep-current-coach"
          />
        ) : null}

        {isAttachRetry && !requireInviteCode && !cachedCoachId && !attached ? (
          <TextLink
            label="Continue without a coach for now"
            tone="accent"
            onPress={() => void handleContinue({ skipCode: true })}
            disabled={loading}
            testID="role-skip-coach"
          />
        ) : null}

        <View style={styles.coachNote}>
          <Ionicons name="information-circle-outline" size={16} color={palette.graphite} />
          <Text style={[look.small, styles.coachNoteText]}>
            Coach access is managed by the platform team. If you should be a coach, contact your administrator.
          </Text>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: 16, paddingTop: 24 },
  greeting: { marginBottom: 8 },
  input: { ...typography.body, minHeight: layout.touchMin, paddingVertical: 8 },
  paste: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  coachName: { ...typography.h2 },
  // Under the fold line on a tall phone, one scroll away with the keyboard up or at large text.
  actions: { marginTop: 'auto', paddingTop: 8, gap: 8 },
  coachNote: { flexDirection: 'row', gap: 8, marginTop: 8 },
  coachNoteText: { flex: 1 },
});
