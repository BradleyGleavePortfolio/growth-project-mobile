/**
 * Profile completion gating.
 *
 * Cold outbound depends on the backend having enough personalization data
 * to produce a credible plan. The mobile app captures these fields during
 * onboarding, but legacy users (and anyone who skipped a step) can land on
 * Home with a half-empty profile. This module is the single source of truth
 * for "what counts as complete" so Home, Profile, and the Edit screen all
 * agree on the same gate.
 *
 * Field shape matches the snake_case payload returned by `/auth/me` and
 * stored under the `user_data.profile` AsyncStorage key.
 */
import type { CurrentUser } from '../hooks/useCurrentUser';

export type ProfileField =
  | 'sex'
  | 'dob'
  | 'target_weight'
  | 'diet_type'
  | 'workout_days_per_week'
  | 'gym_membership'
  // TDEE-critical fields added when EditProfile expanded to capture them.
  // The lean onboarding flow only collects a subset; the rest are surfaced
  // here so the "Finish your profile" nudge actually leads somewhere
  // meaningful rather than dead-ending on the first six.
  | 'current_weight'
  | 'height_cm'
  | 'activity_level'
  | 'primary_goal'
  // Safety: dietary restrictions / allergies. The recipe engine reads
  // this; an empty value while a real allergy exists is a liability,
  // so we count it as required and block "complete" until answered.
  // The user can still choose "None" — see EditProfileScreen's chip set.
  | 'diet_restrictions';

export interface ProfileCompletionStatus {
  missing: ProfileField[];
  filled: ProfileField[];
  isComplete: boolean;
  percentComplete: number;
}

const REQUIRED_FIELDS: ProfileField[] = [
  'sex',
  'dob',
  'target_weight',
  'diet_type',
  'workout_days_per_week',
  'gym_membership',
  // Added Wave 5 (sale-readiness): TDEE inputs + dietary safety.
  'current_weight',
  'height_cm',
  'activity_level',
  'primary_goal',
  'diet_restrictions',
];

