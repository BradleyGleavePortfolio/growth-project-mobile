/**
 * QUICK-ADD: a food typed by hand may leave its carbs and its fat out. The server keeps them as null ("not known"), never as
 * 0. A sum adds what is known, and says here how many foods it leaves out.
 */
import type { FoodLog } from '../../types';

export interface NotKnown { carbs: number; fat: number; /** Foods that miss either. */ foods: number }
type Flags = NonNullable<FoodLog['notKnown']>;

/** What a food's own numbers leave out; nothing when both are there (a server of before this sends no null). */
export const notKnownOf = (food: { carbs_g?: number | null; fat_g?: number | null } | null | undefined): Flags | undefined => {
  const [carbs, fat] = [food?.carbs_g === null, food?.fat_g === null];
  return carbs || fat ? { carbs, fat } : undefined;
};

/** "12 g carbs, 4 g fat" of one food; a number that is not known says so: "carbs not known, 4 g fat", "carbs and fat not known". */
export const carbsFatWords = (carbs: string, fat: string, not?: Flags): string =>
  not?.carbs && not.fat ? 'carbs and fat not known' : `${not?.carbs ? 'carbs not known' : `${carbs} carbs`}, ${not?.fat ? 'fat not known' : `${fat} fat`}`;

function count(flags: (Flags | undefined)[]): NotKnown | null {
  const some = flags.filter((f): f is Flags => !!f);
  return some.length ? { carbs: some.filter((f) => f.carbs).length, fat: some.filter((f) => f.fat).length, foods: some.length } : null;
}

/** Of the day's rows, as the day counts them: a food the server refused is in no sum. */
export const notKnownIn = (logs: readonly FoodLog[] | undefined): NotKnown | null =>
  count((logs ?? []).filter((l) => l.offline !== 'refused').map((l) => l.notKnown));

/** Of logged foods as the server sends them. */
export const notKnownInEntries = (entries: readonly { food_item?: { carbs_g?: number | null; fat_g?: number | null } | null }[] | undefined): NotKnown | null =>
  count((entries ?? []).map((e) => notKnownOf(e.food_item)));

/** "Carbs and fat of 1 food are not known." Null when every number is there. */
export function notKnownLine(n: Pick<NotKnown, 'carbs' | 'fat'> | null | undefined): string | null {
  if (!n || (!n.carbs && !n.fat)) return null;
  const of = (k: number) => `of ${k} ${k === 1 ? 'food' : 'foods'}`;
  if (!n.carbs) return `Fat ${of(n.fat)} is not known.`;
  if (!n.fat) return `Carbs ${of(n.carbs)} are not known.`;
  return n.carbs === n.fat ? `Carbs and fat ${of(n.carbs)} are not known.` : `Carbs ${of(n.carbs)} and fat ${of(n.fat)} are not known.`;
}
