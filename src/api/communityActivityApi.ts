/**
 * COACH-COMMUNITY-ACTIVITY-M (203-D62, #203-E124): the Activity feed's two server calls (COMMUNITY-ACTIVITY-BE).
 * Paths have no /api prefix (services/api adds the base).
 *   GET  /community/me/activity?filter=all|replies|mentions&limit=&cursor=   one page, newest first: replies in threads
 *        the person started, replied in or follows, the coach's posts in Announcements (for members) and, once
 *        COMMUNITY-MENTIONS-BE lands, mentions. The server lets through only rows that pass the access rule,
 *        author_stays, bans, blocks and left spaces, and never reactions. `unread_count` is the badge on the Activity
 *        segment; `mentions: true` says the server serves the Mentions filter.
 *   POST /community/me/activity/read                                          marks everything read (one last-read time
 *        per person and community).
 * A row of a kind this build does not know, or without its space, message or person, is left out; the page never
 * fails for it.
 */
import { z } from 'zod';
import api from '../services/api';
import { call } from './apiCall';

export type ActivityFilter = 'all' | 'replies' | 'mentions';
export const ACTIVITY_KINDS = ['reply', 'mention', 'coach_post'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export const ACTIVITY_PAGE_SIZE = 20;

const RowSchema = z
  .object({
    id: z.string(),
    kind: z.enum(ACTIVITY_KINDS),
    created_at: z.string(),
    unread: z.boolean(),
    cohort_id: z.string(),
    cohort_name: z.string(),
    message_id: z.string(),
    actor: z.object({ id: z.string(), name: z.string(), is_coach: z.boolean().optional() }).passthrough(),
    excerpt: z.string().nullish(),
  })
  .passthrough();
export type ActivityRow = z.infer<typeof RowSchema>;

const PageWireSchema = z
  .object({
    items: z.array(z.unknown()),
    next_cursor: z.string().nullable().optional(),
    unread_count: z.number().int().nonnegative().optional(),
    mentions: z.boolean().optional(),
  })
  .passthrough();
export type ActivityPage = { items: ActivityRow[]; next_cursor: string | null; unread_count: number; mentions: boolean };

/** The rows this build can draw, in the server's order. */
function toRows(items: unknown[]): ActivityRow[] {
  const rows: ActivityRow[] = [];
  for (const item of items) {
    const read = RowSchema.safeParse(item);
    if (read.success && read.data.actor.name.trim()) rows.push(read.data);
  }
  return rows;
}

export const communityActivityApi = {
  async listActivity(opts: { filter: ActivityFilter; cursor?: string }): Promise<ActivityPage> {
    const params: Record<string, string> = { filter: opts.filter, limit: String(ACTIVITY_PAGE_SIZE) };
    if (opts.cursor) params.cursor = opts.cursor;
    const page = await call(PageWireSchema, () => api.get<unknown>('/community/me/activity', { params }), 'community activity');
    return { items: toRows(page.items), next_cursor: page.next_cursor ?? null, unread_count: page.unread_count ?? 0, mentions: page.mentions === true };
  },

  async markAllRead(): Promise<void> {
    await call(z.unknown(), () => api.post<unknown>('/community/me/activity/read'), 'community activity');
  },
};
