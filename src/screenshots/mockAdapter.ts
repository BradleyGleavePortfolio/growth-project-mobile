/**
 * Axios adapter that returns canned responses for the endpoints the
 * marketing-target screens hit. Anything not matched returns 404 so a
 * dropped fixture is loud, not silent.
 *
 * Installation order matters: this must run AFTER `services/api.ts` has
 * created its axios instance, so call `installAxiosMockAdapter()` from
 * `App.tsx` immediately after the Sentry init and before render.
 *
 * The adapter never touches the network. It does not validate auth headers
 * because the seeded `supabase_token` is a placeholder.
 */
import type {
  AxiosAdapter,
  AxiosRequestConfig,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios';
import api from '../services/api';
import { isScreenshotMode } from './mode';
import type { LtvMetrics } from '../components/command-center/CoachLtvDashboard';
import type { CoachAIBudgetResponse } from '../api/types/coachAIBudget';
import type { ApiHabitLog } from '../hooks/useApi';
import { getTodayString } from '../utils/date';
import { exerciseByName, PICKER_ROWS } from '../utils/workout/exerciseSearch';
import {
  DEMO_AUTH_ME,
  DEMO_COMMUNITY_FEED,
  DEMO_DAILY_TOTAL_ML,
  DEMO_EXERCISES,
  DEMO_FASTING_HISTORY,
  DEMO_HABITS,
  DEMO_MEAL_PLAN_TODAY,
  DEMO_MESSAGES_INBOX,
  DEMO_MESSAGES_PINS,
  DEMO_RECIPES,
  DEMO_USER,
  DEMO_WEARABLE_CONNECTIONS,
  DEMO_WEIGHT_HISTORY,
  DEMO_ROMAN_SESSION,
  demoCoachDay,
  demoWearableSamples,
} from './fixtures';
import { answerRoman, callsOf, completeWorkout, findFoods, foodsOfTheDay, keepFood, keepPreferences, messagesOfTheThread, messagesWithRoman, myCoaches, preferences, saveWorkout, sendMessage, workoutsPlanned, workoutsSaved } from './doing';
import { COACH_ANSWERS } from './coaching';
import { bookingDates, DEMO_RECIPE, DEMO_RECIPE_ID, openSlots, shoppingList } from './shopAndBook';

type Handler = (
  config: InternalAxiosRequestConfig,
  match: RegExpMatchArray,
) => unknown;

interface Route {
  method: string;
  pattern: RegExp;
  handler: Handler;
}

// The workout asks for the clip of the exercise in front under the id of the app's own list, found by its name (LINE-ON-M).
const CLIP_READS = Object.values(DEMO_EXERCISES).flatMap((one) => {
  const id = exerciseByName(PICKER_ROWS, one.name)?.id;
  return id ? [{ ...one, id }] : [];
});

const ROUTES: Route[] = [
  ...COACH_ANSWERS,
  // Auth ─────────────────────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/auth\/me$/,                handler: () => DEMO_AUTH_ME },
  { method: 'GET',  pattern: /^\/auth\/signup-policy$/,
    handler: () => ({ invite_code_required: false, coach_code_required: false, providers: ['email', 'google', 'apple'] }) },

  // Profile / preferences ────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/profile$/,                 handler: () => ({ user_id: DEMO_USER.id, ...DEMO_USER.profile }) },
  { method: 'GET',  pattern: /^\/users\/me\/preferences$/, handler: preferences },
  { method: 'PATCH', pattern: /^\/users\/me\/preferences$/, handler: keepPreferences },
  { method: 'GET',  pattern: /^\/notifications\/preferences$/,
    handler: () => ({ daily_log_reminder: true, fasting_alerts: true }) },

  // Daily nutrition log ──────────────────────────────────────────────────────
  // The store and screens consume `/log/daily` as `data.entries[]` plus
  // `data.total_calories|protein_g|carbs_g|fat_g` (snake_case from the API).
  // Returning the older `{ logs, totals }` shape silently zeros the totals
  // and renders empty meal sections — that's what bit the v1 captures.
  { method: 'GET',  pattern: /^\/log\/daily/,
    handler: () => {
      const entries = foodsOfTheDay();
      const totals = totalsFromLogs(entries);
      return {
        entries,
        total_calories: totals.calories,
        total_protein_g: totals.protein,
        total_carbs_g: totals.carbs,
        total_fat_g: totals.fat,
      };
    } },
  { method: 'GET',  pattern: /^\/log\/weekly/,
    handler: () => ({ days: weeklyFromLogs() }) },

  // Water ────────────────────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/nutrition\/water(\?|$)/,
    handler: () => ({ total_ml: DEMO_DAILY_TOTAL_ML }) },
  { method: 'GET',  pattern: /^\/nutrition\/water\/weekly/,
    handler: () => ({ days: [] }) },

  // Foods (search) ───────────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/foods\/search/,
    handler: (config) => ({ results: findFoods(config) }) },
  { method: 'POST', pattern: /^\/log\/food$/,               handler: keepFood },

  // Meal plan (today's day plan) ────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/me\/meal-plan\/today/,     handler: () => DEMO_MEAL_PLAN_TODAY },

  // Recipes ──────────────────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/recipes$/,                 handler: () => DEMO_RECIPES },
  { method: 'GET',  pattern: /^\/recipes\/saved$/,          handler: () => DEMO_RECIPES.slice(0, 2) },
  { method: 'GET',  pattern: new RegExp(`^/recipes/${DEMO_RECIPE_ID}$`), handler: () => DEMO_RECIPE },
  { method: 'GET',  pattern: /^\/recipes\/[^/]+$/,
    handler: (_c, m) => DEMO_RECIPES.find((r) => r.id === m[0].split('/').pop()) ?? DEMO_RECIPES[0] },

  // Weight ───────────────────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/weight\/history/,          handler: () => DEMO_WEIGHT_HISTORY },

  // Fasting ──────────────────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/fasting\/history/,         handler: () => DEMO_FASTING_HISTORY },

  // Habits ───────────────────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/habits$/,                  handler: () => DEMO_HABITS },
  // Two of the three are done by 5:00 pm: Hydrate (the water above is its eight glasses) and Walk after lunch.
  { method: 'GET',  pattern: /^\/habits\/logs/,
    handler: () => DEMO_HABITS.slice(0, 2).map((h) => ({
      id: `${h.id}-today`, habit_id: h.id, user_id: h.user_id, date: getTodayString(), completed: true, value: h.target_value,
    } satisfies ApiHabitLog)) },

  // Workouts ─────────────────────────────────────────────────────────────────
  // The saved-workout list (Home and the live workout's "previous" sets); other /workouts reads stay empty.
  { method: 'GET',  pattern: /^\/workouts$/,                handler: workoutsSaved },
  { method: 'POST', pattern: /^\/workouts$/,                handler: saveWorkout },
  { method: 'GET',  pattern: /^\/workouts/,                 handler: () => [] },
  { method: 'GET',  pattern: /^\/routines$/,                handler: () => [] },
  // The live workout's catalog read by id (exerciseByIdQuery, for body weight).
  // Only the demo workout's ids match; any other id stays a loud miss.
  { method: 'GET', pattern: new RegExp(`^/exercises/(${Object.keys(DEMO_EXERCISES).join('|')})$`),
    handler: (_c, m) => DEMO_EXERCISES[m[1] as keyof typeof DEMO_EXERCISES] },
  // No row has a clip, so the frame shows the page as it is without one.
  ...CLIP_READS.map((row): Route => ({ method: 'GET', pattern: new RegExp(`^/exercises/${encodeURIComponent(row.id)}$`), handler: () => row })),
  { method: 'GET', pattern: /^\/assignments\/me$/, handler: workoutsPlanned },
  { method: 'GET', pattern: /^\/scheduling\/my-coaches$/, handler: myCoaches },
  { method: 'GET', pattern: /^\/scheduling\/sessions$/, handler: callsOf },
  // Frame 09: the coach's open times, and what stands at the one that is chosen.
  { method: 'GET', pattern: /^\/scheduling\/coaches\/[^/]+\/open-slots$/, handler: openSlots },
  { method: 'GET', pattern: /^\/scheduling\/coach\/bookings\/dates$/, handler: bookingDates },
  { method: 'GET', pattern: /^\/assignments\/([^/]+)$/, handler: (_c, m) => workoutsPlanned().find((w) => w.id === m[1]) },
  { method: 'PATCH', pattern: /^\/assignments\/([^/]+)\/complete$/, handler: (config, m) => completeWorkout(config, m[1]) },
  // Home's rings layout (clientHomeRings): the Steps and Sleep tiles.
  { method: 'GET', pattern: /^\/v1\/wearables\/connections$/, handler: () => DEMO_WEARABLE_CONNECTIONS },
  { method: 'GET', pattern: /^\/v1\/wearables\/samples$/, handler: (config) => demoWearableSamples(config.params ?? {}) },
  { method: 'GET', pattern: /^\/me\/macros\/current$/, handler: () => ({ calories_kcal: 2200, protein_g: 165, carbs_g: 230, fats_g: 70 }) },
  { method: 'GET', pattern: /^\/v1\/clients\/me\/coach$/, handler: () => ({ id: DEMO_USER.coach_id, name: 'Sam Carter' }) },
  { method: 'GET', pattern: /^\/coach\/team\/members$/, handler: () => [{ id: DEMO_USER.coach_id, role: 'head_coach' }] },
  { method: 'GET', pattern: /^\/notifications\/unread-count$/, handler: () => ({ count: 0 }) },
  { method: 'GET', pattern: /^\/coach\/messages\/unread-count$/, handler: () => demoCoachDay().unread },
  { method: 'GET', pattern: /^\/me\/ai-consent\/coach$/, handler: () => ({ granted: true, state: 'granted', asked: true }) },
  { method: 'GET', pattern: /^\/me\/feature-flags$/, handler: () => ({ flags: { messaging_core_v2: true }, evaluated_at: new Date().toISOString() }) },
  { method: 'GET', pattern: /^\/community\/me$/, handler: () => ({
    feature_flag_state: 'enabled', workspace_id: null, membership: null,
    unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
    flags: { community_api: true, community_dm: false, community_realtime: false, community_push: false, community_telemetry: false },
  }) },
  { method: 'GET', pattern: /^\/insights\/holistic(\?|$)/, handler: () => ({
    version: 1, status: 'insufficient_data', generated_at: new Date().toISOString(),
    data_window: { window_days: 90, weeks_observed: 2 }, insights: [], notes: [],
  }) },
  { method: 'GET', pattern: /^\/users\/blocks$/, handler: () => ({ blocked: [] }) },
  { method: 'GET', pattern: /^\/v1\/checkout\/entitlement$/, handler: () => ({ active: true }) },
  { method: 'GET', pattern: /^\/v1\/checkout\/subscriptions$/, handler: () => ({ plans: [] }) },
  { method: 'GET', pattern: /^\/consent\/me$/, handler: () => ({ coach_id: DEMO_USER.coach_id }) },
  { method: 'GET', pattern: /^\/me\/onboarding$/, handler: () => ({ tutorial_completed: true }) },
  { method: 'POST', pattern: /^\/roman\/sessions$/, handler: () => DEMO_ROMAN_SESSION },
  { method: 'GET', pattern: /^\/roman\/sessions(\?|$)/, handler: () => ({ sessions: [], nextCursor: null }) },
  { method: 'GET', pattern: /^\/roman\/sessions\/demo-roman\/messages$/, handler: () => ({ messages: messagesWithRoman(), nextCursor: null }) },
  { method: 'GET', pattern: /^\/me\/ai-consent(\?|$)/, handler: () => ({
    granted: true, state: 'granted', version: 'client-ai-v4', granted_at: '2026-05-02T08:00:00Z',
    withdrawn_at: null, current_version: 'client-ai-v4', needs_reconsent: false, copy: null,
  }) },
  // `home` (this week's wins, today's rings) comes only with ?include=home, as on the server. active_today is clients who
  // checked in over the last 24 hours, not who logged today: the server counts the two apart, so they are not tied here.
  { method: 'GET', pattern: /^\/coach\/command-center\/overview$/, handler: (config) => {
    const { clients, atRisk, unread, home } = demoCoachDay();
    return {
      roster_size: clients.length, active_today: 9, check_in_rate_7day: 0.71, open_alerts: 0,
      at_risk_count: atRisk.total_at_risk, win_streak_count: 6, unread_messages: unread.total, pending_actions: 0,
      ...(config.params?.include === 'home' ? { home } : {}),
    };
  } },
  // BRIEF-TRY 3 (throwaway): what the server writes about the same 14 clients, 9 of them checked in and Riley's message waiting.
  { method: 'GET', pattern: /^\/coach\/brief\/today$/, handler: () => {
    const { clients } = demoCoachDay();
    const today = getTodayString();
    const away = clients.filter((c) => c.activity.last_active_on !== today);
    const eight = new Date(); eight.setHours(8, 4, 0, 0);
    const at = new Date(Math.min(Date.now(), eight.getTime())).toISOString();
    const checked = clients.length - away.length;
    return {
      id: 'demo-brief', coach_id: DEMO_USER.coach_id, brief_date: today, status: 'generated', brief_mode: 'solo_coach', generated_at: at, created_at: at,
      summary: { date: today, brief_mode: 'solo_coach', generated_by: 'fallback',
        narrative: `Good morning, Sam. ${checked} of ${clients.length} clients have checked in today. Waiting below: 1 client message waiting for a reply.`,
        action_items: [
          { type: 'message_unread', client_id: clients[0].id, client_name: clients[0].name, detail: "Sounds good. Traveling Thursday \u2014 I'll pre-log lunch.", priority: 1 },
          ...away.map((c) => ({ type: 'checkin_missing', client_id: c.id, client_name: c.name, detail: 'Has not checked in today', priority: 3 })),
        ],
        brief_context: { brief_mode: 'solo_coach', date: today, checked_in_today: checked, missed_checkin: away.length, unread_messages: 1,
          checkins_to_review: 0, joined_last_24h: 0, roster_size: clients.length } },
    };
  } },
  { method: 'GET', pattern: /^\/coach\/command-center\/at-risk$/, handler: () => demoCoachDay().atRisk },
  // Coach Home v11 (coachHomeV11 with coachTabsV2): as calm as the overview above (no alerts, nothing
  // waiting for approval, no plan ended this week, no new notification), and a fifth of the AI budget used.
  { method: 'GET', pattern: /^\/coach\/command-center\/action-queue$/, handler: () => ({ items: [], total_pending: 0 }) },
  { method: 'GET', pattern: /^\/ai\/gateway\/drafts$/, handler: () => ({ items: [], next_cursor: null }) },
  { method: 'GET', pattern: /^\/v1\/coach\/churned-clients$/, handler: () => ({ items: [], total: 0, time_zone: null, next_cursor: null }) },
  { method: 'GET', pattern: /^\/notifications$/, handler: () => ({ items: [], nextCursor: null }) },
  { method: 'GET', pattern: /^\/coach\/ai\/budget$/, handler: () => ({
    period_start: '2026-05-01T00:00:00Z', period_end: '2026-06-01T00:00:00Z',
    base_displayed_cents: 12500, pack_displayed_cents: 0, total_displayed_cents: 12500,
    used_displayed_cents: 2500, remaining_displayed_cents: 10000, pct_used: 20,
    base_actual_cents: 4000, value_multiplier: '3.125', actual_used_cents: 800,
    pack_options_cents: [1000, 2500, 9900], custom_pack_bounds_cents: { min: 500, max: 50000 },
  } satisfies CoachAIBudgetResponse) },
  { method: 'GET', pattern: /^\/coach\/connect\/payouts/, handler: () => ({ payouts: [] }) },
  { method: 'GET', pattern: /^\/coach\/command-center\/ltv-metrics$/, handler: () => ({
    active_client_count: 14, churn_rate_pct: 0, mrr_30d_ago_cents: 260000,
    mrr_cents: 300000, mrr_label: '$3,000', mrr_trend: 'up',
    revenue_per_client_month_cents: 21429, revenue_per_client_month_label: '$214',
    avg_client_lifespan_months: 6, lifespan_is_estimate: true,
    estimated_ltv_cents: 128574, estimated_ltv_label: '$1,286',
    net_revenue_retention_pct: 100, nrr_is_stub: true,
    projected_annual_revenue_cents: 3600000, projected_annual_revenue_label: '$36,000',
    zero_churn_streak_months: 0, all_time_peak_rpcm_cents: 0, all_time_peak_rpcm_label: '',
    is_new_rpcm_record: false, ltv_cac_ratio: null,
    next_milestone: { clients_needed: 0, mrr_target_cents: 300000, mrr_target_label: '$3,000' },
    currency: 'usd', computed_at: new Date().toISOString(),
  } satisfies LtvMetrics) },
  { method: 'GET', pattern: /^\/coach\/connect\/status$/, handler: () => ({
    state: 'active', account_id: 'demo-connect', charges_enabled: true, payouts_enabled: true, details_submitted: true,
  }) },
  { method: 'GET', pattern: /^\/v1\/coach\/packages$/, handler: () => [{ id: 'demo-package', title: 'Upper body', is_active: true, published_at: '2026-05-01T09:00:00Z' }] },
  { method: 'GET', pattern: /^\/coach\/clients$/, handler: () => demoCoachDay().clients },
  // The Clients tab mounts with the app and asks whether its Broadcasts button shows (BroadcastsEntry).
  { method: 'GET', pattern: /^\/coach\/broadcasts$/, handler: () => ({ items: [], next_cursor: null }) },
  { method: 'GET', pattern: /^\/coach\/invite-codes$/, handler: () => [] },
  // The Clients tab opens with the app and asks whether the coach may share yet (INVITE-STRIPE-STOP-M): the demo coach may.
  { method: 'GET', pattern: /^\/coaches\/me\/invite-link$/, handler: () => ({ code: 'TGP-SAMC472', url: 'https://app.trygrowthproject.com/join/TGP-SAMC472', share_needs_get_paid: false }) },
  { method: 'GET', pattern: /^\/v1\/coach\/money\/charges$/, handler: () => ({ charges: [{ id: 'demo-charge' }] }) },
  { method: 'GET', pattern: /^\/v1\/coach\/money\/summary$/, handler: (config) => ({
    currency: 'usd', currencies: ['usd'], window: { from: config.params.from, to: config.params.to },
    totals: { gross_cents: 300000, processing_cents: 9000, platform_fee_cents: 6000,
      head_coach_split_cents: 0, refunded_cents: 0, head_coach_income_cents: 0,
      net_cents: 285000, charge_count: 14, processing_paid_by: 'coach' },
    recurring: { mrr_cents: 300000, paying_clients: 14, churned_30d: 0, new_clients_30d: 2 },
    attention_count: 0, generated_at: new Date().toISOString(),
  }) },

  // Messages / nudges / community ────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/messages(\?|$)/,           handler: messagesOfTheThread },
  { method: 'POST', pattern: /^\/messages$/,                handler: (config) => sendMessage(config) },
  { method: 'GET',  pattern: /^\/messages\/unread-count$/,  handler: () => ({ count: 0 }) },
  // Messaging v2 (server messaging_core_v2): the client's coach thread in the inbox, its pins, its review marker.
  { method: 'GET',  pattern: /^\/messages\/inbox$/,         handler: () => DEMO_MESSAGES_INBOX },
  { method: 'GET',  pattern: /^\/messages\/pins$/,          handler: () => DEMO_MESSAGES_PINS },
  { method: 'GET',  pattern: /^\/messages\/coach-review$/,  handler: () => ({ coachReviewedAt: null }) },
  { method: 'GET',  pattern: /^\/nudges(\?|$)/,             handler: () => [] },
  { method: 'GET',  pattern: /^\/nudges\/unread-count$/,    handler: () => ({ count: 0 }) },
  { method: 'GET',  pattern: /^\/community\/feed$/,         handler: () => DEMO_COMMUNITY_FEED },

  // Lessons ──────────────────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/lessons$/,                 handler: () => [] },
  { method: 'GET',  pattern: /^\/lessons\/recommended$/,    handler: () => [] },

  // No restaurant menus in the store pictures: the Food day and its search stay as they are.
  { method: 'GET',  pattern: /^\/foods\/chains$/,           handler: () => ({ chains: [] }) },
  { method: 'GET',  pattern: /^\/me\/foods\/built$/,        handler: () => ({ usuals: [] }) },

  // Lists / prep guide ───────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/lists\/(grocery|shopping)$/, handler: () => ({ items: [] }) },
  { method: 'GET',  pattern: /^\/me\/shopping-list(\?|$)/,  handler: shoppingList },
  { method: 'GET',  pattern: /^\/prep-guide/,               handler: () => ({ items: [] }) },

  // Check-ins ────────────────────────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/check-ins(\?|$)/,          handler: () => [] },

  // Founding number / membership ─────────────────────────────────────────────
  { method: 'GET',  pattern: /^\/users\/me\/founding-number$/,
    handler: () => ({ rank: 47, total: 500, isFoundingMember: true }) },
  { method: 'GET',  pattern: /^\/users\/me\/training-today$/,
    handler: () => ({ trainedTodayCount: 184, totalMembers: 412 }) },
  { method: 'GET',  pattern: /^\/users\/me\/account\/status$/,
    handler: () => ({ status: 'active' }) },

  // Catch-all writes — accept and echo so Log/Plan flows do not blow up if
  // the user taps something during capture. We still prefer to capture before
  // any interaction, but this keeps the harness robust.
  { method: 'POST',   pattern: /.*/, handler: (config) => echo(config) },
  { method: 'PUT',    pattern: /.*/, handler: (config) => echo(config) },
  { method: 'DELETE', pattern: /.*/, handler: () => ({ ok: true }) },
];

