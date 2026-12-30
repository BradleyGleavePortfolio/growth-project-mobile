/**
 * communityApi — typed client for the v1-4 Community backend (merged at
 * backend@5f6bedf). This is the mobile client surface for PR v1-5.
 *
 * Backend contract source of truth (binding — do NOT drift):
 *   growth-project-backend/src/community/community.controller.ts
 *   growth-project-backend/src/community/posts/community-posts.controller.ts
 *   growth-project-backend/src/community/dms/community-dms.controller.ts
 *   growth-project-backend/src/community/messages/community-messages.controller.ts
 *   growth-project-backend/src/community/reactions/community-reactions.controller.ts
 *   growth-project-backend/src/community/dto/*.dto.ts
 *   growth-project-backend/src/community/community-events.ts (realtime + telemetry names)
 *   growth-project-backend/src/community/realtime/community-realtime.types.ts
 *
 * Wire posture (mirrors the backend doctrine in community-events.ts):
 *   - Realtime broadcast carries IDs / timestamps / enum state values ONLY —
 *     never user-authored text. The mobile client receives a ping and refetches
 *     the authenticated, tenant-scoped REST payload. See communityRealtime.ts.
 *   - Every response is validated with Zod at the wire boundary so a shape that
 *     drifts from the backend DTO THROWS here instead of feeding malformed data
 *     into React state.
 *   - Mutations (create post / send DM / react) send an `Idempotency-Key`
 *     header (R19) so a double-tap or retry from the same logical action
 *     deduplicates. Optimistic-update rollback lives in the screen hooks.
 *
 * Role language (UX gate §6 + backend gap G14): the API role enum is
 * `client | coach | owner`. The UI says "client" for the calling user's role —
 * never "user", never bare "member".
 */

import { z } from 'zod';
import api from '../services/api';
import { generateIdempotencyKey } from '../utils/idempotency';
import { call } from './apiCall';
import { crisisLineOwner, showCrisisLineFor } from '../lib/communityCrisisLine';
import { MemberName } from './memberName';

export { CommunityApiError } from './apiCall';

// ─── Shared enums (mirror backend) ───────────────────────────────────────────

export const COMMUNITY_MEMBER_ROLES = ['client', 'coach', 'owner'] as const;
export type CommunityMemberRole = (typeof COMMUNITY_MEMBER_ROLES)[number];

export const COMMUNITY_NOTIFY_LEVELS = ['live', 'digest', 'quiet'] as const;
export type CommunityNotifyLevel = (typeof COMMUNITY_NOTIFY_LEVELS)[number];

export const COMMUNITY_POST_SCOPES = ['hall', 'cohort'] as const;
export type CommunityPostScope = (typeof COMMUNITY_POST_SCOPES)[number];

export const COMMUNITY_POST_TYPES = [
  'text',
  'lesson',
  'replay',
  'poll',
  'win',
] as const;
export type CommunityPostType = (typeof COMMUNITY_POST_TYPES)[number];

/**
 * REST accepts these exact graphemes, NOT the named realtime discriminators.
 * Mirror: growth-project-backend/src/community/reactions/community-emoji.allowlist.ts.
 * Keep the backend keys here; the offered set below is a subset.
 */
export const COMMUNITY_REACTION_BY_KIND = {
  like: '\u{1F44D}',
  fire: '\u{1F525}',
  family: '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}',
  love: '\u2764\uFE0F',
  celebrate: '\u{1F389}',
  strength: '\u{1F4AA}',
  clap: '\u{1F44F}',
  laugh: '\u{1F602}',
  wow: '\u{1F62E}',
  sad: '\u{1F622}',
} as const;
export type CommunityReactionEmoji =
  (typeof COMMUNITY_REACTION_BY_KIND)[keyof typeof COMMUNITY_REACTION_BY_KIND];

