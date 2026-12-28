/** Used by tests only: Roman's strip and the draft under it, as CoachWorkoutBuilderScreen puts them together, over the rows a test names. */
import React, { useState } from 'react';
import RomanDraftRows, { RomanWaitingRows } from '../components/coach/ai-builder/RomanDraftRows';
import RomanStrip, { UnderRoman, useWish } from '../components/coach/ai-builder/RomanStrip';
import { placeChanges } from '../components/coach/ai-builder/romanDraft';
import type { AiBuilderController } from '../components/coach/ai-builder/useAiBuilder';
import { createFoundNames } from '../components/coach/workout-builder/foundNames';
import type { DraftExerciseRow } from '../screens/coach/CoachWorkoutBuilderScreen';
import { KeyboardAvoidingView } from '../ui/layout/KeyboardAvoidingView';

/** One exercise of the workout, as the builder holds it. */
export const own = (clientId: string, exercise_external_id: string, more: Partial<DraftExerciseRow> = {}): DraftExerciseRow => ({
  clientId, exercise_external_id, display_name: exercise_external_id, sets: 3, reps_or_duration_seconds: 10, rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null, ...more,
});

export function RomanBeside({ ai, rows, clientFirst, wide = false }: { ai: AiBuilderController; rows: DraftExerciseRow[]; clientFirst?: string; wide?: boolean }) {
  const wish = useWish(ai);
  const [names] = useState(createFoundNames);
  const draft = ai.proposal ? placeChanges(rows, ai.proposal.changes) : null;
  return (
    <KeyboardAvoidingView behavior="padding">
      <RomanStrip ai={ai} wish={wish} blank={rows.length === 0} prompt={rows.length ? 'Ask Roman to change this workout' : 'Ask Roman to build this workout'} busy={false} off={false}
        onOpen={() => wish.setOpen(true)} done={null} undoOff={false} onUndo={() => undefined} wide={wide} />
      <UnderRoman ai={ai} wish={wish} />
      {draft ? <RomanDraftRows ai={ai} draft={draft} names={names} plan={{ name: 'Push day A', type: 'strength', minutes: 45 }} clientFirst={clientFirst} /> : null}
      {ai.phase === 'thinking' ? <RomanWaitingRows /> : null}
    </KeyboardAvoidingView>
  );
}
