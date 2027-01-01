/**
 * RUN-LOG-M: the coach reads a run the client logged as one sentence, marked as the client's own, and writes one line back.
 * The real tab over the file's real read, with the server's answer (GET /coach/clients/:id/summary) in its two shapes: today's
 * server, which holds the numbers in words, and the one with b#1541.
 */
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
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
  coachApi: { getClientSummary: jest.fn(), getClientTimeline: jest.fn(), putWorkoutComment: jest.fn(), deleteWorkoutComment: jest.fn() },
  preferencesApi: { get: jest.fn() },
}));
jest.mock('../../../../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../../../../store/coachStore', () => ({
  useCoachStore: { getState: () => ({ clients: [{ id: 'client-a', status: 'active' }], loadError: null, loadClients: jest.fn() }) },
}));

const run = (extra: object = {}, row: object = {}) => ({
  id: 'run', workout_name: 'Outdoor run, 3.1 miles, 28 min', workout_type: 'cardio', date: '2027-01-01T00:00:00.000Z', created_at: '2027-01-02T02:13:00.000Z',
  duration_minutes: 28, notes: '', comments: [], ...row,
  exercises: [{ id: 'e', exercise_name: 'Outdoor Run', sets_completed: 1, reps_per_set: [], weight_per_set: [], rpe: 6, notes: '3.1 miles, 28 min, began 6:30 pm', ...extra }],
});
const NEW = [{ duration_seconds: 1680, distance_meters: 4988.97 }, { started_at: '2027-01-01T23:30:00.000Z' }] as const;
const lift = { exercise_name: 'Back squat', sets_completed: 1, weight_per_set: [185], reps_per_set: [5], notes: '', plan_assignment_id: null };

const [read, put, remove] = [coachApi.getClientSummary, coachApi.putWorkoutComment, coachApi.deleteWorkoutComment].map((one) => one as unknown as jest.Mock);
function ClientFile() {
  const { workoutSessions, loadData, readAgain } = useClientDetailData('client-a', testColors, 'coach-a');
  useEffect(() => { void loadData(); }, [loadData]);
  return (
    <View style={{ flex: 1, paddingHorizontal: 16 }}>
      <WorkoutsTab colors={testColors} styles={makeStyles(testColors)} clientId="client-a" onSent={() => void readAgain()} clientName="Maya Lopez" workoutSessions={workoutSessions} />
    </View>
  );
}
let qc: QueryClient;
const openFile = async (...recent_workouts: Array<{ id: string }>) => {
  read.mockResolvedValue({ data: { client_name: 'Maya Lopez', recent_workouts, recent_assignments: [] } });
  await render(<QueryClientProvider client={qc}><ClientFile /></QueryClientProvider>);
  await screen.findByTestId(`coach-session-${recent_workouts[0].id}`);
  await waitFor(() => expect(qc.isFetching()).toBe(0));
};
const card = (id = 'run') => within(screen.getByTestId(`coach-session-${id}`));

beforeEach(() => {
  jest.clearAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  (preferencesApi.get as jest.Mock).mockResolvedValue({ data: { units: 'imperial' } });
  put.mockResolvedValue({ data: {} });
  remove.mockResolvedValue({ data: {} });
});
afterEach(async () => { await cleanup(); qc.clear(); });

it('one sentence, whose it is, when it began and when it was written down, and no sets', async () => {
  await openFile(run(...NEW));
  for (const words of ['Outdoor run', 'Added by Maya', '3.1 miles in 28 min, 9:02 a mile. It felt just right.', 'Began 6:30 pm, written down 9:13 pm']) expect(card().getByText(words)).toBeTruthy();
  for (const words of ['Sets', 'Volume (lb)', '1 set']) expect(card().queryByText(words)).toBeNull();
});

it('today\'s server tells the same from the words, and leaves out what it does not know', async () => {
  await openFile(run());
  expect(card().getByText('3.1 miles in 28 min, 9:02 a mile. It felt just right.')).toBeTruthy();
  expect(card().getByText('Began 6:30 pm')).toBeTruthy();
});

