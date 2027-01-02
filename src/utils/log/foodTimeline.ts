/**
 * FOOD-DAY-STYLEC-M (C2 Style C slice C1, planning/MOCKUP3/C2/index.md sections 5 and 9): the Food tab's day as a
 * 24-hour timeline. Pure: every item comes from the plan (DailyMealPlanSlot.time_of_day, "HH:MM", sent since C2-C0),
 * the day's log (createdAt) and the workout from Train. Nothing here saves or totals anything.
 *
 * Order: a done meal sits at its log time, a meal still to eat at the coach's time, an extra at its log time, the
 * workout at the time it was finished, or else its scheduled time. A meal with no time keeps plan order and shows no time: a lunch stands at midday, a
 * dinner in the evening, and one still to eat today goes after the now line. A workout with no time follows the
 * pre-workout meal (or closes the day).
 */
import type { FoodLog, MealType } from '../../types';
import { bucketDateLocal } from '../date';
import type { DaySlot, FoodDay } from './foodDay';

export type TimelineItem =
  | { kind: 'slot'; slot: DaySlot; min: number | null }
  | { kind: 'extra'; log: FoodLog; min: number | null }
  | { kind: 'workout'; name: string; min: number | null; done: boolean }
  | { kind: 'now'; min: number };

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** The server's "HH:MM" (24-hour) as minutes after midnight; anything else is no time. */
export function minutesOf(hhmm: string | null | undefined): number | null {
  const m = typeof hhmm === 'string' ? HHMM.exec(hhmm) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Minutes after midnight as the drawn clock: "7:40 am", "12:35 pm". */
export function clockOf(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const mm = String(min % 60).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? 'am' : 'pm'}`;
}

/**
 * MEAL-CLOCK: the meal a food goes to when it is added on today without one being named (the now line, a first day's search
 * and its buttons): breakfast to 11, lunch to 4 pm, then dinner, whatever is logged. The sheet's own meal row changes it.
 */
export const mealOfClock = (min: number): MealType => (min < 11 * 60 ? 'breakfast' : min < 16 * 60 ? 'lunch' : 'dinner');

/** HOME-NEXT-STEP: the meal of the clock, or the next one after it, with nothing logged; null once they all have something. */
export const mealToLog = (min: number, logged: ReadonlySet<MealType>): MealType | null => {
  const meals: MealType[] = ['breakfast', 'lunch', 'dinner'];
  return meals.slice(meals.indexOf(mealOfClock(min))).find((meal) => !logged.has(meal)) ?? null;
};

/** The phone's own clock at a moment, as minutes after midnight; null when it cannot be read or falls on another day than `day`. */
export function clockOn(at: string, day?: string): number | null {
  const d = new Date(at);
  if (Number.isNaN(d.getTime()) || (day && bucketDateLocal(d) !== day)) return null;
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * A log row's local clock time, or null when the row has no readable createdAt. FOOD-DAY-ONE-M: a food written down on
 * another day than its own (yesterday's dinner, logged this morning) has no time either: the clock then is not that day's.
 */
export const logMinutes = (log: FoodLog): number | null => (log.createdAt ? clockOn(log.createdAt, log.date) : null);

const firstLogMin = (slot: DaySlot): number | null => {
  const mins = slot.logs.map(logMinutes).filter((m): m is number => m != null);
  return mins.length ? Math.min(...mins) : null;
};

const timeOf = (slot: DaySlot): number | null => firstLogMin(slot) ?? minutesOf(slot.time);

/** FOOD-DAY-ONE-M: where a meal with no time belongs in its day, as the first day's "Midday" and "Evening" say. */
const PLACE: Partial<Record<MealType, number>> = { lunch: 12 * 60, dinner: 18 * 60 };

export function buildTimeline({ day, nowMin, workout }: {
  day: FoodDay;
  /** Minutes after midnight when the day is today; null on any other day (no now line). */
  nowMin: number | null;
  /** `done`: it is finished, at `min`, or on another day (null). */
  workout?: { name: string; time: string | null | undefined; done?: { min: number | null } | null } | null;
}): TimelineItem[] {
  // Each item gets a sort key; ties keep the order pushed here (plan order, then extras, then the workout).
  const rows: { item: TimelineItem; key: number }[] = [];
  let prev = -1;
  let preworkoutKey: number | null = null;
  for (const [i, slot] of day.slots.entries()) {
    const done = slot.logs.length > 0;
    const shown = timeOf(slot);
    // A meal with no time comes after the meal before it, and one still to eat today waits after the now line. Any other stands in its
    // own part of the day, so a snack at 3:10 pm is above the dinner, but never below a later meal of the plan that has a time.
    const after = done ? prev : Math.max(prev, nowMin ?? -1) + 0.5;
    const later = day.slots.slice(i + 1).map(timeOf).filter((m): m is number => m != null && m > prev);
    const place = !done && nowMin != null ? after : Math.min(PLACE[slot.mealType] ?? after, ...later.map((m) => m - 0.5));
    const key = shown ?? Math.max(after, place);
    rows.push({ item: { kind: 'slot', slot, min: shown }, key });
    prev = key;
    if (slot.label === 'Pre-workout') preworkoutKey = key;
  }
  for (const log of day.extras) {
    const min = logMinutes(log);
    rows.push({ item: { kind: 'extra', log, min }, key: min ?? Number.MAX_SAFE_INTEGER });
  }
  if (workout) {
    const min = workout.done ? workout.done.min : minutesOf(workout.time);
    const key = min ?? (preworkoutKey != null ? preworkoutKey + 0.25 : Number.MAX_SAFE_INTEGER);
    rows.push({ item: { kind: 'workout', name: workout.name, min, done: !!workout.done }, key });
  }
  // The now line goes after everything at or before this minute.
  if (nowMin != null) rows.push({ item: { kind: 'now', min: nowMin }, key: nowMin + 0.1 });
  return rows
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => a.key - b.key || a.i - b.i)
    .map((r) => r.item);
}

export interface DayLeft {
  over: boolean;
  /** Left to eat when not over; how far above the target when over. */
  kcal: number;
  /** Protein still to go (never below 0). */
  protein: number;
  target: number;
  targetProtein: number;
  eatenProtein: number;
}

/** The calories and protein of a target, a day or a plate. */
export interface Fuel { calories: number; protein: number }

/** One of a food's numbers before its row of the day was rounded, where the food still says it. */
const unrounded = (log: FoodLog, of: keyof Fuel): number => {
  const raw = (log.foodItem?.[of] ?? NaN) * (log.quantityMultiplier ?? NaN);
  return Math.round(raw) === Math.round(log[of]) ? raw : log[of];
};
/**
 * LAST-MENDS-3: what these foods add up to before any rounding, as the server adds them; with the day's `totals`, only where it
 * comes to the total the page shows. A plate is added to this, never to numbers that were rounded one by one.
 */
export function eatenOf(logs: readonly FoodLog[], totals?: Fuel): Fuel {
  const sum = (of: keyof Fuel) => {
    const raw = logs.reduce((t, l) => t + unrounded(l, of), 0);
    return !totals || Math.round(raw) === Math.round(totals[of]) ? raw : totals[of];
  };
  return { calories: sum('calories'), protein: sum('protein') };
}

/** The masthead's line: what is left of the target, or how far above it. No target, no line. Every part is added first and rounded
 *  once, so the page before a food is logged and the page after it say the same. */
export function dayLeft(targets: Fuel | null | undefined, ...parts: Fuel[]): DayLeft | null {
  if (!targets || !(targets.calories > 0)) return null;
  const target = Math.round(targets.calories);
  const targetProtein = Math.round(targets.protein || 0);
  const kcal = Math.round(parts.reduce((t, x) => t + x.calories, 0));
  const eatenProtein = Math.round(parts.reduce((t, x) => t + x.protein, 0));
  const over = kcal > target;
  return { over, kcal: over ? kcal - target : target - kcal, protein: Math.max(0, targetProtein - eatenProtein), target, targetProtein, eatenProtein };
}
