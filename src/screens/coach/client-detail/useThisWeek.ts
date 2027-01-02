/**
 * K1-OVERVIEW — This week's reads: the client's week (the masthead ring on every tab), the timeline's last 8 days
 * (meals and check-ins) and the calorie target. A full page of meals inside the seven days reads the next (5 more at most).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { coachApi } from '../../../services/api';
import { macrosApi, type MacroTarget } from '../../../api/macrosApi';
import { errorStatus } from '../../../types/common';
import { checkInWeek, foodWeek, needsNextMealPage, workoutWeek, type ClientWeek, type MealRow, type WorkoutWeek } from './thisWeek';

export type ThisWeekRead =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ok'; week: WorkoutWeek; today: string; mayEditPlan: boolean; mayEditDays: boolean; callPage: boolean; /** What the client shares: where false, the numbers here are none, not zero. */ shares: { workouts: boolean; food: boolean }; food: { logged: number; average: number | null }; target: MacroTarget | null; checkIns: { count: number; toReview: number } };

/** `on`: the Style C file is showing. `active`: This week is the open tab. */
export function useThisWeek(clientId: string, on: boolean, active: boolean) {
  const [read, setRead] = useState<ThisWeekRead>({ kind: 'loading' });
  const seq = useRef(0);

  // `fresh` shows the placeholders first; a refresh keeps the cards on screen until the new read lands. One `behind` the
  // file says nothing when it fails, unless the client is gone or there are no cards yet.
  const load = useCallback(async (fresh: boolean, behind = false) => {
    const mine = ++seq.current;
    if (fresh) setRead({ kind: 'loading' });
    try {
      const [first, week, target] = await Promise.all([
        coachApi.getClientTimeline(clientId, 8).then((r) => r.data),
        coachApi.getClientWeek(clientId).then((r) => r.data as ClientWeek),
        macrosApi.currentForClient(clientId).then((r) => r.data ?? null, () => null),
      ]);
      if (!first || first.error) throw new Error('timeline');
      const meals: MealRow[] = [...(first.meals ?? [])];
      let page: MealRow[] = meals;
      for (let more = 0; more < 5 && needsNextMealPage(page, week.today); more += 1) {
        page = (await coachApi.getClientTimeline(clientId, 8, page[page.length - 1].id)).data?.meals ?? [];
        meals.push(...page);
      }
      if (mine !== seq.current) return;
      setRead({
        kind: 'ok', week: workoutWeek(week, true), today: week.today, mayEditPlan: week.can_edit_days !== false, mayEditDays: week.can_edit_days === true, callPage: week.call_page === true, target,
        shares: { workouts: week.shared !== false, food: first.consent?.food_macros !== false },
        food: foodWeek(meals, week.today), checkIns: checkInWeek(first.checkIns ?? [], week.week_start),
      });
    } catch (err) {
      const quiet = behind && ![403, 404].includes(errorStatus(err) ?? 0);
      if (mine === seq.current) setRead((was) => (quiet && was.kind === 'ok' ? was : { kind: 'error' }));
    }
  }, [clientId]);

  // The first read per client; then again each time This week opens, so a check-in marked reviewed or a target
  // saved elsewhere in the file shows here at once. Try again and pull-to-refresh call retry and refresh.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!on || (!active && loadedFor.current === clientId)) return;
    const fresh = loadedFor.current !== clientId;
    loadedFor.current = clientId;
    void load(fresh);
  }, [on, active, clientId, load]);

  const readBehind = useCallback(() => load(false, true), [load]);
  return { read, retry: () => load(true), refresh: () => load(false), readBehind };
}
