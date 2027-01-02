/**
 * Demo fixtures for screenshot mode.
 *
 * Values are tuned to make the marketing screens look like a typical day for
 * a returning user roughly two weeks into the program — enough logged data
 * that every chart, ring, and progress line has something to render, but
 * still believable.
 *
 * TGP guardrails honored:
 *  - No diagnosis / treatment language, no medical claims.
 *  - Invented chat history only; no live AI request or coach draft.
 *  - All copy is generic ("Steady week", "Cardio session") with no claim of
 *    outcomes attributable to the app.
 */

import type { ClientTodayResponse } from '../api/mealTemplatesApi';
import type { Exercise } from '../api/exerciseLibraryApi';
import type { InboxResponse, PinsResponse } from '../api/messagingV2Api';
import type { WearableConnection } from '../api/wearablesConnectionsApi';
import type { SamplesResponse } from '../api/wearablesSamplesApi';
import type { CurrentUser } from '../hooks/useCurrentUser';
import type { ApiHabitLog } from '../hooks/useApi';
import type { CoachHomeDay } from '../screens/coach/home-v11/homeDay';
import type { AtRiskResponse } from '../services/commandCenterApi';
import { bucketDateLocal } from '../utils/date';

const DEMO_USER_ID = 'demo-user-screenshot';
const DEMO_COACH_ID = 'demo-coach-screenshot';

export const DEMO_USER: CurrentUser = {
  id: DEMO_USER_ID,
  email: 'demo@trygrowthproject.com',
  name: 'Riley Hartwell',
  firstName: 'Riley',
  lastName: 'Hartwell',
  role: 'student',
  coach_id: DEMO_COACH_ID,
  createdAt: '2026-04-15T09:00:00Z',
  profile: {
    calorie_target: 2200,
    protein_target: 165,
    carbs_target: 230,
    fat_target: 70,
    current_weight: 178.4,
    target_weight: 170,
    height_cm: 180,
    sex: 'male',
    dob: '1992-06-12',
    activity_level: 'moderate',
    primary_goal: 'fat_loss_lean_gain',
    diet_type: 'balanced',
    workout_days_per_week: 4,
    gym_membership: 'full_gym',
    onboarding_completed: true,
    tdee: 2580,
  },
};

// ─── /log/daily ──────────────────────────────────────────────────────────────
// Wire shape per src/store/clientStore.ts expectations. The capture's clock reads 5:00 pm (2026-05-02T17:00:00Z), so
// three of the plan's four meals are logged and dinner is still to come. Each log carries the plan meal it was logged
// for (`plan_slot_id`, DEMO_PLAN_MEALS below) with the same name and numbers, so the Food day ticks it off as planned.
// The times are the phone's own clock, as the fasts below are, so the day reads the same in every time zone.

/** Today at `hour`:`minute` on the phone's own clock. */
const todayAt = (hour: number, minute: number) => { const d = new Date(); d.setHours(hour, minute, 0, 0); return d.toISOString(); };

export const DEMO_FOOD_LOGS = [
  {
    id: 'log-breakfast',
    user_id: DEMO_USER_ID,
    food_item_id: 'food-oats',
    meal_type: 'breakfast' as const,
    plan_slot_id: 'slot-0',
    quantity_multiplier: 1,
    logged_at: todayAt(8, 12),
    food_item: {
      name: 'Oats with berries',
      calories: 410,
      protein_g: 18,
      carbs_g: 62,
      fat_g: 9,
    },
  },
  {
    id: 'log-lunch',
    user_id: DEMO_USER_ID,
    food_item_id: 'food-chicken-rice',
    meal_type: 'lunch' as const,
    plan_slot_id: 'slot-1',
    quantity_multiplier: 1,
    logged_at: todayAt(13, 4),
    food_item: {
      name: 'Chicken, rice, greens',
      calories: 620,
      protein_g: 48,
      carbs_g: 70,
      fat_g: 14,
    },
  },
  {
    id: 'log-snack',
    user_id: DEMO_USER_ID,
    food_item_id: 'food-yogurt',
    meal_type: 'snack' as const,
    plan_slot_id: 'slot-2',
    quantity_multiplier: 1,
    logged_at: todayAt(16, 30),
    food_item: {
      name: 'Greek yogurt, almonds',
      calories: 240,
      protein_g: 22,
      carbs_g: 14,
      fat_g: 11,
    },
  },
];

