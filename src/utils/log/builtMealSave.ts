/**
 * BOWL-PHONE: a meal built at a restaurant counter, saved as one line of the day, and its usual logged again. Online, offline
 * and as a change of a line; one key for each intended save, as every food (saveKey.ts).
 */
import { builtMealApi } from '../../services/api';
import { sendBuilt } from '../../services/builtMealSend';
import { enqueue } from '../../services/foodLogQueue';
import { sendQueued } from '../../services/saveKeys';
import { sessionGeneration } from '../../services/sessionFence';
import { mealWords, startOf, totalOf } from '../../lib/builtMeal/rules';
import type { BuiltMeal, Menu, MenuPart, SentMeal, Usual } from '../../lib/builtMeal/types';
import type { MealType } from '../../types';
import { answeredRow, countAnswered } from './answeredFood';
import { entryIdOf, forWhoTapped } from './logSubmit';
import { mealPhotoAfterSave } from './mealPhoto';
import { planLink, type PlanLink } from './planLink';
import { foodSaveIntent, withSaveKey } from './saveKey';
import type { SearchResult } from './types';

/** The longest text the server takes for a food's portion. */
const WORDS_MOST = 200;

const picksOf = (menu: Menu, meal: BuiltMeal, makeUsual?: boolean): SentMeal => ({
  chain: menu.key, version: menu.version, start: meal.start, ...(meal.count !== undefined ? { count: meal.count } : {}),
  picks: meal.picks, ...(makeUsual === undefined ? {} : { usual: makeUsual }),
});

export interface BuiltSave { menu: Menu; meal: BuiltMeal; date: string; mealType: MealType; link?: PlanLink; /** The switch on the page; none where there was no switch. */ makeUsual?: boolean }

/** The line as the day shows it, its picks, and the same meal as an ordinary food (builtMealSend.ts says when that goes). */
function builtSave({ menu, meal, date, mealType, link, makeUsual }: BuiltSave) {
  const { kcal: calories, protein_g, carbs_g, fat_g } = totalOf(menu, meal);
  const name = startOf(menu, meal)?.line ?? menu.name;
  const numbers = { name, calories, protein_g, carbs_g, fat_g };
  const food = {
    ...numbers, brand_or_restaurant: menu.name, category: 'generic', serving_description: mealWords(menu, meal).slice(0, WORDS_MOST),
    serving_size_grams: 0, nutrient_basis: 'PER_SERVING' as const, tags: [], search_aliases: [],
  };
  const log = { date, meal_type: mealType, quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving', ...planLink(link) };
  return { food, log, shown: numbers, built: picksOf(menu, meal, makeUsual) };
}

/** Logs the meal. With no signal it waits in the phone's queue under the same key; throws when the answer is lost. */
export async function saveBuiltMeal(args: BuiltSave, online: boolean): Promise<void> {
  const { food, log, shown, built } = builtSave(args);
  const { usual: _usual, version: _version, ...what } = built;
  const intent = foodSaveIntent(log, what);
  if (!online) {
    await withSaveKey(intent, (key) => enqueue({ kind: 'manual', food, log, shown, built }, key));
    return;
  }
  const session = sessionGeneration();
  const { entryId, row } = await forWhoTapped(session, withSaveKey(intent, async (key) => {
    const res = await sendBuilt({ id: key, food, log, built }, (call) => sendQueued({ binding: null, session }, call));
    return { entryId: entryIdOf(res as { data?: { id?: unknown } }), row: answeredRow(key, { log, shown }, res) };
  }));
  countAnswered([row]);
  mealPhotoAfterSave(log, entryId);
}

/** Rewrites a line of the day: the same line, its day, meal and time as they were. Online only, as every edit of a line. */
export async function changeBuiltMeal(entryId: string, { menu, meal, makeUsual }: Pick<BuiltSave, 'menu' | 'meal' | 'makeUsual'>): Promise<void> {
  await forWhoTapped(sessionGeneration(), builtMealApi.change(entryId, { ...picksOf(menu, meal, makeUsual) }));
}

/** "Log it": the usual is a food of the client's own, one serving of it. */
export const usualFood = (u: Usual): SearchResult => ({
  id: u.food_item_id, name: u.name, calories: u.kcal, protein: u.protein_g, carbs: u.carbs_g, fat: u.fat_g,
  brand: u.chain_name, serving_size: u.words, nutrient_basis: 'PER_SERVING',
});

/** One part of a menu by itself, as a food of the search. */
export const partFood = (menu: Menu, part: MenuPart): SearchResult => ({
  name: part.name, calories: part.kcal ?? NaN, protein: part.protein_g ?? NaN, carbs: part.carbs_g ?? NaN, fat: part.fat_g ?? NaN,
  brand: menu.name, serving_size: part.portion ? `${part.portion.n} ${part.portion.unit}` : '1 serving', nutrient_basis: 'PER_SERVING',
  serving_size_grams: gramsOf(part),
});
/** Its own weight where the chain gives one; 0 is "not weighed", as a typed food's. */
const gramsOf = ({ grams, portion }: MenuPart): number =>
  grams ?? (portion?.unit === 'oz' ? portion.n * 28.3495 : portion?.unit === 'g' ? portion.n : 0);
