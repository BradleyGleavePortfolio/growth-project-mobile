/**
 * BOWL-PHONE: sends one meal built at a restaurant counter, online and from the offline queue alike, under its one key.
 */
import type { SentMeal } from '../lib/builtMeal/types';
import { isRetryLater } from '../offline/sync/retryLater';
import { builtMealApi, foodApi, logApi } from './api';
import type { PendingSearchLog } from './foodLogQueue';

export interface BuiltToSend { id: string; food: NonNullable<PendingSearchLog['food']>; log: PendingSearchLog['log']; built: SentMeal }

/**
 * The server adds the picks up and answers the line of the day. When it refuses them for good (an older server, a part that
 * left its menu), nothing was written, and the meal goes as an ordinary food with the numbers the client saw: a logged meal
 * never vanishes. "Try again later" is thrown as it came. Resolves with the line as POST /log/food answers it.
 */
export async function sendBuilt({ id, food, log, built }: BuiltToSend, start: <T>(call: () => T) => T): Promise<{ data?: unknown }> {
  const { date, meal_type, plan_slot_id, fills_usual_meal } = log;
  const link = { ...(plan_slot_id ? { plan_slot_id } : {}), ...(fills_usual_meal ? { fills_usual_meal } : {}) };
  try {
    const res = await start(() => builtMealApi.log({ date, meal_type, ...link, ...built }, id));
    return { data: (res?.data as { entry?: unknown } | undefined)?.entry };
  } catch (err) {
    if (isRetryLater(err)) throw err;
  }
  const foodItemId = (await start(() => foodApi.create(food))).data.id;
  return start(() => logApi.logFood({ ...log, food_item_id: foodItemId, client_uuid: id }));
}
