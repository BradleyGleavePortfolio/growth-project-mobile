/**
 * coachChallengesApi (COACH-CHALLENGE-START-M): what a coach does with a challenge of their own community. Server:
 * growth-project-backend src/community/challenges/community-challenges.controller.ts. The client's half, and the shape of
 * a challenge, are communityChallengesApi's.
 *
 * - Start and change answer with the challenge. An answer that cannot be read is no failure: a 2xx is a challenge that
 *   stands, and "did not start" would be untrue. Start hands over its id when it can be read, so its page can open.
 * - The reads ask with the header `x-client-challenge-view: 2`. With it a newer server says how many may join, have joined
 *   and reached the goal (CHALLENGE-LIFE-BE); an older one does not, and then nobody has counted: never read that as 0.
 * - CHALLENGE-DOOR: the server keeps no send-once key for a start. So Try again after a lost answer looks for the very
 *   challenge first (`standing`), or one tap too many would put a second one before everybody.
 */
import { z } from 'zod';
import api from '../services/api';
import { ChallengeSchema } from './communityChallengesApi';
import { describeCommunityFailure } from './communityErrors';

const CHALLENGE_VIEW = { 'x-client-challenge-view': '2' };

/** A challenge as its coach reads it: the keys a newer server adds are let through or dropped, never refused. */
const counted = z.number().int().nonnegative().optional();
const CoachChallengeSchema = ChallengeSchema.extend({ joined_count: counted, can_join_count: counted, finished_count: counted }).strip();
export type CoachChallenge = z.infer<typeof CoachChallengeSchema>;
/** The server's largest page: the newest of a kind, and nobody pages further. */
const MOST = 50;

/** What the form fills in. `starts_at` is 0:00 on the first day and `ends_at` 0:00 after the last, both of the coach's phone. */
export interface ChallengeFields {
  title: string;
  description?: string;
  starts_at: string;
  ends_at: string;
  target_value: number;
  unit: string;
  leaderboard_enabled: boolean;
}

export type StartFields = ChallengeFields & { cohort_id: string };
const StartedSchema = z.object({ challenge: z.object({ id: z.string() }) });

export const coachChallengesApi = {
  /** GET /community/challenges/:id */
  async read(challengeId: string): Promise<CoachChallenge> {
    const { data } = await api.get<unknown>(`/community/challenges/${challengeId}`, { headers: CHALLENGE_VIEW });
    return z.object({ challenge: CoachChallengeSchema }).parse(data).challenge;
  },
  /** GET /community/workspaces/:workspaceId/challenges, the newest first: those that run or are still to start, or those that are over. */
  async list(workspaceId: string, status: 'active' | 'completed'): Promise<CoachChallenge[]> {
    const { data } = await api.get<unknown>(`/community/workspaces/${workspaceId}/challenges`, { params: { status, limit: String(MOST) }, headers: CHALLENGE_VIEW });
    return z.object({ challenges: z.array(CoachChallengeSchema) }).parse(data).challenges;
  },
  /** POST /community/workspaces/:workspaceId/challenges. `key` is the form's send-once key: Try again sends the same one. */
  async start(workspaceId: string, body: StartFields, key: string): Promise<string | null> {
    const { data } = await api.post<unknown>(`/community/workspaces/${workspaceId}/challenges`, body, { headers: { 'Idempotency-Key': key } });
    return StartedSchema.safeParse(data).data?.challenge.id ?? null;
  },
  /** The challenge a lost answer may have started: the same goal, in the same space, on the same days. */
  async standing(workspaceId: string, body: StartFields): Promise<string | null> {
    const same = (c: CoachChallenge) => c.cohort_id === body.cohort_id && c.target_value === body.target_value && c.unit === body.unit
      && Date.parse(c.starts_at ?? '') === Date.parse(body.starts_at) && Date.parse(c.ends_at ?? '') === Date.parse(body.ends_at);
    return (await coachChallengesApi.list(workspaceId, 'active')).find(same)?.id ?? null;
  },
  /** PATCH /community/challenges/:id with only what the coach changed. */
  async change(challengeId: string, body: Partial<ChallengeFields>): Promise<void> {
    await api.patch(`/community/challenges/${challengeId}`, body);
  },
  /** POST /community/challenges/:id/end: over now, everyone keeps their result. */
  async end(challengeId: string): Promise<void> {
    await api.post(`/community/challenges/${challengeId}/end`, {});
  },
  /** POST /community/challenges/:id/archive: gone for everyone. */
  async remove(challengeId: string): Promise<void> {
    await api.post(`/community/challenges/${challengeId}/archive`, {});
  },
};

export const LAST_AFTER_FIRST = 'Pick a last day after the first day.';
export const UNIT_STAYS = 'Somebody has joined, so the unit stays.';

/** The challenge refusals a coach can meet here, in this page's words; every other known one is communityErrors.ts'. */
const REFUSED: Record<string, string> = {
  'community.challenge.invalid_window': LAST_AFTER_FIRST,
  'community.challenge.unit_fixed': UNIT_STAYS,
};
const PLAIN = {
  start: 'The challenge did not start. Try again.',
  change: 'Your changes did not save. Try again.',
  end: 'The challenge did not end. Try again.',
  remove: 'The challenge was not removed. Try again.',
};

/** Why it did not work. A 403's shared words send the reader to their coach, so a coach gets the plain ones. */
export function challengeFailure(err: unknown, doing: keyof typeof PLAIN): string {
  const code = (err as { response?: { data?: { code?: unknown } } } | null)?.response?.data?.code;
  if (typeof code === 'string' && REFUSED[code]) return REFUSED[code];
  const f = describeCommunityFailure(err, 'challenge_action');
  return f.reference !== null || f.status === 403 ? PLAIN[doing] : f.message;
}
