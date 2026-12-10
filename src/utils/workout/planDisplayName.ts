/**
 * CLIENT-DAY-FIXES-M (#ALM-E94, "#ALM-D91 - op 1"): what the built screens draw for a coach workout, and which one
 * the rings Home offers. The switches are read at call time:
 * - Home follows clientHomeRings alone (the classic Home, with it off, is as before).
 * - The new Train's day and its missed-day card follow clientTrainV2.
 * - The plan card's "Next:" follows either.
 * Only a drawn name is shortened. The stored name (assignmentPlanName) is what the logger saves and sends.
 */
import { featureFlags } from '../../config/featureFlags';
import { getTodayString } from '../date';
import { nextAssignment, type OpenAssignmentLike } from './nextAssignment';

/** Where a plan name is drawn: the rings Home, the new Train (day and missed-day card), the plan card's Next. */
export type PlanSurface = 'home' | 'train' | 'card';

/** The rings Home is on (featureFlags.clientHomeRings). */
export const homeBuilt = (): boolean => featureFlags.clientHomeRings;

/** The built screen that draws on `surface` is on. */
export function builtScreenOn(surface: PlanSurface): boolean {
  if (surface === 'home') return homeBuilt();
  if (surface === 'train') return featureFlags.clientTrainV2;
  return homeBuilt() || featureFlags.clientTrainV2;
}

/** A seeded name, exactly "Week N · {Program} · {Session}", reads "{Session}"; any other name reads as stored. */
export function shortPlanName(name: string): string {
  const parts = name.split(' · ');
  if (parts.length > 1) return parts[parts.length - 1];
  return parts.length === 3 && /^Week \d+$/.test(parts[0]) && parts[1].trim() && parts[2].trim() ? parts[2] : name;
}

/** The name `surface` draws: short while its built screen is on, else as stored. */
export function drawnPlanName(name: string, surface: PlanSurface): string;
export function drawnPlanName(name: string | undefined, surface: PlanSurface): string | undefined;
export function drawnPlanName(name: string | undefined, surface: PlanSurface): string | undefined {
  return name && builtScreenOn(surface) ? shortPlanName(name) : name;
}

/** Train's workout for the day (TrainToday's featuredWorkout): today's open one, else the next, else the latest. */
export function dayAssignment<T extends OpenAssignmentLike>(rows: ReadonlyArray<T>): T | null {
  return nextAssignment(rows, getTodayString());
}
