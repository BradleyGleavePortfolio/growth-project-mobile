/**
 * FOOD-DAY-ONE-M (review of growth-project-mobile#1328, B1): a food the server has answered counts in its day until a read of
 * that day lands, as a food the offline queue sent does (clientStore.holdSentFoods). Before, a re-read that failed after the
 * save left the meal "to eat", and one more tap on "Ate it as planned" or "Repeat" wrote it a second time. Every online save
 * says so once the server has answered: logSubmit, quickLog and kitchenAdd.
 */
import { useClientStore } from '../../store/clientStore';
import type { PendingFoodLog, QueuedFoodShown } from '../../services/foodLogQueue';
import type { FoodLog } from '../../types';
import { foodLogFromDailyEntry, type DailyLogEntry } from './dailyEntry';
import { queuedFoodLog } from './queuedDay';

/** POST /log/food answers the stored entry with its food, the very row the day's read brings; an answer with less is no row. */
const rowOf = (entry: unknown, date: string): FoodLog | null => {
  const e = entry as Partial<DailyLogEntry> | null | undefined;
  return typeof e?.id === 'string' && e.meal_type && e.food_item?.name ? foodLogFromDailyEntry(e as DailyLogEntry, date) : null;
};

/** The day's row of one saved food: the server's answer, or, where that names no food, what was sent, under the entry's id. */
export function answeredRow(key: string, sent: { log: PendingFoodLog['log']; shown: QueuedFoodShown; foodItemId?: string },
  res: { data?: unknown } | undefined): FoodLog | null {
  const stored = rowOf(res?.data, sent.log.date);
  if (stored) return { ...stored, clientUuid: stored.clientUuid ?? key };
  const row = queuedFoodLog({ id: key, kind: 'search', foodItemId: sent.foodItemId, shown: sent.shown, log: sent.log, createdAt: Date.now() }, '');
  const id = (res?.data as { id?: unknown } | undefined)?.id;
  return row && { ...row, id: typeof id === 'string' ? id : key, offline: undefined };
}

/** A saved meal's answer: one entry for each food. */
export const answeredRows = (entries: unknown[], date: string): FoodLog[] =>
  entries.flatMap((e) => rowOf(e, date) ?? []);

export function countAnswered(rows: (FoodLog | null)[]): void {
  const foods = rows.filter((r): r is FoodLog => !!r);
  if (foods.length > 0) useClientStore.getState?.().holdAnsweredFoods?.(foods);
}

/** The server took the entry out again (Undo on the meal plan page). */
export function uncountAnswered(entryId: string): void {
  useClientStore.getState?.().removeFoodLogLocally?.(entryId);
}