it('written down on a later day, the day is named', async () => {
  await openFile(run(NEW[0], { ...NEW[1], created_at: '2027-01-02T14:13:00.000Z' }));
  expect(card().getByText(/^Began 6:30 pm, written down .+ 9:13 am$/)).toBeTruthy();
});

it('kilometers by the coach\'s own setting', async () => {
  (preferencesApi.get as jest.Mock).mockResolvedValue({ data: { units: 'metric' } });
  await openFile(run({ duration_seconds: 1680, distance_meters: 5000, rpe: null }, NEW[1]));
  expect(await card().findByText('5 km in 28 min, 5:36 a km.')).toBeTruthy();
});

it('one line back: sent once, there again after a new read, kept on the page when it was not sent, taken back when emptied', async () => {
  await openFile(run(...NEW));
  expect(screen.queryByTestId('coach-run-run-send')).toBeNull();
  const line = () => screen.getByTestId('coach-run-run-line');
  await fireEvent.changeText(line(), ' Take Session A tomorrow. ');
  put.mockRejectedValueOnce(new Error('Network Error'));
  await fireEvent.press(screen.getByTestId('coach-run-run-send'));
  expect(await card().findByText('Not sent. Your line is still here, try once more.')).toBeTruthy();
  const send = screen.getByTestId('coach-run-run-send');
  await act(async () => { fireEvent.press(send); fireEvent.press(send); });
  expect(await card().findByText('Sent. Maya reads it under this run.')).toBeTruthy();
  expect(put.mock.calls).toEqual([1, 2].map(() => ['client-a', 'run', 'Take Session A tomorrow.']));
  expect(read).toHaveBeenCalledTimes(2);
  expect(screen.queryByTestId('coach-run-run-send')).toBeNull();
  await fireEvent.changeText(line(), '');
  await fireEvent.press(screen.getByTestId('coach-run-run-send'));
  await waitFor(() => expect(remove).toHaveBeenCalledWith('client-a', 'run'));
});

it('a line written before stands there; every other workout is read as before, a run in it without "1 set"', async () => {
  await openFile(run(NEW[0], { ...NEW[1], comments: [{ body: 'Well run.' }] }), { ...run(), id: 'mixed', workout_name: 'Mine', exercises: [lift, run().exercises[0]] } as never);
  expect(screen.getByTestId('coach-run-run-line').props.value).toBe('Well run.');
  expect(card().getByText('Maya reads it under this run.')).toBeTruthy();
  const mixed = card('mixed');
  expect(mixed.getByText('1 set · 185 lb x 5')).toBeTruthy();
  expect(mixed.getByText('3.1 miles, 28 min, began 6:30 pm')).toBeTruthy();
  expect(mixed.queryByText('1 set')).toBeNull();
  expect(mixed.queryByText(/Added by/)).toBeNull();
});

it('OWN-WORKOUT-M: a workout the client put together: what was done in words, and no 0 for what was not counted', async () => {
  await openFile({
    ...run({}, { id: 'own', workout_name: 'Pull Up and Goblet Squat', workout_type: 'own workout', duration_minutes: 31 }),
    exercises: [
      { ...lift, exercise_name: 'Pull Up', sets_completed: 2, reps_per_set: [8, 7], weight_per_set: [] },
      { ...lift, exercise_name: 'Goblet Squat', sets_completed: 1, reps_per_set: [], weight_per_set: [], notes: '35 lb, not counted' },
    ],
  } as never);
  const own = card('own');
  for (const words of ['Pull Up and Goblet Squat', 'Added by Maya', '31 min', 'Pull Up: 8 and 7 times', 'Goblet Squat: 35 lb, not counted']) expect(own.getByText(words)).toBeTruthy();
  expect(own.queryByText(/^0|× 0|Volume/)).toBeNull();
  await fireEvent.changeText(screen.getByTestId('coach-run-own-line'), 'Strong.');
  expect(own.getByText('Maya reads it under this workout.')).toBeTruthy();
});
