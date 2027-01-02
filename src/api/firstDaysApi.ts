/**
 * THIRTY-DAYS: the first 30 days of a package whose coach switched the page on, counted and nothing else (backend
 * src/coach/first-days.service.ts). It gives no verdict: what follows from the numbers is the coach's decision. A server of
 * before it answers 404, and then there is no such page. Days are YYYY-MM-DD in the client's own zone.
 */
import api from '../services/api';
import { errorStatus } from '../types/common';
import type { FoodsWithoutNumber, Macros } from './callPageApi';

export type Scan = 'first' | 'second';
export type Goal = { [K in keyof Macros]: number | null };
/** `due`: the day is over, or the workout is done. `planned`: all of the stretch. */
export interface Counted { done: number; due: number; planned: number }
export interface ScanNumbers { day: string; body_fat_pct: number; lean_mass_lb: number | null }
export interface DaysOfFood { days: number; of: number }
/** Seven days, and days 29 and 30 as the last stretch. `days`: how many of them are over. What is not shared is null. */
export interface FirstDaysWeek {
  week: number; from: string; to: string; days: number;
  workouts: Counted | null;
  food: (DaysOfFood & { empty_days: string[]; average: Macros | null; foods_without_number?: FoodsWithoutNumber }) | null;
  /** The one in force on the last day of it. */
  goal: Goal | null;
}
export interface FirstDays {
  day: number; of: number; done: boolean; from: string; to: string; today: string;
  /** `description`: the coach's own words, refunds included. */
  package: { id: string; name: string; description: string | null; purchase_id: string };
  /** What the coach sees of it, on the client's own page too. */
  shares: { workouts: boolean; food: boolean; weight: boolean };
  workouts: Counted | null;
  today_workout: { id: string; name: string; done: boolean } | null;
  food: DaysOfFood | null;
  goal: Goal | null;
  weeks: FirstDaysWeek[];
  /** Null: the package asks for none, or (for the coach) weigh-ins are not shared. */
  scans: { first: ScanNumbers | null; second: ScanNumbers | null; second_from: string } | null;
}
type Person = { id: string; name: string | null };
export interface ClientFirstDays { client: Person; /** `goal_at_sign_up`: the answer to the question G1. */ first_days: (FirstDays & { goal_at_sign_up: string | null }) | null }
export interface FirstDaysRow extends Pick<FirstDays, 'day' | 'done' | 'from' | 'to' | 'workouts' | 'food'> { client: Person; scans: { first: boolean; second: boolean } | null }

const mine = (r: { data?: { first_days?: FirstDays | null } }) => r.data?.first_days ?? null;
/** A server without these addresses has no such page. */
const none = (error: unknown) => {
  if (errorStatus(error) === 404) return null;
  throw error;
};

export const firstDaysApi = {
  /** Null: this client has no such page. */
  mine: (): Promise<FirstDays | null> => api.get('/first-days').then(mine).catch(none),
  saveScan: (which: Scan, numbers: ScanNumbers): Promise<FirstDays | null> => api.put(`/first-days/scans/${which}`, numbers).then(mine),
  deleteScan: (which: Scan): Promise<FirstDays | null> => api.delete(`/first-days/scans/${which}`).then(mine),
  /** The coach's clients with such a page, the furthest along first. */
  list: (): Promise<FirstDaysRow[]> => api.get<{ clients?: FirstDaysRow[] }>('/coach/first-days').then((r) => r.data?.clients ?? []).catch((e) => none(e) ?? []),
  /** 404 once the client is not this coach's any more. */
  client: (clientId: string): Promise<ClientFirstDays> => api.get<ClientFirstDays>(`/coach/clients/${clientId}/first-days`).then((r) => r.data),
};
