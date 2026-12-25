/**
 * The coach's half of a walk (scripts/ios-walk): a client's file, a day of food and a program, each given to that client.
 * What was given stays until the app stops, as in doing.ts, whose week and foods the file shows.
 */
import type { InternalAxiosRequestConfig } from 'axios';
import type { AiBuilderStatus } from '../api/aiBuilderApi';
import type { DailyMealPlan, DailyMealPlanAssignment } from '../api/mealTemplatesApi';
import type { BulkAssignResponse, ProgramAssigneePage, ProgramDetail, ProgramListPage } from '../api/programsApi';
import type { ClientWeek } from '../screens/coach/client-detail/thisWeek';
import { addDays, getLocalWeekStart, getTodayString } from '../utils/date';
import { bodyOf, callType, coachWeek, foodsOfTheDay, messagesOfTheThread, now, sendMessage, workoutsPlanned, workoutsSaved } from './doing';
import { DEMO_MEAL_PLAN_TODAY, DEMO_USER, DEMO_WEIGHT_HISTORY } from './fixtures';

type Answer = (config: InternalAxiosRequestConfig, match: RegExpMatchArray) => unknown;
const CLIENT = `/coach/clients/${DEMO_USER.id}`;

const mealPlans = DEMO_MEAL_PLAN_TODAY.assignments.map((given) => given.daily_meal_plan) satisfies DailyMealPlan[];
const given: DailyMealPlanAssignment[] = [];
const giveMealPlan: Answer = (config, [, id]) => {
  given.push({ ends_on: null, ...bodyOf(config), id: `given-${given.length + 1}`, daily_meal_plan_id: id,
    assigned_by_coach_id: DEMO_USER.coach_id, created_at: now() } as DailyMealPlanAssignment);
  return given[given.length - 1];
};

const program = {
  id: 'demo-program', name: 'Upper and lower, four weeks', description: 'Two upper days and two lower days a week.', goal_tag: 'strength', weeks: 4,
  days_per_week: 4, filled_days: 16, assigned_count: 0, package_count: 0, is_regime: false, regime_display_name: null, version: 1, can_edit: true,
  updated_at: '2026-04-20T09:00:00Z', archived_at: null, packages: [],
  days: [0, 1, 2, 3].flatMap((week) => ['Upper body', 'Lower body', 'Upper light', 'Lower light'].map((name, i) => ({ week_index: week, day_index: [0, 1, 3, 4][i],
    plan_id: `demo-plan-${i}`, name, type: 'strength', duration_estimate_minutes: 45, exercise_count: 5, updated_at: '2026-04-20T09:00:00Z' }))),
} satisfies ProgramDetail;
const onProgram: ProgramAssigneePage = { items: [], next_cursor: null };
const giveProgram: Answer = (config) => {
  const { client_ids: ids, start_date: from } = bodyOf(config) as { client_ids: string[]; start_date: string };
  onProgram.items.push(...ids.map((id) => ({ client_id: id, client_name: DEMO_USER.name!, copy_program_id: `copy-${id}`, start_date: from,
    end_date: addDays(from, 27), workouts: 16, completed: 0 })));
  return { program_id: program.id, start_date: from, results: ids.map((id) => ({ client_id: id, status: 'assigned', workouts: 16 })),
    summary: { total: ids.length, assigned: ids.length, already_assigned: 0, failed: 0 } } satisfies BulkAssignResponse;
};

const weights = [...DEMO_WEIGHT_HISTORY].reverse(); // the server gives the newest first
const fileSummary = () => {
  const entries = foodsOfTheDay();
  const sum = (key: 'calories' | 'protein_g' | 'carbs_g' | 'fat_g') => entries.reduce((all, e) => all + (e.food_item?.[key] ?? 0) * e.quantity_multiplier, 0);
  // The server sends the profile's row, and its targets have names of their own there (foodReview.ts reads them).
  const own = DEMO_USER.profile;
  const profile = { ...own, macro_target_calories: own?.calorie_target, macro_target_protein_g: own?.protein_target,
    macro_target_carbs_g: own?.carbs_target, macro_target_fat_g: own?.fat_target };
  return { client_name: DEMO_USER.name, profile, open_safety_alert: null, weight_logs: weights, recent_workouts: workoutsSaved(),
    today: { entries, total_calories: sum('calories'), total_protein_g: sum('protein_g'), total_carbs_g: sum('carbs_g'), total_fat_g: sum('fat_g') } };
};

