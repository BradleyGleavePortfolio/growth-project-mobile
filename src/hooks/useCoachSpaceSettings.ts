/**
 * useCoachSpaceSettings (COACH-SPACE-SETTINGS-M): the save of Space settings and Posting. The space itself reads through
 * useCoachCohortDetail (the same query as its roster page), so a save refreshes one copy. After a save every read that
 * shows the space's name, purpose or posting rule reads again: the coach's space list and page, and the Community lists
 * the chat and the Home draw from. Nothing is kept on the phone beyond the query cache (no persist). Members messaging
 * each other is an app default (owner 203-D80), so nothing here reads or writes the community.
 *
 * useAddClient: puts one of the coach's own clients in the space, then reads who is in before anybody is told. The
 * server keeps the row in every case, but a package space still asks for its package, and a person who left the space
 * comes back only by their own Join. `came` is what the list then says: 'in'; 'left'; 'package' (they do not have it); or
 * 'missing', a package space whose list of who left did not come, so no cause is known. When the list itself does not come,
 * `unread` carries why. After a failed add the list is read again too: the client can be in and only the answer lost. Both
 * callbacks run even when the sheet that asked has closed meanwhile.
 */
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { coachSpaceSettingsApi, type SpacePatch } from '../api/coachSpaceSettingsApi';
import { coachCommunityApi } from '../api/coachCommunityApi';
import { spaceLeaveMuteApi } from '../components/community/space-chat/spaceLeaveMuteApi';
import { coachCommunityKeys } from './useCoachCommunity';
import { communityKeys } from './useCommunity';

const spaceLists = (qc: QueryClient) => [coachCommunityKeys.cohorts(), communityKeys.cohorts()].map((queryKey) => qc.invalidateQueries({ queryKey }));

export function useSaveSpace(cohortId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SpacePatch) => coachSpaceSettingsApi.updateSpace(cohortId, body),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: coachCommunityKeys.cohort(cohortId) }), ...spaceLists(qc)]),
  });
}

export type AddedClient = { id: string; name: string };
export type AddCame = 'in' | 'left' | 'package' | 'missing';
export type AddAnswer = { came: AddCame } | { unread: unknown };

export function useAddClient(cohortId: string, on: { onSuccess: (answer: AddAnswer, who: AddedClient) => void; onError: (err: unknown) => void }) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (who: AddedClient): Promise<AddAnswer> => {
      await coachSpaceSettingsApi.addClient(cohortId, who.id);
      const queryKey = coachCommunityKeys.cohort(cohortId);
      await qc.cancelQueries({ queryKey }); // a read that set out before the add would bring the list as it was
      try {
        const now = await qc.fetchQuery({ queryKey, queryFn: () => coachCommunityApi.getCohortDetail(cohortId), staleTime: 0 });
        if (now.members.some((m) => m.user_id === who.id)) return { came: 'in' };
        if (now.cohort.visibility !== 'package') return { came: 'left' };
      } catch (unread) {
        return { unread };
      }
      const left = await spaceLeaveMuteApi.listLeft(cohortId).catch(() => null);
      return { came: !left ? 'missing' : left.some((l) => l.user_id === who.id) ? 'left' : 'package' };
    },
    onSuccess: (answer, who) => { void Promise.all(spaceLists(qc)); on.onSuccess(answer, who); },
    onError: (err) => {
      void Promise.all([qc.invalidateQueries({ queryKey: coachCommunityKeys.cohort(cohortId) }), ...spaceLists(qc)]);
      on.onError(err);
    },
  });
}
