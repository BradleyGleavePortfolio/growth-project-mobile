/**
 * PLAN-DAY-PAGE-M: the days of one client, for the coach's page. Days are calendar days of the client ("2026-10-13"). No
 * other file writes this path.
 */
import api from '../services/api';
import type { MoveBody, PlanDay, PlanWeek, SaveAnswer, SaveBody, SentChange, UndoAnswer } from '../screens/coach/client-plan/planTypes';
import { isDay } from '../screens/coach/client-plan/planWeek';

/** What a server leaves out of a day is empty, not missing. */
const whole = (d: PlanDay): PlanDay => ({
  ...d, name: d.name || 'Workout', program: d.program ?? null, exercises: d.exercises ?? [], removed: d.removed ?? [],
});

/** The week of `day` (any day of it); without one the client's current week, which only the server knows. */
export async function getPlanWeek(clientId: string, day?: string, signal?: AbortSignal): Promise<PlanWeek> {
  const { data } = await api.get<Partial<PlanWeek>>(`/coach/clients/${clientId}/plan-days`, { params: day ? { week: day } : {}, signal });
  // Without its Monday and its today a week cannot be placed: a failed read, never the day of this phone instead.
  if (!data || !isDay(data.week_start) || !isDay(data.today)) throw new Error('plan-days: not a week');
  const days = (data.days ?? []).filter((d) => isDay(d?.day)).map(whole);
  return { ...data, week_start: data.week_start, today: data.today, can: data.can ?? [], days: days.sort((a, b) => a.day.localeCompare(b.day)) };
}

/** PLAN-DAY-SEND-M: one changed day, in one request. The same `key` for the same body: the server changes the day once. */
export async function savePlanDay(clientId: string, dayId: string, body: SaveBody, key: string): Promise<SaveAnswer> {
  const { data } = await api.put<Partial<SaveAnswer>>(`/coach/clients/${clientId}/plan-days/${dayId}`, body, { headers: { 'Idempotency-Key': key } });
  // Without the day there is nothing to go on from: for the page that is no answer, and the same key may ask again.
  if (!isDay(data?.day?.day)) throw new Error('plan-days: no day in the answer');
  return { change_id: data.change_id ?? '', day: whole(data.day as PlanDay), changed: data.changed ?? [], stayed: data.stayed ?? [] };
}

/** PLAN-DAY-UNDO-M: takes one sent change back from every day it still stands on, in one request. */
export async function undoPlanDays(clientId: string, { change_id, ids, key }: SentChange): Promise<UndoAnswer> {
  const { data } = await api.post<Partial<UndoAnswer>>(`/coach/clients/${clientId}/plan-days/undo`, { change_id, ids }, { headers: { 'Idempotency-Key': key } });
  if (!data?.back || !data.stayed) throw new Error('plan-days: no days in the answer');
  return { back: data.back, stayed: data.stayed };
}

/** PLAN-DAY-MOVE-M: one workout to another day, in one request; the day it stands on after that. */
export async function movePlanDay(clientId: string, body: MoveBody, key: string): Promise<string> {
  const { data } = await api.post<{ moved?: Array<{ id: string; day: string }> }>(`/coach/clients/${clientId}/plan-days/move`, body, { headers: { 'Idempotency-Key': key } });
  if (!data?.moved) throw new Error('plan-days: no days in the answer');
  return data.moved.find((d) => d.id === body.id)?.day ?? body.to; // none moved: it stood there already
}
