/**
 * EditProfileScreen — captures the personalization fields that the backend
 * uses for daily targets and training preferences.
 *
 * Field set is tied to lib/profileCompletion: sex, DOB, target weight, diet
 * preference, weekly workout days, and equipment access. The backend column
 * for equipment access is currently `gym_membership` (yes_regular /
 * yes_occasional / home_gym / no_gym) — UI copy is written so it can later
 * absorb a finer-grained equipment schema without renaming the screen.
 *
 * PROFILE-EDIT-C-M: a page of the green "You" family (StyleCYouPage.tsx, drawing
 * C_profile). About you, Body and Goal group every field on white cards; Save is
 * the only primary action and stays in the foot. Height is typed in feet and
 * inches and the date of birth as month, day, year; the form keeps centimeters
 * and the ISO day, and an answer nobody changed is sent exactly as it was saved.
 * Back cancels without writing; validation stays beside its own input.
 *
 * On save we PUT the populated fields (snake_case to match
 * the backend), update the local user_data cache, and pop back to the
 * previous screen.
 *
 * PROFILE-SAVE-M: a save can be answered up to 30 s later. By then this phone
 * may hold another account, or none: such an answer writes nothing, says
 * nothing, counts nothing and moves no page (the AGE-RECORD-M check).
 *
 * PROFILE-TRUE-M: while a save works every choice and box is off, so what is
 * shown as picked is what is saved; a failed save turns them on again. Back
 * stays on, and the answer closes this page alone.
 *
 * PROFILE-REOPEN-M: the page shows the copy on this phone, with only what was
 * tapped or typed here on top (Picks). So a page opened again while a save
 * still runs takes over what that save changed. Save fills the request from
 * the copy as it is then, after any save of this client that is on its way.
 *
 * PROFILE-DATE-M: a box that Save refuses comes into sight with its reason, which
 * is read out as well. What a save without an answer may have left on the server
 * stands in the copy (food_unsure), so also after a new start no older food list
 * goes over it.
 */
import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  AccessibilityInfo,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  type ScrollView,
  type TextInputProps,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import HapticPressable from '../../components/HapticPressable';
