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
    calories: number;
    protein_g: number;
    /** Null: not known (utils/log/notKnown.ts). */
    carbs_g: number | null;
    fat_g: number | null;
  };
  /** The meal's photo; null or absent when it has none (or an older server). */
  photo?: CoachMealPhoto | null;
}

interface FoodTimelinePage {
  meals?: RecordedFoodEntry[];
  error?: string;
}

export class FoodReviewUnavailableError extends Error {}

// The timeline returns at most 100 entries per slice, with mealsCursor
// supported by the existing controller. A 30-day review routinely exceeds
// one page; never present that first page as the complete food history.
// Servers that sort the meals slice by eat date only can repeat the
// boundary day's entries on the next page, so each entry id is kept once.
export async function loadCoachFoodReview(clientId: string, days: 7 | 14 | 30) {
  const meals: RecordedFoodEntry[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (;;) {
    const query = new URLSearchParams({ days: String(days) });
    if (cursor) query.set('mealsCursor', cursor);
    const { data } = await api.get<FoodTimelinePage>(
      `/coach/clients/${clientId}/timeline?${query.toString()}`,
    );
    if (data.error) {
      throw new FoodReviewUnavailableError('This client is not available. Return to Clients and select a current client.');
    }
    if (!Array.isArray(data.meals)) {
      throw new FoodReviewUnavailableError('Food logs were not returned. Refresh to load the client’s recorded meals.');
    }
    for (const entry of data.meals) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      meals.push(entry);
    }
    if (data.meals.length < 100) return { meals };
    // Page from the last raw row, even when it was a repeat.
    cursor = data.meals[data.meals.length - 1].id;
  }
}