/** Quick/offered reactions, in the existing order without target or eyes. */
export const COMMUNITY_REACTION_EMOJI = [
  COMMUNITY_REACTION_BY_KIND.like,
  COMMUNITY_REACTION_BY_KIND.fire,
  COMMUNITY_REACTION_BY_KIND.strength,
  COMMUNITY_REACTION_BY_KIND.love,
  COMMUNITY_REACTION_BY_KIND.clap,
  COMMUNITY_REACTION_BY_KIND.celebrate,
] as const;

export function isAllowedCommunityReaction(emoji: string): emoji is CommunityReactionEmoji {
  return Object.values<string>(COMMUNITY_REACTION_BY_KIND).includes(emoji);
}

/** Raised hands still mean celebration on screen; REST stores the party glyph. */
export function communityReactionDisplay(emoji: string): string {
  return emoji === COMMUNITY_REACTION_BY_KIND.celebrate ? '\u{1F64C}' : emoji;
}

// ─── Response schemas (mirror backend Zod DTOs) ──────────────────────────────

const FlagState = z.enum(['enabled', 'disabled']);

/** COMMUNITY-DM-FORMER-REACH-M: one community where she keeps her DM thread with its coach as a former client (b#1253
 * CONTRACT 6866534247). `coach_display_name` is DM-FORMER-COACH-BE's (not on the server yet): absent or null, no name. */
export const FormerCoachDmSchema = z
  .object({
    workspace_id: z.string().uuid(),
    coach_user_id: z.string().uuid(),
    coach_display_name: z.string().nullable().optional(),
  })
  .passthrough();
export type FormerCoachDm = z.infer<typeof FormerCoachDmSchema>;

/** NAMES-OPT-IN: what this client answered to "Show my full name", and the two names as the server would show them. */
export const FullNameChoiceSchema = z.object({
  on: z.boolean(),
  /** False until they have answered once, on any phone: the first visit to a space for all clients asks. */
  asked: z.boolean(),
  first_name: z.string().min(1),
  full_name: z.string().min(1),
  /** The server's mark of this question. It goes back with the answer: with another coach by then nothing is stored. */
  mark: z.string().min(1),
});
export type FullNameChoice = z.infer<typeof FullNameChoiceSchema>;

export const CommunityMeResponseSchema = z
  .object({
    feature_flag_state: FlagState,
    workspace_id: z.string().uuid().nullable(),
    membership: z
      .object({
        id: z.string().uuid(),
        role: z.enum(COMMUNITY_MEMBER_ROLES),
        notify_level: z.enum(COMMUNITY_NOTIFY_LEVELS),
        dm_enabled_effective: z.boolean(),
        last_read_message_at: z.string().nullable(),
        joined_at: z.string(),
      })
      .nullable(),
    unread: z.object({
      cohort_messages: z.number().int().nonnegative(),
      dm_messages: z.number().int().nonnegative(),
      mentions: z.number().int().nonnegative(),
    }),
    flags: z.object({
      community_api: z.boolean(),
      community_dm: z.boolean(),
      community_realtime: z.boolean(),
      community_push: z.boolean(),
      community_telemetry: z.boolean(),
    }),
    // Additive (b#1253): optional, so production's older server (no field) reads as none.
    former_coach_dms: z.array(FormerCoachDmSchema).optional(),
    // Null, absent (an older server) or not as agreed: there is nothing to choose, and no page speaks of it.
    full_name_choice: FullNameChoiceSchema.nullable().optional().catch(null) as unknown as z.ZodOptional<z.ZodNullable<typeof FullNameChoiceSchema>>,
  })
  .passthrough();
export type CommunityMeResponse = z.infer<typeof CommunityMeResponseSchema>;

