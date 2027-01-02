/**
 * FAST-FOOD-M (owner #DYN-E125): the client's fasts beside the food log. The hours are those of the client's own timer, end
 * minus start, never the time between two meals. The day is the server's (`day`), so the coach's phone moves no line.
 */
import type { ClientFast, RecordedFoodEntry } from '../../api/coachFoodReviewApi';

const HOUR_MS = 3_600_000;
const at = (moment: string | null | undefined) => Date.parse(moment ?? '');

/** "Fasted 13.8 hr", or "Fasting now, 13.8 hr" while it runs. Null, so no line, for one of 0.0 hours (started by mistake). */
export function fastWords(fast: ClientFast, now: number): string | null {
  const hours = (((fast.end_time ? at(fast.end_time) : now) - at(fast.start_time)) / HOUR_MS).toFixed(1);
  return Number(hours) > 0 ? `${fast.end_time ? 'Fasted' : 'Fasting now,'} ${hours}\u00A0hr` : null;
}

/** The foods of one kind of meal of a day. */
export interface DayMeal { type: string; foods: RecordedFoodEntry[] }

/**
 * Where the fasts of one day stand, each list the older first: `now` on top, `over` the meal that ended it (by the meal's
 * type), `after` the last meal when no meal followed. The log knows only when a food was saved, and a client may save
 * breakfast and then stop the timer, so a meal saved up to an hour before the end still counts as the one after it.
 */
export function placeFasts(fasts: ClientFast[], meals: DayMeal[]) {
  const place = { now: [] as ClientFast[], over: new Map<string, ClientFast[]>(), after: [] as ClientFast[] };
  const saved = meals
    .map(({ type, foods }) => ({ type, moment: Math.min(...foods.map((f) => at(f.logged_at)).filter(Number.isFinite)) }))
    .filter((meal) => Number.isFinite(meal.moment))
    .sort((a, b) => a.moment - b.moment);
  for (const fast of [...fasts].sort((a, b) => at(a.start_time) - at(b.start_time))) {
    if (!fast.end_time) {
      place.now.push(fast);
      continue;
    }
    const from = Math.max(at(fast.start_time), at(fast.end_time) - HOUR_MS);
    const meal = saved.find(({ moment }) => moment >= from);
    if (meal) place.over.set(meal.type, [...(place.over.get(meal.type) ?? []), fast]);
    else place.after.push(fast);
  }
  return place;
}
