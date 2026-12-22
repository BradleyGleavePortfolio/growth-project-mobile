/**
 * communitySafetyApi — community UGC safety client (Apple App Review 1.2):
 * report with a reason, block / unblock, the published safety contact, and the
 * 422 content-filter rejection helper.
 *
 * Backend contract (growth-project-backend src/community/safety/ +
 * src/community/moderation/):
 *   POST   /community/moderation/reports  { target_type, target_id, reason, notes? }
 *   GET    /community/blocks              -> { blocks: [{ user_id, name, blocked_at }] }
 *   POST   /community/blocks              { user_id } -> { blocked_user_id, blocked: true }
 *   DELETE /community/blocks/:userId      -> { blocked_user_id, blocked: false }
 *   GET    /community/safety              -> { contact_email, report_reasons, guidelines, response_commitment }
 *   Any community text write may return 422 { code: 'community.content.rejected', message }.
 *
 * Every response is Zod-validated at the boundary (shared `call`), mutations
 * carry an Idempotency-Key (R19).
 */
import { z } from 'zod';
import api from '../services/api';
import { generateIdempotencyKey } from '../utils/idempotency';
import { call } from './apiCall';
import { blockPlaced, blockLifted } from '../lib/blockSync';
import { blockListOwner } from '../store/blockedUsersStore';
import { COMMUNITY_SUPPORT_EMAIL, describeCommunityFailure } from './communityErrors';
import { CRISIS_LINE_911_988 } from '../constants/crisisLines';
import { withCrisisLine } from '../lib/communityCrisisLine';
import { MemberName } from './memberName';

/**
 * Report targets accepted by the backend report route. Voice notes and member
 * wins are reportable too (Apple 1.2: report on every piece of user content).
 */
export type CommunityReportTargetType = 'post' | 'comment' | 'message' | 'voice_note' | 'win';

/**
 * Report reasons. Mirrors backend COMMUNITY_REPORT_REASONS so the sheet works
 * before /community/safety has loaded; the server copy wins when present.
 */
export const COMMUNITY_REPORT_REASONS: ReadonlyArray<{
  code: string;
  label: string;
}> = [
  { code: 'harassment', label: 'Harassment or bullying' },
  { code: 'hate', label: 'Hate speech or discrimination' },
  { code: 'sexual', label: 'Sexual or explicit content' },
  { code: 'violence', label: 'Threats or violence' },
  { code: 'self_harm', label: 'Self-harm or suicide' },
  { code: 'spam', label: 'Spam or scams' },
  { code: 'misinformation', label: 'Harmful health misinformation' },
  { code: 'other', label: 'Something else' },
];

/** Published fallback when /community/safety cannot be reached. */
export const COMMUNITY_SAFETY_FALLBACK_EMAIL = COMMUNITY_SUPPORT_EMAIL;

/**
 * Community guidelines (owner-approved copy, 2026-10-01 09:07 PDT). Mirrors
 * backend COMMUNITY_GUIDELINES; shown when /community/safety cannot be
 * reached. The server copy wins when present.
 */
export const COMMUNITY_GUIDELINES: ReadonlyArray<string> = [
  'Be respectful. No harassment, bullying, hate speech or threats.',
  'No sexual or explicit content.',
  'No spam, advertising or scams.',
  'Share training experience, not medical advice. This is a personal-training community.',
  "Keep private things private. Do not share anyone else's personal or health information.",
  'Report anything that breaks these rules. Reports go to your coach and to the team.',
  `This space is not for emergencies. ${CRISIS_LINE_911_988}`, // #202-S5: its 911 / 988 sentences live in constants/crisisLines
];

/** The 24-hour moderation sentence (owner-approved 2026-10-01 09:07 PDT). */
export const COMMUNITY_REVIEW_WITHIN_24H =
  'Reports are reviewed within 24 hours, every day, by your coach and the TGP Fitness team.';

