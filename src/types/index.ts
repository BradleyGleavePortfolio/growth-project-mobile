import type { WearableProvider } from '../api/wearablesConnectionsApi';

export interface User {
  id: string;
  role: 'coach' | 'client';
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  coachId?: string;
  status: 'active' | 'archived' | 'pending_verification' | 'verified';
  createdAt: string;
  updatedAt: string;
}

export interface ClientProfile {
  id: string;
  userId: string;
  coachId: string;
  sex?: 'male' | 'female';
  dob?: string;
  currentWeight?: number;
  targetWeight?: number;
  height?: number;
  activityLevel?: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
  primaryGoal?: 'lose_fast' | 'lose_moderate' | 'maintain' | 'gain' | 'gain_fast' | 'mobility';
  dietType?: string;
  eatHabits?: string;
  foodPrefs?: string;
  restrictions?: string;
  mealsPerDay?: number;
  timeline?: number;
  tdee?: number;
  calorieTarget?: number;
  proteinTarget?: number;
  carbTarget?: number;
  fatTarget?: number;
  gymMembership?: 'yes_regular' | 'yes_occasional' | 'home_gym' | 'no_gym';
  workoutDaysPerWeek?: number;
  fitnessLevel?: 'beginner' | 'intermediate' | 'advanced' | 'athlete';
  preferredSnacks?: string;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DietType =
  | 'omnivore'
  | 'vegetarian'
  | 'vegan'
  | 'pescatarian'
  | 'keto'
  | 'paleo'
  | 'mediterranean'
  | 'other';

export type DietRestriction =
  | 'gluten_free'
  | 'dairy_free'
  | 'nut_free'
  | 'shellfish_free'
  | 'soy_free'
  | 'egg_free'
  | 'halal'
  | 'kosher';

export interface FoodLog {
  id: string;
  userId: string;
  coachId: string;
  date: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  foodName: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  quantity: number;
  unit: string;
  createdAt: string;
  // F-3: the original user-entered quantity/unit pair the backend stores
  // alongside `quantity_multiplier` (e.g. "6 oz chicken" not
  // "1.7008x chicken"). Both are optional because legacy rows do not
  // carry them; consumers fall back to `quantity` + `unit` when absent.
  originalQuantity?: number;
  originalUnit?: string;
  foodItemId?: string;
  quantityMultiplier?: number;
  foodItem?: import('../utils/log/types').SearchResult;
  // FOODLINK: the plan meal this entry was logged for, and the coachless usual day's mark, from the entry
  // itself (GET /log/daily), so they survive a relaunch, a sign-in and a cleared cache.
  planSlotId?: string;
  fillsUsualMeal?: boolean;
  // OFFLINE-FOOD-M: the save's key (client_uuid) as the server stored it; a food saved offline shows
  // under that same key until the server's entry replaces it.
  clientUuid?: string;
  // OFFLINE-FOOD-M: set only on a food saved offline and still on this phone: 'waiting' to send, or
  // 'refused' by the server (shown, not counted).
  offline?: 'waiting' | 'refused';
  /** QUICK-ADD: the numbers of this food that are not known; `carbs` and `fat` above are 0 for them. */
  notKnown?: { carbs: boolean; fat: boolean };
  /** FOOD-PHOTO-M: the client's photo of this food. */
  photo?: FoodPhoto;
}

/** FOOD-PHOTO-M: a photo of a meal as the server sends it. The link runs out at `expires_at` (15 minutes); null when none could be made. */
export interface FoodPhoto {
  url: string | null;
  width: number;
  height: number;
  expires_at: string;
}

export interface WeightLog {
  id: string;
  userId: string;
  coachId: string;
  date: string;
  weight: number;
  unit: 'lbs' | 'kg';
  notes?: string;
  createdAt: string;
  /** OFFLINE-WATER-WEIGHT-M: the save's key (client_uuid) when the server row carries one, or a queued weigh-in's id. */
  clientUuid?: string;
  /** REFINE-972: a weigh-in waiting on this phone (queued, not sent yet): the chart's dashed hollow ring. */
  pending?: boolean;
  /** ONE-WEIGHT-M: the device this weight came from (oneWeight.ts). None: the client typed it in TGP. */
  source?: WearableProvider;
}

export interface MealPlan {
  id: string;
  userId: string;
  coachId: string;
  weekStart: string;
  planData: string;
  createdAt: string;
  updatedAt: string;
}

export interface Recipe {
  id: string;
  name: string;
  category: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  servings: number;
  ingredients: string;
  instructions: string;
  tags: string;
  isCustom: boolean;
  userId?: string;
  coachId?: string;
  imageUrl?: string;
  createdAt: string;
}

export interface WaterLog {
  id: string;
  userId: string;
  coachId: string;
  date: string;
  amount: number;
  unit: string;
  createdAt: string;
}

export interface FastingSession {
  id: string;
  userId: string;
  coachId: string;
  startTime: string;
  endTime?: string;
  targetHours: number;
  completed: boolean;
  notes?: string;
  createdAt: string;
}

export interface AuthToken {
  userId: string;
  role: 'coach' | 'client';
  issuedAt: number;
  expiresAt: number;
}

export interface AuthState {
  currentUser: User | null;
  authToken: AuthToken | null;
  role: 'coach' | 'client' | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type PrimaryGoal = 'lose_fast' | 'lose_moderate' | 'maintain' | 'gain' | 'gain_fast' | 'mobility';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface ShoppingItem {
  id: string;
  name: string;
  category: string;
  checked: boolean;
  quantity?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'ai';
  text: string;
  timestamp: string;
}