export const DEMO_DAILY_TOTAL_ML = 1980;

// ─── /weight/history ─────────────────────────────────────────────────────────

export const DEMO_WEIGHT_HISTORY = (() => {
  // 30 days of gentle downward trend, ~1.3 lb / week. Some noise.
  // i=29 is the oldest entry (start), i=0 is today (current). The trend has
  // to *decrease* as i decreases so the start is heavier than the current.
  const today = new Date('2026-05-02T07:00:00Z');
  const out: { id: string; user_id: string; weight_lbs: number; date: string }[] = [];
  const START_LBS = 184;
  const PER_DAY_LOSS = 0.19; // ~1.3 lb / week
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    // Older entries (large i) sit closer to START_LBS; today (i=0) is lighter.
    const trend = START_LBS - (29 - i) * PER_DAY_LOSS;
    const noise = (Math.sin(i * 1.7) + Math.cos(i * 0.6)) * 0.4;
    out.push({
      id: `weight-${i}`,
      user_id: DEMO_USER_ID,
      weight_lbs: Math.round((trend + noise) * 10) / 10,
      date: bucketDateLocal(d),
    });
  }
  return out;
})();

// ─── /me/meal-plan/today (day plan) ──────────────────────────────────────────

const DEMO_PLAN_ID = 'plan-this-week';
const DEMO_PLAN_AT = '2026-04-29T15:00:00Z';
const DEMO_PLAN_MEALS = [
  ['breakfast', 'Oats with berries', 410, 18, 62, 9],
  ['lunch', 'Chicken, rice, greens', 620, 48, 70, 14],
  ['snack', 'Greek yogurt, almonds', 240, 22, 14, 11],
  ['dinner', 'Salmon, sweet potato, asparagus', 640, 42, 55, 24],
] as const;

export const DEMO_MEAL_PLAN_TODAY: ClientTodayResponse = {
  date: '2026-04-29',
  assignments: [{
    id: 'assignment-this-week', daily_meal_plan_id: DEMO_PLAN_ID, client_id: DEMO_USER_ID,
    assigned_by_coach_id: DEMO_COACH_ID, starts_on: '2026-04-29', ends_on: null, created_at: DEMO_PLAN_AT,
    daily_meal_plan: {
      id: DEMO_PLAN_ID, coach_id: DEMO_COACH_ID, name: 'This week — steady', created_at: DEMO_PLAN_AT, archived_at: null,
      notes: 'Hitting protein first; carbs around training.',
      slots: DEMO_PLAN_MEALS.map(([slot_label, name, calories_kcal, protein_g, carbs_g, fats_g], order) => ({
        id: `slot-${order}`, daily_meal_plan_id: DEMO_PLAN_ID, meal_template_id: `meal-${order}`, slot_label, order,
        meal_template: {
          id: `meal-${order}`, coach_id: DEMO_COACH_ID, name, description: 'Pre-set. Owned.', calories_kcal,
          protein_g, carbs_g, fats_g, fiber_g: null, items: null, created_at: DEMO_PLAN_AT, archived_at: null,
        },
      })),
    },
  }],
};

// ─── /recipes ────────────────────────────────────────────────────────────────

