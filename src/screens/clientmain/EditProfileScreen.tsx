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
 * About you, Body and Goal group every existing field on one page.
 * Hairline inputs show pounds/cm beside values; Save is the only primary
 * action. Semantic theme colours keep the surface ready for a dark pass.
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
 * PROFILE-DATE-M: a box that Save refuses comes into sight with its reason. What
 * a save without an answer may have left on the server stands in the copy
 * (food_unsure), so also after a new start no older food list goes over it.
 */
import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Alert,
  ActivityIndicator,
  Keyboard,
  type LayoutChangeEvent,
  type ScrollView,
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
import { typography, radius, spacing, SemanticTokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { MoreStackParamList } from '../../navigation/ClientNavigator';
import { Screen } from '../../ui';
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

const WORKOUT_DAY_OPTIONS = [1, 2, 3, 4, 5, 6, 7];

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

/** What was tapped or typed on this page. Of the food list: the names taken out, and the words picked. */
type Picks = Partial<Omit<FormState, 'dietRestrictions' | 'dietRestrictionsAnswered'>> & { food?: { out: string[]; picked: string[] } };

/** The copy on this phone with the picks on top. The food list keeps every answer nobody touched here. */
function formWith(saved: FormState, { food, ...picks }: Picks): FormState {
  if (!food) return { ...saved, ...picks };
  // None takes out what was shown when it was tapped. An answer that has come in since stands, and None does not.
  const came = restrictionNames(saved.dietRestrictions).some((name) => name !== 'None' && !food.out.includes(name));
  const picked = came ? food.picked.filter((word) => restrictionName(word) !== 'None') : food.picked;
  return { ...saved, ...picks, dietRestrictions: applyRestrictionPicks(saved.dietRestrictions, food.out, picked), dietRestrictionsAnswered: true };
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

const DOB_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDob(value: string): boolean {
  if (!DOB_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // February 30 is read as March 2: the day kept would not be the day typed.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
  const now = new Date();
  if (date > now) return false;
  const yearsAgo = (now.getTime() - date.getTime()) / (365.25 * 24 * 3600 * 1000);
  // Younger than the server takes, and it refuses nearly every page until an older date stands there (backend auth.guard.ts).
  return confirmsMinClientAge(value, now) && yearsAgo <= 110;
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

export default function EditProfileScreen() {
  const { semanticColors: colors } = useTheme();
  const styles = useStyles();
  const navigation = useNavigation<Nav>();
  const currentUser = useCurrentUser();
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
  const tops = useRef<Record<string, number>>({}); // where the food answers, and the boxes Save can refuse, begin on the page
  const placed = (part: string) => (e: LayoutChangeEvent) => { tops.current[part] = e.nativeEvent.layout.y; };
  const still = useReducedMotion();
  const [dobError, setDobError] = useState<string | null>(null);
  const [weightError, setWeightError] = useState<{ field: string; message: string } | null>(null);

  const completion = getProfileCompletion(currentUser);

  const setField = <K extends Exclude<keyof Picks, 'food'>>(key: K, value: Picks[K]) => {
    // A box typed in loses its reason now, not at the next Save: the boxes under it stand in their places again by then.
    if (key === 'dob') setDobError(null); else if (key === weightError?.field) setWeightError(null);
    setPage((prev) => ({ ...prev, picks: { ...prev.picks, [key]: value } }));
  };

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

  const comeTo = (part: string) => pageArea.current?.scrollTo({ y: tops.current[part] ?? 0, animated: !still });

  /** A box that cannot be saved: the reason stands under it, and the page comes to it, for Save stands far below. */
  const refuse = (field: string, message: string) => {
    HapticService.warning();
    setDobError(field === 'dob' ? message : null);
    setWeightError(field === 'dob' ? null : { field, message });
    comeTo(field);
  };

  const handleSave = async () => {
    // From the top of the page, so no reason above the box it comes to goes away at the same moment.
    if (form.dob && !isValidDob(form.dob)) return refuse('dob', 'Enter a date as YYYY-MM-DD for an age between 16 and 110.');
    if (!isValidCurrentWeightLbs(form.currentWeight)) return refuse('currentWeight', 'Enter a current weight between 60 and 700 lbs.');
    if (!isValidHeightCm(form.heightCm)) return refuse('heightCm', 'Enter a height between 90 and 250 cm.');
    if (!isValidTargetWeight(form.targetWeight)) return refuse('targetWeight', 'Enter a weight between 50 and 700 lbs.');
    setDobError(null);
    setWeightError(null);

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

  return (
    <Screen edges={['top']} scrollClearsKeyboard scrollRef={pageArea} contentStyle={styles.content}>
      <View style={styles.header}>
        <HapticPressable
          intent="light"
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </HapticPressable>
        <Text style={styles.title}>Edit profile</Text>
        <View style={styles.backBtn} />
      </View>

      <Text style={styles.lede}>
        Update the details used for daily targets and training preferences.
      </Text>

      <Text style={styles.overline}>ABOUT YOU</Text>
      <Section label="Sex">
        <View style={styles.rowChoices}>
          {SEX_OPTIONS.map((opt) => (
            <ChoicePill
              key={opt.value}
              label={opt.label}
              selected={form.sex === opt.value}
              onPress={() => setField('sex', opt.value)}
              disabled={saving}
            />
          ))}
        </View>
      </Section>

      <Section label="Date of birth" hint="Format: YYYY-MM-DD" onLayout={placed('dob')}>
        <TextInput
          style={[styles.input, dobError ? styles.inputError : null]}
          value={form.dob}
          onChangeText={(t) => setField('dob', t)}
          placeholder="1992-04-15"
          placeholderTextColor={colors.textMuted}
          keyboardType="numbers-and-punctuation"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={10}
          editable={!saving}
          accessibilityLabel="Date of birth"
        />
        {dobError ? <Text style={styles.errorText}>{dobError}</Text> : null}
      </Section>

      <Text style={styles.overline}>BODY</Text>
      <Section label="Current weight" onLayout={placed('currentWeight')}>
        <View style={styles.unitRow}>
          <TextInput
            style={[styles.input, weightError?.field === 'currentWeight' ? styles.inputError : null]}
            value={form.currentWeight}
            onChangeText={(t) => setField('currentWeight', t.replace(/[^0-9.]/g, ''))}
            placeholder="180"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            editable={!saving}
            accessibilityLabel="Current weight in pounds"
          />
          <Text style={styles.unit}>lbs</Text>
        </View>
        {weightError?.field === 'currentWeight' ? <Text style={styles.errorText}>{weightError.message}</Text> : null}
      </Section>

      <Section label="Height" onLayout={placed('heightCm')}>
        <View style={styles.unitRow}>
          <TextInput
            style={[styles.input, weightError?.field === 'heightCm' ? styles.inputError : null]}
            value={form.heightCm}
            onChangeText={(t) => setField('heightCm', t.replace(/[^0-9]/g, ''))}
            placeholder="178"
            placeholderTextColor={colors.textMuted}
            keyboardType="number-pad"
            maxLength={3}
            editable={!saving}
            accessibilityLabel="Height in centimeters"
          />
          <Text style={styles.unit}>cm</Text>
        </View>
        {weightError?.field === 'heightCm' ? <Text style={styles.errorText}>{weightError.message}</Text> : null}
      </Section>

      <Text style={styles.overline}>GOAL</Text>
      <Section label="Target weight" onLayout={placed('targetWeight')}>
        <View style={styles.unitRow}>
          <TextInput
            style={[styles.input, weightError?.field === 'targetWeight' ? styles.inputError : null]}
            value={form.targetWeight}
            onChangeText={(t) => setField('targetWeight', t.replace(/[^0-9.]/g, ''))}
            placeholder="165"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            editable={!saving}
            accessibilityLabel="Target weight in pounds"
          />
          <Text style={styles.unit}>lbs</Text>
        </View>
        {weightError?.field === 'targetWeight' ? <Text style={styles.errorText}>{weightError.message}</Text> : null}
      </Section>

      <Section
        label="Activity level"
        hint="Used with body details to calculate daily calorie targets."
      >
        {ACTIVITY_OPTIONS.map((opt) => (
          <SelectRow
            key={opt.value}
            label={opt.label}
            description={opt.description}
            selected={form.activityLevel === opt.value}
            onPress={() => setField('activityLevel', opt.value)}
            disabled={saving}
          />
        ))}
      </Section>

      <Section
        label="Primary goal"
        hint="Choose a goal for daily calorie targets."
      >
        {GOAL_OPTIONS.map((opt) => (
          <SelectRow
            key={opt.value}
            label={opt.label}
            description={opt.value === 'maintain' || held(opt.value) === false ? opt.description : undefined}
            selected={form.primaryGoal === opt.value}
            onPress={() => setField('primaryGoal', opt.value)}
            disabled={saving}
          />
        ))}
      </Section>

      <Section
        label="Allergies and restrictions"
        hint="Record allergies and dietary restrictions. Pick None if you have none."
        onLayout={placed('food')}
      >
        <View style={styles.rowChoicesWrap}>
          {[...RESTRICTION_CHOICES, ...also].map((label) => (
            <ChoicePill
              key={label}
              label={label}
              selected={pickedRestrictions.includes(label)}
              onPress={() => tapRestriction(label)}
              disabled={saving}
            />
          ))}
        </View>
      </Section>

      <Section label="Diet preference">
        <View style={styles.rowChoicesWrap}>
          {DIET_OPTIONS.map((opt) => (
            <ChoicePill
              key={opt.value}
              label={opt.label}
              selected={form.dietType === opt.value}
              onPress={() => setField('dietType', opt.value)}
              disabled={saving}
            />
          ))}
        </View>
      </Section>

      <Section label="Workout days per week">
        <View style={styles.rowChoices}>
          {WORKOUT_DAY_OPTIONS.map((n) => (
            <ChoicePill
              key={n}
              label={String(n)}
              selected={form.workoutDaysPerWeek === n}
              onPress={() => setField('workoutDaysPerWeek', n)}
              disabled={saving}
            />
          ))}
        </View>
      </Section>

      <Section
        label="Equipment access"
        hint="Record the equipment available for training."
      >
        {GYM_OPTIONS.map((opt) => (
          <SelectRow
            key={opt.value}
            label={opt.label}
            description={opt.description}
            selected={form.gymMembership === opt.value}
            onPress={() => setField('gymMembership', opt.value)}
            disabled={saving}
          />
        ))}
      </Section>

      <HapticPressable
        intent="medium"
        style={[styles.saveBtn, saving ? styles.saveBtnDisabled : null]}
        onPress={handleSave}
        disabled={saving}
        accessibilityRole="button"
        accessibilityLabel="Save profile"
      >
        {saving ? (
          <ActivityIndicator color={colors.textOnAccent} accessibilityLabel="Saving profile" />
        ) : (
          <Text style={styles.saveBtnText}>{isComplete ? 'Save' : 'Save progress'}</Text>
        )}
      </HapticPressable>

      <Text style={styles.footnote}>
        You can revise these any time.
      </Text>
    </Screen>
  );
}

function Section({
  label,
  hint,
  onLayout,
  children,
}: {
  label: string;
  hint?: string;
  onLayout?: (e: LayoutChangeEvent) => void;
  children: React.ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.section} onLayout={onLayout}>
      <Text style={styles.sectionLabel}>{label}</Text>
      {hint ? <Text style={styles.sectionHint}>{hint}</Text> : null}
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function ChoicePill({
  label,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled: boolean;
}) {
  const styles = useStyles();
  return (
    <HapticPressable
      intent="light"
      style={[styles.pill, selected ? styles.pillSelected : null]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
    >
      <Text style={[styles.pillLabel, selected ? styles.pillLabelSelected : null]}>
        {label}
      </Text>
    </HapticPressable>
  );
}

function SelectRow({
  label,
  description,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  disabled: boolean;
}) {
  const { semanticColors: colors } = useTheme();
  const styles = useStyles();
  return (
    <HapticPressable
      intent="light"
      style={[styles.selectRow, selected ? styles.selectRowSelected : null]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.selectRowLabel, selected ? styles.selectRowLabelSelected : null]}>
          {label}
        </Text>
        {description ? <Text style={styles.selectRowDescription}>{description}</Text> : null}
      </View>
      {selected ? (
        <Ionicons name="checkmark-outline" size={20} color={colors.accentText} />
      ) : null}
    </HapticPressable>
  );
}

function useStyles() {
  const { semanticColors } = useTheme();
  return useMemo(() => createStyles(semanticColors), [semanticColors]);
}

const createStyles = (colors: SemanticTokens) => StyleSheet.create({
  // Screen owns the inset top (insets.top + 12) and the page colour.
  content: {
    paddingHorizontal: 24,
    paddingBottom: 64,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  backBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  lede: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing['2xl'],
  },
  section: {
    marginBottom: spacing['2xl'],
  },
  overline: {
    ...typography.eyebrow,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  sectionLabel: {
    ...typography.bodySmall,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  sectionHint: {
    ...typography.bodySmall,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  sectionBody: {
    marginTop: 4,
  },
  rowChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  rowChoicesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pillSelected: {
    borderColor: colors.accentText,
  },
  pillLabel: {
    ...typography.bodySmall,
    color: colors.textMuted,
    fontWeight: '500' as const,
  },
  pillLabelSelected: {
    color: colors.textPrimary,
  },
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  unit: {
    ...typography.bodySmall,
    color: colors.textMuted,
    paddingLeft: spacing.md,
    minWidth: 44,
  },
  input: {
    ...typography.body,
    color: colors.textPrimary,
    flexGrow: 1,
    fontVariant: ['tabular-nums'],
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: 14,
  },
  inputError: {
    borderColor: colors.textPrimary,
  },
  errorText: {
    ...typography.bodySmall,
    color: colors.textPrimary,
    marginTop: 6,
  },
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    marginBottom: 8,
  },
  selectRowSelected: {
    borderColor: colors.accentText,
  },
  selectRowLabel: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '500' as const,
  },
  selectRowLabelSelected: {
    color: colors.textPrimary,
  },
  selectRowDescription: {
    ...typography.bodySmall,
    color: colors.textMuted,
    marginTop: 2,
  },
  saveBtn: {
    backgroundColor: colors.accent,
    minHeight: 52,
    borderRadius: radius.button,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    ...typography.bodyMd,
    color: colors.textOnAccent,
  },
  footnote: {
    ...typography.bodySmall,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
});