import { Ionicons } from '@expo/vector-icons';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useCaloriesHeld } from '../../hooks/useCaloriesHeld';
import { useCurrentUser, type CurrentUser } from '../../hooks/useCurrentUser';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { profileApi } from '../../services/api';
import { queryClient } from '../../services/queryClient';
import { refreshRecipeReads } from '../../lib/recipeAllergens';
import { errorMessage } from '../../types/common';
import { track } from '../../lib/analytics';
import { HapticService } from '../../ui/haptics/haptics.service';
import { colors as palette, gold, layout, radius, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { OwnMark, OwnPictureSwitch, OwnPictureWords, useOwnPictureReady } from '../../components/profile/OwnPicture';
import { nameOrNull } from '../../utils/userName';
import { MoreStackParamList } from '../../navigation/ClientNavigator';
import { PrimaryButton, Screen } from '../../ui';
import { placeOnPage } from '../../ui/layout/keepInView';
import { StyleCGroup, StyleCRing, StyleCSection, StyleCYouBar, StyleCYouBody, StyleCYouMasthead, styleCRow, styleCYouContent } from '../../ui/layout/StyleCYouPage';
import {
  getProfileCompletion,
  buildProfileUpdatePayload,
  equipmentForPlace,
  resolveProfileFields,
  ProfileField,
} from '../../lib/profileCompletion';
import { applyRestrictionPicks, restrictionName, restrictionNames, RESTRICTION_CHOICES, toggleRestriction } from '../../lib/foodRestrictions';
import { readServerProfile } from '../../lib/profileOnboarding';
import { confirmsMinClientAge } from '../../lib/ageGate';
import { isoToTypedDate, typeDate, typedDateToIso } from '../../utils/date';
import { calcBMR, calcTDEE, calcMacros, calculateAge } from '../../utils/nutrition';
import { patchUserCache, readUserCache, readUserCacheSync } from '../../lib/userCache';

type Nav = NativeStackNavigationProp<MoreStackParamList, 'EditProfile'>;

type Sex = 'male' | 'female';
type DietType =
  | 'omnivore'
  | 'vegetarian'
  | 'vegan'
  | 'pescatarian'
  | 'keto'
  | 'paleo'
  | 'mediterranean'
  | 'other';
type GymMembership = 'yes_regular' | 'yes_occasional' | 'home_gym' | 'no_gym';
type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';
type PrimaryGoal =
  | 'lose_fast'
  | 'lose_moderate'
  | 'maintain'
  | 'gain'
  | 'gain_fast'
  | 'mobility';

const SEX_OPTIONS: { value: Sex; label: string }[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
];

const DIET_OPTIONS: { value: DietType; label: string }[] = [
  { value: 'omnivore', label: 'Omnivore' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'pescatarian', label: 'Pescatarian' },
  { value: 'keto', label: 'Keto' },
  { value: 'paleo', label: 'Paleo' },
  { value: 'mediterranean', label: 'Mediterranean' },
  { value: 'other', label: 'Other' },
];

const GYM_OPTIONS: { value: GymMembership; label: string; description: string }[] = [
  { value: 'yes_regular', label: 'A gym', description: 'Three or more sessions a week' },
  { value: 'yes_occasional', label: 'A gym, now and then', description: 'One or two sessions a week' },
  { value: 'home_gym', label: 'Home setup', description: 'Dumbbells, bands, or a small rack at home' },
  { value: 'no_gym', label: 'Bodyweight only', description: 'Outdoors or living-room training' },
];

const WORKOUT_DAY_ROWS = [[1, 2, 3, 4], [5, 6, 7]];

const ACTIVITY_OPTIONS: {
  value: ActivityLevel;
  label: string;
  description: string;
}[] = [
  { value: 'sedentary',   label: 'Sedentary',     description: 'Desk job, little movement' },
  { value: 'light',       label: 'Lightly active', description: 'Light walking, 1–3 sessions a week' },
  { value: 'moderate',    label: 'Moderately active', description: 'Steady training, 3–5 sessions a week' },
  { value: 'active',      label: 'Active',        description: 'Hard training, 5+ sessions a week' },
  { value: 'very_active', label: 'Very active',   description: 'Two-a-days or physical job' },
];

// Only the server makes a client's number, and it knows these three goals (backend macros/macro-calculator.ts: -500, 0,
// +300). "Up to": it keeps to a lowest number. Whose calories it holds sees the goal without the number (useCaloriesHeld).
const GOAL_OPTIONS: { value: PrimaryGoal; label: string; description: string }[] = [
  { value: 'lose_moderate', label: 'Lose weight',  description: 'Up to 500 calories a day less than you burn' },
  { value: 'maintain',      label: 'Maintain',     description: 'As many calories as you burn' },
  { value: 'gain',          label: 'Build muscle', description: 'Up to 300 calories a day more than you burn' },
];
/** Answers without a row of their own, as the server keeps them (backend profile.service.ts, GOAL_FROM_LEGACY). */
const GOAL_KEPT_AS: Record<string, PrimaryGoal> = { lose_fast: 'lose_moderate', gain_fast: 'gain', mobility: 'maintain' };

interface FormState {
  sex: Sex | null;
  dob: string;
  targetWeight: string;
  dietType: DietType | null;
  workoutDaysPerWeek: number | null;
  gymMembership: GymMembership | null;
  // Wave 5: TDEE inputs + dietary safety.
  currentWeight: string;
  heightCm: string;
  activityLevel: ActivityLevel | null;
  primaryGoal: PrimaryGoal | null;
  /** The words as saved ("nuts", "Nut Allergy"); lib/foodRestrictions names them. */
  dietRestrictions: string[];
  /** True once the client has touched the list on this page: only then is it sent. */
  dietRestrictionsAnswered: boolean;
}

/** A height as its two boxes hold it. */
type Height = { feet: string; inches: string };
/**
 * What was tapped or typed on this page. The date as it stands in its box, and both boxes of the height from the first key
 * on. Of the food list: the names taken out, and the words picked.
 */
type Picks = Partial<Omit<FormState, 'heightCm' | 'dietRestrictions' | 'dietRestrictionsAnswered'>> & { height?: Height; food?: { out: string[]; picked: string[] } };

/** The copy on this phone with the picks on top. The food list keeps every answer nobody touched here. */
function formWith(saved: FormState, { food, dob, height, ...picks }: Picks): FormState {
  const form = {
    ...saved,
    ...picks,
    dob: dob === undefined ? saved.dob : typedDateToIso(dob) ?? dob, // what is no date yet stays as typed: Save refuses it
    heightCm: height ? typedHeight(height, saved.heightCm) : saved.heightCm,
  };
  if (!food) return form;
  // None takes out what was shown when it was tapped. An answer that has come in since stands, and None does not.
  const came = restrictionNames(saved.dietRestrictions).some((name) => name !== 'None' && !food.out.includes(name));
  const picked = came ? food.picked.filter((word) => restrictionName(word) !== 'None') : food.picked;
  return { ...form, dietRestrictions: applyRestrictionPicks(saved.dietRestrictions, food.out, picked), dietRestrictionsAnswered: true };
}

/**
 * One client's saves from this page while the app runs. `last` ends with the newest one: the next save waits for it, or
 * it would send the old values back.
 */
let saves: { id?: string; last: Promise<void> } = { last: Promise.resolve() };

/** Writes profile answers into the copy on this phone. It has them at once; the disk may refuse, and the save goes on. */
async function keepOnPhone(profile: object): Promise<void> {
  try {
    await patchUserCache({ profile: profile as never });
  } catch (err) {
    console.warn('EditProfile: failed to refresh local user_data', err);
  }
}

function profileToForm(profile: CurrentUser['profile']): FormState {
  // Older names first, then the server columns (resolveProfileFields).
  const p = profile ? resolveProfileFields(profile) : undefined;
  const sexRaw = p?.sex;
  const dietRaw = p?.diet_type;
  const gymRaw = p?.gym_membership;
  const activityRaw = p?.activity_level;
  const goalRaw = GOAL_KEPT_AS[String(p?.primary_goal)] ?? p?.primary_goal;
  const restrictionsRaw = p?.diet_restrictions;

  const sex: Sex | null =
    sexRaw === 'male' || sexRaw === 'female' ? sexRaw : null;
  const dietType: DietType | null = DIET_OPTIONS.some((o) => o.value === dietRaw)
    ? (dietRaw as DietType)
    : null;
  const gymMembership: GymMembership | null = GYM_OPTIONS.some((o) => o.value === gymRaw)
    ? (gymRaw as GymMembership)
    : null;
  const activityLevel: ActivityLevel | null = ACTIVITY_OPTIONS.some(
    (o) => o.value === activityRaw,
  )
    ? (activityRaw as ActivityLevel)
    : null;
  const primaryGoal: PrimaryGoal | null = GOAL_OPTIONS.some((o) => o.value === goalRaw)
    ? (goalRaw as PrimaryGoal)
    : null;

  // An array is an answer, and an empty one says "none" ("Nothing" at sign-up): None shows as picked. Anything else
  // (undefined, null, text) is unanswered: the list stays blank and the safety nudge fires.
  const saved = Array.isArray(restrictionsRaw)
    ? restrictionsRaw.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : null;

  return {
    sex,
    dob: typeof p?.dob === 'string' ? p.dob : '',
    targetWeight: typeof p?.target_weight === 'number' ? String(p.target_weight) : '',
    dietType,
    workoutDaysPerWeek:
      typeof p?.workout_days_per_week === 'number' ? p.workout_days_per_week : null,
    gymMembership,
    currentWeight:
      typeof p?.current_weight === 'number' ? String(p.current_weight) : '',
    heightCm: typeof p?.height_cm === 'number' ? String(p.height_cm) : '',
    activityLevel,
    primaryGoal,
    dietRestrictions: saved?.length === 0 ? ['None'] : saved ?? [],
    dietRestrictionsAnswered: false,
  };
}

/** A saved height to the nearest inch, as Profile writes it (formatHeight in lib/consultation/copy.ts). */
const wholeInches = (cm: string) => Math.round(Number(cm) / 2.54);
function feetAndInches(cm: string): Height {
  return cm ? { feet: String(Math.floor(wholeInches(cm) / 12)), inches: String(wholeInches(cm) % 12) } : { feet: '', inches: '' };
}
/** The centimeters of a typed height: the saved number while the boxes say what they said of it, else as the sign-up writes it. */
function typedHeight({ feet, inches }: Height, saved: string): string {
  if (!feet && !inches) return '';
  const typed = Number(feet) * 12 + Number(inches);
  return saved && typed === wholeInches(saved) ? saved : String(Math.round(typed * 2.54 * 10) / 10);
}

const DOB_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Why a date of birth cannot be saved; null when it can. */
function dobProblem(value: string): string | null {
  const date = new Date(`${value}T00:00:00Z`);
  // February 30 is read as March 2: the day kept would not be the day typed.
  if (!DOB_RE.test(value) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return 'Enter a real date as month, day, year, for example 04/15/1992.';
  }
  const now = new Date();
  const yearsAgo = (now.getTime() - date.getTime()) / (365.25 * 24 * 3600 * 1000);
  // Younger than the server takes, and it refuses nearly every page until an older date stands there (backend auth.guard.ts).
  return date <= now && confirmsMinClientAge(value, now) && yearsAgo <= 110 ? null : 'Enter a date of birth for an age between 16 and 110.';
}

function isValidTargetWeight(raw: string): boolean {
  if (!raw) return true;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 50 && n <= 700;
}

function isValidCurrentWeightLbs(raw: string): boolean {
  if (!raw) return true;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 60 && n <= 700;
}

function isValidHeightCm(raw: string): boolean {
  if (!raw) return true;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 90 && n <= 250;
}

/**
 * Compute calorie + macro targets from the form when we have all four
 * required inputs (current_weight, height, dob, sex) + an activity bucket
 * + a goal. Returns null if any are missing — caller must not send the
 * partial result. Mirrors `finalizeLeanOnboarding`'s tryComputeMacros.
 */
function tryComputeMacrosFromForm(form: FormState): {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  tdee: number;
} | null {
  if (!form.currentWeight.trim() || !form.heightCm.trim()) return null;
  if (!form.dob || !form.sex) return null;
  if (!form.activityLevel || !form.primaryGoal) return null;
  const weightLbs = Number(form.currentWeight);
  const heightCm = Number(form.heightCm);
  if (!Number.isFinite(weightLbs) || weightLbs <= 0) return null;
  if (!Number.isFinite(heightCm) || heightCm <= 0) return null;
  const age = calculateAge(form.dob);
  if (!Number.isFinite(age) || age <= 0) return null;
  const bmr = calcBMR(weightLbs, heightCm, age, form.sex);
  const tdee = calcTDEE(bmr, form.activityLevel);
  const out = calcMacros(weightLbs, tdee, form.primaryGoal);
  return {
    calories: out.calories,
    protein: out.protein,
    carbs: out.carbs,
    fat: out.fat,
    tdee: out.tdee,
  };
}

/** The words of this page grow to twice their size, as the rows of StyleCYouPage.tsx do; a pill's, like a button's, to 1.6. */
const GROWS = 2;

export default function EditProfileScreen() {
  const navigation = useNavigation<Nav>();
  const currentUser = useCurrentUser();
  const { semanticColors: sc } = useTheme();
  const pictures = useOwnPictureReady();
  const name = nameOrNull(currentUser?.name, currentUser?.email) ?? '';
  const held = useCaloriesHeld();
  const saved = useMemo(() => profileToForm(currentUser?.profile), [currentUser]);
  const [page, setPage] = useState<{ id?: string; picks: Picks; also: string[] }>({ picks: {}, also: [] });
  // The picks are one person's: they start anew when the copy is first read, and for the next person.
  const own = page.id === currentUser?.id ? page : { id: currentUser?.id, picks: {}, also: [] };
  // A saved answer without a choice of its own (Halal only, Something else) is shown after the choices, to be taken out.
  // Shown once it stays, so nothing under it moves when the copy changes.
  const also = restrictionNames([...own.also, ...saved.dietRestrictions]).filter((name) => !RESTRICTION_CHOICES.includes(name));
  if (own !== page || also.length > own.also.length) setPage({ ...own, also });
  const form = useMemo(() => formWith(saved, own.picks), [saved, own.picks]);
  const [saving, setSaving] = useState(false);
  const pageArea = useRef<ScrollView>(null);
  const parts = useRef<Record<string, View | null>>({}); // the food answers, and the fields Save can refuse
  const part = (name: string) => (box: View | null) => { parts.current[name] = box; };
  const still = useReducedMotion();
  const [refused, setRefused] = useState<{ field: string; message: string } | null>(null);

  const completion = getProfileCompletion(currentUser);

  /** `next` is told the picks before this one: a key goes on from what its box holds by then. */
  const pick = (key: keyof Picks, next: (before: Picks) => Picks) => {
    // A box typed in loses its reason now, not at the next Save: the boxes under it stand in their places again by then.
    if (key === refused?.field) setRefused(null);
    setPage((prev) => ({ ...prev, picks: { ...prev.picks, ...next(prev.picks) } }));
  };
  const setField = <K extends Exclude<keyof Picks, 'dob' | 'height' | 'food'>>(key: K, value: Picks[K]) => pick(key, (before) => ({ ...before, [key]: value }));

  // Any tap answers the question, also one that takes "None" off again.
  const tapRestriction = (name: string) => {
    setPage((prev) => {
      const { out = [], picked = [] } = prev.picks.food ?? {};
      const before = formWith(saved, prev.picks).dietRestrictions;
      const after = toggleRestriction(before, name, saved.dietRestrictions);
      const shown = restrictionNames(after);
      // Only an answer that was saved or sent can be taken out. One tapped on and off again here leaves the list as it is.
      const known = restrictionNames([...saved.dietRestrictions, ...(currentUser?.profile?.food_unsure ?? [])]);
      const food = {
        out: [...out, ...restrictionNames(before).filter((n) => known.includes(n))].filter((n) => !shown.includes(n)),
        picked: after.filter((word) => [name, ...restrictionNames(picked)].includes(restrictionName(word))),
      };
      return { ...prev, picks: { ...prev.picks, food } };
    });
  };
  const pickedRestrictions = restrictionNames(form.dietRestrictions);

  /** The answer can come after Back, or with another page over this one: the target is this stack, the source this page. */
  const closeThisPage = () => {
    const stack = navigation.getState?.();
    if (stack) navigation.dispatch({ ...CommonActions.goBack(), target: stack.key });
    else navigation.goBack();
  };

  /** The page rolls until this part begins just under the green bar. */
  const comeTo = (name: string) => {
    const at = placeOnPage(pageArea.current, parts.current[name]);
    if (at) pageArea.current?.scrollTo({ y: Math.max(0, at.top - 12), animated: !still });
  };

  /**
   * A box that cannot be saved: the reason stands under it, and the page comes to it. The keyboard goes: with large text
   * there is no room over it for both, and an iPhone would bring the box in use back instead (useFieldInView).
   */
  const refuse = (field: string, message: string) => {
    HapticService.warning();
    Keyboard.dismiss();
    setRefused({ field, message });
    comeTo(field);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true }); // Android reads the live words
  };

  const handleSave = async () => {
    // From the top of the page, so no reason above the box it comes to goes away at the same moment.
    const dayProblem = form.dob ? dobProblem(form.dob) : null;
    if (dayProblem) return refuse('dob', dayProblem);
    if (!isValidCurrentWeightLbs(form.currentWeight)) return refuse('currentWeight', 'Enter a current weight between 60 and 700 lbs.');
    const { feet, inches } = own.picks.height ?? { feet: '', inches: '' };
    if (Number(inches) > 11 || (inches && !feet)) return refuse('height', 'Enter feet, and inches from 0 to 11.');
    // 90 to 250 cm: of whole inches that is 36 to 98.
    if (!isValidHeightCm(form.heightCm)) return refuse('height', 'Enter a height between 3 ft 0 in and 8 ft 2 in.');
    if (!isValidTargetWeight(form.targetWeight)) return refuse('targetWeight', 'Enter a weight between 50 and 700 lbs.');
    setRefused(null);

    if (Object.keys(buildProfileUpdatePayload(form)).length === 0) {
      navigation.goBack();
      return;
    }

    Keyboard.dismiss(); // the boxes are off while Save works
    setSaving(true);
    const who = readUserCacheSync() ?? (await readUserCache());
    const held = () => {
      const now = readUserCacheSync();
      return who !== null && now !== null && now.id === who.id;
    };
    if (saves.id !== who?.id) saves = { id: who?.id, last: Promise.resolve() };
    const mine = saves, earlier = mine.last;
    let ended: () => void = () => undefined;
    mine.last = new Promise((resolve) => { ended = resolve; });
    try {
      await earlier;
      if (who && !held()) return;
      const { food, gymMembership } = own.picks;
      // The server is asked first, and the copy taken after it: what Profile has read by then stands on this page too.
      const row = food ? await readServerProfile(who?.id) : null;
      if (who && !held()) return;
      const copy = readUserCacheSync()?.profile ?? currentUser?.profile;
      const onPhone = profileToForm(copy);
      const now = formWith(onPhone, own.picks);
      // None was tapped and stood here when Save was pressed, and an allergy has come in since: nothing is sent, and the
      // page, which stays open, shows it. Left with Back there is no page to show it on: the save goes on, allergy kept.
      if (pageArea.current && food && pickedRestrictions.includes('None') && !restrictionNames(now.dietRestrictions).includes('None')) {
        comeTo('food');
        return;
      }
      const payload = buildProfileUpdatePayload(now);
      const equipment = gymMembership ? equipmentForPlace(copy, gymMembership) : undefined;
      if (equipment) payload.equipment_access = equipment;

      // If we have every TDEE input, recompute targets so the user does NOT
      // need to re-onboard. The lean flow only runs once; subsequent changes
      // (weight, activity bump) flow through here.
      const macros = tryComputeMacrosFromForm(now);
      if (macros) {
        payload.tdee = macros.tdee;
        payload.calorie_target = macros.calories;
        payload.protein_target = macros.protein;
        payload.carbs_target = macros.carbs;
        payload.fat_target = macros.fat;
      }

      if (food) {
        // The server's list can hold more than this phone's copy (saved on another phone since, or at the end of a
        // sign-up whose last read had no answer): only what the client picked or took out here changes in it.
        // So it can after a save nobody has answered. An answer in it that this page neither shows nor took out must not
        // get lost unseen: without a read nothing is sent.
        const shown = restrictionNames(now.dietRestrictions);
        const unsure = copy?.food_unsure ?? [];
        const unseen = shown.includes('None') ? [] : restrictionNames(unsure).filter((name) => ![...shown, ...food.out, 'None'].includes(name));
        if (!row && (unseen.length > 0 || (copy?.dietary_restrictions === null && !Array.isArray(copy.diet_restrictions)))) {
          throw Object.assign(new Error('saved restrictions unknown'), { code: 'ERR_NETWORK' });
        }
        const list = applyRestrictionPicks(row?.dietary_restrictions ?? onPhone.dietRestrictions, food.out, now.dietRestrictions);
        // Until this save is answered the server may hold any of these. Kept with the copy, so a new start knows it too.
        const may = [...new Set([...unsure, ...(row?.dietary_restrictions ?? []), ...list])].filter((word) => restrictionName(word) !== 'None');
        if (who && may.length > 0) void keepOnPhone({ food_unsure: may });
        payload.diet_restrictions = list;
      }
      await profileApi.update(payload);
      if (!held()) return;
      // The server may have worked out new numbers: Macros, the meal plan and the food week ask again.
      void queryClient.invalidateQueries({ queryKey: ['macros', 'me'] });
      // Saved allergies decide which shared recipes are hidden: read the recipe lists again.
      if (Array.isArray(payload.diet_restrictions)) refreshRecipeReads(queryClient);

      // If we just recomputed macros, persist them locally so Home picks
      // them up immediately on the next render.
      if (macros) {
        try {
          await AsyncStorage.setItem('macro_targets', JSON.stringify(macros));
        } catch {
          // Best-effort.
        }
        if (!held()) return;
      }

      // Refresh local user_data so Home + Profile reflect the change without
      // requiring a /auth/me round-trip.
      await keepOnPhone(food ? { ...payload, food_unsure: [] } : payload);
      if (!held()) return;

      track('profile_edit_saved', {
        fields: Object.keys(payload),
        previously_missing: completion.missing.length,
        macros_recomputed: !!macros,
      });
      // Phase 11 / Track 3: success haptic on profile saved
      HapticService.success();
      closeThisPage();
    } catch (err) {
      if (!held()) return;
      // Phase 11 / Track 3: error haptic on failed profile save
      HapticService.error();
      Alert.alert(
        "Couldn't save",
        errorMessage(err, 'Profile changes were not saved. Check the connection and try again.'),
      );
    } finally {
      ended();
      setSaving(false);
    }
  };

  const isComplete = (() => {
    const next: ProfileField[] = [];
    // Answered, though the form holds no choice to send (a sport as the goal, "Prefer not to say", an untouched list).
    const answered = (field: ProfileField) => completion.filled.includes(field);
    if (!form.sex && !answered('sex')) next.push('sex');
    if (!form.dob) next.push('dob');
    if (!form.targetWeight) next.push('target_weight');
    if (!form.dietType) next.push('diet_type');
    if (form.workoutDaysPerWeek === null) next.push('workout_days_per_week');
    if (!form.gymMembership && !answered('gym_membership')) next.push('gym_membership');
    if (!form.currentWeight) next.push('current_weight');
    if (!form.heightCm) next.push('height_cm');
    if (!form.activityLevel) next.push('activity_level');
    if (!form.primaryGoal && !answered('primary_goal')) next.push('primary_goal');
    if (!form.dietRestrictionsAnswered && !answered('diet_restrictions')) next.push('diet_restrictions');
    return next.length === 0;
  })();

  /** A choice of this page: what it says, whether it is the one, and what a tap does. */
  const choice = (label: string, selected: boolean, onPress: () => void) => ({ label, selected, onPress, disabled: saving });
  const field = (name: string) => ({ name, area: part(name), reason: refused?.field === name ? refused.message : undefined, off: saving });
  const height = own.picks.height ?? feetAndInches(saved.heightCm);
  const typeHeight = (typed: Partial<Height>) => pick('height', (before) => ({ height: { ...(before.height ?? height), ...typed } }));

  return (
    <Screen
      edges={['top']}
      scrollRef={pageArea}
      contentStyle={styleCYouContent}
      header={<StyleCYouBar onBack={() => navigation.goBack()} />}
      footer={(
        <PrimaryButton
          testID="edit-save"
          label={isComplete ? 'Save' : 'Save progress'}
          accessibilityLabel="Save profile"
          loading={saving}
          haptic={false}
          onPress={() => { void HapticService.mediumImpact?.(); void handleSave(); }}
        />
      )}
    >
      <StyleCYouMasthead title="Edit profile" line="Update the details used for daily targets and training preferences."
        mark={pictures ? (
          <OwnMark id={currentUser?.id} name={name} tile={[s.face, { backgroundColor: sc.surface.forestBand }]}>
            {name ? <View style={[s.face, { backgroundColor: sc.surface.forestBand }]}><Text maxFontSizeMultiplier={1.4} style={[typography.h1, { color: sc.textOnAccent }]}>{name.charAt(0).toUpperCase()}</Text></View> : null}
          </OwnMark>
        ) : undefined}>
        <OwnPictureWords who="client" />
      </StyleCYouMasthead>
      <StyleCYouBody>
        <OwnPictureSwitch />
        <StyleCSection title="About you">
          <StyleCGroup>
            <Question label="Sex" />
            {SEX_OPTIONS.map((opt) => (
              <SelectRow key={opt.value} {...choice(opt.label, form.sex === opt.value, () => setField('sex', opt.value))} />
            ))}
            <Field
              {...field('dob')}
              label="Date of birth"
              hint="Month, day, year"
              boxes={[{
                spoken: 'Date of birth', value: own.picks.dob ?? isoToTypedDate(saved.dob), placeholder: 'MM/DD/YYYY', keyboardType: 'number-pad', maxLength: 10,
                onChangeText: (t) => pick('dob', (before) => ({ dob: typeDate(t, before.dob ?? isoToTypedDate(saved.dob)) })),
              }]}
            />
          </StyleCGroup>
        </StyleCSection>

        <StyleCSection title="Body">
          <StyleCGroup>
            <Field
              {...field('currentWeight')}
              label="Current weight"
              boxes={[{ spoken: 'Current weight in pounds', value: form.currentWeight, unit: 'lbs', placeholder: '180', onChangeText: (t) => setField('currentWeight', t.replace(/[^0-9.]/g, '')) }]}
            />
            <Field
              {...field('height')}
              label="Height"
              boxes={[
                // Feet alone are saved with 0 inches, so the example beside them is 0. A tap picks the number: the next figure takes its place.
                { spoken: 'Height, feet', value: height.feet, unit: 'ft', placeholder: '5', keyboardType: 'number-pad', maxLength: 1, selectTextOnFocus: true, onChangeText: (t) => typeHeight({ feet: t.replace(/[^0-9]/g, '') }) },
                { spoken: 'Height, inches', value: height.inches, unit: 'in', placeholder: height.feet ? '0' : '10', keyboardType: 'number-pad', maxLength: 2, selectTextOnFocus: true, onChangeText: (t) => typeHeight({ inches: t.replace(/[^0-9]/g, '') }) },
              ]}
            />
          </StyleCGroup>
        </StyleCSection>

        <StyleCSection title="Goal">
          <StyleCGroup>
            <Field
              {...field('targetWeight')}
              label="Target weight"
              boxes={[{ spoken: 'Target weight in pounds', value: form.targetWeight, unit: 'lbs', placeholder: '165', onChangeText: (t) => setField('targetWeight', t.replace(/[^0-9.]/g, '')) }]}
            />
          </StyleCGroup>
          <StyleCGroup>
            <Question label="Activity level" hint="Used with body details to calculate daily calorie targets." />
            {ACTIVITY_OPTIONS.map((opt) => (
              <SelectRow key={opt.value} description={opt.description} {...choice(opt.label, form.activityLevel === opt.value, () => setField('activityLevel', opt.value))} />
            ))}
          </StyleCGroup>
          <StyleCGroup>
            <Question label="Primary goal" hint="Choose a goal for daily calorie targets." />
            {GOAL_OPTIONS.map((opt) => (
              <SelectRow
                key={opt.value}
                description={opt.value === 'maintain' || held(opt.value) === false ? opt.description : undefined}
                {...choice(opt.label, form.primaryGoal === opt.value, () => setField('primaryGoal', opt.value))}
              />
            ))}
          </StyleCGroup>
          <View ref={part('food')} testID="edit-food" collapsable={false}>
            <StyleCGroup>
              <Question label="Allergies and restrictions" hint="Record allergies and dietary restrictions. Pick None if you have none.">
                <View style={s.pills}>
                  {[...RESTRICTION_CHOICES, ...also].map((label) => (
                    <ChoicePill key={label} {...choice(label, pickedRestrictions.includes(label), () => tapRestriction(label))} />
                  ))}
                </View>
              </Question>
            </StyleCGroup>
          </View>
          <StyleCGroup>
            <Question label="Diet preference">
              <View style={s.pills}>
                {DIET_OPTIONS.map((opt) => (
                  <ChoicePill key={opt.value} {...choice(opt.label, form.dietType === opt.value, () => setField('dietType', opt.value))} />
                ))}
              </View>
            </Question>
          </StyleCGroup>
          <StyleCGroup>
            <Question label="Workout days per week">
              {WORKOUT_DAY_ROWS.map((row) => (
                <View key={row[0]} style={s.days}>
                  {row.map((n) => <ChoicePill key={n} even {...choice(String(n), form.workoutDaysPerWeek === n, () => setField('workoutDaysPerWeek', n))} />)}
                  {row.length < 4 ? <View style={s.even} /> : null}
                </View>
              ))}
            </Question>
          </StyleCGroup>
          <StyleCGroup>
            <Question label="Equipment access" hint="Record the equipment available for training." />
            {GYM_OPTIONS.map((opt) => (
              <SelectRow key={opt.value} description={opt.description} {...choice(opt.label, form.gymMembership === opt.value, () => setField('gymMembership', opt.value))} />
            ))}
          </StyleCGroup>
        </StyleCSection>
        <Text maxFontSizeMultiplier={GROWS} style={[s.small, s.last]}>You can revise these any time.</Text>
      </StyleCYouBody>
    </Screen>
  );
}

