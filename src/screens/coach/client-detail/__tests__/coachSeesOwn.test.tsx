/**
 * OWN-WORKOUT-M: the coach reads a workout the client put together in words, marked as the client's own. The real tab over the
 * file's real read, with the server's answer (GET /coach/clients/:id/summary).
 */
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react-native';
import { coachApi, preferencesApi } from '../../../../services/api';
import { testColors } from '../../../client/wearables/recoveryTestColors';
import { WorkoutsTab } from '../WorkoutsTab';
import { makeStyles } from '../styles';
import { useClientDetailData } from '../useClientDetailData';

jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../../../client/wearables/recoveryTestColors').testColors,
  semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens,
}) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../services/api', () => ({
  coachApi: { getClientSummary: jest.fn(), getClientTimeline: jest.fn() },
  preferencesApi: { get: jest.fn() },
}));
jest.mock('../../../../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../../../../store/coachStore', () => ({
  useCoachStore: { getState: () => ({ clients: [{ id: 'client-a', status: 'active' }], loadError: null, loadClients: jest.fn() }) },
}));

const row = (exercises: object[], more: object = {}) => ({
  id: 'own', workout_name: 'Pull Up and Goblet Squat', workout_type: 'own workout', date: '2026-12-30T00:00:00.000Z', created_at: '2026-12-31T02:13:00.000Z', duration_minutes: 31, notes: '', ...more, exercises,
});
const did = (exercise_name: string, reps_per_set: number[], weight_per_set: number[] = [], notes = '', more: object = {}) =>
  ({ id: exercise_name, exercise_name, sets_completed: reps_per_set.length || 1, reps_per_set, weight_per_set, notes, plan_assignment_id: null, ...more });

const read = coachApi.getClientSummary as unknown as jest.Mock;
function ClientFile() {
  const { workoutSessions, loadData } = useClientDetailData('client-a', testColors, 'coach-a');
  useEffect(() => { void loadData(); }, [loadData]);
  return <View><WorkoutsTab colors={testColors} styles={makeStyles(testColors)} clientName="Maya Lopez" workoutSessions={workoutSessions} /></View>;
}
let qc: QueryClient;
const openFile = async (...recent_workouts: Array<{ id: string }>) => {
  read.mockResolvedValue({ data: { client_name: 'Maya Lopez', recent_workouts, recent_assignments: [] } });
  await render(<QueryClientProvider client={qc}><ClientFile /></QueryClientProvider>);
  await screen.findByTestId(`coach-session-${recent_workouts[0].id}`);
  await waitFor(() => expect(qc.isFetching()).toBe(0));
};
const card = (id = 'own') => within(screen.getByTestId(`coach-session-${id}`));
beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  (preferencesApi.get as jest.Mock).mockResolvedValue({ data: { units: 'imperial' } });
});
afterEach(async () => { await cleanup(); qc.clear(); });

it('whose it is, and what was done in words; no 0 for what was not counted, no "times" of a run', async () => {
  await openFile(row([did('Pull Up', [8, 7]), did('Goblet Squat', [], [], '35 lb, not counted'), did('Outdoor Run', [], [], '3.1 miles, 28 min'), did('Plank', [], [], '45 seconds')], { notes: 'Felt good.' }));
  for (const words of ['Pull Up, Goblet Squat, Outdoor Run and Plank', 'Wednesday, Dec 30', 'Added by Maya', '31 min', 'Pull Up: 8 and 7 times', 'Goblet Squat: 35 lb, not counted', 'Outdoor Run: 3.1 miles, 28 min', 'Plank: 45 sec', 'Client note: Felt good.']) expect(card().getByText(words)).toBeTruthy();
  expect(card().queryByText(/^0|× 0|Volume|^Sets$/)).toBeNull();
});

it('every other workout is read as before', async () => {
  await openFile(row([did('Back squat', [5], [185])], { id: 'old', workout_type: 'strength', workout_name: 'Mine' }));
  expect(card('old').getByText('1 set · 185 lb x 5')).toBeTruthy();
  expect(card('old').queryByText(/Added by/)).toBeNull();
});
