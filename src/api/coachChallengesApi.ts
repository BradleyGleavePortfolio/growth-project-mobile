/**
 * coachChallengesApi (COACH-CHALLENGE-START-M): what a coach does with a challenge of their own community. Server:
 * growth-project-backend src/community/challenges/community-challenges.controller.ts. The client's half, and the shape of
 * a challenge, are communityChallengesApi's.
 *
 * - Start and change answer with the challenge; the pages need nothing of it, so an answer that cannot be read is no
 *   failure: a 2xx is a challenge that stands, and "did not start" would be untrue.
 * - The read asks with the header `x-client-challenge-view: 2`. With it a newer server says how many have joined
 *   (`joined_count`, CHALLENGE-LIFE-BE); an older one does not, and then nobody has counted: never read that as 0.
 */
import { z } from 'zod';
import api from '../services/api';
import { ChallengeSchema } from './communityChallengesApi';
import { describeCommunityFailure } from './communityErrors';

const CHALLENGE_VIEW = { 'x-client-challenge-view': '2' };

/** A challenge as its coach reads it: the keys a newer server adds are let through or dropped, never refused. */
const CoachChallengeSchema = ChallengeSchema.extend({ joined_count: z.number().int().nonnegative().optional() }).strip();
export type CoachChallenge = z.infer<typeof CoachChallengeSchema>;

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

export const coachChallengesApi = {
  /** GET /community/challenges/:id */
  async read(challengeId: string): Promise<CoachChallenge> {
    const { data } = await api.get<unknown>(`/community/challenges/${challengeId}`, { headers: CHALLENGE_VIEW });
    return z.object({ challenge: CoachChallengeSchema }).parse(data).challenge;
  },
  /** POST /community/workspaces/:workspaceId/challenges. `key` is the form's send-once key: Try again sends the same one. */
  async start(workspaceId: string, body: ChallengeFields & { cohort_id: string }, key: string): Promise<void> {
    await api.post(`/community/workspaces/${workspaceId}/challenges`, body, { headers: { 'Idempotency-Key': key } });
  },
  /** PATCH /community/challenges/:id with only what the coach changed. */
  async change(challengeId: string, body: Partial<ChallengeFields>): Promise<void> {
    await api.patch(`/community/challenges/${challengeId}`, body);
  },
};

export const LAST_AFTER_FIRST = 'Pick a last day after the first day.';
export const UNIT_STAYS = 'Somebody has joined, so the unit stays.';

/** The challenge refusals a coach can meet here, in this page's words; every other known one is communityErrors.ts'. */
const REFUSED: Record<string, string> = {
  'community.challenge.invalid_window': LAST_AFTER_FIRST,
  'community.challenge.unit_fixed': UNIT_STAYS,
};
const PLAIN = { start: 'The challenge did not start. Try again.', change: 'Your changes did not save. Try again.' };

/** Why it did not work. A 403's shared words send the reader to their coach, so a coach gets the plain ones. */
export function challengeFailure(err: unknown, doing: keyof typeof PLAIN): string {
  const code = (err as { response?: { data?: { code?: unknown } } } | null)?.response?.data?.code;
  if (typeof code === 'string' && REFUSED[code]) return REFUSED[code];
  const f = describeCommunityFailure(err, 'challenge_action');
  return f.reference !== null || f.status === 403 ? PLAIN[doing] : f.message;
}
