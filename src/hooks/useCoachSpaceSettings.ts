/**
 * useCoachSpaceSettings (COACH-SPACE-SETTINGS-M): the save of Space settings and Posting. The space itself reads through
 * useCoachCohortDetail (the same query as its roster page), so a save refreshes one copy. After a save every read that
 * shows the space's name, purpose or posting rule reads again: the coach's space list and page, and the Community lists
 * the chat and the Home draw from. Nothing is kept on the phone beyond the query cache (no persist). Members messaging
 * each other is an app default (owner 203-D80), so nothing here reads or writes the community.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { coachSpaceSettingsApi, type SpacePatch } from '../api/coachSpaceSettingsApi';
import { coachCommunityKeys } from './useCoachCommunity';
import { communityKeys } from './useCommunity';

export function useSaveSpace(cohortId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SpacePatch) => coachSpaceSettingsApi.updateSpace(cohortId, body),
    onSettled: () => Promise.all([
      qc.invalidateQueries({ queryKey: coachCommunityKeys.cohort(cohortId) }),
      qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }),
      qc.invalidateQueries({ queryKey: communityKeys.cohorts() }),
    ]),
  });
}
