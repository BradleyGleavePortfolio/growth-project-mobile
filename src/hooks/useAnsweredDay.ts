import { useMemo } from 'react';
import { useClientStore } from '../store/clientStore';
import { foodLogFromDailyEntry, type DailyLogEntry } from '../utils/log/dailyEntry';
import { stepOf } from '../utils/log/dayLog';
import { withAnsweredFoods, type DayTotals } from '../utils/log/queuedDay';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** MEAL-AGAIN-M: `read`, a page's own log of `date` (useTodayLog), with what the server has saved or taken out since, as the Food page counts it. */
export function useAnsweredDay(date: string, read: unknown) {
  const answered = useClientStore((st) => st.answeredFoods);
  return useMemo(() => {
    const day = (read ?? {}) as { entries?: DailyLogEntry[] } & Record<string, unknown>;
    const all = (day.entries ?? []).map((e) => foodLogFromDailyEntry(e, date));
    const since = (answered ?? []).filter((a) => a.gone || a.step > stepOf(read));
    const out = all.filter((l) => since.some((a) => a.gone && a.row.id === l.id));
    const left = (total: string, of: keyof DayTotals) => out.reduce((t, l) => t - l[of], num(day[total]));
    const totals = { calories: left('total_calories', 'calories'), protein: left('total_protein_g', 'protein'), carbs: left('total_carbs_g', 'carbs'), fat: left('total_fat_g', 'fat') };
    return withAnsweredFoods(all.filter((l) => !out.includes(l)), totals, since.map((a) => a.row), date);
  }, [date, read, answered]);
}
