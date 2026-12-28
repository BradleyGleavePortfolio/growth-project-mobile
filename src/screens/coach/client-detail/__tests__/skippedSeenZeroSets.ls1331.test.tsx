/**
 * LS on mobile#1331: Edit workout keeps an exercise whose last set was taken out, with 0 sets, its note and its plan row
 * (operator ruling 11-10; setEditRemove.test case 10). The coach's card and the Timeline must tell it once.
 */
import React, { useEffect } from 'react';
import { render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { coachApi } from '../../../../services/api';
import { testColors } from '../../../client/wearables/recoveryTestColors';
import { WorkoutsTab } from '../WorkoutsTab';
import { makeStyles } from '../styles';
import { useClientDetailData } from '../useClientDetailData';

jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../../../client/wearables/recoveryTestColors').testColors,
  semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../../services/api', () => ({ coachApi: { getClientSummary: jest.fn(), getClientTimeline: jest.fn() } }));
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: jest.fn(() => Promise.reject(Object.assign(new Error('none'), { response: { status: 404 } }))),
} }));
jest.mock('../../../../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../../../../store/coachStore', () => ({
  useCoachStore: { getState: () => ({ clients: [{ id: 'client-a', status: 'active' }], loadError: null, loadClients: jest.fn() }) },
}));

const lift = (exercise_name: string, plan_order: number, sets_completed: number, notes = '') => ({
  id: `set-${plan_order}`, exercise_name, sets_completed, weight_per_set: Array(sets_completed).fill(35), reps_per_set: Array(sets_completed).fill(10),
  notes, plan_assignment_id: 'd', plan_order, asked_sets: 3,
});
/** The coach asked for three exercises, three sets each. The client did two, and took the plank's sets out in Edit workout. */
const WORKOUT = {
  id: 'w', workout_name: 'Lower A', date: '2026-12-21T00:00:00.000Z', created_at: '2026-12-21T18:00:00.000Z', duration_minutes: 43, notes: '',
  post_rpe: null, post_notes: null, exercises: [lift('Back Squat', 1, 3), lift('Row', 2, 3), lift('Plank', 3, 0, 'Ticked by mistake')],
  not_done: [{ plan_order: 3, exercise_external_id: 'seed:core-001', asked_sets: 3, done_sets: 0 }], swapped: [],
};

function File({ onRead }: { onRead: (lines: string[]) => void }) {
  const { workoutSessions, loadData, timeline, loadTimeline } = useClientDetailData('client-a', testColors, 'coach-a');
  useEffect(() => { void loadData(); void loadTimeline(90); }, [loadData, loadTimeline]);
  onRead(timeline.map((e) => e.subtitle));
  return <WorkoutsTab colors={testColors} styles={makeStyles(testColors)} clientName="Jordan Reyes" workoutSessions={workoutSessions} />;
}

describe('an exercise with 0 sets after Edit workout', () => {
  let client: QueryClient;
  let lines: string[] = [];
  const open = async () => {
    (coachApi.getClientSummary as jest.Mock).mockResolvedValue({ data: { client_name: 'Jordan Reyes', recent_workouts: [WORKOUT], recent_assignments: [] } });
    (coachApi.getClientTimeline as jest.Mock).mockResolvedValue({ data: { workouts: [WORKOUT] } });
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const v = await render(<QueryClientProvider client={client}><File onRead={(l) => { lines = l; }} /></QueryClientProvider>);
    await waitFor(() => { expect(v.getByText('Skipped')).toBeTruthy(); expect(lines).toHaveLength(1); });
    return within(v.getByTestId('coach-session-w'));
  };
  afterEach(() => client.clear());

  it('the numbers are those of the day: 2 of 3 exercises, 6 of 9 sets', async () => {
    const card = await open();
    expect(card.queryByText('3 of 4')).toBeNull();
    expect(card.getByText('2 of 3')).toBeTruthy();
    expect(card.getByText('6 of 9')).toBeTruthy();
  });

  it('it stands on the card once, and its note stays', async () => {
    const card = await open();
    expect(card.getByText('Client note: Ticked by mistake')).toBeTruthy();
    expect(card.getAllByText('Plank')).toHaveLength(1);
  });

  it('the Timeline says 2 of 3 exercises', async () => {
    await open();
    expect(lines).toEqual(['2 of 3 exercises · 43 min']);
  });
});
