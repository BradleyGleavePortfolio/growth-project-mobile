import { logApi } from '../../services/api';
import { MealType } from '../../types';
import type { PastMeal } from '../../hooks/useFoodBrowse';
import { SearchResult } from './types';
import { planLink, type PlanLink } from './planLink';
import { foodSaveIntent, withSaveKey } from './saveKey';
import { enqueue as enqueueFoodLog, type QueuedFoodShown } from '../../services/foodLogQueue';
import { sessionGeneration } from '../../services/sessionFence';
import { answeredRow, countAnswered } from './answeredFood';
import { entryIdOf } from './logSubmit';
import { mealPhotoAfterSave } from './mealPhoto';
import type { LoggedFood } from './undoLogged';

// Words in a search that describe the amount rather than the food
// ("2 eggs", "150 g chicken"). They are ignored when matching foods the
// client has already logged.
const AMOUNT_WORDS = new Set(['g', 'gram', 'grams', 'oz', 'ounce', 'ounces', 'cup', 'cups', 'tbsp', 'tsp', 'serving', 'servings', 'x']);

const normalise = (s: string) => s.trim().toLowerCase();
const wordsOf = (f: SearchResult) => `${normalise(f.name)}|${normalise(f.brand ?? '')}`;
/** One food without its id: a name, a brand and the four numbers. Two of one name and brand with other numbers are two foods. */
const nameOf = (f: SearchResult) => [wordsOf(f), f.calories, f.protein, f.carbs, f.fat].join('|');
/** An id the catalog's search made up for a food the server had not stored yet; it stores it under another one. */
const notStored = (f: SearchResult) => !f.id || /^(usda|off)_/.test(f.id);

/**
 * Foods from the client's own recent log that match what is being typed.
 * Shown the moment the client types, before the catalog search returns, so
 * the usual foods are one tap away.
 */
export function matchLoggedFoods(query: string, ...lists: SearchResult[][]): SearchResult[] {
  const words = normalise(query)
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !/^[\d.,]+[a-z]*$/.test(w) && !AMOUNT_WORDS.has(w));
  if (words.length === 0) return [];
  const seen = new Set<string>();
  const matches: SearchResult[] = [];
  for (const list of lists) {
    for (const food of list) {
      const key = food.id || nameOf(food);
      if (seen.has(key)) continue;
      // One food under the catalog's id and under its stored one is one row; two stored foods of one name are two.
      if (matches.some((m) => nameOf(m) === nameOf(food) && (notStored(m) || notStored(food)))) continue;
      const haystack = normalise(`${food.name} ${food.brand ?? ''}`);
      if (words.every((w) => haystack.includes(w))) {
        seen.add(key);
        matches.push({ ...food, from_log: true });
        // Five stand there: the rest of a coach's hundreds of foods is not compared for a letter.
        if (matches.length === 5) return matches;
      }
    }
  }
  return matches;
}

/**
 * Logged-food matches first, then catalog results that are not the same food. FOOD-PAGES-WEEK-ONE-M: a logged food takes
 * the typed count from the server's row of that food, by its id, else by its name with the same serving words (the count
 * is of that portion).
 */
export function mergeWithLoggedMatches(logged: SearchResult[], catalog: SearchResult[]): SearchResult[] {
  if (logged.length === 0) return catalog;
  const ids = new Set(logged.map((f) => f.id).filter(Boolean));
  const names = new Set(logged.map(nameOf));
  const rest = catalog.filter(
    (f) => !(f.id && ids.has(f.id)) && !names.has(nameOf(f)),
  );
  const counted = logged.map((f) => {
    const words = normalise(f.serving_size ?? '');
    const row = catalog.find((c) => !!f.id && c.id === f.id)
      ?? catalog.find((c) => !!words && wordsOf(c) === wordsOf(f) && normalise(c.serving_size ?? '') === words);
    return row?.typed_servings ? { ...f, typed_servings: row.typed_servings } : f;
  });
  return [...counted, ...rest];
}

export interface RepeatMealResult {
  added: number;
  failedNames: string[];
}

/**
 * Logs every food of a past meal into `mealType` on `date` with the exact
 * saved portion (same food item, same multiplier, same entered amount), so
 * the copied meal has the same calories and macros as the original.
 */
