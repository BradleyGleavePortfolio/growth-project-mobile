// Coach Command Center API — typed wrappers for the 5 backend endpoints.
//
// Status: MOCKED until the Phase 8 backend PR is merged and deployed.
// When live backend ships, set __USING_MOCK_DATA = false and replace the
// mock implementations with real api.get / api.post calls.
//
// Endpoint surface consumed:
//   GET  /coach/command-center/overview        — KPI tiles + roster summary
//   GET  /coach/command-center/at-risk         — clients with PTM risk_score >= 0.3
//   GET  /coach/command-center/win-streaks     — clients with active streaks
//   GET  /coach/command-center/inbox           — coach-specific message threads
//   GET  /coach/command-center/action-queue    — alerts requiring coach action
//   POST /coach/command-center/action-queue/:alertId/dismiss — dismiss an alert

import api from './api';
import { splitRomanQuote } from '../components/roman/romanQuoteSplit';
// `LtvMetrics` is currently defined alongside the dashboard component; the
// `import type` ensures no runtime cycle.
import type { LtvMetrics } from '../components/command-center/CoachLtvDashboard';

// ─── Flag ─────────────────────────────────────────────────────────────────────
// Driven by EXPO_PUBLIC_USE_MOCK_COMMAND_CENTER. Defaults OFF (false) — only
// dev/preview builds that opt in via env get the bundled mock fixtures.
// Production builds set this to "false" in eas.json so a release binary can
// never accidentally ship with the demo roster.
export const __USING_MOCK_DATA: boolean = false;

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CommandCenterOverview {
  roster_size: number;
  active_today: number;
  check_in_rate_7day: number;   // 0–1 fraction e.g. 0.72 means 72%
  open_alerts: number;
  at_risk_count: number;        // bucket red + amber combined
  win_streak_count: number;     // clients with streak >= 3
  unread_messages: number;
  pending_actions: number;
}

export type RiskBucket = 'red' | 'amber' | 'green';

export interface AtRiskEntry {
  user_id: string;
  display_name: string;
  bucket: RiskBucket;
  // raw score is null for coach-scoped endpoint; use bucket for display
  risk_score: number | null;
  last_active_at: string | null;
  top_factor: string;   // plain-English signal label
  days_since_checkin: number;
}

export interface AtRiskResponse {
  items: AtRiskEntry[];
  total_at_risk: number;
}

export interface WinStreakEntry {
  user_id: string;
  display_name: string;
  streak_days: number;
  streak_type: string;  // 'check_in' | 'workout' | 'weight_log'
  streak_started_at: string;
}

export interface WinStreaksResponse {
  items: WinStreakEntry[];
  total_active_streaks: number;
}

export interface InboxThread {
  thread_id: string;
  client_id: string;
  client_name: string;
  last_message_preview: string;   // max 120 chars, no raw PII
  last_message_at: string;
  unread_count: number;
  is_coach_turn: boolean;         // true = coach has not yet replied
}

export interface InboxResponse {
  threads: InboxThread[];
  total_unread: number;
}

export interface ActionQueueItem {
  alert_id: string;
  client_id: string;
  client_name: string;
  alert_type:
    | 'missed_checkins'
    | 'weight_not_logged'
    | 'no_message_exchange'
    | 'high_churn_risk'
    | 'build_week_gate'
    | 'bloodwork_review'
    | 'roman_urgent_reply'
    | 'roman_eating_disorder_reply'
    | 'roman_crisis_reply'
    | 'community_photo_safety'
    | 'community_text_safety';
  message: string;          // plain English, generated server-side
  created_at: string;
  dismissed_at: string | null;
  /**
   * Roman safety alerts only (backend B-R1F): the client's message behind the
   * alert, in full, and when they sent it. Null once the client deleted it.
   */
  quote?: string | null;
  sent_at?: string | null;
  /** A community safety alert from a space: that space. Absent for the Hall and a win, and from an older server. */
  space_id?: string;
}

export type SafetyAlertType = 'roman_urgent_reply' | 'roman_eating_disorder_reply' | 'roman_crisis_reply';

const SAFETY_ALERT_TYPES: readonly string[] = ['roman_urgent_reply', 'roman_eating_disorder_reply', 'roman_crisis_reply'];

/** A Roman safety alert: it has its own alert page and may carry a quote. What is pinned: isPinnedAlert. */
export function isSafetyAlert(
  item: ActionQueueItem,
): item is ActionQueueItem & { alert_type: SafetyAlertType } {
  return SAFETY_ALERT_TYPES.includes(item.alert_type);
}

/** A safety alert from the community (a stopped photo, a text): no Roman page, no quote; openCommunityAlert opens it. */
export const isCommunityAlert = (item: ActionQueueItem): boolean =>
  item.alert_type === 'community_photo_safety' || item.alert_type === 'community_text_safety';

/** Every safety alert, Roman's and the community's: pinned first and drawn in safety gold. */
export const isPinnedAlert = (item: ActionQueueItem): boolean => isSafetyAlert(item) || isCommunityAlert(item);