/**
 * Public moderation commitment: RC-BLOCK, owner-approved 2026-10-23 10:57 PDT (SoT A6.0-170, A6.25; it replaced the
 * 10-01 sentence, which said a blocked person is not told). Mirrors backend COMMUNITY_RESPONSE_COMMITMENT word for
 * word; the server copy wins when present.
 */
export const COMMUNITY_RESPONSE_COMMITMENT =
  'Reports are reviewed within 24 hours, every day, by your coach and The Growth Project team. Content that breaks these guidelines is removed, and people who break them repeatedly lose access. If you block someone, they can no longer see your posts or message you. In a direct message they see that you blocked them; nobody else is told.';

/** Report confirmation: the approved 24-hour and removal sentences. */
export const COMMUNITY_REPORT_SENT_TITLE = 'Report sent';
export const COMMUNITY_REPORT_SENT_MESSAGE = `Thank you. ${COMMUNITY_REVIEW_WITHIN_24H} Content that breaks these guidelines is removed, and people who break them repeatedly lose access.`;

/**
 * Crisis lines for a "Self-harm or suicide" report (FWC-SAFE-128): the reporter
 * gets 911 and the 988 Lifeline in the moment, before the 24-hour line. Same
 * routing as guideline 7 and Roman's crisis replies.
 */
export const COMMUNITY_REPORT_CRISIS_LINE =
  'If someone is in immediate danger, call 911. To reach the 988 Suicide & Crisis Lifeline, call or text 988.';

/** "Report sent" body for the chosen reason: self-harm leads with the crisis lines. */
export function communityReportSentMessage(reason: string): string {
  return reason === 'self_harm'
    ? `${COMMUNITY_REPORT_CRISIS_LINE}\n\n${COMMUNITY_REPORT_SENT_MESSAGE}`
    : COMMUNITY_REPORT_SENT_MESSAGE;
}

export const CONTENT_REJECTED_CODE = 'community.content.rejected';
export const CONTENT_REJECTED_FALLBACK =
  'This was not posted because it appears to contain abusive or explicit language. Please rephrase it.';

export const CommunitySafetyInfoSchema = z
  .object({
    contact_email: z.string(),
    report_reasons: z.array(z.object({ code: z.string(), label: z.string() }).passthrough()),
    guidelines: z.array(z.string()),
    response_commitment: z.string(),
  })
  .passthrough();
export type CommunitySafetyInfo = z.infer<typeof CommunitySafetyInfoSchema>;

export const CommunityBlockSchema = z
  .object({ user_id: z.string(), name: MemberName, blocked_at: z.string() })
  .passthrough();
export type CommunityBlock = z.infer<typeof CommunityBlockSchema>;

const BlockListSchema = z.object({ blocks: z.array(CommunityBlockSchema) }).passthrough();
const BlockResultSchema = z
  .object({ blocked_user_id: z.string(), blocked: z.boolean() })
  .passthrough();

/**
 * A moderation notice addressed to the signed-in member (B-610-4 / B-314-6):
 * GET /community/safety/notices. Written by the backend in the same
 * transaction as the coach's hide / warn / ban, so it exists whether or not
 * the member allows push. `message` is the member-facing copy.
 */
export const CommunityModerationNoticeSchema = z
  .object({
    id: z.string(),
    action: z.enum(['hide', 'warn', 'ban']),
    message: z.string(),
    created_at: z.string(),
    read: z.boolean(),
  })
  .passthrough();
export type CommunityModerationNotice = z.infer<typeof CommunityModerationNoticeSchema>;

const NoticeListSchema = z
  .object({ notices: z.array(CommunityModerationNoticeSchema), unread_count: z.number() })
  .passthrough();
export type CommunityModerationNoticeList = z.infer<typeof NoticeListSchema>;

/** React Query keys for the safety surface (under ['community'], so a block refetches them). */
export const communitySafetyKeys = {
  info: ['community', 'safety', 'info'] as const,
  blocks: ['community', 'safety', 'blocks'] as const,
  notices: ['community', 'safety', 'notices'] as const,
};

const NoticeReadSchema = z.object({ id: z.string(), read: z.literal(true) }).passthrough();

