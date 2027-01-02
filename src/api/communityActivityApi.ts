/**
 * COACH-COMMUNITY-ACTIVITY-M (203-D62, #203-E124): the Activity feed's two server calls, at COMMUNITY-ACTIVITY-BE's
 * shape (b#1276: its PLAN and src/community/activity/community-activity.dto.ts). Paths have no /api prefix
 * (services/api adds the base).
 *   GET  /community/me/activity?filter=all|replies|mentions&limit=&before=   { filter, items, next_before,
 *        unread_count }, newest first: replies in threads the person started, replied in or follows, the coach's
 *        posts in Announcements (for members) and, once COMMUNITY-MENTIONS-BE lands, mentions. The server lets through
 *        only rows that pass the access rule, author_stays, bans, blocks and left spaces, and never reactions.
 *        `unread_count` is the badge on the Activity segment. The server answers 400 to any other query key, so the
 *        phone sends only these. `mentions: true`, when a server sends it, says it serves the Mentions filter.
 *   POST /community/me/activity/read                                       marks everything read (one marker per
 *        person and community; with no workspace_id, every community the person reads).
 * A row of a kind this build does not know, or without its space, message or person, is left out; the page never
 * fails for it. The row's id is its message's id; `thread_message_id` is the message whose thread it is in, or null.
 */
import { z } from 'zod';
import api from '../services/api';
import { call } from './apiCall';

export type ActivityFilter = 'all' | 'replies' | 'mentions';
export const ACTIVITY_KINDS = ['reply', 'mention', 'announcement'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export const ACTIVITY_PAGE_SIZE = 20;

/** One row as the server sends it (ActivityItem); a voice message, or one with no words, has no excerpt. */
const WireRowSchema = z
  .object({
    id: z.string(),
    kind: z.enum(ACTIVITY_KINDS),
    created_at: z.string(),
    unread: z.boolean(),
    thread_message_id: z.string().nullish(),
    space: z.object({ id: z.string(), name: z.string() }).passthrough(),
    message: z.object({ excerpt: z.string().nullish() }).passthrough(),
    actor: z.object({ id: z.string(), name: z.string(), is_coach: z.boolean().optional(), avatar_url: z.string().nullish() }).passthrough(),
  })
  .passthrough();

/** A row as the tab draws and opens it: its space, its message and who did it. */
export type ActivityRow = {
  id: string;
  kind: ActivityKind;
  created_at: string;
  unread: boolean;
  cohort_id: string;
  cohort_name: string;
  message_id: string;
  thread_message_id: string | null;
  actor: { id: string; name: string; is_coach?: boolean; avatar_url?: string | null };
  excerpt: string | null;
};

const PageWireSchema = z
  .object({
    items: z.array(z.unknown()),
    next_before: z.string().nullable().optional(),
    unread_count: z.number().int().nonnegative().optional(),
    mentions: z.boolean().optional(),
  })
  .passthrough();
export type ActivityPage = { items: ActivityRow[]; next_before: string | null; unread_count: number; mentions: boolean };

/** The rows this build can draw, in the server's order. */
function toRows(items: unknown[]): ActivityRow[] {
  const rows: ActivityRow[] = [];
  for (const item of items) {
    const read = WireRowSchema.safeParse(item);
    if (!read.success || !read.data.actor.name.trim()) continue;
    const { id, kind, created_at, unread, thread_message_id, space, message, actor } = read.data;
    rows.push({
      id, kind, created_at, unread,
      cohort_id: space.id, cohort_name: space.name, message_id: id, thread_message_id: thread_message_id ?? null,
      actor: { id: actor.id, name: actor.name, is_coach: actor.is_coach },
      excerpt: message.excerpt ?? null,
    });
  }
  return rows;
}

export const communityActivityApi = {
  async listActivity(opts: { filter: ActivityFilter; before?: string }): Promise<ActivityPage> {
    const params: Record<string, string> = { filter: opts.filter, limit: String(ACTIVITY_PAGE_SIZE) };
    if (opts.before) params.before = opts.before;
    const page = await call(PageWireSchema, () => api.get<unknown>('/community/me/activity', { params }), 'community activity');
    return { items: toRows(page.items), next_before: page.next_before ?? null, unread_count: page.unread_count ?? 0, mentions: page.mentions === true };
  },

  async markAllRead(): Promise<void> {
    await call(z.unknown(), () => api.post<unknown>('/community/me/activity/read'), 'community activity');
  },
};
