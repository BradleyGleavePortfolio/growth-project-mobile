/** AIB-FINISH-127 job 6: the builder on a client's copy. The copy reaches the client only when assigned here; the assignment freezes
 * the rows at that moment (backend writeAssignmentSnapshot), so it comes after Ask AI, and the last edit is saved first.
 * BUILDER-TOP-M: the page says whose copy it is; it is assigned by the last line behind the three dots (BuilderMenu). */
import { useState } from 'react';
import { useAssignWorkoutPlan } from '../../../hooks/useWorkoutBuilder';
import { fireAiHaptic } from '../ai-builder/useAiBuilder';
import { getTodayString } from '../../../utils/date';

export const clientCopyCopy = (first: string) => ({
  intro: `${first}'s copy. Ask AI fits it to ${first}'s consultation answers. ${first} gets it when you assign it.`,
  assign: `Assign to ${first} for today`,
  assigned: `Assigned to ${first} for today.`,
  saving: 'Your last edit is still saving. Assign again in a moment.',
  failed: `The workout was not assigned to ${first}. Check your connection and try again.`,
});

export interface CopyToAssign { planId: string; clientId: string; firstName: string; prepare: () => Promise<{ ok: boolean; content?: string }> }

/** The line that assigns it, once, and its answer. */
export function useAssignCopy({ planId, clientId, firstName, prepare }: CopyToAssign) {
  const assign = useAssignWorkoutPlan();
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const copy = clientCopyCopy(firstName);
  const busy = assign.isPending;
  const onAssign = async () => {
    if (busy || done) return;
    setNote(null);
    const { ok, content } = await prepare();
    if (!ok) return setNote(copy.saving);
    try {
      // The server keeps a calendar day: today on this phone, not the UTC day of now.
      await assign.mutateAsync({ planId, content, input: { client_id: clientId, scheduled_for: getTodayString() } });
      fireAiHaptic('success');
      setDone(true);
      setNote(copy.assigned);
    } catch {
      fireAiHaptic('error');
      setNote(copy.failed);
    }
  };
  return { words: done ? 'Assigned' : busy ? 'Assigning' : copy.assign, off: busy || done, busy, note, onPress: () => void onAssign() };
}