/**
 * Owner #ROMAN-CRISIS-ALERT: a crisis alert never shows the client's words.
 * LO-950R3 C2: a turn sent as a reply carries Roman's words as its first line; the coach reads only the client's.
 */
export function safetyQuote(alertType: string, quote: string | null | undefined): string | null {
  if (alertType === 'roman_crisis_reply' || quote == null) return null;
  return splitRomanQuote(quote)?.body ?? quote;
}

export interface ActionQueueResponse {
  items: ActionQueueItem[];
  total_pending: number;
}

// ─── Mock data ────────────────────────────────────────────────────────────────
// Replaced by live API calls once backend ships.

const MOCK_OVERVIEW: CommandCenterOverview = {
  roster_size: 14,
  active_today: 9,
  check_in_rate_7day: 0.71,
  open_alerts: 3,
  at_risk_count: 4,
  win_streak_count: 6,
  unread_messages: 2,
  pending_actions: 3,
};

const MOCK_AT_RISK: AtRiskResponse = {
  items: [
    {
      user_id: 'mock-user-1',
      display_name: 'James R.',
      bucket: 'red',
      risk_score: null,
      last_active_at: new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString(),
      top_factor: 'No app activity in 8 days',
      days_since_checkin: 8,
    },
    {
      user_id: 'mock-user-2',
      display_name: 'Sarah K.',
      bucket: 'red',
      risk_score: null,
      last_active_at: new Date(Date.now() - 6 * 24 * 3600 * 1000).toISOString(),
      top_factor: '6 consecutive missed check-ins',
      days_since_checkin: 6,
    },
    {
      user_id: 'mock-user-3',
      display_name: 'Marcus D.',
      bucket: 'amber',
      risk_score: null,
      last_active_at: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
      top_factor: 'Check-in consistency dropped 55%',
      days_since_checkin: 3,
    },
    {
      user_id: 'mock-user-4',
      display_name: 'Lucy M.',
      bucket: 'amber',
      risk_score: null,
      last_active_at: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
      top_factor: 'Weight not logged in 15 days',
      days_since_checkin: 2,
    },
  ],
  total_at_risk: 4,
};

const MOCK_WIN_STREAKS: WinStreaksResponse = {
  items: [
    {
      user_id: 'mock-user-5',
      display_name: 'Hannah T.',
      streak_days: 21,
      streak_type: 'check_in',
      streak_started_at: new Date(Date.now() - 21 * 24 * 3600 * 1000).toISOString(),
    },
    {
      user_id: 'mock-user-6',
      display_name: 'Dan W.',
      streak_days: 14,
      streak_type: 'check_in',
      streak_started_at: new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString(),
    },
    {
      user_id: 'mock-user-7',
      display_name: 'Priya N.',
      streak_days: 12,
      streak_type: 'workout',
      streak_started_at: new Date(Date.now() - 12 * 24 * 3600 * 1000).toISOString(),
    },
    {
      user_id: 'mock-user-8',
      display_name: 'Ben A.',
      streak_days: 9,
      streak_type: 'weight_log',
      streak_started_at: new Date(Date.now() - 9 * 24 * 3600 * 1000).toISOString(),
    },
    {
      user_id: 'mock-user-9',
      display_name: 'Claire F.',
      streak_days: 7,
      streak_type: 'check_in',
      streak_started_at: new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
    },
    {
      user_id: 'mock-user-10',
      display_name: 'Tom B.',
      streak_days: 5,
      streak_type: 'check_in',
      streak_started_at: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString(),
    },
  ],
  total_active_streaks: 6,
};

const MOCK_INBOX: InboxResponse = {
  threads: [
    {
      thread_id: 'thread-1',
      client_id: 'mock-user-5',
      client_name: 'Hannah T.',
      last_message_preview: 'Just finished my third week — feeling much stronger on the squats.',
      last_message_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      unread_count: 1,
      is_coach_turn: true,
    },
    {
      thread_id: 'thread-2',
      client_id: 'mock-user-6',
      client_name: 'Dan W.',
      last_message_preview: 'Quick question about the macros for rest days.',
      last_message_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
      unread_count: 1,
      is_coach_turn: true,
    },
    {
      thread_id: 'thread-3',
      client_id: 'mock-user-7',
      client_name: 'Priya N.',
      last_message_preview: 'Thanks for the feedback on the workout plan.',
      last_message_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
      unread_count: 0,
      is_coach_turn: false,
    },
  ],
  total_unread: 2,
};

const MOCK_ACTION_QUEUE: ActionQueueResponse = {
  items: [
    {
      alert_id: 'alert-1',
      client_id: 'mock-user-1',
      client_name: 'James R.',
      alert_type: 'missed_checkins',
      message: 'James R. has missed 8 consecutive check-ins. Last active 8 days ago.',
      created_at: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
      dismissed_at: null,
    },
    {
      alert_id: 'alert-2',
      client_id: 'mock-user-2',
      client_name: 'Sarah K.',
      alert_type: 'high_churn_risk',
      message: 'Sarah K. is showing high disengagement signals. 6 missed check-ins and no weight log in 18 days.',
      created_at: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
      dismissed_at: null,
    },
    {
      alert_id: 'alert-3',
      client_id: 'mock-user-3',
      client_name: 'Marcus D.',
      alert_type: 'no_message_exchange',
      message: 'Marcus D. has had no message exchange with you in 11 days.',
      created_at: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
      dismissed_at: null,
    },
  ],
  total_pending: 3,
};