export const DEMO_RECIPES = [
  {
    id: 'recipe-bowl',
    title: 'High-protein chicken bowl',
    description: 'Lunch staple — 48 g protein in under 15 minutes.',
    image_url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=900&h=600&fit=crop&q=80',
    prep_time_min: 5,
    cook_time_min: 10,
    servings: 1,
    calories: 620,
    protein: 48,
    carbs: 70,
    fat: 14,
    ingredients: ['Chicken breast', 'Jasmine rice', 'Mixed greens', 'Olive oil'],
    instructions: ['Cook rice.', 'Sear chicken.', 'Plate with greens.'],
    tags: ['high-protein', 'lunch'],
    is_public: true,
    created_by_id: DEMO_COACH_ID,
    _count: { saved_by: 412 },
  },
  {
    id: 'recipe-oats',
    title: 'Berry-oat breakfast',
    description: 'Slow-burn carbs, real fruit, no added sugar.',
    image_url: 'https://images.unsplash.com/photo-1517673400267-0251440c45dc?w=900&h=600&fit=crop&q=80',
    prep_time_min: 3,
    cook_time_min: 5,
    servings: 1,
    calories: 410,
    protein: 18,
    carbs: 62,
    fat: 9,
    ingredients: ['Rolled oats', 'Mixed berries', 'Whey protein', 'Almond milk'],
    instructions: ['Cook oats.', 'Stir in protein.', 'Top with berries.'],
    tags: ['breakfast', 'high-fiber'],
    is_public: true,
    created_by_id: DEMO_COACH_ID,
    _count: { saved_by: 318 },
  },
  {
    id: 'recipe-salmon',
    title: 'Salmon, sweet potato, asparagus',
    description: 'Twenty minute dinner. Fits most macros.',
    image_url: 'https://images.unsplash.com/photo-1467003909585-2f8a72700288?w=900&h=600&fit=crop&q=80',
    prep_time_min: 5,
    cook_time_min: 18,
    servings: 1,
    calories: 640,
    protein: 42,
    carbs: 38,
    fat: 28,
    ingredients: ['Salmon fillet', 'Sweet potato', 'Asparagus', 'Lemon'],
    instructions: ['Roast sweet potato.', 'Sear salmon.', 'Steam asparagus.'],
    tags: ['dinner', 'omega-3'],
    is_public: true,
    created_by_id: DEMO_COACH_ID,
    _count: { saved_by: 287 },
  },
  {
    id: 'recipe-yogurt',
    title: 'Greek yogurt + almonds',
    description: 'Late-afternoon protein hit with crunch.',
    image_url: 'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=900&h=600&fit=crop&q=80',
    prep_time_min: 2,
    cook_time_min: 0,
    servings: 1,
    calories: 240,
    protein: 22,
    carbs: 14,
    fat: 11,
    ingredients: ['Greek yogurt', 'Almonds', 'Honey'],
    instructions: ['Combine.', 'Eat.'],
    tags: ['snack', 'high-protein'],
    is_public: true,
    created_by_id: DEMO_COACH_ID,
    _count: { saved_by: 196 },
  },
];

// ─── /fasting/history ────────────────────────────────────────────────────────

export const DEMO_FASTING_HISTORY = (() => {
  // Eight finished overnight fasts, 20:00 to 08:00 on the phone's own clock, newest first: the last one ended just
  // before breakfast was logged. No row is left without an `end_time`: the Home tile and FastingScreen read such a
  // row as a fast still running, and a day with three meals logged has none.
  const now = new Date();
  const last = new Date(now);
  last.setHours(8, 0, 0, 0);
  if (last > now) last.setDate(last.getDate() - 1); // before 8 am the last finished fast is yesterday's
  return Array.from({ length: 8 }, (_, i) => {
    const end = new Date(last);
    end.setDate(end.getDate() - i);
    const start = new Date(end);
    start.setDate(start.getDate() - 1);
    start.setHours(20, 0, 0, 0);
    return {
      id: `fast-${i + 1}`, user_id: DEMO_USER_ID, start_time: start.toISOString(), end_time: end.toISOString(),
      target_hours: 12, completed: true, protocol: '12:12',
    };
  });
})();

// ─── /habits ─────────────────────────────────────────────────────────────────

// The GET /habits row as the server sends it: HabitsService.getHabits spreads the
// Prisma Habit row, whose column is `name` (ApiHabit, the Home tile's HabitRow).
// A `title` here left `name` undefined and the Home habits tile threw on `.trim()`.
const demoHabit = (id: string, name: string, sortOrder: number, targetValue: number | null = null) => ({
  id,
  user_id: DEMO_USER_ID,
  name,
  category: 'custom',
  target_value: targetValue,
  unit: null,
  assigned_by_coach_id: null,
  coach_note: null,
  schedule_kind: 'daily' as const,
  schedule_days: [] as number[],
  times_per_week: null,
  reminder_enabled: false,
  reminder_time: null,
  starts_on: null,
  sort_order: sortOrder,
  archived_at: null,
  logs: [] as ApiHabitLog[],
});

