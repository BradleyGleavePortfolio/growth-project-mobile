/**
 * LO-FIRST-WEEK-2-M: a coach opens an exercise of a ready program in a client's plan and types a note of their own. The client
 * reads that note as the coach typed it, letter for letter, also when it begins with "RPE".
 */
import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PlanExercisePage from '../PlanExercisePage';
import { openDraft, type PlanDraft } from '../planDraft';
import type { PlanDay } from '../planTypes';
import { noteForClient } from '../../../../utils/coach/exerciseNote';

jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: jest.fn(), getById: jest.fn() } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

// The row as the server makes it from the ready program "Considered Strength", week 1.
const READY = 'REPS. RPE 4-5. WORK. Comfortable knee/hip range; do not force knees toward chest or snap knees straight. Stop the set before technique changes or the RPE cap is exceeded.';
const DAY = {
  id: 'd', day: '2026-10-13', name: 'Week 1 · Considered Strength · Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, removed: [],
  exercises: [{ order: 1, exercise_external_id: 'leg-press', key: 'a', sets: 2, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: READY, alternatives: 0, was: null, added: false }],
};
let day: PlanDraft;
function Page() {
  const [draft, setDraft] = useState(() => openDraft(DAY as unknown as PlanDay));
  day = draft;
  return <PlanExercisePage draft={draft} rowKey={draft.rows[0].key} letter="A" title="Full body A" clientFirst="Jordan" coachFirst="Sam" nameOf={() => 'Leg press'} onChange={setDraft} onClose={() => undefined} />;
}

it.each([
  'RPE 7.5, then hold two seconds at the bottom.',
  'RPE 8/10. Leave two in the tank.',
  'RPE 7 - 8 on the last set.',
  'RPE 8. Slow on the way down.',
  'WORK. Slow on the way down.',
])('the client reads "%s" as the coach typed it', async (typed) => {
  const client = new QueryClient();
  await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  await fireEvent.changeText(screen.getByLabelText('Note for your client'), typed);
  expect(noteForClient(day.rows[0].notes)?.replace(/\u00a0/g, ' ')).toBe(typed);
  client.clear();
});