export const CommunityTodayResponseSchema = z
  .object({
    feature_flag_state: FlagState,
    cohort: z
      .object({
        id: z.string().uuid(),
        name: z.string(),
        member_count: z.number().int().nonnegative(),
      })
      .nullable(),
    event: z
      .object({
        id: z.string().uuid(),
        title: z.string(),
        starts_at: z.string(),
        live_url: z.string().nullable(),
      })
      .nullable(),
    pinned_post: z
      .object({
        id: z.string().uuid(),
        title: z.string(),
        author_user_id: z.string().uuid(),
      })
      .nullable(),
    challenge: z
      .object({
        id: z.string().uuid(),
        title: z.string(),
        ends_at: z.string(),
      })
      .nullable(),
    empty_reason: z
      .enum(['no_membership', 'no_today_content'])
      .nullable(),
  })
  .passthrough();
export type CommunityTodayResponse = z.infer<
  typeof CommunityTodayResponseSchema
>;

export const CommunityCohortSummarySchema = z
  .object({
    id: z.string().uuid(),
    workspace_id: z.string().uuid(),
    name: z.string(),
    is_default: z.boolean(),
    // C6-B1: 'chat' | 'announcement' | 'section'. Optional (older backends do
    // not send it) and a plain string so a new kind never fails the list.
    kind: z.string().optional(),
    member_count: z.number().int().nonnegative(),
    my_role: z.enum(COMMUNITY_MEMBER_ROLES),
    // SC-BE2 (backend#1137): the caller's unread messages in this space, 0..99 (99 means 99 or more). Optional (older
    // backends do not send it); a bad value is dropped (no badge) rather than failing the list. The cast keeps one
    // input/output type, which call<T>(z.ZodType<T>) needs; the runtime schema is the .catch one.
    unread_count: z.number().int().nonnegative().optional().catch(undefined) as unknown as z.ZodOptional<z.ZodNumber>,
    // FR-871R7 (m#871 B871-1; SC-PURPOSE-BE, backend#1178): what the space is for, as its coach wrote it (up to 2,000
    // characters), or null. Absent until that backend lands, and then no purpose line; a bad value is dropped the same
    // way (no purpose line) rather than failing the list. Same cast as unread_count.
    description: z.string().nullable().optional().catch(undefined) as unknown as z.ZodOptional<z.ZodNullable<z.ZodString>>,
    // LEAVE-MUTE-M (b#1168, ?include_left=1): when she left this space, or null while she is in it. A bad value is dropped
    // (read as in) rather than failing the list. Same cast as unread_count.
    left_at: z.string().nullable().optional().catch(undefined) as unknown as z.ZodOptional<z.ZodNullable<z.ZodString>>,
    // COMMUNITY-TREE-LAYERS-M (COMMUNITY-LAYERS-BE): the section this space or section sits in (null = top level) and
    // its place among its siblings. Absent from an older server (one flat list, the server's order); a bad value is
    // dropped (read as top level, or the server's order) rather than failing the list. Same cast as unread_count.
    parent_id: z.string().nullable().optional().catch(undefined) as unknown as z.ZodOptional<z.ZodNullable<z.ZodString>>,
    sort_order: z.number().int().optional().catch(undefined) as unknown as z.ZodOptional<z.ZodNumber>,
  })
  .passthrough();
export type CommunityCohortSummary = z.infer<
  typeof CommunityCohortSummarySchema
>;

/**
 * LOCKED-SECTIONS-M (PICK #ALM-P4, owner #203-E135; LOCKED-SECTIONS-BE CONTRACT, b#1282 comment 7422710243): a space or
 * section she cannot open, from the answer's top-level `locked` array (never inside `cohorts`): its place in the tree
 * and why (the packages that open it, oldest first, or her coach picks who joins). Only these fields are kept: never
 * posts, members, counts or a last message.
 */
export interface CommunityLockedRow {
  id: string;
  name: string;
  kind?: string;
  parent_id?: string | null;
  sort_order?: number;
  reason: { kind: 'package'; packages: string[] } | { kind: 'coach' };
}

const LockedStubSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: z.string().optional(),
  parent_id: z.string().nullable().optional().catch(undefined),
  sort_order: z.number().int().optional().catch(undefined),
  lock_reason: z.union([
    z.object({ kind: z.literal('package'), packages: z.array(z.object({ name: z.string().min(1) })).min(1) }),
    z.object({ kind: z.literal('chosen') }),
  ]),
});

/** A stub read into the phone's shape; a bad one, or one with a reason the phone does not know, is null (not drawn). */
function readLocked(raw: unknown): CommunityLockedRow | null {
  const r = LockedStubSchema.safeParse(raw);
  if (!r.success) return null;
  const { id, name, kind, parent_id, sort_order, lock_reason: why } = r.data;
  return { id, name, kind, parent_id, sort_order, reason: why.kind === 'package' ? { kind: 'package', packages: why.packages.map((p) => p.name) } : { kind: 'coach' } };
}

/** The answer with its `locked` stubs read (absent from an older server or a coach's answer: none). A bad stub, or a
 *  `locked` that is not a list, never fails the list. */
function readLockedList(data: unknown): unknown {
  if (typeof data !== 'object' || data === null) return data;
  const raw = (data as { locked?: unknown }).locked;
  const locked = Array.isArray(raw) ? raw.map(readLocked).filter((r): r is CommunityLockedRow => r !== null) : [];
  return { ...data, locked };
}

export const CommunityCohortListResponseSchema = z
  .object({
    feature_flag_state: FlagState,
    cohorts: z.array(CommunityCohortSummarySchema),
    // LOCKED-SECTIONS-M: read by getCohorts (readLockedList); empty from an older server or a coach's answer.
    locked: z.array(z.custom<CommunityLockedRow>()).optional(),
  })
  .passthrough();
export type CommunityCohortListResponse = z.infer<
  typeof CommunityCohortListResponseSchema
>;

/** GET /community/workspaces/:id: only the name is read (the Community Home masthead). */
export const CommunityWorkspaceResponseSchema = z.object({ name: z.string() }).passthrough();
export type CommunityWorkspaceResponse = z.infer<typeof CommunityWorkspaceResponseSchema>;

export const CommunityReactionSummarySchema = z
  .object({
    emoji: z.string(),
    count: z.number().int().nonnegative(),
    reacted_by_me: z.boolean(),
  })
  .passthrough();
export type CommunityReactionSummary = z.infer<
  typeof CommunityReactionSummarySchema
>;

export const CommunityPostSchema = z
  .object({
    id: z.string().uuid(),
    workspace_id: z.string().uuid(),
    cohort_id: z.string().uuid().nullable(),
    author_user_id: z.string().uuid(),
    title: z.string().nullable(),
    body: z.string().nullable(),
    scope: z.enum(COMMUNITY_POST_SCOPES),
    type: z.enum(COMMUNITY_POST_TYPES),
    pinned: z.boolean(),
    created_at: z.string(),
    updated_at: z.string(),
    deleted: z.boolean(),
    // Optional: older backends do not send these. author_name is the
    // author's first name; reactions is the post's reaction summary.
    author_name: MemberName.nullable().optional(),
    reactions: z.array(CommunityReactionSummarySchema).optional(),
  })
  .passthrough();
export type CommunityPost = z.infer<typeof CommunityPostSchema>;

export const CommunityPostListResponseSchema = z
  .object({
    posts: z.array(CommunityPostSchema),
    next_before: z.string().nullable(),
  })
  .passthrough();
export type CommunityPostListResponse = z.infer<
  typeof CommunityPostListResponseSchema
>;

export const CommunityPostResponseSchema = z
  .object({ post: CommunityPostSchema })
  .passthrough();

export const CommunityCommentSchema = z
  .object({
    id: z.string().uuid(),
    post_id: z.string().uuid(),
    author_user_id: z.string().uuid(),
    body: z.string(),
    created_at: z.string(),
    // Optional first name; older backends do not send it.
    author_name: MemberName.nullable().optional(),
  })
  .passthrough();