/** First match wins, ahead of the store frames' own list (mockAdapter.ts). */
export const COACH_ANSWERS: { method: string; pattern: RegExp; handler: Answer }[] = [
  { method: 'GET', pattern: new RegExp(`^${CLIENT}/summary$`), handler: fileSummary },
  { method: 'GET', pattern: new RegExp(`^${CLIENT}/timeline$`), handler: () => ({ meals: foodsOfTheDay().map((food) => ({ ...food, date: getTodayString() })), weights: weights.slice(0, 8), workouts: workoutsSaved(), checkIns: [] }) },
  { method: 'GET', pattern: new RegExp(`^${CLIENT}/week$`), handler: () => ({ week_start: getLocalWeekStart(), today: getTodayString(),
    assignments: workoutsPlanned().map((w) => ({ day: w.scheduled_for, completed_at: w.completed_at, skipped_at: w.skipped_at })) }) satisfies ClientWeek },
  { method: 'GET', pattern: new RegExp(`^${CLIENT}/messages$`), handler: messagesOfTheThread },
  { method: 'POST', pattern: new RegExp(`^${CLIENT}/messages$`), handler: (config) => sendMessage(config, 'coach') },
  { method: 'GET', pattern: new RegExp(`^${CLIENT}/macros/current$`), handler: () => null }, // no target set by the coach: the file shows the client's own
  { method: 'GET', pattern: /^\/scheduling\/coaches\/[^/]+\/session-types$/, handler: () => [callType] },
  { method: 'GET', pattern: /^\/scheduling\/coach\/calendar$/, handler: coachWeek },
  { method: 'GET', pattern: new RegExp(`^${CLIENT}/check-ins$`), handler: () => [] },
  { method: 'GET', pattern: /^\/community\/moderation\/flagged$/, handler: () => ({ items: [], next_cursor: null }) },
  { method: 'GET', pattern: /^\/ai\/gateway\/workout-builder\/status$/, handler: () => ({ state: 'on', create: true, edit: true, label: 'AI-suggested, coach-approved',
    credits: { remaining_pct: 80, resets_at: null } }) satisfies AiBuilderStatus },
  { method: 'GET', pattern: /^\/v1\/coach\/purchases$/, handler: () => ({ purchases: [], next_cursor: null }) },
  { method: 'GET', pattern: /^\/v1\/coach\/unpaid-choices$/, handler: () => ({ items: [] }) }, // nobody's plan stayed unpaid
  { method: 'GET', pattern: /^\/coach\/daily-meal-plans$/, handler: () => mealPlans },
  { method: 'GET', pattern: /^\/coach\/daily-meal-plans\/([^/]+)$/, handler: (_c, [, id]) => mealPlans.find((p) => p.id === id) },
  { method: 'GET', pattern: /^\/coach\/daily-meal-plans\/([^/]+)\/assignments$/, handler: (_c, [, id]) => given.filter((g) => g.daily_meal_plan_id === id) },
  { method: 'POST', pattern: /^\/coach\/daily-meal-plans\/([^/]+)\/assignments$/, handler: giveMealPlan },
  { method: 'GET', pattern: /^\/coach\/meal-templates$/, handler: () => mealPlans.flatMap((p) => p.slots.map((slot) => slot.meal_template)) },
  { method: 'GET', pattern: /^\/v1\/coach\/programs$/, handler: () => ({ items: [{ ...program, assigned_count: onProgram.items.length }], next_cursor: null, goal_tags: ['strength'] }) satisfies ProgramListPage },
  { method: 'GET', pattern: /^\/v1\/coach\/programs\/saved-workouts$/, handler: () => ({ items: [], next_cursor: null }) },
  { method: 'GET', pattern: /^\/v1\/coach\/programs\/demo-program$/, handler: () => program },
  { method: 'GET', pattern: /^\/v1\/coach\/programs\/demo-program\/assignees$/, handler: () => ({ ...onProgram, items: [...onProgram.items] }) },
  { method: 'POST', pattern: /^\/v1\/coach\/programs\/demo-program\/assign$/, handler: giveProgram },
];
