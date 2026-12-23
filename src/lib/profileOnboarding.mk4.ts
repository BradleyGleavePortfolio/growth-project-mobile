import AsyncStorage from "@react-native-async-storage/async-storage";
import type { CurrentUser } from "../hooks/useCurrentUser";
import { authApi } from "../services/api";
import { withStartupTimeout } from "./startupTimebox";
import { patchUserCache, readUserCache, readUserCacheSync } from "./userCache";

/**
 * Whether the server says this student has finished onboarding.
 *
 * The backend field is `UserProfile.onboardingCompleted` (camelCase, see the
 * backend `prisma/schema.prisma`). `GET /profile` and `GET /auth/me` return
 * the profile row as it is stored, so the key on the wire is
 * `onboardingCompleted`. `PUT /profile` accepts both `onboardingCompleted`
 * and the older `onboarding_completed` (backend #606) and stores either one
 * in the same column.
 *
 * The app used to read only `onboarding_completed`, which the server never
 * sends. On a fresh install, or after signing in on a new phone, a student
 * who had already finished onboarding was sent through it again.
 * `onboarding_completed` is still read so older cached payloads and
 * fixtures keep working.
 */
export const BACKEND_ONBOARDING_FIELD = "onboardingCompleted" as const;

export interface ProfileOnboardingFlags {
  onboardingCompleted?: boolean | null;
  onboarding_completed?: boolean | null;
}

export function profileOnboardingCompleted(
  profile: ProfileOnboardingFlags | null | undefined,
): boolean {
  if (!profile) return false;
  return (
    profile.onboardingCompleted === true ||
    profile.onboarding_completed === true
  );
}

/**
 * PROFILE-CACHE-M (#ALM-E132): this phone's "setup done" mark for one account,
 * `onboarding_done:<user id>` = "true" in AsyncStorage. It holds the user id
 * and a yes, nothing else. Unlike the shared `onboarding_complete` flag, an
 * ordinary sign-out keeps it (services/authActions), so a client who finished
 * setup here is not asked again after signing back in, even when the server
 * never got the finish (offline). A confirmed account deletion removes it.
 * Another account on the same phone has its own key and never reads this one.
 */
export const ONBOARDING_DONE_KEY_PREFIX = "onboarding_done:" as const;

export function onboardingDoneKey(userId: string): string {
  return `${ONBOARDING_DONE_KEY_PREFIX}${userId}`;
}

function accountId(userId: unknown): string | null {
  return typeof userId === "string" && userId.trim() ? userId : null;
}

/** True when this phone holds the done mark for this account. A read that fails counts as no mark. */
export async function hasOnboardingDoneMark(userId: unknown): Promise<boolean> {
  const id = accountId(userId);
  if (!id) return false;
  try {
    return (await AsyncStorage.getItem(onboardingDoneKey(id))) === "true";
  } catch {
    return false;
  }
}

/** Keep the done mark for this account. Best effort: the next start writes it again. */
export async function markOnboardingDone(userId: unknown): Promise<void> {
  const id = accountId(userId);
  if (!id) return;
  try {
    await AsyncStorage.setItem(onboardingDoneKey(id), "true");
  } catch {
    // Non-fatal: RootNavigator writes it on the next start that knows setup is done.
  }
}

/** How long the one profile read may take before the cached profile is kept as it is. */
export const PROFILE_REFRESH_MS = 40000;

/** This account's profile as the server has it now. Null: no answer (offline, an error, PROFILE_REFRESH_MS), or another account's. */
export async function readServerProfile(userId: unknown): Promise<CurrentUser["profile"] | null> {
  const id = accountId(userId);
  if (!id) return null;
  try {
    const res = await withStartupTimeout(Promise.resolve(authApi.me()), "profile refresh", PROFILE_REFRESH_MS);
    const me = (res?.data ?? {}) as { id?: unknown; profile?: unknown };
    return me.id === id && me.profile && typeof me.profile === "object" ? (me.profile as CurrentUser["profile"]) : null;
  } catch {
    return null;
  }
}

