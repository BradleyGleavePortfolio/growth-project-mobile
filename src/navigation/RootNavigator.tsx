import React, { useEffect, useState, useRef } from 'react';
import { Linking, AppState, View } from 'react-native';
import { logger } from '../utils/logger';
import { triggerSync as triggerWorkoutSync } from '../offline';
import {
  NavigationContainer,
  DefaultTheme,
  LinkingOptions,
  getStateFromPath,
  createNavigationContainerRef,
} from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { prefsStorage } from '../storage/mmkv';
import AuthNavigator from './AuthNavigator';
import ClientNavigator from './ClientNavigator';
import CoachNavigator from './CoachNavigator';
import CoachWizardNavigator from './CoachWizardNavigator';
// B14 (CONSULT-ALL-M-133): the lean flow is no longer mounted; every new
// client gets the consultation. LEAN-CUT-133 deletes the lean files.
import ConsultationOnboardingNavigator from './ConsultationOnboardingNavigator';
import OfflineBanner from '../components/OfflineBanner';
import { ScreenArea } from '../ui/layout/ScreenArea';
import ForegroundNotificationBanner from '../components/ForegroundNotificationBanner';
import { authEvents } from '../utils/authEvents';
import { secureStorage } from '../services/secureStorage';
import { Colors } from '../constants/colors';
import { useNetworkStatus, isEffectivelyOnline } from '../hooks/useNetworkStatus';
import { useFoodLogQueueSync } from '../hooks/useFoodLogQueueSync';
import { useGroceryChangesSync } from '../hooks/useGroceryChangesSync';
import { useClientNotesSync } from '../hooks/useClientNotesSync';
import { usePictures } from '../hooks/usePictures';
import { isScreenshotMode } from '../screenshots';
// v1-5 Community tab deep-link gate. The CommunityTab link is registered ONLY
// when featureFlags.communityTab is true; when the flag is OFF the spread below
// contributes nothing, so no `tgp://community*` route exists in the parser.
import { featureFlags } from '../config/featureFlags';
import { firstWinApi, WinType } from '../services/firstWinApi';
import Day1WinScreen from '../screens/client/Day1WinScreen';
import PackageSelectionSheet from '../components/PackageSelectionSheet';
import { signOut } from '../services/authActions';
import { DunningLockoutProvider } from '../entitlements/dunning/DunningLockoutProvider';
// S6-P1: identity boundary for the persisted React Query cache. Mounted
// inside NavigationContainer around the per-auth-state navigator so the
// container, its ref and the deep-link replay behaviour are untouched.
import { PersistedQueryCacheGate } from '../services/PersistedQueryCacheGate';
import api, { authApi } from '../services/api';
// Phase 11 Track 9 — Support Inbox: init Crisp and sync identity on login
import { initCrisp, syncCrispIdentity } from '../services/support/crisp.service';
import { identify as analyticsIdentify } from '../lib/analytics';
// Reconcile: if the lean onboarding completed but we never confirmed a 200
// from PUT /profile (offline at finish, etc.), retry once on app open.
import { useLeanOnboardingReconcile } from '../hooks/useLeanOnboardingReconcile';
import { followCoachHaptics } from '../ui/haptics/haptics.service';

// Phase 7A: 'day1win' is inserted between onboarding and the main client
// navigator. On first cold start after onboarding the app checks
// GET /me/first-win/status; if incomplete the Day1WinScreen is shown once.
// 'coach_wizard' — shown when GET /coach/onboarding returns is_complete:false.
// 'package_prompt' — PackageSelectionSheet, at most once per 24h (lib/packagePromptGate).
type AuthState =
  | 'loading'
  | 'unauthenticated'
  | 'onboarding'
  | 'day1win'
  | 'coach_wizard'
  | 'coach'
  | 'package_prompt'
  | 'student'
  // NAME-ASK-M: a client or coach with no real name on file is asked for it, at most once per open of the app.
  | 'name_ask'
  // AGEGATE16: a client with no date of birth on file confirms 16 or older once.
  | 'age_check'
  // START-HANG-134 (B37): a startup read on this phone did not answer in time.
  | 'startup_error';

// Audit fix CR-1: Supabase password-recovery emails carry the
// access_token + refresh_token pair in the URL fragment (after `#`).
// React Navigation's linking parser only reads query params (after
// `?`). `fragmentToQuery` hoists the fragment into the query string
// for the reset-password path so the ResetPassword screen receives
// the tokens via `route.params`. See navigation/deepLinkUtils.ts.
import { emailVerifiedPath, fragmentToQuery } from './deepLinkUtils';
import { readUserCache, readUserCacheSync, clearUserCache, patchUserCache } from '../lib/userCache';
import { clientAgeConfirmed, onAgeConfirmationRequired } from '../lib/ageGate';
import { AgeCheckNavigator } from '../screens/consultation/AgeCheckScreen';
import NameAskNavigator from './NameAskNavigator';
import { lacksName, readServerName } from '../lib/nameAsk';
import { EntitlementProvider } from '../entitlements/EntitlementProvider';
import { packagePromptDueAtStart } from '../lib/packagePromptGate';
import {
  attachPushNavigator,
  flushPendingPushTap,
  pushSessionFor,
  routeAppLink,
  setPushSession,
} from '../services/pushTapRouter';
import { isValidPackageShareToken } from '../utils/packageShare';
import { extractJoinPathCode, writePendingInviteCode } from '../lib/pendingInviteCode';
import {
  hasOnboardingDoneMark, keepOnboardingDone, noteOnboardingShown, profileOnboardingCompleted, refreshCachedProfile,
} from '../lib/profileOnboarding';
import { wasDay1WinSkipped } from '../lib/day1WinSkip';
import { createLatestRunGuard, isStartupTimeout, withStartupTimeout } from '../lib/startupTimebox';
import { readDraft as readCoachConsultDraft } from '../lib/coachConsultation/draft';
import { StartupErrorScreen, StartupPending } from '../components/StartupErrorScreen';
import { incomingLinkPath, isPublicLinkPath } from './incomingLinks';
import { openFood } from './openFood';

