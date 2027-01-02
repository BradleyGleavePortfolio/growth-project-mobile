// Standalone auth helpers that replace the deleted mock-SQLite auth store.
// Kept deliberately tiny: the backend JWT is the source of truth, and these
// helpers only touch AsyncStorage + the authEvents emitter.

import type { SessionFencePass } from './sessionFence';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { authEvents } from '../utils/authEvents';
import { usersApi } from './api';
import { secureStorage } from './secureStorage';
import { setSentryUser } from './sentry';
import {
  purgePersistedQueryCacheForAllUsers,
  retireAndDrainIdentityPersistences,
  settleAndClearQueryCache,
} from './queryClient';
import { reset as analyticsReset } from '../lib/analytics';
import { logger } from '../utils/logger';
import { clearUserCache, readUserCache, readUserCacheSync } from '../lib/userCache';
import { clearAllStorage, prefsStorage, cacheStorage } from '../storage/mmkv';
import {
  countQueuedWorkouts,
  deleteWorkoutLogsForUser,
  pushQueuedWorkouts,
} from '../offline/sync/sync-engine';
import { countWaterWeight, flush as flushFoodLogQueue, getQueueLength as foodQueueLength } from './foodLogQueue';
import { BROWSE_COPY_KEY_PREFIX } from '../utils/log/browseCache';
import { COACH_KEY_PREFIX, OUTBOX_KEY_PREFIX, outboxLength, releaseOutbox, sendOutboxBeforeSignOut } from './messageOutbox';
import { wipe as wipeChatPhotos } from './chatPhotos';
import './pickedPhotos'; // hears the 'logout' at the end and erases what the photo library left
import { signOutQueues } from './signOutQueues';
import { activeWorkoutSessionKey } from '../storage/activeWorkoutSession';
import { AUTOSAVE_MIRROR_KEY_PREFIX } from '../storage/autosaveMirror';
import { IMPORT_PAIRING_MIRROR_KEY_PREFIX } from '../storage/importPairingMirror';
import { IMPORT_OFFER_DECISION_KEY_PREFIX } from '../storage/importOfferDecision';
import { PHYSICIAN_LAST_KEY, PHYSICIAN_OK_KEY, PHYSICIAN_SENT_KEY, stopKeepingPhysicianAnswer } from '../storage/physicianOk';
import { OWN_DRAFT_PREFIX, loadOwnDraft } from '../storage/ownDraft';
import { hasWork } from '../utils/own/ownSteps';
import { retireOnDeviceStateAtSignOut } from './health/onDeviceState';
import { stopOnDeviceHealthWork } from './health/sessionFence';
import { LEGACY_DRAFT_PREFIX, purgeConsultationDraft } from '../lib/consultation/storage';
import { useCoachStore } from '../store/coachStore';
import { useGiving } from '../store/givingStore';
import { useClientStore } from '../store/clientStore';
import { useFastingStore } from '../store/fastingStore';
import { foregroundBannerStore } from '../store/foregroundBannerStore';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { resetCrispIdentity } from './support/crisp.service';
import { COACH_SIGNUP_UNCONFIRMED_KEY } from '../lib/coachSignupAttempt';
import { SIGNUP_ROLE_NOTICE_KEY } from '../lib/signupRoleNotice';
import { COACH_RECOVERY_GATE_KEY, ROLE_SELECTION_OWNER_KEY } from '../lib/roleSelectionGate';
import { DAY1_ANSWERS_KEY_PREFIX } from '../screens/day-one/answers';
import { firstPaymentSeenKey } from '../screens/coach/ed/firstPaymentGate';
import { ROMAN_JOIN_OFFER_KEY_PREFIX } from '../lib/romanJoinOffer';
import { onboardingDoneKey } from '../lib/profileOnboarding';
import { tutorialStorageKey } from '../tutorial/tutorialStorage';
import { useTutorialStore } from '../tutorial/tutorialStore';
import { communityTermsKey } from '../components/community/communityTerms';
import { tourCopyKey, useTourStore } from '../tour/tourStore';
import { briefOpenedKey } from '../screens/coach/brief/briefOpened';
import { deletionScheduledThisSession } from './deletionSchedule';
import { releaseAgeHolds } from '../lib/ageGate';
import { clearDisclaimerAcknowledgement } from '../lib/bloodworkDisclaimerHelper';
import { withStartupTimeout } from '../lib/startupTimebox';
import { NOTIF_CATEGORY_PREFS_KEY } from '../storage/notificationCategoryPrefs';
import { resetSettingsAtSignOut, SETTINGS_KEY as CLIENT_SETTINGS_KEY } from '../hooks/useSettings';