export const DEMO_HABITS = [
  demoHabit('habit-water', 'Hydrate', 0, 8),
  demoHabit('habit-walk', 'Walk after lunch', 1),
  demoHabit('habit-sleep', 'Lights out by 10:30', 2),
];

// ─── /community/feed ─────────────────────────────────────────────────────────

export const DEMO_COMMUNITY_FEED = [
  {
    id: 'win-1',
    user_name: 'Jess R.',
    body: "Twelve weeks in — first time I've ever stayed consistent through a busy month. The plan made it portable.",
    created_at: '2026-05-01T19:12:00Z',
    reactions: { heart: 24, fire: 11 },
  },
  {
    id: 'win-2',
    user_name: 'Marc D.',
    body: 'Hit my protein number every day this week without thinking about it. The recipe rotation is doing the heavy lifting.',
    created_at: '2026-05-01T08:45:00Z',
    reactions: { heart: 18, fire: 7 },
  },
];

// ─── /messages ───────────────────────────────────────────────────────────────

export const DEMO_MESSAGES = [
  {
    id: 'msg-1',
    sender_id: DEMO_COACH_ID,
    sender_role: 'coach',
    body: "Strong week — your protein is dialed. Let's hold the deficit one more week, then reassess.",
    direction: 'inbound' as const,
    created_at: '2026-05-01T14:30:00Z',
  },
  {
    id: 'msg-2',
    sender_id: DEMO_USER_ID,
    sender_role: 'client',
    body: "Sounds good. Traveling Thursday — I'll pre-log lunch.",
    direction: 'outbound' as const,
    created_at: '2026-05-01T14:32:00Z',
  },
];

// ─── /auth/me ────────────────────────────────────────────────────────────────

export const DEMO_AUTH_ME = {
  user: DEMO_USER,
  profile: DEMO_USER.profile,
};

// Today's workout: the one the workout frame opens with, and the coach's plan for today (doing.ts), so Home's Movements ring
// and the frame of the workout itself speak of the same eight exercises.
export const DEMO_WORKOUT_PARAMS = {
  routineName: 'Upper body',
  exercises: JSON.stringify([
    { exerciseId: 'bench', exerciseName: 'Bench press', sets: 3, reps: 8, weightLbs: 135, restSec: 90 },
    { exerciseId: 'row', exerciseName: 'Seated row', sets: 3, reps: 10, weightLbs: 100, restSec: 90 },
    { exerciseId: 'overhead', exerciseName: 'Overhead press', sets: 3, reps: 8, weightLbs: 75, restSec: 90 },
    { exerciseId: 'pulldown', exerciseName: 'Lat pulldown', sets: 3, reps: 10, weightLbs: 110, restSec: 90 },
    { exerciseId: 'incline', exerciseName: 'Incline dumbbell press', sets: 3, reps: 10, weightLbs: 40, restSec: 90 },
    { exerciseId: 'facepull', exerciseName: 'Face pull', sets: 3, reps: 12, weightLbs: 35, restSec: 60 },
    { exerciseId: 'pushdown', exerciseName: 'Triceps pushdown', sets: 3, reps: 12, weightLbs: 45, restSec: 60 },
    { exerciseId: 'curl', exerciseName: 'Dumbbell curl', sets: 3, reps: 12, weightLbs: 25, restSec: 60 },
  ]),
};

// ─── GET /exercises/:id ──────────────────────────────────────────────────────
// The catalog row of each exercise the workout frame opens with (the ids in
// DEMO_WORKOUT_PARAMS). The live workout reads each id once for its equipment
// (FIX-928-BW: a body-weight exercise reads "BW"); both are loaded lifts, so
// their sets read in lb as before. Seed-style rows: no GIF, no instructions.