function totalsFromLogs(
  logs: ReturnType<typeof foodsOfTheDay>,
): { calories: number; protein: number; carbs: number; fat: number } {
  return logs.reduce(
    (acc, l) => ({
      calories: acc.calories + (l.food_item?.calories ?? 0) * l.quantity_multiplier,
      protein: acc.protein + (l.food_item?.protein_g ?? 0) * l.quantity_multiplier,
      carbs: acc.carbs + (l.food_item?.carbs_g ?? 0) * l.quantity_multiplier,
      fat: acc.fat + (l.food_item?.fat_g ?? 0) * l.quantity_multiplier,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

function weeklyFromLogs(): unknown[] {
  // Lightweight stub — the screen tolerates an empty week. Backfill if/when a
  // weekly screen joins the screenshot set.
  return [];
}

function echo(config: InternalAxiosRequestConfig): unknown {
  return { ok: true, echoed: config.data ?? null };
}

function makeResponse(
  config: InternalAxiosRequestConfig,
  body: unknown,
  status = 200,
): AxiosResponse {
  return {
    data: body,
    status,
    statusText: 'OK',
    headers: {},
    config,
    request: {},
  } as AxiosResponse;
}

function urlForMatch(config: AxiosRequestConfig): string {
  // axios stores the path in `url` and the base in `baseURL`. Match against
  // path-only so fixture patterns are stable across env URLs.
  const raw = String(config.url ?? '');
  // Strip any baseURL prefix that may have been concatenated.
  const stripped = raw.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
  return stripped.startsWith('/') ? stripped : `/${stripped}`;
}

const mockAdapter: AxiosAdapter = (config) => {
  const method = String(config.method ?? 'GET').toUpperCase();
  const path = urlForMatch(config);
  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const m = path.match(route.pattern);
    if (!m) continue;
    const body = route.handler(config as InternalAxiosRequestConfig, m);
    if (body === undefined) break; // nobody has that id
    return Promise.resolve(makeResponse(config as InternalAxiosRequestConfig, body));
  }
  // Loud miss — surface the path so a missing fixture is easy to spot.
  // eslint-disable-next-line no-console
  console.warn(`[screenshot mock] no route for ${method} ${path}`);
  return Promise.resolve(
    makeResponse(config as InternalAxiosRequestConfig, { error: 'no fixture' }, 404),
  );
};

let installed = false;

export function installAxiosMockAdapter(): void {
  if (!isScreenshotMode()) return;
  if (installed) return;
  installed = true;
  // The exported `api` instance is the same instance every endpoint helper
  // wraps, so swapping the adapter once flips the entire surface to fixtures.
  (api.defaults as { adapter?: AxiosAdapter }).adapter = mockAdapter;
  answerRoman();
}