// Tokens live in SecureStore; everything else is plain AsyncStorage.
const SECURE_SIGN_OUT_KEYS = [
  'supabase_token',
  'supabase_refresh_token',
  // S14 (B-317-1): legacy provider-global on-device health cursors (pre-S14,
  // shared by every account on the phone). No longer read; removed here so
  // nothing from a previous account lingers.
  'healthkit_last_sync_at',
  'health_connect_last_sync_at',
  // FIRST-WEEK-M: who said that the physician's OK is there. It tells of a yes among the health questions.
  PHYSICIAN_OK_KEY,
  // PHYSICIAN-OFFLINE: whether that client still waits for it.
  PHYSICIAN_LAST_KEY,
  // OK-SEND: whose OK the server has.
  PHYSICIAN_SENT_KEY,
];
const ASYNC_SIGN_OUT_KEYS = [
  'user_data',
  'needs_role_selection',
  'onboarding_complete',
  // Raw AsyncStorage drafts are outside the MMKV namespaces cleared below.
  // Never let the next account inherit optional health answers, replay the
  // previous person's Day-1 goals, or see another coach's recent clients.
  'onboarding_data',
  'day_one_onboarding_state_v1',
  'tgp.recent_clients.v1',
  // Legacy global macro cache (no user suffix). Per-user macro_targets:<id>
  // keys are wiped via PER_USER_KEY_PREFIXES with the exact signing-out id.
  'macro_targets',
  // Foods saved before the account was known: the next sign-in would adopt them.
  'pending_food_logs_anonymous',
  'pending_email',
  'day_one_completed',
  // S14 (B-317-1): dormant Samsung Health cursor (provider-global, not read by
  // any screen); removed so it can never carry over to another account.
  'wearable:samsung-health:lastSyncAt',
  'lean_onboarding_done',
  'lean_onboarding_intent',
  'lean_onboarding_synced',
  'analytics_onboarding_completed_fired',
  'pending_invite_code',
  'pending_join_package.v1', // B-PACKAGE-135: an unpaid coach-code join belongs to this account
  // #306 r3: a pre-sign-in marker of an unconfirmed coach signup; never
  // carried to the next person on the device.
  COACH_SIGNUP_UNCONFIRMED_KEY,
  // #306 r4 (Sol C1): a signup role notice belongs to the person who signed
  // up; never shown to the next person on the device.
  SIGNUP_ROLE_NOTICE_KEY,
  // #306 r5: whose role-selection gate it is, and an unacknowledged Login
  // recovery notice; both belong to the person signing out.
  ROLE_SELECTION_OWNER_KEY,
  COACH_RECOVERY_GATE_KEY,
  // Pre-R15 global active workout session. Upgrading users may still have
  // a payload at this key from before the per-user namespace landed; if it
  // survives signOut, loadActiveWorkoutSession() on the next user will
  // migrate it into their namespace and surface the previous user's
  // working set. See audit #2 / R15.
  '@activeWorkoutSession/v1',
  // LS-908R2 B-R2-1 (STORE-B2): the notification category switches, the plan renewal offers yes among them.
  NOTIF_CATEGORY_PREFS_KEY,
  // SETTINGS-SIGNOUT-M: the client's units, water goal, alert switches and haptics (hooks/useSettings).
  CLIENT_SETTINGS_KEY,
];
// Prefixes whose every matching AsyncStorage key should be wiped on signOut.
// Per-user namespaced data lives behind these prefixes; without enumeration the
// per-user suffixed keys persist across sign-outs and a second user on the
// same device inherits them (R15 / R16).
const ASYNC_SIGN_OUT_PREFIXES = [
  'gp_coach_bio_',
  // Per-user in-progress workout sessions (R15). The active workout
  // persistence layer keys entries as `active_workout_session:<userId>`;
  // sweeping the prefix on signOut prevents a second user on the same
  // device from inheriting the previous user's session and seeing a
  // "Resume?" prompt with someone else's working state.
  'active_workout_session:',
  // OWN-WORKOUT-M: an own workout that is not saved yet.
  OWN_DRAFT_PREFIX,
  // Per-user deep-link landing for invite acceptance (R15). The deep-link
  // handler writes `pending_invite_code:<userId>` (or `:anonymous`); the
  // bare `pending_invite_code` legacy key is wiped via ASYNC_SIGN_OUT_KEYS.
  // The trailing colon keeps unrelated keys like `pending_invite_codex_*`
  // from being swept.
  'pending_invite_code:',
  // Per-plan workout-builder autosave offline mirror (MWB-4 #237 R11 P2). The
  // mirror stores a previous user's unsent plan ops/metadata keyed as
  // `mwb_autosave_mirror:<planId>`; autosaveMirror.ts documents it as swept on
  // sign-out, but the prefix was missing here, leaving a foreign user's draft
  // edits in raw AsyncStorage after sign-out (a local-persistence/privacy
  // gap). We sweep via the exported constant so the literal lives in one place.
  AUTOSAVE_MIRROR_KEY_PREFIX,
  // Per-coach in-flight extension-import pairing session (M5-C, R15). Keyed as
  // `import_pairing_session:<userId>` and holding a live 6-digit pairing code
  // plus its idempotency key — a second coach on a shared device must never
  // inherit it and be handed a session that pairs into someone else's account.
  // Swept via the exported constant so the literal lives in one place.
  IMPORT_PAIRING_MIRROR_KEY_PREFIX,
  // Legacy plaintext consultation drafts (first build of PR #310, keyed
  // `consultation_v1:<userId>`): health and screening answers must never
  // survive sign-out. Current drafts live in SecureStore and are purged by
  // purgeConsultationDraft below.
  LEGACY_DRAFT_PREFIX,
];

