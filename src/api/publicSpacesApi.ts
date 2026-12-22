/**
 * PUBLIC-SPACE-JOIN-M: a coach's public space, read and joined by its link's token.
 * - GET /api/public/spaces/:token (growth-project-backend#1285 CONTRACT 7442354208): no sign-in; the coach's own posts
 *   only (Style 1, #203-E139); viewer is null unless the request carries a session.
 * - POST /api/community/spaces/:token/join (growth-project-backend#1271 CONTRACT 7359887564): a signed-in client.
 * The token goes in the path encodeURIComponent'd and nowhere else: never a query key that is saved, a log or a store.
 * The schemas read only the contract's fields (zod drops the rest), so a field naming a member never reaches a screen.
 */
import { z } from 'zod';
import api from '../services/api';
import { call, CommunityApiError } from './apiCall';
import { nameOrNull } from '../utils/userName';
import { MemberName } from './memberName';

/** b#1271's token: 22 of [A-Za-z0-9_-]. A link with anything else opens F10 without a read. */
export const PUBLIC_SPACE_TOKEN = /^[A-Za-z0-9_-]{22}$/;

const PublicSpacePostSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  text: z.string(),
  created_at: z.string(),
  pinned: z.boolean(),
  reply_count: z.number().int().nonnegative(),
  reactions: z.record(z.string(), z.number().int().nonnegative()),
});

export const PublicSpacePreviewSchema = z.object({
  space: z.object({ name: z.string(), description: z.string().nullable(), member_count: z.number().int().nonnegative() }),
  coach: z.object({
    first_name: z.string(),
    business_name: z.string().nullable(),
    role_line: z.string().nullable(),
    photo_url: z.string().nullable(),
    initial: z.string(),
  }) // an email address saved as the name is no name: the server's own word for none
    .transform((c) => (nameOrNull(c.first_name) ? c : { ...c, first_name: 'Coach', initial: 'C' })),
  posts: z.array(PublicSpacePostSchema),
  has_older: z.boolean(),
  viewer: z.object({ is_member: z.boolean(), is_coach: z.boolean(), first_name: MemberName }).nullable(),
});
export type PublicSpacePreview = z.infer<typeof PublicSpacePreviewSchema>;
export type PublicSpacePost = z.infer<typeof PublicSpacePostSchema>;

export const PublicSpaceJoinSchema = z.object({
  cohort_id: z.string().uuid(),
  workspace_id: z.string().uuid(),
  joined_now: z.boolean(),
  joined_at: z.string(),
});
export type PublicSpaceJoin = z.infer<typeof PublicSpaceJoinSchema>;

export const publicSpacesApi = {
  getPreview(token: string): Promise<PublicSpacePreview> {
    return call(PublicSpacePreviewSchema, () => api.get<unknown>(`/public/spaces/${encodeURIComponent(token)}`), 'public space');
  },
  join(token: string): Promise<PublicSpaceJoin> {
    return call(PublicSpaceJoinSchema, () => api.post<unknown>(`/community/spaces/${encodeURIComponent(token)}/join`), 'public space join');
  },
};

/**
 * The one answer for a link that opens nothing (F10): 404 community.space.invite_not_found (malformed, unknown, reset,
 * closed), a 400, and the join's 403 community.space.join_banned (PSJ-1: no words drawn for it; F10 never says why).
 */
export function isDeadLink(err: unknown): boolean {
  if (!(err instanceof CommunityApiError)) return false;
  if (err.status === 404 || err.status === 400) return true;
  const code = (err.cause as { response?: { data?: { code?: unknown } } } | undefined)?.response?.data?.code;
  return err.status === 403 && code === 'community.space.join_banned';
}
