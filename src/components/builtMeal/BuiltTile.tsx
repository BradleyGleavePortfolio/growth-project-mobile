/**
 * BOWL-PHONE (the approved drawing, frame 26): beside a meal built at a counter, the meal itself. The day's line names it and
 * not its picks, so it is drawn when this phone knows them: it is the client's usual. Any other food: the tile as it was.
 */
import React from 'react';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useKeptMenus } from '../../lib/builtMeal/keptMenus';
import type { FoodLog } from '../../types';
import MealDrawing from './MealDrawing';

export default function BuiltTile({ food, size, children }: { food: FoodLog; size: number; children: React.ReactElement }) {
  const { menus, usuals } = useKeptMenus(useCurrentUser()?.id);
  const usual = food.foodItem?.built_at ? usuals.find((u) => u.food_item_id === food.foodItemId) : undefined;
  const menu = usual && menus[usual.chain];
  return usual && menu ? <MealDrawing menu={menu} meal={usual.meal} size={size} /> : children;
}

/** What a built meal is made of, under its name, where the line stands for that one food. */
export const builtWords = (logs: FoodLog[]): string | null =>
  (logs.length === 1 && logs[0].foodItem?.built_at ? logs[0].foodItem.serving_size ?? null : null);