/** What a card asks, in ink, and what it is for; the pills stand in it, the rows of a choice under it. */
function Question({ label, hint, children }: { label: string; hint?: string; children?: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={s.question}>
      <Text maxFontSizeMultiplier={GROWS} style={[styleCRow.label, { color: sc.textPrimary }]}>{label}</Text>
      {hint ? <Text maxFontSizeMultiplier={GROWS} style={s.small}>{hint}</Text> : null}
      {children}
    </View>
  );
}

interface Box extends Pick<TextInputProps, 'value' | 'placeholder' | 'onChangeText' | 'maxLength' | 'keyboardType' | 'selectTextOnFocus'> { spoken: string; unit?: string }

/**
 * A field of C_profile: its small label, the value under it, the unit at the right on that line. The whole row opens the
 * box. The edge at its left is forest while it is in use, and gold while a reason stands under the value.
 */
function Field({ name, label, hint, reason, boxes, area, off }: {
  name: string; label: string; hint?: string; reason?: string; boxes: Box[]; area: React.Ref<View>; off: boolean;
}) {
  const { semanticColors: sc } = useTheme();
  const inputs = useRef<(TextInput | null)[]>([]);
  const [inUse, setInUse] = useState<string | null>(null);
  /** A tap beside the box. A screen reader meets the box alone. */
  const opens = (i: number) => ({ accessible: false, focusable: false, disabled: off, onPress: () => inputs.current[i]?.focus() });
  return (
    <Pressable ref={area} testID={`edit-${name}`} {...opens(0)} style={s.field}>
      <Text maxFontSizeMultiplier={GROWS} style={s.small}>{label}</Text>
      <View style={s.boxes}>
        {boxes.map(({ spoken, unit, ...input }, i) => (
          <Pressable key={spoken} {...opens(i)} style={s.box}>
            <TextInput
              keyboardType="decimal-pad"
              {...input}
              ref={(it) => { inputs.current[i] = it; }}
              accessibilityLabel={spoken}
              editable={!off}
              autoCapitalize="none"
              autoCorrect={false}
              maxFontSizeMultiplier={GROWS}
              placeholderTextColor={sc.textMuted}
              onFocus={() => setInUse(spoken)}
              onBlur={() => setInUse((now) => (now === spoken ? null : now))}
              style={[s.value, { color: sc.textPrimary }]}
            />
            {unit ? <Text maxFontSizeMultiplier={GROWS} style={s.small}>{unit}</Text> : null}
          </Pressable>
        ))}
      </View>
      {reason ? <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={GROWS} style={[s.small, { color: sc.textPrimary }]}>{reason}</Text> : null}
      {hint ? <Text maxFontSizeMultiplier={GROWS} style={s.small}>{hint}</Text> : null}
      {reason || inUse ? <View pointerEvents="none" style={[s.edge, { backgroundColor: reason ? gold[500] : sc.accent }]} /> : null}
    </Pressable>
  );
}

