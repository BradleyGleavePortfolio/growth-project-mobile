/**
 * COACH-PUBLIC-SPACE-M: a public space's one invite link, for its coach (COMMUNITY-PUBLIC-SPACES-BE, b#1271, PLAN
 * 7325835570). POST /community/cohorts/:cohortId/invite-link mints the link, or returns the live one with how many
 * people joined from it; POST .../invite-link/reset replaces it, so the old link stops working at once. Both answer
 * { invite: { cohort_id, token, created_at, joined_count } }; the server refuses anyone but the space's coach.
 *
 * The link people open is the public site's /s/<token> (COMMUNITY-PUBLIC-PREVIEW-BE serves that page, beside
 * /join/:code). A reply without a token is a contract error, never a link.
 */
import { z } from 'zod';
import api from '../services/api';
import { PUBLIC_SITE_BASE_URL } from '../config/env';
import { generateIdempotencyKey } from '../utils/idempotency';
import { call } from './apiCall';

const InviteSchema = z
  .object({
    cohort_id: z.string(),
    token: z.string().min(1),
    created_at: z.string(),
    joined_count: z.number().int().nonnegative(),
  })
  .passthrough();
export type PublicInvite = z.infer<typeof InviteSchema>;
const InviteEnvelope = z.object({ invite: InviteSchema }).passthrough();

const headers = () => ({ headers: { 'Idempotency-Key': generateIdempotencyKey() } });

export const coachInviteLinksApi = {
  /** The space's live link (minted on the first ask). */
  inviteLink: (cohortId: string): Promise<PublicInvite> =>
    call(InviteEnvelope, () => api.post<unknown>(`/community/cohorts/${cohortId}/invite-link`, {}, headers()), 'invite link').then((r) => r.invite),
  /** A new link; the old one stops working. */
  resetInviteLink: (cohortId: string): Promise<PublicInvite> =>
    call(InviteEnvelope, () => api.post<unknown>(`/community/cohorts/${cohortId}/invite-link/reset`, {}, headers()), 'invite link').then((r) => r.invite),
};

/** The link people open: the public site's /s/<token>, the token one path segment. */
export const publicSpaceUrl = (token: string): string => `${PUBLIC_SITE_BASE_URL}/s/${encodeURIComponent(token)}`;

/** The link as p1 draws it, without its scheme. */
export const shownLink = (url: string): string => url.replace(/^https?:\/\//, '');
