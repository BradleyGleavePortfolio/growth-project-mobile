/**
 * PLAN-DAY-PAGE-M: the days of one client, for the coach's page. Days are calendar days of the client ("2026-10-13"). No
 * other file writes this path; the save comes here too (PLAN-DAY-SEND-M).
 */
import api from '../services/api';
import type { PlanDay, PlanWeek } from '../screens/coach/client-plan/planTypes';
import { isDay } from '../screens/coach/client-plan/planWeek';

/** The week of `day` (any day of it); without one the client's current week, which only the server knows. */
export async function getPlanWeek(clientId: string, day?: string, signal?: AbortSignal): Promise<PlanWeek> {
  const { data } = await api.get<Partial<PlanWeek>>(`/coach/clients/${clientId}/plan-days`, { params: day ? { week: day } : {}, signal });
  // Without its Monday and its today a week cannot be placed: a failed read, never the day of this phone instead.
  if (!data || !isDay(data.week_start) || !isDay(data.today)) throw new Error('plan-days: not a week');
  const days = (data.days ?? []).filter((d) => isDay(d?.day)).map((d): PlanDay => ({
    ...d, name: d.name || 'Workout', program: d.program ?? null, exercises: d.exercises ?? [], removed: d.removed ?? [],
  }));
  return { ...data, week_start: data.week_start, today: data.today, can: data.can ?? [], days: days.sort((a, b) => a.day.localeCompare(b.day)) };
}