export type CommunityComment = z.infer<typeof CommunityCommentSchema>;

export const CommunityCommentListResponseSchema = z
  .object({ comments: z.array(CommunityCommentSchema) })
  .passthrough();

export const CommunityCommentResponseSchema = z
  .object({ comment: CommunityCommentSchema })
  .passthrough();

export const CommunityReactionStateSchema = z
  .object({
    target_type: z.enum(['message', 'post', 'comment']),
    target_id: z.string(),
    reactions: z.array(CommunityReactionSummarySchema),
  })
  .passthrough();
export type CommunityReactionState = z.infer<
  typeof CommunityReactionStateSchema
>;

// The reaction write already succeeded when this runs, so a drifted body
// yields null (the screen keeps what it knows) instead of a false failure.
function reactionStateOrNull(body: unknown): CommunityReactionState | null {
  const parsed = CommunityReactionStateSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

export const CommunityDmThreadSchema = z
  .object({
    thread_id: z.string(),
    workspace_id: z.string().uuid(),
    other_user_id: z.string().uuid(),
    created_at: z.string().nullable(),
    last_message_at: z.string().nullable(),
    // b#1253: the stored name, on the workspace coach's own list only (null elsewhere; absent on an older server).
    other_display_name: z.string().nullable().optional(),
  })
  .passthrough();
export type CommunityDmThread = z.infer<typeof CommunityDmThreadSchema>;

export const CommunityDmThreadListResponseSchema = z
  .object({ threads: z.array(CommunityDmThreadSchema) })
  .passthrough();

export const CommunityDmThreadResponseSchema = z
  .object({ thread: CommunityDmThreadSchema })
  .passthrough();

export const CommunityDmMessageSchema = z
  .object({
    id: z.string().uuid(),
    thread_id: z.string(),
    sender_user_id: z.string().uuid(),
    recipient_user_id: z.string().uuid(),
    body: z.string().nullable(),
    created_at: z.string(),
    deleted: z.boolean(),
  })
  .passthrough();
export type CommunityDmMessage = z.infer<typeof CommunityDmMessageSchema>;

export const CommunityDmMessageListResponseSchema = z
  .object({ messages: z.array(CommunityDmMessageSchema) })
  .passthrough();

export const CommunityDmMessageResponseSchema = z
  .object({ message: CommunityDmMessageSchema })
  .passthrough();

function idempotentHeaders(key?: string): { headers: Record<string, string> } {
  // R19 — client-generated key so a retried mutation deduplicates server-side. SEND-ONCE-PHONE: a write the member
  // can send again passes its draft's key (lib/sendOnce.ts), so Send again replays it; without one, a new key.
  return { headers: { 'Idempotency-Key': key ?? generateIdempotencyKey() } };
}

// ─── Endpoint hooks (read-only first, then mutations) ────────────────────────

export const communityApi = {
  /** GET /community/me — caller's community state envelope (always reachable). */
  getMe(timeout?: number): Promise<CommunityMeResponse> {
    return call(CommunityMeResponseSchema, () =>
      timeout ? api.get<unknown>('/community/me', { timeout }) : api.get<unknown>('/community/me'),
    );
  },

  /** PUT /community/me/full-name — may this client's full name be shown to the coach's other clients. `mark`: the question's. */
  setFullName(show: boolean, mark: string, timeout: number): Promise<FullNameChoice> {
    return call(FullNameChoiceSchema, () => api.put<unknown>('/community/me/full-name', { show, mark }, { timeout }));
  },

  /** GET /community/today — bounded Today envelope (always reachable). */
  getToday(): Promise<CommunityTodayResponse> {
    return call(CommunityTodayResponseSchema, () =>
      api.get<unknown>('/community/today'),
    );
  },

  /**
   * GET /community/cohorts — caller's cohort summaries (server-scoped). LEAVE-MUTE-M (b#1168): the one list read
   * (useCommunityCohorts) asks includeLeft, ?include_left=1, so the spaces she left come too, each with left_at set (null,
   * or absent from an older server, = in the space); every reader splits them through leaveMute.ts (isLeft, splitCohorts).
   * LOCKED-SECTIONS-M: the answer's `locked` stubs come apart from `cohorts`, already read (readLockedList).
   */
  getCohorts(opts: { includeLeft?: boolean } = {}): Promise<CommunityCohortListResponse> {
    return call(CommunityCohortListResponseSchema, async () => {
      const res = await (opts.includeLeft ? api.get<unknown>('/community/cohorts', { params: { include_left: 1 } }) : api.get<unknown>('/community/cohorts'));
      return { data: readLockedList(res.data) };
    });
  },

  /** GET /community/workspaces/:workspaceId — the server answers owners and members only. */
  getWorkspace(workspaceId: string): Promise<CommunityWorkspaceResponse> {
    return call(CommunityWorkspaceResponseSchema, () =>
      api.get<unknown>(`/community/workspaces/${workspaceId}`),
    );
  },

  /**
   * GET /community/workspaces/:workspaceId/posts?before=&limit= — keyset page.
   * `before` is the opaque cursor returned as `next_before`.
   */
  listPosts(
    workspaceId: string,
    opts: { before?: string; limit?: number } = {},
  ): Promise<CommunityPostListResponse> {
    const params: Record<string, string> = {};
    if (opts.before) params.before = opts.before;
    if (opts.limit != null) params.limit = String(opts.limit);
    return call(CommunityPostListResponseSchema, () =>
      api.get<unknown>(`/community/workspaces/${workspaceId}/posts`, { params }),
    );
  },

  /** GET /community/posts/:postId/comments — thread (comments) on a post. */
  listComments(postId: string): Promise<CommunityComment[]> {
    return call(CommunityCommentListResponseSchema, () =>
      api.get<unknown>(`/community/posts/${postId}/comments`),
    ).then((r) => r.comments);
  },

  /** GET /community/posts/:postId — single post detail. */
  getPost(postId: string): Promise<CommunityPost> {
    return call(CommunityPostResponseSchema, () =>
      api.get<unknown>(`/community/posts/${postId}`),
    ).then((r) => r.post);
  },

  /**
   * POST /community/workspaces/:workspaceId/posts — create a Lab/Hall post.
   * Idempotent (R19): `idempotencyKey` is the draft's send-once key (Publish again sends the same one).
   * Optimistic insert + rollback lives in the screen hook.
   */
  createPost(
    workspaceId: string,
    input: { title: string; body: string },
    idempotencyKey?: string,
  ): Promise<CommunityPost> {
    const owner = crisisLineOwner(); // CRISIS-TEXT-M: the answer's line reaches only the account that sent it
    return call(CommunityPostResponseSchema, () =>
      api.post<unknown>(
        `/community/workspaces/${workspaceId}/posts`,
        { title: input.title, body: input.body }, // the key travels only as the header (strict DTOs)
        idempotentHeaders(idempotencyKey),
      ),
    ).then((r) => {
      showCrisisLineFor(r, owner); // b#1232's crisis_flag, read here and kept nowhere
      return r.post;
    });
  },

  /**
   * POST /community/posts/:postId/comments — add a top-level comment. `idempotencyKey` is the draft's send-once key
   * (Send again sends the same one).
   */
  addComment(postId: string, body: string, idempotencyKey?: string): Promise<CommunityComment> {
    const owner = crisisLineOwner(); // CRISIS-TEXT-M
    return call(CommunityCommentResponseSchema, () =>
      api.post<unknown>(
        `/community/posts/${postId}/comments`,
        { body },
        idempotentHeaders(idempotencyKey),
      ),
    ).then((r) => {
      showCrisisLineFor(r, owner);
      return r.comment;
    });
  },

  /**
   * POST /community/posts/:postId/reactions — react with one allowlisted emoji.
   * Answers with the post's aggregated reaction state (null if it drifted).
   */
  reactToPost(
    postId: string,
    emoji: CommunityReactionEmoji,
  ): Promise<CommunityReactionState | null> {
    return call(z.unknown(), () =>
      api.post<unknown>(`/community/posts/${postId}/reactions`, { emoji }),
    ).then(reactionStateOrNull);
  },

  /** DELETE /community/posts/:postId/reactions — remove the caller's reaction. */
  unreactToPost(
    postId: string,
    emoji: CommunityReactionEmoji,
  ): Promise<CommunityReactionState | null> {
    return call(z.unknown(), () =>
      api.delete<unknown>(`/community/posts/${postId}/reactions`, {
        data: { emoji },
      }),
    ).then(reactionStateOrNull);
  },

  /** DELETE /community/posts/:postId — the author removes their own post. */
  deletePost(postId: string): Promise<void> {
    return call(z.unknown(), () =>
      api.delete<unknown>(`/community/posts/${postId}`),
    ).then(() => undefined);
  },

  /** GET /community/workspaces/:workspaceId/dms — DM inbox (thread list). COACH-DM-M: `limit` asks for up to 100 rows
   * (b#1243 community-dms.service.ts:145-150); without it the call is the client's own, default 30. */
  listDmThreads(workspaceId: string, opts: { limit?: number } = {}): Promise<CommunityDmThread[]> {
    const url = `/community/workspaces/${workspaceId}/dms`;
    return call(CommunityDmThreadListResponseSchema, () =>
      opts.limit != null ? api.get<unknown>(url, { params: { limit: String(opts.limit) } }) : api.get<unknown>(url),
    ).then((r) => r.threads);
  },

  /**
   * GET /community/workspaces/:workspaceId/dms/:recipientId/messages — a single
   * DM conversation, newest-first keyset paginated by `before`.
   */
  listDmMessages(
    workspaceId: string,
    recipientId: string,
    opts: { before?: string; limit?: number } = {},
  ): Promise<CommunityDmMessage[]> {
    const params: Record<string, string> = {};
    if (opts.before) params.before = opts.before;
    if (opts.limit != null) params.limit = String(opts.limit);
    return call(CommunityDmMessageListResponseSchema, () =>
      api.get<unknown>(
        `/community/workspaces/${workspaceId}/dms/${recipientId}/messages`,
        { params },
      ),
    ).then((r) => r.messages);
  },

  /**
   * POST /community/workspaces/:workspaceId/dms/:recipientId/messages — send a
   * DM. Idempotent (R19): `idempotencyKey` is the draft's send-once key (Send again sends the same one).
   * Optimistic append + rollback lives in the screen hook.
   */
  sendDm(
    workspaceId: string,
    recipientId: string,
    body: string,
    idempotencyKey?: string,
  ): Promise<CommunityDmMessage> {
    const owner = crisisLineOwner(); // CRISIS-TEXT-M
    return call(CommunityDmMessageResponseSchema, () =>
      api.post<unknown>(
        `/community/workspaces/${workspaceId}/dms/${recipientId}/messages`,
        { body },
        idempotentHeaders(idempotencyKey),
      ),
    ).then((r) => {
      showCrisisLineFor(r, owner);
      return r.message;
    });
  },

  /** POST /community/workspaces/:workspaceId/dms — open (or fetch) a 1:1 thread. */
  openDmThread(
    workspaceId: string,
    recipientUserId: string,
  ): Promise<CommunityDmThread> {
    return call(CommunityDmThreadResponseSchema, () =>
      api.post<unknown>(
        `/community/workspaces/${workspaceId}/dms`,
        { recipient_user_id: recipientUserId },
        idempotentHeaders(),
      ),
    ).then((r) => r.thread);
  },
};

export type CommunityApi = typeof communityApi;
