import api from '../services/api';

/** COACH-MEAL-PHOTO-M (203-D8): the server's MealPhoto (b:src/log/meal-photo.service.ts:22-27); `url` is a link signed for
 *  900 s, or null when it could not be signed. */
export interface CoachMealPhoto {
  url: string | null;
  width: number;
  height: number;
  expires_at: string;
}

export interface RecordedFoodEntry {
  id: string;
  date: string;
  /** When it was saved; it puts the foods of one meal in order. */
  logged_at?: string | null;
  meal_type: string;
  quantity_multiplier: number;
  original_quantity?: number | null;
  original_unit?: string | null;
  notes?: string | null;
  food_item: {
    name: string;
    brand_or_restaurant?: string | null;
    /** The food's own serving in words, "1 slice (16g)". */
    serving_description?: string | null;
    calories: number;
    protein_g: number;
    /** Null: not known (utils/log/notKnown.ts). */
    carbs_g: number | null;
    fat_g: number | null;
  };
  /** The meal's photo; null or absent when it has none (or an older server). */
  photo?: CoachMealPhoto | null;
}

/** FAST-FOOD-M (owner #DYN-E125): a fast of the client's own timer (server: src/coach/client-fasts.ts). */
export interface ClientFast {
  id: string;
  start_time: string;
  /** Null while it runs. */
  end_time: string | null;
  /** The client's own day it ended on, YYYY-MM-DD; their today while it runs. A plain day, never a moment. */
  day: string;
}

interface FoodTimelinePage {
  meals?: RecordedFoodEntry[];
  /** Absent from a server of before FAST-FOOD-BE: nothing is said of fasts. */
  fasts?: ClientFast[];
  /** The zone by which `day` is counted ("America/Los_Angeles"): the client's, else their coach's, else Pacific; absent from an older server. */
  client_time_zone?: string | null;
  error?: string;
}

export class FoodReviewUnavailableError extends Error {}
/** The client is not this coach's any more, or never was. */
export const NOT_YOUR_CLIENT = 'This client is not available. Return to Clients and select a current client.';

// The timeline returns at most 100 entries per slice, with mealsCursor
// supported by the existing controller. A 30-day review routinely exceeds
// one page; never present that first page as the complete food history.
// Servers that sort the meals slice by eat date only can repeat the
// boundary day's entries on the next page, so each entry id is kept once.
// The fasts come a hundred a page too, with a fastsCursor of their own.
export async function loadCoachFoodReview(clientId: string, days: 7 | 14 | 30 | 90) {
  const meals = new Map<string, RecordedFoodEntry>();
  const fasts = new Map<string, ClientFast>();
  const query = new URLSearchParams({ days: String(days) });
  for (;;) {
    const { data } = await api.get<FoodTimelinePage>(
      `/coach/clients/${clientId}/timeline?${query.toString()}`,
    );
    if (data.error) {
      throw new FoodReviewUnavailableError(NOT_YOUR_CLIENT);
    }
    if (!Array.isArray(data.meals)) {
      throw new FoodReviewUnavailableError('Food logs were not returned. Refresh to load the client’s recorded meals.');
    }
    const page = { meals: data.meals, fasts: Array.isArray(data.fasts) ? data.fasts : [] };
    for (const entry of page.meals) meals.set(entry.id, entry);
    for (const fast of page.fasts) fasts.set(fast.id, fast);
    if (page.meals.length < 100 && page.fasts.length < 100) {
      return { meals: [...meals.values()], fasts: [...fasts.values()], timeZone: data.client_time_zone ?? null };
    }
    // Page from the last raw row, even when it was a repeat.
    if (page.meals.length) query.set('mealsCursor', page.meals[page.meals.length - 1].id);
    if (page.fasts.length) query.set('fastsCursor', page.fasts[page.fasts.length - 1].id);
  }
}
