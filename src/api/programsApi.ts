/**
 * S-MWB — coach Programs library client (backend `/v1/coach/programs`,
 * FEATURE_MWB_TEMPLATES). A "program" is a master week-by-day plan the coach
 * builds once; each filled day is an ordinary workout plan the existing
 * CoachWorkoutBuilder edits (autosave when EXPO_PUBLIC_FF_MWB_AUTOSAVE is on).
 *
 * Every number shown in the Programs screens comes from these routes: filled
 * days, assigned count and package count are computed server-side.
 */
import api, { coachApi } from "../services/api";
import { generateIdempotencyKey } from "../utils/idempotency";
import { foodLimitsOf, type FoodLimits } from "../utils/coach/foodLimits";

export type WorkoutType = "strength" | "cardio" | "mobility";
export type ProgramStatusFilter = "active" | "archived";

export const PROGRAM_MAX_WEEKS = 52;
export const PROGRAM_DAY_SLOTS = 7;
export const BULK_ASSIGN_CHUNK = 50;

export interface ProgramSummary {
  id: string;
  name: string;
  description: string | null;
  goal_tag: string | null;
  weeks: number;
  days_per_week: number;
  filled_days: number;
  assigned_count: number;
  package_count: number;
  is_regime: boolean;
  regime_display_name: string | null;
  version: number;
  can_edit: boolean;
  updated_at: string;
  archived_at: string | null;
}

export interface ProgramDay {
  week_index: number;
  day_index: number;
  plan_id: string;
  name: string;
  type: WorkoutType;
  duration_estimate_minutes: number | null;
  exercise_count: number;
  updated_at: string;
}

export interface ProgramPackageRef {
  content_id: string;
  package_id: string;
  package_name: string;
  cadence_kind: string;
}

export interface ProgramDetail extends ProgramSummary {
  days: ProgramDay[];
  packages: ProgramPackageRef[];
}

export interface ProgramListPage {
  items: ProgramSummary[];
  next_cursor: string | null;
  goal_tags: string[];
}

export interface SavedWorkout {
  id: string;
  name: string;
  type: WorkoutType;
  duration_estimate_minutes: number | null;
  exercise_count: number;
  updated_at: string;
}

export interface ProgramRevision {
  revision_index: number;
  cause: string;
  author_kind: string;
  created_at: string;
  name: string | null;
  weeks: number | null;
  days_per_week: number | null;
  day_count: number | null;
}

export interface ProgramAssigneePage {
  items: ProgramAssignee[];
  next_cursor: string | null;
}

export interface ProgramAssignee {
  client_id: string;
  client_name: string;
  copy_program_id: string;
  start_date: string;
  end_date: string;
  workouts: number;
  completed: number;
}

export type BulkAssignStatus = "assigned" | "already_assigned" | "failed";

export interface BulkAssignResult {
  client_id: string;
  status: BulkAssignStatus;
  replayed?: boolean;
  program_id?: string;
  workouts?: number;
  first_scheduled_for?: string;
  last_scheduled_for?: string;
  code?: string;
  message?: string;
}

export interface BulkAssignResponse {
  program_id: string;
  start_date: string;
  results: BulkAssignResult[];
  summary: {
    total: number;
    assigned: number;
    already_assigned: number;
    failed: number;
  };
}

export interface ProgramInput {
  name: string;
  description?: string | null;
  goal_tag?: string | null;
  weeks: number;
  days_per_week: number;
}

export type SetDayInput =
  | { source: "blank"; name?: string; type?: WorkoutType }
  | { source: "saved_workout"; plan_id: string; name?: string }
  | {
      source: "copy_day";
      from_week_index: number;
      from_day_index: number;
      name?: string;
    };

/** COPY-WEEK-M: into which weeks, counted from 0, and what becomes of a workout that stands there already. */
export interface CopyWeekInput {
  into: number[];
  if_filled: "replace" | "keep";
}
/** `version`: the program's version after the copy, which undo asks for. `kept`: filled days that were left as they are. */
export interface CopyWeekAnswer {
  program: ProgramDetail;
  copy: { version: number; weeks: number; copied: number; replaced: number; kept: number };
}

export interface AssignableClient {
  id: string;
  name: string;
  email: string;
  /** What the client cannot or will not eat; without it nothing was read (utils/coach/foodLimits). */
  limits?: FoodLimits;
}

/**
 * COACH-REMOVES-ANY-M: what is on one client's plan and not finished, whoever made it. Days are plain dates in the
 * client's own time zone. `from`: "you", "team", "former_coach" or "sign_up". `done` is null when it is not shown.
 */
export interface PlannedProgram {
  id: string; name: string; from: string;
  first_on: string; last_on: string;
  workouts: number; done: number | null; left: number; missed: number;
}
export interface PlannedWorkout { id: string; name: string; from: string; planned_on: string }
/** At most 200 single workouts, as many as one removal takes; the total counts them all. */
export interface PlannedWorkouts {
  programs: PlannedProgram[]; single_workouts: PlannedWorkout[];
  single_workouts_total: number; programs_on_same_days: number;
}
export type PlannedTarget = { program_id: string } | { workout_ids: string[] };
/** `kept`: finished ones, which stay. */
export interface TakenOff { removed: number; kept: number }