export const DEMO_EXERCISES = {
  bench: {
    id: 'bench', name: 'Bench press', bodyPart: 'chest', equipment: 'barbell', target: 'pectorals',
    secondaryMuscles: ['triceps', 'delts'], instructions: [], gifUrl: '',
  },
  row: {
    id: 'row', name: 'Seated row', bodyPart: 'back', equipment: 'cable', target: 'upper back',
    secondaryMuscles: ['lats', 'biceps'], instructions: [], gifUrl: '',
  },
  overhead: {
    id: 'overhead', name: 'Overhead press', bodyPart: 'shoulders', equipment: 'barbell', target: 'delts',
    secondaryMuscles: ['triceps'], instructions: [], gifUrl: '',
  },
  pulldown: {
    id: 'pulldown', name: 'Lat pulldown', bodyPart: 'back', equipment: 'cable', target: 'lats',
    secondaryMuscles: ['biceps'], instructions: [], gifUrl: '',
  },
  incline: {
    id: 'incline', name: 'Incline dumbbell press', bodyPart: 'chest', equipment: 'dumbbell', target: 'pectorals',
    secondaryMuscles: ['triceps', 'delts'], instructions: [], gifUrl: '',
  },
  facepull: {
    id: 'facepull', name: 'Face pull', bodyPart: 'shoulders', equipment: 'cable', target: 'delts',
    secondaryMuscles: ['upper back'], instructions: [], gifUrl: '',
  },
  pushdown: {
    id: 'pushdown', name: 'Triceps pushdown', bodyPart: 'upper arms', equipment: 'cable', target: 'triceps',
    secondaryMuscles: [], instructions: [], gifUrl: '',
  },
  curl: {
    id: 'curl', name: 'Dumbbell curl', bodyPart: 'upper arms', equipment: 'dumbbell', target: 'biceps',
    secondaryMuscles: ['forearms'], instructions: [], gifUrl: '',
  },
} satisfies Record<string, Exercise>;

// ─── GET /workouts ───────────────────────────────────────────────────────────
// The client's last saved session of the same routine, three days ago (newest
// first, as the API answers). The workout frame's "previous" sets come from it
// (previousSets), so today's 135 lb bench reads against last time's 130 lb.
// Home reads the same list: nothing was logged today, so its Movements ring counts the plan alone.
// Its row types (the live workout's and Home's) are checked in
// screenshotClientHome.test.tsx; naming them here would put this file in the
// workout day rule's class (workoutDayRule.test.ts IN_CLASS).

export const DEMO_WORKOUT_HISTORY = (() => {
  const d = new Date();
  d.setDate(d.getDate() - 3);
  d.setHours(17, 30, 0, 0);
  return [{
    id: 'demo-workout-1', workout_name: 'Upper body', notes: null, duration_minutes: 48,
    date: bucketDateLocal(d), created_at: d.toISOString(), completed: true,
    exercises: [
      { exercise_name: 'Bench press', muscle_group: 'chest', sets_completed: 3,
        reps_per_set: [8, 8, 7], weight_per_set: [130, 130, 130] },
      { exercise_name: 'Seated row', muscle_group: 'back', sets_completed: 3,
        reps_per_set: [10, 10, 10], weight_per_set: [95, 95, 95] },
      { exercise_name: 'Overhead press', muscle_group: 'shoulders', sets_completed: 3,
        reps_per_set: [8, 8, 7], weight_per_set: [70, 70, 70] },
      { exercise_name: 'Lat pulldown', muscle_group: 'back', sets_completed: 3,
        reps_per_set: [10, 10, 9], weight_per_set: [105, 105, 105] },
      { exercise_name: 'Incline dumbbell press', muscle_group: 'chest', sets_completed: 3,
        reps_per_set: [10, 10, 10], weight_per_set: [35, 35, 35] },
      { exercise_name: 'Face pull', muscle_group: 'shoulders', sets_completed: 3,
        reps_per_set: [12, 12, 12], weight_per_set: [30, 30, 30] },
      { exercise_name: 'Triceps pushdown', muscle_group: 'triceps', sets_completed: 3,
        reps_per_set: [12, 12, 11], weight_per_set: [40, 40, 40] },
      { exercise_name: 'Dumbbell curl', muscle_group: 'biceps', sets_completed: 3,
        reps_per_set: [12, 12, 12], weight_per_set: [20, 20, 20] },
    ],
  }];
})();

// ─── GET /v1/wearables/connections and /v1/wearables/samples ────────────────
// Read by Home's rings layout (clientHomeRings) for the Steps tile and the Sleep
// tile. One connection, with today's steps and last night's sleep, so neither
// reads "Connect": the iPhone's own health app, or for Google's pictures Android's
// (the capture opens those with ?store=google).
const HEALTH_APP = typeof window !== 'undefined' && /[?&]store=google/.test(window.location?.search ?? '') ? 'HEALTH_CONNECT' as const : 'APPLE_HEALTHKIT' as const;

