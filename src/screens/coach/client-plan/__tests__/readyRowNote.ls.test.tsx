/**
 * Seat LS, mobile#1381 round 1. How hard to go stands nowhere but in the note of a ready program's row ("RPE 5. WORK. ..."),
 * so a coach who changes it for one client types over that number on the page of the exercise. What the client then reads
 * must be the number that was typed. The real page of the coach, the real save and the client's own reader run here.
 */
import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PlanExercisePage from '../PlanExercisePage';
import { openDraft, type PlanDraft } from '../planDraft';
import type { PlanDay } from '../planTypes';
import { buildActiveWorkoutExercises } from '../../../../utils/workout/buildActiveWorkout';

jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: jest.fn(), getById: jest.fn().mockRejectedValue({ response: { status: 404 } }) } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

const READY = 'REPS. RPE 5. WORK. Neutral grip, light dumbbells. Stop the set before technique changes or the RPE cap is exceeded.';
const DAY = {
  id: 'd', day: '2026-12-30', name: 'Session A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, removed: [],
  exercises: [{ order: 1, exercise_external_id: 'row', key: 'row', sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: READY, alternatives: 0, was: null, added: false }],
};
let day: PlanDraft;
function Day() {
  const [draft, setDraft] = useState(() => openDraft(DAY as unknown as PlanDay));
  day = draft;
  return <PlanExercisePage draft={draft} rowKey={draft.rows[0].key} letter="A" title="Session A" clientFirst="Jordan" coachFirst="Sam" nameOf={() => 'Dumbbell Row'} onChange={setDraft} onClose={() => undefined} />;
}
const box = () => screen.getByLabelText('Note for your client');
/** What the client reads beside the exercise, after the coach typed `words` over "RPE 5" on the page. */
async function clientReads(words: string) {
  const client = new QueryClient();
  await render(<QueryClientProvider client={client}><Day /></QueryClientProvider>);
  await act(async () => { fireEvent.changeText(box(), String(box().props.value).replace('RPE 5', words)); });
  client.clear();
  const [seed] = buildActiveWorkoutExercises({ exercises: day.rows.map((r) => ({ ...r, id: 'x' })) as never });
  return (seed.coachNote ?? '').replace(/\u00a0/g, ' ');
}

it.each([
  ['RPE 7.5', /7\.5/],
  ['RPE 6.5-7.5', /6\.5.*7\.5/],
  ['RPE 6 to 7', /6 to 7/],
  ['RPE 7\u20138', /7(?:\u2013| to )8/],
  ['RPE 7/10', /7(?:\/| of )10/],
])('the coach types "%s": the client reads that number, and no other', async (words, number) => {
  const reads = await clientReads(words);
  expect(reads).toMatch(number);
  // "7 of 10.5", "7 of 10. 5. WORK.", "6 of 10 to 7", "7 of 10-8", "7 of 10/10" are numbers nobody typed.
  expect(reads).not.toMatch(/of 10(?:\.\d|\. \d|[\u2013/-]| to )/);
});
it('as on main: a whole number and a range with a hyphen are right', async () => {
  expect(await clientReads('RPE 7')).toMatch(/^Effort 7 of 10\. Neutral grip/);
  await screen.unmount();
  expect(await clientReads('RPE 6-7')).toMatch(/^Effort 6 to 7 of 10\. Neutral grip/);
});
