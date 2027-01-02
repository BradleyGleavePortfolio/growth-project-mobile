import { foodApi, logApi } from '../../services/api';
import { enqueue as enqueueFoodLog } from '../../services/foodLogQueue';
import { sendQueued } from '../../services/saveKeys';
import { sessionGeneration } from '../../services/sessionFence';
import { answeredRow, countAnswered } from './answeredFood';
import { shownFor } from './queuedDay';
import { MealType } from '../../types';
import { planLink, type PlanLink } from './planLink';
import { SearchResult } from './types';
import { parseQuantityInput, densityGramsFor, pointNumber } from './macros';
import { foodSaveIntent, withSaveKey } from './saveKey';
import { mealPhotoAfterSave } from './mealPhoto';
import type { LoggedFood } from './undoLogged';

const OZ_TO_GRAMS = 28.3495;

/** The new entry's id from POST /log/food's answer, or null (Repeat reads it too, quickLog.ts). */
export const entryIdOf = (res: { data?: { id?: unknown } } | undefined): string | null =>
  (typeof res?.data?.id === 'string' ? res.data.id : null);

interface SearchLogArgs {
  food: SearchResult;
  date: string;
  mealType: MealType;
  multiplier: number;
  // Optional: the literal qty + unit the user picked (e.g. 6, 'oz'). Stored
  // on LoggedFoodEntry so coaches can read the original intent rather than
  // a derived multiplier.
  originalQuantity?: number;
  originalUnit?: string;
  link?: PlanLink;
}

interface ManualLogArgs {
  foodName: string;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  quantity: string;
  unit: string;
  date: string;
  mealType: MealType;
  link?: PlanLink;
  /** QUICK-ADD: this server keeps carbs and fat that are not known as such (clientStore.carbsFatOptional). */
  carbsFatOptional?: boolean;
}

export class FoodLogValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FoodLogValidationError';
  }
}

// B4: refuse to build a food payload when every macro is unknown. The mapper
// emits NaN for missing values so this check catches the silent-zero saves
// that used to land empty rows on the server.
function assertMacrosFinite(food: Pick<SearchResult, 'calories' | 'protein' | 'carbs' | 'fat' | 'name'>): void {
  const fields: Array<['calories' | 'protein' | 'carbs' | 'fat', number]> = [
    ['calories', food.calories],
    ['protein', food.protein],
    ['carbs', food.carbs],
    ['fat', food.fat],
  ];
  const allNaN = fields.every(([, v]) => !Number.isFinite(v));
  if (allNaN) {
    throw new FoodLogValidationError(
      `Cannot log "${food.name || 'food'}" — no calorie or macro data is available for this item.`,
    );
  }
}

export function buildFoodPayload(food: SearchResult) {
  assertMacrosFinite(food);
  // B4: never silently coerce a missing macro to 0 — if the upstream row
  // genuinely has no value, send null and let the server preserve "unknown".
  const macro = (v: number) => (Number.isFinite(v) ? v : null);
  return {
    name: food.name,
    brand_or_restaurant: food.brand || null,
    category: food.food_category || 'generic',
    serving_description: food.serving_size || '100g',
    // Backend canonical basis is per-100g; honour serving_size_grams when the
    // upstream item declares it (B4: stop hardcoding 100 when the row
    // actually carried a different gram weight).
    serving_size_grams: food.serving_size_grams ?? 100,
    nutrient_basis: food.nutrient_basis ?? 'PER_100G',
    calories: macro(food.calories),
    protein_g: macro(food.protein),
    carbs_g: macro(food.carbs),
    fat_g: macro(food.fat),
    tags: [],
    search_aliases: [],
  };
}

