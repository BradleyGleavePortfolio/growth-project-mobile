/**
 * BUILDER-ROWS-M: one exercise of the workout builder on a page of its own (K3 C_row). It draws the row the builder holds
 * and hands every change back to it: it keeps no copy and sends nothing. Its row gone, it closes.
 */
import React, { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import { pillCall, type AutosaveStatusPillProps } from '../../workout/AutosaveStatusPill';
import { useNetworkStatus, isEffectivelyOnline } from '../../../hooks/useNetworkStatus';
import { ExercisePageLook } from '../../../screens/coach/client-plan/PlanExercisePage';
import { blocksIn, type RowChange, type Way } from '../../../screens/coach/client-plan/planDraft';
import { letterAt } from '../../../screens/coach/client-plan/planWeek';
import type { DraftExerciseRow } from '../../../screens/coach/CoachWorkoutBuilderScreen';
import { spacing } from '../../../theme/tokens';
import { noteExample, noteRoom } from '../../../utils/coach/exerciseNote';
import { firstNameOrNull } from '../../../utils/userName';
import { exerciseById } from '../../../utils/workout/exerciseSearch';
import { unitOf } from '../../../utils/workout/exerciseUnit';
import { drawnPanel } from './drawnPanel';
import { ownName, useKnownName, type FoundNames } from './foundNames';

export interface BuilderExercisePageProps {
  open: string | null; // the clientId of the row
  rows: DraftExerciseRow[];
  names: FoundNames;
  title: string;
  clientName: string | null; // on a client's copy
  ofProgram: boolean;
  keepsLoad: boolean; // without autosave no load is saved
  busy: 'Saving' | 'Working' | null;
  buttonsOff: boolean;
  boxesOff: boolean;
  paused: boolean; // an undo waits for the coach on the list
  pill: Pick<AutosaveStatusPillProps, 'status' | 'mirrorDegraded' | 'refused'> | null; // null: nothing saves by itself
  onPill: () => void;
  onChange: (clientIds: string[], change: Partial<DraftExerciseRow>) => void;
  onMove: (clientId: string, way: Way) => void;
  onSwap: (clientId: string, exerciseId: string) => void;
  onRemove: (clientId: string) => void;
  onClose: () => void;
}
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** While no page is open there is nothing to listen for. */
export default function BuilderExercisePage(props: BuilderExercisePageProps) {
  return props.open === null ? null : <OpenPage {...props} />;
}

function OpenPage({ open, rows, names, title, clientName, ofProgram, keepsLoad, busy, buttonsOff, boxesOff, paused, pill, onPill, onChange, onMove, onSwap, onRemove, onClose }: BuilderExercisePageProps) {
  const at = rows.findIndex((r) => r.clientId === open);
  const row = at < 0 ? undefined : rows[at];
  const name = useKnownName(names, row);
  const online = isEffectivelyOnline(useNetworkStatus());
  const gone = !row || paused;
  useEffect(() => { if (gone) onClose(); }, [gone, onClose]);
  if (!row || gone) return null;

  const id = row.clientId;
  const known = exerciseById(row.exercise_external_id);
  const blocks = blocksIn(rows);
  const letter = blocks.findIndex((b) => b.includes(row));
  const block = blocks[letter];
  const rounds = block.length > 1 ? Math.max(...block.map((r) => r.sets)) : null;
  // A change the phone cannot send is on its way to "Offline": the line does not wait for it.
  const call = busy || !pill ? null : pillCall({ ...pill, status: !online && pill.status !== 'conflict' ? 'offline' : pill.status });
  const change = ({ sets, weight_lbs, reps_or_duration_seconds, unit, rest_seconds }: RowChange) => {
    // The rows of a superset can differ in their sets: they get one number only when that number changes.
    if (sets !== undefined) return sets === (rounds ?? row.sets) ? undefined : onChange(block.map((r) => r.clientId), { sets });
    if (weight_lbs !== undefined) return onChange([id], { weight_lbs: weight_lbs || null });
    return onChange([id], { ...(unit && { unit }), ...(reps_or_duration_seconds && { reps_or_duration_seconds }), ...(rest_seconds != null && { rest_seconds }) });
  };
  const move = (way: Way) => {
    onMove(id, way);
    const next = at + (way === 'up' ? -1 : 1);
    if (block.includes(rows[next])) AccessibilityInfo.announceForAccessibility(`Exercise ${next + 1} of ${rows.length}`);
  };
  const twice = rows.some((r) => r !== row && r.exercise_external_id === row.exercise_external_id);
  return (
    <ExercisePageLook id="builder-exercise" title={title} under={busy ?? call?.label ?? (pill ? 'Saved as you change it.' : null)} call={call ? { hint: call.hint, onPress: onPill } : undefined}
      letter={letterAt(letter)} name={name ?? ownName(row.exercise_external_id)} rounds={rounds} row={{ ...row, unit: unitOf(row) }} clientFirst={firstNameOrNull(clientName)}
      note={{
        value: row.notes ?? '', max: noteRoom(row), label: 'Note for the client', example: noteExample(row.exercise_external_id),
        spoken: name ? `Note for ${name}${twice ? `, exercise ${at + 1}` : ''}` : 'Note for the client',
      }}
      can={{ up: at > 0, down: at < rows.length - 1 }} place={rounds === null ? null : `Exercise ${at + 1} of ${rows.length}`} remove={`Remove from this ${ofProgram ? 'day' : 'workout'}`}
      drawn={{
        i: at, facts: known ? [known.muscle, known.equipment].map(capital).join(' \u00b7 ') : null, card: { ...drawnPanel, paddingVertical: spacing.sm },
        load: keepsLoad, buttonsOff, boxesOff, held: busy === 'Saving', dim: buttonsOff && busy !== 'Saving',
      }}
      // The unit is named with the note, so no word in it can change how the server counts the row.
      onChange={change} onNote={(notes) => onChange([id], { notes, unit: unitOf(row) })} onMove={move}
      onSwap={(to) => { if ((exerciseById(to)?.id ?? to) !== (known?.id ?? row.exercise_external_id)) onSwap(id, to); }}
      onRemove={() => onRemove(id)} onClose={onClose} />
  );
}