// Per-user AsyncStorage key prefixes for nutrition/fasting state. R15 requires
// signOut to wipe ONLY the signing-out user's keys; each prefix is concatenated
// with the resolved userId at sweep time to form an EXACT key (no getAllKeys
// scan), so bystander users on a shared device keep their data.
const PER_USER_KEY_PREFIXES = [
  'fasting:scheduled_notification_id:', // FastingScreen — scheduled push id
  'macro_targets:', // useMacroTargets — per-user macro cache
  // Offline food queue: another account's unsent foods stay on the phone.
  'pending_food_logs_',
  // FIX-931R2: foods that queue sent and no read of their day holds yet (foodLogQueue.readSent).
  'sent_food_logs_', // = foodLogQueue SENT_KEY_PREFIX (authActions.browseCopy.offm test)
  // OFFLINE-FOOD-M: the add sheet's kept Recent, Frequent and Repeat lists (utils/log/browseCache).
  BROWSE_COPY_KEY_PREFIX,
  // Per-coach Roman import-offer answer (UX-01 J0/J1), keyed
  // `import_offer_decision:<userId>`. Non-secret and readable only under the
  // owning coach's key, so — like macro_targets — only the signing-out coach's
  // EXACT key is removed; a bystander coach's answer on a shared device is not
  // clobbered. Sign-out clears this local answer only; it makes no claim about
  // the desktop extension connection. Swept via the exported constant so the
  // literal lives in one place.
  IMPORT_OFFER_DECISION_KEY_PREFIX,
  // Style B coach messages still waiting to send (services/messageOutbox), handled like the foods above.
  OUTBOX_KEY_PREFIX,
  COACH_KEY_PREFIX,
  // GROCERY-PAGE-M: ticks and removals on the grocery list that wait for a signal.
  'grocery_changes_', // = screens/client/grocery/changes GROCERY_CHANGES_KEY_PREFIX
  // CALL-PAGE: a coach's private notes that wait for a signal.
  'client_notes_unsent_', // = screens/coach/call-page/notes CLIENT_NOTES_KEY_PREFIX
  // BOWL-PHONE: the restaurants' menus kept for the builder.
  'chain_menus_', // = lib/builtMeal/keptMenus KEPT_MENUS_KEY_PREFIX
  // CUPBOARD-KEY-M: the voice notes this person reported; the store itself removes them only when the feed was read since the start.
  'tgp.voiceReported.v1:', // = components/community/voiceReportedStore KEY_PREFIX
  // CUPBOARD-KEY-M: the words typed on the page "AI guide", which older versions had (db/chatDb).
  'gp_chat_',
];

// Belt-and-braces wipe for the cacheStorage MMKV namespace. clearAllStorage()
// (called below) already drops the entire cache namespace at runtime, but in
// the Expo Go / Jest AsyncStorage shim the cache lives behind `cache:` keys in
// the same AsyncStorage backing store — enumerating those keys here ensures
// any `messages_thread_*` (Hunt #2 P0-1) or stray `pending_*` cache rows are
// gone even if clearNamespace partial-fails or a refactor changes the surface.
// Hunt #2 specifically calls out the messages thread surface as R15 + R16.
const CACHE_SHIM_PREFIX = 'cache:';
const CACHE_SIGN_OUT_SUBPREFIXES = [
  'messages_thread_',
  'pending_',
];

// Exported for any caller that wants the full list of session keys (does not
// include the prefix-matched keys, which are enumerated at signOut time).
export const SIGN_OUT_KEYS = [...SECURE_SIGN_OUT_KEYS, ...ASYNC_SIGN_OUT_KEYS];
export const SIGN_OUT_PREFIXES = PER_USER_KEY_PREFIXES;

// R15 (PR #161): user-scoped key prefixes added for in-app billing, coach
// onboarding wizard, banners, message cache, and onboarding drafts. Each entry
// maps a logical (un-namespaced) key prefix to the storage instance that owns
// it, so we wipe through the right surface — native MMKV in release builds,
// AsyncStorage-shim in Expo Go / Jest. Without that mapping, native MMKV keys
// survive sign-out entirely, and the shim's `prefs:` / `cache:` namespace
// wraps mean a raw prefix sweep over AsyncStorage never matches.
//
// IMPORTANT: 'coach.first_client_payment_nudge_shown' is intentionally global
// and is NOT on this list — see CLAUDE.md "intentionally unscoped MMKV key".
type ScopedPrefix = {
  prefix: string;
  storage: 'prefs' | 'cache';
};

const USER_SCOPED_PREFIXES: ScopedPrefix[] = [
  { prefix: 'onboarding.package_prompt_dismissed_at:', storage: 'prefs' },
  { prefix: 'coach.stripe_banner_dismissed:', storage: 'prefs' },
  { prefix: 'coach.stripe_was_unconfigured:', storage: 'prefs' },
  { prefix: 'home.coach_intro_banner_dismissed:', storage: 'prefs' },
  { prefix: 'home.waiting_banner_dismissed:', storage: 'prefs' },
  { prefix: 'coach.onboarding.is_complete:', storage: 'prefs' },
  // Shape is coach.revenue_sharing_<subCoachId>:<ownerId> — the ":" is mid-key
  // so we match by leading substring, not by a trailing colon.
  { prefix: 'coach.revenue_sharing_', storage: 'prefs' },
  { prefix: 'onboarding.lean_q5_draft:', storage: 'prefs' },
  { prefix: 'onboarding.lean_q6_draft:', storage: 'prefs' },
  // Day-1 goals and chosen check-in time (B-441-1), kept per account.
  { prefix: DAY1_ANSWERS_KEY_PREFIX, storage: 'prefs' },
  { prefix: 'coach.wizard.step_2_invite_code:', storage: 'prefs' },
  // PII-bearing message thread cache (Hunt #2). cacheStorage instance.
  { prefix: 'messages_thread_client:', storage: 'cache' },
];