/** FR-916 F1: the log fields of a search or Recent add, and its intent (foodSaveIntent), shared online and queued. */
function searchSave(args: SearchLogArgs) {
  const { food, date, mealType, multiplier, originalQuantity, originalUnit, link } = args;
  // OFF-PHOTO-M: an off_<code> id is sent as is, like usda_ and stored ids: the server logs its one shared food
  // with the product's photo (b#1244). Only a pick with no id makes a food.
  const needsCreate = !food.id;
  const log = {
    date,
    meal_type: mealType,
    quantity_multiplier: multiplier,
    original_quantity: originalQuantity,
    original_unit: originalUnit,
    ...planLink(link),
  };
  const created = needsCreate ? buildFoodPayload(food) : undefined;
  return { food, log, created, intent: foodSaveIntent(log, created ?? food.id) };
}

export async function submitSearchLogOffline(args: SearchLogArgs): Promise<LoggedFood> {
  const { food, log, created, intent } = searchSave(args);
  // FOOD-1-M R3: a key an online try of this same food already sent becomes the queue entry's id.
  return withSaveKey(intent, async (key) => {
    await enqueueFoodLog({
      kind: 'search',
      foodItemId: created ? undefined : food.id,
      food: created,
      // OFFLINE-FOOD-M: what the day shows for this food until the server's entry replaces it.
      shown: shownFor(food),
      log,
    }, key);
    return { key };
  });
}

// LATE-ANSWERS-M: once who tapped in `session` has signed out, no answer comes: it would raise a box, a haptic, an event or a photo for the next person.
export function forWhoTapped<T>(session: number, asked: Promise<T>): Promise<T> {
  const here = () => sessionGeneration() === session;
  return new Promise((resolve, reject) => { asked.then((value) => { if (here()) resolve(value); }, (err) => { if (here()) reject(err); }); });
}

export async function submitSearchLogOnline(args: SearchLogArgs): Promise<LoggedFood> {
  const { food, log, created, intent } = searchSave(args);
  const session = sessionGeneration();
  // FOOD-1-M R3: one key per intended save; a tap again after a lost answer sends the same key.
  const { key: saved, entryId, row } = await forWhoTapped(session, withSaveKey(intent, async (key) => {
    const foodItemId = created ? (await forWhoTapped(session, foodApi.create(created))).data.id : food.id;
    const res = await sendQueued({ binding: null, session }, () =>
      logApi.logFood({ ...log, food_item_id: foodItemId, client_uuid: key }));
    return { key, entryId: entryIdOf(res), row: answeredRow(key, { log, shown: shownFor(food), foodItemId }, res) };
  }));
  countAnswered([row]);
  // MEAL-PHOTO-M (R5): once the save has answered, a photo the open sheet keeps for this meal and day goes with it.
  mealPhotoAfterSave(log, entryId);
  return { key: saved, entryId };
}

// Convert a manual qty + unit pair into grams, so we can store a real
// serving_size_grams instead of the legacy hardcoded 100. Returns null for
// an unweighed portion; the payload stores 0 with PER_SERVING so the app
// does not invent a weight or offer unresolvable conversions.
function manualServingGrams(qty: number, unit: string): number | null {
  const u = (unit || '').trim().toLowerCase();
  if (!Number.isFinite(qty) || qty <= 0) return null;
  if (u === 'g') return qty;
  if (u === 'oz') return qty * OZ_TO_GRAMS;
  if (u === 'cup' || u === 'tbsp' || u === 'tsp') {
    // Manual entry doesn't know the food category, so we have no density
    // table to resolve against — the portion remains unweighed.
    const grams = densityGramsFor({}, u);
    return grams != null ? qty * grams : null;
  }
  // "serving" or unrecognised: gram weight unknown.
  return null;
}

