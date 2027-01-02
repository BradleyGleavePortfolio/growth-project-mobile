/**
 * The Food tab's day as a checklist (V1_1_UI_SPEC UI-3): the coach's plan meals in order, or, for a
 * client with no coach, "Your usual day" from the meals they repeat; each one done once the day's log
 * has it. Pure: every meal, food and number comes from the plan read, the past week's logs and the day's
 * logs, each carrying the plan or usual meal it was logged for; nothing is invented.
 */
import type { FoodLog, MealType } from '../../types';
import type { DailyMealPlan, MealTemplateItem, SlotLabel } from '../../api/mealTemplatesApi';
import type { PastMeal } from '../../hooks/useFoodBrowse';
import { formatPortion } from './quickLog';
import { mapLogEntryToFood, type RawLogEntry } from './mapFoodItem';
import { shownFor } from './queuedDay';
import { addDays } from '../date';

/** MEAL-FOODS-EAT-M: one food of a meal as a client's page says it; the coach's lines bring their four numbers too. */
export type MealFood = { name: string; portion: string } & Pick<MealTemplateItem, 'kcal' | 'protein_g' | 'carbs_g' | 'fats_g'>;

export interface DaySlot {
  key: string;
  mealType: MealType;
  label: string;
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  foods: MealFood[];
  /** Foods logged today that count toward this meal; empty while it is still to eat. */
  logs: FoodLog[];
  /** Done line: "Logged as planned", or "Logged with a change:" and the new amount or the foods eaten instead. */
  status: string | null;
  /** Usual day only: the newest earlier version of this meal (to repeat) and every day it was eaten, newest first. A
   *  meal filled by other foods keeps it; one with a food of it, or filled through "Something else", does not. */
  usual?: { meal: PastMeal; days: string[] };
  /** UI-3c: the plan this meal is under (its name, and its place in the day's plans for its dot), set only with two or more plans. */
  plan?: string;
  planNo?: number;
  /**
   * "HH:MM": FOOD-DAY-STYLEC-M, the coach's time for a plan meal (DailyMealPlanSlot.time_of_day); GOAL-930-M (C_usual),
   * a usual meal's time, from when its usual version was last logged (usualTime). Pending usual meals use
   * times only when every pending meal has one and they follow meal order; otherwise they keep slot order.
   */
  time?: string | null;
}

export interface FoodDay {
  kind: 'plan' | 'usual';
  slots: DaySlot[];
  extras: FoodLog[];
}

/** One earlier day's `/log/daily` entries, as useFoodBrowse reads them. */
export interface PastDay {
  date: string;
  entries: Array<RawLogEntry & {
    food_item_id?: string; meal_type?: MealType; quantity_multiplier?: number;
    original_quantity?: number | null; original_unit?: string | null;
    /** When the server stored the row (LoggedFoodEntry.logged_at): a food saved offline carries its send time. */
    logged_at?: string | null;
  }>;
}

/** The seven days before `date`, newest first: what a usual day is built from. */
export const weekBefore = (date: string) => Array.from({ length: 7 }, (_, i) => addDays(date, -(i + 1)));
/** FOOD-DAYS: of several reads of such weeks, the newest read of each day. */
export const newestReads = (reads: Array<{ at: number; days?: PastDay[] }>) =>
  new Map([...reads].sort((a, b) => a.at - b.at).flatMap((r) => (r.days ?? []).map((d) => [d.date, d] as const)));

const DAY_MEALS: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner'];
const RANK: Record<SlotLabel, number> = { breakfast: 0, preworkout: 1, lunch: 2, snack: 3, postworkout: 4, dinner: 5 };
const LOG_MEAL: Record<SlotLabel, MealType> = {
  breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'snack', preworkout: 'snack', postworkout: 'snack',
};
/**
 * PREWORKOUT-EATEN-M: the Food-day meal a plan meal is counted under (LOG_MEAL; pre and post-workout: Snacks, as the
 * server stores only breakfast, lunch, dinner and snack), or null for a label that is no plan slot. A plan meal's own
 * log action writes this meal, so what it logs is always this meal's.
 */
export const logMealOfSlot = (label: string): MealType | null =>
  Object.prototype.hasOwnProperty.call(LOG_MEAL, label) ? LOG_MEAL[label as SlotLabel] : null;
const LABEL: Record<SlotLabel, string> = {
  breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack', preworkout: 'Pre-workout', postworkout: 'Post-workout',
};

/** The foods of a coach's meal, each with its amount; a line without a name is none. */
export const foodsOf = (items: MealTemplateItem[] | null | undefined): MealFood[] =>
  (Array.isArray(items) ? items : []).filter((f) => typeof f?.name === 'string' && f.name.trim() !== '').map((f) => ({
    name: f.name.trim(), portion: f.portion?.trim() || (f.grams != null ? `${f.grams} g` : ''),
    kcal: f.kcal, protein_g: f.protein_g, carbs_g: f.carbs_g, fats_g: f.fats_g,
  }));

