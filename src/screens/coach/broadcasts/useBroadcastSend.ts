/**
 * One message, one key: a changed message is a new send, the same one asked again after a lost answer goes out under the
 * same key, and nothing is sent while a send is on its way or after it arrived.
 */
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { broadcastsApi, type Broadcast, type CreateBroadcastInput } from '../../../api/broadcastsApi';
import { newIdempotencyKey } from './broadcastFormat';
import { broadcastsListKey } from './CoachBroadcastsScreen';

export function useBroadcastSend(input: CreateBroadcastInput, onError: (err: unknown) => void) {
  const qc = useQueryClient();
  const key = useRef(newIdempotencyKey());
  const busy = useRef(false);
  const [isPending, setPending] = useState(false); // from the press itself: the mutation tells it a moment later
  const [sent, setSent] = useState<Broadcast | null>(null);
  const message = JSON.stringify(input);
  useEffect(() => { key.current = newIdempotencyKey(); }, [message]);
  const { mutate } = useMutation({
    mutationFn: () => broadcastsApi.create(input, key.current),
    onSuccess: (b) => {
      void qc.invalidateQueries({ queryKey: broadcastsListKey });
      setSent(b);
    },
    onError: (err) => { busy.current = false; setPending(false); onError(err); },
  });
  const send = () => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    mutate();
  };
  return { send, isPending, sent };
}
