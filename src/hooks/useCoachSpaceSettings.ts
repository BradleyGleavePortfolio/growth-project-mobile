/**
 * useCoachSpaceSettings (COACH-SPACE-SETTINGS-M): the community's member messages switch for Posting, and the saves of
 * Space settings and Posting. The space itself reads through useCoachCohortDetail (the same query as its roster page),
 * so a save refreshes one copy. After a save every read that shows the space's name, purpose or posting rule reads
 * again: the coach's space list and page, and the Community lists the chat and the Home draw from. Nothing is kept on
 * the phone beyond the query cache (no persist).
 */
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { coachSpaceSettingsApi, type SpacePatch } from '../api/coachSpaceSettingsApi';
import { coachCommunityKeys } from './useCoachCommunity';
import { communityKeys } from './useCommunity';

const communitySettingsKey = (workspaceId: string | null) => [...coachCommunityKeys.all, 'communitySettings', workspaceId] as const;

export function useCommunitySettings(workspaceId: string | null): UseQueryResult<{ dmEnabledDefault: boolean }> {
  return useQuery({
    queryKey: communitySettingsKey(workspaceId),
    queryFn: () => coachSpaceSettingsApi.getCommunitySettings(workspaceId as string),
    enabled: workspaceId != null,
    staleTime: 30_000,
  });
}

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

export function useSaveCommunity(workspaceId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { dm_enabled_default: boolean }) => coachSpaceSettingsApi.updateCommunitySettings(workspaceId as string, body),
    onSettled: () => Promise.all([
      qc.invalidateQueries({ queryKey: communitySettingsKey(workspaceId) }),
      qc.invalidateQueries({ queryKey: communityKeys.me() }),
    ]),
  });
}
