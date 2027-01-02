/**
 * ROMAN-LOGS-M: the saves of the box in Roman's chat, by the routes and the queue of a food logged by hand. The key of an entry
 * is the line's own key from the server, never a new one: two taps, two phones or a lost answer make one entry.
 */
import type { LogFood, LogBoxLine } from '../../api/romanLogBox';
import { foodApi, logApi } from '../../services/api';
import { dropQueued, enqueue as enqueueFoodLog, readQueue, readSent, withoutFlush } from '../../services/foodLogQueue';
import { sendQueued } from '../../services/saveKeys';
import { sessionGeneration } from '../../services/sessionFence';
import type { MealType } from '../../types';
import { answeredRow, countAnswered, uncountAnswered } from './answeredFood';
import { itemOf, type Queued } from './logBox';
import { buildManualPayload, entryIdOf, forWhoTapped, type ManualLogArgs } from './logSubmit';
import { mapFoodItem } from './mapFoodItem';
import { shownFor } from './queuedDay';
import type { SearchResult } from './types';

export interface BoxPlace { date: string; mealType: MealType }
type Line = Pick<LogBoxLine, 'key'>;

function saveOf(food: LogFood, place: BoxPlace) {
  const item = itemOf(food);
  if (!food.save || !item) throw new Error('This food has no amount to log.');
  const { food_item_id: foodItemId, ...amount } = food.save;
  return { foodItemId, shown: shownFor(item), log: { date: place.date, meal_type: place.mealType, ...amount } };
}

/** Saves one line; the entry's id. A food the server refused before, which still lies in this phone's queue, goes out of it. */
export async function saveBoxLine(line: Line, food: LogFood, place: BoxPlace, online: boolean): Promise<string | null> {
  const { foodItemId, shown, log } = saveOf(food, place);
  const mine = (await readQueue()).find((q) => q.id === line.key);
  if (mine && !mine.parkedAt && !online) return null;
  if (mine) await dropQueued(line.key);
  if (!online) {
    await enqueueFoodLog({ kind: 'search', foodItemId, shown, log }, line.key);
    return null;
  }
  const session = sessionGeneration();
  const res = await forWhoTapped(session, sendQueued({ binding: null, session }, () => logApi.logFood({ ...log, food_item_id: foodItemId, client_uuid: line.key })));
  countAnswered([answeredRow(line.key, { log, shown, foodItemId }, res)]);
  // No id in the answer: logged all the same; Undo asks the server for it.
  return entryIdOf(res) ?? line.key;
}

/** Takes a line out of the log again. Gone already is gone. */
export async function removeBoxEntry(entryId: string): Promise<void> {
  const session = sessionGeneration();
  try {
    await forWhoTapped(session, logApi.deleteEntry(entryId));
  } catch (err) {
    if ((err as { response?: { status?: number } }).response?.status !== 404) throw err;
  }
  uncountAnswered(entryId);
}

/** What of these lines waits on this phone (or was refused), and which the queue has sent. */
export async function queuedLines(keys: readonly string[]): Promise<{ queue: Queued; sent: string[] }> {
  const [queue, sent] = await Promise.all([readQueue(), readSent()]);
  return { queue: Object.fromEntries(queue.filter((q) => keys.includes(q.id)).map((q) => [q.id, q])), sent: sent.map((s) => s.id).filter((id) => keys.includes(id)) };
}

/** Takes these lines out of the phone's queue, never beside a send of it. True: one had gone out, so the server has it. */
export const dropBoxLines = (keys: readonly string[]): Promise<boolean> => withoutFlush(async () => {
  const { queue } = await queuedLines(keys);
  for (const key of keys) await dropQueued(key);
  return keys.some((key) => !queue[key]);
});

/** A food typed by hand, made on the server so that the box can log it as any other. It is not logged here. */
export async function makeTypedFood(args: ManualLogArgs): Promise<{ food: SearchResult; quantity: number; unit: string }> {
  const { foodPayload, logPayload } = buildManualPayload(args);
  const { data } = await forWhoTapped(sessionGeneration(), foodApi.create(foodPayload));
  return { food: { ...mapFoodItem(foodPayload), id: String(data.id) }, quantity: 1, unit: 'serving' };
}