const BASE = "/v1/coach/programs";
const enc = encodeURIComponent;
const planOf = (clientId: string) => `/coach/clients/${enc(clientId)}/planned-workouts`;

function idem(key?: string) {
  return { headers: { "Idempotency-Key": key ?? generateIdempotencyKey() } };
}

export const programsApi = {
  list: async (params: {
    q?: string;
    goal_tag?: string;
    status?: ProgramStatusFilter;
    cursor?: string;
  }): Promise<ProgramListPage> => {
    const query: Record<string, string> = {};
    if (params.q && params.q.trim() !== "") query.q = params.q.trim();
    if (params.goal_tag) query.goal_tag = params.goal_tag;
    if (params.status) query.status = params.status;
    if (params.cursor) query.cursor = params.cursor;
    const res = await api.get<ProgramListPage>(BASE, { params: query });
    return res.data;
  },

  get: async (id: string): Promise<ProgramDetail> =>
    (await api.get<ProgramDetail>(`${BASE}/${enc(id)}`)).data,

  create: async (input: ProgramInput, key?: string): Promise<ProgramDetail> =>
    (await api.post<ProgramDetail>(BASE, input, idem(key))).data,

  update: async (
    id: string,
    input: Partial<ProgramInput> & { expected_version: number },
    key?: string,
  ): Promise<ProgramDetail> =>
    (await api.patch<ProgramDetail>(`${BASE}/${enc(id)}`, input, idem(key)))
      .data,

  setDay: async (
    id: string,
    week: number,
    day: number,
    input: SetDayInput,
    key?: string,
  ): Promise<ProgramDetail> =>
    (
      await api.put<ProgramDetail>(
        `${BASE}/${enc(id)}/days/${week}/${day}`,
        input,
        idem(key),
      )
    ).data,

  clearDay: async (
    id: string,
    week: number,
    day: number,
    key?: string,
  ): Promise<ProgramDetail> =>
    (
      await api.delete<ProgramDetail>(
        `${BASE}/${enc(id)}/days/${week}/${day}`,
        idem(key),
      )
    ).data,

  /** The same key answers a second press with the first copy; nothing is copied twice. */
  copyWeek: async (id: string, week: number, input: CopyWeekInput, key: string): Promise<CopyWeekAnswer> =>
    (await api.post<CopyWeekAnswer>(`${BASE}/${enc(id)}/weeks/${week}/copy`, input, idem(key))).data,

  /** Only while the program is as the copy left it; else 409 copy_undo_gone. */
  undoWeekCopy: async (id: string, version: number): Promise<ProgramDetail> =>
    (await api.post<{ program: ProgramDetail }>(`${BASE}/${enc(id)}/weeks/copy/undo`, { version })).data.program,

  duplicate: async (
    id: string,
    name: string | undefined,
    key?: string,
  ): Promise<ProgramDetail> =>
    (
      await api.post<ProgramDetail>(
        `${BASE}/${enc(id)}/duplicate`,
        name ? { name } : {},
        idem(key),
      )
    ).data,

  archive: async (id: string, key?: string): Promise<ProgramDetail> =>
    (await api.post<ProgramDetail>(`${BASE}/${enc(id)}/archive`, {}, idem(key)))
      .data,

  restore: async (id: string, key?: string): Promise<ProgramDetail> =>
    (await api.post<ProgramDetail>(`${BASE}/${enc(id)}/restore`, {}, idem(key)))
      .data,

  revisions: async (id: string): Promise<{ items: ProgramRevision[] }> =>
    (
      await api.get<{ items: ProgramRevision[] }>(
        `${BASE}/${enc(id)}/revisions`,
      )
    ).data,

  /** One page of clients on a program (newest copy first, 50 per page). */
  assignees: async (
    id: string,
    cursor?: string,
  ): Promise<ProgramAssigneePage> => {
    const res = await api.get<{
      items: ProgramAssignee[];
      next_cursor?: string | null;
    }>(`${BASE}/${enc(id)}/assignees`, {
      params: cursor ? { cursor } : undefined,
    });
    return { items: res.data.items, next_cursor: res.data.next_cursor ?? null };
  },

  unassign: async (
    id: string,
    clientId: string,
    key?: string,
  ): Promise<{ removed_workouts: number; kept_workouts: number }> =>
    (
      await api.delete<{ removed_workouts: number; kept_workouts: number }>(
        `${BASE}/${enc(id)}/assignees/${enc(clientId)}`,
        idem(key),
      )
    ).data,

  plannedWorkouts: async (clientId: string): Promise<PlannedWorkouts> =>
    (await api.get<PlannedWorkouts>(planOf(clientId))).data,

  /** The same key AND the same body, its list in the same order, answer the first numbers again. */
  removePlanned: async (clientId: string, target: PlannedTarget, key: string): Promise<TakenOff> =>
    (await api.post<TakenOff>(`${planOf(clientId)}/remove`, target, idem(key))).data,

  /**
   * One request (at most BULK_ASSIGN_CHUNK clients). The key MUST be reused
   * when retrying the same clients so the server never assigns twice.
   */
  assign: async (
    id: string,
    body: { client_ids: string[]; start_date: string; allow_repeat?: boolean },
    key: string,
  ): Promise<BulkAssignResponse> =>
    (
      await api.post<BulkAssignResponse>(
        `${BASE}/${enc(id)}/assign`,
        body,
        idem(key),
      )
    ).data,

  savedWorkouts: async (
    params: { q?: string; cursor?: string } = {},
  ): Promise<{
    items: SavedWorkout[];
    next_cursor: string | null;
  }> => {
    const query: Record<string, string> = {};
    if (params.q && params.q.trim() !== "") query.q = params.q.trim();
    if (params.cursor) query.cursor = params.cursor;
    return (
      await api.get<{ items: SavedWorkout[]; next_cursor: string | null }>(
        `${BASE}/saved-workouts`,
        {
          params: query,
        },
      )
    ).data;
  },

  /** FEATURE_NAMED_REGIMES: flip a program into a named regime. */
  promoteToRegime: async (
    id: string,
    displayName: string | undefined,
  ): Promise<unknown> =>
    (
      await api.post(
        `/coach/regimes/${enc(id)}/promote-from-program`,
        displayName ? { regime_display_name: displayName } : {},
      )
    ).data,

  /**
   * Every active client the coach can assign to (the coach roster route).
   *
   * B-355-3 / B-358-1: GET /coach/clients answers one page (`take` rows, 20
   * by default, at most 50) ordered newest first, and pages by the last row's
   * id. Read every page, so a coach with more than one page sees
   * the whole roster. Any page that fails, or a reply that is not a list,
   * fails the whole load: the picker never shows a partial list as if it
   * were complete.
   */
  assignableClients: async (): Promise<AssignableClient[]> => {
    const byId = new Map<string, AssignableClient>();
    let cursor: string | undefined;
    for (let page = 0; ; page += 1) {
      if (page >= ROSTER_MAX_PAGES) throw new RosterIncompleteError();
      const res = await coachApi.getClients("active", cursor, ROSTER_PAGE_SIZE);
      const rows: unknown = res.data;
      if (!Array.isArray(rows)) throw new RosterIncompleteError();
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        const r = row as {
          id?: unknown;
          name?: unknown;
          email?: unknown;
          archived_at?: unknown;
          profile?: unknown;
        };
        if (typeof r.id !== "string" || r.archived_at) continue;
        const email = typeof r.email === "string" ? r.email : "";
        const name =
          typeof r.name === "string" && r.name.trim() !== ""
            ? r.name.trim()
            : email || "Unnamed client";
        const limits =
          r.profile === undefined ? undefined : foodLimitsOf(r.profile);
        byId.set(r.id, { id: r.id, name, email, limits });
      }
      if (rows.length < ROSTER_PAGE_SIZE) break;
      const last = rows[rows.length - 1] as { id?: unknown } | null;
      if (!last || typeof last.id !== "string" || last.id === cursor)
        throw new RosterIncompleteError();
      cursor = last.id;
    }
    const out = Array.from(byId.values());
    out.sort((a, b) => a.name.localeCompare(b.name));
    return out;
  },
};

