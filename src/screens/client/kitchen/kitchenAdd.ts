/**
 * The Kitchen's one add step (KITCHEN-M R6), exported once so every place that adds a saved meal to a day adds it the
 * same way (the Kitchen's sheet; KITCHEN-DOOR-M next). One intended save, one key: withSaveKey keeps the key on a lost
 * answer or a 5xx, so the same save sends the same key and the server returns what it stored; any other answer lets it
 * go. The caller checks the connection first (R7: no queue) and sends one at a time; this reads the answer only.
 */
import { savedFoodsApi } from '../../../api/savedFoodsApi';
import { sessionGeneration } from '../../../services/sessionFence';
import type { MealType } from '../../../types';
import { answeredRows, countAnswered } from '../../../utils/log/answeredFood';
import { mealPhotoAfterSave } from '../../../utils/log/mealPhoto';
import { isSaveKeyKept, withSaveKey } from '../../../utils/log/saveKey';
import { MEAL_SECTIONS } from '../../../utils/log/types';
import { addIntent, failureOf } from './kitchen';

/**
 * added: the server wrote her entries. empty: it wrote nothing (the meal's foods were removed since the read).
 * food-not-found and meal-gone: a 404 for a food or for the meal. lost: no answer or a 5xx (Try again resends the key).
 * refused: any other answer below 500.
 */
export type AddOutcome = 'added' | 'empty' | 'food-not-found' | 'meal-gone' | 'lost' | 'refused';

export async function addSavedMeal(mealId: string, date: string, meal: MealType): Promise<AddOutcome> {
  const session = sessionGeneration();
  try {
    const res = await withSaveKey(addIntent(mealId, date, meal), (key) => savedFoodsApi.log(mealId, { date, meal_type: meal }, key));
    if (!Array.isArray(res.data) || res.data.length === 0) return 'empty';
    if (sessionGeneration() === session) countAnswered(answeredRows(res.data, date));
    // FOOD-PHOTO-M: from the Add sheet, the meal's first food takes the photo the sheet keeps, as every other food does.
    mealPhotoAfterSave({ date, meal_type: meal }, (res.data[0] as { id?: string } | null)?.id ?? null);
    return 'added';
  } catch (err) {
    const { status, message } = failureOf(err);
    if (status === 404) return /saved meal/i.test(message) ? 'meal-gone' : 'food-not-found';
    return !status || status >= 500 ? 'lost' : 'refused';
  }
}

/**
 * FIX-KM-2 (C1's class): the meal of this saved meal's lost add on `date` whose key is still kept, else null. A sheet that
 * opens the meal again holds this choice with Try again, so the next send is the same save with the same key, however
 * the sheet was left (Close, or the Kitchen left) and whatever the clock says. Reads the kept keys only.
 */
export const keptAddMeal = (mealId: string, date: string): MealType | null =>
  MEAL_SECTIONS.find((m) => isSaveKeyKept(addIntent(mealId, date, m.type)))?.type ?? null;
