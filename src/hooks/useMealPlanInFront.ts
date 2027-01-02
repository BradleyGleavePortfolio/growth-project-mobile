import { createContext, useContext, useEffect, type Context } from 'react';
import * as Navigation from '@react-navigation/native';
import { mealTemplatesApi } from '../api/mealTemplatesApi';
import { rereadMealPlanOnScreen } from '../services/mealPlanRefresh';

/** The plan read every reader of ['meal-plan', 'today', day] makes (FoodDayView.tsx, useMealTemplates.ts). */
export const readPlanDay = (date?: string) => mealTemplatesApi.todayForClient(date).then((r) => r.data);

type Page = { addListener?: (event: 'focus', cb: () => void) => () => void } | undefined;
const NO_NAVIGATION = createContext<unknown>(undefined);

/**
 * PAIR-MENDS-M: a page that shows the coach's plan reads it again each time it comes to the front (its opening, its tab,
 * Back from a page over it), quietly, as on a return from the background: no spinner, and a read that fails changes
 * nothing. A change the coach makes within ten minutes of giving the plan comes with no notice of its own, so nothing
 * else tells an app that stays open. Outside a navigator (a picture, a test) it does nothing.
 */
export function useMealPlanInFront(): void {
  const page = useContext((Navigation.NavigationContext as Context<unknown> | undefined) ?? NO_NAVIGATION) as Page;
  useEffect(() => page?.addListener?.('focus', () => rereadMealPlanOnScreen(readPlanDay)), [page]);
}