// Wipes every user-scoped key persisted by the new R15 surfaces. Routes through
// the storage wrappers so native MMKV is actually cleared (raw AsyncStorage
// sweeps miss native MMKV entirely) and the AsyncStorage-shim's `prefs:` /
// `cache:` namespacing is honored.
export async function clearUserScopedKeys(): Promise<void> {
  // 1. Native MMKV / shim path: enumerate each storage instance's logical keys
  //    and delete the ones matching any registered prefix.
  const sweeps: Array<Promise<void>> = [];
  for (const target of ['prefs', 'cache'] as const) {
    const storage = target === 'prefs' ? prefsStorage : cacheStorage;
    const ownedPrefixes = USER_SCOPED_PREFIXES.filter((p) => p.storage === target).map(
      (p) => p.prefix,
    );
    if (!ownedPrefixes.length) continue;
    sweeps.push(
      (async () => {
        try {
          const logicalKeys = await storage.getAllKeys();
          await Promise.all(
            logicalKeys
              .filter((k) => ownedPrefixes.some((prefix) => k.startsWith(prefix)))
              .map((k) => storage.delete(k)),
          );
        } catch (err) {
          logger.warn('AuthActions', 'clearUserScopedKeys: storage sweep failed', err);
        }
      })(),
    );
  }

  // 2. Raw AsyncStorage path: belt-and-braces for legacy writers and for the
  //    shim case where the namespaced key (e.g. `prefs:onboarding.lean_q5_draft:<uid>`)
  //    must be removed directly. Also catches the bare-prefix legacy form in
  //    case any caller historically wrote through AsyncStorage directly.
  const namespacedPrefixes = USER_SCOPED_PREFIXES.flatMap((p) => [
    p.prefix,
    `${p.storage}:${p.prefix}`,
  ]);
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const matching = allKeys.filter((k) =>
      namespacedPrefixes.some((prefix) => k.startsWith(prefix)),
    );
    if (matching.length) await AsyncStorage.removeMany(matching);
  } catch (err) {
    logger.warn('AuthActions', 'clearUserScopedKeys: AsyncStorage sweep failed', err);
  }

  await Promise.all(sweeps);
}

async function collectPrefixedKeys(more: readonly string[] = []): Promise<string[]> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    return allKeys.filter((k) => {
      if ([...ASYNC_SIGN_OUT_PREFIXES, ...more].some((prefix) => k.startsWith(prefix))) {
        return true;
      }
      // Also pick up cache-namespaced keys the shim writes; on MMKV native
      // they live in a separate store and are cleared by clearAllStorage().
      if (k.startsWith(CACHE_SHIM_PREFIX)) {
        const rest = k.slice(CACHE_SHIM_PREFIX.length);
        return CACHE_SIGN_OUT_SUBPREFIXES.some((p) => rest.startsWith(p));
      }
      return false;
    });
  } catch (err) {
    logger.warn('AuthActions', 'collectPrefixedKeys failed', err);
    return [];
  }
}

/**
 * Resolve the signing-out user's id. Falls back to the cached user object
 * (MMKV `auth.user_data`, legacy `user_data` in AsyncStorage) when the caller
 * doesn't pass an explicit id.
 */
async function resolveSigningOutUserId(explicit?: string | null): Promise<string | null> {
  if (explicit) return explicit;
  try {
    const cached = readUserCacheSync();
    if (cached?.id) return cached.id;
  } catch {
    // Fall through to the hydrating read.
  }
  try {
    // S6 R3: on the AsyncStorage shim the synchronous view is only the
    // in-memory mirror; a sign-out on a cold process must hydrate first or the
    // per-user wipe below is silently skipped.
    const hydrated = await readUserCache();
    if (hydrated?.id) return hydrated.id;
  } catch {
    // Fall through to AsyncStorage legacy read.
  }
  try {
    const raw = await AsyncStorage.getItem('user_data');
    if (raw) {
      const parsed = JSON.parse(raw) as { id?: string };
      if (parsed?.id) return parsed.id;
    }
  } catch {
    // Non-fatal: per-user wipe will be skipped if we can't resolve the id.
  }
  return null;
}

/** What is still only on this phone for one account (SESSION-KEEP-130). */
export interface UnsyncedLogs {
  /** Finished workouts waiting to be sent or refused by the server, plus a workout still open. */
  workouts: number;
  /** SIGNOUT-LIMIT-M: the phone did not say how many finished workouts wait, so `workouts` is the open one alone. */
  workoutsUnchecked?: boolean;
  /** Foods saved offline, including any the server refused. */
  foods: number;
  /**
   * Style B coach messages waiting to send (services/messageOutbox), and the space chat texts and voice notes of this
   * account still on this phone (services/signOutQueues, FIX-942), including any the server refused.
   */
  messages: number;
  /** CHAT-PHOTO-M: photos of those coach messages; one sent without words counts here alone. */
  photos?: number;
  /** OFFLINE-WATER-WEIGHT-M: glasses of water saved offline (the food queue), including any the server refused. */
  water?: number;
  /** OFFLINE-WATER-WEIGHT-M: weigh-ins saved offline (the food queue), including any the server refused. */
  weighIns?: number;
  /** GROCERY-PAGE-M: what the queues with words of their own hold (services/signOutQueues): how many, the word for one, for many. */
  others?: readonly (readonly [number, string, string])[];
}

/** Upper bound of the one send attempt before a sign-out (weak signal). */
const SIGN_OUT_SEND_TIMEOUT_MS = 4000;

/**
 * SIGNOUT-LIMIT-M: how long Sign out waits for the workout database. Counted before and after the send, the box is there
 * within eight seconds of the tap. A removal that gets no answer is not taken back: it ends when the database answers,
 * if the app is still open then.
 */
const WORKOUT_COUNT_MS = 2000;
const WORKOUT_REMOVE_MS = 3000;