function idempotentHeaders(): { headers: Record<string, string> } {
  return { headers: { 'Idempotency-Key': generateIdempotencyKey() } };
}

export const communitySafetyApi = {
  report(input: {
    target_type: CommunityReportTargetType;
    target_id: string;
    reason: string;
    notes?: string;
  }): Promise<void> {
    return call(
      z.unknown(),
      () => api.post<unknown>('/community/moderation/reports', input, idempotentHeaders()),
      'community report',
    ).then(() => undefined);
  },

  listBlocks(): Promise<CommunityBlock[]> {
    return call(BlockListSchema, () => api.get<unknown>('/community/blocks'), 'community blocks').then(
      (r) => r.blocks,
    );
  },

  block(userId: string): Promise<void> {
    const owner = blockListOwner(); // LS-914 B1: the answer writes only into the list it was sent from
    return call(
      BlockResultSchema,
      () => api.post<unknown>('/community/blocks', { user_id: userId }, idempotentHeaders()),
      'community block',
    ).then(() => blockPlaced(userId, {}, owner)); // FX-872: the same block cache the coaching chat and Settings read
  },

  unblock(userId: string): Promise<void> {
    const owner = blockListOwner();
    return call(
      BlockResultSchema,
      () => api.delete<unknown>(`/community/blocks/${userId}`),
      'community unblock',
    ).then(() => blockLifted(userId, owner));
  },

  /** GET /community/safety/notices — the member's own moderation notices, newest first. */
  listNotices(): Promise<CommunityModerationNoticeList> {
    return call(
      NoticeListSchema,
      () => api.get<unknown>('/community/safety/notices'),
      'community notices',
    );
  },

  /** POST /community/safety/notices/:id/read — mark one of the member's notices read. */
  markNoticeRead(noticeId: string): Promise<void> {
    return call(
      NoticeReadSchema,
      () => api.post<unknown>(`/community/safety/notices/${noticeId}/read`, {}),
      'community notice read',
    ).then(() => undefined);
  },

  getSafetyInfo(): Promise<CommunitySafetyInfo> {
    return call(
      CommunitySafetyInfoSchema,
      () => api.get<unknown>('/community/safety'),
      'community safety',
    );
  },
};

interface ErrorBody {
  code?: unknown;
  message?: unknown;
}

/** Walk an error and its `.cause` chain to the axios response body/status. */
function responseOf(err: unknown): { status?: number; data?: ErrorBody } | null {
  let cur: unknown = err;
  for (let i = 0; i < 4 && cur && typeof cur === 'object'; i += 1) {
    const e = cur as {
      response?: { status?: number; data?: unknown };
      cause?: unknown;
    };
    if (e.response) {
      const data = e.response.data;
      return {
        status: e.response.status,
        data: data && typeof data === 'object' ? (data as ErrorBody) : undefined,
      };
    }
    cur = e.cause;
  }
  return null;
}

/** Server error code (e.g. `community.content.rejected`) or undefined. */
export function communityErrorCode(err: unknown): string | undefined {
  const code = responseOf(err)?.data?.code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * When `err` is the backend's 422 content-filter rejection, the user-facing
 * message to show (the draft must be kept). Otherwise null.
 */
export function contentRejectedMessage(err: unknown): string | null {
  const res = responseOf(err);
  if (!res || res.status !== 422) return null;
  if (res.data?.code !== CONTENT_REJECTED_CODE) return null;
  // CRISIS-TEXT-M: a refusal the crisis check flagged leads with the 911 / 988 line.
  return withCrisisLine(
    typeof res.data.message === 'string' && res.data.message ? res.data.message : CONTENT_REJECTED_FALLBACK,
    err,
  );
}

/**
 * Copy for a failed block: the server's member-facing message for its block
 * codes (`community.block.self` / `not_found` / `workspace_coach`), specific
 * status copy otherwise, and a support reference for anything unexpected.
 */
export function blockErrorMessage(err: unknown): string {
  return describeCommunityFailure(err, 'block').message;
}
