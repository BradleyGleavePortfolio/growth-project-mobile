import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { coachApi } from '../../../../services/api';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import { testColors } from '../../../client/wearables/recoveryTestColors';
import { completedExercisePayload, loggedWorkoutEditPayload, loggedWorkoutExercises, swapExercise } from '../../../client/active-workout/sessionQuality';
import { WorkoutsTab } from '../WorkoutsTab';
import { makeStyles } from '../styles';
import { useClientDetailData } from '../useClientDetailData';

jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../../../client/wearables/recoveryTestColors').testColors,
  semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../../services/api', () => ({ coachApi: { getClientSummary: jest.fn(), getClientTimeline: jest.fn() } }));
jest.mock('../../../../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../../../../store/coachStore', () => ({
  useCoachStore: { getState: () => ({ clients: [{ id: 'client-a', status: 'active' }], loadError: null, loadClients: jest.fn() }) },
}));
const read = coachApi.getClientSummary as jest.Mock;
const lift = (day: string | null, extra = {}) => ({ id: `s-${day}`, exercise_name: 'Bench press', muscle_group: 'CHEST', sets_completed: 2, weight_per_set: [100, 100], reps_per_set: [5, 5], notes: '', plan_assignment_id: day, plan_order: day ? 1 : null, ...extra });
const w = (id: string, exercises: unknown[], extra = {}) => ({ id, workout_name: 'Push', date: '2026-12-21T00:00:00.000Z', created_at: '2026-12-21T18:00:00.000Z', duration_minutes: 40, notes: '', exercises, ...extra });
function File() {
  const { workoutSessions, loadData, readAgain } = useClientDetailData('client-a', testColors, 'coach-a');
  useEffect(() => { void loadData(); }, [loadData]);
  return (<View style={{ flex: 1, paddingHorizontal: 16 }}><Text onPress={() => { void readAgain(); }}>back to the file</Text>
    <WorkoutsTab colors={testColors} styles={makeStyles(testColors)} clientName="Sam Lee" workoutSessions={workoutSessions} /></View>);
}
const open = async (recent_workouts: unknown[], recent_assignments?: unknown) => {
  read.mockResolvedValue({ data: { client_name: 'Sam Lee', recent_workouts, recent_assignments } });
  const v = await render(<File />);
  await waitFor(() => expect(v.queryAllByText('Volume (lb)')).toHaveLength(recent_workouts.length));
  return v;
};
const has = (v: Awaited<ReturnType<typeof open>>, id: string, words: string | RegExp) => within(v.getByTestId(`coach-session-${id}`)).queryByText(words) !== null;
beforeEach(() => jest.clearAllMocks());

