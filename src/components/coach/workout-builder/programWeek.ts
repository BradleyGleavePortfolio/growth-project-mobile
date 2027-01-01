/**
 * BUILDER-TOP-M: where a workout stands in its program, in words, and the seven days of its week. A program counts its days
 * and has no weekdays: it can start on any day.
 */
import type { WorkoutPlan } from '../../../api/workoutBuilderApi';
import { PROGRAM_DAY_SLOTS, type ProgramDay } from '../../../api/programsApi';

/** The server's own numbers, from 0. */
export interface Place { programId: string; week: number; day: number }

/** Null for a workout that is no day of a program. */
export function placeOf(plan?: Partial<Pick<WorkoutPlan, 'program_id' | 'week_index' | 'day_index'>>): Place | null {
  const { program_id: programId, week_index: week, day_index: day } = plan ?? {};
  return programId && week != null && day != null ? { programId, week, day } : null;
}
export const placeWords = ({ week, day }: Place) => `Week ${week + 1} \u00b7 Day ${day + 1}`;

/** "Full body A" is A, "Upper" is U: the last word when it is one single letter, else the first letter. */
export function letterOf(name: string): string {
  const words = name.trim().split(/\s+/);
  const last = words[words.length - 1];
  const letter = /^\p{L}$/u.test(last) ? last : /[\p{L}\p{N}]/u.exec(name)?.[0] ?? [...name.trim()][0] ?? '';
  return [...letter.toUpperCase()][0] ?? '';
}

/** `planId` null: a rest day. */
export interface WeekDay { planId: string | null; letter: string; spoken: string }

/** `here`: the open workout, called as it is on the page now. The program can be older than the name, and than the place: moved on
 * another phone, the workout stands once, where it is. */
export function weekOf(days: Pick<ProgramDay, 'week_index' | 'day_index' | 'plan_id' | 'name'>[], place: Place, here: { planId: string; name: string }): WeekDay[] {
  return Array.from({ length: PROGRAM_DAY_SLOTS }, (_, at) => {
    const found = days.find((d) => d.week_index === place.week && d.day_index === at && (at === place.day || d.plan_id !== here.planId));
    const open = at === place.day;
    if (!open && !found) return { planId: null, letter: '', spoken: `Day ${at + 1}, rest day` };
    const name = (open && here.name.trim()) || found?.name || '';
    return { planId: open ? here.planId : (found as ProgramDay).plan_id, letter: letterOf(name), spoken: `Day ${at + 1}, ${name}` };
  });
}
