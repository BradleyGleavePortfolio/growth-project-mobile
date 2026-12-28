/**
 * LS on mobile#1331: the rack is taken, the client swaps the squat; it is free again, the client swaps back. The squat then
 * stands for its own row (`instead_of`, the coach's row, also after a second swap): nothing was replaced, so no line says so.
 */
import React from 'react';
import { act, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { exerciseLibraryApi } from '../../../../api/exerciseLibraryApi';
import { mapCoachWorkoutSessions } from '../../../../utils/workout/workoutLogging';
import { testColors } from '../../../client/wearables/recoveryTestColors';
import { WorkoutsTab } from '../WorkoutsTab';
import { makeStyles } from '../styles';
import type { WorkoutSession } from '../types';

jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../../../client/wearables/recoveryTestColors').testColors,
  semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: jest.fn() } }));

const SQUAT = 'seed:legs-001';
const lift = (exercise_name: string, plan_order: number | null, sets_completed: number) => ({
  id: `set-${exercise_name}-${plan_order}`, exercise_name, sets_completed, weight_per_set: Array(sets_completed).fill(135),
  reps_per_set: Array(sets_completed).fill(8), notes: '', plan_assignment_id: plan_order === null ? null : 'd', plan_order, asked_sets: plan_order && 3,
});
const saved = (exerciseName: string, done: number, keys: object) => ({
  exerciseName, sets: Array.from({ length: done }, (_, i) => ({ set_index: i + 1, status: 'completed' })), asked_sets: 3, ...keys,
});
const workout = (exercises: unknown[], more: object = {}) => ({
  id: 'w', workout_name: 'Lower A', date: '2026-12-21T00:00:00.000Z', created_at: '2026-12-21T18:00:00.000Z', duration_minutes: 43, notes: '', exercises, ...more,
});

describe('swapped, and swapped back to the coach\'s own exercise', () => {
  let client: QueryClient;
  const open = async (row: unknown, days: unknown[] = []) => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const sessions = mapCoachWorkoutSessions([row], days) as unknown as WorkoutSession[];
    const v = await render(<QueryClientProvider client={client}><WorkoutsTab colors={testColors} styles={makeStyles(testColors)} clientName="Jordan Reyes" workoutSessions={sessions} /></QueryClientProvider>);
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 20); }); });
    return within(v.getByTestId('coach-session-w'));
  };
  beforeEach(() => { (exerciseLibraryApi.getById as jest.Mock).mockRejectedValue(Object.assign(new Error('none'), { response: { status: 404 } })); });
  afterEach(() => client.clear());

  it('from the server\'s own list', async () => {
    const card = await open(workout([lift('Back Squat', null, 3), lift('Row', 2, 3)],
      { not_done: [], swapped: [{ plan_order: 1, exercise_external_id: SQUAT, done_exercise_external_id: SQUAT }] }));
    expect(card.getByText('Back Squat')).toBeTruthy();
    expect(card.queryByText(/^In place of/)).toBeNull();
  });

  it('from the saved finish, after one set of it was done', async () => {
    const card = await open(workout([lift('Back Squat', 1, 1), lift('Back Squat', null, 2), lift('Row', 2, 3)]), [{ id: 'd', completion_payload: { exercises: [
      saved('Back Squat', 1, { plan_order: 1 }), saved('Back Squat', 2, { instead_of: 1 }), saved('Row', 3, { plan_order: 2 })] } }]);
    expect(card.getAllByText('Back Squat')).toHaveLength(2);
    expect(card.queryByText(/^In place of/)).toBeNull();
  });
});