interface ChoiceProps { label: string; selected: boolean; onPress: () => void; disabled: boolean }

/** White with a hairline; forest with a check once chosen. The check has its room beforehand, so no pill moves at a tap. */
function ChoicePill({ label, selected, onPress, disabled, even }: ChoiceProps & { /** As wide as the others in its row. */ even?: boolean }) {
  const { semanticColors: sc } = useTheme();
  const color = selected ? sc.textOnAccent : sc.textPrimary;
  return (
    <HapticPressable
      intent="light"
      containerStyle={even ? s.even : s.fits}
      style={[s.pill, even && s.evenPill, selected ? { backgroundColor: sc.accent, borderColor: sc.accent } : { backgroundColor: sc.bgSurface, borderColor: sc.surface.sageLine }]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
    >
      {selected ? <View pointerEvents="none" style={s.check}><Ionicons name="checkmark" size={14} color={color} /></View> : null}
      <Text maxFontSizeMultiplier={1.6} style={[s.pillLabel, { color }]}>{label}</Text>
    </HapticPressable>
  );
}

function SelectRow({ label, description, selected, onPress, disabled }: ChoiceProps & { description?: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <HapticPressable
      intent="light"
      style={styleCRow.row}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
    >
      <StyleCRing on={selected} />
      <View style={s.fill}>
        <Text maxFontSizeMultiplier={GROWS} style={[styleCRow.label, { color: sc.textPrimary }]}>{label}</Text>
        {description ? <Text maxFontSizeMultiplier={GROWS} style={s.small}>{description}</Text> : null}
      </View>
    </HapticPressable>
  );
}

const s = StyleSheet.create({
  face: { width: 64, height: 64, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  small: { ...typography.bodySmall, lineHeight: 20, color: palette.graphite },
  fill: { flex: 1, minWidth: 0 },
  question: { paddingHorizontal: 16, paddingVertical: 14, gap: 4 },
  field: { minHeight: 60, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  boxes: { flexDirection: 'row', gap: 24 },
  box: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  value: { ...typography.body, lineHeight: 22, flex: 1, minWidth: 0, minHeight: 28, padding: 0, fontVariant: ['tabular-nums'] },
  edge: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 3 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  days: { flexDirection: 'row', gap: 8, marginTop: 4 },
  even: { flex: 1 },
  fits: { maxWidth: '100%' },
  pill: {
    minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 22, paddingVertical: 10,
    borderRadius: radius.chip, borderWidth: StyleSheet.hairlineWidth,
  },
  evenPill: { paddingHorizontal: 0 },
  check: { position: 'absolute', top: 0, bottom: 0, left: 5, justifyContent: 'center' },
  pillLabel: { ...typography.bodySmall, lineHeight: 20, fontFamily: typography.bodyMd.fontFamily, fontWeight: typography.bodyMd.fontWeight, textAlign: 'center' },
  last: { textAlign: 'center' },
});
