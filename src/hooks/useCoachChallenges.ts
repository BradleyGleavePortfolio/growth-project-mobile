/**
 * useCoachChallenges (COACH-CHALLENGE-START-M): a coach's own challenges, over coachChallengesApi. After a start or a change,
 * also a failed one (the server may have taken it), the client's list, the chats with their cards and the coach's own reads
 * are asked again when they are next looked at.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { coachChallengesApi, type ChallengeFields } from '../api/coachChallengesApi';
import { coachCommunityKeys, useRefetchOnReconnect } from './useCoachCommunity';

export const coachChallengeKeys = {
  all: [...coachCommunityKeys.all, 'challenges'] as const,
  one: (id: string) => [...coachChallengeKeys.all, id] as const,
};

/** One challenge, read anew on every opening: a form never fills itself from yesterday's answer. */
export function useCoachChallenge(id: string | undefined) {
  const q = useQuery({
    queryKey: coachChallengeKeys.one(id ?? '∅'),
    queryFn: () => coachChallengesApi.read(id as string),
    enabled: id !== undefined,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  useRefetchOnReconnect(q.refetch, id !== undefined && q.isError);
  return q;
}

function useReadChallengesAgain() {
  const qc = useQueryClient();
  return () => {
    for (const queryKey of [coachChallengeKeys.all, ['community', 'challenges'], ['community', 'space-chat']]) void qc.invalidateQueries({ queryKey });
  };
}

export function useStartChallenge() {
  return useMutation({
    mutationFn: (send: { workspaceId: string; body: ChallengeFields & { cohort_id: string }; key: string }) =>
      coachChallengesApi.start(send.workspaceId, send.body, send.key),
    onSettled: useReadChallengesAgain(),
  });
}

export function useChangeChallenge(id: string) {
  return useMutation({ mutationFn: (body: Partial<ChallengeFields>) => coachChallengesApi.change(id, body), onSettled: useReadChallengesAgain() });
}
