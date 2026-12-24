/**
 * What a person does on a walk (scripts/ios-walk) stays until the app stops, as on the server: a food logged, a message
 * sent, a workout saved, a question to Roman. The six store frames do none of it, so they read what they always read.
 */
import type { InternalAxiosRequestConfig } from 'axios';
import type { RawFoodItem } from '../utils/log/mapFoodItem';
import type { DailyLogEntry } from '../utils/log/dailyEntry';
import type { BookableCoach } from '../api/schedulingApi';
import type { ClientWorkoutAssignmentWithPlan } from '../api/workoutBuilderApi';
import { env } from '../config/env';
import { addDays, getTodayString } from '../utils/date';
import { DEMO_FOOD_LOGS, DEMO_MESSAGES, DEMO_ROMAN_MESSAGES, DEMO_USER, DEMO_WORKOUT_HISTORY } from './fixtures';

/** The food bank's answers to a search, per 100 g as the server gives them. */
const DEMO_FOODS = [
  { id: 'food-banana', name: 'Banana, raw', calories: 89, protein_g: 1.1, carbs_g: 22.8, fat_g: 0.3, nutrient_basis: 'PER_100G',
    serving_description: '1 medium banana', serving_size_grams: 118, food_category: 'fruit' },
  { id: 'food-banana-bread', name: 'Banana bread', calories: 326, protein_g: 4.3, carbs_g: 54.6, fat_g: 10.5, nutrient_basis: 'PER_100G',
    serving_description: '1 slice', serving_size_grams: 60, food_category: 'baked' },
  { id: 'food-banana-chips', name: 'Banana chips', calories: 519, protein_g: 2.3, carbs_g: 58.4, fat_g: 33.6, nutrient_basis: 'PER_100G',
    serving_description: '1 handful', serving_size_grams: 30, food_category: 'snack' },
] satisfies RawFoodItem[];

const logged: DailyLogEntry[] = [];
const sent: (typeof DEMO_MESSAGES)[number][] = [];
const trained: Record<string, unknown>[] = [];
const asked: typeof DEMO_ROMAN_MESSAGES = [];

const bodyOf = (config: InternalAxiosRequestConfig): Record<string, unknown> => (
  typeof config.data === 'string' ? JSON.parse(config.data) : config.data ?? {});
const now = () => new Date().toISOString();

export const findFoods = (config: InternalAxiosRequestConfig) => {
  const typed = decodeURIComponent(String(config.url).match(/[?&]q=([^&]*)/)?.[1] ?? '').toLowerCase();
  return DEMO_FOODS.filter((food) => food.name.toLowerCase().includes(typed));
};

export const foodsOfTheDay = () => [...DEMO_FOOD_LOGS, ...logged];
export function logFood(config: InternalAxiosRequestConfig) {
  const body = bodyOf(config) as Partial<DailyLogEntry>;
  const food = DEMO_FOODS.find((f) => f.id === body.food_item_id);
  const entry = { ...body, id: `log-${logged.length + 1}`, user_id: DEMO_USER.id, food_item: food, logged_at: now() } as DailyLogEntry;
  logged.push(entry);
  return entry;
}

export const messagesOfTheThread = () => [...DEMO_MESSAGES, ...sent];
export function sendMessage(config: InternalAxiosRequestConfig) {
  const message = { id: `msg-${DEMO_MESSAGES.length + sent.length + 1}`, sender_id: DEMO_USER.id, sender_role: 'client',
    body: String(bodyOf(config).body), direction: 'outbound' as const, created_at: now() };
  sent.push(message);
  return message;
}

export const workoutsSaved = () => [...trained, ...DEMO_WORKOUT_HISTORY];
export function saveWorkout(config: InternalAxiosRequestConfig) {
  const workout = { ...bodyOf(config), id: `demo-workout-${trained.length + 2}`, created_at: now() };
  trained.push(workout);
  return workout;
}

// The coach's plan for this week, four workouts as Home counts them: Monday's left out, that of three days ago done
// (DEMO_WORKOUT_HISTORY), today's and tomorrow's open. Only on the walk, whose
// clock is set (clock.ts): the store frames were picked with an empty Train tab behind them.
const exercise = (id: string, order: number, reps: number, weight: number) => ({ id: `plan-${id}`, workout_plan_id: 'demo-plan',
  exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: reps, weight_lbs: weight, rest_seconds: 90, superset_group_id: null, notes: null });
const planned = (ahead: number, done: string | null = null, skipped: string | null = null): ClientWorkoutAssignmentWithPlan => ({
  id: `demo-day-${ahead + 6}`, workout_plan_id: 'demo-plan', client_id: DEMO_USER.id, assigned_by_coach_id: DEMO_USER.coach_id!, scheduled_for: addDays(getTodayString(), ahead),
  completed_at: done, skipped_at: skipped, post_rpe: null, post_notes: null, client_note: ahead ? null : 'Slow on the way down, and stop one rep early.',
  workout_plan: { id: 'demo-plan', coach_id: DEMO_USER.coach_id!, name: 'Upper body', type: 'strength', duration_estimate_minutes: 45,
    created_at: '2026-04-20T09:00:00Z', updated_at: '2026-04-20T09:00:00Z', archived_at: null,
    exercises: [exercise('bench', 0, 8, 135), exercise('row', 1, 10, 100)] },
});
const week = process.env.EXPO_PUBLIC_SCREENSHOT_CLOCK
  ? [planned(-5, null, now()), planned(-3, DEMO_WORKOUT_HISTORY[0].created_at), planned(0), planned(1)] : [];
export const workoutsPlanned = () => week;
export const myCoaches = () => [{ coach_id: DEMO_USER.coach_id!, name: 'Sam Carter', timezone: null, relationship: 'head_coach', welcome: null }] satisfies BookableCoach[];
export function completeWorkout(config: InternalAxiosRequestConfig, id: string) {
  const day = week.find((w) => w.id === id);
  return day && Object.assign(day, { post_rpe: bodyOf(config).post_rpe ?? null, completed_at: now() });
}

/** Roman's turn is read with fetch, not axios (romanApi.ts): answered here, in the server's own event lines. No AI is called. */
const ANSWER = 'Dinner on your plan is salmon, sweet potato and asparagus: 640 kcal. That leaves 290 kcal for the evening.';
export const messagesWithRoman = () => [...asked, ...DEMO_ROMAN_MESSAGES]; // newest first, as the server gives them
export function answerRoman(): void {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith(env.API_URL)) return real(input, init);
    if (!/\/roman\/sessions\/[^/]+\/messages$/.test(url)) {
      // eslint-disable-next-line no-console
      console.warn(`[screenshot mock] no route for ${init?.method ?? 'GET'} ${url.slice(env.API_URL.length)}`);
      return new Response('{"error":"no fixture"}', { status: 404 });
    }
    const { content } = JSON.parse(String(init?.body)) as { content: string };
    asked.unshift({ id: 'roman-4', role: 'roman', interrupted: false, createdAt: now(), content: ANSWER },
      { id: 'roman-3', role: 'user', interrupted: false, createdAt: now(), content });
    const line = (chunk: object) => `data: ${JSON.stringify(chunk)}\n\n`;
    return new Response(line({ type: 'delta', text: ANSWER }) + line({ type: 'done', messageId: 'roman-4', interrupted: false }),
      { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  }) as typeof fetch;
}