/** Rows asked for per roster page (sent as `take`; the backend default). */
export const ROSTER_PAGE_SIZE = 20;
/** Pages read before the load stops (2,000 clients). */
export const ROSTER_MAX_PAGES = 100;

/**
 * The full client roster could not be read (a reply that is not a list, or a
 * roster past the page bound), so no partial list is shown. Carries the
 * `client_roster_incomplete` code programErrors maps to specific copy.
 */
export class RosterIncompleteError extends Error {
  readonly code = "client_roster_incomplete";
  constructor() {
    super("the client roster could not be read in full");
    this.name = "RosterIncompleteError";
  }
}

// ─── pure helpers (unit-tested) ────────────────────────────────────────────

/** Split client ids into request-sized chunks (server cap 50). */
export function chunkClientIds(
  ids: string[],
  size: number = BULK_ASSIGN_CHUNK,
): string[][] {
  const unique = Array.from(new Set(ids));
  const out: string[][] = [];
  for (let i = 0; i < unique.length; i += size)
    out.push(unique.slice(i, i + size));
  return out;
}

/** Local calendar date as YYYY-MM-DD (what the coach sees on the device). */
export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Next Monday strictly after `from` (a common program start). */
export function nextMonday(from: Date): Date {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const delta = (8 - d.getDay()) % 7 || 7;
  d.setDate(d.getDate() + delta);
  return d;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map((p) => Number(p));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/** Map of "week:day" -> day for the grid. */
export function indexDays(days: ProgramDay[]): Map<string, ProgramDay> {
  const map = new Map<string, ProgramDay>();
  for (const d of days) map.set(`${d.week_index}:${d.day_index}`, d);
  return map;
}

export const DAY_LABELS = [
  "Day 1",
  "Day 2",
  "Day 3",
  "Day 4",
  "Day 5",
  "Day 6",
  "Day 7",
] as const;
