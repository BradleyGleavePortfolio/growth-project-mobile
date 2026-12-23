/**
 * PROFILE-NOTICE-M: saved profile rows with every column, as the server answers them at sign-in and on GET /auth/me.
 * Today's sign-up writes them in the server's src/onboarding/consultation-answers.ts (profileFieldsFromAnswers).
 */

/** Finished today's sign-up: a gym, dairy to avoid, a goal of losing weight, and a goal weight. */
export const SIGNED_UP = {
  id: 'profile-1',
  user_id: 'client-1',
  height_cm: 178,
  current_weight_lbs: 172,
  target_weight_lbs: 165 as number | null,
  date_of_birth: '1992-04-15T00:00:00.000Z',
  sex: 'female',
  activity_level: 'moderate',
  goal_type: 'fat_loss',
  workout_experience: 'beginner',
  has_gym_membership: true,
  preferred_snacks: [] as string[],
  dietary_pattern: 'none' as string | null,
  dietary_restrictions: ['dairy'],
  workout_days_per_week: 3,
  equipment_access: ['full_gym'],
  macro_target_calories: 1650,
  macro_target_protein_g: 130,
  macro_target_carbs_g: 170,
  macro_target_fat_g: 50,
  avatar_url: null,
  bio: null,
  weight_unit: 'lbs' as const,
  meals_per_day: 3,
  water_goal_oz: null,
  calorie_display: 'net',
  onboardingCompleted: true as boolean | null,
  injuries: [] as string[],
  food_preferences: null,
  preferred_training_time: 'morning',
  updated_at: '2026-12-22T09:00:00.000Z',
};

/** "Anything you can't or won't eat?" answered "Nothing": the server stores an empty list. */
export const EATS_EVERYTHING = { dietary_restrictions: [] as string[] };
/** "At home, with some equipment", and a pair of dumbbells. */
export const HOME_SETUP = { has_gym_membership: false, equipment_access: ['home_gym', 'dumbbells'] };
/** "At home or anywhere, no equipment". */
export const NO_EQUIPMENT = { has_gym_membership: false, equipment_access: ['bodyweight_only'] };
/** The goal to train for a sport or an event. */
export const SPORT_GOAL = { goal_type: 'performance' };
/** The client this job is about: all three answers. */
export const ALL_THREE = { ...EATS_EVERYTHING, ...HOME_SETUP, ...SPORT_GOAL };

/** Finished an older sign-up, which never filled the equipment list: nobody asked about allergies. */
export const NEVER_ASKED = { ...SIGNED_UP, ...EATS_EVERYTHING, equipment_access: [] as string[] };