/** `queued` is null when the workout database gave no answer within `countMs` or failed; 0 for `countMs` does not ask it. */
async function readUnsynced(userId: string, countMs: number) {
  const [[queued, open, own, foods, { messages, photos }, waterWeight], others] = await Promise.all([
    Promise.all([
      // No answer is not "none": the box says so, and the rest below is still named, and sent first.
      countMs > 0
        ? withStartupTimeout(countQueuedWorkouts(userId, { includeParked: true }), 'unsent workouts', countMs).catch(() => null)
        : null,
      AsyncStorage.getItem(activeWorkoutSessionKey(userId)),
      loadOwnDraft(userId),
      foodQueueLength({ includeParked: true }),
      outboxLength(userId),
      // OFFLINE-WATER-WEIGHT-M (M4): the same queue's glasses and weigh-ins, named as such (never as foods).
      Promise.resolve().then(() => countWaterWeight({ includeParked: true })).catch(() => ({ water: 0, weighIns: 0 })),
    ]),
    // FIX-942: the space texts and voice notes (services/signOutQueues); one that cannot be read counts none.
    Promise.all(signOutQueues().map(async (q) => ({ q, n: await q.count(userId).catch(() => 0) }))),
  ]);
  return { queued, open: (open ? 1 : 0) + (hasWork(own) ? 1 : 0), foods, messages, photos, water: waterWeight.water, weighIns: waterWeight.weighIns, others };
}

const toUnsyncedLogs = (left: Awaited<ReturnType<typeof readUnsynced>>): UnsyncedLogs => ({
  workouts: (left.queued ?? 0) + left.open, workoutsUnchecked: left.queued === null, foods: left.foods,
  messages: left.others.reduce((sum, o) => (o.q.words ? sum : sum + o.n), left.messages),
  photos: left.photos,
  others: left.others.some(({ q, n }) => q.words && n > 0) ? left.others.flatMap(({ q, n }) => (q.words ? [[n, ...q.words] as const] : [])) : undefined,
  water: left.water, weighIns: left.weighIns,
});

/**
 * SESSION-KEEP-130: one bounded try to send the foods saved offline, the
 * finished workouts, the coach messages, space texts and voice notes waiting on this phone, then what is still unsent (a
 * sign-out removes it). A workout still open cannot be sent and is counted.
 * Nothing waiting means no network call. Never rejects.
 */
export async function sendUnsyncedLogs(userId?: string | null): Promise<UnsyncedLogs> {
  try {
    const id = await resolveSigningOutUserId(userId);
    if (!id) return { workouts: 0, foods: 0, messages: 0 };
    let left = await readUnsynced(id, WORKOUT_COUNT_MS);
    const sends: Array<Promise<unknown>> = [];
    // One flush sends the foods, glasses and weigh-ins of the one queue, in order.
    if (left.foods + left.water + left.weighIns > 0) sends.push(flushFoodLogQueue());
    if (left.queued) sends.push(pushQueuedWorkouts());
    if (left.messages + left.photos > 0) sends.push(sendOutboxBeforeSignOut(id));
    for (const { q, n } of left.others) if (n > 0) sends.push(q.send(id));
    if (sends.length > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.allSettled(sends),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, SIGN_OUT_SEND_TIMEOUT_MS);
        }),
      ]);
      clearTimeout(timer);
      // A database that gave no answer is not asked again in the same tap.
      left = await readUnsynced(id, left.queued === null ? 0 : WORKOUT_COUNT_MS);
    }
    return toUnsyncedLogs(left);
  } catch (err) {
    logger.warn('AuthActions', 'sendUnsyncedLogs: unsynced logs not read', err);
    return { workouts: 0, foods: 0, messages: 0 };
  }
}

const WORKOUTS_UNCHECKED = 'Finished workouts could not be checked. Any that have not synced will be removed from this phone.';

/**
 * "2 workouts, 1 food, 1 water entry, 1 weigh-in and 1 message have not synced yet and will be removed from this phone.",
 * then WORKOUTS_UNCHECKED when the phone did not say how many finished workouts wait; null when neither holds.
 */
export function unsyncedLogsMessage({ workouts, workoutsUnchecked, foods, messages, photos = 0, water = 0, weighIns = 0, others = [] }: UnsyncedLogs): string | null {
  const parts = ([[workouts, 'workout', 'workouts'], [foods, 'food', 'foods'], [water, 'water entry', 'water entries'],
    [weighIns, 'weigh-in', 'weigh-ins'], [messages, 'message', 'messages'], [photos, 'photo', 'photos'], ...others] as const)
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  if (parts.length === 0) return workoutsUnchecked ? WORKOUTS_UNCHECKED : null;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  const verb = others.reduce((sum, [n]) => sum + n, workouts + foods + water + weighIns + messages + photos) === 1 ? 'has' : 'have';
  return `${list} ${verb} not synced yet and will be removed from this phone.${workoutsUnchecked ? ` ${WORKOUTS_UNCHECKED}` : ''}`;
}

let signOutConfirmPending = false;

/** One sign-out question at a time, whichever page asks: null while an earlier one is still sending or reading. */
async function oneSignOutConfirm(text: () => Promise<string>): Promise<string | null> {
  if (signOutConfirmPending) return null;
  signOutConfirmPending = true;
  try {
    return await text();
  } finally {
    signOutConfirmPending = false;
  }
}

/**
 * The sign-out confirm text, after one try to send what is waiting
 * (sendUnsyncedLogs). null while an earlier call is still sending, so a
 * second tap on Sign out opens no second confirm.
 */
export function prepareSignOutConfirm(userId?: string | null): Promise<string | null> {
  return oneSignOutConfirm(async () => unsyncedLogsMessage(await sendUnsyncedLogs(userId)) ?? 'Are you sure you want to sign out?');
}