/** `link`: the plan meal or usual-day meal this repeat fills (FOODLINK), sent on every food. `logged` takes what Undo needs of each. */
export async function repeatPastMeal(meal: PastMeal, date: string, mealType: MealType, link?: PlanLink, logged: LoggedFood[] = []): Promise<RepeatMealResult> {
  const session = sessionGeneration();
  const settled = await Promise.allSettled(
    meal.entries.map((e) => {
      const log = {
        date,
        meal_type: mealType,
        quantity_multiplier: e.quantityMultiplier,
        original_quantity: e.originalQuantity,
        original_unit: e.originalUnit,
        ...planLink(link),
      };
      // FR-916 F1: each food is its own save, keyed by what it sends (foodSaveIntent), so the same food
      // sent again after a lost answer, by Repeat or from Recent as the alert says, sends the same key.
      // The same food twice in this meal is two saves of one intent: each takes its own key (withSaveKey).
      return withSaveKey(foodSaveIntent(log, e.foodItemId), async (key) => {
        const res = await logApi.logFood({ ...log, food_item_id: e.foodItemId, client_uuid: key });
        logged.push({ key, entryId: entryIdOf(res) });
        return { id: entryIdOf(res), row: answeredRow(key, { log, shown: e.shown ?? shownOfEntry(e), foodItemId: e.foodItemId }, res) };
      });
    }),
  );
  // One step for the whole meal; an answer that comes after a sign-out counts for nobody.
  const saved = settled.map((s) => (s.status === 'fulfilled' ? s.value : null));
  if (sessionGeneration() === session) countAnswered(saved.map((s) => s?.row ?? null));
  // FIX-992R2 (LO-992R1 B1, LS-992R1 B1): as logSubmit's two online saves, the meal's first saved food, in the meal's
  // order, takes a photo the open sheet keeps for this meal and day. Never awaited; the saves above are as before.
  mealPhotoAfterSave({ date, meal_type: mealType }, saved.find((s) => s?.id)?.id ?? null);
  const failedNames = meal.entries
    .filter((_e, i) => settled[i].status === 'rejected')
    .map((e) => e.name);
  return { added: meal.entries.length - failedNames.length, failedNames };
}

/**
 * OFFLINE-FOOD-M: Repeat with no signal. Each food of the meal goes to the offline queue as its own
 * save with its own key (the same intent and key rule as repeatPastMeal, so a food whose online try
 * lost its answer keeps that key), with the same portion; the queue sends each once on reconnect.
 * One at a time, in the meal's order. Returns the number queued; a failed write throws after the
 * foods before it are queued (the caller says what was saved).
 */
/**
 * LS-931 B3: a meal entry from a producer that kept no `shown` still shows in the day: its name and
 * its calories per unit (the entry's calories are for its own multiplier). Macros it does not hold
 * stay unknown rather than invented.
 */
function shownOfEntry(e: PastMeal['entries'][number]): QueuedFoodShown {
  const k = e.quantityMultiplier;
  const perUnit = Number.isFinite(e.calories) && Number.isFinite(k) && k > 0 ? e.calories / k : null;
  return { name: e.name, calories: perUnit, protein_g: null, carbs_g: null, fat_g: null };
}

export async function queuePastMeal(meal: PastMeal, date: string, mealType: MealType, link?: PlanLink, logged: LoggedFood[] = []): Promise<number> {
  let queued = 0;
  for (const e of meal.entries) {
    const log = {
      date,
      meal_type: mealType,
      quantity_multiplier: e.quantityMultiplier,
      original_quantity: e.originalQuantity,
      original_unit: e.originalUnit,
      ...planLink(link),
    };
    await withSaveKey(foodSaveIntent(log, e.foodItemId), async (key) => {
      await enqueueFoodLog({ kind: 'search', foodItemId: e.foodItemId, shown: e.shown ?? shownOfEntry(e), log }, key);
      logged.push({ key });
    });
    queued += 1;
  }
  return queued;
}

/** "1 serving", "2 servings", "150 g", "0.5 cup" */
export function formatPortion(quantity: number, unit: string): string {
  const qty = String(Math.round(quantity * 100) / 100);
  if (unit === 'serving') return `${qty} ${quantity === 1 ? 'serving' : 'servings'}`;
  return `${qty} ${unit}`;
}