// ─── API wrappers ─────────────────────────────────────────────────────────────

const BASE = '/coach/command-center';

function mockDelay<T>(value: T): Promise<{ data: T }> {
  return new Promise((resolve) =>
    setTimeout(() => resolve({ data: value }), 400),
  );
}

// AUDIT-13-125: the five reads below used to swallow every failure and
// return zeros, so a failed load showed "0 clients", a red 0% and "No
// at-risk clients". Errors now reach the screens, which show their
// specific message and a Retry button.
export const commandCenterApi = {
  /**
   * GET /coach/command-center/overview
   * Returns KPI tiles for the coach's current roster.
   */
  getOverview: async (): Promise<{ data: CommandCenterOverview }> => {
    if (__USING_MOCK_DATA) return mockDelay(MOCK_OVERVIEW);
    return api.get<CommandCenterOverview>(`${BASE}/overview`);
  },

  /**
   * GET /coach/command-center/at-risk
   * Returns clients with PTM bucket amber or red, sorted by severity.
   */
  getAtRisk: async (): Promise<{ data: AtRiskResponse }> => {
    if (__USING_MOCK_DATA) return mockDelay(MOCK_AT_RISK);
    return api.get<AtRiskResponse>(`${BASE}/at-risk`);
  },

  /**
   * GET /coach/command-center/win-streaks
   * Returns clients with active streaks >= 3 days, sorted by streak_days desc.
   */
  getWinStreaks: async (): Promise<{ data: WinStreaksResponse }> => {
    if (__USING_MOCK_DATA) return mockDelay(MOCK_WIN_STREAKS);
    return api.get<WinStreaksResponse>(`${BASE}/win-streaks`);
  },

  /**
   * GET /coach/command-center/inbox
   * Returns coach-specific message threads, sorted by last_message_at desc.
   * This is the coach-scoped inbox (/coach/command-center/inbox).
   * Different from the global notification center (Phase 9 mobile).
   */
  getInbox: async (): Promise<{ data: InboxResponse }> => {
    if (__USING_MOCK_DATA) return mockDelay(MOCK_INBOX);
    return api.get<InboxResponse>(`${BASE}/inbox`);
  },

  /**
   * GET /coach/command-center/action-queue
   * Returns pending coach alerts requiring action, sorted by created_at desc.
   * `page`: the server's existing paging (`limit` up to 100, default 50; `before` = the last row's created_at).
   */
  getActionQueue: async (page?: { limit?: number; before?: string }): Promise<{ data: ActionQueueResponse }> => {
    if (__USING_MOCK_DATA) return mockDelay(MOCK_ACTION_QUEUE);
    return page ? api.get<ActionQueueResponse>(`${BASE}/action-queue`, { params: page }) : api.get<ActionQueueResponse>(`${BASE}/action-queue`);
  },

  /**
   * GET /coach/command-center/action-queue/:alertId
   * Owner 57d: one Roman safety alert, as its queue row, for the client's
   * current coach only (404 otherwise). Errors propagate: the caller falls
   * back to the action queue.
   */
  getSafetyAlert: async (alertId: string): Promise<{ data: ActionQueueItem }> =>
    api.get<ActionQueueItem>(`${BASE}/action-queue/${encodeURIComponent(alertId)}`),

  /**
   * GET /coach/command-center/ltv-metrics
   * Returns MRR / LTV / RPCM / churn / streak metrics for the coach roster.
   * Surfaced by CoachLtvDashboard. Errors are re-thrown so the dashboard
   * can render its built-in retry CTA — we do NOT swallow with zeros here,
   * since fabricated revenue numbers would be misleading.
   */
  getLtvMetrics: async (): Promise<{ data: LtvMetrics }> => {
    return api.get<LtvMetrics>(`${BASE}/ltv-metrics`);
  },

  /**
   * POST /coach/command-center/action-queue/:alertId/dismiss
   * Marks an alert as dismissed. Dismissed alerts are hidden from the queue.
   *
   * R18: do NOT swallow errors and fabricate { ok: true } — the caller
   * relies on the catch path to roll its optimistic update back. Letting the
   * error propagate is the only way the UI can stay consistent with the
   * server's actual state.
   */
  dismissAlert: async (alertId: string): Promise<{ data: { ok: true } }> => {
    if (__USING_MOCK_DATA) return mockDelay({ ok: true as const });
    return api.post<{ ok: true }>(
      `${BASE}/action-queue/${encodeURIComponent(alertId)}/dismiss`,
      {},
    );
  },
};