export const DEMO_WEARABLE_CONNECTIONS = [{
  id: 'demo-healthkit', user_id: DEMO_USER_ID, provider: HEALTH_APP, external_account_id: null,
  access_token_expires_at: null, scopes: [], webhook_subscription_id: null, channel_expires_at: null,
  status: 'connected', last_error: null, last_synced_at: '2026-05-02T07:40:00Z', backfilled_until: null,
  disconnected_at: null, created_at: '2026-04-15T09:00:00Z', updated_at: '2026-05-02T07:40:00Z',
}] satisfies WearableConnection[];

/** The samples read for one bucket and window (Home asks day buckets, preferred source only). */
export function demoWearableSamples(
  query: { bucket?: string; from?: string; to?: string },
  now: Date = new Date(),
): SamplesResponse {
  const provider = HEALTH_APP;
  // Day buckets are calendar days in UTC (as Home's Steps tile reads them).
  const today = bucketDateLocal(now);
  const wake = new Date(now);
  wake.setHours(6, 25, 0, 0);
  const bed = new Date(wake.getTime() - 440 * 60_000); // 7 h 20 min asleep
  const fitness = query.bucket !== 'SLEEP_RECOVERY';
  const series: SamplesResponse['series'] = fitness
    ? [{ metric: 'STEPS', unit: 'count', provider_used: provider, sample_count: 1,
      samples: [{ start_at: `${today}T00:00:00.000Z`, end_at: `${today}T23:59:59.999Z`, value: 8412, provider }] }]
    : [{ metric: 'SLEEP_TOTAL_MIN', unit: 'min', provider_used: provider, sample_count: 1,
      samples: [{ start_at: bed.toISOString(), end_at: wake.toISOString(), value: 440, provider }] }];
  return {
    version: 1, user_id: DEMO_USER_ID, bucket: fitness ? 'HEALTH_FITNESS' : 'SLEEP_RECOVERY',
    window: { from: query.from ?? now.toISOString(), to: query.to ?? now.toISOString() },
    series,
    freshness: { providers: [{ provider, last_synced_at: now.toISOString(), status: 'current' }] },
  };
}

// ─── GET /messages/inbox, /messages/pins, /messages/coach-review ────────────
// Messaging v2 (server messaging_core_v2): the client's one coach thread, whose
// last message is the frame's own last message (DEMO_MESSAGES), nothing unread,
// nothing pinned, and no coach-review marker yet.

export const DEMO_MESSAGES_INBOX = {
  items: [{
    thread_id: 'demo-thread', kind: 'coach_client', coach_id: DEMO_COACH_ID, client_id: DEMO_USER_ID,
    counterpart: { user_id: DEMO_COACH_ID, display_name: 'Sam Carter' },
    last_message: {
      id: DEMO_MESSAGES[1].id, sender_id: DEMO_USER_ID, is_mine: true, kind: 'text',
      preview: DEMO_MESSAGES[1].body, created_at: DEMO_MESSAGES[1].created_at, edited: false,
    },
    unread_count: 0, muted: false, muted_until: null, pinned: false, blocked_by_me: false, closed: false,
    last_activity_at: DEMO_MESSAGES[1].created_at,
  }],
  next_cursor: null, total_unread: 0,
} satisfies InboxResponse;

export const DEMO_MESSAGES_PINS = { items: [] } satisfies PinsResponse;

// ─── The coach's day (frame 06) ───────────────────────────────────────────────
// GET /coach/clients, /coach/messages/unread-count, /coach/command-center/at-risk and the overview's `home`, from one
// roster, so they agree. Riley is the one client with a message the coach has not opened (the messages frame's last
// one), so Riley alone needs the coach; no one else is new this week, quiet for three days or waiting for a review.
// The others have no person's name, as only Riley's may show in a picture (they are on the Clients tab, not frame 06).

