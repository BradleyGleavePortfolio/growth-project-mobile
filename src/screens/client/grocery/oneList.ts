/**
 * SHOP-V1-M: the one shopping list as the server gives it (GET /me/shopping-list, growth-project-backend src/lists/README.md): the
 * food of the planned week, the chosen recipes and what the client typed, with this phone's own ticks and "Take off" over it. A
 * server that has no such list yet answers 404: then `list` is null, and the pages work with the two lists of before.
 */
import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient, type UseQueryResult } from '@tanstack/react-query';
import { listsApi } from '../../../services/api';
import { getTodayString } from '../../../utils/date';
import { given, recipeRead } from '../../../lib/recipeRead';
import { groceryOf, type PageRecipe } from '../recipePage';
import { beginRead, fetchOneList, finishTakeOff, GROCERY_KEY, nameWaits, ONE_LIST_KEY, sameName, sendAll, takeOff, useTakenOff, useWishes, wishOf } from './changes';
import type { ListItem } from './lines';

/** A meal of the plan on one day; `off`: its food was taken off the list, the plan stays. */
export interface PlannedMeal { id: string; day: string; slot_label: string; name: string; recipe_id: string | null; servings: number | null; off: boolean }
/** One food of one planned meal, of one chosen recipe, or (both ids null) what the client typed. */
export interface ShopItem {
  id: string; name: string; quantity: number | null; unit: string; size: string | null; grams: number | null; words: string | null;
  is_checked: boolean; meal_id: string | null; recipe_id: string | null; added_at: string | null;
}
export interface OneList {
  date: string;
  meals: PlannedMeal[];
  /** `foods`: how many a recipe brings, null when the client can no longer open it; `open`: how many of them are still to get. */
  recipes: { id: string; title: string | null; servings: number | null; foods: number | null; open: number }[];
  items: ShopItem[];
  /** The step its read began at (changes.ts). */
  began: number;
}

const statusOf = (err: unknown) => (err as { response?: { status?: number } } | null)?.response?.status;

export const oneListRead = () => ({
  queryKey: ONE_LIST_KEY,
  queryFn: async ({ client }: { client: QueryClient }): Promise<OneList | null> => {
    const began = await beginRead(client, client.getQueryData<OneList | null>(ONE_LIST_KEY)?.began);
    try {
      const { data } = (await listsApi.getOneList(getTodayString())) as { data: Partial<OneList> | undefined };
      const { date = '', meals, recipes, items } = data ?? {};
      return meals && recipes && items ? { date, meals, recipes, items, began } : null;
    } catch (err) {
      if (statusOf(err) === 404) return null;
      throw err;
    }
  },
  // A server without the one list is asked again after a while, not with every page.
  staleTime: (query: { state: { data?: OneList | null } }) => (query.state.data === null ? 10 : 1) * 60 * 1000,
});

/** The list with every wish of this phone in it. */
export function withWishes(client: QueryClient, list: OneList): OneList {
  const wish = (id: string) => wishOf(client, id, list.began);
  const meals = list.meals.map((meal) => ({ ...meal, off: wish(meal.id).off ?? meal.off }));
  const off = new Set(meals.filter((meal) => meal.off).map(({ id }) => id));
  const items = list.items.flatMap((item) => {
    const { checked = item.is_checked, off: gone = false } = wish(item.id);
    return gone || off.has(item.meal_id ?? '') ? [] : [checked === item.is_checked ? item : { ...item, is_checked: checked }];
  });
  const toGet = (rows: ShopItem[], id: string) => rows.filter((item) => item.recipe_id === id && !item.is_checked).length;
  const recipes = list.recipes.map((recipe) => ({ ...recipe, open: recipe.open + toGet(items, recipe.id) - toGet(list.items, recipe.id) }));
  return { ...list, meals, recipes, items };
}

/** `list`: undefined while nobody knows yet, null on a server that has none. */
let here = false;
/** Whether this server has the one list, as the Food day last saw it: for a page that reads nothing itself (the meal plan). */
export const oneListHere = (): boolean => here;

export function useOneList(): { list: OneList | null | undefined; query: UseQueryResult<OneList | null> } {
  const client = useQueryClient();
  const query = useQuery(oneListRead());
  const wishes = useWishes();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- withWishes reads the wishes that `wishes` counts
  const list = useMemo(() => query.data && withWishes(client, query.data), [client, query.data, wishes]);
  useEffect(() => { if (list !== undefined) here = list !== null; }, [list]);
  return { list, query };
}

/** What the client types. The server counts an open row of the same name up: so a name that stands there for a recipe, or that this phone
 *  has ticked or taken off and the server still has as open, goes beside it. */
export async function addTyped(client: QueryClient, name: string): Promise<void> {
  const there = client.getQueryData<OneList | null>(ONE_LIST_KEY);
  const shown = there && new Set(withWishes(client, there).items.map(({ id }) => id));
  const beside = nameWaits(client, name) || there?.items.some((item) => !item.meal_id && !item.is_checked && sameName(item.name, name) && (item.recipe_id || !shown?.has(item.id)));
  await (beside ? listsApi.bulkAdd('grocery', [{ name, quantity: 1 }]) : listsApi.addItem('grocery', { name, quantity: 1 }));
}

/** The words that name the list, where the one list is known: "grocery list" is then "shopping list". */
export const shopWords = (words: string, one: boolean): string => (one ? words.replace(/grocery/g, 'shopping').replace(/Grocery/g, 'Shopping') : words);

/** One recipe and the list, and the two ways to change that. It is on the one list while all of its food is still to get: with some
 *  of it bought, or taken off, it can be put on again. */
export function useRecipeOnList(recipe: PageRecipe): { onList: boolean; add: () => Promise<void>; remove: () => void } {
  const client = useQueryClient();
  const { list } = useOneList();
  const { data: rows } = useQuery({ queryKey: GROCERY_KEY, queryFn: fetchOneList, staleTime: 60 * 1000, enabled: list === null });
  const gone = useTakenOff(client)?.ids;
  const ids = list ? list.items.filter((item) => item.recipe_id === recipe.id).map(({ id }) => id)
    : list === null ? (rows ?? []).filter((row) => row.source_recipe_id === recipe.id && !gone?.includes(row.id)).map(({ id }) => id) : [];
  const own = list?.recipes.find(({ id }) => id === recipe.id);
  return {
    onList: list ? !!own && own.open === own.foods : ids.length > 0,
    remove: () => takeOff(client, `${recipe.title.trim()} is off the list.`, ids, !!list),
    // What was just taken off is sent first: it is put on anew, whole.
    add: async () => {
      finishTakeOff(client);
      if (!(await sendAll(client))) throw new Error('changes wait on this phone');
      const has = await client.fetchQuery({ ...oneListRead(), staleTime: list === undefined ? 0 : Infinity });
      if (has) await listsApi.putRecipeOnOneList(recipe.id);
      else {
        const now = await client.fetchQuery<ListItem[]>({ queryKey: GROCERY_KEY, queryFn: fetchOneList });
        // The recipe's own answer has its food in parts; opened from the list, the page may still wait for it.
        const whole = given(await client.fetchQuery(recipeRead<PageRecipe>(recipe.id)).catch(() => undefined)) ?? recipe;
        if (!now.some((row) => row.source_recipe_id === recipe.id)) await listsApi.bulkAdd('grocery', groceryOf(whole));
      }
      await client.invalidateQueries({ queryKey: has ? ONE_LIST_KEY : GROCERY_KEY });
    },
  };
}
