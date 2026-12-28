/**
 * coachSpaceSettingsApi (COACH-SPACE-SETTINGS-M): the coach's writes of a space's settings and of who is in it. The
 * server decides who may change what (the space's own coach; community-cohort-write.service.ts assertSpaceCoach); the
 * phone sends only the keys the coach changed. Each write carries an Idempotency-Key (R19), as coachCommunityApi's do.
 *   PATCH /community/cohorts/:id      name, description, posting_policy (backend main), and replies_enabled, the Replies
 *                                     in threads switch (COACH-SPACE-SETTINGS-BE)
 *   POST  /community/cohorts/:id/members  { user_id, role } for one of the coach's own clients (404 for anyone else):
 *                                     it puts a removed person back too, and sends nothing to anybody. The answer says
 *                                     that the row is kept, not that the person may read the space.
 * Members messaging each other is an app default, not the coach's switch (owner 203-D80): no call here reads or writes
 * the community (/community/workspaces/:id, dm_enabled_default).
 */
import { z } from 'zod';
import api from '../services/api';
import { generateIdempotencyKey } from '../utils/idempotency';
import { call } from './apiCall';

const LABEL = 'coach space settings';
const idempotent = () => ({ headers: { 'Idempotency-Key': generateIdempotencyKey() } });

/** PATCH answer `{ cohort }` (community-cohort.dto.ts CommunityCohortAdminResponseSchema); only the id is relied on. */
const SpaceWriteSchema = z.object({ cohort: z.object({ id: z.string().uuid() }).passthrough() }).passthrough();

export type SpacePatch = { name?: string; description?: string; posting_policy?: 'all' | 'coach' } & Record<string, unknown>;

export const coachSpaceSettingsApi = {
  updateSpace(cohortId: string, body: SpacePatch): Promise<void> {
    return call(SpaceWriteSchema, () => api.patch<unknown>(`/community/cohorts/${cohortId}`, body, idempotent()), LABEL)
      .then(() => undefined);
  },
  addClient(cohortId: string, userId: string): Promise<void> {
    return call(z.unknown(), () => api.post<unknown>(`/community/cohorts/${cohortId}/members`, { user_id: userId, role: 'student' }, idempotent()), LABEL)
      .then(() => undefined);
  },
};