/** Per client, newest first: days since they joined, days since they last logged, and whether they are at risk. */
const DEMO_ROSTER: ReadonlyArray<readonly [joined: number, logged: number, atRisk?: boolean]> = [
  [17, 0], [24, 0], [45, 0], [66, 1], [80, 0], [95, 2, true], [120, 0], [140, 0], [160, 1], [185, 2, true], [210, 0], [240, 0],
  [270, 0], [300, 1, true],
];

export function demoCoachDay(now: Date = new Date()) {
  const daysAgo = (n: number) => { const d = new Date(now); d.setDate(d.getDate() - n); return d; };
  const clients = DEMO_ROSTER.map(([joined, logged], i) => ({
    id: i === 0 ? DEMO_USER_ID : `demo-client-${i + 1}`,
    name: i === 0 ? DEMO_USER.name : `Demo client ${i + 1}`,
    email: i === 0 ? DEMO_USER.email : `client-${i + 1}@demo.invalid`,
    role: 'student', coach_id: DEMO_COACH_ID, archived_at: null, created_at: daysAgo(joined).toISOString(), profile: null,
    activity: {
      shared: true, last_active_on: bucketDateLocal(daysAgo(logged)),
      last_workout_on: bucketDateLocal(daysAgo(i === 0 ? 0 : logged + 1)), check_ins_to_review: 0,
    },
  }));
  const atRisk = clients.filter((_, i) => DEMO_ROSTER[i][2]).map((c) => ({
    user_id: c.id, display_name: c.name ?? '', bucket: 'amber' as const, risk_score: null, last_active_at: daysAgo(2).toISOString(),
    top_factor: 'No weight logged in last 14 days', days_since_checkin: 2,
  }));
  const reached = atRisk.slice(0, 2).map((r) => r.user_id);
  const waiting = DEMO_MESSAGES.filter((m) => m.sender_role === 'client');
  return {
    clients,
    atRisk: { items: atRisk, total_at_risk: atRisk.length } satisfies AtRiskResponse,
    unread: {
      total: waiting.length, by_client: { [DEMO_USER_ID]: waiting.length },
      oldest_unread_at_by_client: { [DEMO_USER_ID]: waiting[0].created_at }, closed_client_ids: [] as string[],
    },
    // The server's own rules (backend coach-home-day.ts): this week's wins, then today's counts. Every check-in is
    // reviewed (the overview's pending_actions is 0); Reach-outs aims at the at-risk clients, five at most.
    home: {
      wins: { count: 1, items: [{
        id: 'lifting_best:demo-set', kind: 'lifting_best', client_id: DEMO_USER_ID, client_name: DEMO_USER.name ?? '', at: now.toISOString(),
        exercise: 'Bench press', weight_lbs: 135, reps: 8, // the set the workout frame shows (DEMO_WORKOUT_PARAMS)
        draft: { capability: 'draft.coach_message', subject_user_id: DEMO_USER_ID,
          message: 'Write a short, warm congratulations to this client for a new best on "Bench press" this week: 135 lb for 8 reps.' },
      }] },
      rings: {
        check_ins: { reviewed: 7, submitted: 7 },
        replies: { answered: 4, received: 5 },
        reach_outs: { contacted: reached.length, goal: Math.min(5, atRisk.length), contacted_ids: reached },
      },
    } satisfies CoachHomeDay,
  };
}

// ─── Roman (frame 02) ─────────────────────────────────────────────────────────
// The answer is the Food day's own top line (04-food) and its plan's dinner, asked after the last meal it counts.
// storeFrameRoutes.test.tsx draws both pages and compares the numbers.

const DEMO_ASKED_AT = todayAt(16, 57);
const DEMO_ANSWERED_AT = todayAt(16, 58);

export const DEMO_ROMAN_SESSION = {
  id: 'demo-roman', surface: 'client', messageCount: 2, startedAt: DEMO_ASKED_AT, lastActivityAt: DEMO_ANSWERED_AT,
};

export const DEMO_ROMAN_MESSAGES = [
  { id: 'roman-2', role: 'roman', interrupted: false, createdAt: DEMO_ANSWERED_AT,
    content: '930 kcal and 77 g of protein. It is at the top of your food log. Dinner on your plan is 640 kcal.' },
  { id: 'roman-1', role: 'user', content: 'What do I have left today?', interrupted: false, createdAt: DEMO_ASKED_AT },
];
