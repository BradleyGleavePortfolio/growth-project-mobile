/**
 * NAMES-OPT-IN (the owner, 12-30: "if they opt in + agree to show their name"): a client's one yes or no to showing the
 * full name to their coach's other clients. The answer is the server's (GET /community/me full_name_choice), so it is the
 * same on every phone; null while there is nothing to choose, or the server is older.
 */
import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { communityApi, type CommunityMeResponse, type FullNameChoice } from '../api/communityApi';
import { communityKeys, useCommunityMe } from './useCommunity';

export interface FullNameChoiceState {
  choice: FullNameChoice | null;
  /** Where the switch stands: at once, before the server has answered. */
  on: boolean;
  saving: boolean;
  /** The last save did not reach the server. */
  failed: boolean;
  /** True once the server has the answer. A second save while one is on its way does nothing. */
  save: (show: boolean) => Promise<boolean>;
}

export function useFullNameChoice(): FullNameChoiceState {
  const qc = useQueryClient();
  const me = useCommunityMe();
  const { refetch } = me;
  const choice = me.data?.full_name_choice ?? null;
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const mark = choice?.mark;

  const save = useCallback(async (show: boolean): Promise<boolean> => {
    if (busy.current || !mark) return false;
    busy.current = true;
    setWanted(show);
    setFailed(false);
    // A read that left before the save would put the old answer back.
    await qc.cancelQueries({ queryKey: communityKeys.me() });
    let now: FullNameChoice | null | undefined;
    try {
      now = await communityApi.setFullName(show, mark);
      const saved = now;
      qc.setQueryData<CommunityMeResponse>(communityKeys.me(), (old) => (old ? { ...old, full_name_choice: saved } : old));
    } catch {
      // The save may have arrived and only its answer been lost: the server says what stands.
      const read = await refetch();
      now = read.isSuccess ? read.data.full_name_choice : null;
    }
    const taken = !!now && now.asked && now.on === show;
    // The names on the pages already read (member lists, messages, posts) are read again.
    if (taken) void qc.invalidateQueries({ queryKey: communityKeys.all, predicate: (q) => q.queryKey[1] !== 'me' });
    busy.current = false;
    setWanted(null);
    setFailed(!taken);
    return taken;
  }, [mark, qc, refetch]);

  return { choice, on: wanted ?? choice?.on ?? false, saving: wanted !== null, failed, save };
}