export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** "A", "A and B", "A, B and C". */
export function joinNames(names: string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const isPlainServing = (l: FoodLog) => l.quantity === 1 && l.unit === 'serving';

/**
 * A plan meal's foods are the day's entries logged for it (`planSlotId`, FOODLINK: stored with the entry) that
 * are still in its meal. One such food under the plan meal's own name at 1 serving is "Logged as planned".
 * Every other food is an extra, whatever its name, so an extra can never tick a plan meal off.
 * UI-3c (owner 10-19): with two or more plans for the day every plan's meals are in the one list, in day
 * order (a tie keeps the plans' order, newest first, then each plan's own order), and each meal names its plan.
 */
export function buildPlanDay(plans: DailyMealPlan[], logs: FoodLog[]): FoodDay {
  const named = plans.length > 1;
  const all = plans.flatMap((p, i) => p.slots.map((s) => ({ ...s, i, plan: named ? p.name : undefined })));
  const slots = all.sort((a, b) => RANK[a.slot_label] - RANK[b.slot_label] || a.i - b.i || a.order - b.order);
  const linked = slots.map((s) => logs.filter((l) => l.planSlotId === s.id && l.mealType === LOG_MEAL[s.slot_label]));
  return {
    kind: 'plan',
    extras: logs.filter((l) => !linked.some((c) => c.includes(l))),
    slots: slots.map((s, i) => {
      const t = s.meal_template;
      const mine = linked[i];
      const p = mine.length === 1 && same(mine[0].foodName, t.name) ? mine[0] : null;
      const status = p
        ? isPlainServing(p) ? 'Logged as planned' : `Logged with a change: ${formatPortion(p.quantity, p.unit)}`
        : mine.length > 0 ? `Logged with a change: ${joinNames(mine.map((l) => l.foodName))}` : null;
      return {
        key: s.id,
        mealType: LOG_MEAL[s.slot_label],
        label: LABEL[s.slot_label],
        name: t.name,
        kcal: t.calories_kcal,
        protein: t.protein_g,
        carbs: t.carbs_g,
        fat: t.fats_g,
        foods: foodsOf(t.items),
        logs: mine,
        status,
        time: s.time_of_day ?? null,
        ...(s.plan ? { plan: s.plan, planNo: s.i } : {}),
      };
    }),
  };
}

/** The first meal still to eat. */
export const nextSlot = (day: FoodDay): DaySlot | null => day.slots.find((s) => s.logs.length === 0) ?? null;

const sum = <T>(rows: T[], pick: (r: T) => number) => rows.reduce((t, r) => t + (Number(pick(r)) || 0), 0);

type Usual = { days: string[]; meal: PastMeal; protein: number; carbs: number; fat: number; foods: DaySlot['foods']; time: string | null };

const two = (n: number) => String(n).padStart(2, '0');
/**
 * GOAL-930-M (C_usual): the phone's clock minute of the earliest of these rows' logged_at, as "HH:MM", so the timeline
 * places and labels a usual meal as it does a plan meal the coach timed. No readable logged_at: no time.
 */
function usualTime(rows: Array<{ e: { logged_at?: string | null } }>): string | null {
  const mins = rows.flatMap(({ e }) => {
    const d = typeof e.logged_at === 'string' ? new Date(e.logged_at) : null;
    return d && !Number.isNaN(d.getTime()) ? [d.getHours() * 60 + d.getMinutes()] : [];
  });
  if (mins.length === 0) return null;
  const m = Math.min(...mins);
  return `${two(Math.floor(m / 60))}:${two(m % 60)}`;
}

/** The foods logged to `meal` on two or more of the earlier days (the most days wins, then the newest), or null. */
function usualMeal(meal: MealType, newestFirst: PastDay[]): Usual | null {
  const groups = new Map<string, Usual>();
  for (const day of newestFirst) {
    const rows = day.entries.flatMap((e) => {
      const food = e.meal_type === meal ? mapLogEntryToFood(e) : null;
      const id = e.food_item_id || food?.id;
      const k = e.quantity_multiplier ?? 0;
      return food && id && Number.isFinite(k) && k > 0 ? [{ e, food, id, k }] : [];
    });
    if (rows.length === 0) continue;
    const signature = rows.map((r) => r.id).sort().join('|');
    const seen = groups.get(signature);
    if (seen) { seen.days.push(day.date); continue; }
    const entries = rows.map(({ e, food, id, k }) => ({
      foodItemId: id, name: food.name, calories: (Number(food.calories) || 0) * k, quantityMultiplier: k,
      originalQuantity: typeof e.original_quantity === 'number' ? e.original_quantity : undefined,
      originalUnit: e.original_unit?.trim() || undefined,
      // OFFLINE-FOOD-M (LS-931 B3): the same name and per-unit macros as the search sheet's Repeat,
      // so this meal repeated with no signal shows and counts in the day at once.
      shown: shownFor(food),
    }));
    groups.set(signature, {
      days: [day.date],
      meal: { date: day.date, entries, calories: sum(entries, (x) => x.calories) },
      protein: sum(rows, (r) => r.food.protein * r.k), carbs: sum(rows, (r) => r.food.carbs * r.k), fat: sum(rows, (r) => r.food.fat * r.k),
      foods: rows.map(({ e, food, k }) => {
        const unit = e.original_unit?.trim();
        const qty = e.original_quantity;
        const portion = unit && typeof qty === 'number' ? formatPortion(qty, unit)
          : food.nutrient_basis === 'PER_SERVING' ? formatPortion(k, 'serving') : `${Math.round(k * 100)} g`;
        return { name: food.name, portion };
      }),
      // The version's newest day (seen first, newest first): the day Repeat copies.
      time: usualTime(rows),
    });
  }
  // Array sort is stable, so on a tie the newest version (seen first) stays first.
  const best = [...groups.values()].sort((x, y) => y.days.length - x.days.length)[0];
  return best && best.days.length >= 2 ? best : null;
}

/**
 * "Your usual day" for a client with no coach's plan: each meal with a usual version (usualMeal), and each meal with food in it.
 * LAST-MENDS-2 (it ends the rule of #694, where only "Repeat" and "Something else" filled a meal): whatever is logged to a meal
 * fills that meal, as Home and the first day count it. A snack with no usual snack stays an extra at its own time, as on the first
 * day. A usual meal still to eat can be repeated with the same portions. With no usual meal there is no usual day (no slots).
 */
export function buildUsualDay(past: PastDay[], logs: FoodLog[]): FoodDay {
  const newestFirst = [...past].sort((a, b) => (a.date < b.date ? 1 : -1));
  const slots: DaySlot[] = [];
  const usuals = DAY_MEALS.map((meal) => ({ meal, usual: usualMeal(meal, newestFirst) }));
  if (!usuals.some((x) => x.usual)) return { kind: 'usual', slots, extras: [] };
  for (const { meal, usual } of usuals) {
    const counted = usual || meal !== 'snack' ? logs.filter((l) => l.mealType === meal) : [];
    const repeat = usual ? { meal: usual.meal, days: usual.days } : undefined;
    const has = counted.some((l) => l.fillsUsualMeal || usual?.meal.entries.some((e) => e.foodItemId === l.foodItemId || same(e.name, l.foodName)));
    const base = { key: meal, mealType: meal, label: LABEL[meal] };
    if (counted.length > 0) slots.push({
      ...base, name: joinNames(counted.map((l) => l.foodName)), kcal: sum(counted, (l) => l.calories), protein: sum(counted, (l) => l.protein),
      carbs: sum(counted, (l) => l.carbs), fat: sum(counted, (l) => l.fat), foods: [], logs: counted,
      // Only the mockup's plural is approved; a one-food meal shows no count (singular is under Wording needed).
      status: counted.length > 1 ? `${counted.length} foods` : null,
      ...(repeat && !has ? { usual: repeat } : {}),
    });
    else if (usual) slots.push({
      ...base, name: joinNames(usual.meal.entries.map((x) => x.name)), kcal: usual.meal.calories, protein: usual.protein,
      carbs: usual.carbs, fat: usual.fat, foods: usual.foods, logs: [], status: null, usual: repeat,
      time: usual.time,
    });
  }
  // logged_at is storage time, not eating time: catch-up/batch saves must not reorder the usual day.
  // Mixing timed and untimed pending meals also reorders them once now passes a later timed meal.
  // Keep a complete, ordered schedule; otherwise use main's untimed slot-order fallback for all pending meals.
  const pending = slots.filter((s) => s.logs.length === 0);
  if (!pending.every((s, i) => s.time != null && (i === 0 || s.time > pending[i - 1].time!))) {
    for (const slot of pending) slot.time = null;
  }
  const used = new Set(slots.flatMap((x) => x.logs));
  return { kind: 'usual', slots, extras: logs.filter((l) => !used.has(l)) };
}

/** "Tuesday" for a YYYY-MM-DD day. */
export const weekday = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' });

/** "yesterday" for `yesterday` (passed only while today is shown, as in the search sheet), else the weekday. */
export const dayWord = (date: string, yesterday: string | null) => (date === yesterday ? 'yesterday' : weekday(date));

/** "Logged yesterday and on Tuesday", "Logged on Monday and on Friday": the two newest of `days`, which come newest first. */
export const loggedOn = (days: string[], yesterday: string | null) =>
  `Logged ${joinNames(days.slice(0, 2).map((d) => (d === yesterday ? 'yesterday' : `on ${weekday(d)}`)))}`;
