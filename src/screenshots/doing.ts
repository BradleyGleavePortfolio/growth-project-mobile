/**
 * What a person does on a walk (scripts/ios-walk) stays until the app stops, as on the server: a food logged, a message
 * sent, a workout saved, a question to Roman, a tip met. The six store frames do none of it, so they read what they always read.
 */
import type { InternalAxiosRequestConfig } from 'axios';
import type { RawFoodItem } from '../utils/log/mapFoodItem';
import type { DailyLogEntry } from '../utils/log/dailyEntry';
import type { ThreadMessage } from '../api/messagingV2Api';
import type { BookableCoach, CoachCalendar, CoachingSession, SessionType } from '../api/schedulingApi';
import type { ClientWorkoutAssignmentWithPlan } from '../api/workoutBuilderApi';
import { env } from '../config/env';
import { addDays, getTodayString } from '../utils/date';
import { DEMO_FOOD_LOGS, DEMO_MESSAGES, DEMO_ROMAN_MESSAGES, DEMO_USER, DEMO_WORKOUT_HISTORY, DEMO_WORKOUT_PARAMS } from './fixtures';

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
const sent: ThreadMessage[] = [];
const trained: Record<string, unknown>[] = [];
const asked: typeof DEMO_ROMAN_MESSAGES = [];

export const bodyOf = (config: InternalAxiosRequestConfig): Record<string, unknown> => (
  typeof config.data === 'string' ? JSON.parse(config.data) : config.data ?? {});
export const now = () => new Date().toISOString();

export const findFoods = (config: InternalAxiosRequestConfig) => {
  const typed = decodeURIComponent(String(config.url).match(/[?&]q=([^&]*)/)?.[1] ?? '').toLowerCase();
  return DEMO_FOODS.filter((food) => food.name.toLowerCase().includes(typed));
};

export const foodsOfTheDay = () => [...DEMO_FOOD_LOGS, ...logged];
export function keepFood(config: InternalAxiosRequestConfig) {
  const body = bodyOf(config) as Partial<DailyLogEntry>;
  const food = DEMO_FOODS.find((f) => f.id === body.food_item_id);
  const entry = { ...body, id: `log-${logged.length + 1}`, user_id: DEMO_USER.id, food_item: food, logged_at: now() } as DailyLogEntry;
  logged.push(entry);
  return entry;
}

// What the account remembers of Roman's tips (src/tour): skipped, as seed.ts leaves them, until the walk brings them back in Settings.
let tour = { skipped: true, seen: [] as string[] };
export const preferences = () => ({ units: 'imperial', tone: 'direct', tour });
export function keepPreferences(config: InternalAxiosRequestConfig) {
  const { restart, skipped, seen = [] } = (bodyOf(config).tour ?? {}) as { restart?: boolean; skipped?: boolean; seen?: string[] };
  const before = restart ? { skipped: false, seen: [] } : tour;
  tour = { skipped: before.skipped || !!skipped, seen: [...new Set([...before.seen, ...seen])] };
  return preferences();
}

export const messagesOfTheThread = () => [...DEMO_MESSAGES, ...sent];
export function sendMessage(config: InternalAxiosRequestConfig, from: 'client' | 'coach' = 'client') {
  const { body, client_message_id: key } = bodyOf(config) as { body: string; client_message_id?: string };
  const message = { id: `msg-${DEMO_MESSAGES.length + sent.length + 1}`, coach_id: DEMO_USER.coach_id!, client_id: DEMO_USER.id, body, client_message_id: key,
    sender_id: from === 'client' ? DEMO_USER.id : DEMO_USER.coach_id!, sender_role: from, created_at: now() } satisfies ThreadMessage;
  sent.push(message);
  return message;
}

export const workoutsSaved = () => [...trained, ...DEMO_WORKOUT_HISTORY];
export function saveWorkout(config: InternalAxiosRequestConfig) {
  const workout = { ...bodyOf(config), id: `demo-workout-${trained.length + 2}`, created_at: now() };
  trained.push(workout);
  return workout;
}

// The coach's plan for this week, four workouts as Train counts them: Monday's left out, that of three days ago done
// (DEMO_WORKOUT_HISTORY), today's and tomorrow's open. The store frames have today's alone, for Home's Movements ring; the
// week is only on the walk, whose clock is set (clock.ts).
type Planned = { exerciseId: string; sets: number; reps: number; weightLbs: number; restSec: number };
const exercises = (JSON.parse(DEMO_WORKOUT_PARAMS.exercises) as Planned[]).map((e, order) => ({ id: `plan-${e.exerciseId}`, workout_plan_id: 'demo-plan',
  exercise_external_id: e.exerciseId, order, sets: e.sets, reps_or_duration_seconds: e.reps, weight_lbs: e.weightLbs, rest_seconds: e.restSec, superset_group_id: null, notes: null }));
