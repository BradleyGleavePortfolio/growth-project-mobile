/**
 * One `/v1/log/daily` entry as the app's FoodLog row. Moved unchanged from clientStore's day loader
 * (GOAL-927-M, OPERATOR RULING 4) so the loader and the meal plan's eaten marks read one map; the
 * loader's day becomes the `day` parameter. Pure.
 */
import type { FoodLog, FoodPhoto } from '../../types';
import { mapFoodItem, type RawFoodItem } from './mapFoodItem';
import { notKnownOf } from './notKnown';

// Wire shape returned by /v1/log/daily.
export interface DailyLogEntry {
  id: string;
  food_item_id: string;
  user_id: string;
  meal_type: FoodLog['mealType'];
  quantity_multiplier: number;
  original_quantity?: number | null;
  original_unit?: string | null;
  logged_at?: string;
  created_at?: string;
  food_item?: RawFoodItem;
  plan_slot_id?: string | null;
  fills_usual_meal?: boolean;
  client_uuid?: string | null;
  photo?: FoodPhoto | null;
}

// The existing mapping intentionally writes both `foodName` (the
// canonical FoodLog field) and a duplicate `name` consumed by older
// screens; FoodLog itself doesn't declare `name`, so we have to
// double-cast through unknown to keep both shapes in flight without
// re-introducing `any`.
// TODO(types): drop the duplicate `name` field once all consumers
// read `foodName` directly.
export function foodLogFromDailyEntry(e: DailyLogEntry, day: string): FoodLog {
  // F-3 fix: surface original_quantity/original_unit so meal cards
  // can render "6 oz chicken" instead of the hardcoded
  // "1 serving" placeholder. Falls back to the multiplier when the
  // backend row is legacy and has no original_* fields.
  const hasOriginal =
    typeof e.original_quantity === 'number' &&
    !!e.original_unit &&
    (e.original_unit || '').trim().length > 0;
  return ({
    id: e.id,
    foodItemId: e.food_item_id,
    quantityMultiplier: e.quantity_multiplier,
    foodItem: e.food_item ? mapFoodItem(e.food_item) : undefined,
    foodName: e.food_item?.name || '',
    name: e.food_item?.name || '',
    calories: Math.round((e.food_item?.calories || 0) * e.quantity_multiplier),
    protein: Math.round((e.food_item?.protein_g || 0) * e.quantity_multiplier),
    carbs: Math.round((e.food_item?.carbs_g || 0) * e.quantity_multiplier),
    fat: Math.round((e.food_item?.fat_g || 0) * e.quantity_multiplier),
    notKnown: notKnownOf(e.food_item),
    mealType: e.meal_type,
    date: day,
    quantity: hasOriginal
      ? (e.original_quantity as number)
      : e.quantity_multiplier,
    unit: hasOriginal ? (e.original_unit as string) : 'serving',
    originalQuantity:
      typeof e.original_quantity === 'number'
        ? e.original_quantity
        : undefined,
    originalUnit: e.original_unit ? e.original_unit : undefined,
    userId: e.user_id,
    planSlotId: e.plan_slot_id || undefined,
    fillsUsualMeal: e.fills_usual_meal === true || undefined,
    clientUuid: e.client_uuid || undefined,
    photo: e.photo || undefined,
    coachId: '',
    createdAt: e.logged_at || e.created_at || new Date().toISOString(),
  } as FoodLog & { name: string });
}

/** DAY-READ-REST-M: the way back, for a food the server has answered and no read has brought yet. */
export function entryOfFoodLog(l: FoodLog): DailyLogEntry {
  const m = l.quantityMultiplier || 1;
  return {
    id: l.id, food_item_id: l.foodItemId ?? '', user_id: l.userId, meal_type: l.mealType, quantity_multiplier: m, original_quantity: l.originalQuantity,
    original_unit: l.originalUnit, logged_at: l.createdAt, plan_slot_id: l.planSlotId, fills_usual_meal: l.fillsUsualMeal, client_uuid: l.clientUuid, photo: l.photo,
    food_item: { id: l.foodItemId, name: l.foodName, calories: l.calories / m, protein_g: l.protein / m,
      carbs_g: l.notKnown?.carbs ? null : l.carbs / m, fat_g: l.notKnown?.fat ? null : l.fat / m },
  };
}
