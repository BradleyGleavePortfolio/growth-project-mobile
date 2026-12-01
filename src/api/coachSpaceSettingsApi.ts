/**
 * coachSpaceSettingsApi (COACH-SPACE-SETTINGS-M): the coach's writes of a space's settings and his community's member
 * messages switch, and the read of that switch. The server decides who may change what (the space's and the
 * community's own coach; community-cohort-write.service.ts assertSpaceCoach); the phone sends only the keys the coach
 * changed. Each write carries an Idempotency-Key (R19), as coachCommunityApi's do.
 *   PATCH /community/cohorts/:id      name, description, posting_policy (backend main), and the Replies in threads switch
 *                                     (COACH-SPACE-SETTINGS-BE)
 *   GET   /community/workspaces/:id   dm_enabled_default (community-workspace.dto.ts)
 *   PATCH /community/workspaces/:id   dm_enabled_default, coach only (COACH-SPACE-SETTINGS-BE)
 */
import { z } from 'zod';
import api from '../services/api';
import { generateIdempotencyKey } from '../utils/idempotency';
import { call } from './apiCall';

const LABEL = 'coach space settings';
const idempotent = () => ({ headers: { 'Idempotency-Key': generateIdempotencyKey() } });

/** PATCH answer `{ cohort }` (community-cohort.dto.ts CommunityCohortAdminResponseSchema); only the id is relied on. */
const SpaceWriteSchema = z.object({ cohort: z.object({ id: z.string().uuid() }).passthrough() }).passthrough();
/** GET /community/workspaces/:id: the one field this page reads. */
const CommunitySettingsSchema = z.object({ dm_enabled_default: z.boolean() }).passthrough();

export type SpacePatch = { name?: string; description?: string; posting_policy?: 'all' | 'coach' } & Record<string, unknown>;

export const coachSpaceSettingsApi = {
  updateSpace(cohortId: string, body: SpacePatch): Promise<void> {
    return call(SpaceWriteSchema, () => api.patch<unknown>(`/community/cohorts/${cohortId}`, body, idempotent()), LABEL)
      .then(() => undefined);
  },
  getCommunitySettings(workspaceId: string): Promise<{ dmEnabledDefault: boolean }> {
    return call(CommunitySettingsSchema, () => api.get<unknown>(`/community/workspaces/${workspaceId}`), LABEL)
      .then((r) => ({ dmEnabledDefault: r.dm_enabled_default }));
  },
  updateCommunitySettings(workspaceId: string, body: { dm_enabled_default: boolean }): Promise<void> {
    return call(z.unknown(), () => api.patch<unknown>(`/community/workspaces/${workspaceId}`, body, idempotent()), LABEL)
      .then(() => undefined);
  },
};