/** How long a sign-out box may wait for what is read on this phone. */
const UNSENT_READ_MS = 1000;
/** SIGNOUT-LIMIT-M: the workout database has half of it, so that a silent one does not take the names of the rest along. */
const UNSENT_WORKOUT_COUNT_MS = UNSENT_READ_MS / 2;

/**
 * NAME-ASK-3-M: the same question for a box that must open at once, before the app: it only counts what waits on this
 * phone and never waits for a request. `nothing` is the text when nothing waits; rejects when it cannot be read in
 * UNSENT_READ_MS. Counting starts the space texts' outbox (services/signOutQueues), so with a connection a space text
 * that waits can go out then, as it does when the spaces open; no other queue sends.
 */
export function prepareSignOutConfirmOnPhone(nothing: string): Promise<string | null> {
  const read = async () => {
    const id = await resolveSigningOutUserId();
    return (id && unsyncedLogsMessage(toUnsyncedLogs(await readUnsynced(id, UNSENT_WORKOUT_COUNT_MS)))) || nothing;
  };
  return oneSignOutConfirm(() => withStartupTimeout(read(), 'unsent work', UNSENT_READ_MS));
}

export interface SignOutOptions {
  /**
   * Mobile #331 B-331-8: set only by the API client's sign-out after a failed
   * token refresh, which holds the session fence for the session that failed
   * (services/sessionFence.ts). The session keys are removed with this pass,
   * and the push-token clear is skipped: that session's access token was just
   * rejected and could not be refreshed, so the request could not
   * authenticate, and its 401 would wait on the very refresh that is signing
   * out (a wait that never ends).
   */
  sessionFence?: SessionFencePass;
  /**
   * FR-898R3 (B-LS898R3-1): set only when the server has confirmed this
   * account is deleted (the deletion screen's "deleted" state, or the deletion
   * receipt after a failed refresh). Then the marks an ordinary sign-out keeps
   * on purpose for a living account (deletedAccountKeys) are removed too.
   * Never set for a scheduled or cancelled deletion, or any other sign-out
   * (a deletion scheduled in this session is read from deletionSchedule).
   */
  accountDeleted?: boolean;
}

/**
 * The signing-out account's keys that an ordinary sign-out keeps on purpose
 * (community/communityTerms; the first-payment shown mark, firstPaymentGate; the Roman join-offer mark,
 * lib/romanJoinOffer; PROFILE-CACHE-M: the setup done mark, lib/profileOnboarding;
 * NAME-LEFTOVERS-M: the saved app tour, tutorial/tutorialStorage; TOUR-KEEP-M: what the account remembers of it, tour/tourStore;
 * BRIEF-OPENS: the day the brief last opened, coach/brief/briefOpened)
 * and that only a confirmed or scheduled account deletion removes. Only that
 * account's keys: another account on this phone keeps its own.
 */
function deletedAccountKeys(userId: string): string[] {
  return [
    communityTermsKey(userId),
    firstPaymentSeenKey(userId), `${ROMAN_JOIN_OFFER_KEY_PREFIX}${userId}`, onboardingDoneKey(userId), tutorialStorageKey(userId), tourCopyKey(userId),
    briefOpenedKey(userId),
  ];
}

/**
 * CUPBOARD-KEY-M: the same for the rest of them: a coach's setup answers that were not sent, the coach's settings, the macro view, the
 * mark of an older setup, the zone that was sent, and by their start the finishes and credit notes already shown.
 * services/__tests__/whatSignOutLeaves.test.ts holds the whole list of what is kept, and why.
 */
const moreDeletedAccountKeys = (userId: string): string[] => [
  `coach_consult_v1:${userId}`, `gp_coach_settings_${userId}`, `tgp.macroDisplay.v1:${userId}`, `onboarding_standard_path:${userId}`, 'gp_synced_timezone',
];
const deletedAccountPrefixes = (userId: string): string[] => [`roman.p3.completion-consumed:${userId}:`, `tgp.coachCredits.moment.v1:${userId}:`];

export async function signOut(userId?: string | null, opts: SignOutOptions = {}): Promise<void> {
  // S-WEAR-3 (Sol B-317-7): the first statement, before any await. Every
  // running Apple Health / Health Connect read for this person stops here:
  // no new native page, record type, upload or progress write starts after
  // the person taps Log out (the `logout` event below comes much later).
  stopOnDeviceHealthWork();
  // FIXAGE2 R5: nothing sign-out sends, and no request already held, waits on
  // the age step (lib/ageGate).
  releaseAgeHolds();
  // Sol B-362-7: health grants and progress leave through their own chain.
  const healthStateRetired = retireOnDeviceStateAtSignOut();
  try {
    await signOutWhileHealthRetires(userId, healthStateRetired, opts);
  } finally {
    // Sol B-362-9: even when the rest of sign-out throws, it settles only after
    // the health retirement (which never rejects) has finished.
    await healthStateRetired;
  }
}