/**
 * PROFILE-CACHE-M: one GET /auth/me read for this account, run at sign-in
 * (restoreOnboardingDoneAtSignIn) and at the setup finish (RootNavigator's
 * setup check), never per screen. The answer's profile replaces the cached
 * profile's fields only when the answer is this account's and this account is
 * still the cached one; when it says setup is done, the mark is kept too. No
 * answer (offline, an error, PROFILE_REFRESH_MS) keeps the cached profile and
 * the mark and never signs out. Returns the cached profile after the read, or
 * null when nothing was replaced.
 */
export async function refreshCachedProfile(userId: unknown): Promise<CurrentUser["profile"] | null> {
  const id = accountId(userId);
  if (!id) return null;
  try {
    const profile = await readServerProfile(id);
    if (!profile) return null;
    if ((await readUserCache())?.id !== id) return null;
    await patchUserCache({ profile });
    if (profileOnboardingCompleted(profile)) await markOnboardingDone(id);
    // Another account may have become the cached one while the profile was saved: never its profile.
    const cached = readUserCacheSync();
    return cached?.id === id ? cached.profile ?? null : null;
  } catch {
    return null;
  }
}

/** Accounts this run of the app sent to the setup questions (RootNavigator). */
const setupShown = new Set<string>();

/** RootNavigator's setup check notes an account it sends to the setup questions. */
export function noteOnboardingShown(userId: unknown): void {
  const id = accountId(userId);
  if (id) setupShown.add(id);
}

/**
 * PROFILE-CACHE-M: RootNavigator's setup check runs this on a start whose
 * cached profile says done while this phone has no mark for it (just after
 * the setup finish, or the first start of this build): the mark is kept. Only
 * after the setup finish (an account this run sent to the setup questions) is
 * the profile read once too; any other start reads nothing (AGEGATE16: a
 * client past setup opens with no extra read). Returns refreshCachedProfile's
 * answer, or null.
 */
export async function keepOnboardingDone(userId: unknown): Promise<CurrentUser["profile"] | null> {
  await markOnboardingDone(userId);
  const id = accountId(userId);
  if (!id || !setupShown.delete(id)) return null;
  return refreshCachedProfile(id);
}

/**
 * PROFILE-CACHE-M: every Login sign-in (email, Google, Apple) runs this once
 * the account is cached, and so does every way out of the role step
 * (RoleSelectionScreen, SIGNIN-MARK-FOLLOWUP-M). Setup counts as done when the sign-in answer's
 * profile says so, when the one GET /auth/me read says so, or when this phone
 * holds this account's mark. Then the mark is kept and `onboarding_complete`
 * (RootNavigator's flag) is set, so a returning client goes straight in.
 * Otherwise a flag left on the phone is removed, so it can never let this
 * account skip the setup questions. The flag is one for the phone, so it is
 * written only while this account is still the cached one: another sign-in may
 * have finished during the read. Clients only. Never throws.
 */
export async function restoreOnboardingDoneAtSignIn(
  user: { id?: unknown; role?: unknown; profile?: ProfileOnboardingFlags | null } | null | undefined,
): Promise<void> {
  const id = accountId(user?.id);
  if (!id || user?.role !== "student") return;
  try {
    const fresh = await refreshCachedProfile(id);
    const done =
      profileOnboardingCompleted(user?.profile) ||
      profileOnboardingCompleted(fresh) ||
      (await hasOnboardingDoneMark(id));
    if (done) await markOnboardingDone(id);
    if (readUserCacheSync()?.id !== id) return;
    if (done) await AsyncStorage.setItem("onboarding_complete", "true");
    else await AsyncStorage.removeItem("onboarding_complete");
  } catch {
    // RootNavigator's own setup check still runs.
  }
}
