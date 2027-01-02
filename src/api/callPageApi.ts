/**
 * CALL-PAGE: one page before the weekly call, and the coach's private notes on the client (backend src/coach/call-page.controller.ts).
 * Every read and write answers 404 once the client is not this coach's any more. Days are YYYY-MM-DD in the client's own zone.
 */
import api from '../services/api';

/** `written_at`: when the coach wrote it, told by the phone. `agreed`: what coach and client agreed in a call. */
export interface CallNote { id: string; body: string; agreed: boolean; written_at: string }
export interface Macros { calories: number; protein_g: number; carbs_g: number; fat_g: number }
/** QUICK-ADD: how many foods have no carbs, and how many no fat (b:src/food/food-not-known.ts). */
export interface FoodsWithoutNumber { carbs_g: number; fat_g: number }
type Targets = { [K in keyof Macros]: number | null };

/** What is null is not there, or not shared (`shares` says which); it is never 0 in disguise. Numbers are of `period`, the seven days before today. */
export interface CallPage {
  client: { id: string; name: string | null };
  today: string;
  period: { from: string; to: string };
  shares: { workouts: boolean; food: boolean; weight: boolean; check_ins: boolean };
  next_session: { id: string; title: string; start_at: string; end_at: string } | null;
  notes: { latest: CallNote[]; agreed: CallNote | null; total: number };
  targets: Targets | null;
  /** `foods_without_number`: how many foods the average leaves out, when there are any. */
  food: { logged_days: number; average: Macros | null; foods_without_number?: FoodsWithoutNumber } | null;
  /** Exercises, not workouts. `partly`: some of its sets. `days_not_known`: finished days that cannot be held against their plan, in no other number. */
  movements: { planned: number; done: number; partly: number; days_not_known: number } | null;
  weight: { latest: { date: string; weight_lbs: number }; before: { date: string; weight_lbs: number } | null } | null;
  /** A check-in as the timeline of the client's file has it. */
  check_in: ({ date: string } & Record<string, unknown>) | null;
}

const notes = (clientId: string) => `/coach/clients/${clientId}/notes`;
export const callPageApi = {
  read: (clientId: string) => api.get<CallPage>(`/coach/clients/${clientId}/call-page`).then((r) => r.data),
  /** 50 at a time, newest first; `after`: the last one of the answer before. */
  notes: (clientId: string, after?: string) =>
    api.get<{ notes: CallNote[]; more: boolean }>(`${notes(clientId)}${after ? `?after=${encodeURIComponent(after)}` : ''}`).then((r) => r.data),
  saveNote: (clientId: string, { id, body, agreed, written_at }: CallNote) => api.put(`${notes(clientId)}/${id}`, { body, agreed, written_at }),
  deleteNote: (clientId: string, id: string) => api.delete(`${notes(clientId)}/${id}`),
};