const planned = (ahead: number, done: string | null = null, skipped: string | null = null): ClientWorkoutAssignmentWithPlan => ({
  id: `demo-day-${ahead + 6}`, workout_plan_id: 'demo-plan', client_id: DEMO_USER.id, assigned_by_coach_id: DEMO_USER.coach_id!, scheduled_for: addDays(getTodayString(), ahead),
  completed_at: done, skipped_at: skipped, post_rpe: null, post_notes: null, client_note: ahead ? null : 'Slow on the way down, and stop one rep early.',
  workout_plan: { id: 'demo-plan', coach_id: DEMO_USER.coach_id!, name: DEMO_WORKOUT_PARAMS.routineName, type: 'strength', duration_estimate_minutes: 45,
    created_at: '2026-04-20T09:00:00Z', updated_at: '2026-04-20T09:00:00Z', archived_at: null, exercises },
});
const week = process.env.EXPO_PUBLIC_SCREENSHOT_CLOCK
  ? [planned(-5, null, now()), planned(-3, DEMO_WORKOUT_HISTORY[0].created_at), planned(0), planned(1)] : [planned(0)];
export const workoutsPlanned = () => week.map((day) => ({ ...day })); // a new answer each time, as from a server
export const myCoaches = () => [{ coach_id: DEMO_USER.coach_id!, name: 'Sam Carter', timezone: null, relationship: 'head_coach', welcome: null }] satisfies BookableCoach[];
export const callType = { id: 'demo-call', coach_id: DEMO_USER.coach_id!, name: 'Weekly call', description: null, duration_minutes: 30, auto_approve: true,
  default_video_provider: 'manual', archived_at: null, created_at: '2026-04-01T09:00:00Z', updated_at: '2026-04-01T09:00:00Z', is_welcome: false } satisfies SessionType;
// One call behind them and one ahead: the same two on the client's Calendar and on the coach's.
const call = (id: string, ahead: number, status: CoachingSession['status']): CoachingSession => {
  const at = (minutes: number) => new Date(new Date(`${addDays(getTodayString(), ahead)}T10:00:00`).getTime() + minutes * 60000).toISOString();
  return { id, coach_id: DEMO_USER.coach_id!, client_id: DEMO_USER.id, session_type_id: callType.id, status, start_at: at(0), end_at: at(30), title: 'Weekly call',
    coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null, calendar_provider: 'stub', calendar_event_id: null,
    approved_at: at(-7200), ended_at: null, end_reason: null, created_at: at(-7200), updated_at: at(-7200), cancellable: ahead > 0, reschedulable: ahead > 0,
    meeting_link_status: 'pending', session_type: { ...callType, archived: false },
    coach_name: 'Sam Carter', client_name: DEMO_USER.name };
};
export const callsOf = (config: InternalAxiosRequestConfig) => (config.params?.scope === 'past' ? [call('call-1', -5, 'completed')] : [call('call-2', 2, 'scheduled')]);
/** The coach's own week: the same two calls, one with somebody else today, and hours from nine to five on its first five days. */
export const coachWeek = ({ params: { from, to } }: InternalAxiosRequestConfig) => {
  const at = (day: number, hour: number) => { const d = new Date(from); d.setDate(d.getDate() + day); d.setHours(hour); return d.toISOString(); };
  const free = (day: number, a: number, b: number) => ({ kind: 'open', start_at: at(day, a), end_at: at(day, b), note: null });
  return { from, to, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, generated_at: now(), min_notice_minutes: 60, booking_window_days: 60, full_days: [],
    sessions: [call('call-1', -5, 'completed'), { ...call('call-3', 0, 'completed'), client_id: 'demo-client-2', client_name: 'Demo client 2' }, call('call-2', 2, 'scheduled')]
      .filter((s) => s.start_at >= from && s.start_at < to),
    stretches: [0, 1, 2, 3, 4].flatMap((day) => [free(day, 9, 10), free(day, 11, 17)]) } satisfies CoachCalendar;
};
export function completeWorkout(config: InternalAxiosRequestConfig, id: string) {
  const day = week.find((w) => w.id === id);
  return day && { ...Object.assign(day, { post_rpe: bodyOf(config).post_rpe ?? null, completed_at: now() }) };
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