function buildManualPayload(args: ManualLogArgs) {
  const name = args.foodName.trim();
  if (!name) {
    throw new FoodLogValidationError('A food name is required.');
  }
  const qty = parseQuantityInput(args.quantity);
  if (qty == null) {
    throw new FoodLogValidationError('Enter a portion quantity greater than zero.');
  }

  // Require entered values instead of silently turning blanks into measured zeros.
  // QUICK-ADD: carbs and fat left blank go as null where the server keeps "not known".
  const parseMacro = (raw: string): number | null => {
    const trimmed = pointNumber(raw ?? '');
    if (!trimmed) return null;
    const n = Number.parseFloat(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const calories = parseMacro(args.calories);
  const protein = parseMacro(args.protein);
  const carbs = parseMacro(args.carbs);
  const fat = parseMacro(args.fat);
  for (const [label, raw] of [
    ['Calories', args.calories], ['Protein', args.protein],
    ['Carbs', args.carbs], ['Fat', args.fat],
  ]) {
    if (raw.trim() && parseMacro(raw) == null) {
      throw new FoodLogValidationError(`${label} must be zero or a positive number.`);
    }
  }
  if (args.carbsFatOptional && (protein == null || calories == null)) {
    throw new FoodLogValidationError('Enter calories and protein. Use 0 if there is none.');
  }
  if (protein == null || (!args.carbsFatOptional && (carbs == null || fat == null))) {
    throw new FoodLogValidationError('Enter protein, carbs and fat. Use 0 if there is none.');
  }
  if (calories == null) {
    throw new FoodLogValidationError('Enter calories. Use 0 if there is none.');
  }
  const unit = args.unit || 'serving';
  const servingGrams = manualServingGrams(qty, unit);
  const foodPayload = {
    name,
    brand_or_restaurant: null,
    category: 'generic',
    serving_description: `${qty} ${unit}`,
    // 0 denotes an unweighed portion; PER_SERVING preserves its nutrition and
    // the picker does not offer weight conversions until a weight is known.
    serving_size_grams: servingGrams ?? 0,
    nutrient_basis: 'PER_SERVING' as const,
    calories,
    protein_g: protein,
    carbs_g: carbs,
    fat_g: fat,
    tags: [],
    search_aliases: [],
  };
  const logPayload = {
    date: args.date,
    meal_type: args.mealType,
    // PER_SERVING semantics: one log entry = one serving the user described.
    // quantity_multiplier=1 is the honest value; we send the literal
    // qty/unit in original_quantity / original_unit so coaches see intent.
    quantity_multiplier: 1,
    original_quantity: qty,
    original_unit: unit,
    ...planLink(args.link),
  };
  // DAY-READ-REST-M: the coach's meal of a day is one save while its answer is out (withSaveKey `once`).
  return { foodPayload, logPayload, planned: !!args.link?.planSlotId };
}

export async function submitManualLogOffline(args: ManualLogArgs) {
  const { foodPayload, logPayload, planned } = buildManualPayload(args);
  await withSaveKey(foodSaveIntent(logPayload, foodPayload), (key) => enqueueFoodLog({ kind: 'manual', food: foodPayload, log: logPayload }, key), planned);
  return foodPayload.name;
}

// Same write as submitManualLogOnline, plus the new entry's id so a caller
// can offer an in-place Undo (meal plan "Log this meal").
export async function submitManualLogOnlineWithId(args: ManualLogArgs) {
  const { foodPayload, logPayload, planned } = buildManualPayload(args);
  const session = sessionGeneration();
  // FOOD-1-M R3: one key per intended save, kept for a tap again after a lost answer.
  const saved = await forWhoTapped(session, withSaveKey(foodSaveIntent(logPayload, foodPayload), async (key) => {
    const createRes = await forWhoTapped(session, foodApi.create(foodPayload));
    const foodItemId = createRes.data.id;
    const logRes = await sendQueued({ binding: null, session }, () =>
      logApi.logFood({ ...logPayload, food_item_id: foodItemId, client_uuid: key }));
    const { name, calories, protein_g, carbs_g, fat_g } = foodPayload;
    return { name, entryId: entryIdOf(logRes),
      row: answeredRow(key, { log: logPayload, shown: { name, calories, protein_g, carbs_g, fat_g }, foodItemId }, logRes) };
  }, planned));
  countAnswered([saved.row]);
  // MEAL-PHOTO-M (R5): Quick add takes a kept photo the same way.
  mealPhotoAfterSave(logPayload, saved.entryId);
  return { name: saved.name, entryId: saved.entryId };
}

export async function submitManualLogOnline(args: ManualLogArgs) {
  return (await submitManualLogOnlineWithId(args)).name;
}
