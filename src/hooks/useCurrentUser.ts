import { useState, useEffect } from 'react';
import { authEvents } from '../utils/authEvents';
import { setSentryUser } from '../services/sentry';
import { onUserCacheChange, readUserCache } from '../lib/userCache';

export interface CurrentUser {
  id: string;
  email: string;
  name?: string;
  role?: string;
  coach_id?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  createdAt?: string;
  profile?: {
    calorie_target?: number;
    protein_target?: number;
    carbs_target?: number;
    fat_target?: number;
    current_weight?: number;
    target_weight?: number;
    height?: number;
    height_cm?: number;
    sex?: string;
    dob?: string;
    activity_level?: string;
    primary_goal?: string;
    diet_type?: string;
    diet_restrictions?: string[] | string;
    workout_days_per_week?: number;
    gym_membership?: string;
    /** Server column names, as sign-in and /auth/me return the profile row. */
    date_of_birth?: string | null;
    current_weight_lbs?: number | null;
    target_weight_lbs?: number | null;
    /** The client's weight unit (UserProfile.weight_unit); the weekly digest reads it too. */
    weight_unit?: 'lbs' | 'kg' | null;
    dietary_pattern?: string | null;
    has_gym_membership?: boolean | null;
    /** Where and with what the client trains ("home_gym", "dumbbells"), from the sign-up consultation; else empty. */
    equipment_access?: string[] | null;
    goal_type?: string | null;
    dietary_restrictions?: string[] | null;
    /** On this phone alone: food answers the server may hold since a save from Edit profile that nobody has answered. */
    food_unsure?: string[];
    /** Backend field name (UserProfile.onboardingCompleted). Read it with profileOnboardingCompleted(). */
    onboardingCompleted?: boolean | null;
    /** Older payloads and fixtures only; the server sends onboardingCompleted. */
    onboarding_completed?: boolean;
    /** Day-1 onboarding terminal flag. Set by the final Ready screen. */
    day_one_completed?: boolean;
    /** ISO timestamp the Day-1 flow finished. Source of truth on the server. */
    day_one_completed_at?: string;
    tdee?: number;
  };
}

/**
 * Hook that reads the authenticated user from the persistent user cache
 * (`lib/userCache`). The first render is always `null`; the value resolves
 * after an asynchronous storage read. This replaces useAuthStore().currentUser
 * which was from the OLD SQLite system and always returns null for
 * Supabase-authenticated users.
 *
 * S6 R3: every load carries an epoch. A read that started before a logout (or
 * before a newer login-triggered load) is discarded when it settles, so a
 * stale hydration can neither resurrect a signed-out user nor overwrite a
 * newer identity; nothing is applied after unmount.
 *
 * CLIENT-DAY-M: a page that stays mounted follows every change of the saved
 * copy, without asking the server. Who is signed in is said by sign-in and
 * sign-out alone: a change that names another person, or comes while nobody is
 * shown, is not taken here. The same answers again draw nothing.
 */
export function useCurrentUser(): CurrentUser | null {
  const [user, setUser] = useState<CurrentUser | null>(null);

  useEffect(() => {
    let mounted = true;
    let epoch = 0;
    let shown: CurrentUser | null = null;
    let newest: CurrentUser | null = null; // the last change that came while a read was on its way

    const apply = (next: CurrentUser | null) => {
      if (JSON.stringify(next) !== JSON.stringify(shown)) setUser(next);
      shown = next;
      // Tag Sentry events with the current user id so crash reports are
      // attributable (id only, no email). No-op when Sentry is not configured.
      setSentryUser(next ? { id: next.id } : null);
    };

    const loadUser = async () => {
      const mine = ++epoch;
      newest = null as CurrentUser | null;
      let next: CurrentUser | null = null;
      try {
        // readUserCache reads the namespaced key asynchronously and runs the
        // verified legacy `user_data` migration when needed.
        next = await readUserCache();
      } catch {
        next = null;
      }
      // Superseded by a logout or a newer load, or unmounted → discard.
      if (!mounted || mine !== epoch) return;
      apply(next && newest?.id === next.id ? newest : next);
    };
    const onChange = (next: CurrentUser | null) => {
      newest = next;
      if (shown && next?.id === shown.id) newest = next;
    };

    void loadUser();
    const onLogout = () => {
      epoch += 1; // any read still in flight belongs to the previous account
      apply(null);
    };
    const onLogin = () => {
      void loadUser();
    };
    authEvents.on('logout', onLogout);
    authEvents.on('login', onLogin);
    const stopChanges = onUserCacheChange(onChange);
    return () => {
      mounted = false;
      stopChanges();
      authEvents.off('logout', onLogout);
      authEvents.off('login', onLogin);
    };
  }, []);

  return user;
}