async function signOutWhileHealthRetires(
  userId: string | null | undefined,
  healthStateRetired: Promise<void>,
  opts: SignOutOptions,
): Promise<void> {
  // JOINOFFER-DEL (LO-898R4 C-1): read before any await, while this is still
  // the signing-out session. Signing out while this account's deletion is
  // scheduled removes the kept marks too: the deletion completes later on the
  // server and this phone may never hear of it (services/deletionSchedule).
  const accountLeaving = opts.accountDeleted === true || deletionScheduledThisSession();
  // Clear all auth + session state and notify the root navigator.
  // We surface failures via console.error instead of Alert because a sign-out
  // button that appears to do nothing is worse than one that logs a warning.

  // R15: only touch the signing-out user's per-user keys. If we can't resolve
  // a userId, we skip the per-user wipe rather than fall back to a global
  // sweep that would clobber bystander users on a shared device.
  const signingOutUserId = await resolveSigningOutUserId(userId);

  // SESSION-KEEP-130: before anything is removed, one bounded try to send the
  // foods, finished workouts and coach messages waiting on this phone. Not after a refused
  // session renewal (sessionFence): that session can no longer send anything.
  if (!opts.sessionFence) await sendUnsyncedLogs(signingOutUserId);

  // Best-effort: clear the push token on the backend before wiping local auth
  // state so the PATCH /users/me/push-token request can still attach a JWT.
  try {
    if (!opts.sessionFence) await usersApi.updatePushToken(null);
  } catch {
    // Non-fatal: the token will remain on the backend but will be inert once
    // the Expo token expires or the device is re-registered on next login.
  }

  // Best-effort: unregister this device's push registration so notifications
  // queued for the signing-out user can't deliver to a subsequent signed-in
  // user on the same hardware. Idempotent if already unregistered.
  try {
    await Notifications.unregisterForNotificationsAsync();
  } catch {
    // Non-fatal — see comment above.
  }

  // Drop the signing-out user's offline workout rows (keeps other users'
  // rows intact for the shared-device account-switching scenario). A database that does not answer holds nothing up: a row
  // that stays carries its owner's id: nobody else's page or count reads it, and it goes out for its owner alone (sync-engine.ts).
  if (signingOutUserId) {
    try {
      await withStartupTimeout(deleteWorkoutLogsForUser(signingOutUserId), 'removal of the workouts', WORKOUT_REMOVE_MS);
    } catch (err) {
      logger.warn('AuthActions', 'deleteWorkoutLogsForUser failed', err);
    }
  }

  // Best-effort: cancel the signing-out user's fasting notification (if any)
  // so a "Fast Complete" push can't fire hours after they log out. Read the
  // id from the exact per-user key (no getAllKeys scan) before the
  // removeMany below clears it.
  if (signingOutUserId) {
    try {
      const fastingNotifKey = `fasting:scheduled_notification_id:${signingOutUserId}`;
      const storedId = await AsyncStorage.getItem(fastingNotifKey);
      if (storedId) {
        try {
          await Notifications.cancelScheduledNotificationAsync(storedId);
        } catch {
          // Orphan push is annoying, not broken. Don't block sign-out.
        }
      }
    } catch (err) {
      logger.error('AuthActions', 'signOut: cancel fasting notif failed', err);
    }
  }

  // The messages outbox stops writing before its saved list is removed below,
  // so a send still in flight cannot put it back.
  releaseOutbox();
  // The same for the tour of an account that leaves for good: a late answer would write its copy back. The saved tour
  // goes first: Home is still on the screen, and to its host the other one emptied alone reads as "not skipped".
  if (accountLeaving) {
    useTutorialStore.setState(useTutorialStore.getInitialState(), true);
    useTourStore.setState(useTourStore.getInitialState(), true);
  }
  const prefixedKeys = await collectPrefixedKeys(accountLeaving && signingOutUserId ? deletedAccountPrefixes(signingOutUserId) : []);
  const perUserKeys = signingOutUserId
    ? [
        ...PER_USER_KEY_PREFIXES.map((p) => `${p}${signingOutUserId}`),
        `grocery_changes_${signingOutUserId}_needed`, // CUPBOARD-KEY-M: the foods of the cupboard to buy (screens/client/grocery/changes)
        ...(accountLeaving ? [...deletedAccountKeys(signingOutUserId), ...moreDeletedAccountKeys(signingOutUserId)] : []),
        // A "no" to Roman and AI that waits still goes out if a scheduled deletion is taken back (lib/consultation/aiConsent).
        ...(opts.accountDeleted ? [`consultation_ai_withdraw_pending:${signingOutUserId}`] : []),
      ]
    : [];

  // S6-P2 (S6-A-02): retire the identity persistence that is subscribed to the
  // live queryClient (write fence + unsubscribe) and wait, bounded, for its
  // in-flight disk writes BEFORE the purge below. A cache update that lands
  // during signOut therefore cannot start a private write after the purge, and
  // `await signOut()` itself is the completed disk-privacy boundary. Until
  // S6-P2 this retirement happened only in the later PersistedQueryCacheGate
  // effect, i.e. after signOut had already returned and 'logout' was emitted.
  // Credentials, analytics, stores and offline mutation queues below are
  // untouched by this step.
  await retireAndDrainIdentityPersistences();

  // Consultation draft (Sol A-04): fence the signing-out user's draft writer
  // (any write still queued or arriving late from the unmounting flow is
  // dropped), drain it, then delete the encrypted draft. Awaited so that
  // `await signOut()` is the privacy boundary for the health answers too.
  if (signingOutUserId) {
    try {
      await purgeConsultationDraft(signingOutUserId);
    } catch (err) {
      logger.warn('AuthActions', 'purgeConsultationDraft failed', err);
    }
  }

  // SETTINGS-SIGNOUT-M: before CLIENT_SETTINGS_KEY is removed below, so no seed of this person writes it back.
  try {
    resetSettingsAtSignOut();
  } catch (err) {
    logger.warn('AuthActions', 'signOut: settings reset failed', err);
  }
  stopKeepingPhysicianAnswer();
  try {
    await Promise.all([
      // S6 R3: empty the in-memory identity mirror (generation bump happens
      // synchronously on call) and remove the namespaced/legacy user keys, so
      // no hydration still in flight for this account can resurrect it after
      // `logout` is emitted below. clearAllStorage() also wipes the namespace;
      // this is the explicit, mirror-aware path.
      clearUserCache(),
      ...SECURE_SIGN_OUT_KEYS.map((k) =>
        opts.sessionFence ? secureStorage.removeItem(k, opts.sessionFence) : secureStorage.removeItem(k),
      ),
      AsyncStorage.removeMany([...ASYNC_SIGN_OUT_KEYS, ...prefixedKeys, ...perUserKeys]),
      // CHAT-PHOTO-LINE-M: the photos of the messages removed here, and those still in a tray.
      signingOutUserId ? wipeChatPhotos(signingOutUserId) : undefined,
      accountLeaving && signingOutUserId ? clearDisclaimerAcknowledgement(signingOutUserId) : undefined,
      // R15 (PR #161): route new user-scoped MMKV keys through proper storage
      // wrappers so native MMKV is actually cleared and the AsyncStorage-shim's
      // `prefs:` / `cache:` namespaces are honored.
      clearUserScopedKeys(),
      clearAllStorage(),
      // R15 (PR #192): wipe every persisted React Query cache key from
      // AsyncStorage so user A's cache cannot hydrate into user B's session
      // on a shared device. Covers both the new TGP_RQ_CACHE_V1:<userId>
      // namespaced form and the legacy unsuffixed form.
      purgePersistedQueryCacheForAllUsers(),
    ]);
  } catch (err) {
    logger.error('AuthActions', 'signOut: clear failed', err);
  } finally {
    // Sol B-362-9: a rejection above (clearUserCache, clearAllStorage, ...)
    // never skips the health drain: `logout` is emitted only after it.
    await healthStateRetired;
  }
  // Clear Sentry user binding so post-logout errors aren't tagged with the
  // previous user's id. No-ops when Sentry is not configured.
  setSentryUser(null);
  // #306 r3 (Opus C2): end the support chat session so the next person on
  // this device (signed in or not) cannot open this user's conversation.
  try {
    resetCrispIdentity();
  } catch (err) {
    logger.warn('AuthActions', 'signOut: support chat reset failed', err);
  }
  // Psych Report #4: Reset PostHog anonymous ID on sign-out
  analyticsReset();

  // Hunter #2 P1-7 (R15): wipe every zustand store that carries user-scoped
  // state. AsyncStorage + MMKV are wiped above, but the zustand stores live
  // in module memory and survive the navigator teardown, so without an
  // explicit reset the next user on the same device sees the previous
  // user's clients/foodLogs/active fast/notification banner flash through
  // before the post-login fetches complete.
  resetUserScopedStores();

  // P0-1 (PR #192): clear the in-memory React Query cache BEFORE emitting
  // logout so user A's query data cannot hydrate into user B's session.
  // The persisted AsyncStorage copy is wiped above via
  // purgePersistedQueryCacheForAllUsers(); this call covers the live
  // singleton that every running screen reads from.
  //
  // S6-P1 lifecycle correction: signOut runs while the signed-in screens are
  // still mounted (they unmount only after the 'logout' event below), so a
  // bare queryClient.clear() here left every mounted useQuery pointed at a
  // destroyed, un-cached Query; its later removeObserver() re-armed a gcTime
  // timer nothing could clear (S6-C6). settleAndClearQueryCache() settles
  // in-flight fetches and detaches observers first, then clears — the cache is
  // still empty before 'logout' is emitted. See queryClient.ts for the trace.
  await settleAndClearQueryCache();

  authEvents.emit('logout');
}