function hasValue(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

const DIET_FROM_PATTERN: Record<string, string> = {
  none: 'omnivore',
  vegetarian: 'vegetarian',
  vegan: 'vegan',
  pescatarian: 'pescatarian',
  keto: 'keto',
  paleo: 'paleo',
  other: 'other',
};
const GOAL_FROM_TYPE: Record<string, string> = {
  fat_loss: 'lose_moderate',
  maintenance: 'maintain',
  muscle_gain: 'gain',
  // A sport or an event: answered, but no choice on Edit profile, which shows none chosen.
  performance: 'performance',
};

type SavedProfile = NonNullable<CurrentUser['profile']>;

/** Where and with what the client trains, from the sign-up consultation: nothing else fills an empty list (equipmentForPlace). */
function equipmentList(p: SavedProfile): string[] {
  return Array.isArray(p.equipment_access) ? p.equipment_access : [];
}

/** Edit profile's choice for the server's gym and equipment columns; undefined when the client never answered. */
function gymFromServer(p: SavedProfile): string | undefined {
  if (p.has_gym_membership === true) return 'yes_regular';
  const equipment = equipmentList(p);
  if (equipment.includes('home_gym')) return 'home_gym';
  // Said a gym at sign-up and took it back on Edit profile: answered, and no choice is made up.
  if (equipment.includes('full_gym')) return 'full_gym';
  return equipment.length > 0 ? 'no_gym' : undefined;
}

/**
 * PROFILE-TRUE-M: the saved equipment list for a place picked on Edit profile, as sign-up writes it (backend
 * consultation-answers.ts), the single pieces kept. The server keeps gym_membership as yes or no only, so without the
 * list Profile would go on naming the old place. Undefined for an empty list, which stays empty: a filled one says the
 * food question was asked (askedWhatToAvoid) and would silence the safety prompt for a client nobody asked.
 */
export function equipmentForPlace(p: SavedProfile | null | undefined, place: string): string[] | undefined {
  const saved = p ? equipmentList(p) : [];
  if (saved.length === 0) return undefined;
  if (place === 'no_gym') return ['bodyweight_only'];
  const pieces = saved.filter((word) => !['full_gym', 'home_gym', 'bodyweight_only'].includes(word));
  return [place === 'home_gym' ? 'home_gym' : 'full_gym', ...pieces];
}

/**
 * PROFILE-NOTICE-M: an empty server restrictions list means "Nothing" only for a client who finished the sign-up
 * consultation. The server finishes it only once "Anything you can't or won't eat?" is answered (409
 * consultation_incomplete), and only its answers fill the equipment list. An account that finished an older
 * sign-up, or left this one halfway, was never asked: its empty list stays unanswered.
 */
function askedWhatToAvoid(p: SavedProfile): boolean {
  return p.onboardingCompleted === true && !!p.dietary_pattern && equipmentList(p).length > 0;
}

/**
 * PROFILE-DATE-M: the day of birth as YYYY-MM-DD. The server keeps a point in time and answers "1990-01-01T00:00:00.000Z";
 * the copy on the phone may hold that or the day alone, under either name. The day is taken as it is written, so no time
 * zone moves it. Cut here, where Edit profile, Profile and the completion read it, a copy saved before is right too.
 */
function dayOfBirth(p: SavedProfile): string | undefined {
  const [own, server] = [p.dob, p.date_of_birth].map((date) => (typeof date === 'string' ? /^\d{4}-\d{2}-\d{2}/.exec(date)?.[0] : undefined));
  return p.dob ?? server ?? own;
}

/**
 * Sign-in and /auth/me return the stored profile row, whose columns use the
 * server names (date_of_birth, current_weight_lbs, goal_type, ...). The app's
 * own writes use the older names. Read the older name first, then the server
 * column, so answers given in onboarding still count after the next sign-in.
 * An empty server restrictions list stays unanswered (safety prompt) unless askedWhatToAvoid.
 */
export function resolveProfileFields(
  p: SavedProfile,
): Record<ProfileField, unknown> {
  const serverRestrictions =
    Array.isArray(p.dietary_restrictions) && (p.dietary_restrictions.length > 0 || askedWhatToAvoid(p))
      ? p.dietary_restrictions
      : undefined;
  return {
    sex: p.sex,
    dob: dayOfBirth(p),
    target_weight: p.target_weight ?? p.target_weight_lbs,
    diet_type: p.diet_type ?? (p.dietary_pattern ? DIET_FROM_PATTERN[p.dietary_pattern] : undefined),
    workout_days_per_week: p.workout_days_per_week,
    gym_membership: p.gym_membership ?? gymFromServer(p),
    current_weight: p.current_weight ?? p.current_weight_lbs,
    height_cm: p.height_cm,
    activity_level: p.activity_level,
    primary_goal: p.primary_goal ?? (p.goal_type ? GOAL_FROM_TYPE[p.goal_type] : undefined),
    diet_restrictions: p.diet_restrictions ?? serverRestrictions,
  };
}

export function getProfileCompletion(
  user: Pick<CurrentUser, 'profile'> | null | undefined,
): ProfileCompletionStatus {
  const profile = user?.profile ? resolveProfileFields(user.profile) : undefined;
  const filled: ProfileField[] = [];
  const missing: ProfileField[] = [];

  for (const field of REQUIRED_FIELDS) {
    const value = profile ? profile[field] : undefined;
    // diet_restrictions has special semantics: a *present* array — even an
    // empty one — is an explicit answer ("I have no restrictions"). Only
    // an undefined / null / non-array value counts as unanswered. This is
    // the safety gate the Recipes prompt and completion nudge depend on.
    if (field === 'diet_restrictions') {
      if (Array.isArray(value)) filled.push(field);
      else missing.push(field);
      continue;
    }
    if (hasValue(value)) {
      filled.push(field);
    } else {
      missing.push(field);
    }
  }

  const total = REQUIRED_FIELDS.length;
  const pct = total === 0 ? 100 : Math.round((filled.length / total) * 100);

  return {
    missing,
    filled,
    isComplete: missing.length === 0,
    percentComplete: pct,
  };
}

/**
 * Human-readable label for a missing field — used in nudge copy. Kept as a
 * small lookup so the wording is reviewed in one place.
 */
export const FIELD_LABEL: Record<ProfileField, string> = {
  sex: 'Sex',
  dob: 'Date of birth',
  target_weight: 'Target weight',
  diet_type: 'Diet preference',
  workout_days_per_week: 'Workout days per week',
  gym_membership: 'Equipment access',
  current_weight: 'Current weight',
  height_cm: 'Height',
  activity_level: 'Activity level',
  primary_goal: 'Primary goal',
  diet_restrictions: 'Allergies and restrictions',
};

/** A field's label inside a sentence: sentence case, so "Add allergies and ...", never "Add Allergies and ...". */
function fieldInSentence(field: ProfileField): string {
  return FIELD_LABEL[field].toLowerCase();
}

/** The missing fields as they read inside a sentence (lower case): "sex, date of birth, and 2 more". */
export function summarizeMissing(missing: ProfileField[]): string {
  if (missing.length === 0) return '';
  if (missing.length === 1) return fieldInSentence(missing[0]);
  if (missing.length === 2) return `${fieldInSentence(missing[0])} and ${fieldInSentence(missing[1])}`;
  const head = missing.slice(0, 2).map(fieldInSentence).join(', ');
  return `${head}, and ${missing.length - 2} more`;
}

/**
 * The six answers daily targets are computed from (EditProfileScreen's
 * tryComputeMacrosFromForm needs all six; finalizeLeanOnboarding uses the
 * same inputs). The other five fields never change a target.
 */
export const TARGET_INPUT_FIELDS: readonly ProfileField[] = [
  'sex',
  'dob',
  'current_weight',
  'height_cm',
  'activity_level',
  'primary_goal',
];

/**
 * Home's "Finish your profile" sentence. It names only what the missing
 * answers really change (B29, SHOTS-134B e):
 *  1. no coach plan, no daily targets shown, a target input missing:
 *     "Add <target inputs> to set daily targets." (only those six are named);
 *  2. a coach plan and something besides allergies missing: the plan line;
 *  3. allergies unanswered: food suggestions read them (backend: Roman's
 *     client context, the AI meal-plan prompt, and coach-shared recipes that
 *     declare a saved allergen are hidden); daily targets never use them;
 *  4. anything else: a plain "Add <fields> to your profile."
 */
export function profileNudgeLine(
  missing: ProfileField[],
  state: { hasCoachPlan: boolean; hasTargets: boolean },
): string {
  const targetInputs = missing.filter((f) => TARGET_INPUT_FIELDS.includes(f));
  if (!state.hasCoachPlan && !state.hasTargets && targetInputs.length > 0) {
    return `Add ${summarizeMissing(targetInputs)} to set daily targets.`;
  }
  if (state.hasCoachPlan && missing.some((f) => f !== 'diet_restrictions')) {
    return `Add ${summarizeMissing(missing)} so your plan reflects you.`;
  }
  if (missing.includes('diet_restrictions')) {
    return 'Add allergies and restrictions so food suggestions take them into account.';
  }
  return `Add ${summarizeMissing(missing)} to your profile.`;
}

/**
 * Form-state shape the EditProfile screen tracks. Strings come straight from
 * TextInputs; ChoicePill selections are typed unions or `null` when nothing
 * is picked yet. Kept here so the API-mapping helper below is unit-testable
 * without rendering the screen.
 */
export interface EditProfileFormState {
  sex: 'male' | 'female' | null;
  dob: string;
  targetWeight: string;
  dietType: string | null;
  workoutDaysPerWeek: number | null;
  gymMembership: string | null;
  // Wave 5 expansion — TDEE inputs + dietary safety.
  currentWeight: string;
  heightCm: string;
  activityLevel:
    | 'sedentary'
    | 'light'
    | 'moderate'
    | 'active'
    | 'very_active'
    | null;
  primaryGoal:
    | 'lose_fast'
    | 'lose_moderate'
    | 'maintain'
    | 'gain'
    | 'gain_fast'
    | 'mobility'
    | null;
  /** Multi-select chip set. Empty array means "answered: none". */
  dietRestrictions: string[];
  /**
   * True once the user has explicitly engaged the restrictions section
   * (saved with selections OR explicitly chose "None"). Without this, an
   * empty array could mean either "I have none" or "I haven't answered" —
   * the safety gate (Recipes prompt + completion gate) needs the
   * difference.
   */
  dietRestrictionsAnswered: boolean;
}

/**
 * Build the snake_case payload that PUT /profile expects. Empty / unset
 * fields are omitted so the backend never receives `null` for a field the
 * user did not touch — this preserves whatever onboarding wrote earlier.
 */
export function buildProfileUpdatePayload(
  form: EditProfileFormState,
): Record<string, string | number | string[]> {
  const payload: Record<string, string | number | string[]> = {};
  if (form.sex) payload.sex = form.sex;
  if (form.dob.trim()) payload.dob = form.dob.trim();
  if (form.targetWeight.trim()) {
    const n = Number(form.targetWeight);
    if (Number.isFinite(n) && n > 0) payload.target_weight = n;
  }
  if (form.dietType) payload.diet_type = form.dietType;
  if (form.workoutDaysPerWeek !== null) {
    payload.workout_days_per_week = form.workoutDaysPerWeek;
  }
  if (form.gymMembership) payload.gym_membership = form.gymMembership;
  if (form.currentWeight.trim()) {
    const n = Number(form.currentWeight);
    if (Number.isFinite(n) && n > 0) payload.current_weight = n;
  }
  if (form.heightCm.trim()) {
    const n = Number(form.heightCm);
    if (Number.isFinite(n) && n > 0) payload.height_cm = n;
  }
  if (form.activityLevel) payload.activity_level = form.activityLevel;
  if (form.primaryGoal) payload.primary_goal = form.primaryGoal;
  if (form.dietRestrictionsAnswered) {
    // We always send the array (even empty) once the user answered, so the
    // backend can record "no restrictions" definitively. Recipe engine
    // treats an empty array as "answered, none" vs absent as "unknown".
    payload.diet_restrictions = form.dietRestrictions;
  }
  return payload;
}
