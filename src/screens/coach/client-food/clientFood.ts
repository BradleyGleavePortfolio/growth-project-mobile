/**
 * FAST-FOOD-M, style B (owner #DYN-E125, #DYN-E128): the days, the clock and the words of the coach's page of what a client ate,
 * one day a page. Every time is read in the zone the server names: the client's; for a client whose phone never sent one it is their
 * coach's, else Pacific, and the answer does not say which. Where no zone is named, or this phone does not know it, there is no time.
 */
import type { RecordedFoodEntry } from '../../../api/coachFoodReviewApi';
import type { DayMeal } from '../../../utils/coach/fastBesideMeals';
import { foodEntryTotals, sumFoodEntries, type NutritionTargets } from '../../../utils/coach/foodReview';
import { bucketDateLocal } from '../../../utils/date';
import { carbsFatWords, notKnownInEntries, notKnownLine, notKnownOf } from '../../../utils/log/notKnown';
import { kcalText } from '../client-detail/thisWeek';
import { clockWords } from '../session/timeChoice';

const DAY_MS = 86_400_000;
const NB = '\u00A0';

/** So many weeks the strip goes back: the last of them still lies in the ninety days the file's other pages read. */
export const WEEKS = 12;
export type FoodDays = 7 | 14 | 30 | 90;
/** The week of the strip a day stands in: 0 holds the last seven days up to today. */
export const weeksBack = (day: string, today: string) => Math.floor((Date.parse(today) - Date.parse(day)) / (7 * DAY_MS));
/** How many days to ask for, so that every date of that week has its answer. */
export const windowFor = (week: number): FoodDays => ([7, 14, 30] as const).find((days) => days >= 7 * week + 7) ?? 90;
/** The quieter ink of what is read after the large letters. */
export const SOFT = { opacity: 0.82 };
/** The space beside the seven dates: 12 points, and less on a narrow phone, where each date needs its 44. */
export const dateEdge = (width: number) => Math.min(12, Math.floor((width - 7 * 44) / 2));

/** The zone, when this phone knows it. */
export function usableZone(zone: string | null | undefined): string | null {
  if (!zone) return null;
  try {
    bucketDateLocal(new Date(0), zone);
    return zone;
  } catch {
    return null;
  }
}
/** "9:12 AM" on the client's clock. */
export const clockIn = (moment: string | number, zone: string) => clockWords(new Date(moment), zone).replace(' ', NB);

export interface EatenMeal extends DayMeal {
  name: string;
  /** When its first food was saved; null when no food of it was saved on that day, or the zone is not known. */
  time: string | null;
}
const NAMES: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };

/**
 * The meals of one day. They stand in the order of their times; when one has none, in the order they come in (breakfast,
 * lunch, dinner, snacks: groupRecordedMeals). The log knows only when a food was saved: one that was saved on another day
 * has no time, as on the client's own Food page.
 */
export function mealsOfDay(foods: RecordedFoodEntry[], day: string, zone: string | null): EatenMeal[] {
  const byType = new Map<string, RecordedFoodEntry[]>();
  for (const food of foods) byType.set(food.meal_type, [...(byType.get(food.meal_type) ?? []), food]);
  const meals = [...byType].map(([type, mine]) => {
    const moments = mine.map((f) => Date.parse(f.logged_at ?? '')).filter((at) => zone && Number.isFinite(at) && bucketDateLocal(new Date(at), zone) === day);
    return { type, foods: mine, name: NAMES[type] ?? 'Meal', at: moments.length ? Math.min(...moments) : null };
  });
  if (meals.every((m) => m.at !== null)) meals.sort((a, b) => (a.at as number) - (b.at as number));
  return meals.map(({ at, ...meal }) => ({ ...meal, time: at !== null && zone ? clockIn(at, zone) : null }));
}

/** A line of numbers goes on to the next line at a comma only, never inside "28 g carbs". */
const atCommas = (line: string) => line.replace(/([^,]) /g, `$1${NB}`);

/** "1,089 of 2,200 kcal, 101 of 165 g protein"; what has no goal stands alone. */
export function daySum(foods: RecordedFoodEntry[], goal: NutritionTargets | null): string {
  const { calories, protein } = sumFoodEntries(foods);
  const part = (is: number, asked: number | null | undefined, unit: string) => `${kcalText(Math.round(is))}${asked ? ` of ${kcalText(asked)}` : ''} ${unit}`;
  return atCommas(`${part(calories, goal?.calories, 'kcal')}, ${part(protein, goal?.protein, 'g protein')}`);
}

export const kcalWords = (foods: RecordedFoodEntry[]) => `${kcalText(Math.round(sumFoodEntries(foods).calories))}${NB}kcal`;
/** "17 g protein, 28 g carbs, 13 g fat" of a meal, and of how many foods a number is not known. */
export function mealNumbers(foods: RecordedFoodEntry[]): string {
  const { protein, carbs, fat } = sumFoodEntries(foods);
  const without = notKnownLine(notKnownInEntries(foods));
  return `${grams(protein, carbs, fat, 1)}${without ? `. ${without}` : ''}`;
}
/** One food: its own numbers, to a tenth. */
export function foodNumbers(food: RecordedFoodEntry): string {
  const { protein, carbs, fat } = foodEntryTotals(food);
  return grams(protein, carbs, fat, 10, notKnownOf(food.food_item));
}
function grams(protein: number, carbs: number, fat: number, to: 1 | 10, not?: { carbs: boolean; fat: boolean }): string {
  const g = (n: number) => `${Math.round(n * to) / to} g`;
  return atCommas(`${g(protein)} protein, ${carbsFatWords(g(carbs), g(fat), not)}`);
}