// Exported so the next-user sign-in path (or tests) can re-assert a clean
// slate without duplicating the store list. Order is intentional: pure
// in-memory `set()` calls; no awaits, no I/O.
// Each reset() is isolated in its own try/catch so a throw from one store
// (e.g. a bad slice or test stub) does not short-circuit the remaining
// resets and leak the previous user's state across signOut.
export function resetUserScopedStores(): void {
  const stores: Array<readonly [string, () => void]> = [
    ['coachStore', () => useCoachStore.getState().reset()],
    // SEVERAL-GIVE-M: what a coach was giving holds clients' names; emptied, a run under way stops too.
    ['giving', () => useGiving.setState({ runs: [] })],
    ['clientStore', () => useClientStore.getState().reset()],
    ['fastingStore', () => useFastingStore.getState().reset()],
    ['foregroundBannerStore', () => foregroundBannerStore.getState().reset()],
    // B-352-1: the payment lockout belongs to the signed-in account.
    ['dunningLockoutStore', () => dunningLockoutStore.retire()],
    // LS-914 B1: the blocked list belongs to the signed-in account; a block answered later writes nothing.
    ['blockedUsersStore', () => useBlockedUsersStore.getState().retire()],
    // NAME-LEFTOVERS-M: the tour holds one client's numbers, plan and coach name; the place in it stays saved on the phone.
    ['tutorialStore', () => useTutorialStore.setState(useTutorialStore.getInitialState(), true)],
    // TOUR-KEEP-M: an answer that comes later finds nobody and is dropped; the copy stays on the phone.
    ['tourStore', () => useTourStore.setState(useTourStore.getInitialState(), true)],
  ];
  for (const [name, reset] of stores) {
    try {
      reset();
    } catch (err) {
      logger.warn('AuthActions', `resetUserScopedStores: ${name} reset failed`, err);
    }
  }
}