// A-2 helper. Convert `https://app.trygrowthproject.com/<path>` to its
// `tgp://<path>` equivalent so the post-signOut replay never escapes to
// Safari. Returns the input unchanged when it does not look like a
// known TGP host.
function rewriteHttpsToScheme(url: string): string {
  try {
    const u = new URL(url);
    if (
      u.protocol === 'https:' &&
      u.hostname === 'app.trygrowthproject.com'
    ) {
      // Drop the leading `/` so `tgp://<host-segment>/<rest>` mirrors the
      // intent-filter `host` + `pathPrefix` we declare in app.json.
      const path = (u.pathname + u.search + u.hash).replace(/^\//, '');
      return `tgp://${path}`;
    }
  } catch {
    // Malformed URL — replay verbatim; caller catches errors.
  }
  return url;
}

// Deep-link config — must match the Android intent filters and iOS
// associatedDomains entries declared in app.json. Both URL shapes route an
// invite code straight into the signup screen so the user only sees one form.
//
//   tgp://join/<code>
//   https://app.trygrowthproject.com/join/<code>
//   tgp://reset-password#access_token=...&refresh_token=...&type=recovery
//   com.growthproject.app://checkout/success?session_id=<sid>  (Stripe return)
//   com.growthproject.app://checkout/cancel                    (Stripe cancel)
// Exported for behavioral testing (R26): tests drive real URLs through
// `linking.getStateFromPath` and assert the resulting nav state, instead
// of grepping source. Not used by app code directly — RootNavigator
// passes `linking` to NavigationContainer below.
export const linking: LinkingOptions<Record<string, object | undefined>> = {
  // `com.growthproject.app://` is the Stripe Checkout return scheme minted by
  // packagesApi (com.growthproject.app://checkout/{success,cancel}) and the
  // app.json-registered scheme alongside `tgp`. The primary success path is
  // the in-app webview short-circuit, but a platform/browser/WebView fallback
  // can deliver the return through React Navigation's app-link path instead;
  // without this prefix that path would not route to CheckoutReturn and a paid
  // buyer could be stranded off the confirmation. See app.json `scheme` and
  // the CheckoutReturn screen config below.
  prefixes: ['tgp://', 'com.growthproject.app://', 'https://app.trygrowthproject.com'],
  filter(url) {
    const path = incomingLinkPath(url);
    // App routes use the role-aware queue below, never the auth receiver.
    return path !== null && (isPublicLinkPath(path) || isScreenshotMode());
  },
  getStateFromPath(path, options) {
    // Defense-in-depth: a tampered package share link should not be able to
    // resolve to PackageCheckoutScreen at all. We reject the route at the
    // navigator level so React Navigation treats it as "no match" — the
    // user lands on the default screen instead of an empty checkout view.
    // The screen-level guard remains as a fallback for in-app navigation.
    const pkgMatch = path.match(/^\/?p\/([^/?#]+)/i);
    if (pkgMatch) {
      // decodeURIComponent throws URIError on malformed sequences like
      // `%E0%A4%A`. Fail closed: any malformed external link is rejected
      // rather than allowed to crash the linking resolver.
      let decoded: string;
      try {
        decoded = decodeURIComponent(pkgMatch[1]);
      } catch {
        return undefined;
      }
      if (!isValidPackageShareToken(decoded)) {
        return undefined;
      }
    }
    // HUNT-01-124: the confirmation email's `tgp://verified#<session>` is
    // reduced to a token-free status before parsing (see deepLinkUtils).
    const verified = emailVerifiedPath(path);
    if (verified) return getStateFromPath(verified, options);
    const parsed = fragmentToQuery(path);
    // A link whose %-encoding does not decode is refused (Dependabot alerts 78 and 28).
    try {
      decodeURIComponent(parsed);
    } catch {
      return undefined;
    }
    return getStateFromPath(parsed, options);
  },
  config: {
    screens: {
      // Only the unauthenticated AuthNavigator owns the signup screen — once a
      // user is signed in, the linking config is effectively a no-op because
      // the matching screen is not mounted. That's fine: signed-in users can
      // attach an invite code via the in-app flow on RoleSelection.
      Welcome: 'welcome',
      Login: 'login',
      // P3-4 / R21: `tgp://auth/callback` is the Google OAuth redirect
      // URI declared in `src/utils/googleAuth.ts`. Day-to-day the URL
      // is consumed in-process by WebBrowser.openAuthSessionAsync and
      // never reaches the navigator. But if a stray click from outside
      // the auth-session flow arrives (re-opened email link, OS
      // handoff after the session has closed) the URL previously had
      // no screen mapping at all and the user landed nowhere.
      //
      // Mapping the path to the dedicated `AuthCallback` screen makes
      // the URL routable. The screen lives at
      // `src/screens/auth/AuthCallbackScreen.tsx` as an idempotent
      // landing stub — on mount it inspects the auth state and
      // re-bootstraps (authenticated) or resets to Login (not). It is
      // mounted in AuthNavigator under this route name (launch C10).
      AuthCallback: 'auth/callback',
      // HUNT-01-124: sign-up confirmation return (backend emailRedirectTo
      // default `tgp://verified`). Without this entry the link opened the
      // app with no confirmation and no next step.
      EmailVerified: {
        path: 'verified',
        parse: {
          status: (v: string) => (v === 'link_problem' ? 'link_problem' : 'confirmed'),
        },
      },
      CreateAccount: {
        path: 'join/:invite_code?',
        parse: { invite_code: (v: string) => v },
      },
      // Email Pipeline v1 — public accept entry point. Both the custom
      // scheme (tgp://invite/accept/:token) and universal link
      // (https://app.trygrowthproject.com/invite/accept/:token) resolve
      // to this screen when the user is unauthenticated. RootNavigator's
      // foreground URL guard (below) handles the signed-in case by
      // routing it through the same path after signOut where required.
      AcceptInvite: {
        path: 'invite/accept/:token',
        parse: { token: (v: string) => v },
      },
      // Audit fix CR-1: handler for the Supabase password-recovery
      // deep link. fragmentToQuery() above hoists the URL fragment
      // into the query string so React Navigation can parse the
      // access_token + refresh_token pair into route.params.
      ResetPassword: {
        path: 'reset-password',
        parse: {
          access_token: (v: string) => v,
          refresh_token: (v: string) => v,
        },
      },
      // Screenshot-mode-only deep links into authenticated tabs/stacks. They
      // are inert in production because the harness gates ClientNavigator
      // mounting on a seeded demo user — no real session ever has these
      // routes reachable from a `tgp://` URL. The cast is needed because the
      // generic `Record<string, object | undefined>` linking type does not
      // know about the nested `screens` config — we accept the cast here
      // rather than threading a precise nav param tree through this module.
      ...(isScreenshotMode()
        ? ({
            Home: 'home',
            // RECIPES-FOOD-M: Food's own stack; a page opened over the day keeps it beneath.
            Log: { initialRouteName: 'FoodDay', screens: { FoodDay: 'log', Recipes: 'recipes' } },
          } as Record<string, unknown>)
        : {}),
      // MoreTab linking — combines:
      //   • PackageCheckout (`tgp://p/:token`), a coach's package link in the app.
      //     The web link (/p/:token) stays in the browser on both phones. The
      //     `parse` rejects malformed/oversized/path-like tokens so garbage
      //     from a tampered link never reaches the screen or any API path
      //     interpolation. PackageCheckoutScreen still validates at mount
      //     as defense-in-depth.
      //   • Screenshot-mode deep links (only mounted in screenshot harness).
      //   • Stripe Checkout return route. Stripe redirects to the
      //     com.growthproject.app scheme minted by packagesApi:
      //       com.growthproject.app://checkout/success?session_id=cs_xxx (paid)
      //       com.growthproject.app://checkout/cancel                    (canceled)
      //     The primary path is the in-app webview short-circuit; this
      //     navigator config is the app-link fallback. The return screen
      //     confirms the session against the backend before celebrating.
      // v1-5 Community deep link — gated by featureFlags.communityTab (default
      // OFF). When the flag is OFF this spread adds nothing, so the
      // `tgp://community` / universal `community` path is NOT registered.
      ...(featureFlags.communityTab
        ? ({
            CommunityTab: {
              path: 'community',
              screens: {
                CommunityTab: 'home',
                CommunityThread: 'thread/:postId',
                CommunityDmThread: 'dm/:recipientId',
              },
            },
          } as Record<string, unknown>)
        : {}),
      MoreTab: {
        screens: {
          PackageCheckout: {
            path: 'p/:shareToken',
            parse: {
              shareToken: (v: string) => (isValidPackageShareToken(v) ? v : ''),
            },
          },
          ...(isScreenshotMode()
            ? {
                ClientDailyMealPlan: 'plan',
                Progress: 'progress',
                Fast: 'fast',
              }
            : {}),
          // OR-110-2: native card update. The dunning emails link to
          // https://app.trygrowthproject.com/billing/update-card (a universal
          // link: the backend AASA lists the path, app.json registers the
          // Android filter); the backend's in-app blocker uses
          // tgp://billing/update. Reachable while locked.
          UpdateCard: {
            path: 'billing/update-card',
            alias: ['billing/update'],
          },
          // A6 (AUTHB-05): a cloud tracker's sign-in return. The in-app
          // sign-in window normally takes it; when Android hands it to the
          // app (also after a restart), Connections finishes the link.
          Connections: 'wearables/connected',
          CheckoutReturn: {
            path: 'checkout/:outcome',
            parse: {
              outcome: (v: string) => (v === 'cancel' ? 'cancel' : 'success'),
              session_id: (v: string) => v,
            },
          },
        },
      } as unknown as Record<string, unknown>,
    },
  },
};

// Module-level navigation ref so RootNavigator can imperatively route into
// ClientNavigator after Day1WinScreen completes. Only used for the Day 1 Win
// hand-off; other navigation continues to flow through props/hooks.
const navigationRef = createNavigationContainerRef<Record<string, object | undefined>>();
(globalThis as any).__nav = navigationRef; // throwaway: the walk through every page

// S-DUNNING: the payment-lockout state needs the focused route (it steps
// aside on the screens a locked client can still use) and the three
// reachable destinations. Module-level so the provider's subscriptions stay
// stable across renders.
function currentRouteName(): string | undefined {
  return navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
}

function subscribeToRouteChanges(listener: () => void): () => void {
  return navigationRef.addListener('state', listener);
}

function openDataExport(): void {
  if (navigationRef.isReady()) navigationRef.navigate('MoreTab', { screen: 'DataExport', initial: false });
}

function openDeleteAccount(): void {
  if (navigationRef.isReady()) navigationRef.navigate('MoreTab', { screen: 'DeleteAccount', initial: false });
}

function openUpdateCard(params: { autostart: boolean; surface: string }): void {
  if (navigationRef.isReady()) {
    navigationRef.navigate('MoreTab', { screen: 'UpdateCard', params: { autostart: params.autostart }, initial: false });
  }
}

/**
 * B-REV-1: per-user marker that this client was sent to the standard (lean)
 * onboarding by an earlier build. Read only for a client who finished that
 * flow (they may still choose a first win); cleared when a client who never
 * finished it is sent to the consultation instead (B14).
 */
const STANDARD_ONBOARDING_KEY = 'onboarding_standard_path';
/** ONB-SWEEP-SOL-135 B2: limit for the coach's own phone draft read at start. */
export const COACH_DRAFT_READ_MS = 2000;

function signOutFromLockout(): void {
  signOut().catch((err: unknown) => {
    logger.warn('RootNavigator', 'sign out from payment lockout failed', err);
  });
}

// Extract the accept-invite token from a deep link URL. Returns null when
// the URL is not an accept-invite link OR the token cannot be parsed.
// Kept as a pure helper so RootNavigator's URL handler and the replay
// effect can dedupe against the same token without re-parsing. Exported
// for direct unit testing of the token-extraction contract.
export function extractAcceptInviteToken(url: string): string | null {
  const path = incomingLinkPath(url);
  const m = path?.match(/^invite\/accept\/([^/?#]+)(?:[?#]|$)/i);
  if (!m || !m[1]) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

export default function RootNavigator() {
  // START-HANG-134 (B35): bootstrapAuth commits through its latest-run guard;
  // setAuthStateNow is for the user-driven transitions outside it.
  const [authState, setAuthStateNow] = useState<AuthState>('loading');
  const [bootGuard] = useState(createLatestRunGuard);
  // NAME-ASK-M: accounts the name page was closed for in this open of the app; the next open asks again.
  const [nameAskedFor] = useState(() => new Set<string>());

  // Push-tap routing: hand the container ref to pushTapRouter once. The
  // session effect below (after sessionUserId is declared) tells the router
  // exactly when an app navigator is mounted and for which user, so a held
  // tap is delivered only into the account and navigator it belongs to.
  useEffect(() => attachPushNavigator(navigationRef), []);
  // S6-P1: the COMMITTED bootstrap identity that authorizes restoring a
  // user's persisted query cache — token present AND cached user readable AND
  // no pending role selection. `undefined` = bootstrap outcome unknown (gate
  // holds, touches nothing); `null` = committed logged-out; string = user id.
  // Set on every bootstrap outcome, including the failure paths.
  const [sessionUserId, setSessionUserIdNow] = useState<string | null | undefined>(undefined);
  // APP-OPENS-M-2: the page the gate falls back to starts the gate anew too; the same person alone would change nothing.
  const [gateRound, setGateRound] = useState(0);
  useEffect(() => {
    // Audit #304 (Sol B3, Opus C3): explicit session state, not route names.
    setPushSession(pushSessionFor(authState, sessionUserId));
    const t = setTimeout(() => flushPendingPushTap(), 0);
    return () => clearTimeout(t);
  }, [authState, sessionUserId]);
  // LEGAL-03 / PRIV-06: analytics start only for a committed signed-in
  // session (sign-in needs the Terms and Privacy Policy agreement). This
  // covers a cold start of a signed-in user; the sign-in screens identify on
  // sign-in, and sign-out stops analytics (src/lib/analytics.ts).
  useEffect(() => {
    if (sessionUserId) analyticsIdentify(sessionUserId);
  }, [sessionUserId]);
  // COACH-SETTINGS-2-M: the pages of a coach play haptics by the coach's own switch, all others by the client's.
  const coachInside = authState === 'coach' || authState === 'coach_wizard' ? sessionUserId ?? null : null;
  useEffect(() => { void followCoachHaptics(coachInside); }, [coachInside]);
  const pendingDay1Target = useRef<WinType | null>(null);
  const selectedDay1Target = useRef<{ winType: WinType; userId: string } | null>(null);
  const [day1SavedWin, setDay1SavedWin] = useState<{ winType: WinType; userId: string } | undefined>();
  // Deep-link replay state for the public accept-invite path. When a
  // signed-in user clicks an accept-invite URL we sign them out and then
  // navigate to AcceptInvite ONLY after authState flips to
  // 'unauthenticated' AND the NavigationContainer is ready. Using a state
  // value (not a timer) eliminates the race the audit flagged.
  const [pendingAcceptUrl, setPendingAcceptUrl] = useState<string | null>(null);
  // The reset-password flow follows the same pattern.
  const [pendingResetUrl, setPendingResetUrl] = useState<string | null>(null);
  // Once we have routed (or are about to route) an accept-invite token,
  // record it here so a duplicate URL event — from a cold-start initial
  // URL AND a foreground url listener, or from React Navigation's own
  // linking pass following our imperative navigate — cannot double-fire
  // the public accept call. Tokens are single-use; a second POST would
  // surface a misleading "already accepted" to the user.
  const consumedAcceptTokenRef = useRef<string | null>(null);
  // Tracks an in-flight signed-in replay token (sign-out → AcceptInvite).
  // Why: a duplicate URL event arriving while sign-out is in progress
  // hits the unauthenticated branch and would otherwise mark the token
  // consumed before the pending-replay effect has navigated — stranding
  // the user on the auth stack.
  const pendingAcceptTokenRef = useRef<string | null>(null);

  // Initialise the Crisp SDK once at app start. Safe to call before auth
  // resolves — configure() only registers the website ID and does not
  // start a session until the chat overlay is opened.
  useEffect(() => {
    initCrisp();
  }, []);

  // Best-effort retry of the lean → backend sync. No-ops unless the user
  // finished onboarding AND we never confirmed a successful PUT /profile.
  // Disabled in screenshot mode where there is no backend.
  useLeanOnboardingReconcile(!isScreenshotMode());

  useEffect(() => {
    bootstrapAuth();
    const unsubscribe = authEvents.onAuthChange(bootstrapAuth);
    return unsubscribe;
  }, []);

  // AGEGATE16: a client route refused for a missing age confirmation (the
  // server rule) opens the age step from inside the client app. Setup and
  // the coach app are never interrupted.
  // FIXAGE2 R7: "a client whose latest known date of birth is not a confirmed
  // 16+ date never enters the client app from a cache." The refusal is the
  // latest answer: the cached date is cleared (so no cold start trusts it),
  // and a client bootstrap past its age check commits nothing after it.
  // NAME-ASK-2-M: after the name question that bootstrap runs behind the question's own page, not `loading`.
  // SIGNED-IN-STAYS-IN-M: after a sign-in it runs in `unauthenticated`, behind the waiting view (enteringApp).
  const clientPastAgeCheck = useRef(false);
  const appJustOpened = useRef(true); // SPEED-13: until the first start has run
  useEffect(
    () =>
      onAgeConfirmationRequired(() => {
        // AGE-RECORD-M: only the refused account's date, also when another one signs in during the read.
        const refused = readUserCacheSync();
        void readUserCache()
          .then((u) =>
            u?.role === 'student' && (!refused || u.id === refused.id)
              ? patchUserCache({ profile: { date_of_birth: null } })
              : undefined,
          )
          .catch((err: unknown) => logger.warn('RootNavigator', 'cached date of birth not cleared', err));
        const booting = clientPastAgeCheck.current;
        if (booting) bootGuard.begin();
        setAuthStateNow((s) =>
          s === 'student' || s === 'package_prompt' || s === 'day1win' ||
          ((s === 'loading' || s === 'name_ask' || s === 'unauthenticated') && booting) ? 'age_check' : s,
        );
      }),
    [],
  );

  // Root-level deep-link guard.
  //
  // The React Navigation `linking` config above only routes URLs to screens
  // that are currently mounted. When the user is authenticated, the
  // AuthNavigator stack (which owns ResetPassword and CreateAccount) is not
  // mounted, so a `tgp://reset-password#…` or `https://app.../join/<code>`
  // arriving from a real link click is silently dropped.
  //
  // For reset-password: the Supabase recovery flow assumes the *recipient*
  // owns the inbox; if a different signed-in user clicks the link, we must
  // sign them out first so the link's access_token actually replaces their
  // session. We force signOut() and re-deliver the URL — once the auth state
  // flips to unauthenticated, AuthNavigator's linking config picks it up.
  //
  // For invite links: a signed-in user already has a coach (or doesn't need
  // one). We do not auto-attach the new code — silently re-pairing the user
  // is the wrong behavior — but we record it on the screen-less path so the
  // RoleSelection / settings flow can surface it later. Today that is a
  // no-op marker in AsyncStorage; the in-app attach flow remains the
  // canonical entry point. The bare invite path still works for
  // unauthenticated users via the linking config. A signed-in coach gets
  // their own invite codes instead, and no code is kept (FIX-1104-1).
  useEffect(() => {
    const handleUrl = async (url: string | null | undefined) => {
      if (!url) return;
      const path = incomingLinkPath(url);
      if (path === null) return;
      if (!isPublicLinkPath(path)) {
        if (!isScreenshotMode()) routeAppLink(path);
        return;
      }
      // Strip query/fragment for path matching.
      const pathname = path.split(/[?#]/, 1)[0];
      const isReset = pathname === 'reset-password';
      const isInvite = /^join\/[^/]+$/.test(pathname);
      // Email Pipeline v1 — public accept link. Distinct from `/join/<code>`
      // (signup-gating code) because it carries a single-use accept token
      // and must POST to /invites/accept on landing. We treat it the same
      // way as a reset link: force signOut so the public AcceptInvite
      // screen mounts cleanly, then replay the URL to AuthNavigator.
      const isAcceptInvite = /^invite\/accept\/[^/]+$/.test(pathname);

      if (!isReset && !isInvite && !isAcceptInvite) return;

      // For accept-invite URLs, dedupe against the consumed-token ref
      // BEFORE doing any work. A cold-start URL event and a foreground
      // url-listener event can both fire for the same link, and once we
      // imperatively navigate to AcceptInvite the screen itself is the
      // source of truth for the network call. Re-recording the same
      // token would either redundantly re-mount AcceptInvite or, in the
      // legacy Linking.openURL replay path, loop indefinitely.
      if (isAcceptInvite) {
        const token = extractAcceptInviteToken(url);
        if (token && consumedAcceptTokenRef.current === token) {
          return;
        }
      }

      const authed = await secureStorage.getItem('supabase_token');
      if (!authed) {
        // Unauthenticated → React Navigation's native `linking` config
        // already routes the URL to AcceptInvite (or ResetPassword) when
        // AuthNavigator mounts. We intentionally do NOT stash the URL
        // here: a second imperative navigate would either mount the
        // single-use accept screen twice or, under the legacy
        // Linking.openURL replay, loop forever. Mark the accept token as
        // consumed so any duplicate URL event arriving later (cold-start
        // vs foreground listener) is dropped.
        if (isAcceptInvite) {
          const token = extractAcceptInviteToken(url);
          // Do NOT mark consumed if this token is the in-flight signed-in
          // replay: the pending-replay effect still needs to navigate.
          if (token && pendingAcceptTokenRef.current !== token) {
            consumedAcceptTokenRef.current = token;
          }
        }
        return;
      }

      if (isReset || isAcceptInvite) {
        // Stash the URL FIRST, then force sign-out. The
        // `pendingAcceptUrl`/`pendingResetUrl` watcher below replays the
        // URL only once authState has flipped to 'unauthenticated' AND
        // the NavigationContainer ref reports ready — preventing the
        // race where the prior authed navigator is still mounted when
        // the replay fires.
        if (isAcceptInvite) {
          const token = extractAcceptInviteToken(url);
          if (token) pendingAcceptTokenRef.current = token;
          setPendingAcceptUrl(url);
        } else {
          setPendingResetUrl(url);
        }
        await signOut();
        return;
      }

      if (isInvite) {
        const code = extractJoinPathCode(url);
        const role = (await readUserCache())?.role;
        if (role === 'coach' || role === 'owner') {
          routeAppLink('coach/invite-codes');
        } else if (code) {
          // Stash the inbound code through the single pendingInviteCode
          // helper so PendingInviteBanner (Home) actually sees it. The old
          // code wrote `pending_invite_code:<scope>` while the reader used
          // the bare key, so deep-link codes were never surfaced.
          // R15: the key is wiped on sign-out (authActions
          // ASYNC_SIGN_OUT_KEYS includes `pending_invite_code`, and the
          // `pending_invite_code:` prefix sweep still clears old variants).
          // B2: the write notifies subscribers, so an already-mounted
          // PendingInviteBanner repaints without an auth reboot.
          await writePendingInviteCode(code);
        }
      }
    };

    // Cold-start URL.
    Linking.getInitialURL().then(handleUrl).catch(() => {});
    // Foreground URL events.
    const sub = Linking.addEventListener('url', (event) => {
      void handleUrl(event.url).catch((err) => logger.error('RootNavigator', 'handleUrl failed', err));
    });
    return () => {
      sub.remove();
    };
  }, []);

  // Pending accept/reset URL replay.
  //
  // Fires after `authState === 'unauthenticated'` so the AuthNavigator
  // stack is guaranteed to be mounted. We waitFor `navigationRef.isReady()`
  // before replaying — on slow devices the container can lag the auth
  // flip by a frame or two.
  //
  // Accept-invite replay uses an imperative `navigationRef.navigate()`
  // call — NOT `Linking.openURL(url)` — so it does not re-enter the
  // foreground URL handler. The previous implementation's openURL replay
  // could loop because the foreground handler would re-record the same
  // pendingAcceptUrl on every replay; the consumed-token ref below adds
  // a belt-and-braces guard against duplicate consumption.
  useEffect(() => {
    if (authState !== 'unauthenticated') return;
    if (!pendingAcceptUrl && !pendingResetUrl) return;
    let cancelled = false;
    const tryReplay = () => {
      if (cancelled) return;
      if (!navigationRef.isReady()) {
        requestAnimationFrame(tryReplay);
        return;
      }
      if (pendingAcceptUrl) {
        const url = pendingAcceptUrl;
        const token = extractAcceptInviteToken(url);
        // Clear pending state regardless — we never want this URL to
        // sit around for a second replay pass.
        setPendingAcceptUrl(null);
        if (!token) {
          pendingAcceptTokenRef.current = null;
          return;
        }
        if (consumedAcceptTokenRef.current === token) {
          pendingAcceptTokenRef.current = null;
          return;
        }
        consumedAcceptTokenRef.current = token;
        pendingAcceptTokenRef.current = null;
        try {
          const nav = navigationRef as unknown as {
            navigate: (name: string, params?: object) => void;
          };
          nav.navigate('AcceptInvite', { token });
        } catch {
          // Navigation can fail in tests / screenshot mode; the
          // consumed-token ref still prevents a re-entry.
        }
      } else if (pendingResetUrl) {
        const url = pendingResetUrl;
        setPendingResetUrl(null);
        // Reset-password still relies on the URL fragment carrying the
        // Supabase access_token + refresh_token pair, so we keep the
        // openURL re-entry here. ResetPassword is not single-use and
        // not at risk of the same double-consume bug accept-invite has.
        Linking.openURL(url).catch(() => {});
      }
    };
    tryReplay();
    return () => {
      cancelled = true;
    };
  }, [authState, pendingAcceptUrl, pendingResetUrl]);

  // Foods saved offline are sent at sign-in / cold start, when the network
  // returns and when the app returns to the foreground; the day on screen
  // then reloads so they appear (useFoodLogQueueSync).
  const network = useNetworkStatus();
  useFoodLogQueueSync(authState === 'student', isEffectivelyOnline(network));
  useGroceryChangesSync(authState === 'student', isEffectivelyOnline(network));
  useClientNotesSync(authState === 'coach', isEffectivelyOnline(network));
  usePictures(authState === 'student' || authState === 'coach');
  const wasOnlineRef = useRef<boolean>(true);
  useEffect(() => {
    const online = isEffectivelyOnline(network);
    if (online && !wasOnlineRef.current) {
      // W-2 fix: also reconcile the workout-log sync queue when we cross
      // offline → online. Without this, pending rows written while the app
      // was offline stay 'pending' forever because the only call site for
      // triggerSync() was ActiveWorkout.onSuccess (which itself doesn't
      // fire when the original POST failed).
      triggerWorkoutSync().catch(() => {/* non-fatal */});
    }
    wasOnlineRef.current = online;
  }, [network.isOnline, network.isInternetReachable]);

  // W-2 fix continued: also reconcile the workout-sync queue on background
  // → active foreground transitions and on an auth-state change (login,
  // logout-then-login). These are the other moments at which a pending row
  // may finally have a route to the server. We listen to the generic
  // onAuthChange because every login screen path fires the unnamed
  // `authEvents.emit()` after writing user_data — `emit('login')` is not
  // emitted by all screens today.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        triggerWorkoutSync().catch(() => {/* non-fatal */});
      }
    });
    const unsubAuth = authEvents.onAuthChange(() => {
      triggerWorkoutSync().catch(() => {/* non-fatal */});
    });
    return () => {
      sub.remove();
      unsubAuth();
    };
  }, []);

  const bootstrapAuth = async () => {
    const firstStart = appJustOpened.current;
    appJustOpened.current = false;
    // START-HANG-134 (B35): latest bootstrap wins. A run overtaken by a newer
    // one (an auth event during a cold start, or Try again) commits nothing,
    // so a slow earlier run can never overwrite the newer outcome.
    const isLatest = bootGuard.begin();
    clientPastAgeCheck.current = false;
    const setAuthState = (next: AuthState) => {
      if (isLatest()) setAuthStateNow(next);
    };
    const setSessionUserId = (next: string | null) => {
      if (isLatest()) setSessionUserIdNow(next);
    };
    try {
      // secureStorage.getItem migrates any legacy AsyncStorage token into
      // SecureStore on first read, so existing users stay logged in.
      // B37: this phone's stored session, account and role flag share one time
      // limit; no answer shows the calm startup error (the session is kept).
      const [token, parsedUser, needsRoleSelection] = await withStartupTimeout(
        Promise.all([
          secureStorage.getItem('supabase_token'),
          readUserCache(),
          AsyncStorage.getItem('needs_role_selection'),
        ]),
        'stored session',
      );

      if (!token || !parsedUser) {
        setSessionUserId(null);
        setAuthState('unauthenticated');
        return;
      }

      // Role selection not done yet — stay in auth flow
      if (needsRoleSelection === 'true') {
        setSessionUserId(null);
        setAuthState('unauthenticated');
        return;
      }

      let user = null;
      try {
        user = parsedUser;
      } catch (err) {
        logger.warn('RootNavigator', 'non-fatal', err);
        await clearUserCache();
        setSessionUserId(null);
        setAuthState('unauthenticated');
        return;
      }
      // Committed identity: token + valid cached user + no role selection.
      // A cached user without a string id cannot own a persisted cache key.
      setSessionUserId(typeof parsedUser.id === 'string' && parsedUser.id.trim() ? parsedUser.id : null);
      const role = user?.role;
      // AGE-RECORD-M: this start may wait for an answer while its person signs out and the next one signs in. What it
      // writes after a wait (the birth date, the setup flag, the support identity, the coach's setup row) is written
      // only while this phone still holds this account. The page it opens has its own guard (isLatest).
      const held = () => {
        const now = readUserCacheSync();
        return now !== null && now.id === parsedUser.id;
      };

      // B-391-1: the owner account runs the platform from the coach app (Settings > Owner > Featured coach).
      // The coach routes accept role owner (RolesGuard owner bypass, CoachGuard, CoachOrOwnerGuard,
      // SubscriptionGuard), and an owner has no coach setup, so the coach onboarding wizard is skipped.
      if (role === 'owner') {
        setAuthState('coach');
        return;
      }

      // NAME-ASK-M: decided from what this phone already holds. A person with a name goes on as before.
      const askName = lacksName(user) && !nameAskedFor.has(user.id);

      if (role === 'coach') {
        // Sync Crisp identity so operators see the coach's account in the dashboard.
        if (held()) {
          syncCrispIdentity({
            // #306 r4 (Sol A2-R3): the server user id decides session ownership.
            userId: typeof user.id === 'string' ? user.id : undefined,
            email: user.email ?? '',
            displayName: user.name,
            role: 'coach',
          });
        }
        // SPEED-13: the server has called this account's setup done on this phone: in at once when the app opens. The round trip
        // below could only say so again, and with a weak signal Home stood still for it at every opening. Every later start (a sign-in,
        // the app in front again) still asks, and so does one for a coach with no name here. Sign-out removes the mark (authActions).
        const setupMark = typeof user.id === 'string' && user.id ? `coach.onboarding.is_complete:${user.id}` : null;
        const readMark = async () => (setupMark ? prefsStorage.getStringAsync(setupMark) : undefined);
        if (firstStart && !askName && (await withStartupTimeout(readMark(), 'coach setup mark', COACH_DRAFT_READ_MS).catch(() => undefined)) === 'true') {
          setAuthState('coach');
          return;
        }
        // Check coach onboarding wizard gate.
        // Backend contract: 404 means the wizard row has not been initialised
        // yet, and the mobile client is expected to POST /coach/onboarding/start
        // before entering the wizard. Any other failure (network, 5xx) falls
        // through to the dashboard so a flaky API can never hard-block an
        // already-onboarded coach from reaching their clients.
        let setupReadFailed = false;
        // NAME-ASK-M: a coach in setup gives the name there (K1), so only a coach past setup is asked. This phone may
        // still hold the name from before setup, so for a coach with no name here (only) the server's is read beside
        // the setup read this start already waits for, for at most NAME_READ_MS; without its answer nobody is asked.
        const serverName = askName ? readServerName(user.id) : null;
        try {
          // B35: no answer within the startup limit fails open like a network error.
          const onboardingRes = await withStartupTimeout(
            api.get<{ is_complete: boolean }>('/coach/onboarding'),
            'coach setup',
          );
          const done = onboardingRes.data.is_complete;
          if (setupMark && held()) void (done === true ? prefsStorage.set(setupMark, 'true') : prefsStorage.delete(setupMark)).catch(() => undefined);
          if (done === false) {
            setAuthState('coach_wizard');
            return;
          }
          if ((await serverName) === 'nameless') {
            setAuthState('name_ask');
            return;
          }
        } catch (err) {
          const status = (err as { response?: { status?: number } })?.response?.status;
          if (status === 404) {
            // Wizard row missing — start it and enter the wizard.
            if (!held()) return; // the request would go out in the next person's name
            try {
              await withStartupTimeout(api.post('/coach/onboarding/start', {}), 'coach setup start');
              setAuthState('coach_wizard');
              return;
            } catch (startErr) {
              // If start fails too, fail open to the dashboard rather than
              // trap the coach behind an un-startable wizard.
              logger.warn('RootNavigator', 'onboarding/start failed', startErr);
              setupReadFailed = true;
            }
          } else {
            // Network / 5xx / unknown — fail open to coach dashboard.
            logger.warn('RootNavigator', 'non-fatal', err);
            setupReadFailed = true;
          }
        }
        // ONB-SWEEP-SOL-135 B2: a failed or stalled setup read does not mean
        // setup is finished. Before the dashboard fallback, a bounded read of
        // this coach's own phone draft (coach_consult_v1:<id>, written on every
        // answer, purged on completion) resumes an unfinished consultation;
        // its loader already falls back to that draft offline. No draft, or no
        // answer within 2 s (a phone read; a stalled setup read plus this one
        // stays under the 15 s loading ceiling): the dashboard, as before.
        const coachId = typeof user?.id === 'string' && user.id ? user.id : null;
        if (setupReadFailed && coachId) {
          const draft = await withStartupTimeout(readCoachConsultDraft(coachId), 'coach draft', COACH_DRAFT_READ_MS)
            .catch(() => null);
          if (draft) {
            setAuthState('coach_wizard');
            return;
          }
        }
        setAuthState('coach');
        return;
      }

      if (role === 'student') {
        // NAME-ASK-M: before the setup questions and the age step; no request comes before the page.
        if (askName) {
          setAuthState('name_ask');
          return;
        }
        // Check if onboarding quiz has been completed
        const onboardingDone = await withStartupTimeout(AsyncStorage.getItem('onboarding_complete'), 'onboarding flag');
        const profileDone = profileOnboardingCompleted(user?.profile);
        // PROFILE-CACHE-M: this account's own done mark on this phone, kept through sign-out (lib/profileOnboarding).
        const accountDone = await withStartupTimeout(hasOnboardingDoneMark(user?.id), 'onboarding flag');
        const standardKey =
          typeof user?.id === 'string' && user.id ? `${STANDARD_ONBOARDING_KEY}:${user.id}` : null;

        if (onboardingDone !== 'true' && !profileDone && !accountDone) {
          // B14 (owner decisions 27-28): every new client, with or without a
          // coach, gets the full consultation. GET /me/onboarding
          // consultation_available is no longer read here: an older server that
          // cannot finish it answers POST /complete with not_attached /
          // clinic_not_configured, and the consultation shows its calm server
          // state with Try again (prototype 44). A lean marker left by an earlier
          // build is cleared, so the consultation's finish is never followed by
          // the lean flow's first-win step.
          if (standardKey) {
            await withStartupTimeout(AsyncStorage.removeItem(standardKey), 'lean marker').catch((err: unknown) =>
              logger.warn('RootNavigator', 'standard onboarding marker not cleared', err),
            );
          }
          // PROFILE-CACHE-M: the start that finds this account done after these questions reads its profile once.
          noteOnboardingShown(user?.id);
          setAuthState('onboarding');
          return;
        }

        // Sync: if backend says done but AsyncStorage doesn't, fix it
        if ((profileDone || accountDone) && onboardingDone !== 'true' && held()) {
          await withStartupTimeout(AsyncStorage.setItem('onboarding_complete', 'true'), 'onboarding flag').catch(
            (err: unknown) => logger.warn('RootNavigator', 'onboarding flag not saved', err),
          );
        }

        // PROFILE-CACHE-M: a start whose cached profile says this account is done without its mark keeps the mark.
        // Just after the setup finish it also reads the account once (GET /auth/me, bounded), so the cached profile
        // Home and the age check read is the server's. No answer keeps the cached profile.
        // SIGNIN-MARK-FOLLOWUP-M: `onboarding_complete` alone (one flag for the phone, so another account may have left
        // it) never makes a mark: then only this account's own GET /auth/me answer does. The client goes on either way.
        if (!accountDone) {
          const fresh = await (profileDone ? keepOnboardingDone(user?.id) : refreshCachedProfile(user?.id));
          if (fresh) user = { ...user, profile: fresh };
        }

        // AGEGATE16 (owner #C8-UNDER18-B): every client confirms 16 or older
        // before entering. A client past setup with no date of birth on file
        // (any way in that skipped the consultation) is asked once.
        const ageConfirmed = await clientAgeConfirmed(
          user?.profile,
          // AGE-RECORD-M: a record that names another account says nothing about this one (as in lib/nameAsk).
          () => withStartupTimeout(authApi.me(), 'age check').then((res) => (res?.data?.id && res.data.id !== parsedUser.id ? {} : res)),
          async (dob) => {
            if (held()) await patchUserCache({ profile: { date_of_birth: dob } });
          },
        );
        if (!ageConfirmed) {
          setAuthState('age_check');
          return;
        }
        if (isLatest()) clientPastAgeCheck.current = true;

        // Consultation onboarding (flag on, Opus B-05): the consultation, its
        // plan reveal and Roman's tutorial replace the Day-1 flow and the
        // Day-1 win, so a client who finished it goes straight to the app.
        // A client who finished lean onboarding may still choose a first win,
        // but never has to complete a second onboarding flow.
        let standardPath = !featureFlags.consultationOnboarding;
        if (!standardPath && standardKey) {
          try {
            standardPath = (await withStartupTimeout(AsyncStorage.getItem(standardKey), 'lean marker')) === 'true';
          } catch (err) { logger.warn('RootNavigator', 'non-fatal', err); }
        }
        if (standardPath) {
          // Phase 7A: check if Day 1 Win has been completed. Fire-and-forget
          // error handling — if the API is unreachable, skip the win screen and
          // go straight to the client app. The screen can be shown on next boot.
          // A client who tapped "Skip for now" is not shown it again on every
          // open (lib/day1WinSkip); the server only records a tapped win.
          try {
            if (!(await withStartupTimeout(wasDay1WinSkipped(user?.id), 'first win skip'))) {
              // B35: no answer within the startup limit skips the win screen.
              const statusResponse = await withStartupTimeout(firstWinApi.getStatus(), 'first win');
              if (!statusResponse.data.completed) {
                setAuthState('day1win');
                return;
              }
            }
          } catch (err) { logger.warn('RootNavigator', 'non-fatal', err); }
        }

        // Sync Crisp identity so operators see the client's account in the dashboard.
        if (held()) {
          syncCrispIdentity({
            // #306 r4 (Sol A2-R3): the server user id decides session ownership.
            userId: typeof user.id === 'string' ? user.id : undefined,
            email: user.email ?? '',
            displayName: user.name,
            role: 'student',
          });
        }

        // PackageSelectionSheet, once per 24 h after it was last shown or
        // skipped; on iPhone also on first Home after the consultation (#161-5
        // op 1). Coached clients with no active plan only; the rule lives in
        // lib/packagePromptGate.ts.
        try {
          if (user?.id && (await withStartupTimeout(packagePromptDueAtStart(user.id), 'package prompt'))) {
            setAuthState('package_prompt');
            return;
          }
        } catch (err) { logger.warn('RootNavigator', 'non-fatal', err); }

        setAuthState('student');
        return;
      }

      // Token exists but no role yet
      setSessionUserId(null);
      setAuthState('unauthenticated');
    } catch (err) {
      logger.warn('RootNavigator', 'non-fatal', err);
      // B37: a read on this phone that never answered is not a sign-out: the
      // calm startup error offers Try again and the session is untouched.
      if (isStartupTimeout(err)) {
        setAuthState('startup_error');
        return;
      }
      setSessionUserId(null);
      setAuthState('unauthenticated');
    }
  };

  // NAME-ASK-M: the name page is done with (saved, a name was there already, or Not now): on with the start.
  const leaveNameAsk = () => {
    if (sessionUserId) nameAskedFor.add(sessionUserId);
    void bootstrapAuth();
  };

  // B37: Try again on the startup error runs the bootstrap again (latest wins).
  const retryStartup = () => {
    setAuthStateNow('loading');
    void bootstrapAuth();
  };

  // A card starts logging, not completion. The matching confirmed save
  // brings the client back to the existing Day One note surface.
  const handleDay1WinComplete = (target?: WinType) => {
    pendingDay1Target.current = target ?? null;
    selectedDay1Target.current = target && sessionUserId ? { winType: target, userId: sessionUserId } : null;
    setDay1SavedWin(undefined);
    setAuthStateNow('student');
  };

  const handleDay1Saved = (winType: WinType) => {
    if (selectedDay1Target.current?.winType !== winType || selectedDay1Target.current.userId !== sessionUserId) return;
    setDay1SavedWin(selectedDay1Target.current);
    selectedDay1Target.current = null;
    setAuthStateNow('day1win');
  };

  // Route only once the real logger navigator is ready, including after
  // the existing persisted-cache gate finishes restoring.
  const flushPendingDay1Target = () => {
    if (authState !== 'student' || !pendingDay1Target.current || !navigationRef.isReady()) return;
    if (selectedDay1Target.current?.userId !== sessionUserId) return;
    const target = pendingDay1Target.current;
    pendingDay1Target.current = null;
    try {
      const nav = navigationRef as unknown as {
        navigate: (name: string, params?: object) => void;
      };
      if (target === 'first_meal') {
        openFood(nav);
      } else if (target === 'first_checkin') {
        nav.navigate('Home', { screen: 'Habits' });
      } else if (target === 'logged_first_weight') {
        nav.navigate('MoreTab', { screen: 'Progress', initial: false });
      }
    } catch (err) {
      logger.warn('RootNavigator', 'non-fatal', err);
    }
  };

  // iOS coach-managed gate action (audit #304 B1): the client's thread with
  // their coach lives on the Home stack and is free server-side.
  const openCoachThread = (openCoachCode = false) => {
    try {
      const nav = navigationRef as unknown as {
        navigate: (name: string, params?: object) => void;
      };
      nav.navigate('Home', openCoachCode === true
        ? { screen: 'Messages', params: { openCoachCode: true } }
        : { screen: 'Messages' });
    } catch (err) { logger.warn('RootNavigator', 'non-fatal', err); }
  };

  // B35/B37: the loading view never spins forever. After STARTUP_CEILING_MS it
  // becomes the calm startup error (prototype 44); Try again runs the
  // bootstrap again, and a bootstrap that finishes meanwhile opens the app.
  if (authState === 'loading') {
    return <StartupPending onRetry={() => void bootstrapAuth()} />;
  }

  if (authState === 'startup_error') {
    return <StartupErrorScreen kind="device" onRetry={retryStartup} />;
  }

  // SIGNED-IN-STAYS-IN-M: a sign-in worked (the person is committed) and the first page is not known yet. Only the way
  // from the sign-in pages into the app is both: nobody is committed while they stand for a person who belongs there
  // (signed out, or at the role step), and with a page of the app open the state names that page.
  const enteringApp = authState === 'unauthenticated' && typeof sessionUserId === 'string';

  const savedWin = day1SavedWin?.userId === sessionUserId ? day1SavedWin?.winType : undefined;
  const showingSavedWin = authState === 'day1win' && !!savedWin;
  // Initial selection needs no navigator. After a save, keep the logger
  // mounted behind the note so Continue restores its meal and feedback.
  if (authState === 'day1win' && !savedWin) {
    return <Day1WinScreen onComplete={handleDay1WinComplete} />;
  }

  return (
    <View style={{ flex: 1 }}>
    <View style={{ flex: 1, display: showingSavedWin ? 'none' : 'flex' }}>
    <NavigationContainer
      ref={navigationRef}
      onReady={() => { flushPendingDay1Target(); flushPendingPushTap(); }}
      onStateChange={() => { flushPendingDay1Target(); flushPendingPushTap(); }}
      linking={linking}
      theme={{
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          background: Colors.background,  // bone — Wave 2 global bg
          card: Colors.background,
          text: Colors.textPrimary,        // ink
          border: 'rgba(176,141,87,0.2)',  // camel divider
        },
      }}
    >
      {/* OfflineBanner sits at the top of every auth state so users see the
          offline indicator regardless of which navigator is mounted. */}
      <OfflineBanner />
      {/* S6-P1: every navigator below renders only for the committed identity
          (or committed logged-out state) whose persisted cache has been
          restored/purged. The gate never remounts NavigationContainer; while
          it restores, no navigator is mounted, so navigationRef.isReady()
          stays false and the replay effects above keep waiting as before. */}
      <PersistedQueryCacheGate
        userId={sessionUserId}
        round={gateRound}
        renderRestoring={() => (
          <StartupPending
            testID="persisted-cache-pending"
            kind="device"
            onRetry={() => { setGateRound((n) => n + 1); void bootstrapAuth(); }}
          />
        )}
      >
      {/* OFFLINE-BAND-ROOT-M: every navigator draws in the screen area, under the band, with the area's own insets;
          the band, the restoring view and the push slip draw from the window's top and stay outside it. */}
      <ScreenArea>
      {enteringApp ? (
        // The start's own waiting view, never the sign-in pages again; it ends as at a cold start. No navigator is
        // mounted, so a link that needs the sign-in pages waits for them (navigationRef.isReady() above).
        <StartupPending onRetry={() => void bootstrapAuth()} />
      ) : authState === 'unauthenticated' ? (
        <AuthNavigator />
      ) : authState === 'onboarding' ? (
        // B14: the consultation for every new client; it has no skip-to-finish path.
        <ConsultationOnboardingNavigator />
      ) : authState === 'name_ask' ? (
        <NameAskNavigator
          key={sessionUserId}
          onDone={leaveNameAsk}
          onSignOut={signOutFromLockout}
          offline={!isEffectivelyOnline(network)}
        />
      ) : authState === 'age_check' ? (
        // AGEGATE16: the consultation's own date-of-birth question, once,
        // with the ways out (FIXAGE R4).
        <AgeCheckNavigator onConfirmed={() => authEvents.emit()} onSignOut={signOutFromLockout} />
      ) : authState === 'coach_wizard' ? (
        // New coach — onboarding wizard before full coach dashboard.
        <CoachWizardNavigator />
      ) : authState === 'coach' ? (
        <CoachNavigator />
      ) : authState === 'package_prompt' ? (
        // Re-surface the package sheet after 24h on top of the client app.
        // PackageSelectionSheet renders as a Modal so ClientNavigator underneath
        // is fully mounted and ready when the sheet is dismissed.
        <EntitlementProvider
          onOpenPlans={() => {
            try {
              const nav = navigationRef as unknown as {
                navigate: (name: string, params?: object) => void;
              };
              nav.navigate('MoreTab', { screen: 'ClientPackages', initial: false });
            } catch (err) { logger.warn('RootNavigator', 'non-fatal', err); }
          }}
          onMessageCoach={openCoachThread}
        >
          <DunningLockoutProvider
            enabled
            onMessageCoach={openCoachThread}
            onOpenDataExport={openDataExport}
            onOpenDeleteAccount={openDeleteAccount}
            onOpenUpdateCard={openUpdateCard}
            onSignOut={signOutFromLockout}
            getCurrentRouteName={currentRouteName}
            subscribeToRouteChanges={subscribeToRouteChanges}
          >
            <ClientNavigator onDay1Saved={handleDay1Saved} day1NoteVisible={showingSavedWin} />
          </DunningLockoutProvider>
          <PackageSelectionSheet
            visible
            recordShown
            onDismiss={() => setAuthStateNow('student')}
            onPaymentSuccess={() => setAuthStateNow('student')}
          />
        </EntitlementProvider>
      ) : (
        <EntitlementProvider
          onOpenPlans={() => {
            try {
              const nav = navigationRef as unknown as {
                navigate: (name: string, params?: object) => void;
              };
              nav.navigate('MoreTab', { screen: 'ClientPackages', initial: false });
            } catch (err) { logger.warn('RootNavigator', 'non-fatal', err); }
          }}
          onMessageCoach={openCoachThread}
        >
          <DunningLockoutProvider
            enabled
            onMessageCoach={openCoachThread}
            onOpenDataExport={openDataExport}
            onOpenDeleteAccount={openDeleteAccount}
            onOpenUpdateCard={openUpdateCard}
            onSignOut={signOutFromLockout}
            getCurrentRouteName={currentRouteName}
            subscribeToRouteChanges={subscribeToRouteChanges}
          >
            <ClientNavigator onDay1Saved={handleDay1Saved} day1NoteVisible={showingSavedWin} />
          </DunningLockoutProvider>
        </EntitlementProvider>
      )}
      </ScreenArea>
      {/* FOREGROUND-BANNER-M: a push received while open, over the client or coach app only (the states where
          the router delivers a tap), and inside the gate so not while a user's cache restores. */}
      {pushSessionFor(authState, sessionUserId).kind === 'app' ? <ForegroundNotificationBanner /> : null}
      </PersistedQueryCacheGate>
    </NavigationContainer>
    </View>
    {showingSavedWin ? (
      <Day1WinScreen onComplete={handleDay1WinComplete} savedWin={savedWin} />
    ) : null}
    </View>
  );
}