it('A1 the hardest workout, 10 of 10, shows from both shapes', async () => {
  const v = await open([w('new', [lift('d')], { post_rpe: 10, post_notes: null }), w('old', [lift('e')])], [{ id: 'e', post_rpe: 10, post_notes: null }]);
  expect([has(v, 'new', 'How hard: 10 of 10'), has(v, 'old', 'How hard: 10 of 10')]).toEqual([true, true]);
});
it('A2 a server that sends the note alone on the workout is believed', async () => {
  const v = await open([w('a', [lift('d')], { post_notes: 'Mine.' })], [{ id: 'd', post_rpe: 3, post_notes: 'Not this.' }]);
  expect([has(v, 'a', 'Note for the coach: Mine.'), has(v, 'a', /How hard|Not this/)]).toEqual([true, false]);
});
it('A3 two days of one plan on one date: each has its own words', async () => {
  const v = await open([w('am', [lift('d1')]), w('pm', [lift('d2')])], [
    { id: 'd2', workout_plan_id: 'p', post_rpe: 2, post_notes: 'Two.' }, { id: 'd1', workout_plan_id: 'p', post_rpe: 8, post_notes: 'One.' }]);
  expect([has(v, 'am', 'Note for the coach: One.'), has(v, 'pm', 'Note for the coach: Two.'), has(v, 'am', /Two/), has(v, 'pm', /One/)]).toEqual([true, true, false, false]);
});
it('A4 a workout that the client corrected later still names its day', async () => {
  const saved = w('a', [lift('d')]) as never;
  const sent = loggedWorkoutEditPayload(saved, loggedWorkoutExercises(saved), 'x');
  const v = await open([w('a', sent.exercises)], [{ id: 'd', post_rpe: 8, post_notes: 'Kept.' }]);
  expect(has(v, 'a', 'Note for the coach: Kept.')).toBe(true);
});
it('A5 every exercise swapped because of the pain: what the coach reads (record of today)', async () => {
  const plan = [{ exerciseId: 'x', exerciseName: 'Bench press', planOrder: 1, sets: [{ reps: 5, weight: 100, completed: false }] }];
  const swapped = swapExercise(plan as never, 0, { exerciseId: 'y', exerciseName: 'Leg press', muscleGroup: 'QUADS' } as never)
    .map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, completed: true })) }));
  const logged = swapped.map((e) => completedExercisePayload(e as never, 'd'));
  const v = await open([w('a', logged)], [{ id: 'd', post_rpe: 10, post_notes: 'Shoulder hurts, swapped all.' }]);
  console.log('A5 logged', JSON.stringify(logged), 'coach reads the note:', has(v, 'a', /Shoulder/));
  expect(has(v, 'a', /Shoulder/)).toBe(false);
});
it('A6 the note comes after the workout: the coach has it on the next read', async () => {
  const v = await open([w('a', [lift('d')], { post_rpe: null, post_notes: null })], []);
  expect(has(v, 'a', /Note for the coach/)).toBe(false);
  read.mockResolvedValue({ data: { client_name: 'Sam Lee', recent_workouts: [w('a', [lift('d')], { post_rpe: 9, post_notes: 'Late.' })], recent_assignments: [] } });
  await act(async () => { fireEvent.press(v.getByText('back to the file')); });
  await waitFor(() => expect(has(v, 'a', 'Note for the coach: Late.')).toBe(true));
});
it.each<[string, unknown]>([['a word', 'none'], ['an object', { d: {} }], ['null', null], ['rows without an id', [{}]], ['a day with nothing on it', [{ id: 'd' }]]])(
  'A7 planned days as %s: the card as today', async (_n, days) => {
    const v = await open([w('a', [lift('d')])], days);
    expect(has(v, 'a', /How hard|Note for the coach/)).toBe(false);
  });
it('A8 a workout without a list of exercises still shows', async () => {
  const v = await open([w('a', undefined as never, { post_rpe: 7, post_notes: 'Here.' })], []);
  expect([has(v, 'a', 'How hard: 7 of 10'), has(v, 'a', 'Note for the coach: Here.')]).toEqual([true, true]);
});
it('A9 the note is in the ink of the names, the rating in the quiet one', async () => {
  const { StyleSheet } = jest.requireActual('react-native');
  const { lightTokens } = jest.requireActual('../../../../theme/tokens');
  const v = await open([w('a', [lift('d')], { post_rpe: 9, post_notes: 'Hurts.' })], []);
  const ink = (t: string) => StyleSheet.flatten(v.getByText(t).props.style).color;
  expect([ink('Note for the coach: Hurts.'), ink('How hard: 9 of 10')]).toEqual([lightTokens.textPrimary, lightTokens.textMuted]);
});
const say = (n: { children: unknown[] }): string => n.children.map((c) => (typeof c === 'string' ? c : say(c as never))).join('');
it.each([320, 360, 390].flatMap((width) => [1.3, 2, 3.1].map((s) => [width, s])))('A10 %s wide, text at %s: one word of 300 letters stays in the page and above the numbers', async (width, fontScale) => {
  const v = await open([w('a', [lift('d', { notes: 'x' })], { post_rpe: 10, post_notes: 'knee'.repeat(75), notes: 'y' })], []);
  const placed = onPhone(v.container.children as unknown as Part[], { width, height: 844, fontScale });
  const at = (word: string) => placed.find(({ part }) => part.type === 'Text' && say(part as never).startsWith(word))!;
  const [hard, note, sets] = [at('How hard'), at('Note for the coach'), at('Sets')];
  expect(hard.y + hard.height).toBeLessThanOrEqual(note.y);
  expect(note.x + note.width).toBeLessThanOrEqual(width - 16);
  expect(note.height).toBeGreaterThan(5 * 22 * fontScale);
  expect(note.y + note.height).toBeLessThan(sets.y);
});
